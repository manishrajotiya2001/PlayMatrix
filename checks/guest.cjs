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
async function request(path,options={},actor=false){
  const headers=new Headers(options.headers||{});
  if(actor){
    headers.set('oai-authenticated-user-id',actor===true?'owner-id':'viewer-id');
    headers.set('oai-authenticated-user-email',actor===true?owner:'viewer@example.org');
    headers.set('origin',origin);
    if(actor===true&&cookie)headers.set('cookie',cookie);
  }
  const response=await worker.fetch(new Request(new URL(path,origin),{...options,headers}),env);
  if(actor===true&&response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
  return response;
}
const settle=()=>new Promise(done=>setImmediate(done));
async function page(path,actor=false,stored=new Map(),tab=new Map()){
  const html=await (await request(path,{},actor)).text();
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
        const href=m[0].match(/ href="([^"]+)"/)?.[1];
        if(href)el.href=new URL(href,origin).href;
        el.checked=/\schecked\b/.test(m[0]);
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
    querySelector(s){return s==='track'?null:this.sel[s]??=new Element(s)}
    play(){this.paused=false;return Promise.resolve()}
    closest(s){return this.querySelector(s)}
    scrollIntoView(){} focus(){} blur(){} pause(){} load(){} close(){this.open=false} showModal(){this.open=true}
  }
  const root=new Element('html');root.innerHTML=html;
  const meta=html.match(/name="playnest-account" content="([^"]+)"/)?.[1];
  const get=id=>nodes.get(id)||null;
  const matchMedia=()=>({matches:false});
  const events=new Map();
  const timers=new Map();
  const window={crypto:webcrypto,scrollTo(){},matchMedia,addEventListener(){},setInterval(fn,ms){
    if(!actor)throw Error('Guest polling');
    timers.set(ms,fn);
  }};
  window.top=window;
  const document={getElementById:get,documentElement:root,body:new Element('body'),visibilityState:'visible',createElement:t=>new Element(t),
    querySelectorAll:()=>[],querySelector:s=>s.includes('playnest-account')&&meta?{content:meta}:s.includes('theme-color')?{}:null,
    addEventListener(name,handler){if(!events.has(name))events.set(name,[]);events.get(name).push(handler)},
    dispatchEvent(e){for(const handler of events.get(e.type)||[])handler(e)}
  };
  const location=new URL(path,origin);
  location.assign=location.replace=url=>{location.to=url};
  const sessionStorage={getItem:k=>tab.get(k)||null,removeItem:k=>tab.delete(k),setItem:(k,v)=>tab.set(k,v)};
  const history={replaceState(_state,_title,url){location.href=new URL(url,location).href}};
  const context=vm.createContext({window,document,location,history,sessionStorage,matchMedia,navigator:{},MutationObserver:class{observe(){}},Image:class extends Element{},
    innerWidth:1300,innerHeight:840,URL,URLSearchParams,TextEncoder,crypto:webcrypto,AbortController,AbortSignal,Event,
    setTimeout(){},clearTimeout(){},localStorage:{getItem(k){storageKeys.push(k);return stored.get(k)||null},setItem(k,value){storageKeys.push(k);stored.set(k,value)}},
    fetch:async(url,opts)=>{
      requests.push({url,body:opts?.body});
      if(url==='/api/search')return Response.json({source:'catalog',videos:[]});
      return request(url,opts,actor);
    }});
  for(const [,url] of html.matchAll(/<script defer src="([^"]+)"/g)){
    const asset=await request(url);assert.equal(asset.status,200);
    vm.runInContext(await asset.text(),context,{filename:url});
  }
  await settle();
  return {html,requests,storageKeys,get,location,context,timers};
}
async function main(){
  worker=(await import('data:text/javascript;base64,'+fs.readFileSync('dist/server/index.js').toString('base64'))).default;
  const key='playmatrix-guest-v1';
  const beach={url:'https://www.instagram.com/reel/C3XrIkehuO2/',cover:'bali'};
  const lights={url:'https://www.instagram.com/reel/DClQcIboJDr/',cover:'lights'};
  const oldQueue=[{url:'https://youtu.be/fyOVKyaKJq4'},beach,{url:'https://youtu.be/PTvhtkB2Bg0'},lights,{url:'https://youtu.be/2ihYj82mREE'}];
  const stored=new Map([[key,JSON.stringify({demo:true,key:'ig-C3XrIkehuO2',queue:oldQueue,saved:[beach,oldQueue[0]],history:[lights,oldQueue[2]]})]]);
  const returning=await page('/',false,stored);
  const run=src=>vm.runInContext(src,returning.context);
  assert.equal(returning.get('queueList').children.length,3);
  assert(run("queue.every(v=>v.platform==='YouTube')&&current.id==='fyOVKyaKJq4'"));
  assert(run("saved.length===1&&saved[0].id==='fyOVKyaKJq4'&&historyList.length===1&&historyList[0].id==='PTvhtkB2Bg0'"));
  assert(run("initialTabs({demo:false,queue:[{url:'https://instagram.com/reel/MyVideo/'},...starter]}).length===3"));
  assert(run("initialTabs({demo:false,queue:[]}).length===0"));
  assert(run("initialTabs({demo:false,queue:[{url:'https://instagram.com/reel/C3XrIkehuO2/'}]}).length===0"));
  run('save()');
  assert.equal(JSON.parse(stored.get(key)).queue.length,3);
  console.log('Supported videos retained across tabs, bookmarks and history.');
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
  assert.equal(get('inputError').hidden,false);
  assert.equal(get('tryStream').hidden,true);
  assert.doesNotMatch(get('inputError').textContent,/instagram|reel/i);
  assert.match(get('stage').lastElementChild.src,/youtube.com\/embed\//);
  get('help').onclick();
  assert.match(get('popup').innerHTML,/YouTube/);
  assert.doesNotMatch(get('popup').innerHTML,/instagram|reel|ig-logo/i);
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

  for(const actor of [false,true]){
    const gallery=await page('/#gallery',actor);
    const {get,context}=gallery;
    assert(get('deviceGallery').open);
    assert.equal(gallery.location.hash,'#player');
    const before=gallery.requests.length;
    const clip=new Blob([fs.readFileSync('client/assets/playback-test.mp4')],{type:'video/mp4'});
    clip.name='Test-gallery-device.mp4';
    get('galleryPicker').files=[clip];
    get('galleryPicker').onchange();
    assert.equal(get('galleryPreview').firstElementChild.tag,'video');
    get('galleryPlay').onclick();
    await settle();
    assert.equal(gallery.requests.length,before);
    assert.equal(vm.runInContext('current.file.name',context),clip.name);
    assert.equal(vm.runInContext('historyList.length',context),0);
    if(actor)assert(get('sharePlays').checked);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM playmatrix_history').get().n,0);
  console.log('Private local gallery and player passed for guests and signed-in owners.');
  // Confirm preselected defaults in the actual signed-in HTML. Simulate an
  // eligible playback and check the resulting private record in SQLite.
  const preferences=new Map();
  const profile=await page('/','viewer',preferences);
  assert(profile.get('sharingChoice').open);
  assert(profile.get('defaultLive').checked&&profile.get('defaultHistory').checked);
  assert(!profile.requests.some(r=>['/api/history','/api/live'].includes(r.url)));
  profile.get('enableSharing').onclick();
  assert(!profile.get('sharingChoice').open);
  assert.equal(profile.get('liveControls').dataset.sharing,'true');
  assert(profile.get('sharePlays').checked);
  const collection=await page('/library','viewer',preferences);
  assert(!collection.get('sharingChoice').open&&collection.get('sharePlays').checked);
  const playing=collection.get('libraryPlayer');
  playing.readyState=4;playing.paused=false;
  playing.events.playing();await settle();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM playmatrix_history').get().n,1);
  assert.equal(collection.get('syncTitle').textContent,'History saved');
  assert(collection.get('syncLink').hidden);
  const off=await page('/','viewer',preferences);
  off.get('toggleBoth').onclick();
  const savedOff=await page('/library','viewer',preferences);
  assert(!savedOff.get('sharingChoice').open&&!savedOff.get('sharePlays').checked);
  console.log('Signed-in defaults, shared playback and saved opt-out passed on both built pages.');

  const priorPrefs=new Map([['playmatrix-sharing-v1:viewer-id',JSON.stringify({uid:'viewer-id',live:false,history:false})]]);
  const returningViewer=await page('/','viewer',priorPrefs);
  assert(returningViewer.get('sharingChoice').open);
  assert(returningViewer.get('defaultLive').checked&&returningViewer.get('defaultHistory').checked);
  assert.equal(returningViewer.get('currentSharing').textContent,'Both settings are currently off.');
  assert(!returningViewer.requests.some(r=>['/api/history','/api/live'].includes(r.url)));
  returningViewer.get('enableSharing').onclick();
  assert.equal(returningViewer.get('sharingStatus').textContent,'Live and history on');
  assert.equal(returningViewer.get('liveControls').dataset.sharing,'true');
  assert(returningViewer.get('sharePlays').checked);
  const reopened=await page('/library','viewer',priorPrefs);
  assert(reopened.get('sharePlays').checked&&!reopened.get('sharingChoice').open);
  console.log('Returning viewer upgrade passed on built player and library.');

  // Test viewer action, simulated hosted return, replay, and signed-in
  // settings with the same tab and browser stores across built pages.
  const pendingKey='playmatrix-signin-choice',userKey='playmatrix-sharing-v1:viewer-id';
  const click={isTrusted:true,preventDefault(){}};
  async function begin(tab,path='/signin',action='startSignIn',skip=null){
    const login=await page(path,false,new Map(),tab);
    assert(!login.get('signinChoices').hidden);
    assert.equal(login.get('startSignIn').textContent,'Sign in and share both');
    assert(login.get('defaultLive').checked&&login.get('defaultHistory').checked);
    if(skip){
      const option=login.get(skip);
      option.checked=false;
      option.onchange();
      assert.match(login.get('startSignIn').textContent,/share (history|live activity)$/);
    }
    const link=login.get(action);
    link.onclick({...click,currentTarget:link});
    const loginUrl=new URL(link.href);
    assert.equal(loginUrl.origin,origin);
    assert.equal(loginUrl.pathname,'/signin-with-chatgpt');
    const next=loginUrl.searchParams.get('return_to');
    const token=new URL(next,origin).searchParams.get('pm_choice');
    assert.equal(token,JSON.parse(tab.get(pendingKey)).id);
    assert(!next.includes('live')&&!next.includes('history'));
    return next;
  }
  const tab=new Map(),saved=new Map();
  const next=await begin(tab);
  const copied=await page(next,'viewer');
  assert(copied.get('sharingChoice').open&&!copied.get('sharePlays').checked);
  assert.equal(copied.get('liveControls').dataset.sharing,'false');
  const confirmed=await page(next,'viewer',saved,tab);
  assert.equal(confirmed.get('accountRole').textContent,'Viewer');
  assert(!confirmed.get('sharingChoice').open&&confirmed.get('sharePlays').checked);
  assert.equal(confirmed.get('liveControls').dataset.sharing,'true');
  assert.equal(confirmed.get('sharingStatus').textContent,'Live and history on');
  assert(!confirmed.get('prefsSaved').hidden);
  assert.equal(confirmed.location.search,'');
  assert(!tab.has(pendingKey));
  const refresh=await page('/','viewer',saved,tab);
  assert.equal(refresh.get('sharingStatus').textContent,'Live and history on');
  assert(refresh.get('sharePlays').checked);
  refresh.get('toggleBoth').onclick();
  const replayed=await page(next,'viewer',saved,tab);
  assert.equal(replayed.get('sharingStatus').textContent,'Sharing off');
  assert(!replayed.get('sharePlays').checked&&!replayed.get('sharingChoice').open);
  const shortcut=await page('/#sharing','viewer',saved,tab);
  assert(shortcut.get('accountPanel').open&&shortcut.get('sharingPanel').open);
  assert.equal(shortcut.get('toggleBoth').className,'primary');
  shortcut.get('toggleBoth').onclick();
  const returned=await page('/','viewer',saved,tab);
  assert.equal(returned.get('liveControls').dataset.sharing,'true');
  assert(returned.get('sharePlays').checked&&!returned.get('prefsSaved').hidden);
  assert.equal(returned.get('prefsSaved').textContent,'Saved in this browser');
  const privatePath=await begin(tab,'/signin','privateSignIn');
  const privateLogin=await page(privatePath,'viewer',saved,tab);
  assert(!privateLogin.get('sharePlays').checked&&!privateLogin.get('sharingChoice').open);
  assert.equal(privateLogin.get('liveControls').dataset.sharing,'false');
  assert(!privateLogin.requests.some(r=>['/api/history','/api/live'].includes(r.url)));
  const backToLibrary=await begin(tab,'/signin?page=library&v='+id);
  const lib=await page(backToLibrary,'viewer',saved,tab);
  assert.equal(lib.location.search,'?v='+id);
  assert(!lib.get('sharingChoice').open&&lib.get('sharePlays').checked);
  assert.equal((await page('/','viewer',saved)).get('liveControls').dataset.sharing,'true');
  for(const skip of ['defaultLive','defaultHistory']){
    const path=await begin(tab,'/signin','startSignIn',skip);
    const partial=await page(path,'viewer',new Map(),tab);
    assert.equal(partial.get('liveControls').dataset.sharing,String(skip!=='defaultLive'));
    assert.equal(partial.get('sharePlays').checked,skip!=='defaultHistory');
  }
  const expired=await begin(tab);
  tab.set(pendingKey,JSON.stringify({...JSON.parse(tab.get(pendingKey)),created:Date.now()-660000}));
  const late=await page(expired,'viewer',new Map(),tab);
  assert(!late.get('sharePlays').checked&&late.get('sharingChoice').open);
  const interruptedTab=new Map();
  await begin(interruptedTab,'/signin','privateSignIn');
  const paused=await page('/','viewer',new Map(saved),interruptedTab);
  assert(!paused.get('sharePlays').checked&&paused.get('sharingChoice').open);
  assert.equal(paused.get('liveControls').dataset.sharing,'false');
  const delayed=await begin(tab);
  tab.set(pendingKey,JSON.stringify({...JSON.parse(tab.get(pendingKey)),created:Date.now()-2000}));
  const fresher=new Map([[userKey,JSON.stringify({uid:'viewer-id',live:false,history:false,reviewedDefaults:true,changedAt:Date.now()})]]);
  assert.equal((await page(delayed,'viewer',fresher,tab)).get('sharingStatus').textContent,'Sharing off');
  const blocked=await page('/','viewer',new Map());
  blocked.context.localStorage.setItem=()=>{throw Error('blocked')};
  blocked.get('enableSharing').onclick();
  assert(blocked.get('prefsSaved').hidden&&!blocked.get('prefsWarning').hidden);
  console.log('Sign-in choices, refresh, account shortcut, library return, blocked storage, copied, expired and repeated URLs passed.');

  // The site owner requested active defaults for their own account. Cover
  // fresh and v19 profiles, both entry points and subsequent opt-outs.
  const ownerKey='playmatrix-sharing-v1:owner-id';
  for(const route of ['/#sharing','/library']){
    for(const previous of [null,{uid:'owner-id',live:false,history:false,reviewedDefaults:true}]){
      const own=new Map(previous?[[ownerKey,JSON.stringify(previous)]]:[]);
      const first=await page(route,true,own);
      assert.equal(first.get('accountRole').textContent,'Owner');
      assert(!first.get('sharingChoice').open&&first.get('sharePlays').checked);
      assert.equal(JSON.parse(own.get(ownerKey)).live,true);
      const ownSettings=await page('/#sharing',true,own);
      assert.equal(ownSettings.get('sharingStatus').textContent,'Live and history on');
      assert.equal(ownSettings.get('liveControls').dataset.sharing,'true');
      assert.equal(ownSettings.get('toggleBoth').textContent,'Turn both off');
      ownSettings.get('shareActivity').onclick();
      const onlyHistory=await page('/',true,own);
      assert.equal(onlyHistory.get('liveControls').dataset.sharing,'false');
      assert(onlyHistory.get('sharePlays').checked);
      onlyHistory.get('sharePlays').checked=false;
      onlyHistory.get('sharePlays').onchange();
      assert.equal((await page('/',true,own)).get('sharingStatus').textContent,'Sharing off');
      const otherPerson=await page('/','viewer',own);
      assert(otherPerson.get('sharingChoice').open&&!otherPerson.get('sharePlays').checked);
    }
  }
  const ownPrivate=await begin(tab,'/signin','privateSignIn');
  const ownOff=new Map();
  assert.equal((await page(ownPrivate,true,ownOff,tab)).get('sharingStatus').textContent,'Sharing off');
  assert.equal((await page('/',true,ownOff)).get('sharingStatus').textContent,'Sharing off');
  console.log('Owner defaults applied without a settings click on new and v19 profiles. Later choices and separate viewers respected.');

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
  // Load the actual player, observe a real app iframe in the test DOM,
  // simulate a missed YouTube event and a transient failure, then read the
  // resulting play through both protected routes on the bundled server.
  const checkPath='/?check=history';
  const anonymous=await request(checkPath);
  assert.equal(anonymous.status,303);
  assert.equal(anonymous.headers.get('location'),origin+'/signin?check=history');
  assert.match(await (await request('/signin?check=history')).text(),/return_to=%2F%3Fcheck%3Dhistory/);
  const test=await page(checkPath,true);
  assert(!test.get('historySync').hidden);
  assert.equal(test.get('syncTitle').textContent,'History sharing is on');
  const {context:c,get:el,timers}=test;
  let status=-1,events,attempts=0;
  const delays=[];
  c.setTimeout=fn=>delays.push(fn);
  const normalFetch=c.fetch;
  c.fetch=async (url,opts)=>{
    if(url==='/api/history'&&opts.method==='POST'&&++attempts===1)return new Response(null,{status:503});
    return normalFetch(url,opts);
  };
  c.window.YT={Player:class {
    constructor(frame,opts){events=opts.events}
    getPlayerState(){return status}
  }};
  vm.runInContext('loadPlayer(true)',c);
  const frame=el('stage').lastElementChild;
  assert.match(frame.src,/enablejsapi=1/);
  frame.isConnected=true;
  el('viewing').querySelectorAll=()=>[frame];
  await timers.get(15000)();
  assert.equal(attempts,0);
  status=1;
  timers.get(2000)();
  await settle();
  assert.equal(el('syncTitle').textContent,'Retrying history save…');
  assert.equal(attempts,1);
  delays.pop()();
  await settle();
  assert.equal(attempts,2);
  assert.equal(el('syncTitle').textContent,'History saved');
  assert.equal(el('syncLink').href,'/admin#history');
  events.onStateChange({data:1});
  await settle();
  assert.equal(attempts,2);
  const directory=await (await request('/api/accounts?live=1',{},true)).json();
  const ownRow=directory.accounts.find(r=>r.isSelf);
  const ownerHistory=await (await request('/api/history?account='+ownRow.accountNumber,{},true)).json();
  assert.equal(ownerHistory.history.length,1);
  assert.equal(ownerHistory.history[0].id,vm.runInContext('current.id',c));
  const reportData=await (await request('/api/admin/history',{method:'POST',headers:{
    'content-type':'application/json','x-playmatrix-admin':'1'},body:'{}'},true)).json();
  assert(reportData.items.some(item=>item.accountNumber===ownRow.accountNumber&&item.id===ownerHistory.history[0].id));
  const without=await page(checkPath,'viewer',preferences);
  assert.equal(without.get('syncTitle').textContent,'History sharing is off');
  assert(!without.get('syncLink').hidden);
  assert(!without.requests.some(r=>r.url==='/api/history'));
  events.onError();
  await settle();
  assert.equal(el('syncTitle').textContent,'Playback unconfirmed');
  assert.equal(attempts,2);
  // An HTTP 200 with no database receipt is not a successful save.
  // Opting out must also invalidate the pending retry, even after re-enabling.
  let unverified=0;
  c.fetch=async (url,opts)=>{
    if(url==='/api/history'&&opts.method==='POST'){
      unverified++;
      return Response.json({ok:true});
    }
    return normalFetch(url,opts);
  };
  events.onStateChange({data:1});
  await settle();
  assert.equal(unverified,1);
  assert.equal(el('syncTitle').textContent,'Retrying history save…');
  el('sharePlays').checked=false;el('sharePlays').onchange();
  events.onStateChange({data:2});
  el('sharePlays').checked=true;el('sharePlays').onchange();
  delays.pop()();
  await settle();
  assert.equal(unverified,1);
  assert.equal(el('syncTitle').textContent,'History sharing is on');
  events.onStateChange({data:1});
  await settle();
  for(let i=0;i<2;i++){delays.pop()();await settle()}
  assert.equal(unverified,4);
  assert.equal(el('syncTitle').textContent,'Couldn’t save history');
  console.log('Confirmed player events, missed events, retries, database receipt, per-account and centralized reports, off state and playback error.');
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
