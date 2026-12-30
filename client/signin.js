'use strict';

// Only the tab where a viewer chose a sign-in action can apply that choice.
// If the browser blocks storage, use the normal signed-in review instead.
(function(){
  const get=id=>document.getElementById(id);
  const start=get('startSignIn'),privateSignIn=get('privateSignIn');
  const live=get('defaultLive'),history=get('defaultHistory');
  const key='playmatrix-signin-choice';
  if(window.top!==window||!window.crypto?.randomUUID)return;
  try{sessionStorage.removeItem(key)}catch{return}
  function label(){
    start.textContent=live.checked&&history.checked?'Sign in and share both':
      live.checked?'Sign in and share live activity':history.checked?'Sign in and share history':'Sign in without sharing videos';
    privateSignIn.hidden=!live.checked&&!history.checked;
  }
  function signIn(event,shareLive,shareHistory){
    if(!event.isTrusted)return;
    const link=event.currentTarget;
    const login=new URL(link.href);
    const target=new URL(login.searchParams.get('return_to'),location.origin);
    const id=window.crypto.randomUUID();
    try{
      sessionStorage.setItem(key,JSON.stringify({id,live:shareLive,history:shareHistory,created:Date.now()}));
    }catch{
      event.preventDefault();
      get('signinChoices').hidden=privateSignIn.hidden=true;
      start.textContent='Sign in and review settings';
      start.onclick=null;
      return;
    }
    target.searchParams.set('pm_choice',id);
    login.searchParams.set('return_to',target.pathname+target.search);
    // Let the hosted sign-in anchor navigate the top-level tab as usual.
    link.href=login.href;
  }
  live.onchange=history.onchange=label;
  start.onclick=event=>signIn(event,live.checked,history.checked);
  privateSignIn.onclick=event=>signIn(event,false,false);
  start.setAttribute('aria-describedby','signinSharing liveSummary watchSummary');
  get('signinChoices').hidden=false;
  label();
})();
