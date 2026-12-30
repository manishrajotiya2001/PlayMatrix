'use strict';

const $ = id => document.getElementById(id);
const icon = (name) => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+glyphs[name]+'</svg>';
const safe = val => String(val).replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const ytLogo='<svg aria-hidden="true" class="yt-logo" viewBox="0 0 32 23"><path fill="#ff1931" d="M31 4.1C30.6 2.5 29.4 1.3 27.8.9 25.1.2 16 .2 16 .2S6.9.2 4.2.9C2.6 1.3 1.4 2.5 1 4.1.3 6.9.3 11.5.3 11.5s0 4.6.7 7.4c.4 1.6 1.6 2.8 3.2 3.2 2.7.7 11.8.7 11.8.7s9.1 0 11.8-.7c1.6-.4 2.8-1.6 3.2-3.2.7-2.8.7-7.4.7-7.4s0-4.6-.7-7.4Z"/><path fill="white" d="M13 6.8v9.4l8-4.7Z"/></svg>';
const igLogo='<svg aria-hidden="true" class="ig-logo" viewBox="0 0 24 24"><rect x="0" y="0" width="24" height="24" rx="6.5" fill="#cf2566"/><foreignObject width="24" height="24"><div xmlns="http://www.w3.org/1999/xhtml" style="background:radial-gradient(circle at 26% 104%,#ffd25e 0%,#ff5e38 32%,#e02982 58%,#a32ecc 76%,#515bd4);height:100%;border-radius:27%"></div></foreignObject><g stroke="white" stroke-width="2" fill="none"><rect x="4" y="4" width="16" height="16" rx="4.6"/><circle cx="12" cy="12" r="3.8"/></g><circle fill="white" cx="17.1" cy="6.95" r="1.1"/></svg>';
const logo = item => item.native?icon(item.file?'MonitorPlay':'Link2'):item.platform==='YouTube'?ytLogo:igLogo;
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));

