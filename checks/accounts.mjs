import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const data=readFileSync('dist/server/index.js','utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(data).toString('base64'));
const sql=new DatabaseSync(':memory:');
for(const migration of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort()){
  for(const statement of readFileSync('drizzle/'+migration,'utf8').split('--> statement-breakpoint')){
    if(statement.trim())sql.exec(statement);
  }
}
const env={
  DB:{async batch(commands){
    const result=[];
    for(const stmt of commands)result.push(await stmt.all());
    return result;
  },prepare(query){
    const stmt=sql.prepare(query);
    return {bind(...args){return {run:async()=>stmt.run(...args),all:async()=>({results:stmt.all(...args)})}}}
  }},
  PLAYNEST_OWNER_EMAIL:'Owner@Example.org'
};
const owner={uid:'user1',email:'owner@example.org',name:'PlayMatrix Owner'};
const visitor={uid:'user2',email:'alice@example.org',name:'आशा <script>'};
let cookie;
const read=async(path,user,options={},server=env)=>{
  const headers=new Headers(options.headers||{});
  if(cookie&&user===owner&&!headers.has('cookie'))headers.set('cookie',cookie);
  if(user){
    if(user.uid)headers.set('oai-authenticated-user-id',user.uid);
    if(user.email)headers.set('oai-authenticated-user-email',user.email);
    if(user.name){
      headers.set('oai-authenticated-user-full-name',encodeURIComponent(user.name));
      headers.set('oai-authenticated-user-full-name-encoding','percent-encoded-utf-8');
    }
  }
  return worker.fetch(new Request('https://app.example.org'+path,{...options,headers}),server,{});
};
const parse=html=>JSON.parse(decodeURIComponent(html.match(/name="playnest-account" content="([^"]+)"/)[1]));
const count=()=>sql.prepare('select count(*) n from playnest_accounts').get().n;
for(const path of ['/','/index.html']){
  const guest=await (await read(path)).text();
  assert.equal(parse(guest),null);
  assert.match(guest,/id="player"/);
  assert.match(guest,/id="guestSignIn" class="guestLogin"/);
  assert.doesNotMatch(guest,/accountPanel|accountButton|adminLink|sharePlays|activity\.js|preferences\.js|account\.js|signout-with-chatgpt|owner@example/);
}
const login=await (await read('/signin')).text();
for(const [path,returnTo] of [['/signin','%2F'],['/signin?page=library','%2Flibrary']]){
  const markup=await (await read(path)).text();
  assert(markup.includes('target="_top" href="/signin-with-chatgpt?return_to='+returnTo+'">Sign in with Gmail or phone number</a>'));
  assert.match(markup,/id="signInSteps">On the ChatGPT sign-in screen, choose <strong>Continue with Google/);
  assert.match(markup,/aria-describedby="signInSteps"/);
  assert.match(markup,/phone number<\/strong> if that option is available/);
  assert.doesNotMatch(markup,/Sign in with ChatGPT|<form/);
  const inputs=markup.match(/<input\b[^>]*>/g);
  assert.equal(inputs.length,2);
  for(const input of inputs)assert.match(input,/type="checkbox" id="default(Live|History)" checked/);
  assert.match(markup,/id="privateSignIn".*Sign in without sharing videos/);
  assert.match(markup,/src="\/signin.js"/);
  assert.match((await read(path)).headers.get('content-security-policy'),/frame-ancestors 'none'/);
}
console.log('Verified Gmail and phone wording, availability notice and hosted sign-in return paths.');
assert.match(login,/<title>Sign in to PlayMatrix<\/title>/);
assert.doesNotMatch(login,/Playnest/);
assert.equal((await read('/api/accounts')).status,401);
assert.equal((await read('/api/accounts?owner=true',visitor)).status,403);
assert.equal((await read('/accounts',visitor)).status,403);
assert.equal((await read('/api/accounts',owner,{}, {DB:env.DB})).status,403);
assert.equal((await read('/api/accounts',owner,{headers:{'sec-fetch-site':'cross-site'}})).status,403);
for(const route of ['/admin','/admin/','/admin.html','/admin?owner=1']){
  const gate=await read(route);
  assert.equal(gate.status,200);
  assert.match(gate.headers.get('cache-control'),/no-store/);
  const markup=await gate.text();
  assert.match(markup,/signin-with-chatgpt\?return_to=%2Fadmin/);
  assert.match(markup,/Sign in with Gmail or phone number/);
  assert.doesNotMatch(markup,/admin\.js|playnest-account|owner@example.org/);
  const denied=await read(route,visitor);
  assert.equal(denied.status,403);
  const deniedMarkup=await denied.text();
  assert.match(deniedMarkup,/signout-with-chatgpt\?return_to=%2Fadmin/);
  assert.doesNotMatch(deniedMarkup,/admin\.js|playnest-account|owner@example.org/);
  assert.equal((await read(route,owner,{}, {DB:env.DB})).status,403);
  assert.equal((await read(route,visitor,{method:'HEAD'})).status,403);
  assert.equal((await read(route,owner,{method:'HEAD'})).status,200);
}
assert.equal((await read('/admin',owner,{method:'POST'})).status,405);
assert.equal(count(),0);
assert.equal((await read('/api/seen',visitor,{method:'POST',body:'{"email":"owner@example.org"}'})).status,403);
assert.equal((await read('/api/seen',visitor,{method:'POST',headers:{'x-playnest-visit':'1','sec-fetch-site':'cross-site'}})).status,403);
const realNow=Date.now;
let time=realNow();
Date.now=()=>time;
const sessionPath='/api/admin/session';
const adminCall=(action,extra={},user=owner,headers={})=>read(sessionPath,user,{
  method:'POST',headers:{'X-PlayMatrix-Admin':'1','Content-Type':'application/json',...headers},body:JSON.stringify({action,...extra})
});
const locked=await (await read('/admin',owner)).text();
assert.match(locked,/Create admin password/);
assert.doesNotMatch(locked,/admin\.js|id="people"/);
assert.match(await (await read('/accounts',owner)).text(),/Create admin password/);
assert.equal((await read('/api/accounts',owner)).status,403);
assert.equal((await read('/api/history?account=1',owner)).status,403);
assert.equal((await read('/api/library',owner,{method:'POST'})).status,403);
assert.equal((await read('/api/library/abc',owner,{method:'DELETE'})).status,403);
assert.equal((await read('/api/library',undefined,{method:'POST'})).status,401);
assert.equal((await read('/api/seen',undefined,{method:'POST'})).status,401);
assert.equal((await read('/api/history',undefined,{method:'POST'})).status,401);
const salt=locked.match(/data-salt="([a-f0-9]{64})"/)[1];
const passwordProof={salt,proof:'b'.repeat(64)};
assert.equal((await adminCall('setup',passwordProof,null)).status,401);
assert.equal((await adminCall('setup',passwordProof,visitor)).status,403);
assert.equal((await adminCall('setup',passwordProof,owner,{origin:'https://other.example'})).status,403);
assert.equal((await adminCall('setup',passwordProof,owner,{'sec-fetch-site':'cross-site'})).status,403);
assert.equal((await adminCall('setup',passwordProof,owner,{'X-PlayMatrix-Admin':''})).status,403);
assert.equal((await adminCall('setup',{salt,proof:'short'})).status,400);
async function authorize(action='unlock'){
  const response=await adminCall(action,passwordProof);
  assert.equal(response.status,200);
  const header=response.headers.get('Set-Cookie');
  assert.match(header,/^__Host-playmatrix-admin=[a-f0-9]{64}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=1800$/);
  cookie=header.split(';')[0];
  assert.equal((await read(sessionPath,owner)).status,200);
}
const report=(who,filters={},headers={})=>read('/api/admin/history',who,{method:'POST',
  headers:{'content-type':'application/json','x-playmatrix-admin':'1',...headers},body:JSON.stringify(filters)});
assert.equal((await report(owner)).status,403);
await authorize('setup');
assert.equal((await report(null)).status,401);
assert.equal((await report(visitor,{}, {cookie})).status,403);
assert.equal((await report(owner,{}, {cookie:'invalid'})).status,403);
assert.equal((await report(owner,{}, {origin:'https://different.example.com'})).status,403);
assert.equal((await report(owner,{}, {'x-playmatrix-admin':''})).status,403);
assert.equal((await report(owner,{kind:'reel'})).status,400);
assert.equal((await report(owner,{offset:-1})).status,400);
assert.equal((await report(owner,{query:'a'.repeat(121)})).status,400);
assert.equal((await read('/api/admin/history',owner)).status,405);
assert.match((await report(owner)).headers.get('cache-control'),/no-store/);
assert.match(await (await read('/admin',owner)).text(),/id="viewHistory"/);
assert.match(await (await read('/library',owner,{method:'HEAD'})).text(),/^$/);
const savedGate=JSON.stringify(sql.prepare('SELECT * FROM playmatrix_admin_access').get());
assert(!savedGate.includes(passwordProof.proof));
assert(!savedGate.includes(cookie.split('=')[1]));
assert.equal((await adminCall('setup',passwordProof)).status,409);
assert.equal((await read('/api/accounts',visitor,{headers:{cookie}})).status,403);
assert.equal((await read('/api/accounts',null,{headers:{cookie}})).status,401);
assert.equal((await read('/api/accounts',{uid:'other-owner',email:owner.email},{headers:{cookie}})).status,403);
assert.equal((await read('/api/accounts',owner,{headers:{cookie:'invalid'}})).status,403);
assert.equal((await adminCall('lock')).status,200);
assert.equal((await report(owner)).status,403);
assert.equal((await read('/api/accounts',owner)).status,403);
assert.match(await (await read('/admin',owner)).text(),/Unlock admin portal/);
for(let i=1;i<=5;i++){
  const res=await adminCall('unlock',{salt,proof:'d'.repeat(64)});
  assert.equal(res.status,i===5?429:403);
}
assert.equal((await adminCall('unlock',passwordProof)).status,429);
time+=300001;
await authorize();
console.log('Separate portal setup, owner identity, lockout, protected routes, cookie scope and revocation passed.');
const initial=time;
const doc=await read('/',owner);
assert.match(doc.headers.get('cache-control'),/no-store/);
const page=await doc.text();
assert.match(page,/<title>PlayMatrix — Video player<\/title>/);
assert.match(page,/>PlayMatrix<\/a>/);
assert.doesNotMatch(page,/Playnest/);
const info=parse(page);
assert.ok(info.owner&&info.recorded);
assert.equal(info.email,owner.email);
for(const path of ['/admin','/admin.html','/admin/']){
  const page=await read(path,owner);
  assert.equal(page.status,200);
  assert.match(page.headers.get('cache-control'),/no-store/);
  const portal=await page.text();
  assert.equal(parse(portal).owner,true);
  assert.match(portal,/Admin portal · PlayMatrix/);
  assert.match(portal,/src="\/admin.js"/);
  assert.doesNotMatch(portal,/__PLAYNEST_ACCOUNT__/);
}
assert.equal(count(),1);
const viewer=await (await read('/index.html',visitor)).text();
assert(!viewer.includes(owner.email));
assert(!viewer.includes(encodeURIComponent(owner.email)));
assert(!viewer.includes(visitor.name));
assert.equal(parse(viewer).name,visitor.name);
assert.equal(parse(viewer).owner,false);
assert.equal(count(),2);
time+=61000;
const options={method:'POST',headers:{'sec-fetch-site':'same-origin','x-playnest-visit':'1'},body:JSON.stringify({owner:true,uid:owner.uid,email:owner.email})};
const activity=await read('/api/seen',visitor,options);
assert.equal(activity.status,200);
assert.equal((await activity.json()).uid,visitor.uid);
const listing=await read('/api/accounts',owner);
assert.equal(listing.status,200);
assert.match(listing.headers.get('cache-control'),/no-store/);
const result=await listing.json();
assert.equal(result.accounts.length,2);
assert.deepEqual(result.accounts[0],{name:visitor.name,email:visitor.email,firstSeen:initial,lastSeen:time,isSelf:0});
assert.equal(result.accounts[1].lastSeen,initial);
assert.equal(result.accounts[1].isSelf,1);
assert.equal(result.next,null);
assert.equal((await read('/api/accounts?offset=-1',owner)).status,400);
assert.equal((await read('/api/accounts',owner,{method:'POST'})).status,405);
assert.equal((await read('/accounts',owner)).status,200);
assert.equal((await read('/unknown',owner)).status,404);
assert.equal((await read('/api/accounts',owner,{}, {PLAYNEST_OWNER_EMAIL:owner.email})).status,503);
const outage=parse(await (await read('/',owner,{}, {PLAYNEST_OWNER_EMAIL:owner.email})).text());
assert.equal(outage.recorded,false);
assert.equal((await read('/assets/logo.svg',visitor)).headers.get('content-type'),'image/svg+xml');
for(const entry of readdirSync('client',{recursive:true,withFileTypes:true})){
  if(!entry.isFile())continue;
  const file=entry.parentPath+'/'+entry.name;
  if(file.endsWith('.html'))continue;
  const res=await read(file.slice('client'.length),visitor);
  assert.equal(res.status,200);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),readFileSync(file));
}
const livePath='/api/accounts?offset=0&live=1';
const yt={kind:'shorts',id:'M7lc1UVf-VE',state:'playing',title:'Example Short'};
const movie={kind:'video',id:'fyOVKyaKJq4',state:'open'};
const ig={kind:'reel',id:'C3XrIkehuO2',state:'open'};
const session='00112233-4455-4677-8899-aabbccddeeff';
const message={uid:visitor.uid,session,sequence:1,items:[yt,movie]};
const send=(payload={},user=visitor,headers={})=>read('/api/live',user,{
  method:'POST',body:JSON.stringify({...message,...payload}),
  headers:{'content-type':'application/json','x-playmatrix-live':'1',...headers}
});
const liveList=async()=> (await (await read(livePath,owner)).json()).accounts;
const mine=async()=> (await liveList()).find(a=>a.isSelf).videos;
const theirs=async()=> (await liveList()).find(a=>!a.isSelf).videos;
assert.equal((await read(livePath)).status,401);
assert.equal((await read(livePath,visitor)).status,403);
assert.equal((await read(livePath,visitor,{headers:{'x-owner':'true'}})).status,403);
assert.equal((await read(livePath,owner,{}, {DB:env.DB})).status,403);
assert.equal((await read('/api/live',visitor)).status,405);
assert.equal((await send({},null)).status,401);
assert.equal((await send({uid:owner.uid})).status,403);
assert.equal((await send({},visitor,{'x-playmatrix-live':''})).status,403);
assert.equal((await send({},visitor,{'sec-fetch-site':'cross-site'})).status,403);
assert.equal((await send({},visitor,{'content-type':'text/plain'})).status,403);
assert.equal((await send({title:'a'.repeat(8300)})).status,413);
for(const data of [{items:[ig]},{items:[{...ig,kind:'p'}]},{items:[{...ig,kind:'tv'}]},{items:[{...ig,state:'playing'}]},{sequence:0},{items:[null]},{items:[yt,yt]},
   {items:[yt,movie,yt,movie,yt]},{session:'guess'},{items:[{...yt,id:'//bad.site/'}]},
   {items:[{...yt,kind:'constructor'}]},{items:[{...yt,state:'watched'}]}]){
  assert.equal((await send(data)).status,400);
}
assert.deepEqual(await theirs(),[]);
const ok=await send({items:[{...yt,href:'javascript:alert(1)',email:owner.email,token:'private'},movie],owner:true});
assert.equal(ok.status,200);
assert.deepEqual(await ok.json(),{ok:true});
assert.deepEqual(await mine(),[]);
assert.deepEqual(await theirs(),[
  {...yt,href:'https://www.youtube.com/shorts/M7lc1UVf-VE'},
  {...movie,title:'',href:'https://www.youtube.com/watch?v=fyOVKyaKJq4'}
]);
// A tab left open on a previous version may have a mixed live record.
sql.prepare('UPDATE playnest_live SET videos=? WHERE user_id=?').run(JSON.stringify([ig,yt,movie]),visitor.uid);
assert.deepEqual((await theirs()).map(v=>v.kind),['shorts','video']);
assert.equal((await read(livePath,visitor)).status,403);
assert(!JSON.stringify(await (await read('/api/accounts',owner)).json()).includes(yt.id));
assert(!(await (await read('/',visitor)).text()).includes(yt.id));
assert.equal((await send({uid:owner.uid,items:[movie]},owner)).status,200);
assert.equal((await mine()).length,1);
assert.equal((await theirs()).length,2);
await send({sequence:2,items:[{...yt,state:'paused'}]});
assert.equal((await theirs())[0].state,'paused');
assert.equal((await theirs()).length,1);
await send({sequence:3,items:[]});
await send({sequence:2});
assert.deepEqual(await theirs(),[]);
assert.equal(sql.prepare('SELECT videos FROM playnest_live WHERE user_id=?').get(visitor.uid).videos,null);
assert.equal((await mine()).length,1);
await send({sequence:4});
await send({session:'10112233-4455-4677-8899-aabbccddeeff',sequence:1,items:[movie]});
await send({sequence:5,items:[]});
assert.equal((await theirs()).length,1);
time+=44999;
assert.equal((await theirs()).length,1);
time+=1;
assert.deepEqual(await theirs(),[]);
assert.deepEqual(await mine(),[]);
assert.equal(sql.prepare('SELECT count(*) n FROM playnest_live').get().n,0);
console.log('Live API passed owner-only reads, session binding, validation, opt-out, ordering, expiry and cleanup.');
// Use a memory-backed bucket with the same ranged-read behavior as R2.
const bucket=new Map();
env.BUCKET={
  async put(key,body){bucket.set(key,Buffer.from(await new Response(body).arrayBuffer()))},
  async get(key,{range:{offset,length}}){
    const bytes=bucket.get(key);
    if(!bytes)return null;
    return new Response(bytes.subarray(offset,offset+length));
  },
  async delete(key){bucket.delete(key)}
};
const mp4=process.env.CHECK_MP4?readFileSync(process.env.CHECK_MP4):Buffer.from('0000ftypisom1234567890');
const upload=(user,body=mp4,headers={})=>read('/api/library',user,{method:'POST',headers:{
  'content-type':'video/mp4','content-length':String(body.length),'x-playmatrix-library':'1',
  'x-video-title':encodeURIComponent('A little blue sky ☁'),...headers},body});
