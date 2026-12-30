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
        throw Error('Choose the current Playnest tab.');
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

  let session=null;
  function stop(){
    const previous=session;
    if(!previous)return;
    session=null;
    release(previous.stream);
    for(const {tab,doc,video} of previous.popouts.values()){
      try{
        video.srcObject=null;
        if(!tab.closed && tab.document===doc)tab.close();
      }catch{}
    }
    previous.panes.forEach(pane=>{
      pane.querySelector('video').srcObject=null;
      pane.remove();
    });
    $('player').classList.remove('mirroring');
    $('mirrorTools').hidden=true;
    $('leadTitle').hidden=true;
    $('mirrorStart').disabled=false;
    $('mirrorStart').removeAttribute('aria-busy');
    $('mirrorStart').innerHTML=icon('Copy')+'<span>Mirror tabs</span>';
    $('mirrorGrid').removeAttribute('data-count');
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
    doc.title='Tab '+number+' · Playnest';
    const css=doc.createElement('style');
    css.textContent='body{background:#0e1012;color:#edf1f4;font:16px system-ui;margin:0;display:flex;flex-direction:column;align-items:center;height:100dvh}video{width:100%;min-height:0;flex:1;object-fit:contain;background:#050608}p{padding:14px 8px;margin:0;text-align:center}';
    doc.head.append(css);
    const video=createVideo(doc,state.stream);
    const label=doc.createElement('p');
    label.textContent='Playnest · Tab '+number+' · Control playback in the original tab';
    doc.body.append(video,label);
    state.popouts.set(number,{tab,doc,video});
  }
  function showCopies(state,count){
    const area=$('mirrorGrid');
    area.dataset.count=String(count);
    $('player').classList.add('mirroring');
    $('mirrorTools').hidden=false;
    $('leadTitle').hidden=false;
    $('mirrorStart').disabled=false;
    $('mirrorStart').removeAttribute('aria-busy');
    $('mirrorStart').innerHTML=icon('X')+'<span>Stop mirrors</span>';
    for(let i=2;i<=count;i++){
      const wrap=document.createElement('section');
      wrap.className='copyPane';
      const head=document.createElement('div');
      head.className='mirrorTitle';
      const name=document.createElement('strong');
      name.textContent='Tab '+i;
      const open=document.createElement('button');
      open.type='button';open.innerHTML=icon('ExternalLink')+'Open in tab';
      open.setAttribute('aria-label','Open copy '+i+' in a separate browser tab');
      open.onclick=()=>showTab(state,i);
      head.append(name,open);
      const video=createVideo(document,state.stream);
      wrap.append(head,video);
      state.panes.push(wrap);area.append(wrap);
    }
    $('mirrorTools').scrollIntoView({block:'nearest'});
  }
  async function start(item,count){
    stop();
    multi=false;
    select(item,false);
    const state={stream:null,popouts:new Map(),panes:[]};
    session=state;
    $('mirrorStart').disabled=true;
    $('mirrorStart').setAttribute('aria-busy','true');
    try{
      const stream=await capture(window,$('stage'));
      if(session!==state){release(stream);return}
      state.stream=stream;
      stream.getVideoTracks()[0].addEventListener('ended',()=>{
        if(session===state){stop();notice('Mirroring stopped')}
      },{once:true});
      showCopies(state,count);
    }catch(err){
      if(state!==session)return;
      stop();
      const denied=err.name==='NotAllowedError' || err.name==='AbortError';
      showDialog('Mirroring didn’t start','<p>'+(denied?
        'Tab sharing was canceled or blocked. Open Playnest directly in desktop Chrome and allow sharing of this Playnest tab to try again.':
        'Choose this Playnest tab in the browser prompt. A different tab, window or entire screen can’t be used.')+'</p><p>The original player is still available.</p>');
    }
  }
  function configure(item,count=2){
    if(!item){showError('Paste a video link to mirror first.');return}
    if(!capabilities(window) || document.permissionsPolicy?.allowsFeature('display-capture')===false){
      showDialog('Mirror tabs','<p>This browser can’t mirror the player. Open Playnest in a separate tab in the latest desktop version of Chrome to use tab sharing.</p><p>Single playback and the grid for different videos are still available.</p>');
      return;
    }
    showDialog('Mirror tabs',
      '<p>Show the same video in 2, 3 or 4 tabs. Use the original player to start, pause and control sound.</p>'+
      '<fieldset class="mirrorCounts"><legend>Total tabs</legend>'+
      [2,3,4].map(n=>'<label><input type="radio" name="copies" value="'+n+'" '+(n===count?'checked':'')+'><span>'+n+' tabs</span></label>').join('')+'</fieldset>'+
      '<p>In the browser prompt, choose <strong>this Playnest tab</strong>. The copies use the player area only. Playnest does not record or upload it.</p>'+
      '<p class="foot">All copies share one playback. They don’t add views.</p>'+
      '<div class="dialogActions"><button class="secondary" id="cancelMirror">Cancel</button><button class="primary" id="confirmMirror">Start mirroring</button></div>');
    $('cancelMirror').onclick=()=>modal.close();
    $('confirmMirror').onclick=()=>{
      const total=Number(modal.querySelector('input[name=copies]:checked').value);
      modal.close();
      start(item,total);
    };
  }
  return {capabilities,capture,configure,stop,active:()=>!!session};
})();
if(typeof module!=='undefined')module.exports=PlayerMirrors;
