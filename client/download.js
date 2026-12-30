'use strict';
(function landing(){
  const byId=id=>document.getElementById(id);
  const menu=byId('menu'),links=byId('siteLinks');
  function navigation(show){
    menu.setAttribute('aria-expanded',String(show));
    links.classList.toggle('visible',show);
  }
  menu.onclick=()=>navigation(menu.getAttribute('aria-expanded')!=='true');
  document.addEventListener('click',e=>{if(!menu.contains(e.target))navigation(false)});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&links.classList.contains('visible')){navigation(false);menu.focus()}
  });
  // The fine lines trace the green wave motif in the PlayMatrix loading screen.
  for(let i=0;i<31;i++){
    const line=document.createElementNS('http://www.w3.org/2000/svg','path');
    line.setAttribute('d','M -10 '+(515+i*4.1)+' C 290 '+(680-i*3.2)+' 410 '+(545+i*7.7)+' 718 '+(488+i*4.2)+' S 1200 '+(-90+i*12)+' 1510 '+(78+i*9.8));
    line.setAttribute('opacity',String(.22+.6*Math.sin(i*Math.PI/31)));
    byId('strands').append(line);
  }
  const apple=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const device=apple?'ios':/Android/i.test(navigator.userAgent)?'android':'computer';
  const promptButton=byId('nativeInstall'),result=byId('installResult');
  let offer=null,selection=device;
  function select(key){
    selection=key;
    for(const button of document.querySelectorAll('[data-platform]')){
      const name=button.dataset.platform,active=name===key;
      button.setAttribute('aria-pressed',String(active));
      byId(name+'Panel').hidden=!active;
    }
    promptButton.hidden=!offer||selection!==device;
    result.hidden=selection!==device;
  }
  for(const b of document.querySelectorAll('[data-platform]'))b.onclick=()=>select(b.dataset.platform);
  for(const a of document.querySelectorAll('[data-pick]'))a.onclick=()=>select(a.dataset.pick);
  select(device);
  window.addEventListener('beforeinstallprompt',e=>{
    e.preventDefault();offer=e;select(selection);
  });
  window.addEventListener('appinstalled',()=>{
    offer=null;select(selection);
    result.textContent='Installed. Open PlayMatrix from your apps or home screen.';
  });
  promptButton.onclick=async()=>{
    if(!offer)return;
    const next=offer;
    offer=null;select(selection);result.textContent='';
    try{
      await next.prompt();
      const choice=await next.userChoice;
      if(!result.textContent)result.textContent=choice.outcome==='accepted'?'Installation requested. Look for PlayMatrix in your apps.':'Installation canceled. You can still watch in your browser.';
    }catch{result.textContent='Use your browser menu to install the web app.'}
  };
  byId('copy').onclick=async()=>{
    const url=location.origin+'/install';
    try{await navigator.clipboard.writeText(url);byId('copied').textContent='Link copied.'}
    catch{byId('copied').textContent=url}
  };

  const film=byId('film'),screen=byId('screen'),grid=byId('gridView');
  const cards=[...byId('chapters').querySelectorAll('button')];
  const playPause=byId('playPause'),big=byId('bigPlay'),watch=byId('watch'),seek=byId('seek');
  const speed=byId('speed'),full=byId('full'),error=byId('demoError');
  const seconds=Number(seek.max),section=seconds/cards.length;
  let current=0;
  function position(time){
    const index=Math.max(0,Math.min(cards.length-1,Math.floor(time/section)));
    seek.value=String(time);
    seek.style.setProperty('--progress',(100*time/seconds)+'%');
    const label='0:'+String(Math.floor(time)).padStart(2,'0');
    byId('elapsed').textContent=label;
    seek.setAttribute('aria-valuetext',label+' of 0:16');
    if(current===index)return;
    current=index;
    byId('sceneName').textContent=cards[index].getAttribute('aria-label');
    cards.forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
  }
  function sync(){
    const playing=!film.paused&&!film.ended;
    big.hidden=playing;
    const action=playing?'Pause demo':film.ended?'Replay demo':'Play demo';
    playPause.setAttribute('aria-label',action);
    big.setAttribute('aria-label',action);
    playPause.querySelector('use').setAttribute('href',playing?'#pause':'#play');
    watch.querySelector('use').setAttribute('href',playing?'#pause':'#play');
    byId('watchLabel').textContent=playing||film.ended?action:'Watch demo';
  }
  function closeGrid(){
    grid.hidden=true;
    for(const el of [playPause,seek,speed,byId('grid'),full,big])el.disabled=false;
  }
  function failed(){error.hidden=false;sync()}
  async function play(at){
    closeGrid();error.hidden=true;
    try{
      if(film.error)film.load();
      if(at!==undefined){film.currentTime=at;position(at)}
      else if(film.ended)film.currentTime=0;
      await film.play();
    }catch(e){if(e.name!=='AbortError')failed()}
  }
  function toggle(){if(film.paused||film.ended)play();else film.pause()}
  watch.onclick=()=>{
    if(film.paused&&!screen.classList.contains('expanded')&&!document.fullscreenElement)screen.scrollIntoView({block:'nearest'});
    toggle();
  };
  film.onclick=playPause.onclick=big.onclick=toggle;
  film.addEventListener('error',failed);
  for(const event of ['play','playing','pause','ended'])film.addEventListener(event,sync);
  film.addEventListener('timeupdate',()=>position(film.currentTime));
  seek.oninput=()=>{
    const time=Number(seek.value);
    film.currentTime=time;
    position(time);
    if(film.readyState===0&&film.paused)play(time);
  };
  speed.onclick=()=>{
    const speeds=[1,1.25,1.5,2,.5];
    film.playbackRate=speeds[(speeds.indexOf(film.playbackRate)+1)%speeds.length];
    speed.textContent=film.playbackRate+'×';
    speed.setAttribute('aria-label','Playback speed, '+film.playbackRate+' times');
  };
  cards.forEach((card,i)=>{
    const tile=card.cloneNode(true),name=document.createElement('span');
    tile.removeAttribute('aria-pressed');tile.classList.add('tile');
    name.textContent=card.getAttribute('aria-label');
    tile.append(name);grid.append(tile);
    card.onclick=()=>play(i*section);
    tile.onclick=()=>{play(i*section);playPause.focus({preventScroll:true})};
  });
  byId('grid').onclick=()=>{
    film.pause();grid.hidden=false;
    for(const el of [playPause,seek,speed,byId('grid'),full,big])el.disabled=true;
    byId('closeGrid').focus({preventScroll:true});
  };
  byId('closeGrid').onclick=()=>{closeGrid();byId('grid').focus({preventScroll:true})};
  function screenState(){
    const active=Boolean(document.fullscreenElement||screen.classList.contains('expanded'));
    full.setAttribute('aria-label',active?'Exit full screen':'Enter full screen');
    full.querySelector('use').setAttribute('href',active?'#collapse':'#expand');
  }
  function expand(active){
    screen.classList.toggle('expanded',active);
    document.body.classList.toggle('large',active);
    screenState();
  }
  full.onclick=async()=>{
    if(screen.classList.contains('expanded'))return expand(false);
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else if(screen.requestFullscreen)await screen.requestFullscreen();
      else expand(true);
    }catch{if(!document.fullscreenElement)expand(true)}
  };
  document.addEventListener('fullscreenchange',screenState);
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape')return;
    if(!grid.hidden)byId('closeGrid').click();
    else expand(false);
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)film.pause()});
  position(0);
})();