const starter = [
  ['https://www.youtube.com/watch?v=fyOVKyaKJq4','Switzerland in 4K','Scenic Relaxation','alps','Switzerland 4K – Scenic Relaxation Film'],
  ['https://www.youtube.com/watch?v=PTvhtkB2Bg0','Tokyo Night Walk','AKI46POV','tokyo','Tokyo Night Walk – Shinjuku in the Rain'],
  ['https://www.youtube.com/watch?v=2ihYj82mREE','Iceland From Above','Dreamfast','iceland','VAST – Cinematic Drone Flight in Iceland']
].map(([url,title,creator,cover,heading])=>({...Media.parse(url),title,creator,cover,heading}));
const activeAccount=(()=>{
  try{
    const raw=document.querySelector('meta[name=playnest-account]')?.content;
    if(!raw || raw.startsWith('__'))return null;
    return JSON.parse(decodeURIComponent(raw));
  }catch{return null}
})();
const storageKey=activeAccount?'playnest-v2:'+activeAccount.uid:'playmatrix-guest-v1';
let data;
try {
  data=JSON.parse(localStorage.getItem(storageKey));
  // The previous version was owner-only. Preserve that browser's library
  // for the owner while keeping new accounts in separate namespaces.
  if(!data && activeAccount?.owner){
    const original=localStorage.getItem('playnest-v1');
    if(original){
      data=JSON.parse(original);
      localStorage.setItem(storageKey,original);
      localStorage.removeItem('playnest-v1');
    }
  }
} catch {}
function restore(list) {
  if(!Array.isArray(list)) return [];
  return list.flatMap(value=>{
    const parsed=Media.parse(value?.url);
    if(!parsed) return [];
    const curated=starter.find(x=>x.key===parsed.key);
    return [{...curated,...parsed,title:typeof value.title==='string'?value.title:curated?.title,
      creator:typeof value.creator==='string'?value.creator:curated?.creator, heading:value.renamed?null:curated?.heading,
      renamed:!!value.renamed, opened:Number(value.opened)||0}];
  });
}
const sampleRevision=2;
function initialTabs(state){
  const samples=()=>starter.map(item=>({...item}));
  if(!Array.isArray(state?.queue))return samples();
  if(state.sampleRevision===sampleRevision)return restore(state.queue);
  // Earlier versions cached the two featured Reels alongside the other tabs.
  // Migrate just those samples. Saved videos, history and playlists are separate.
  const retired=new Map([['ig-C3XrIkehuO2','bali'],['ig-DClQcIboJDr','lights']]);
  const remaining=state.queue.filter(item=>{
    const cover=retired.get(Media.parse(item?.url)?.key);
    return !cover||item.renamed||(state.demo===false&&item.cover!==cover);
  });
  if(state.demo&&state.queue.length&&!remaining.length)return samples();
  return restore(remaining);
}
let queue=initialTabs(data);
let saved=restore(data?.saved), historyList=restore(data?.history);
let current=queue.find(v=>v.key===data?.key) || queue[0] || null;
let page='player',theme=data?.theme==='light'?'light':'dark', isLoaded=false;
let noticeTimeout,dragKey;
let multi=Boolean(data?.multi && queue.length>1);
let demo=data?.demo ?? !Array.isArray(data?.queue);
function save() {
  const persistent=queue.filter(v=>!v.native);
  try {localStorage.setItem(storageKey,JSON.stringify({sampleRevision,queue:persistent,saved,history:historyList,key:current?.native?null:current?.key,theme,multi:multi&&persistent.length>1,demo}))}
  catch {$('storageWarning').hidden=false}
}
function notice(message) {
  clearTimeout(noticeTimeout);
  $('toast').textContent=message;
  $('toast').hidden=false;
  noticeTimeout=setTimeout(()=>$('toast').hidden=true,3000);
}
function applyTheme() {
  document.documentElement.dataset.theme=theme;
  document.querySelector('meta[name=theme-color]').content=theme==='dark'?'#0e1012':'#f6f8fa';
  $('theme').innerHTML=icon(theme==='dark'?'Sun':'Moon');
  $('theme').title='Switch to '+(theme==='dark'?'light':'dark')+' mode';
  $('theme').setAttribute('aria-label',$('theme').title);
}
$('theme').onclick=()=>{theme=theme==='dark'?'light':'dark';applyTheme();save()};
const isSaved = item => saved.some(v=>v.key===item.key);
const title = item => item.title || ({video:'YouTube video',shorts:'YouTube Short',reel:'Instagram Reel',p:'Instagram post',tv:'Instagram video'})[item.kind]+' · '+item.id;
const source = item => '<span class="source">'+logo(item)+item.platform+'</span>';
const more = item => '<button type="button" class="more round" aria-expanded="false" aria-label="Options for '+safe(title(item))+'">'+icon('EllipsisVertical')+'</button>';
function thumb(item) {
  if(item.native)return '<span class="thumb fileThumb">'+logo(item)+'</span>';
  const yt=item.platform==='YouTube';
  const src=item.cover?'assets/'+(item.cover==='alps'?'alps-small':item.cover)+'.webp':yt?'https://i.ytimg.com/vi/'+item.id+'/mqdefault.jpg':'';
  return '<span class="thumb '+(yt?'yt':'ig')+'"><span class="platformLogo">'+logo(item)+'</span>'+
    (src?'<img alt="" loading="lazy" src="'+src+'">':'')+'</span>';
}
document.addEventListener('error',event=>{
  if(event.target.matches?.('.thumb img'))event.target.remove();
},true);
function recordOpen(item) {
  if(item.native)return;
  historyList=[{...item,opened:Date.now()},...historyList.filter(v=>v.key!==item.key)].slice(0,100);
  save();
}
function renderNow() {
  const item=current;
  const box=$('now');
  box.hidden=!item;
  if(!item) {box.replaceChildren();return}
  if(item.native){NativeMedia.render(box,item);return}
  const marked=isSaved(item);
  box.innerHTML='<div class="meta"><div class="info"><h1>'+safe(item.heading||title(item))+'</h1>'+
    '<div class="creator">'+(item.creator?'<span>'+safe(item.creator)+'</span><i></i>':'')+
    '<a id="original" href="'+item.url+'" target="_blank" rel="noopener">Open on '+item.platform+icon('ExternalLink')+'</a></div></div>'+
    '<div class="actions"><button class="action '+(marked?'bookmarked':'')+'" id="saveVideo" aria-pressed="'+marked+'">'+icon('Bookmark')+(marked?'Saved':'Save')+'</button>'+
    '<button class="action" id="share">'+icon('Share2')+'Share</button></div></div>';
  $('saveVideo').onclick=()=>{toggleSave(item);$('saveVideo').focus({preventScroll:true})};
  $('share').onclick=()=>share(item);
  $('original').onclick=()=>recordOpen(item);
}
// Keep a single native frame per visible video. Layout changes never autoplay.
const frameMedia=new WeakMap();
let frameId=0;
function mediaFrame(item){
  if(item.native)return NativeMedia.frame(item);
  const frame=document.createElement('iframe');
  frame.title=item.platform+' player — '+title(item);
  frame.className='playerFrame';
  frame.referrerPolicy='strict-origin-when-cross-origin';
  frame.allow='accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen';
  frame.allowFullscreen=true;
  const src=new URL(Media.embed(item));
  if(activeAccount && item.platform==='YouTube'){
    frame.id='video-frame-'+(++frameId);
    src.searchParams.set('enablejsapi','1');
    src.searchParams.set('origin',location.origin);
  }
  frameMedia.set(frame,item);
  frame.src=src.href;
  return frame;
}
let wallSignature='';
function syncWall(){
  const wall=$('wall');
  if(queue.length<2)multi=false;
  const show=multi && page==='player';
  $('player').classList.toggle('multi',show);
  $('layout').disabled=queue.length<2;
  $('layout').innerHTML=multi?icon('PanelTop')+'Single view':icon('LayoutGrid')+'Grid view';
  $('layout').title=queue.length<2?'Open two or more tabs to use grid view':multi?'Show the selected video':'Watch up to four videos side by side';
  $('layout').setAttribute('aria-pressed',String(multi));
  wall.hidden=!show;
  if(!show){
    if(wallSignature){wallSignature='';wall.replaceChildren()}
    return;
  }
  $('stage').replaceChildren();
  isLoaded=false;
  const index=queue.indexOf(current);
  const start=Math.floor(Math.max(index,0)/4)*4;
  const group=queue.slice(start,start+4);
  const signature=JSON.stringify(group.map(v=>v.url));
  if(!wallSignature){
    wall.replaceChildren();
    const controls=document.createElement('div');controls.className='wallTools';
    const description=document.createElement('p');
    description.textContent='Press Play in each player to start watching.';
    controls.append(description);
    const pagination=document.createElement('div');
    pagination.className='pager';
    controls.append(pagination);
    wall.append(controls);
    const area=document.createElement('div');
    area.className='players';
    wall.append(area);
  }
  if(signature!==wallSignature){
    wallSignature=signature;
    const area=wall.querySelector('.players');
    area.dataset.cols=group.length;
    area.classList.toggle('landscape',group.some(v=>v.kind==='video'));
    const existing=new Map();
    for(const pane of area.querySelectorAll('.pane')){
      if(!group.some(item=>item.url===pane.dataset.link))pane.remove();
      else existing.set(pane.dataset.link,pane);
    }
    group.forEach((item,index)=>{
      const old=existing.get(item.url);
      if(old){old.style.order=index;return}
      const pane=document.createElement('article');pane.className='pane';
      pane.dataset.link=item.url;
      pane.style.order=index;
      const top=document.createElement('div');top.className='paneTop';
      top.innerHTML=logo(item)+'<button class="paneName" title="Switch to single view"></button>'+
        (item.native?'':'<a class="round" href="'+safe(item.url)+'" target="_blank" rel="noopener" aria-label="Open on '+item.platform+'" title="Open on '+item.platform+'">'+icon('ExternalLink')+'</a>'+
        '<button class="round" title="Share" aria-label="Share video">'+icon('Share2')+'</button>')+
        '<button class="round" title="Close tab" aria-label="Close tab">'+icon('X')+'</button>';
      top.querySelector('.paneName').onclick=()=>{multi=false;select(item,false)};
      if(!item.native){
        top.querySelector('a').onclick=()=>recordOpen(item);
        top.querySelector('button[title="Share"]').onclick=()=>share(item);
      }
      top.querySelector('button[title="Close tab"]').onclick=()=>removeItem(item);
      const display=document.createElement('div');
      display.className='screen '+(item.kind==='video'?'wideScreen':'tallScreen');
      display.append(mediaFrame(item));
      pane.append(top,display);
      area.append(pane);
    });
    historyList=[...group.filter(v=>!v.native).map(v=>({...v,opened:Date.now()})),...historyList.filter(v=>!group.some(u=>u.key===v.key))].slice(0,100);
    save();
  }
  const pager=wall.querySelector('.pager');
  pager.hidden=queue.length<=4;
  if(!pager.hidden){
    pager.innerHTML='<button class="round" aria-label="Previous group">'+icon('ChevronLeft')+'</button><span>'+(start+1)+'–'+(start+group.length)+' of '+queue.length+'</span><button class="round" aria-label="Next group">'+icon('ChevronRight')+'</button>';
    pager.firstElementChild.disabled=start===0;
    pager.lastElementChild.disabled=start+4>=queue.length;
    pager.firstElementChild.onclick=()=>select(queue[start-4],false);
    pager.lastElementChild.onclick=()=>select(queue[start+4],false);
  }
  wall.querySelectorAll('.pane').forEach(pane=>{
    const i=Number(pane.style.order);
    pane.classList.toggle('focused',group[i].key===current.key);
    pane.querySelector('.paneName').textContent=title(group[i]);
  });
}
$('layout').onclick=()=>{
  if(queue.length<2)return;
  multi=!multi;
  if(!multi)loadPlayer();
  renderQueue(true);renderNow();save();
  if(multi && $('queue').getBoundingClientRect().top<0)$('queue').scrollIntoView({block:'start'});
};
function showPoster(){
  isLoaded=false;
  const box=$('stage');
  box.className='stage';
  if(!current){
    box.innerHTML='<div class="empty">'+icon('MonitorPlay')+'<h2>Ready when you are</h2><p>Open a video file, drop it here or paste a video link above.</p><button class="secondary" id="startAdding">Add a link</button></div>';
    $('startAdding').onclick=()=>$('url').focus();
    return;
  }
  if(multi && queue.length>1){box.replaceChildren();return}
  if(!current.cover) {loadPlayer(false);return}
  const item=current;
  box.innerHTML='<button class="poster" type="button" aria-label="Load '+safe(title(item))+' in the '+item.platform+' player" title="Load the '+item.platform+' player">'+
    '<img alt="" class="backdrop" fetchpriority="high" src="assets/'+item.cover+'.webp"><span class="origin">'+logo(item)+item.platform+'</span>'+
    '<span class="play"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6.2 4.2c0-2.2 2.45-3.55 4.3-2.44l18 11.74c1.84 1.1 1.84 3.9 0 5l-18 11.74c-1.85 1.11-4.3-.24-4.3-2.44z" fill="currentColor"/></svg></span></button>';
  box.querySelector('.poster').onclick=()=>loadPlayer(true);
}
function loadPlayer(record=true) {
  const item=current;
  if(!item || (multi && queue.length>1))return;
  const instagram=item.platform==='Instagram';
  const box=$('stage');
  box.replaceChildren();
  box.className='stage'+(instagram?' portrait':item.kind==='shorts'?' shorts':'');
  if(instagram && item.cover){
    const bg=new Image();
    bg.alt='';bg.src='assets/'+item.cover+'.webp';bg.className='backdrop';box.append(bg);
  }
  box.append(mediaFrame(item));
  isLoaded=true;
  if(record)recordOpen(item);
}
function select(item, reveal=true) {
  PlayerMirrors.stop();
  let existing=queue.find(v=>v.key===item.key);
  if(!existing){existing={...item};queue.unshift(existing)}
  const different=current?.key!==item.key;
  current=existing;
  if(page!=='player') location.hash='player';
  if(multi && queue.length>1) recordOpen(current);
  else if(different || !isLoaded) loadPlayer();
  else recordOpen(current);
  save();renderNow();renderQueue(true);
  if(reveal&&current?.native&&!multi)NativeMedia.start();
  if(multi && reveal && page==='player'){
    const pane=$('wall').querySelector('.focused');
    if(pane)pane.scrollIntoView({block:'nearest'});
  }
  if(!multi && reveal && matchMedia('(max-width:840px)').matches){
    requestAnimationFrame(()=>{if($('stage').getBoundingClientRect().top<0)$('stage').scrollIntoView({block:'start'})});
  }
}
function move(index,to){
  if(index<0||to<0||to>=queue.length||index===to)return;
  queue.splice(to,0,...queue.splice(index,1));save();renderQueue();
}
function renderQueue(reveal=false) {
  syncWall();
  const index=queue.findIndex(item=>item.key===current?.key);
  $('count').textContent=queue.length;
  $('previous').disabled=index<=0;
  $('next').disabled=index<0||index===queue.length-1;
  const list=$('queueList');
  if(!queue.length){
    list.innerHTML='<div class="empty">'+icon('ListVideo')+'<h2>No tabs open</h2><button id="restore" class="secondary">Load sample videos</button></div>';
    $('restore').onclick=restoreSamples;
    return;
  }
  const oldScroll=list.scrollTop,oldLeft=list.scrollLeft;
  const rows=queue.map((item,i)=>{
    const active=item.key===current?.key;
    const row=document.createElement('div');
    row.className='qline'+(active?' selected':'');
    row.draggable=true;
    row.innerHTML='<span class="grip" aria-hidden="true" title="Drag to reorder">'+
      (active?'<span class="bars"><b></b><b></b><b></b></span>':icon('GripVertical'))+
      '</span><button class="pick" aria-label="Load '+safe(title(item))+'" '+(active?'aria-current="true"':'')+'>'+thumb(item)+
      '<span class="qinfo"><span class="qtitle">'+safe(title(item))+'</span>'+source(item)+'</span></button>'+more(item);
    row.querySelectorAll('img').forEach(img=>img.draggable=false);
    row.querySelector('.pick').onclick=()=>select(item);
    row.querySelector('.more').onclick=e=>itemMenu(e.currentTarget,item,'player');
    row.ondragstart=e=>{dragKey=item.key;e.dataTransfer.setData('text/plain',item.native?'PlayMatrix tab':item.url);e.dataTransfer.effectAllowed='move';row.classList.add('dragging')};
    row.ondragover=e=>{if(dragKey){e.preventDefault();row.classList.add('over')}};
    row.ondragleave=e=>{if(!row.contains(e.relatedTarget))row.classList.remove('over')};
    row.ondrop=e=>{e.preventDefault();move(queue.findIndex(x=>x.key===dragKey),i);dragKey=null;row.classList.remove('over')};
    row.ondragend=()=>{dragKey=null;row.classList.remove('dragging');list.querySelectorAll('.over').forEach(x=>x.classList.remove('over'))};
    return row;
  });
  list.replaceChildren(...rows);
  list.scrollTop=oldScroll;list.scrollLeft=oldLeft;
  if(reveal && index>=0){
    const bounds=list.getBoundingClientRect(), r=rows[index].getBoundingClientRect();
    if(multi && (r.left<bounds.left || r.right>bounds.right))list.scrollLeft+=r.left-bounds.left-10;
    if(r.top<bounds.top || r.bottom>bounds.bottom)list.scrollTop+=r.top-bounds.top-10;
  }
}
function step(delta) {
  const index=queue.findIndex(v=>v.key===current?.key);
  if(queue[index+delta])select(queue[index+delta]);
}
$('previous').onclick=()=>step(-1);
$('next').onclick=()=>step(1);
function renderCollection() {
  if(page==='player')return;
  const favorites=page==='saved';
  const items=favorites?saved:historyList;
  const box=$('collection');
  const heading=favorites?'Saved videos':'History';
  const summary=favorites?'Your bookmarks on this browser.':'Recently opened videos on this browser.';
  box.innerHTML='<div class="collectionHead"><div><h1>'+heading+'</h1><p>'+summary+'</p></div>'+
    (!favorites && items.length?'<button id="clearHistory" class="secondary">'+icon('Trash2')+'Clear history</button>':'')+'</div>';
  if(!items.length) {
    box.insertAdjacentHTML('beforeend','<div class="empty">'+icon(favorites?'Bookmark':'History')+'<h2>'+(favorites?'No saved videos yet':'No recent videos')+'</h2><p>'+(favorites?'Choose Save under a video to keep it here.':'Videos you open in the player will appear here.')+'</p><a href="#player" class="button primary">Go to player</a></div>');
    return;
  }
  if(!favorites)$('clearHistory').onclick=()=>confirmClear('history');
  const grid=document.createElement('div');grid.className='grid';
  items.forEach(item=>{
    const card=document.createElement('article');card.className='card';
    card.innerHTML=thumb(item)+'<div class="cardtext"><button class="cardpick"><span class="ctitle">'+safe(title(item))+'</span>'+source(item)+'</button>'+more(item)+'</div>';
    card.querySelector('.cardpick').onclick=()=>select(item);
    card.querySelector('.more').onclick=e=>itemMenu(e.currentTarget,item,page);
    grid.append(card);
  });box.append(grid);
}
function navigate(){
  page=['#history','#saved'].includes(location.hash)?location.hash.slice(1):'player';
  if(page!=='player')PlayerMirrors.stop();
  closeMenu();
  $('player').hidden=page!=='player';
  $('collection').hidden=page==='player';
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.dataset.page===page)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  syncWall();
  if(page!=='player' && isLoaded){$('stage').replaceChildren();isLoaded=false}
  if(page==='player' && !multi && !$('stage').childElementCount)showPoster();
  renderCollection();window.scrollTo(0,0);
}

