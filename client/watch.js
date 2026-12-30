'use strict';

// A viewer can share future player events without enabling live presence.
// Never read the browser's saved links or local history here.
window.watchSharing=(()=>{
  const byId=id=>document.getElementById(id);
  const account=JSON.parse(decodeURIComponent(document.querySelector('meta[name=playnest-account]').content));
  if(!account?.uid)return {enabled:()=>false,playing(){} };
  const box=byId('watchOptions'),toggle=byId('sharePlays'),clear=byId('clearShared');
  const message=byId('historyMessage');
  let enabled=false,last=new Set(),writing=Promise.resolve();
  toggle.checked=false;
  box.hidden=false;
  function notify(text){message.textContent=text;message.hidden=!text}
  async function send(method,video){
    const response=await fetch('/api/history',{
      method,credentials:'same-origin',cache:'no-store',redirect:'error',keepalive:true,
      headers:{'content-type':'application/json','X-PlayMatrix-History':'1'},
      body:JSON.stringify({uid:account.uid,...(video?{consent:true,video}:{})})
    });
    if(response.status===401||response.status===403){location.reload();return}
    if(!response.ok)throw Error('Unavailable');
  }
  function playing(items){
    if(!enabled)return;
    const current=new Set();
    for(const item of items){
      if(item.state!=='playing'||!['library','video','shorts'].includes(item.kind))continue;
      const key=item.kind+'/'+item.id;
      current.add(key);
      if(last.has(key))continue;
      const {kind,id,title,state}=item;
      writing=writing.then(()=>enabled&&send('POST',{kind,id,title,state}))
        .catch(()=>notify('Couldn’t share this play. You can keep watching.'));
    }
    last=current;
  }
  function change(remember=true){
    enabled=toggle.checked;
    last.clear();
    box.dataset.enabled=String(enabled);
    if(remember){
      window.sharingDefaults?.save({history:enabled});
      notify(enabled?'History sharing is on.':'History sharing is off. You can clear earlier shared plays at any time.');
    }else message.hidden=true;
    document.dispatchEvent(new Event('playmatrix-history'));
  }
  document.addEventListener('playmatrix-preferences',()=>{
    const consent=window.sharingDefaults.get().history;
    if(enabled===consent)return;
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
