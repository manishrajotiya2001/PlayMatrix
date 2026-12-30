// Exercise the account panel and provider filter with test accounts only.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('client/index.html','utf8');
const app=fs.readFileSync('client/account.js','utf8');
const ids=new Set([...html.matchAll(/\bid="([A-Za-z0-9_-]+)"/g)].map(m=>m[1]));
class MockElement {
  constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.events={};this.value='';this.hidden=false;this.textContent=''}
  append(...parts){this.children.push(...parts)}
  replaceChildren(...parts){this.children=[...parts]}
  setAttribute(name,value){this.attrs[name]=value}
  addEventListener(name,cb){this.events[name]=cb}
  showModal(){this.open=true}
  close(){this.open=false;this.events.close()}
}
async function run(owner,noEmail=false){
  const map=Object.fromEntries([...ids].map(id=>[id,new MockElement('div')]));
  const records=[
    {email:'test@gmail.com',name:'Account One',isSelf:1,firstSeen:8000,lastSeen:999900},
    {email:'two@example.org',name:'Account Two',isSelf:0,firstSeen:500,lastSeen:700},
    {email:'three@googlemail.com',name:null,isSelf:0,firstSeen:3000,lastSeen:920000}
  ];
  if(noEmail)Object.assign(records[0],{email:'',name:null});
  const calls=[];
  const context=vm.createContext({
    $:id=>{assert(map[id],'Missing '+id);return map[id]},
    activeAccount:{uid:'1',...records[0],owner,unlocked:owner,recorded:true},
    window:{setInterval(){},addEventListener(){}},
    document:{createElement:tag=>new MockElement(tag),addEventListener(){}},
    location:{pathname:'/'},
    fetch:async url=>{
      calls.push(url);
      return {status:200,ok:true,json:async()=>({accounts:records,now:1000000,next:null})};
    }
  });
  vm.runInContext(app,context);
  const open=map.accountButton.onclick;
  open();
  await new Promise(r=>setImmediate(r));
  assert.equal(map.accountPanel.open,true);
  assert.equal(map.profileEmail.textContent,noEmail?'No email provided':'test@gmail.com');
  if(noEmail)assert.equal(map.myInitials.textContent,'VI');
  assert.equal(map.accountDirectory.hidden,!owner);
  assert.equal(map.adminLink.hidden,!owner);
  if(owner){
    assert.equal(map.directorySummary.textContent,'3 accounts · 2 recent');
    map.gmailAccounts.onclick();
    assert.equal(map.directoryRows.children.length,2);
    map.findAccount.value='two';
    map.findAccount.oninput();
    assert.equal(map.directoryRows.children[0].textContent,'No matching accounts.');
    map.allAccounts.onclick();
    assert.equal(map.directoryRows.children.length,1);
    assert.equal(map.directoryRows.children[0].className,'userRow');
    assert.equal(calls.length,1);
  }else{
    assert.equal(calls.length,0);
    assert(!map.activityNotice.hidden);
  }
  map.accountClose.onclick();
  assert.equal(map.accountPanel.open,false);
  assert.equal(map.directoryRows.children.length,0);
}
function storageScopes(){
  const src=fs.readFileSync('client/app.js','utf8');
  const scopeSrc=src.slice(src.indexOf('const activeAccount='),src.indexOf('function restore('));
  const records=new Map([['playnest-v1',JSON.stringify({saved:['test']})]]);
  const localStorage={getItem:k=>records.get(k)||null,setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)};
  const simulate=(uid,owner)=>vm.runInNewContext(scopeSrc+'; JSON.stringify(data)',{localStorage,document:{querySelector:()=>({content:encodeURIComponent(JSON.stringify({uid,owner}))})}});
  assert.equal(simulate('guest',false),'null');
  assert.equal(simulate('owner',true),'{"saved":["test"]}');
  assert.equal(records.has('playnest-v1'),false);
  assert.equal(simulate('guest',false),'null');
  assert.equal(simulate('owner',true),'{"saved":["test"]}');
}
(async()=>{
  await run(true);await run(false);await run(false,true);storageScopes();
  console.log('Gmail filter, name search, recent status, guest privacy, browser data migration and isolation checks passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