// Menus and dialogs
let opener=null;
function closeMenu(focus=false){
  if(opener){
    opener.setAttribute('aria-expanded','false');
    if(focus)opener.focus({preventScroll:true});
  }
  opener=null;$('menu').hidden=true;
}
function showMenu(anchor, options) {
  if(anchor===opener){closeMenu(true);return}
  closeMenu();opener=anchor;
  const box=$('menu');box.replaceChildren();
  anchor.setAttribute('aria-expanded','true');
  options.filter(Boolean).forEach(option=>{
    if(option==='line'){box.append(document.createElement('hr'));return}
    const [symbol,label,action,danger]=option;
    const b=document.createElement('button');
    b.innerHTML=icon(symbol)+safe(label);
    if(danger)b.className='danger';
    b.onclick=()=>{closeMenu(true);action()};box.append(b);
  });
  box.hidden=false;
  const r=anchor.getBoundingClientRect();
  const width=box.offsetWidth,height=box.offsetHeight;
  box.style.left=Math.max(8,Math.min(innerWidth-width-8,r.right-width))+'px';
  const down=r.bottom+5;
  box.style.top=Math.max(8,down+height<innerHeight-8?down:Math.min(innerHeight-height-8,r.top-height-5))+'px';
  box.querySelector('button').focus({preventScroll:true});
}
document.addEventListener('pointerdown',e=>{if(opener&&!opener.contains(e.target)&&!$('menu').contains(e.target))closeMenu()});
document.addEventListener('keydown',e=>{
  if(!opener)return;
  if(e.key==='Escape')closeMenu(true);
  if(e.key==='Tab')closeMenu();
  if(['ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault();
    const buttons=Array.from($('menu').querySelectorAll('button'));
    const i=buttons.indexOf(document.activeElement);
    buttons[(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();
  }
});
window.addEventListener('resize',()=>closeMenu());
window.addEventListener('blur',()=>closeMenu());
document.addEventListener('scroll',e=>{if(opener && e.target!==$('menu'))closeMenu()},true);
function itemMenu(anchor,item,group) {
  const i=queue.findIndex(v=>v.key===item.key);
  const active=group==='player';
  showMenu(anchor,[
    ['Copy','Mirror tabs',()=>PlayerMirrors.configure(item)],
    window.PlayMatrixLists&&['ListPlus','Add to playlist',()=>window.PlayMatrixLists.add(item)],
    !item.native&&['Bookmark',isSaved(item)?'Unsave video':'Save video',()=>toggleSave(item)],
    !item.native&&['Share2','Share link',()=>share(item)],
    ['Pencil','Rename',()=>rename(item)],
    !active && i<0 && ['ListPlus','Open in new tab',()=>{queue.push({...item});if(!current)current=queue[0];save();renderQueue();renderNow();notice('Tab added')}],
    active && i>0 && ['ChevronUp','Move up',()=>move(i,i-1)],
    active && i<queue.length-1 && ['ChevronDown','Move down',()=>move(i,i+1)],
    group!=='saved' && 'line',
    active && ['Trash2','Close tab',()=>removeItem(item),true],
    group==='history'&&['Trash2','Forget video',()=>{historyList=historyList.filter(x=>x.key!==item.key);save();renderCollection()},true]
  ]);
}
$('queueOptions').onclick=e=>showMenu(e.currentTarget,[
  queue.length>1 && ['Shuffle','Shuffle tabs',()=>{
    for(let i=queue.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[queue[i],queue[j]]=[queue[j],queue[i]]}
    renderQueue(true);save();notice('Tabs shuffled');
  }],
  starter.some(s=>!queue.some(q=>q.key===s.key))&&['ListRestart','Add sample videos',restoreSamples],
  queue.length && ['Trash2','Close all tabs',()=>confirmClear('queue'),true]
]);
function restoreSamples(){
  const missing=starter.filter(s=>!queue.some(q=>q.key===s.key));
  queue.push(...missing.map(x=>({...x})));
  if(!current){current=queue[0];showPoster();renderNow()}
  save();renderQueue();notice('Sample videos added');
}
function removeItem(item){
  const i=queue.findIndex(v=>v.key===item.key);
  if(i===-1)return;
  const [removed]=queue.splice(i,1);
  if(removed.native)NativeMedia.release(removed);
  if(multi && queue.length<2){multi=false;if(item.key!==current?.key) loadPlayer(false)}
  if(item.key===current?.key){
    current=queue[i]||queue[i-1]||null;
    showPoster();renderNow();
  }
  save();renderQueue(true);notice('Tab closed');
}
function toggleSave(item){
  const exists=isSaved(item);
  saved=exists?saved.filter(x=>x.key!==item.key):[{...item},...saved];
  save();renderNow();renderCollection();notice(exists?'Removed from Saved':'Saved to this browser');
}
const modal=$('popup');
function showDialog(heading,contents){
  modal.innerHTML='<div class="dialogHead"><h2 id="dialogTitle">'+safe(heading)+'</h2><button class="round" id="close" aria-label="Close">'+icon('X')+'</button></div>'+contents;
  $('close').onclick=()=>modal.close();
  modal.showModal();
}
modal.onclick=e=>{
  const r=modal.getBoundingClientRect();
  if(e.target===modal && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))modal.close();
};
function confirmClear(group){
  const q=group==='queue';
  const label=q?'Close all tabs':'Clear history';
  showDialog(label+'?','<p>'+(q?'This closes every video tab. Saved videos and history stay in this browser.':'This removes your recently opened videos from this browser. Your saved videos and tabs will stay here.')+'</p><div class="dialogActions"><button class="secondary" id="cancel">Cancel</button><button class="dangerConfirm" id="confirm">'+label+'</button></div>');
  $('cancel').onclick=()=>modal.close();
  $('confirm').onclick=()=>{
    if(q){queue.filter(v=>v.native).forEach(NativeMedia.release);queue=[];demo=false;multi=false;current=null;showPoster();renderNow();renderQueue()}
    else {historyList=[];renderCollection()}
    modal.close();save();notice(q?'All tabs closed':'History cleared');
  };
}
function updateItem(key,values){
  for(const list of [queue,historyList,saved])list.forEach(v=>{if(v.key===key)Object.assign(v,values)});
  save();renderQueue();renderNow();renderCollection();
}
function rename(item){
  showDialog('Rename video','<form id="nameForm"><p>This changes the title in PlayMatrix on this browser.</p><input id="newTitle" aria-label="Video title" required maxlength="150" class="textInput" value="'+safe(title(item))+'"><div class="dialogActions"><button type="button" class="secondary" id="cancel">Cancel</button><button class="primary" type="submit">Save</button></div></form>');
  $('newTitle').select();
  $('cancel').onclick=()=>modal.close();
  $('nameForm').onsubmit=e=>{
    e.preventDefault();const val=$('newTitle').value.trim();
    if(!val){$('newTitle').focus();return}
    updateItem(item.key,{title:val,heading:null,renamed:true});modal.close();
  };
}
function share(item){
  showDialog('Share video','<p>Share the original '+item.platform+' link. This link includes only the selected video.</p><div class="copyRow"><input class="textInput" readonly aria-label="Original video link" id="shareLink"><button class="primary" id="copyLink">'+icon('Copy')+'Copy</button></div>'+
    (typeof navigator.share==='function'?'<button class="secondary" id="nativeShare">'+icon('Share2')+'Share through another app</button>':'')+
    '<p role="status" id="copyStatus" hidden></p>');
  const link=$('shareLink');link.value=item.url;link.onclick=()=>link.select();
  $('copyLink').onclick=async()=>{
    try {
      await navigator.clipboard.writeText(link.value);
      $('copyLink').innerHTML=icon('Check')+'Copied';
    } catch {
      link.select();
      $('copyStatus').hidden=false;
      $('copyStatus').textContent='Use your device’s Copy command to copy the selected link.';
    }
  };
  if($('nativeShare'))$('nativeShare').onclick=async()=>{
    try{await navigator.share({title:title(item),url:item.url});modal.close()}
    catch(e){if(e.name!=='AbortError'){link.select();$('copyStatus').hidden=false;$('copyStatus').textContent='Use Copy to share this link instead.'}}
  };
}
$('help').onclick=()=>showDialog('How views work',
  '<p>Open one link per tab or paste several links at once for Grid view. Each platform decides which plays count toward its public totals.</p>'+
  '<h3>Find videos</h3><p>Enter a title, artist or topic such as “new Punjabi song” and choose Search. Select a video to open it, or use the playlist button to save it for later. Search matches your tabs, saved videos, recent history and the shared library. For more matches, choose Search on YouTube.</p>'+
  '<h3>Files and direct links</h3><p>Choose Gallery to preview photos and videos from your device. Only the items you select are available. Close the gallery to clear its previews. Choose Open files or drop videos here to play them directly. Use Play next for a playlist or Grid view to see several players. Add SRT or VTT subtitles in single view. Use a direct HTTPS video URL or HLS (.m3u8) link for streams. File and link support depends on your browser and the source.</p>'+
  '<p>Device files and direct links stay out of Saved and History. Closing the page removes these tabs. Direct streams connect to their original host.</p>' +
  '<h3>Playlists and downloads</h3><p>Choose Create playlist to group videos, then open My playlists to play or edit them. Reconnect device files after a refresh. Downloads can save library videos, copies of your files and compatible direct videos. For YouTube or Instagram, check the original post for download options.</p>'+
  '<h3>Mirror tabs</h3><p>Mirror tabs shows several copies of one playback. The copies share a single source and do not generate additional plays or views.</p>'+
  '<h3>'+ytLogo+'YouTube</h3><p>Press Play inside the YouTube player. YouTube may discard plays of the same video across multiple tabs. <a class="helpLink" target="_blank" rel="noopener" href="https://support.google.com/youtube/answer/2991785">Learn more</a></p>'+
  '<h3>'+igLogo+'Instagram</h3><p>Reel views can include plays and replays. If the embed is unavailable, choose Open on Instagram to watch in the app or on the website.</p>'+
  '<p class="foot">Use Share to send the original link to other viewers. PlayMatrix saves your YouTube and Instagram tabs, bookmarks and recently opened links in this browser. History records openings, even if you don’t press Play.</p>');

// Adding a URL never plays a video automatically.
const input=$('url');
function showError(message){
  $('tryStream').hidden=true;
  $('inputError').textContent=message;
  $('inputError').hidden=!message;
  input.setAttribute('aria-invalid',String(!!message));
  input.closest('.linkField').classList.toggle('invalid',!!message);
  if(message)input.focus();
}
function inputChanged(){
  fitInput();
  const item=Media.parse(input.value)||Media.direct(input.value.trim());
  $('detected').innerHTML=item?logo(item):icon('Link2');
  window.VideoSearch?.changed();
  $('paste').hidden=!!input.value;
  $('reset').hidden=!input.value;
  showError('');
}
function fitPlaceholder(){
  input.placeholder=innerWidth<=510?'Search or paste links':innerWidth<=1100?'Search videos or paste links':'Search songs, artists or videos, or paste a link';
}
$('paste').setAttribute('aria-label','Paste links from clipboard');
$('paste').onclick=async()=>{
  try{
    const content=await navigator.clipboard.readText();
    if(!content.trim())return showError('Your clipboard is empty. Copy a video link first.');
    input.value=content.trim();inputChanged();input.focus();
  }catch{input.focus();notice('Paste the link directly into the field using your keyboard or touch menu.')}
};
$('reset').onclick=()=>{input.value='';inputChanged();input.focus()};
function fitInput(){
  input.style.height='24px';
  if(input.value)input.style.height=Math.min(108,Math.max(input.scrollHeight,24))+'px';
}
input.oninput=inputChanged;
input.onkeydown=e=>{
  if(e.key==='Enter' && !e.shiftKey && !e.isComposing){e.preventDefault();$('add').requestSubmit()}
};
async function fetchTitle(item) {
  // Public oEmbed metadata is optional. The ID remains visible if the request is blocked.
  if(item.platform!=='YouTube' || item.title)return;
  try{
    const result=await fetch('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent('https://www.youtube.com/watch?v='+item.id),{credentials:'omit',signal:AbortSignal.timeout(6000)});
    if(!result.ok)return;
    const meta=await result.json();
    if(!meta.title || [...queue,...historyList,...saved].some(v=>v.key===item.key&&v.renamed))return;
    updateItem(item.key,{title:String(meta.title).slice(0,160),creator:String(meta.author_name||'').slice(0,100)});
  }catch{}
}
function openLinks(mirror=false,explicit=false){
  const {items,invalid,repeats}=Media.batch(input.value,explicit);
  if(mirror && items.length>1)return showError('Paste one video link to mirror it. Use Open tabs to watch different videos.');
  if(invalid.length || !items.length){
    if(invalid.some(value=>/(?:instagram\.com|instagr\.am)\/share\//i.test(value))){
      return showError('Open the Instagram share link in a browser, then paste the full Reel or post address from the address bar.');
    }
    if(!input.value.trim())return showError('Paste a video link or choose Open files.');
    if(!items.length&&invalid.length===1&&Media.direct(input.value.trim(),true)){
      showError('This link has no recognized video extension. If it serves video directly, you can still try it.');
      $('tryStream').hidden=false;
      $('tryStream').onclick=()=>openLinks(mirror,true);
      return;
    }
    if(invalid.length+items.length>1)return showError('Check each link. Use one HTTPS video, YouTube or Instagram link per line.');
    return showError('Use an HTTPS video or HLS stream, a YouTube video or an Instagram Reel or post.');
  }
  openBatch(items,repeats,mirror,false);
}
function openBatch(items,repeats,mirror,fromPicker,playlist=false){
  if(demo){
    // Starting a personal session replaces the sample tabs. They can be restored from the menu.
    demo=false;queue=[];current=null;isLoaded=false;
  }
  const opened=[];
  let added=0;
  for(const parsed of items){
    let item=queue.find(v=>v.key===parsed.key);
    if(item){
      if(parsed.native){opened.push(item);continue}
      if(current===item && (parsed.start!==item.start || parsed.kind!==item.kind))isLoaded=false;
      Object.assign(item,parsed);
    }else{
      const prior=[...saved,...historyList,...starter].find(v=>v.key===parsed.key);
      item={...prior,...parsed};
      added++;
    }
    opened.push(item);
  }
  if(playlist || items.length>1 || added)queue=[...opened,...queue.filter(v=>!opened.includes(v))];
  NativeMedia.setPlaylistEnd(playlist?opened.at(-1).key:null);
  if(fromPicker||(items.length===1&&items[0].native))multi=false;
  else if(items.length>1 || (added && queue.length===2))multi=true;
  const copies=items.length===1 && (mirror || repeats>0);
  if(copies)multi=false;
  if(!playlist){input.value='';inputChanged()}
  select(opened[0],false);
  opened.forEach(fetchTitle);
  if(playlist){
    if(current.native)NativeMedia.start();
    notice(current.native?'Playlist opened':'Playlist opened · Press Play in the '+current.platform+' player');
    return;
  }
  if(copies){PlayerMirrors.configure(opened[0],repeats?Math.min(5,repeats+1):5);return}
  if(!multi&&current?.native){
    NativeMedia.start();
    if(opened.length>1)notice(opened.length+' videos opened. Use Grid view to see them together.');
    return;
  }
  const duplicate=items.length-added+repeats;
  const detail=duplicate?' · '+duplicate+' duplicate '+(duplicate===1?'link':'links')+' skipped':'';
  if(items.length===1 && !added)notice('This video is already open. Selected its tab.');
  else if(items.length>1)notice(opened.length+' tabs selected'+detail);
  else notice('Tab opened'+detail+' · Press Play in the '+opened[0].platform+' player');
}
$('add').onsubmit=e=>{
  e.preventDefault();
  if(window.VideoSearch?.submit())return;
  openLinks();
};
$('mirrorStart').onclick=()=>{
  if(PlayerMirrors.active()){PlayerMirrors.stop();return}
  if(input.value.trim()&&window.VideoSearch?.isQuery())return showError('Select a search result first, then choose Mirror tabs.');
  if(input.value.trim()){openLinks(true);return}
  PlayerMirrors.configure(current);
};
$('stopMirrors').onclick=()=>PlayerMirrors.stop();
window.addEventListener('pagehide',()=>PlayerMirrors.stop());
window.addEventListener('resize',fitPlaceholder);
window.addEventListener('hashchange',navigate);
document.querySelectorAll('header a[href^="#"]').forEach(a=>a.onclick=event=>{
  if(location.hash===a.hash){event.preventDefault();window.scrollTo(0,0)}
});
NativeMedia.init();
fitPlaceholder();applyTheme();renderQueue(true);renderNow();navigate();
window.PlayMatrixSource={
  uid:activeAccount?.uid,
  get items(){return queue},
  get selected(){return current},
  play(items){
    const videos=items.map(item=>{
      if(item.file)return queue.find(v=>v.file===item.file)||{...NativeMedia.fileItem(item.file),title:item.title};
      return item.native?item:restore([item])[0];
    });
    openBatch(videos,0,false,true,true);
  }
};
