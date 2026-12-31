const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync('client/'+name,'utf8');
const Discovery=require('../client/discover.js');
// Keep release-date fixtures relative to the date of the sample catalog.
const originalNow=Date.now;
Date.now=()=>Date.parse('2026-12-23T00:00:00Z');
const choicesTemplate=read('sharing.html').replace('<!-- sharing options -->',read('sharing-options.html'));
const html=read('index.html').replace('<!-- sharing choices -->',choicesTemplate);
for(const id of ['defaultLive','defaultHistory'])assert(choicesTemplate.includes('id="'+id+'" checked'));
const choices=html.split('<dialog id="accountPanel"')[1].split('</dialog>')[0];
for(const id of ['shareActivity','sharePlays','clearShared','toggleBoth']){
  assert(choices.includes('id="'+id+'"'));
  assert(!html.split('</main>')[0].includes('id="'+id+'"'));
}
assert(read('library.html').split('<dialog id="libraryProfile"')[1].includes('id="sharePlays"'));
const store=new Map();
function signedIn(uid,library=false){
  const page=library?read('library.html').replace('<!-- sharing choices -->',choicesTemplate):html;
  const ui={};
  for(const [,id] of page.matchAll(/\bid="([\w-]+)"/g)){
    ui[id]={dataset:{},open:false,showModal(){this.open=true},close(){this.open=false},setAttribute(k,v){this[k]=v},querySelector:()=>({focus(){}})};
  }
  const requests=[],listeners={};
  const registration=(type,cb)=>(listeners[type]??=[]).push(cb);
  const emit=e=>(listeners[e.type]||[]).forEach(f=>f(e));
  const account={uid};
  const get=id=>ui[id];
  const document={getElementById:get,visibilityState:'visible',querySelector:()=>({content:encodeURIComponent(JSON.stringify(account))}),
    addEventListener:registration,dispatchEvent:emit};
  const window={YT:{Player:class{}},addEventListener:registration,crypto:{randomUUID:()=>crypto.randomUUID()},setInterval(){},confirm:()=>true};
  const frame={isConnected:true};
  if(!library)ui.viewing.querySelectorAll=()=>[frame];
  const ctx=vm.createContext({window,document,activeAccount:account,Event,$:get,MutationObserver:class{observe(){}},
    frameMedia:new Map([[frame,{kind:'video',key:'yt-fyOVKyaKJq4',platform:'YouTube',id:'fyOVKyaKJq4'}]]),
    localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
    fetch:async(url,opts)=>{requests.push([url,JSON.parse(opts.body)]);return {ok:true,status:200}}});
  for(const name of (library?['watch','preferences']:['watch','activity','preferences']))vm.runInContext(read(name+'.js'),ctx);
  return {window,ui,requests,emit};
}
// Older versions saved just the two choices. Test upgrades from every
// combination, whether the first page opened is the player or library.
for(const library of [false,true]){
  for(const live of [false,true])for(const history of [false,true]){
    const uid='previous-'+[library,live,history].join('-'),key='playmatrix-sharing-v1:'+uid;
    const legacy=JSON.stringify({uid,live,history});
    store.set(key,legacy);
    const viewer=signedIn(uid,library);
    assert.equal(viewer.ui.sharingChoice.open,!(live&&history));
    assert.equal(viewer.window.watchSharing.enabled(),history);
    assert.equal(viewer.requests.length,Number(live&&!library));
    assert.equal(store.get(key),legacy);
    if(live&&history)continue;
    assert(viewer.ui.defaultLive.checked&&viewer.ui.defaultHistory.checked);
    assert(!viewer.ui.currentSharing.hidden);
    assert.equal(viewer.ui.enableSharing.textContent,'Turn both on');
    if(library)viewer.ui.sharingChoice.oncancel({preventDefault(){}});
    else viewer.ui.declineSharing.onclick();
    const unchanged=signedIn(uid,!library);
    assert(!unchanged.ui.sharingChoice.open);
    assert.equal(unchanged.window.sharingDefaults.get().live,live);
    assert.equal(unchanged.window.watchSharing.enabled(),history);
    store.set(key,legacy);
    const update=signedIn(uid,library);
    update.ui.enableSharing.onclick();
    const updated=signedIn(uid);
    assert(!updated.ui.sharingChoice.open);
    assert.equal(updated.ui.liveControls.dataset.sharing,'true');
    assert(updated.ui.sharePlays.checked);
    updated.ui.toggleBoth.onclick();
    const optedOut=signedIn(uid);
    assert(!optedOut.ui.sharingChoice.open&&!optedOut.requests.length&&!optedOut.ui.sharePlays.checked);
  }
}
store.clear();
console.log('Returning viewers on both pages can accept the defaults or retain either saved setting without repeat prompts.');
const one=signedIn('one');
assert(one.ui.sharingChoice.open);
assert(one.ui.defaultLive.checked&&one.ui.defaultHistory.checked);
assert.equal(one.ui.enableSharing.textContent,'Share both');
assert(!store.size);
assert(!one.window.watchSharing.enabled());
assert.equal(one.ui.liveControls.dataset.sharing,'false');
assert.equal(one.requests.length,0);
assert(one.ui.shareFlag.hidden);
one.ui.enableSharing.onclick();
assert(!one.ui.sharingChoice.open);
assert(one.ui.sharePlays.checked);
assert.equal(one.ui.toggleBoth.textContent,'Turn both off');
assert(one.window.watchSharing.enabled());
assert.equal(one.ui.liveControls.dataset.sharing,'true');
assert.equal(one.requests[0][1].items.length,1);
assert(!one.ui.shareFlag.hidden);
const again=signedIn('one'),other=signedIn('two');
assert(again.window.watchSharing.enabled());
assert(!again.ui.sharingChoice.open);
assert.equal(again.ui.liveControls.dataset.sharing,'true');
assert.equal(other.requests.length,0);
assert(!other.window.watchSharing.enabled());
other.ui.declineSharing.onclick();
assert.equal(other.requests.length,0);
one.ui.shareActivity.onclick();
assert(one.window.watchSharing.enabled());
assert.equal(one.requests.at(-1)[1].items.length,0);
one.ui.sharePlays.checked=false;
one.ui.sharePlays.onchange();
again.emit({type:'storage',key:'playmatrix-sharing-v1:one'});
assert(!again.window.watchSharing.enabled());
assert.equal(again.ui.liveControls.dataset.sharing,'false');
assert.equal(again.requests.at(-1)[1].items.length,0);
assert.equal(signedIn('one').requests.length,0);
assert(!signedIn('two').window.watchSharing.enabled());
const off=signedIn('two');
assert(!off.ui.sharingChoice.open);
assert.equal(off.ui.toggleBoth.textContent,'Turn both on');
off.ui.toggleBoth.onclick();
assert(off.ui.sharePlays.checked&&off.ui.liveControls.dataset.sharing==='true');
assert.equal(off.ui.toggleBoth.textContent,'Turn both off');
off.ui.toggleBoth.onclick();
assert(!off.ui.sharePlays.checked&&off.ui.liveControls.dataset.sharing==='false');
assert.equal(signedIn('two').requests.length,0);
const historyOnly=signedIn('three');
historyOnly.ui.defaultLive.checked=false;
historyOnly.ui.defaultLive.onchange();
assert.equal(historyOnly.ui.enableSharing.textContent,'Share history');
historyOnly.ui.enableSharing.onclick();
assert(historyOnly.window.watchSharing.enabled());
assert(!historyOnly.requests.length);
const libraryVisit=signedIn('three',true);
assert(libraryVisit.ui.sharePlays.checked&&!libraryVisit.ui.sharingChoice.open);
const inLibrary=signedIn('four',true);
assert(inLibrary.ui.sharingChoice.open&&inLibrary.ui.defaultLive.checked&&inLibrary.ui.defaultHistory.checked);
assert(!inLibrary.ui.sharePlays.checked);
inLibrary.ui.enableSharing.onclick();
assert(inLibrary.ui.sharePlays.checked);
const playerVisit=signedIn('four');
assert(playerVisit.ui.sharePlays.checked&&playerVisit.ui.liveControls.dataset.sharing==='true');
assert(!playerVisit.ui.sharingChoice.open);
const liveOnly=signedIn('five');
liveOnly.ui.defaultHistory.checked=false;
liveOnly.ui.defaultHistory.onchange();
assert.equal(liveOnly.ui.enableSharing.textContent,'Share live activity');
liveOnly.ui.enableSharing.onclick();
assert(!liveOnly.window.watchSharing.enabled());
assert.equal(liveOnly.requests[0][0],'/api/live');
const pending=signedIn('six'),parallel=signedIn('six');
pending.ui.sharingChoice.oncancel({preventDefault(){}});
parallel.emit({type:'storage',key:'playmatrix-sharing-v1:six'});
assert(!parallel.ui.sharingChoice.open&&!parallel.requests.length);
assert(!signedIn('six').ui.sharingChoice.open);
store.delete('playmatrix-sharing-v1:four');
playerVisit.emit({type:'storage',key:'playmatrix-sharing-v1:four'});
assert(playerVisit.ui.sharingChoice.open&&!playerVisit.window.watchSharing.enabled());
assert.equal(playerVisit.requests.at(-1)[1].items.length,0);
console.log('Both sharing defaults, first-use confirmation, saved opt-outs, one-click changes, player/library sync and isolation passed.');

