'use strict';
(function launch(){
  // Some embedded browsers disable this API. The test player still works there.
  try{
    if('serviceWorker' in navigator&&window.isSecureContext){
      navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{});
    }
  }catch{}
  const appMode=window.matchMedia('(display-mode: standalone)');
  const inApp=()=>appMode.matches||navigator.standalone===true;
  let prompt=null;
  const element=id=>document.getElementById(id);
  const install=element('installApp');
  const status=element('installStatus');
  const isInstallPage=Boolean(install);
  function sync(){
    const running=inApp();
    document.querySelectorAll('[data-setup]').forEach(a=>{
      a.textContent=running?'Test playback':'Install & test';
      a.href=running?'/install#test':'/install';
    });
    if(!isInstallPage)return;
    element('pageHeading').textContent=running?'PlayMatrix is running':'Install PlayMatrix';
    element('appMode').textContent=running?'App window':'Browser';
    element('installHeading').textContent=running?'Share PlayMatrix':'Set up your device';
    element('instructions').hidden=running;
    element('intro').textContent=running?'Play a short test clip or open the player and sign in.':'Launch the player from your home screen or desktop. You’ll need an internet connection.';
    install.hidden=running||!prompt;
  }
  sync();
  appMode.addEventListener?.('change',sync);
  if(!isInstallPage)return;
  const ua=navigator.userAgent;
  const ios=/iPhone|iPad|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const device=ios?'ios':/Android/i.test(ua)?'android':'desktop';
  const options=document.querySelectorAll('[data-for]');
  function choose(active){
    for(const option of options){
      const name=option.dataset.for;
      option.setAttribute('aria-pressed',String(name===active));
      element(name+'Steps').hidden=name!==active;
    }
  }
  options.forEach(btn=>btn.onclick=()=>choose(btn.dataset.for));
  choose(device);
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();prompt=event;sync();
  });
  window.addEventListener('appinstalled',()=>{
    prompt=null;sync();
    element('instructions').hidden=true;
    status.textContent='Installed. Open PlayMatrix from your home screen or apps list.';
  });
  install.onclick=async()=>{
    if(!prompt)return;
    const offer=prompt;
    prompt=null;install.hidden=true;
    status.textContent='Follow the installation prompt.';
    try{
      await offer.prompt();
      const choice=await offer.userChoice;
      if(choice.outcome==='dismissed')status.textContent='Installation canceled. You can still use the browser or install later.';
      else if(status.textContent==='Follow the installation prompt.')status.textContent='Installation requested. Look for PlayMatrix in your apps.';
    }catch{status.textContent='Use the browser menu to install. See the steps below.'}
  };
  element('copyInstall').onclick=async()=>{
    const link=location.origin+'/install';
    try{await navigator.clipboard.writeText(link);element('copyStatus').textContent='Link copied.'}
    catch{element('copyStatus').textContent=link}
  };

  const video=element('testClip'),run=element('runTest'),result=element('testResult');
  let passed=false;
  function failure(){
    passed=false;
    result.textContent='Couldn’t play the sample. Check your connection or try another browser.';
    result.dataset.state='error';
    run.textContent='Retry test';run.disabled=false;
  }
  run.onclick=async()=>{
    passed=false;
    result.textContent='Starting the video…';result.dataset.state='loading';
    run.disabled=true;
    try{
      if(video.error)video.load();
      video.currentTime=0;
      await video.play();
    }catch{failure()}
  };
  video.addEventListener('timeupdate',()=>{
    if(!passed&&!video.paused&&video.currentTime>=.35&&video.videoWidth>0&&video.readyState>=2){
      passed=true;
      result.textContent='Video is playing on this device.';
      result.dataset.state='pass';
      run.disabled=false;run.textContent='Restart test';
    }
  });
  video.addEventListener('playing',()=>{
    if(passed)result.textContent='Video is playing on this device.';
    else if(video.currentTime===0)result.textContent='Starting the video…';
  });
  video.addEventListener('waiting',()=>{if(!passed)result.textContent='Waiting for video data…'});
  video.addEventListener('pause',()=>{run.disabled=false;if(!video.ended)result.textContent='Video paused. Press play to continue.'});
  video.addEventListener('ended',()=>{
    if(!passed){failure();return}
    result.dataset.state='pass';result.textContent='Playback test complete.';
    run.disabled=false;run.textContent='Replay test';
  });
  video.addEventListener('error',failure);
})();
