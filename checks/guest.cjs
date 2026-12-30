// Run the scripts the built Worker actually delivers for anonymous requests,
// including the library page. Exercise the portal form against a local DB.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {webcrypto,randomUUID}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const db=new DatabaseSync(':memory:');
for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(fs.readFileSync('drizzle/'+file,'utf8'));
const origin='https://playmatrix.example';
const owner='owner@example.org';
const env={PLAYNEST_OWNER_EMAIL:owner,DB:{async batch(statements){
  const results=[];
  for(const statement of statements)results.push(await statement.all());
  return results;
},prepare(q){
  const statement=db.prepare(q);
  return {bind:(...args)=>({all:async()=>({results:statement.all(...args)}),run:async()=>statement.run(...args)})};
}}};
const id=randomUUID();
db.prepare('INSERT INTO playmatrix_videos (id,title,mime,bytes,published) VALUES (?,?,?,?,?)').run(id,'A test video','video/mp4',1200,Date.now());
let worker,cookie='';
async function request(path,options={},asOwner=false){
  const headers=new Headers(options.headers||{});
  if(asOwner){
    headers.set('oai-authenticated-user-id','owner-id');
    headers.set('oai-authenticated-user-email',owner);
    headers.set('origin',origin);
    if(cookie)headers.set('cookie',cookie);
  }
  const response=await worker.fetch(new Request(new URL(path,origin),{...options,headers}),env);
  if(asOwner&&response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
  return response;
}
const settle=()=>new Promise(done=>setImmediate(done));
async function page(path,asOwner=false,stored=new Map()){
  const html=await (await request(path,{},asOwner)).text();
  const nodes=new Map(),requests=[],storageKeys=[];
  class Element{
    constructor(tag){
      this.tag=tag;this.value='';this.children=[];this.style={setProperty(){}};this.dataset={};this.attrs={};this.events={};this.sel={};
      this.classList={add(){},remove(){},toggle(){}};
    }
    set innerHTML(markup){
      this.markup=markup;this.children=[];
      if(markup)this.append(new Element('content'));
      for(const m of markup.matchAll(/<([a-z0-9]+)\s[^>]*?\bid="([\w-]+)"[^>]*>/gi)){
        const el=new Element(m[1]);nodes.set(m[2],el);
        el.hidden=/\shidden\b/.test(m[0]);
        for(const attr of m[0].matchAll(/data-([a-z]+)="([^"]*)"/g))el.dataset[attr[1]]=attr[2];
      }
    }
    get innerHTML(){return this.markup||''}
    get childElementCount(){return this.children.length}
    get firstElementChild(){return this.children[0]}
    get lastElementChild(){return this.children.at(-1)}
    setAttribute(k,v){this.attrs[k]=v}
    removeAttribute(k){delete this.attrs[k]}
    addEventListener(k,fn){this.events[k]=fn}
    getBoundingClientRect(){return {top:0,left:0,bottom:0,right:0,width:0}}
    replaceChildren(...children){this.children=children}
    append(...children){this.children.push(...children)}
    querySelectorAll(){return []}
    querySelector(s){return this.sel[s]??=new Element(s)}
    closest(s){return this.querySelector(s)}
    scrollIntoView(){} focus(){} blur(){} pause(){} load(){} close(){this.open=false} showModal(){this.open=true}
  }
  const root=new Element('html');root.innerHTML=html;
  const meta=html.match(/name="playnest-account" content="([^"]+)"/)?.[1];
  const get=id=>nodes.get(id)||null;
  const matchMedia=()=>({matches:false});
  const events=new Map();
  const window={crypto:webcrypto,scrollTo(){},matchMedia,addEventListener(){},setInterval(){if(!asOwner)throw Error('Guest polling')}};
  const document={getElementById:get,documentElement:root,body:new Element('body'),visibilityState:'visible',createElement:t=>new Element(t),
    querySelectorAll:()=>[],querySelector:s=>s.includes('playnest-account')&&meta?{content:meta}:s.includes('theme-color')?{}:null,
    addEventListener(name,handler){if(!events.has(name))events.set(name,[]);events.get(name).push(handler)},
    dispatchEvent(e){for(const handler of events.get(e.type)||[])handler(e)}
  };
  const location={hash:'',origin,pathname:path,search:'',replace(url){this.to=url}};
  const context=vm.createContext({window,document,location,history:{replaceState(){}},matchMedia,navigator:{},MutationObserver:class{observe(){}},Image:class extends Element{},
    innerWidth:1300,innerHeight:840,URL,URLSearchParams,TextEncoder,crypto:webcrypto,AbortController,AbortSignal,Event,
    setTimeout(){},clearTimeout(){},localStorage:{getItem(k){storageKeys.push(k);return stored.get(k)||null},setItem(k,value){storageKeys.push(k);stored.set(k,value)}},
    fetch:async(url,opts)=>{
      requests.push({url,body:opts?.body});
      if(url==='/api/search')return Response.json({source:'catalog',videos:[]});
      return request(url,opts,asOwner);
    }});
  for(const [,url] of html.matchAll(/<script defer src="([^"]+)"/g)){
    const asset=await request(url);assert.equal(asset.status,200);
    vm.runInContext(await asset.text(),context,{filename:url});
  }
  await settle();
  return {html,requests,storageKeys,get,location,context};
}
async function main(){
  worker=(await import('data:text/javascript;base64,'+fs.readFileSync('dist/server/index.js').toString('base64'))).default;
  const key='playmatrix-guest-v1';
  const beach={url:'https://www.instagram.com/reel/C3XrIkehuO2/',cover:'bali'};
  const lights={url:'https://www.instagram.com/reel/DClQcIboJDr/',cover:'lights'};
  const oldQueue=[{url:'https://youtu.be/fyOVKyaKJq4'},beach,{url:'https://youtu.be/PTvhtkB2Bg0'},lights,{url:'https://youtu.be/2ihYj82mREE'}];
  const stored=new Map([[key,JSON.stringify({demo:true,key:'ig-C3XrIkehuO2',queue:oldQueue,saved:[beach],history:[lights]})]]);
  const returning=await page('/',false,stored);
  const run=src=>vm.runInContext(src,returning.context);
  assert.equal(returning.get('queueList').children.length,3);
  assert(run("queue.every(v=>v.platform==='YouTube')&&current.id==='fyOVKyaKJq4'"));
  assert(run("saved[0].id==='C3XrIkehuO2'&&historyList[0].id==='DClQcIboJDr'"));
  assert(run("initialTabs({demo:false,queue:[{url:'https://instagram.com/reel/MyVideo/'},...starter]}).length===4"));
  assert(run("initialTabs({demo:false,queue:[]}).length===0"));
  assert(run("initialTabs({demo:false,queue:[{url:'https://instagram.com/reel/C3XrIkehuO2/'}]}).length===1"));
  run('save()');
  assert.equal(JSON.parse(stored.get(key)).queue.length,3);
  console.log('Existing sample tabs migrated, personal tabs and collections preserved.');
  const visitor=await page('/');
  const get=visitor.get;
  assert(!get('guestSignIn').hidden);
  assert.equal(get('queueList').children.length,3);
  assert(!get('adminLink')&&!get('accountPanel'));
  assert.equal(visitor.requests.length,0);
  get('url').value='new punjabi song';
  get('add').onsubmit({preventDefault(){}});
  await settle();
  get('resultList').firstElementChild.firstElementChild.onclick();
  assert.match(get('stage').lastElementChild.src,/youtube.com\/embed\//);
  get('saveVideo').onclick();
  get('url').value='https://instagram.com/reel/C3XrIkehuO2/';
  get('add').onsubmit({preventDefault(){}});
  if(vm.runInContext('multi',visitor.context))get('layout').onclick();
  assert.match(get('stage').lastElementChild.src,/instagram.com\/reel\//);
  assert(visitor.storageKeys.length>0&&visitor.storageKeys.every(k=>k.startsWith('playmatrix-guest-')));
  assert.deepEqual(visitor.requests.map(r=>r.url),['/api/search','/api/library']);
  const library=await page('/library');
  assert.equal(library.get('libraryPlayer').src,'/api/library/'+id);
  assert(!library.get('libraryAccount')&&!library.get('libraryAdmin'));
  assert(!library.get('startUpload')&&!library.get('removeVideo')&&!library.get('publishForm'));
  library.get('libraryPlayer').events.playing();
  await settle();
  assert.deepEqual(library.requests.map(r=>r.url),['/api/library']);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM playnest_accounts').get().n,0);
  console.log('Guest player, search, library, local state, no account writes or sharing requests passed.');

  // Confirm preselected defaults in the actual signed-in HTML. Simulate an
  // eligible playback and check the resulting private record in SQLite.
  const preferences=new Map();
  const profile=await page('/',true,preferences);
  assert(profile.get('sharingChoice').open);
  assert(profile.get('defaultLive').checked&&profile.get('defaultHistory').checked);
  assert(!profile.requests.some(r=>['/api/history','/api/live'].includes(r.url)));
  profile.get('enableSharing').onclick();
  assert(!profile.get('sharingChoice').open);
  assert.equal(profile.get('liveControls').dataset.sharing,'true');
  assert(profile.get('sharePlays').checked);
  const collection=await page('/library',true,preferences);
  assert(!collection.get('sharingChoice').open&&collection.get('sharePlays').checked);
  const playing=collection.get('libraryPlayer');
  playing.readyState=4;playing.paused=false;
  playing.events.playing();await settle();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM playmatrix_history').get().n,1);
  const off=await page('/',true,preferences);
  off.get('toggleBoth').onclick();
  const savedOff=await page('/library',true,preferences);
  assert(!savedOff.get('sharingChoice').open&&!savedOff.get('sharePlays').checked);
  console.log('Signed-in defaults, shared playback and saved opt-out passed on both built pages.');

  const priorPrefs=new Map([['playmatrix-sharing-v1:owner-id',JSON.stringify({uid:'owner-id',live:false,history:false})]]);
  const returningViewer=await page('/',true,priorPrefs);
  assert(returningViewer.get('sharingChoice').open);
  assert(returningViewer.get('defaultLive').checked&&returningViewer.get('defaultHistory').checked);
  assert.equal(returningViewer.get('currentSharing').textContent,'Both settings are currently off.');
  assert(!returningViewer.requests.some(r=>['/api/history','/api/live'].includes(r.url)));
  returningViewer.get('enableSharing').onclick();
  assert.equal(returningViewer.get('sharingStatus').textContent,'Live and history on');
  assert.equal(returningViewer.get('liveControls').dataset.sharing,'true');
  assert(returningViewer.get('sharePlays').checked);
  const reopened=await page('/library',true,priorPrefs);
  assert(reopened.get('sharePlays').checked&&!reopened.get('sharingChoice').open);
  console.log('Returning viewer upgrade passed on built player and library.');

  const password=randomUUID();
  const setup=await page('/admin',true);
  const submit=async(screen,value,confirm='')=>{
    screen.get('adminPassword').value=value;
    screen.get('confirmPassword').value=confirm;
    await screen.get('unlockForm').onsubmit({preventDefault(){}});
  };
  await submit(setup,password,'different');
  assert.equal(setup.requests.length,0);
  await submit(setup,password,password);
  assert.equal(setup.location.to,'/admin');
  assert(setup.requests.every(r=>!r.body?.includes(password)));
  assert.equal(setup.get('adminPassword').value,'');
  assert.match(await (await request('/admin',{},true)).text(),/src="\/admin.js"/);
  const session=cookie;cookie='';
  const challenge=await page('/admin',true);
  assert.equal(challenge.get('unlockForm').dataset.action,'unlock');
  await submit(challenge,randomUUID());
  assert.equal(challenge.location.to,undefined);
  assert.match(challenge.get('unlockError').textContent,/Incorrect/);
  await submit(challenge,password);
  assert.equal(challenge.location.to,'/admin');
  assert.notEqual(cookie,session);
  const result=await request('/api/admin/session',{method:'POST',headers:{'Content-Type':'application/json','X-PlayMatrix-Admin':'1'},body:'{"action":"lock"}'},true);
  assert.equal(result.status,200);
  assert.equal((await request('/api/accounts',{},true)).status,403);
  console.log('Password setup, real Web Crypto, session issuance, invalid password, re-entry and locking passed.');
}
main().then(()=>db.close()).catch(e=>{console.error(String(e),e.stack.split('\n').slice(1,6).map(l=>l.slice(0,160)));process.exitCode=1});
