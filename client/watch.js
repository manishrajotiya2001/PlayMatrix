'use strict';

// Share only newly confirmed playback. Never import browser history or saved links.
window.watchSharing=(()=>{
  const byId=id=>document.getElementById(id);
  const account=JSON.parse(decodeURIComponent(document.querySelector('meta[name=playnest-account]').content));
  if(!account?.uid)return {enabled:()=>false,playing(){}};
  const box=byId('watchOptions'),toggle=byId('sharePlays'),clear=byId('clearShared');
  const message=byId('historyMessage'),banner=byId('historySync'),link=byId('syncLink');
  const testing=typeof location!=='undefined'&&new URLSearchParams(location.search).get('check')==='history';
  let enabled=false,last=new Set(),writing=Promise.resolve(),generation=0,latest=0;
  let receipt=null,context='',hint='';
  toggle.checked=false;
  box.hidden=false;
  function notify(text){message.textContent=text;message.hidden=!text}
  function draw(){
    let state='waiting',title,detail;
    if(!enabled){
      title='History sharing is off';
      detail='You can turn it on in Activity & history.';
    }else if(receipt){
      ({state,title,detail}=receipt);
    }else if(hint==='blocked'){
      state='error';
      title='Playback unconfirmed';
      detail='YouTube didn’t send a playback status. Try reloading the player or playing a library video.';
    }else if(hint==='excluded'){
      title='Outside shared history';
      detail='Only YouTube and PlayMatrix library videos can be saved.';
    }else{
      title='History sharing is on';
      detail='Play a YouTube video here and keep this tab visible. Opening a link alone won’t save a play.';
    }
    banner.hidden=!testing&&!receipt&&state!=='error';
    if(banner.hidden)return;
    banner.dataset.state=state;
    byId('syncTitle').textContent=title;
    const who=testing?(account.name||account.email||'Signed in')+' · ':'';
    byId('syncDetail').textContent=who+detail;
    const report=state==='saved'&&account.owner;
    link.hidden=enabled&&!report;
    link.textContent=report?'View report':'Sharing settings';
    link.href=report?'/admin#history':'/#sharing';
    link.target=report?'_blank':'_self';
    link.rel='noopener';
  }
  async function send(method,video){
    const response=await fetch('/api/history',{
      method,credentials:'same-origin',cache:'no-store',redirect:'error',keepalive:true,
      signal:window.AbortSignal?.timeout?.(9000),
      headers:{'content-type':'application/json','X-PlayMatrix-History':'1'},
      body:JSON.stringify({uid:account.uid,...(video?{consent:true,video}:{})})
    });
    if(response.status===401||response.status===403){
      generation++;
      location.reload();
      throw Error('Session changed');
    }
    if(!response.ok)throw Error('Unavailable');
    const result=await response.json();
    if(result.ok!==true||video&&!Number.isFinite(result.played))throw Error('Unconfirmed');
    return result;
  }
  function queuePlay(video){
    const version=generation,serial=++latest;
    const valid=()=>enabled&&generation===version;
    const label=video.title||(video.kind==='library'?'Library video':'YouTube · '+video.id);
    function show(state,title,detail){
      if(valid()&&serial===latest){receipt={state,title,detail};draw()}
    }
    show('saving','Saving to shared history…',label);
    writing=writing.then(async()=>{
      const delays=[0,1200,3500];
      for(const delay of delays){
        if(!valid())return;
        if(delay){
          await new Promise(done=>setTimeout(done,delay));
          if(!valid())return;
        }
        try{
          const result=await send('POST',video);
          const time=new Date(result.played).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
          show('saved','History saved',label+' · '+time);
          return;
        }catch{
          if(delay!==delays.at(-1))show('saving','Retrying history save…',label);
        }
      }
      if(valid()){
        show('error','Couldn’t save history','Check your connection, then pause and play again.');
        notify('Couldn’t save this play. You can keep watching.');
      }
    });
  }
  function playing(items,source='',info=''){
    if(!enabled)return;
    if(source!==context||info!==hint){
      if(source!==context){latest++;receipt=null}
      context=source;hint=info;draw();
    }
    const current=new Set();
    for(const item of items){
      if(item.state!=='playing'||!['library','video','shorts'].includes(item.kind))continue;
      const key=item.kind+'/'+item.id;
      current.add(key);
      if(last.has(key))continue;
      const {kind,id,title,state}=item;
      queuePlay({kind,id,title,state});
    }
    last=current;
  }
  function change(remember=true){
    generation++;
    enabled=toggle.checked;
    last.clear();receipt=null;hint='';context='';
    box.dataset.enabled=String(enabled);
    if(remember){
      window.sharingDefaults?.save({history:enabled});
      notify(enabled?'History sharing is on.':'History sharing is off. You can clear earlier shared plays at any time.');
    }else message.hidden=true;
    draw();
    document.dispatchEvent(new Event('playmatrix-history'));
  }
  document.addEventListener('playmatrix-preferences',()=>{
    const consent=window.sharingDefaults.get().history;
    if(enabled===consent){draw();return}
    toggle.checked=consent;
    change(false);
  });
  toggle.onchange=()=>change();
  clear.onclick=async()=>{
    if(!window.confirm('Stop sharing history in this browser and delete all watch history you shared with the owner? Your local history will stay on this device.'))return;
    toggle.checked=false;change();
    clear.disabled=toggle.disabled=true;
    try{
      await writing;
      await send('DELETE');
      notify('Shared watch history cleared.');
    }catch{notify('Couldn’t clear shared history. Try again.')}
    finally{clear.disabled=toggle.disabled=false}
  };
  return {enabled:()=>enabled,playing};
})();
