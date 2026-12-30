const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=file=>fs.readFileSync('client/'+file,'utf8');
const wait=()=>new Promise(done=>setImmediate(done));
class Element {
  constructor(){this.children=[];this.dataset={};this.attrs={};this.events={};this.paused=true;this.hidden=true;this.value=''}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=nodes}
  setAttribute(k,v){this.attrs[k]=v}
  removeAttribute(k){delete this[k]}
  addEventListener(k,fn){this.events[k]=fn}
  pause(){this.paused=true}
  focus(){} reset(){} load(){}
}
async function test(owner){
  const html=read('library.html');
  const ui=Object.fromEntries([...html.matchAll(/\bid="(\w+)"/g)].map(m=>[m[1],new Element()]));
  const account={uid:'member',owner,unlocked:owner};
  const requests=[],events={},plays=[];
  const sample={title:'A <strong> title',id:'example',mime:'video/mp4',bytes:4000};
  const document={
    getElementById:id=>{assert(ui[id],id);return ui[id]},createElement:()=>new Element(),
    visibilityState:'visible',querySelectorAll:()=>[],querySelector:()=>({content:encodeURIComponent(JSON.stringify(account))}),
    addEventListener:(k,cb)=>events[k]=cb,dispatchEvent:ev=>events[ev.type]?.(),documentElement:new Element()
  };
  const env=vm.createContext({
    document,window:{setInterval(){},addEventListener(){},confirm:()=>true},
    location:{search:''},history:{replaceState(){}},Event,URLSearchParams,
    fetch:async(path,opt)=>{
      requests.push(path);
      const reply=data=>({ok:true,status:200,json:async()=>data});
      if(path==='/api/history'){plays.push({method:opt.method,...JSON.parse(opt.body)});return reply({ok:true,played:Date.now()})}
      if(path==='/api/library'&&opt.method==='POST'){
        assert(owner);assert.equal(opt.headers['X-PlayMatrix-Library'],'1');
        return reply({video:{...sample,id:'new',title:decodeURIComponent(opt.headers['X-Video-Title'])}});
      }
      if(opt.method==='DELETE'){assert(owner);return reply({ok:true})}
      if(path==='/api/library')return reply({videos:owner?[]:[sample]});
      throw Error(path);
    }
  });
  for(const script of ['icons.js','watch.js','library.js'])vm.runInContext(read(script),env);
  await wait();
  assert.equal(ui.libraryAdmin.hidden,!owner);
  assert.equal(ui.startUpload.hidden,!owner);
  assert.equal(ui.removeVideo.hidden,!owner);
  assert.equal(ui.sharePlays.checked,false);
  assert.equal(ui.libraryEmpty.hidden,!owner);
  if(owner){
    ui.startUpload.onclick();
    ui.videoFile.files=[{name:'Ocean.mp4',type:'video/mp4',size:2048}];ui.videoFile.onchange();
    assert.equal(ui.videoTitle.value,'Ocean');
    await ui.publishForm.onsubmit({preventDefault(){}});
    assert.equal(ui.playingTitle.textContent,'Ocean');
    assert.equal(ui.libraryPlayer.src,'/api/library/new');
    await ui.removeVideo.onclick();
    assert.equal(ui.libraryEmpty.hidden,false);
    assert.equal(ui.videoList.children.length,0);
    return;
  }
  assert.equal(ui.playingTitle.textContent,sample.title);
  assert.equal(ui.libraryPlayer.src,'/api/library/example');
  const player=ui.libraryPlayer;
  player.readyState=4;player.paused=false;
  player.events.playing();await wait();assert.equal(plays.length,0);
  player.paused=true;
  ui.sharePlays.checked=true;ui.sharePlays.onchange();
  await wait();assert.equal(plays.length,0);
  player.paused=false;
  player.events.playing();player.events.playing();await wait();
  assert.equal(plays.length,1);assert.equal(plays[0].video.kind,'library');assert(plays[0].consent);
  assert.equal(plays[0].uid,account.uid);
  ui.sharePlays.checked=false;ui.sharePlays.onchange();
  player.events.playing();await wait();assert.equal(plays.length,1);
  await ui.clearShared.onclick();assert.equal(plays[1].method,'DELETE');
  assert.equal(ui.sharePlays.checked,false);
  assert(!requests.includes('/api/live'));
}
(async()=>{
  await test(true);await test(false);
  console.log('Library controls passed owner publishing, viewer playback, separate history consent, deduplication and clear.');
})().catch(err=>{console.error(err);process.exitCode=1});