const library=async user=>(await (await read('/api/library',user)).json()).videos;
assert.equal((await read('/api/library')).status,200);
assert.match(await (await read('/library')).text(),/id="libraryPlayer"/);
assert.match(await (await read('/library',visitor)).text(),/<video id="libraryPlayer" playsinline controls/);
assert.doesNotMatch(await (await read('/library',visitor)).text(),/publishForm|removeVideo/);
assert.match(await (await read('/library',owner)).text(),/id="publishForm"/);
assert.doesNotMatch(await (await read('/library',visitor)).text(),/<iframe|youtube.com|<script [^>]*https:/);
assert.equal((await upload(visitor)).status,403);
assert.equal((await upload(owner,mp4,{'sec-fetch-site':'cross-site'})).status,403);
assert.equal((await upload(owner,mp4,{'content-type':'text/html'})).status,415);
assert.equal((await upload(owner,mp4,{'content-length':String(91*1048576)})).status,413);
assert.equal((await upload(owner,Buffer.from('<script>oops</script>'))).status,415);
assert.equal(bucket.size,0);
assert.deepEqual(await library(visitor),[]);
const uploaded=await upload(owner);
assert.equal(uploaded.status,201);
const video=(await uploaded.json()).video;
assert.equal(video.title,'A little blue sky ☁');
assert.deepEqual(await library(visitor),[video]);
const playUrl='/api/library/'+video.id;
const downloadUrl=playUrl+'?download=1';
assert.equal((await read(downloadUrl)).status,401);
assert.equal((await read(downloadUrl,visitor,{headers:{'sec-fetch-site':'cross-site'}})).status,403);
const download=await read(downloadUrl,visitor);
assert.equal(download.status,200);
assert.equal(download.headers.get('content-disposition'),"attachment; filename=\"PlayMatrix.mp4\"; filename*=UTF-8''A%20little%20blue%20sky%20%E2%98%81.mp4");
assert.deepEqual(Buffer.from(await download.arrayBuffer()),mp4);
assert.match(await (await read('/signin?page=library&v='+video.id)).text(),new RegExp('return_to=%2Flibrary%3Fv%3D'+video.id));
assert.deepEqual(await library(null),[video]);
assert.equal((await read(playUrl)).status,200);
assert.equal((await read(playUrl,undefined,{method:'HEAD'})).status,200);
const guestRange=await read(playUrl,null,{headers:{range:'bytes=2-8'}});
assert.equal(guestRange.status,206);
assert.deepEqual(Buffer.from(await guestRange.arrayBuffer()),mp4.subarray(2,9));
assert.equal((await read(playUrl,visitor,{headers:{'sec-fetch-site':'cross-site'}})).status,403);
const videoHead=await read(playUrl,visitor,{method:'HEAD'});
assert.equal(videoHead.headers.get('content-disposition'),'inline');
assert.equal(videoHead.status,200);
assert.equal(videoHead.headers.get('content-length'),String(mp4.length));
assert.equal(videoHead.headers.get('content-type'),'video/mp4');
assert.equal(videoHead.headers.get('accept-ranges'),'bytes');
assert.equal(videoHead.body,null);
const full=await read(playUrl,visitor);
assert.equal(full.status,200);
assert.deepEqual(Buffer.from(await full.arrayBuffer()),mp4);
for(const [range,start,end] of [['bytes=0-1',0,1],['bytes=3-9',3,9],['bytes=10-',10,mp4.length-1],['bytes=-6',mp4.length-6,mp4.length-1]]){
  const result=await read(playUrl,visitor,{headers:{range}});
  assert.equal(result.status,206);
  assert.equal(result.headers.get('content-range'),'bytes '+start+'-'+end+'/'+mp4.length);
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),mp4.subarray(start,end+1));
}
for(const range of ['bytes=999999999-','bytes=2-1','bytes=-0','bytes=0-1,3-4'])
  assert.equal((await read(playUrl,visitor,{headers:{range}})).status,416);
