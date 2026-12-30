const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('client/admin.html','utf8');
const script=fs.readFileSync('client/admin.js','utf8');
const icons=fs.readFileSync('client/icons.js','utf8');
const player=fs.readFileSync('client/index.html','utf8');
assert.match(player,/href="\/admin" id="adminLink" hidden/);
assert.match(html,/href="\/signout-with-chatgpt\?return_to=%2Fadmin"/);
const ids=[...html.matchAll(/\bid="([A-Za-z0-9_-]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length);
class El {
  constructor(tag){this.tag=tag;this.value='';this.textContent='';this.dataset={};this.hidden=false;this.children=[];this.attrs={}}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=nodes}
  setAttribute(k,v){this.attrs[k]=v}
}
const ui=Object.fromEntries(ids.map(id=>[id,new El('div')]));
const now=Date.UTC(2026,1,10);
const owner={owner:true,name:'Owner',email:'owner@example.org',uid:'u1',recorded:true};
const all=[{...owner,isSelf:1,firstSeen:now-20*86400000,lastSeen:now}];
for(let i=0;i<13;i++)all.push({
  name:i===0?'<script>Example</script>':'Sample '+i,
  email:'user'+i+(i%2?'@example.org':'@gmail.com'),isSelf:0,
  firstSeen:now-(i+1)*86400000,lastSeen:now-(i+1)*80000
});
const wait=()=>new Promise(r=>setImmediate(r));
const iconsFound=[...html.matchAll(/data-icon="(\w+)"/g)].map(m=>Object.assign(new El('span'),{dataset:{icon:m[1]}}));
const calls=[];
let replacement='',failure,interval;
const context=vm.createContext({
  localStorage:{getItem:()=>null,setItem(){}},
  location:{replace:path=>{replacement=path}},
  document:{getElementById:id=>{assert(ui[id],id);return ui[id]},createElement:tag=>new El(tag),
    querySelectorAll:()=>iconsFound,querySelector:()=>({content:encodeURIComponent(JSON.stringify(owner))}),
    documentElement:new El('html'),body:new El('body'),visibilityState:'visible',addEventListener(){}},
  window:{addEventListener(){},setInterval:fn=>{interval=fn}},
  fetch:async(path,options)=>{
    calls.push(path);
    assert.equal(options.cache,'no-store');
    if(failure)return {status:failure,ok:false};
    if(path==='/api/seen')return {status:200,ok:true,json:async()=>({uid:owner.uid})};
    const offset=Number(path.split('=')[1]);
    const accounts=all.slice(offset,offset+10);
    return {status:200,ok:true,json:async()=>({now,accounts,next:offset+10<all.length?offset+10:null})};
  }
});
async function run(){
  vm.runInContext(icons,context);vm.runInContext(script,context);await wait();
  assert(iconsFound.every(el=>!el.innerHTML.includes('undefined')));
  assert.equal(ui.ownerEmail.textContent,owner.email);
  assert.equal(ui.allCount.textContent,'14');
  assert.equal(ui.recentCount.textContent,'2');
  assert.equal(ui.newCount.textContent,'7');
  assert.equal(ui.gmailCount.textContent,'7');
  assert.equal(ui.people.children.length,12);
  assert.equal(ui.people.children[0].children[3].children[0].textContent,'Owner');
  ui.later.onclick();assert.equal(ui.people.children.length,2);
  ui.gmail.onclick();assert.equal(ui.people.children.length,7);
  assert.equal(ui.people.children[0].children[0].children[0].children[1].children[0].textContent,'<script>Example</script>');
  ui.query.value='USER12';ui.query.oninput();assert.equal(ui.people.children.length,1);
  ui.query.value='unknown';ui.query.oninput();assert.equal(ui.emptyState.hidden,false);
  ui.resetFilter.onclick();assert.equal(ui.people.children.length,12);
  ui.recent.onclick();assert.equal(ui.people.children.length,2);
  ui.new.onclick();assert.equal(ui.people.children.length,7);
  ui.sort.value='old';ui.sort.onchange();
  assert.equal(ui.people.children[0].children[0].children[0].children[1].children[0].textContent,'Sample 6');
  failure=503;await ui.reloadData.onclick();assert.equal(ui.error.hidden,false);
  failure=null;await interval();assert.equal(ui.error.hidden,true);
  failure=403;await interval();assert.equal(ui.people.children.length,0);assert.equal(replacement,'/admin');
  console.log('Admin UI tests passed for owner entry, activity totals, filters, sorting, pagination, refresh and session expiry.');
}
run().catch(e=>{console.error(e);process.exitCode=1});
