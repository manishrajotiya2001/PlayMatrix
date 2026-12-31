// Browser-independent state and element construction smoke test.
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const read=name=>fs.readFileSync(__dirname+'/../client/'+name,'utf8');
const html=read('index.html');
const nodes=new Map();
class Element {
  constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.style={setProperty(key,value){this[key]=value}};this.value='';this.dataset={};this.classList={add(){},remove(){},toggle(){}};this.bySelector={}}
  set innerHTML(markup){
    this.content=markup;
    this.children=markup.length?[new Element('content'),new Element('content')]:[];
    for(const m of markup.matchAll(/<([A-Za-z0-9]+)[^>]* id="(\w+)"/g))nodes.set(m[2],new Element(m[1]));
  }
  get innerHTML(){return this.content||''}
  setAttribute(name,val){this.attrs[name]=val}
  removeAttribute(name){delete this.attrs[name]}
  replaceChildren(...kids){this.children=kids}
  append(...kids){for(const el of kids)el.parent=this;this.children.push(...kids)}
  remove(){this.parent.children=this.parent.children.filter(k=>k!==this)}
  get firstElementChild(){return this.children[0]}
  get lastElementChild(){return this.children.at(-1)}
  get childElementCount(){return this.children.length}
  scrollIntoView(){} focus(){} blur(){} select(){} close(){} showModal(){}
  querySelectorAll(sel){
    return this.children.flatMap(n=>[...(n.className===sel.slice(1)?[n]:[]),...n.querySelectorAll(sel)]);
  }
  querySelector(sel){return this.querySelectorAll(sel)[0] || (this.bySelector[sel]??=new Element(sel))}
  closest(sel){return this.querySelector(sel)}
  getBoundingClientRect(){return {top:0,left:0,width:0,bottom:0,right:0}}
  insertAdjacentHTML(_,content){this.innerHTML+=content}
}
const base=new Element('html');base.innerHTML=html;
const get=id=>{assert.ok(nodes.has(id),'Missing element '+id);return nodes.get(id)};
let local='';
const context=vm.createContext({
  console,URL,URLSearchParams,innerWidth:1280,innerHeight:800,
  document:{getElementById:id=>nodes.get(id)||null,createElement:t=>new Element(t),documentElement:base,querySelector:sel=>base.querySelector(sel),querySelectorAll:()=>[],addEventListener(){}},
  window:{scrollTo(){},addEventListener(){}},location:{hash:''},navigator:{},Image:class extends Element{},
  localStorage:{getItem:()=>local,setItem:(_,str)=>{local=str}},matchMedia:()=>({matches:false}),
  setTimeout(){},clearTimeout(){},fetch:async()=>({ok:false}),AbortSignal
});
const run=s=>vm.runInContext(s,context);
run(read('icons.js'));run(read('media.js'));run(read('mirrors.js'));run(read('player.js'));run(read('app.js'));
const count=()=>run('queue.length');
const add=link=>{get('url').value=link;get('add').onsubmit({preventDefault(){}})};
assert.equal(count(),3);
assert.match(get('stage').innerHTML,/alps.webp/);
assert.equal(run('historyList.length'),0);
assert.equal(get('queueList').children.length,3);
assert(run("queue.every(v=>v.platform==='YouTube')"));
assert.equal(get('previous').disabled,true);
get('stage').querySelector('.poster').onclick();
assert.match(get('stage').children.at(-1).src,/youtube.com\/embed\/fyOVKyaKJq4/);
get('next').onclick();
assert.match(get('stage').children.at(-1).src,/youtube.com\/embed\/PTvhtkB2Bg0/);
get('saveVideo').onclick();
assert.equal(run('saved.length'),1);
get('share').onclick();
assert.equal(get('shareLink').value,'https://www.youtube.com/watch?v=PTvhtkB2Bg0');
run("location.hash='#saved';navigate()");
assert.equal(get('player').hidden,true);
assert.equal(get('stage').children.length,0);
run("location.hash='#player';navigate()");
add('https://example.com/invalid');
assert.equal(get('inputError').hidden,false);
assert.equal(count(),3);
add('https://youtu.be/M7lc1UVf-VE?t=32s');
assert.equal(count(),1);
assert.match(get('stage').children.at(-1).src,/\/embed\/M7lc1UVf-VE\?playsinline=1&start=32$/);
add('https://www.youtube.com/watch?v=M7lc1UVf-VE&t=12');
assert.equal(count(),1);
assert.match(get('stage').children.at(-1).src,/start=12$/);
add('https://www.instagram.com/reel/DClQcIboJDr/?igsh=sample');
assert.equal(count(),1);
assert.equal(get('inputError').hidden,false);
assert.equal(get('tryStream').hidden,true);
add('https://youtube.com/shorts/aqz-KE-bpKQ');
assert.equal(count(),2);
run("rename(current)");get('newTitle').value='<script>test</script>';get('nameForm').onsubmit({preventDefault(){}});
assert.match(get('now').innerHTML,/&lt;script&gt;/);
run('move(0,1)');
assert.equal(run('queue[0].id'),'M7lc1UVf-VE');
run('removeItem(current)');
assert.equal(count(),1);
assert.equal(run('restore(JSON.parse(localStorage.getItem()).queue).length'),1);
run("confirmClear('queue')");get('confirm').onclick();
assert.equal(count(),0);
assert.equal(run('saved.length'),1);
run('restoreSamples()');
assert(run("queue.every(v=>v.platform==='YouTube')"));
assert.equal(count(),3);
run("location.hash='#history';navigate()");
assert.equal(run('historyList.length'),4);
get('clearHistory').onclick();get('confirm').onclick();
assert.equal(run('historyList.length'),0);
assert.equal(run('saved.length'),1);
get('theme').onclick();assert.equal(base.dataset.theme,'light');
console.log('Player state, history, share, bookmarks, navigation, editing and queue checks passed.');

