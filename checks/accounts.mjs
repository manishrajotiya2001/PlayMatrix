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
const read=async(path,user,options={},server=env)=>{
  const headers=new Headers(options.headers||{});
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
const login=await (await read('/')).text();
for(const [path,returnTo] of [['/','%2F'],['/index.html','%2F'],['/accounts','%2Faccounts']]){
  const markup=path==='/'?login:await (await read(path)).text();
  assert(markup.includes('target="_top" href="/signin-with-chatgpt?return_to='+returnTo+'">Sign in with Gmail or phone number</a>'));
  assert.match(markup,/id="signInSteps">On the ChatGPT sign-in screen, choose <strong>Continue with Google/);
  assert.match(markup,/aria-describedby="signInSteps"/);
  assert.match(markup,/phone number<\/strong> if that option is available/);
  assert.doesNotMatch(markup,/Sign in with ChatGPT|<input|<form/);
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
const ig={kind:'reel',id:'C3XrIkehuO2',state:'open'};
const session='00112233-4455-4677-8899-aabbccddeeff';
const message={uid:visitor.uid,session,sequence:1,items:[yt,ig]};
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
for(const data of [{items:[{...ig,state:'playing'}]},{sequence:0},{items:[null]},{items:[yt,yt]},
   {items:[yt,ig,yt,ig,yt]},{session:'guess'},{items:[{...yt,id:'//bad.site/'}]},
   {items:[{...yt,kind:'constructor'}]},{items:[{...yt,state:'watched'}]}]){
  assert.equal((await send(data)).status,400);
}
assert.deepEqual(await theirs(),[]);
const ok=await send({items:[{...yt,href:'javascript:alert(1)',email:owner.email,token:'private'},ig],owner:true});
assert.equal(ok.status,200);
assert.deepEqual(await ok.json(),{ok:true});
assert.deepEqual(await mine(),[]);
assert.deepEqual(await theirs(),[
  {...yt,href:'https://www.youtube.com/shorts/M7lc1UVf-VE'},
  {...ig,title:'',href:'https://www.instagram.com/reel/C3XrIkehuO2/'}
]);
assert.equal((await read(livePath,visitor)).status,403);
assert(!JSON.stringify(await (await read('/api/accounts',owner)).json()).includes(yt.id));
assert(!(await (await read('/',visitor)).text()).includes(yt.id));
assert.equal((await send({uid:owner.uid,items:[ig]},owner)).status,200);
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
await send({session:'10112233-4455-4677-8899-aabbccddeeff',sequence:1,items:[ig]});
await send({sequence:5,items:[]});
assert.equal((await theirs()).length,1);
time+=44999;
assert.equal((await theirs()).length,1);
time+=1;
assert.deepEqual(await theirs(),[]);
assert.deepEqual(await mine(),[]);
assert.equal(sql.prepare('SELECT count(*) n FROM playnest_live').get().n,0);
console.log('Live API passed owner-only reads, session binding, validation, opt-out, ordering, expiry and cleanup.');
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
Date.now=realNow;
sql.close();
console.log('Built Worker passed. Verified guest and owner permissions, visit updates, SQLite migration, encoding, pagination, DB outage and all static assets.');
