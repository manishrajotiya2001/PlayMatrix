'use strict';

// Preferences belong to one signed-in viewer on this browser. An unset
// choice never starts sharing. A second tab can revoke consent immediately.
(function(){
  const byId=id=>document.getElementById(id);
  const account=JSON.parse(decodeURIComponent(document.querySelector('meta[name=playnest-account]').content));
  if(!account?.uid)return;
  const key='playmatrix-sharing-v1:'+account.uid;
  const library=Boolean(byId('libraryProfile'));
  const warn=byId('prefsWarning');
  let state;
  function read(){
    try{
      const saved=JSON.parse(localStorage.getItem(key));
      if(saved?.uid===account.uid&&typeof saved.history==='boolean'&&typeof saved.live==='boolean')return saved;
    }catch{}
    return {uid:account.uid,live:false,history:false,unset:true};
  }
  function show(){
    const live=!library&&state.live,enabled=live||state.history;
    const flag=byId('shareFlag');
    flag.hidden=!enabled;
    const label=live&&state.history?'Live and history on':live?'Live on':state.history?'History on':'Sharing off';
    flag.title=label;
    flag.textContent=state.history&&!live?'History on':live&&!state.history?'Live on':'Sharing on';
    const button=byId(library?'libraryAccount':'accountButton');
    button.setAttribute('aria-label', (button.title||'Account')+(enabled?', '+label:''));
    if(library)return;
    byId('sharingChoice').hidden=!state.unset;
    byId('sharingStatus').textContent=label;
    byId('sharingStatus').dataset.active=String(enabled);
  }
  function apply(){
    show();
    document.dispatchEvent(new Event('playmatrix-preferences'));
  }
  function save(change){
    state={uid:account.uid,live:state.live,history:state.history,...change};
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
  state=read();
  window.sharingDefaults={save,get:()=>({...state})};
  if(library){
    byId('libraryIdentity').textContent=account.email||account.name||'Signed in';
    byId('libraryAccount').onclick=()=>byId('libraryProfile').showModal();
    byId('closeProfile').onclick=()=>byId('libraryProfile').close();
  }else{
    function decide(yes){
      save({live:yes,history:yes});
      apply();
      byId('sharingPanel').querySelector('summary').focus();
    }
    byId('enableSharing').onclick=()=>decide(true);
    byId('declineSharing').onclick=()=>decide(false);
  }
  window.addEventListener('storage',event=>{
    if(event.key!==key&&event.key!==null)return;
    state=read();
    apply();
  });
  apply();
})();