run("location.hash='#player'; navigate(); confirmClear('queue')");get('confirm').onclick();
const one='https://www.youtube.com/shorts/M7lc1UVf-VE?si=abc';
const two='https://www.youtube.com/shorts/aqz-KE-bpKQ';
const three='https://www.youtube.com/watch?v=PTvhtkB2Bg0';
const four='https://www.youtube.com/watch?v=fyOVKyaKJq4';
const five='https://www.youtube.com/watch?v=2ihYj82mREE';
add(one+'\nincorrect');
assert.equal(count(),0);
add([one,two,three,one].join('\n'));
assert.equal(count(),3);
assert.equal(run('multi'),true);
assert.equal(get('stage').children.length,0);
const panes=()=>get('wall').querySelectorAll('.pane');
assert.equal(panes().length,3);
const urls=()=>panes().map(node=>node.children[1].children[0].src);
assert.equal(new Set(urls()).size,3);
assert.match(urls()[0], /youtube.com\/embed\/M7lc1UVf-VE/);
assert.match(urls()[1], /youtube.com\/embed\/aqz-KE-bpKQ/);
const prior=panes()[0];
run('select(queue[1],false)');
assert.equal(prior,panes()[0]);
get('layout').onclick();
assert.equal(panes().length,0);
assert.match(get('stage').children.at(-1).src,/youtube.com\/embed\/aqz-KE-bpKQ/);
get('layout').onclick();
assert.equal(panes().length,3);
run('removeItem(current)');
assert.equal(count(),2);
assert.equal(panes().length,2);
run('removeItem(current)');
assert.equal(count(),1);
assert.equal(run('multi'),false);
add([one,two,three,four,five].join(', '));
assert.equal(count(),5);
assert.equal(panes().length,4);
get('wall').querySelector('.pager').lastElementChild.onclick();
assert.equal(panes().length,1);
assert.equal(get('wall').querySelector('.pager').lastElementChild.disabled,true);
get('wall').querySelector('.pager').firstElementChild.onclick();
assert.equal(panes().length,4);
assert.equal(run('JSON.parse(localStorage.getItem()).multi'),true);
console.log('Batch validation, mixed YouTube videos and Shorts, duplicate handling, layout switching, tab closing and group navigation passed.');

