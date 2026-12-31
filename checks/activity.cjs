const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=file=>fs.readFileSync('client/'+file,'utf8');
const html=read('index.html');
const ids=[...html.matchAll(/\bid="([A-Za-z0-9_-]+)"/g)].map(m=>m[1]);
const ui=Object.fromEntries(ids.map(id=>[id,{dataset:{},hidden:false}]));
const Media=require('../client/media.js');
const frames=[],frameMedia=new WeakMap();
function add(url,title,renamed=false){
  const frame={isConnected:true};
  frames.push(frame);
  frameMedia.set(frame,{...Media.parse(url),title,renamed});
  return frame;
}
const yt=add('https://www.youtube.com/shorts/M7lc1UVf-VE?si=secret','Private name',true);
const other=add('https://youtu.be/2ihYj82mREE','');
const stale=add('https://www.instagram.com/reel/C3XrIkehuO2/');
frameMedia.set(stale,{platform:'Instagram',kind:'reel',id:'C3XrIkehuO2'});
ui.viewing.querySelectorAll=sel=>{assert.equal(sel,'iframe.playerFrame');return frames.filter(f=>f.isConnected)};
const listeners={},requests=[],scripts=[],players=new Map();
let observe,tick,sample,status=200,reload=false;
const document={
  visibilityState:'visible',
  addEventListener:(name,fn)=>{listeners[name]=fn},
  createElement:tag=>({tag}),head:{append:s=>scripts.push(s)}
};
const window={
  crypto:{randomUUID:()=> '00112233-4455-4677-8899-aabbccddeeff'},
  addEventListener:document.addEventListener,
  setInterval:(fn,ms)=>{if(ms===2000)sample=fn;else{assert.equal(ms,15000);tick=fn}}
};
const context=vm.createContext({
  $:id=>{assert(ui[id],id);return ui[id]},activeAccount:{uid:'own-id',email:'hidden@invalid.test'},
  Media,window,document,frameMedia,location:{reload:()=>{reload=true}},
  MutationObserver:class {constructor(cb){observe=cb}observe(el){assert.equal(el,ui.viewing)}},
  fetch:async(path,options)=>{
    requests.push({path,options,...JSON.parse(options.body)});
    return {status,ok:status===200};
  }
});
const latest=()=>requests.at(-1);
async function run(){
  vm.runInContext(read('activity.js'),context);
  await tick();await observe();
  assert.equal(requests.length,0);assert.equal(scripts.length,0);
  ui.shareActivity.onclick();
  assert.equal(scripts.length,1);
  assert.equal(scripts[0].src,'https://www.youtube.com/iframe_api');
  assert.equal(ui.shareActivity.textContent,'Stop sharing');
  assert.equal(latest().path,'/api/live');
  assert.equal(latest().options.credentials,'same-origin');
  assert.equal(latest().options.headers['X-PlayMatrix-Live'],'1');
  assert.equal(latest().uid,'own-id');
  assert.doesNotMatch(latest().options.body,/Private name|secret|hidden@/);
  assert.deepEqual(latest().items.map(i=>i.state),['open','open']);
  window.YT={Player:class{
    constructor(frame,{events}){this.events=events;players.set(frame,this)}
    getPlayerState(){return this.state??-1}
    getVideoUrl(){return this.url}
    destroy(){this.destroyed=true}
  }};
  window.onYouTubeIframeAPIReady();
  const player=players.get(yt);
  assert.equal(players.size,2);assert(!players.has(stale));
  player.events.onReady({target:player});
  player.state=1;
  sample();
  assert.deepEqual(latest().items.map(i=>i.state),['playing','open']);
  player.events.onStateChange({data:1});
  player.events.onStateChange({data:2});
  assert.equal(latest().items[0].state,'paused');
  player.events.onStateChange({data:0});
  assert.deepEqual(latest().items.map(i=>i.kind),['video']);
  player.url='https://www.youtube.com/watch?v=PTvhtkB2Bg0';
  player.events.onStateChange({data:1});
  assert.equal(latest().items[0].id,'PTvhtkB2Bg0');
  document.visibilityState='hidden';await listeners.visibilitychange();
  assert.deepEqual(latest().items,[]);assert.equal(latest().options.keepalive,true);
  const previous=requests.length;
  await tick();player.state=2;player.events.onStateChange({data:2});assert.equal(requests.length,previous);
  document.visibilityState='visible';await listeners.visibilitychange();
  assert.equal(latest().items[0].state,'paused');
  yt.isConnected=false;await observe();assert(player.destroyed);
  assert.deepEqual(latest().items.map(i=>i.kind),['video']);
  ui.shareActivity.onclick();assert.deepEqual(latest().items,[]);
  const stopped=requests.length;
  await observe();await tick();assert.equal(requests.length,stopped);
  // History sharing alone must not enable live snapshots or report Instagram plays.
  const plays=[];
  window.watchSharing={enabled:()=>true,playing:items=>plays.push(...items.filter(v=>v.state==='playing'))};
  const separate=add('https://www.youtube.com/watch?v=fyOVKyaKJq4','Secret title',true);
  await listeners['playmatrix-history']();
  assert.equal(plays.length,0);
  players.get(separate).events.onStateChange({data:1});
  assert.equal(plays.length,1);
  assert.equal(plays[0].title,'');
  assert.equal(plays[0].id,'fyOVKyaKJq4');
  assert.equal(requests.length,stopped);
  separate.isConnected=false;
  delete window.watchSharing;
  await observe();
  const twin=add('https://youtu.be/2ihYj82mREE');
  ui.shareActivity.onclick();assert.equal(latest().items.length,1);
  twin.isConnected=false;other.isConnected=false;await observe();
  assert.deepEqual(latest().items,[]);
  add('https://www.youtube.com/watch?v=fyOVKyaKJq4','Scenic Alps');
  await observe();assert.equal(latest().items[0].title,'Scenic Alps');
  ui.player.hidden=true;await observe();assert.deepEqual(latest().items,[]);
  ui.player.hidden=false;await observe();
  status=503;await tick();assert.equal(ui.liveError.hidden,false);
  status=200;await tick();assert.equal(ui.liveError.hidden,true);
  status=403;await tick();assert(reload);assert.equal(ui.shareActivity.textContent,'Share activity');
  status=200;ui.shareActivity.onclick();await listeners.pagehide();assert.deepEqual(latest().items,[]);
  assert(requests.every((r,i)=>r.sequence===i+1));
  console.log('Player sharing checks passed for consent, privacy, playback events, grid, pause, expiry, stop and session changes.');
}
run().catch(e=>{console.error(e);process.exitCode=1});
