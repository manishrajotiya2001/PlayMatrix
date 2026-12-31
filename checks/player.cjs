const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=name=>fs.readFileSync('client/'+name,'utf8');
const Media=require('../client/media.js');
const html=read('index.html');
assert(html.indexOf('src="player.js"')<html.indexOf('src="app.js"'));
assert.match(html,/id="filePicker" multiple/);
const manifest=JSON.parse(read('manifest.webmanifest'));
assert(manifest.file_handlers[0].accept['video/mp4'].includes('.mp4'));
for(const bad of ['http://example.com/a.mp4','data:video/mp4,a','ftp://v/a.mp4','javascript:hi.mp4',
  'blob:https://test/file.mp4','https://name:pwd@test.example/a.mp4','https://www.youtube.com/a.mp4','https://instagram.com/hi.mp4']){
  assert.equal(Media.direct(bad,true),null,bad);
}
const signed='https://videos.example.org/Private%20Watch.mp4?sig=x,y&Key=PRIVATE';
assert.equal(Media.direct(signed).url,signed);
assert.equal(Media.direct(signed).title,'Private Watch.mp4');
assert.equal(Media.direct('https://cdn.example.org/live/primary.m3u8?t=x').hls,true);
assert.equal(Media.direct('https://cdn.example.org/v?a=5'),null);
assert(Media.direct('https://cdn.example.org/v?a=5',true));
assert.equal(Media.batch(signed+'\n'+signed).repeats,1);
assert.equal(Media.batch(signed+'\nhttps://youtu.be/M7lc1UVf-VE').items.length,2);
const nodes=new Map(),listeners={},freed=[],requested=[];
let launched,observed,local='',created=0;
class El{
  constructor(tag){
    this.tag=tag;this.children=[];this.dataset={};this.style={};this.attrs={};this.value='';this.selectors={};
    this.classList={add(){},remove(){},toggle(){}};
  }
  get isConnected(){return this.root||Boolean(this.parent?.isConnected)}
  get firstElementChild(){return this.children[0]}
  get lastElementChild(){return this.children.at(-1)}
  get childElementCount(){return this.children.length}
  get innerHTML(){return this.markup||''}
  set innerHTML(value){
    this.markup=value;this.replaceChildren();
    if(value)this.append(new El('content'));
    for(const g of value.matchAll(/<([A-Za-z0-9]+)[^>]* id="(\w+)"/g)){
      const el=new El(g[1]);el.root=true;nodes.set(g[2],el);
    }
  }
  querySelectorAll(sel){return this.children.flatMap(el=>[...(el.className===sel.slice(1)?[el]:[]),...el.querySelectorAll(sel)])}
  querySelector(sel){
    if(sel==='track')return this.children.find(x=>x.tag==='track');
    return this.querySelectorAll(sel)[0]||(this.selectors[sel]??=new El('selector'));
  }
  closest(s){return this.querySelector(s)}
  remove(){this.parent.children=this.parent.children.filter(el=>el!==this);this.parent=null}
  setAttribute(name,val){this.attrs[name]=val}
  removeAttribute(name){delete this.attrs[name];delete this[name]}
  append(...items){for(const el of items){el.parent=this;this.children.push(el)}}
  replaceChildren(...items){for(const el of this.children)el.parent=null;this.children=[];this.append(...items)}
  addEventListener(){}
  play(){this.playCount=(this.playCount||0)+1;this.paused=false;return Promise.resolve()}
  pause(){this.paused=true}
  canPlayType(){return 'maybe'}
  click(){this.clicked=true}
  load(){}focus(){}scrollIntoView(){}showModal(){}close(){}
  getBoundingClientRect(){return {top:0,left:0,width:0,right:0,bottom:0}}
}
const root=new El('html');root.innerHTML=html;
const get=id=>{assert(nodes.has(id),id);return nodes.get(id)};
class TestURL extends URL{
  static createObjectURL(){return 'blob:test/'+(++created)}
  static revokeObjectURL(url){freed.push(url)}
}
const ctx=vm.createContext({
  console,URL:TestURL,URLSearchParams,innerWidth:1280,innerHeight:840,Blob,
  document:{documentElement:root,querySelector:s=>root.querySelector(s),querySelectorAll:()=>[],createElement:t=>new El(t),getElementById:id=>nodes.get(id)||null,
    addEventListener:(name,fn)=>{listeners[name]=fn}},
  window:{scrollTo(){},addEventListener(){},launchQueue:{setConsumer:fn=>{launched=fn}}},
  MutationObserver:class{constructor(cb){observed=cb}observe(){}},
  location:{hash:'',origin:'https://app.example.org'},navigator:{},matchMedia:()=>({matches:false}),Image:class extends El{},
  localStorage:{setItem:(_,s)=>local=s,getItem:()=>local},setTimeout(){},clearTimeout(){},AbortSignal,
  fetch:async path=>{requested.push(path);return {ok:false}}
});
const run=s=>vm.runInContext(s,ctx,{importModuleDynamically:async spec=>{
  if(spec==='/vendor/mediabunny.js')return import('../node_modules/mediabunny/dist/bundles/mediabunny.min.mjs');
  throw Error('Unexpected import '+spec);
}});
const video=()=>get('stage').firstElementChild.firstElementChild;
const add=link=>{get('url').value=link;get('add').onsubmit({preventDefault(){}});observed()};
async function test(){
  for(const file of ['icons.js','media.js','mirrors.js','player.js','app.js'])run(read(file));
  get('openFiles').onclick();assert(get('filePicker').clicked);
  const file={name:'Private <b> film.mp4',type:'video/mp4',size:200*1024*1024};
  const mkv={...file,name:'two.mkv',size:2000,type:''};
  const picker=get('filePicker');picker.files=[file,mkv];picker.onchange();observed();
  assert.equal(run('queue.length'),2);assert.equal(run('multi'),false);
  assert.equal(video().tag,'video');assert.equal(video().controls,true);assert.equal(video().playsInline,true);
  assert.equal(video().src,'blob:test/1');assert.equal(video().playCount,1);
  assert.match(get('now').innerHTML,/&lt;b&gt;/);
  assert.equal(run('historyList.length'),0);
  assert.equal(JSON.parse(local).queue.length,0);
  assert.doesNotMatch(local,/Private|blob:|two.mkv/);
  get('fileSpeed').onchange({target:{value:'1.5'}});
  assert.equal(video().playbackRate,1.5);
  get('loadCaption').onclick();
  const subs=get('captionPicker');
  subs.files=[{name:'subs.srt',size:50,text:async()=> '1\r\n00:00:00,100 --> 00:00:01,300\r\nHello'}];
  subs.onchange();await new Promise(r=>setImmediate(r));
  assert.equal(video().querySelector('track').src,'blob:test/3');
  assert.match(run("NativeMedia.captionText('00:00:00,020 --> 00:00:01,110\\nHello')"),/WEBVTT.*00:00:00\.020/s);
  const first=video();first.onended();observed();assert.equal(first.paused,true);
  assert.equal(video().src,'blob:test/2');assert.equal(video().playCount,1);
  video().onerror();assert.equal(get('stage').firstElementChild.lastElementChild.hidden,false);
  assert.equal(get('stage').firstElementChild.lastElementChild.lastElementChild.textContent,'Try compatibility mode');
  run('removeItem(current)');observed();assert(freed.includes('blob:test/2'));
  assert.equal(video().src,'blob:test/1');
  add(signed);assert.equal(video().src,signed);
  assert.equal(JSON.parse(local).queue.length,0);assert.doesNotMatch(local,/PRIVATE|videos.example/);
  add('https://example.org/secure?key=PRIVATE');
  assert.equal(get('tryStream').hidden,false);
  get('tryStream').onclick();observed();assert.match(video().src,/secure/);
  add('https://example.org/stream.m3u8');assert.match(video().src,/m3u8/);
  get('layout').onclick();observed();
  assert.equal(get('wall').querySelectorAll('.deviceVideo').length,4);
  assert.equal(run('historyList.length'),0);assert.doesNotMatch(local,/PRIVATE|blob:|m3u8/);
  get('layout').onclick();observed();
  run("confirmClear('queue')");get('confirm').onclick();observed();
  assert(freed.includes('blob:test/1'));assert(freed.includes('blob:test/3'));
  let prevented=false;
  listeners.drop({preventDefault(){prevented=true},dataTransfer:{types:['Files'],files:[file]}});
  observed();assert(prevented);assert.equal(video().tag,'video');
  await launched({files:[{getFile:async()=>mkv}]});observed();
  assert.equal(run('current.title'),'two.mkv');
  assert.equal(requested.length,0);
  // A named playlist is a single-view block at the front of the queue.
  // Its final video must not automatically start another open tab.
  get('url').value='unfinished input';
  const clipLink=Media.direct('https://example.org/playlist.webm');
  ctx.window.PlayMatrixSource.play([{file,title:file.name},clipLink]);observed();
  assert.equal(run('multi'),false);
  assert.equal(run('queue.length'),3);
  assert.equal(run('current.title'),file.name);
  assert.equal(get('url').value,'unfinished input');
  video().onended();observed();
  assert.equal(video().src,clipLink.url);
  video().onended();observed();
  assert.equal(video().src,clipLink.url);
  assert.equal(run('queue[2].file.name'),mkv.name);
  const hosted={native:true,kind:'video',libraryId:'local',platform:'Ad-free library',
    key:'library:local',title:'Shared film',url:'/api/library/local'};
  ctx.window.PlayMatrixSource.play([hosted]);observed();
  assert.equal(video().src,hosted.url);
  assert(!local.includes(hosted.url));
  ctx.window.PlayMatrixSource.play([Media.parse('https://youtube.com/shorts/M7lc1UVf-VE'),Media.parse('https://instagram.com/reel/C3XrIkehuO2/')]);
  observed();assert.equal(run('current.kind'),'shorts');
  assert(run("queue.every(item=>item.native||item.platform==='YouTube')"));
  assert.equal(run('multi'),false);
  // Gallery selection is explicit, reversible and private to this device.
  assert.match(html,/accept="image\/\*,video\/\*" id="galleryPicker" multiple/);
  run(read('gallery.js'));
  const dialog=get('deviceGallery'),gallery=get('galleryPicker');
  dialog.showModal=()=>{dialog.open=true};
  dialog.close=()=>{dialog.open=false;dialog.onclose()};
  const before=local,network=requested.length,previousHistory=run('historyList.length');
  get('openGallery').onclick();
  assert(dialog.open&&!gallery.clicked);
  get('galleryChoose').onclick();
  assert(gallery.clicked);
  const photo={name:'<private>.jpg',type:'image/jpeg',size:400};
  const invalid={name:'example.html',type:'text/html',size:512};
  gallery.files=[invalid];gallery.onchange();
  assert(!get('galleryError').hidden&&get('galleryBody').hidden);
  gallery.files=[photo,file];gallery.onchange();
  const preview=()=>get('galleryPreview').firstElementChild;
  const img=preview(),photoUrl=img.src;
  assert.equal(img.tag,'img');assert.equal(img.alt,photo.name);
  assert(get('galleryPlay').hidden&&get('galleryPrev').disabled);
  assert.equal(get('galleryPosition').textContent,'1 of 2 · Photo');
  gallery.files=[];gallery.onchange();
  assert.equal(preview(),img);
  get('galleryNext').onclick();
  const playing=preview();
  assert(freed.includes(photoUrl));
  assert.equal(playing.tag,'video');assert(playing.controls&&playing.playsInline);
  const blob=playing.src;
  assert(get('galleryNext').disabled&&!get('galleryPlay').hidden);
  assert.equal(get('galleryName').textContent,file.name);
  assert.equal(local,before);assert.equal(requested.length,network);
  get('galleryClose').onclick();
  assert(!dialog.open&&!preview()&&freed.includes(blob)&&playing.paused);
  assert.equal(get('galleryName').textContent,'');
  get('openGallery').onclick();gallery.files=[file];gallery.onchange();
  get('galleryPlay').onclick();observed();
  assert(!dialog.open&&!preview());
  assert.equal(run('current.file'),file);
  assert.equal(run('historyList.length'),previousHistory);
  assert.doesNotMatch(local,/Private|<private>|blob:/);
  assert.equal(requested.length,network);
  console.log('Gallery picker, photo and video preview, cancel, cleanup and private playback passed.');
  if(process.env.TEST_MKV){
    const clip=new Blob([fs.readFileSync(process.env.TEST_MKV)],{type:'video/x-matroska'});
    clip.name='test.mkv';
    picker.files=[clip];picker.onchange();observed();
    video().onerror();
    const retry=get('stage').firstElementChild.lastElementChild.lastElementChild;
    assert.equal(retry.textContent,'Try compatibility mode');
    await retry.onclick();
    const converted=run('current.converted');
    assert(converted?.startsWith('blob:test/'));
    assert.equal(video().src,converted);
    run('removeItem(current)');observed();assert(freed.includes(converted));
    console.log('Verified real MKV conversion via the player and release of temporary playback URL.');
  }
  const data=fs.readFileSync('dist/server/index.js','utf8');
  const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(data).toString('base64'));
  for(const path of ['/vendor/hls.js','/vendor/mediabunny.js']){
    const res=await worker.fetch(new Request('https://app.example.org'+path),{});
    assert.equal(res.status,200);assert.match(res.headers.get('content-type'),/javascript/);
    const body=await res.text();assert(body.length>100000);
    if(process.env.TEST_MKV&&path.includes('mediabunny')){
      assert.equal(body,fs.readFileSync('node_modules/mediabunny/dist/bundles/mediabunny.min.mjs','utf8'));
      continue;
    }
    const mod=await import('data:text/javascript;base64,'+Buffer.from(body).toString('base64'));
    if(path.includes('hls'))assert.equal(typeof mod.default.isSupported,'function');
    else assert.equal(typeof mod.Conversion.init,'function');
  }
  console.log('New player passed file picker, drag and drop, desktop opening, private URLs, playlist, grid, cleanup, subtitles, speed, HLS, compatibility option and module loading.');
}
test().catch(e=>{console.error(String(e),String(e.stack).split('\n').slice(1,5).map(l=>l.slice(0,140)));process.exitCode=1});
