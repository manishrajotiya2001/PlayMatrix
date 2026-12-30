const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync('client/'+name,'utf8');
const Discovery=require('../client/discover.js');
// Keep release-date fixtures relative to the date of the sample catalog.
const originalNow=Date.now;
Date.now=()=>Date.parse('2026-12-23T00:00:00Z');
const html=read('index.html');
const choices=html.split('<dialog id="accountPanel"')[1].split('</dialog>')[0];
for(const id of ['shareActivity','sharePlays','clearShared','enableSharing','declineSharing']){
  assert(choices.includes('id="'+id+'"'));
  assert(!html.split('</main>')[0].includes('id="'+id+'"'));
}
assert(read('library.html').split('<dialog id="libraryProfile"')[1].includes('id="sharePlays"'));
const store=new Map();
function signedIn(uid){
  const ui={};
  for(const [,id] of html.matchAll(/\bid="([\w-]+)"/g)){
    ui[id]={dataset:{},setAttribute(k,v){this[k]=v},querySelector:()=>({focus(){}})};
  }
  const requests=[],listeners={};
  const registration=(type,cb)=>(listeners[type]??=[]).push(cb);
  const emit=e=>(listeners[e.type]||[]).forEach(f=>f(e));
  const account={uid};
  const get=id=>ui[id];
  const document={getElementById:get,visibilityState:'visible',querySelector:()=>({content:encodeURIComponent(JSON.stringify(account))}),
    addEventListener:registration,dispatchEvent:emit};
  const window={addEventListener:registration,crypto:{randomUUID:()=>crypto.randomUUID()},setInterval(){},confirm:()=>true};
  const frame={isConnected:true};
  ui.viewing.querySelectorAll=()=>[frame];
  const ctx=vm.createContext({window,document,activeAccount:account,Event,$:get,MutationObserver:class{observe(){}},
    frameMedia:new Map([[frame,{kind:'reel',key:'ig-abcde',platform:'Instagram',id:'abcde'}]]),
    localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
    fetch:async(url,opts)=>{requests.push([url,JSON.parse(opts.body)]);return {ok:true,status:200}}});
  for(const name of ['watch','activity','preferences'])vm.runInContext(read(name+'.js'),ctx);
  return {window,ui,requests,emit};
}
const one=signedIn('one');
assert(!one.window.watchSharing.enabled());
assert.equal(one.ui.liveControls.dataset.sharing,'false');
assert.equal(one.requests.length,0);
assert(one.ui.shareFlag.hidden);
one.ui.enableSharing.onclick();
assert(one.window.watchSharing.enabled());
assert.equal(one.ui.liveControls.dataset.sharing,'true');
assert.equal(one.requests[0][1].items.length,1);
assert(!one.ui.shareFlag.hidden);
const again=signedIn('one'),other=signedIn('two');
assert(again.window.watchSharing.enabled());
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
console.log('Account controls, opt-in defaults, returning users, separate switches, revocation and cross-account isolation passed.');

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
  assert.equal((await post(query,{'oai-authenticated-user-id':''})).status,401);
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
    const feeds=await (await post(query)).json();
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
