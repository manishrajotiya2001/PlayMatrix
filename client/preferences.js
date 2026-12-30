'use strict';

// Browser-local choices are scoped to the signed-in account. Preselect both
// in the first-use dialog, but publish only choices the viewer has confirmed.
(function(){
  const byId=id=>document.getElementById(id);
  const account=JSON.parse(decodeURIComponent(document.querySelector('meta[name=playnest-account]').content));
  if(!account?.uid)return;
  const key='playmatrix-sharing-v1:'+account.uid;
  const library=Boolean(byId('libraryProfile'));
  const warn=byId('prefsWarning');
  const choice=byId('sharingChoice'),liveOption=byId('defaultLive'),historyOption=byId('defaultHistory');
  const confirm=byId('enableSharing');
  function read(){
    try{
      const saved=JSON.parse(localStorage.getItem(key));
      if(saved?.uid===account.uid&&typeof saved.history==='boolean'&&typeof saved.live==='boolean')return saved;
    }catch{}
    return null;
  }
  let state=read();
  const active=()=>state||{uid:account.uid,live:false,history:false};
  function updateAction(){
    const live=liveOption.checked,history=historyOption.checked;
    confirm.textContent=live&&history?'Share both':live?'Share live activity':history?'Share history':'Save choices';
  }
  function show(){
    const settings=active();
    const live=!library&&settings.live,enabled=live||settings.history;
    const flag=byId('shareFlag');
    flag.hidden=!enabled;
    const label=live&&settings.history?'Live and history on':live?'Live on':settings.history?'History on':'Sharing off';
    flag.title=label;
    flag.textContent=settings.history&&!live?'History on':live&&!settings.history?'Live on':'Sharing on';
    const button=byId(library?'libraryAccount':'accountButton');
    button.setAttribute('aria-label', (button.title||'Account')+(enabled?', '+label:''));
    if(!library){
      byId('sharingStatus').textContent=label;
      byId('sharingStatus').dataset.active=String(enabled);
      byId('toggleBoth').textContent=live&&settings.history?'Turn both off':'Turn both on';
    }
    if(!state&&!choice.open){
      liveOption.checked=true;
      historyOption.checked=true;
      byId('sharingIdentity').textContent=account.email||account.name||'this account';
      updateAction();
      choice.showModal();
    }else if(state&&choice.open)choice.close();
  }
  function apply(){
    show();
    document.dispatchEvent(new Event('playmatrix-preferences'));
  }
  function save(change){
    state={uid:account.uid,live:active().live,history:active().history,...change};
    try{
      localStorage.setItem(key,JSON.stringify(state));
      warn.hidden=true;
    }catch{
      try{localStorage.removeItem(key)}catch{}
      warn.hidden=false;
      warn.textContent='Browser storage is unavailable. This choice only applies on this page.';
    }
    show();
  }
  window.sharingDefaults={save,get:()=>({...active()})};
  function choose(live,history){
    save({live,history});
    document.dispatchEvent(new Event('playmatrix-preferences'));
  }
  liveOption.onchange=historyOption.onchange=updateAction;
  confirm.onclick=()=>choose(liveOption.checked,historyOption.checked);
  byId('declineSharing').onclick=()=>choose(false,false);
  choice.oncancel=e=>{e.preventDefault();choose(false,false)};
  if(library){
    byId('libraryIdentity').textContent=account.email||account.name||'Signed in';
    byId('libraryAccount').onclick=()=>byId('libraryProfile').showModal();
    byId('closeProfile').onclick=()=>byId('libraryProfile').close();
  }else{
    byId('toggleBoth').onclick=()=>{
      const both=active().live&&active().history;
      choose(!both,!both);
    };
  }
  window.addEventListener('storage',event=>{
    if(event.key!==key&&event.key!==null)return;
    state=read();
    apply();
  });
  apply();
})();
