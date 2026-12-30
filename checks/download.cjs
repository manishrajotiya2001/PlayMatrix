const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const origin='https://playmatrix.example';
const read=path=>fs.readFileSync(path,'utf8');

class Element{
  constructor(){
    this.dataset={};this.events={};this.children=[];this.attrs={};this.textContent='';
    this.paused=true;this.playbackRate=1;this.currentTime=0;
    const set=new Set();
    this.classList={add:s=>set.add(s),contains:s=>set.has(s),remove:s=>set.delete(s),toggle:(s,v)=>v?set.add(s):set.delete(s)};
    this.style={setProperty:(k,v)=>this.style[k]=v};
  }
  addEventListener(k,fn){(this.events[k]??=[]).push(fn)}
  emit(k,v){for(const fn of this.events[k]||[])fn(v)}
  setAttribute(k,v){this.attrs[k]=v}
  getAttribute(k){return this.attrs[k]}
  removeAttribute(k){delete this.attrs[k]}
  append(...items){this.children.push(...items)}
  replaceChildren(...items){this.children=items}
  querySelectorAll(){return this.children}
  querySelector(){return this.icon??=new Element()}
  cloneNode(){const el=new Element();el.attrs={...this.attrs};return el}
  pause(){this.paused=true;this.emit('pause')}
  async play(){this.paused=false;this.emit('play')}
  focus(){}
  scrollIntoView(){}
  load(){}
  click(){return this.onclick()}
}
function dom(page){
  const document=new Element(),window=new Element(),ui={};
  document.body=new Element();
  for(const m of page.matchAll(/\sid="([\w-]+)"/g)){
    assert(!ui[m[1]],'Duplicate ID '+m[1]);ui[m[1]]=new Element();
  }
  document.getElementById=id=>{assert(ui[id],id);return ui[id]};
  document.createElement=tag=>Object.assign(new Element(),tag==='track'?{track:{}}:{});
  document.createElementNS=()=>new Element();
  return {document,window,ui};
}
async function marketing(page,script){
  for(const [userAgent,device] of [['Win64','computer'],['iPhone','ios'],['Android','android']]){
    const {document,window,ui}=dom(page);
    const group=name=>[...page.matchAll(new RegExp('data-'+name+'="(\\w+)"','g'))].map(m=>{
      const button=new Element();button.dataset[name]=m[1];return button;
    });
    const tabs=group('platform'),picks=group('pick');
    document.querySelectorAll=s=>s==='[data-platform]'?tabs:picks;
    const cards=[...page.matchAll(/<button aria-label="([^"]*)" aria-pressed/g)].map(m=>{
      const b=new Element();b.setAttribute('aria-label',m[1]);return b;
    });
    assert.equal(cards.length,4);
    ui.chapters.append(...cards);
    ui.seek.max=16;ui.gridView.hidden=true;
    let copied;
    vm.runInNewContext(script,{document,window,navigator:{userAgent,clipboard:{writeText:async text=>{copied=text}}},location:{origin}});
    assert.equal(ui[device+'Panel'].hidden,false);
    for(const b of [...picks,...tabs]){
      b.click();
      assert.equal(ui[(b.dataset.platform||b.dataset.pick)+'Panel'].hidden,false);
      assert.equal(tabs.filter(b=>b.getAttribute('aria-pressed')==='true').length,1);
    }
    await ui.copy.click();assert.equal(copied,origin+'/install');
    tabs.find(t=>t.dataset.platform===device).click();
    let requests=0;
    window.emit('beforeinstallprompt',{preventDefault(){},prompt:async()=>requests++,userChoice:Promise.resolve({outcome:'accepted'})});
    assert(!ui.nativeInstall.hidden);await ui.nativeInstall.click();await ui.nativeInstall.click();
    assert.equal(requests,1);window.emit('appinstalled');
    assert(ui.nativeInstall.hidden);assert.match(ui.installResult.textContent,/Installed/);
    ui.watch.click();assert(!ui.film.paused);ui.playPause.click();assert(ui.film.paused);
    cards[2].click();assert.equal(ui.film.currentTime,8);assert.equal(ui.sceneName.textContent,'Tokyo Nights');
    ui.speed.click();assert.equal(ui.film.playbackRate,1.25);
    ui.grid.click();assert(ui.film.paused);assert(!ui.gridView.hidden);
    ui.gridView.children[3].click();assert(ui.gridView.hidden);assert.equal(ui.film.currentTime,12);
    ui.seek.value=6;ui.seek.oninput();assert.equal(ui.sceneName.textContent,'Diamond Beach');
    await ui.full.click();assert(ui.screen.classList.contains('expanded'));
    document.emit('keydown',{key:'Escape'});assert(!ui.screen.classList.contains('expanded'));
    ui.menu.click();assert(ui.siteLinks.classList.contains('visible'));
    document.emit('keydown',{key:'Escape'});assert(!ui.siteLinks.classList.contains('visible'));
  }
}
async function portable(page){
  const {document,window,ui}=dom(page);
  const live=new Set();
  const urls={createObjectURL:f=>{const s='blob:local-'+live.size;live.add(s);return s},revokeObjectURL:s=>live.delete(s)};
  ui.speed.value='1';ui.auto.checked=true;
  assert.match(page,/default-src 'none'/);assert.doesNotMatch(page.replaceAll("http://www.w3.org/2000/svg",""),/https?:\/\/|fetch\(|localStorage|XMLHttpRequest/);
  vm.runInNewContext(page.match(/<script>([\s\S]*?)<\/script>/)[1],{document,window,Blob,URL:urls});
  ui.files.files=[{name:'first.mp4',type:'video/mp4'},{name:'second.webm',type:'video/webm'},{name:'skip.png',type:'image/png'}];
  ui.files.onchange();
  assert.equal(ui.filename.textContent,'first.mp4');assert.equal(ui.count.textContent,'2');assert.equal(live.size,1);
  ui.subs.files=[{name:'test.srt',text:async()=>'1\n00:00:00,000 --> 00:00:02,000\nWelcome\n'}];
  await ui.subs.onchange();assert.equal(live.size,2);assert.equal(ui.player.children[0].track.mode,'showing');
  ui.player.onended();
  assert.equal(ui.filename.textContent,'second.webm');assert.equal(live.size,1);
  ui.prev.click();assert.equal(ui.filename.textContent,'first.mp4');
  ui.list.children[0].children[1].click();
  assert.equal(ui.filename.textContent,'second.webm');assert.equal(ui.count.textContent,'1');
  ui.clear.click();assert(ui.player.hidden);assert.equal(live.size,0);
  document.emit('drop',{preventDefault(){},dataTransfer:{files:[{name:'untyped.m4v',type:''}]}});
  assert.equal(ui.filename.textContent,'untyped.m4v');window.emit('pagehide',{persisted:false});assert.equal(live.size,0);
}
async function run(){
  const worker=(await import('data:text/javascript;base64,'+fs.readFileSync('dist/server/index.js').toString('base64'))).default;
  const get=(path,method='GET',headers={})=>worker.fetch(new Request(origin+path,{method,headers}),{});
  const page=await (await get('/download')).text();
  assert.match(page,/Download PlayMatrix/);assert.doesNotMatch(page,/playnest-account|__PLAYNEST|\/api\/history|\/admin/);
  assert.equal(page,await (await get('/download/','GET',{'oai-authenticated-user-id':'u1','oai-authenticated-user-email':'member@example.org'})).text());
  for(const path of ['/','/library'])assert.match(await (await get(path)).text(),/href="\/download" data-setup/);
  for(const m of page.matchAll(/(?:src|href|poster)="([^"]+)"/g)){
    const link=m[1].replace('https://playnest-watch-7be09.manish881.chatgpt.site','');
    if(link.startsWith('#'))assert(page.includes('id="'+link.slice(1)+'"'),link);
    else{assert(link.startsWith('/'));assert.equal((await get(link,'HEAD')).status,200,link)}
  }
  const sample=await get('/assets/scenes.mp4','GET',{range:'bytes=320-550'});
  assert.equal(sample.status,206);
  assert.deepEqual(Buffer.from(await sample.arrayBuffer()),fs.readFileSync('client/assets/scenes.mp4').subarray(320,551));
  const zip='/PlayMatrix-Portable.zip';
  assert.equal((await get(zip,'POST')).status,405);
  const file=await get(zip);
  assert.equal(file.headers.get('content-type'),'application/zip');
  assert.equal(file.headers.get('content-disposition'),'attachment; filename="PlayMatrix-Portable.zip"');
  const input=Buffer.from(await file.arrayBuffer());
  assert.equal(input.length,Number((await get(zip,'HEAD')).headers.get('content-length')));
  const unpacked=execFileSync('funzip',[],{input,encoding:'utf8',stdio:['pipe','pipe','ignore']});
  assert.equal(unpacked,read('portable/PlayMatrix.html'));
  assert(input.includes(Buffer.from('README.txt')));
  await portable(unpacked);
  await marketing(page,await (await get('/download.js')).text());
  console.log('Guest download links, ZIP extraction, offline queue, subtitles, cleanup, feature demo and setup controls passed.');
}
run().catch(e=>{console.error(String(e).slice(0,450),e.stack.split('\n').filter(l=>l.includes('checks/download')||l.includes('evalmachine')).join('\n').slice(0,600));process.exitCode=1});