for(const phrase of ['new punjabi song','New Punjabi Songs','ਪੰਜਾਬੀ ਗੀਤ','punjabi gana','Karan Aujla','latest hindi songs']){
  assert(Discovery.isQuery(phrase));
  assert(Discovery.music.some(v=>Discovery.matches(phrase,v)));
}
for(const value of ['https://youtu.be/M7lc1UVf-VE','a\nhttps://example.org/?token=private','file:///video.mp4','app.example.org/watch','blob:secret','My Video.mp4','person@example.org']){
  assert(!Discovery.isQuery(value),value);
}
async function server(){
  const {default:worker}=await import('data:text/javascript;base64,'+fs.readFileSync('dist/server/index.js').toString('base64'));
  const calls=[],query='new Punjabi song';
  const post=(q,headers={},env={})=>worker.fetch(new Request('https://app.example.org/api/search',{
    method:'POST',headers:{'oai-authenticated-user-id':'current-user','X-PlayMatrix-Search':'1','content-type':'application/json',...headers},body:JSON.stringify({q})
  }),env);
  assert.equal((await post(query,{'sec-fetch-site':'cross-site'})).status,403);
  assert.equal((await post(query,{'X-PlayMatrix-Search':''})).status,403);
  assert.equal((await post('a'.repeat(121))).status,400);
  assert.equal((await post('https://private.example.org/?t=test')) .status,400);
  const original=global.fetch;
  try{
    global.fetch=async(url,init)=>{
      calls.push([new URL(url),init]);
      if(calls.length>1)return new Response('',{status:503});
      return new Response('<feed><entry><yt:videoId>78iVnV4HU9Y</yt:videoId><title>New &amp; old</title><published>2026-12-10T12:20:00Z</published></entry><entry><yt:videoId>not-an-id</yt:videoId><title>Invalid</title></entry></feed>');
    };
    const feeds=await (await post(query,{'oai-authenticated-user-id':''})).json();
    assert.equal(feeds.source,'channels');
    assert.equal(feeds.videos.length,1);
    assert.equal(feeds.videos[0].title,'New & old');
    assert(calls.length<=5);
    assert(calls.every(([u])=>u.origin==='https://www.youtube.com'&&u.pathname==='/feeds/videos.xml'&&/^[\w-]{24}$/.test(u.searchParams.get('channel_id'))));
    assert(!JSON.stringify(calls).includes('current-user'));
    global.fetch=async(url,opts)=>{
      calls.push([url,opts]);
      return Response.json({items:[
        {id:{videoId:'78iVnV4HU9Y'},snippet:{title:'A &#39;song&#39;',channelTitle:'A &amp; B'}},
        {id:{videoId:'<script>'},snippet:{title:'bad'}}
      ]});
    };
    const official=await (await post(query,{}, {YOUTUBE_API_KEY:'test-only-key'})).json();
    assert.equal(official.source,'youtube');
    assert.equal(official.videos.length,1);
    assert.equal(official.videos[0].title,"A 'song'");
    const [url,options]=calls.at(-1);
    assert.equal(url.hostname,'youtube.googleapis.com');
    assert.equal(url.searchParams.get('q'),query);
    assert.equal(url.searchParams.get('videoEmbeddable'),'true');
    assert.equal(options.headers['X-Goog-Api-Key'],'test-only-key');
    assert(!JSON.stringify(official).includes('test-only-key'));
    global.fetch=async()=>{throw Error('Provider unreachable')};
    assert.deepEqual(await (await post(query,{}, {YOUTUBE_API_KEY:'test-only-key'})).json(),{source:'catalog',videos:[]});
    console.log('Search auth, secret isolation, channel feeds, keyword matching, YouTube adapter and offline catalog fallback passed.');
  }finally{global.fetch=original}
}
server().finally(()=>{Date.now=originalNow}).catch(error=>{console.error(String(error),error.stack.split('\n')[1].slice(0,150));process.exitCode=1});
