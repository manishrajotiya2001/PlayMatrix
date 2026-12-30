'use strict';
(function(){
  const meta=document.querySelector('meta[name=playnest-account]');
  if(!meta?.content||meta.content.startsWith('__'))return;
  const account=JSON.parse(decodeURIComponent(meta.content));
  if(!account?.owner)return;
  async function lock(){
    // Invalidate the server session before leaving the owner's account.
    const response=await fetch('/api/admin/session',{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',
      headers:{'Content-Type':'application/json','X-PlayMatrix-Admin':'1'},body:JSON.stringify({action:'lock'})});
    if(!response.ok&&response.status!==401&&response.status!==403)throw Error('Lock unavailable');
    try{localStorage.setItem('playmatrix-admin-locked',String(Date.now()))}catch{}
  }
  if(account.unlocked)window.addEventListener('storage',event=>{
    if(event.key==='playmatrix-admin-locked'){
      document.body.hidden=true;
      location.reload();
    }
  });
  const button=document.getElementById('lockAdmin');
  if(button)button.onclick=async()=>{
    button.disabled=true;
    try{await lock();location.replace('/admin')}
    catch{button.disabled=false;button.textContent='Retry lock'}
  };
  for(const link of document.querySelectorAll('a[href^="/signout-with-chatgpt"]')){
    link.addEventListener('click',async e=>{
      e.preventDefault();
      try{await lock()}catch{}
      window.top.location.href=link.href;
    });
  }
})();