const accountNo=(await liveList()).find(r=>!r.isSelf).accountNumber;
const ownerNo=(await liveList()).find(r=>r.isSelf).accountNumber;
const historyPath='/api/history?account=';
const history=async(account=accountNo)=>(await (await read(historyPath+account,owner)).json()).history;
const played={id:video.id,kind:'library',state:'playing',title:'wrong'};
function share(user,video,extra={},method='POST',headers={}){
  return read('/api/history',user,{method,headers:{'content-type':'application/json','x-playmatrix-history':'1',...headers},
    body:JSON.stringify({uid:user.uid,video,consent:true,...extra})});
}
assert.deepEqual(await history(),[]);
assert.equal((await read(historyPath+accountNo)).status,401);
assert.equal((await read(historyPath+accountNo,visitor)).status,403);
assert.equal((await read(historyPath+ownerNo,visitor)).status,403);
assert.equal((await read(historyPath+'bad',owner)).status,400);
assert.equal((await share(visitor,played,{consent:false})).status,403);
assert.equal((await share(visitor,played,{uid:owner.uid})).status,403);
assert.equal((await share(visitor,played,{},'POST',{'sec-fetch-site':'cross-site'})).status,403);
assert.equal((await share(visitor,played,{},'POST',{'x-playmatrix-history':''})).status,403);
for(const bad of [ig,{...ig,state:'playing'},{...yt,state:'paused'},{...yt,state:'open'},{...yt,id:'//test.com/'},{...played,id:'invalid'}]){
  assert.equal((await share(visitor,bad)).status,400);
}
assert.deepEqual(await history(),[]);
assert.equal((await share(visitor,played)).status,200);
assert.deepEqual(await history(),[{id:video.id,title:video.title,kind:'library',played:time,href:'/library?v='+video.id}]);
assert.equal((await share(owner,yt)).status,200);
time+=200;
await share(visitor,{...yt,href:'https://wrong.test'});
time+=200;
await share(visitor,yt);
assert.equal((await history()).length,2);
assert.equal((await history())[0].href,'https://www.youtube.com/shorts/'+yt.id);
assert.equal((await history())[0].played,time);
const feed=async filters=>(await report(owner,filters)).json();
const aggregate=await feed();
assert.equal(aggregate.total,3);
assert.equal(aggregate.viewers,2);
assert.equal(aggregate.items[0].href,'https://www.youtube.com/shorts/'+yt.id);
assert.equal(aggregate.items[0].email,visitor.email);
assert.equal(aggregate.items[0].accountNumber,accountNo);
assert.equal(aggregate.items[0].played,time);
assert.equal((await feed({kind:'library'})).items[0].title,video.title);
assert.equal((await feed({query:'example short'})).total,2);
assert.equal((await feed({query:visitor.email.toUpperCase()})).total,2);
assert.equal((await feed({query:'%'})).total,0);
assert.equal((await feed({kind:'video'})).total,0);
assert(!JSON.stringify(aggregate).includes('"user_id"'));
const remove={method:'DELETE',headers:{'x-playmatrix-library':'1'}};
assert.equal((await read(playUrl,visitor,remove)).status,403);
assert.equal((await read(playUrl,owner,remove)).status,200);
assert.equal(bucket.size,0);
assert.equal((await read(playUrl,visitor)).status,404);
assert.equal((await share(visitor,played)).status,404);
assert.equal((await history()).length,1);
assert.equal((await share(visitor,undefined,{uid:owner.uid},'DELETE')).status,403);
assert.equal((await share(visitor,undefined,{},'DELETE')).status,200);
assert.deepEqual(await history(),[]);
assert.equal((await history(ownerNo)).length,1);
assert.equal((await feed()).total,1);
for(let i=0;i<104;i++){
  time+=10;
  await share(visitor,{...yt,id:String(i).padStart(11,'0')});
}
assert.equal((await history()).length,100);
assert.equal(sql.prepare('SELECT COUNT(*) n FROM playmatrix_history WHERE user_id=?').get(visitor.uid).n,100);
const feedFirst=await feed(),feedSecond=await feed({offset:12});
assert.equal(feedFirst.total,101);
assert.equal(feedFirst.items.length,12);
assert.equal(feedSecond.items.length,12);
assert(feedFirst.items.at(-1).played>feedSecond.items[0].played);
time+=7*86400000;
assert.equal((await report(owner)).status,403);
assert.equal((await read('/api/accounts',owner)).status,403);
assert.equal((await read('/api/history?account=1',owner)).status,403);
assert.match(await (await read('/admin',owner)).text(),/Unlock admin portal/);
await authorize();
assert.deepEqual(await history(),[]);
assert.equal(sql.prepare('SELECT COUNT(*) n FROM playmatrix_history').get().n,0);
assert.equal((await feed()).total,0);
console.log('Private history report permissions, consent, filtering, aggregation, pagination, deletion and expiry passed.');
console.log('Library permissions, upload, playback, ranges, removal, owner history, consent, limits, deletion and expiry passed.');
for(let i=0;i<100;i++)await read('/api/seen',{uid:'guest'+i,email:'g'+i+'@example.org'},options);
const first=await (await read('/api/accounts',owner)).json();
assert.equal(first.accounts.length,100);
assert.equal(first.next,100);
const next=await (await read('/api/accounts?offset=100',owner)).json();
assert.equal(next.accounts.length,2);
assert.equal(next.next,null);
// Simulate a successful hosted sign-in which supplies only the account ID.
time+=60000;
const noEmail={uid:'phone-only'};
const profile=parse(await (await read('/',noEmail)).text());
assert.equal(profile.uid,noEmail.uid);
assert.equal(profile.email,'');
assert.equal(profile.recorded,true);
assert.equal(profile.owner,false);
assert.equal((await read('/admin',noEmail)).status,403);
assert.equal((await read('/api/accounts?live=1',noEmail)).status,403);
assert.equal((await read('/api/seen',noEmail,options)).status,200);
assert.equal((await read('/api/accounts',{email:owner.email})).status,401);
assert.equal((await read('/api/accounts?email='+owner.email,noEmail)).status,403);
assert.equal((await read('/api/accounts',noEmail,{}, {DB:env.DB,PLAYNEST_OWNER_EMAIL:''})).status,403);
const placeholder=(await liveList())[0];
assert.equal(placeholder.email,'');
assert.match(placeholder.name,/^Visitor [0-9]+$/);
assert.equal(placeholder.isSelf,0);
const beforeLink=count();
const linked=parse(await (await read('/',{...noEmail,email:'linked@gmail.com'})).text());
assert.equal(linked.email,'linked@gmail.com');
assert.equal(count(),beforeLink);
assert.equal((await liveList())[0].email,'linked@gmail.com');
console.log('Verified visitors with no email, restricted admin access and account continuity after adding email.');
for(const path of ['/','/library']){
  const signed=await (await read(path,visitor)).text();
  const guest=await (await read(path)).text();
  assert.equal(signed.split('id="sharingChoice"').length,2);
  assert.match(signed,/id="defaultLive" checked/);
  assert.match(signed,/id="defaultHistory" checked/);
  assert.match(signed,/id="enableSharing">Share both/);
  assert.doesNotMatch(guest,/id="sharingChoice"|id="toggleBoth"|id="defaultLive"|id="defaultHistory"/);
}
assert.equal((await read('/sharing.html')).status,404);
Date.now=realNow;
sql.close();
console.log('Built Worker passed. Verified guest and owner permissions, visit updates, SQLite migration, encoding, pagination, DB outage and all static assets.');
