'use strict';
(function(){
  const byId=id=>document.getElementById(id);
  const form=byId('unlockForm'),password=byId('adminPassword'),confirm=byId('confirmPassword');
  const submit=byId('unlockButton'),error=byId('unlockError');
  const {action,salt}=form.dataset;
  confirm.required=action==='setup';
  function warn(message){error.hidden=false;error.textContent=message}
  form.onsubmit=async event=>{
    event.preventDefault();
    if(submit.disabled)return;
    if(password.value.trim().length<12)return warn('Use at least 12 characters.');
    if(action==='setup'&&confirm.value!==password.value)return warn('The passwords do not match.');
    error.hidden=true;
    submit.disabled=true;
    try{
      const bytes=new TextEncoder();
      const key=await crypto.subtle.importKey('raw',bytes.encode(password.value),'PBKDF2',false,['deriveBits']);
      const result=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes.encode(salt),iterations:600000},key,256);
      const proof=Array.from(new Uint8Array(result),b=>b.toString(16).padStart(2,'0')).join('');
      const response=await fetch('/api/admin/session',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
        headers:{'Content-Type':'application/json','X-PlayMatrix-Admin':'1'},body:JSON.stringify({action,salt,proof})});
      if(!response.ok){
        const info=await response.json();
        warn(info.error||'Unable to unlock. Please try again.');
        return;
      }
      const check=await fetch('/api/admin/session',{cache:'no-store',credentials:'same-origin',redirect:'error'});
      if(!check.ok)return warn('Your password was accepted. Allow cookies for PlayMatrix, then reload to sign in.');
      location.replace(location.hash==='#history'?'/admin#history':location.pathname==='/accounts'?'/accounts':'/admin');
    }catch{warn('Unable to unlock the portal. Check your connection and try again.')}
    finally{password.value='';confirm.value='';submit.disabled=false}
  };
})();
