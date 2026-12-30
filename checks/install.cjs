const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=file=>fs.readFileSync('client/'+file,'utf8');
const manifest=JSON.parse(source('manifest.webmanifest'));
assert.equal(manifest.name,'PlayMatrix');
assert.equal(manifest.display,'standalone');
assert.equal(manifest.start_url,'/');
assert.equal(manifest.scope,'/');
for(const n of [192,512]){
  assert(manifest.icons.some(i=>i.sizes===n+'x'+n&&i.purpose==='any'));
}
assert(manifest.icons.some(i=>i.purpose==='maskable'));
for(const icon of [...manifest.icons,{src:'/assets/apple-touch-icon.png',sizes:'180x180'}]){
  const data=fs.readFileSync('client'+icon.src);
  assert.equal(data.readUInt32BE(0),0x89504e47);
  assert.equal(icon.sizes,data.readUInt32BE(16)+'x'+data.readUInt32BE(20));
}
const markup=source('install.html');
class Element {
  constructor(){this.dataset={};this.listeners={};this.hidden=false;this.textContent='';this.attrs={}}
  addEventListener(name,fn){this.listeners[name]=fn}
  setAttribute(k,v){this.attrs[k]=v}
}
function browser(userAgent,standalone=false,platform='',maxTouchPoints=0){
  const ui=Object.fromEntries([...markup.matchAll(/\bid="(\w+)"/g)].map(m=>[m[1],new Element()]));
  const tabs=[...markup.matchAll(/data-for="(\w+)"/g)].map(m=>Object.assign(new Element(),{dataset:{for:m[1]}}));
  const events={},registrations=[];
  const navigator={userAgent,platform,maxTouchPoints,serviceWorker:{register:async(url,opts)=>registrations.push([url,opts.scope])}};
  const env=vm.createContext({
    window:{isSecureContext:true,matchMedia:()=>({matches:standalone}),addEventListener:(n,fn)=>events[n]=fn},
    navigator,location:{origin:'https://test.example'},
    document:{getElementById:id=>{assert(ui[id],id);return ui[id]},querySelectorAll:selector=>selector==='[data-for]'?tabs:[]}
  });
  vm.runInContext(source('launch.js'),env);
  assert.deepEqual(registrations,[['/sw.js','/']]);
  return {ui,tabs,events};
}
async function prompts(){
  for(const [ua,active,platform,touch] of [
    ['Android Chrome','android'],['Mozilla iPhone Safari','ios'],['Safari','ios','MacIntel',5],['Chrome','desktop']
  ]){
    const {ui,tabs}=browser(ua,false,platform,touch);
    assert.equal(ui[active+'Steps'].hidden,false);
    assert.equal(tabs.filter(b=>b.attrs['aria-pressed']==='true').length,1);
    for(const tab of tabs){tab.onclick();assert.equal(ui[tab.dataset.for+'Steps'].hidden,false)}
  }
  const {ui,events}=browser('Android');
  assert(ui.installApp.hidden);
  let calls=0;
  const offer=outcome=>({preventDefault(){},prompt:async()=>{calls++},userChoice:Promise.resolve({outcome})});
  events.beforeinstallprompt(offer('dismissed'));assert(!ui.installApp.hidden);
  await ui.installApp.onclick();await ui.installApp.onclick();
  assert.equal(calls,1);assert.match(ui.installStatus.textContent,/canceled/);
  events.beforeinstallprompt(offer('accepted'));await ui.installApp.onclick();
  assert.equal(calls,2);events.appinstalled();assert.match(ui.installStatus.textContent,/Installed/);
  const launched=browser('iPhone',true).ui;
  assert(launched.instructions.hidden);assert(launched.installApp.hidden);
  assert.match(launched.pageHeading.textContent,/running/);
  await ui.copyInstall.onclick();assert.equal(ui.copyStatus.textContent,'https://test.example/install');
  const v=ui.testClip;
  v.play=async()=>{};await ui.runTest.onclick();
  assert.equal(ui.testResult.dataset.state,'loading');
  Object.assign(v,{paused:false,currentTime:.7,videoWidth:768,readyState:4});
  v.listeners.timeupdate();
  assert.equal(ui.testResult.dataset.state,'pass');
  v.listeners.ended();assert.match(ui.testResult.textContent,/complete/);
  v.play=async()=>{throw Error('Network unavailable')};
  await ui.runTest.onclick();assert.equal(ui.testResult.dataset.state,'error');assert(!ui.runTest.disabled);
}
async function offline(){
  let dispatch,network=0;
  const origin='https://example.test';
  vm.runInNewContext(source('sw.js'),{
    URL,Response,self:{location:{origin},addEventListener:(kind,action)=>dispatch=action},
    fetch:async()=>{network++;throw Error('offline')}
  });
  function request(path,mode='navigate',method='GET'){
    let result=null;
    dispatch({request:{url:new URL(path,origin).href,method,mode},respondWith:p=>{result=p}});
    return result;
  }
  for(const path of ['/api/history','/api/accounts','/api/library/abcd','/api/seen','/signin-with-chatgpt','/callback?code=test','/signout-with-chatgpt','https://www.youtube.com/']){
    assert.equal(request(path),null);
  }
  assert.equal(request('/','navigate','POST'),null);
  assert.equal(request('/','cors'),null);
  assert.equal(network,0);
  const fallback=await request('/admin');
  assert.equal(fallback.status,503);assert.equal(fallback.headers.get('cache-control'),'no-store');
  const text=await fallback.text();
  assert.match(text,/Try again/);assert.doesNotMatch(text,/playnest-account|admin.js|example.org/);
}
async function liveBuild(){
  const content=fs.readFileSync('dist/server/index.js','utf8');
  const worker=(await import('data:text/javascript;base64,'+Buffer.from(content).toString('base64'))).default;
  const get=(path,method='GET',headers={})=>worker.fetch(new Request('https://test.example'+path,{method,headers}),{});
  for(const route of ['/','/admin','/library','/install','/install/']){
    const response=await get(route);assert.equal(response.status,200);
    const html=await response.text();
    assert.match(html,/rel="manifest" href="\/manifest.webmanifest"/);
    assert.match(html,/apple-touch-icon.png/);
    assert.match(html,/src="\/launch.js"/);
    if(route.startsWith('/install')){
      assert.match(html,/id="runTest"/);assert.doesNotMatch(html,/playnest-account|__PLAYNEST|\/api\/history/);
    }
  }
  assert.equal((await get('/api/accounts')).status,401);
  assert.equal((await get('/manifest.webmanifest')).headers.get('content-type'),'application/manifest+json');
  assert.match((await get('/sw.js')).headers.get('content-type'),/javascript/);
  for(const icon of manifest.icons){
    assert.equal((await get(icon.src)).headers.get('content-type'),'image/png');
  }
  const path='/assets/playback-test.mp4',file=fs.readFileSync('client'+path);
  const head=await get(path,'HEAD');assert.equal(head.body,null);
  assert.equal(head.headers.get('content-length'),String(file.length));
  assert.equal(head.headers.get('accept-ranges'),'bytes');
  const parts=[];
  for(let i=0;i<file.length;i+=65536){
    const response=await get(path,'GET',{range:'bytes='+i+'-'+(i+65535)});
    assert.equal(response.status,206);assert.equal(response.headers.get('content-type'),'video/mp4');
    parts.push(Buffer.from(await response.arrayBuffer()));
  }
  const assembled=Buffer.concat(parts);
  assert(assembled.equals(file));
  assert.equal((await get(path,'GET',{range:'bytes='+file.length+'-'})).status,416);
  if(process.env.TEST_DECODE)require('node:child_process').execFileSync('ffmpeg',['-v','error','-xerror','-i','pipe:0','-f','null','-'],{input:assembled});
}
(async()=>{await prompts();await offline();await liveBuild();console.log('Verified install metadata, icons, phone/desktop instructions, prompt and standalone modes, offline handling, account isolation and test video seeking.')})().catch(e=>{console.error(String(e));process.exitCode=1});