// The default in-app view must work without getDisplayMedia or any permissions.
async function testMirrors(){
  let calls=0,ended,stopped=0;
  const restricted={
    readyState:'live',getSettings:()=>({displaySurface:'browser'}),
    restrictTo:async t=>{assert.equal(t,get('stage'))},
    stop(){stopped++},addEventListener:(type,fn)=>{if(type==='ended')ended=fn}
  };
  const stream={getVideoTracks:()=>[restricted],getTracks:()=>[restricted],getAudioTracks:()=>[]};
  const desktop=context.window;
  desktop.CSS={supports:k=>k==='-webkit-box-reflect'};
  desktop.removeEventListener=()=>{};
  desktop.navigator={};
  const copies=()=>get('mirrorGrid').children;
  const confirm=n=>{
    get('popup').querySelector('input[name=copies]:checked').value=String(n);
    get('confirmMirror').onclick();
  };
  get('url').value=one;
  get('mirrorStart').onclick();
  assert.match(get('popup').innerHTML,/value="5" checked/);
  const stageFrame=get('stage').children.at(-1);
  confirm(5);
  assert.equal(get('browserTabs').hidden,true);
  assert.equal(get('mirrorGrid').dataset.method,'local');
  assert.equal(get('mirrorSummary').textContent,'5 synced tabs');
  assert.equal(copies().length,4);
  assert.equal(get('stage').children.at(-1),stageFrame);
  assert.equal(get('wall').children.length,0);
  assert.equal(calls,0);
  get('stopMirrors').onclick();
  assert.equal(copies().length,0);
  desktop.BrowserCaptureMediaStreamTrack={prototype:restricted};
  desktop.RestrictionTarget={fromElement:async node=>node};
  desktop.navigator={mediaDevices:{getDisplayMedia:async()=>{calls++;throw Object.assign(Error(),{name:'NotAllowedError'})}}};
  let child;
  desktop.open=()=>child={document:{head:new Element('head'),body:new Element('body'),createElement:t=>new Element(t)},close(){this.closed=true}};
  add([one,one,one,one,one].join('\n'));
  assert.match(get('popup').innerHTML,/value="5" checked/);
  assert.equal(calls,0);
  const existingStage=get('stage').children.at(-1);
  confirm(5);
  assert.equal(calls,0);
  assert.equal(copies().length,4);
  get('browserTabs').onclick();
  get('shareForTabs').onclick();
  await new Promise(r=>setImmediate(r));
  assert.equal(calls,1);
  assert.equal(get('mirrorGrid').dataset.method,'local');
  assert.equal(copies().length,4);
  assert.equal(get('stage').children.at(-1),existingStage);
  assert.equal(get('wall').children.length,0);
  desktop.navigator.mediaDevices.getDisplayMedia=async()=>{calls++;return stream};
  get('browserTabs').onclick();
  get('shareForTabs').onclick();
  await new Promise(r=>setImmediate(r));
  assert.equal(calls,2);
  assert.equal(copies().length,4);
  for(const copy of copies()){
    const video=copy.children[1];
    assert.equal(video.tag,'video');
    assert.equal(video.muted,true);
    assert.equal(video.srcObject,stream);
  }
  copies()[3].children[0].children[2].onclick();
  assert.equal(child.document.body.children[0].srcObject,stream);
  assert.equal(child.opener,null);
  assert.match(child.document.title,/Tab 5/);
  ended();
  assert.equal(stopped,1);
  assert.equal(child.closed,true);
  assert.equal(copies().length,4);
  assert.equal(get('mirrorGrid').dataset.method,'local');
  get('stopMirrors').onclick();
  assert.equal(copies().length,0);
  assert.equal(get('stage').children.at(-1),existingStage);
  for(const n of [2,3,4,5]){
    add(Array(n).fill(two).join('\n'));
    assert.match(get('popup').innerHTML,new RegExp('value="'+n+'" checked'));
    confirm(n);
    assert.equal(copies().length,n-1);
    assert.equal(get('stage').children.at(-1).src,'https://www.youtube.com/embed/aqz-KE-bpKQ?playsinline=1');
    get('stopMirrors').onclick();
  }
  console.log('Five-pane startup, denied permission recovery, tab sharing, pop-out, 2–5 synced views, and shutdown checks passed.');
}
async function testSignedIn(){
  // The signed-in player must allow the YouTube API to attach without reloading
  // existing videos or passing any account details to the embed.
  const signedIn=vm.createContext({...context,location:{hash:'',origin:'https://app.example.org'}});
  signedIn.document={...context.document,querySelector:sel=>sel==='meta[name=playnest-account]'?
    {content:encodeURIComponent(JSON.stringify({uid:'local-identity',email:'local@example.org'}))}:base.querySelector(sel)};
  signedIn.localStorage={getItem:()=>null,setItem(){}};
  for(const file of ['icons.js','media.js','mirrors.js','player.js','app.js'])vm.runInContext(read(file),signedIn);
  assert.equal(vm.runInContext("queue.length===3&&queue.every(v=>v.platform==='YouTube')",signedIn),true);
  const make=i=>vm.runInContext('mediaFrame(starter['+i+'])',signedIn);
  const embedded=make(0);
  const embedLink=new URL(embedded.src);
  assert.equal(embedLink.searchParams.get('enablejsapi'),'1');
  assert.equal(embedLink.searchParams.get('origin'),'https://app.example.org');
  assert.doesNotMatch(embedded.src,/local-identity|local%40/);
  assert.notEqual(embedded.id,make(2).id);
  assert.equal(vm.runInContext("Media.parse('https://www.instagram.com/reel/C3XrIkehuO2/')",signedIn),null);
  console.log('Verified signed-in iframe configuration and isolation.');
  const searches=[],playlist=[];
  signedIn.Date=class extends Date{static now(){return Date.parse("2026-12-23T00:00:00Z")}};
  signedIn.AbortController=AbortController;
  signedIn.window.PlayMatrixLists={add:video=>playlist.push(video)};
  signedIn.fetch=async(path,opts)=>{
    if(path==='/api/search'){
      searches.push(JSON.parse(opts.body).q);
      return Response.json({source:'catalog',videos:[]});
    }
    if(path==='/api/library')return Response.json({videos:[{id:'12345678-0000-4000-8000-000000000000',title:'Sunny beach'}]});
    return {ok:false};
  };
  for(const file of ['discover.js','search.js'])vm.runInContext(read(file),signedIn);
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  add('new punjabi song');
  assert.equal(get('searchResults').hidden,false);
  await flush();
  assert.equal(searches.length,1);
  assert.equal(get('resultList').childElementCount,8);
  assert.match(get('searchYouTube').href,/new%20punjabi%20song/);
  get('moreResults').onclick();
  assert(get('resultList').childElementCount>8);
  const first=get('resultList').firstElementChild;
  first.lastElementChild.onclick();
  assert.equal(playlist[0].id,'78iVnV4HU9Y');
  first.firstElementChild.onclick();
  assert.equal(get('searchBody').hidden,true);
  assert.match(get('stage').lastElementChild.src,/youtube.com\/embed\/78iVnV4HU9Y/);
  assert.equal(vm.runInContext('multi',signedIn),false);
  get('expandSearch').onclick();
  assert.equal(get('url').value,'new punjabi song');
  assert.equal(get('searchBody').hidden,false);
  add('sunny beach');await flush();
  get('resultList').firstElementChild.firstElementChild.onclick();
  assert.match(signedIn.location.href,/^\/library\?v=12345678-/);
  add('https://youtu.be/M7lc1UVf-VE');await flush();
  assert.equal(searches.length,2);
  assert.equal(get('searchResults').hidden,true);
  add('https://example.org/private?token=SECRET');await flush();
  assert.equal(get('tryStream').hidden,false);
  assert.equal(searches.length,2);
  add('new punjabi song');add('not-a-real-topic-777');await flush();
  assert.equal(get('resultList').childElementCount,0);
  assert.match(get('resultMessage').textContent,/No matches/);
  console.log('Verified keyword search, playlist action, player opening, library handoff, link handling and stale search cancellation.');
}
testMirrors().then(testSignedIn).catch(e=>{console.error(e);process.exitCode=1});
