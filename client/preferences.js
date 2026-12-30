'use strict';

// Use the sign-in choice before starting either reporter. Only the owner
// can automatically enable their own reports on the first visit after upgrade.
(function(){
  const byId=id=>document.getElementById(id);
  const account=JSON.parse(decodeURIComponent(document.querySelector('meta[name=playnest-account]').content));
  if(!account?.uid)return;
  const key='playmatrix-sharing-v1:'+account.uid;
  const library=Boolean(byId('libraryProfile'));
  const warn=byId('prefsWarning');
  const choice=byId('sharingChoice'),liveOption=byId('defaultLive'),historyOption=byId('defaultHistory');
  const confirm=byId('enableSharing'),keep=byId('declineSharing');
  const defaults={live:true,history:true};
  function read(){
    try{
      const saved=JSON.parse(localStorage.getItem(key));
      if(saved?.uid===account.uid&&typeof saved.history==='boolean'&&typeof saved.live==='boolean')return saved;
    }catch{}
    return null;
  }
  // A URL alone never supplies a preference. Match a short-lived, single-use
  // choice made in this tab before the hosted sign-in redirect.
  function signInChoice(){
    if(typeof location==='undefined')return;
    const query=new URLSearchParams(location.search);
    const id=query.get('pm_choice');
    const pending='playmatrix-signin-choice';
    try{
      if(id){
        query.delete('pm_choice');
        const clean=location.pathname+(query.size?'?'+query:'')+location.hash;
        history.replaceState(history.state,'',clean);
      }
      const decision=JSON.parse(sessionStorage.getItem(pending));
      if(!decision)return;
      sessionStorage.removeItem(pending);
      if(state?.changedAt>decision.created)return;
      const age=Date.now()-decision.created;
      // An interrupted return must never silently undo a request for privacy.
      // Pause for review without granting new permissions from a stale URL.
      if(!id||decision.id!==id||!Number.isFinite(decision.created)||age<0||age>10*60*1000||
         typeof decision.live!=='boolean'||typeof decision.history!=='boolean')return {review:true};
      return {live:decision.live,history:decision.history};
    }catch{}
  }
  let state=read();
  const owner=account.owner===true;
  byId('accountRole').textContent=owner?'Owner':'Viewer';
  byId('accountRole').dataset.owner=String(owner);
  const active=()=>state||{uid:account.uid,live:false,history:false};
  function updateAction(){
    const live=liveOption.checked,history=historyOption.checked;
    confirm.textContent=live&&history?(state?'Turn both on':'Share both'):
      live?'Share live activity':history?'Share history':'Turn both off';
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
      const both=live&&settings.history;
      byId('toggleBoth').textContent=both?'Turn both off':'Turn both on';
      byId('toggleBoth').className=both?'secondary':'primary';
    }
    const saved=byId('prefsSaved');
    saved.hidden=!state||!warn.hidden;
    if(!saved.hidden)saved.textContent='Saved in this browser';
    const review=!state||(!state.reviewedDefaults&&(!state.live||!state.history));
    if(!review){
      if(choice.open)choice.close();
      return;
    }
    liveOption.checked=defaults.live;
    historyOption.checked=defaults.history;
    byId('sharingIdentity').textContent=account.email||account.name||'this account';
    byId('choiceHeading').textContent=state?'Review sharing settings':'Share with the owner?';
    const current=byId('currentSharing');
    current.hidden=!state;
    if(state){
      current.textContent=state.live?'Currently sharing live activity only.':
        state.history?'Currently sharing watch history only.':'Both settings are currently off.';
    }
    keep.textContent=state&&(state.live||state.history)?'Keep my settings':'Keep both off';
    updateAction();
    if(!choice.open)choice.showModal();
  }
  function apply(){
    show();
    document.dispatchEvent(new Event('playmatrix-preferences'));
  }
  function save(change){
    state={...active(),...change,uid:account.uid,reviewedDefaults:true,changedAt:Date.now()};
    if(owner)state.ownerDefaultsApplied=true;
    try{
      const serialized=JSON.stringify(state);
      localStorage.setItem(key,serialized);
      if(localStorage.getItem(key)!==serialized)throw Error('Storage unavailable');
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
  keep.onclick=()=>choose(active().live,active().history);
  choice.oncancel=e=>{e.preventDefault();keep.onclick()};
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
    warn.hidden=true;
    apply();
  });
  const decision=signInChoice();
  if(decision?.review){
    state=null;
    apply();
    byId('choiceHeading').textContent='Confirm your sign-in settings';
  }else if(decision)choose(decision.live,decision.history);
  else if(owner&&!state?.ownerDefaultsApplied&&!state?.changedAt){
    // Apply once even when the old setup window stored "off" on dismissal.
    // An owner turning either option off from now on keeps that choice.
    choose(defaults.live,defaults.history);
  }else apply();
})();
