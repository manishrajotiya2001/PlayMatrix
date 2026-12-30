'use strict';

// Only a track limited to the source player can reach the mirrored tabs.
// No screen-wide fallback, recording, audio capture or remote transport.
const PlayerMirrors = (() => {
  const capabilities = env => {
    if(!env.navigator?.mediaDevices?.getDisplayMedia)return false;
    const track=env.BrowserCaptureMediaStreamTrack?.prototype;
    return !!((env.RestrictionTarget?.fromElement && track?.restrictTo) ||
      (env.CropTarget?.fromElement && track?.cropTo));
  };
  function release(stream){
    if(stream)stream.getTracks().forEach(track=>track.stop());
  }
  async function capture(env,element){
    const stream=await env.navigator.mediaDevices.getDisplayMedia({
      video:{displaySurface:'browser',frameRate:{ideal:30,max:60}},
      audio:false,preferCurrentTab:true,selfBrowserSurface:'include',
      surfaceSwitching:'exclude',monitorTypeSurfaces:'exclude'
    });
    try {
      const [video]=stream.getVideoTracks();
      if(!video || video.getSettings().displaySurface!=='browser' || stream.getAudioTracks().length){
        throw Error('Choose the current PlayMatrix tab.');
      }
      if(env.RestrictionTarget?.fromElement && video.restrictTo){
        const target=await env.RestrictionTarget.fromElement(element);
        if(!target)throw Error('Player is unavailable');
        await video.restrictTo(target);
      }else{
        const target=await env.CropTarget.fromElement(element);
        if(!target)throw Error('Player is unavailable');
        await video.cropTo(target);
      }
      if(video.readyState!=='live')throw Error('Sharing stopped');
      return stream;
    }catch(error){release(stream);throw error}
  }

  // A pane and a reflected copy are reflected together so every visible
  // pane stays upright. The intermediate, reversed images are clipped.
  function plan(width,count,portrait){
    const gap=width<720?8:14;
    const stride=portrait?225:352;
    let columns=Math.max(1,Math.min(count,Math.floor((width+gap)/(stride+gap))));
    if(count===4 && columns===3)columns=2;
    if(count===5 && columns===4)columns=3;
    const rows=Math.ceil(count/columns);
    const w=Math.floor((width+gap)/columns)-gap;
    const h=Math.max(200,Math.round(portrait?Math.min(690,w*1.78+40):w*9/16));
    const stepX=w+gap,stepY=h+44+gap;
    let x=stepX,y=stepY;
    const layers=[];
    for(const [axis,n] of [['x',columns],['y',rows]]){
      for(let remaining=1;remaining<n;remaining*=2){
        const layer={axis,x,y};
        if(axis==='x')x=Math.min(columns*stepX,2*x);
        else y=Math.min(rows*stepY,2*y);
        layers.push({...layer,afterX:x,afterY:y});
      }
    }
    return {columns,rows,w,h,gap,stepX,stepY,layers};
  }
  function renderer(env){
    if(env.CSS?.supports('-webkit-box-reflect','left 2px'))return 'local';
    if(env.CSS?.supports('background-image','-moz-element(#stage)'))return 'element';
    return null;
  }
  let session=null;
  function layout(state){
    if(state!==session)return;
    const grid=$('mirrorGrid');
    const width=grid.clientWidth||$('viewing').clientWidth||innerWidth;
    const cfg=plan(width,state.count,state.portrait);
    const {columns,rows,w,h,gap,stepX,stepY,layers}=cfg;
    const method=state.stream?'stream':state.method;
    grid.dataset.method=method;
    grid.style.gridTemplateColumns='repeat('+columns+', '+w+'px)';
    grid.style.gap=gap+'px';
    grid.style.setProperty('--pane-width',w+'px');
    grid.style.setProperty('--pane-height',h+'px');
    // Each layer doubles the previous strip horizontally or vertically.
    for(let i=0;i<3;i++){
      const wrap=$('layer'+i);
      const layer=method==='local'?layers[i]:null;
      if(!layer){wrap.removeAttribute('data-axis');continue}
      wrap.dataset.axis=layer.axis;
      wrap.style.width=layer.afterX+'px';
      wrap.style.height=layer.afterY+'px';
      wrap.style.setProperty('--before-x',layer.x+'px');
      wrap.style.setProperty('--before-y',layer.y+'px');
    }
    const leftInLastRow=state.count-(rows-1)*columns;
    const edge=leftInLastRow*stepX-gap;
    const end=(rows-1)*stepY;
    $('projection').style.clipPath=leftInLastRow===columns?'none':
      'polygon(0 0,100% 0,100% '+end+'px,'+edge+'px '+end+'px,'+edge+'px 100%,0 100%)';
  }
  function endPopouts(state){
    const stream=state.stream;state.stream=null;
    release(stream);
    for(const {tab,doc,video} of state.popouts.values()){
      try{
        video.srcObject=null;
        if(!tab.closed && tab.document===doc)tab.close();
      }catch{}
    }
    state.popouts.clear();
    for(const pane of state.panes){
      if(pane.video){pane.video.srcObject=null;pane.video.remove();pane.video=null}
      pane.open.hidden=true;pane.label.hidden=false;
    }
  }
  function stop(){
    const previous=session;
    if(!previous)return;
    session=null;
    previous.observer?.disconnect();
    if(previous.resize)window.removeEventListener('resize',previous.resize);
    endPopouts(previous);
    previous.panes.forEach(pane=>pane.wrap.remove());
    $('player').classList.remove('mirroring');
    $('mirrorTools').hidden=true;
    $('leadTitle').hidden=true;
    $('mirrorStart').setAttribute('aria-label','Mirror tabs');
    $('mirrorStart').innerHTML=icon('Copy')+'<span>Mirror tabs</span>';
    $('mirrorGrid').removeAttribute('data-count');
    $('mirrorGrid').removeAttribute('data-method');
    $('mirrorGrid').removeAttribute('style');
    $('projection').removeAttribute('style');
    for(let i=0;i<3;i++){
      $('layer'+i).removeAttribute('data-axis');
      $('layer'+i).removeAttribute('style');
    }
  }
  function createVideo(doc,stream){
    const video=doc.createElement('video');
    video.muted=true;
    video.playsInline=true;
    video.autoplay=true;
    video.srcObject=stream;
    video.setAttribute('aria-label','Synced video from Tab 1');
    return video;
  }
  function showTab(state,number){
    if(session!==state || !state.stream)return;
    const existing=state.popouts.get(number);
    if(existing && !existing.tab.closed){
      try{if(existing.tab.document===existing.doc){existing.tab.focus();return}}catch{}
    }
    const tab=window.open('about:blank','_blank');
    if(!tab){notice('Your browser blocked the new tab. The copy is still playing here.');return}
    const doc=tab.document;
    tab.opener=null;
    doc.title='Tab '+number+' · PlayMatrix';
    const css=doc.createElement('style');
    css.textContent='body{background:#0e1012;color:#edf1f4;font:16px system-ui;margin:0;display:flex;flex-direction:column;align-items:center;height:100dvh}video{width:100%;min-height:0;flex:1;object-fit:contain;background:#050608}p{padding:14px 8px;margin:0;text-align:center}';
    doc.head.append(css);
    const video=createVideo(doc,state.stream);
    const label=doc.createElement('p');
    label.textContent='PlayMatrix · Tab '+number+' · Control playback in the original tab';
    doc.body.append(video,label);
    state.popouts.set(number,{tab,doc,video});
  }
  function updateSharingButton(state){
    const button=$('browserTabs');
    button.hidden=!canCapture();
    button.disabled=state.pending;
    button.innerHTML=state.stream?icon('X')+'End sharing':icon('ExternalLink')+(state.pending?'Waiting for Chrome…':'Separate tabs');
    button.onclick=()=>{
      if(session!==state || state.pending)return;
      if(state.stream){returnToLocal(state);return}
      showDialog('Separate browser tabs',
        '<p>The in-app copies are already synced. For separate browser tabs, share <strong>this PlayMatrix tab</strong> in the next prompt.</p>'+
        '<p>Only the player area is displayed in each new tab. PlayMatrix does not record or upload it.</p>'+
        '<div class="dialogActions"><button class="secondary" id="stayLocal">Keep in app</button><button id="shareForTabs" class="primary">Share tab</button></div>');
      $('stayLocal').onclick=()=>modal.close();
      $('shareForTabs').onclick=()=>{modal.close();enableSharing(state)};
    };
  }
  function returnToLocal(state){
    if(session!==state)return;
    if(!state.method){stop();return}
    endPopouts(state);
    layout(state);
    updateSharingButton(state);
    notice('Sharing stopped. Your in-app tabs are still open.');
  }
  async function enableSharing(state){
    if(session!==state || state.pending)return;
    state.pending=true;
    updateSharingButton(state);
    try{
      const stream=await capture(window,$('stage'));
      if(session!==state){release(stream);return}
      state.stream=stream;
      stream.getVideoTracks()[0].addEventListener('ended',()=>{
        if(state.stream===stream)returnToLocal(state);
      },{once:true});
      for(const pane of state.panes){
        pane.video=createVideo(document,stream);
        pane.wrap.append(pane.video);
        pane.label.hidden=true;
        pane.open.hidden=false;
      }
      layout(state);
      notice('Choose Open in tab on each copy you want to open separately.');
    }catch(err){
      if(state!==session)return;
      endPopouts(state);
      if(state.method){
        layout(state);
        notice('Separate tabs need sharing permission. Your in-app tabs are still open.');
      }else{
        stop();
        showDialog('Tab sharing unavailable','<p>Open PlayMatrix in Chrome and use the in-app tabs without screen sharing. The original player is still available.</p>');
      }
    }finally{
      state.pending=false;
      if(session===state)updateSharingButton(state);
    }
  }
  function canCapture(){
    return capabilities(window) && document.permissionsPolicy?.allowsFeature('display-capture')!==false;
  }
  function start(item,count,method){
    stop();
    multi=false;
    select(item,false);
    const state={count,method,stream:null,pending:false,popouts:new Map(),panes:[],portrait:item.kind!=='video'};
    session=state;
    const area=$('mirrorGrid');
    area.dataset.count=String(count);
    $('player').classList.add('mirroring');
    $('mirrorTools').hidden=false;
    $('mirrorSummary').textContent=count+' synced tabs';
    $('leadTitle').hidden=false;
    $('mirrorStart').setAttribute('aria-label','Stop mirroring');
    $('mirrorStart').innerHTML=icon('X')+'<span>Stop mirrors</span>';
    for(let i=2;i<=count;i++){
      const wrap=document.createElement('section');wrap.className='viewSlot copyPane';
      const head=document.createElement('div');head.className='mirrorTitle';
      const name=document.createElement('strong');name.textContent='Tab '+i;
      const label=document.createElement('span');label.textContent='Synced';
      const open=document.createElement('button');
      open.hidden=true;open.type='button';open.innerHTML=icon('ExternalLink')+'Open in tab';
      open.setAttribute('aria-label','Open copy '+i+' in a separate browser tab');
      open.onclick=()=>showTab(state,i);
      head.append(name,label,open);
      wrap.append(head);
      state.panes.push({wrap,open,label,video:null});area.append(wrap);
    }
    updateSharingButton(state);
    layout(state);
    if(window.ResizeObserver){
      state.observer=new window.ResizeObserver(()=>layout(state));
      state.observer.observe(area);
    }else{
      state.resize=()=>layout(state);
      window.addEventListener('resize',state.resize);
    }
    $('mirrorTools').scrollIntoView({block:'nearest'});
    if(!method)enableSharing(state);
  }
  function configure(item,count=5){
    if(!item){showError('Paste a video link to mirror first.');return}
    const method=renderer(window);
    if(!method && !canCapture()){
      showDialog('Mirror tabs','<p>Open PlayMatrix in Chrome or Safari to use synced tabs without sharing your screen.</p><p>You can still watch in the original player.</p>');
      return;
    }
    showDialog('Mirror tabs',
      '<p>Choose how many copies to show in PlayMatrix. Use Tab 1 to play, pause and control sound for all of them.</p>'+
      '<fieldset class="mirrorCounts"><legend>Total tabs</legend>'+
      [2,3,4,5].map(n=>'<label><input type="radio" name="copies" value="'+n+'" '+(n===count?'checked':'')+'><span>'+n+' tabs</span></label>').join('')+'</fieldset>'+
      (method?'<p>No screen sharing is needed for in-app tabs.</p>':'<p>This browser needs tab sharing. Choose this PlayMatrix tab in the prompt.</p>')+
      '<p class="foot">All tabs show the same playback. Copies do not add views.</p>'+
      '<div class="dialogActions"><button class="secondary" id="cancelMirror">Cancel</button><button class="primary" id="confirmMirror">'+(method?'Show tabs':'Share tab')+'</button></div>');
    $('cancelMirror').onclick=()=>modal.close();
    $('confirmMirror').onclick=()=>{
      const total=Number(modal.querySelector('input[name=copies]:checked').value);
      modal.close();
      if([2,3,4,5].includes(total))start(item,total,method);
    };
  }
  return {capabilities,capture,configure,stop,plan,renderer,active:()=>!!session};
})();
if(typeof module!=='undefined')module.exports=PlayerMirrors;
