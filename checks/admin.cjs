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
  showModal(){this.open=true}
  close(){this.open=false;this.onclose()}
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
all.forEach((u,i)=>u.accountNumber=i+1);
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
    if(path==='/api/admin/history'){
      assert.equal(options.method,'POST');
      const {query,kind,offset}=JSON.parse(options.body);
      const visible=!query&&kind!=='shorts';
      return {ok:true,json:async()=>({items:visible?[{name:'Viewer A',email:'viewer@example.org',accountNumber:2,kind:'video',id:'M7lc1UVf-VE',title:'<script>Sample',href:'https://www.youtube.com/watch?v=M7lc1UVf-VE',played:now}]:[],now,limit:12,total:visible?13:0,viewers:visible?2:0})};
    }
    if(path==='/api/seen')return {status:200,ok:true,json:async()=>({uid:owner.uid})};
    if(['/api/history?account=1','/api/history?account=3'].includes(path))return {ok:true,json:async()=>({history:[]})};
    if(path==='/api/history?account=2')return {ok:true,json:async()=>({history:[
      {kind:'library',id:'id',href:'/library?v=id',played:now,title:'<img>Portrait'}
    ]})};
    const params=new URL(path,'https://app.example.org').searchParams;
    assert.equal(params.get('live'),'1');
    const offset=Number(params.get('offset'));
    const accounts=structuredClone(all.slice(offset,offset+10));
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
  assert.equal(ui.people.children[0].children[4].children[0].textContent,'Owner');
  const showHistory=index=>ui.people.children[index].children[0].children[0].children[1].children[2].onclick();
  await showHistory(0);
  assert(!ui.watchHelp.hidden&&!ui.checkMine.hidden);
  assert.match(ui.watchHint.textContent,/History saved/);
  await ui.refreshWatch.onclick();
  assert.equal(calls.at(-1),'/api/history?account=1');
  ui.watchClose.onclick();
  await showHistory(2);
  assert(ui.checkMine.hidden&&!ui.watchHelp.hidden);
  assert.match(ui.watchHint.textContent,/This viewer/);
  ui.watchClose.onclick();
  ui.later.onclick();assert.equal(ui.people.children.length,2);
  ui.gmail.onclick();assert.equal(ui.people.children.length,7);
  assert.equal(ui.people.children[0].children[0].children[0].children[1].children[0].textContent,'<script>Example</script>');
  await ui.people.children[0].children[0].children[0].children[1].children[2].onclick();
  assert(ui.watchDialog.open);
  assert(ui.watchHelp.hidden);
  assert(ui.watchAccount.textContent.includes('user0@gmail.com'));
  assert.equal(ui.watchRows.children[0].children[0].textContent,'<img>Portrait');
  assert.equal(ui.watchRows.children[0].children[0].href,'/library?v=id');
  ui.watchClose.onclick();
  assert.equal(ui.watchRows.children.length,0);
  assert.equal(ui.watchAccount.textContent,'');
  ui.query.value='USER12';ui.query.oninput();assert.equal(ui.people.children.length,1);
  ui.query.value='unknown';ui.query.oninput();assert.equal(ui.emptyState.hidden,false);
  ui.resetFilter.onclick();assert.equal(ui.people.children.length,12);
  ui.recent.onclick();assert.equal(ui.people.children.length,2);
  ui.new.onclick();assert.equal(ui.people.children.length,7);
  ui.sort.value='old';ui.sort.onchange();
  assert.equal(ui.people.children[0].children[0].children[0].children[1].children[0].textContent,'Sample 6');
  ui.all.onclick();
  assert.equal(ui.othersTotal.textContent,'13');
  assert.equal(ui.sharedTotal.textContent,'0');
  ui.othersOnly.onclick();
  assert.equal(ui.resultCount.textContent,'1–12 of 13 accounts');
  ui.sharedOnly.onclick();
  assert.equal(ui.people.children.length,0);
  assert.match(ui.emptyText.textContent,/sharing videos/);
  all[0].videos=[{kind:'video',id:'M7lc1UVf-VE',title:'Owner demo',state:'paused',href:'https://www.youtube.com/watch?v=M7lc1UVf-VE'}];
  all[2].videos=[
    {kind:'shorts',id:'PTvhtkB2Bg0',title:'<img>Tokyo',state:'playing',href:'https://www.youtube.com/shorts/PTvhtkB2Bg0'},
    {kind:'video',id:'fyOVKyaKJq4',title:'',state:'open',href:'https://www.youtube.com/watch?v=fyOVKyaKJq4'}
  ];
  await interval();
  assert.equal(ui.people.children.length,1);
  assert.equal(ui.sharedTotal.textContent,'1');
  const videos=ui.people.children[0].children[1].children;
  assert.equal(videos.length,2);
  assert.equal(videos[0].children[0].children[0].textContent,'Playing');
  assert.equal(videos[0].children[1].textContent,'<img>Tokyo');
  assert.equal(videos[0].children[1].rel,'noopener noreferrer');
  assert.equal(videos[0].children[1].href,all[2].videos[0].href);
  assert.equal(videos[1].children[0].children[0].textContent,'Open');
  assert.equal(videos[1].children[1].textContent,'fyOVKyaKJq4');
  ui.othersOnly.onclick();
  assert.equal(ui.sharedTotal.textContent,'2');
  ui.query.value='tokyo';ui.query.oninput();assert.equal(ui.people.children.length,1);
  ui.query.value='M7lc1UVf-VE';ui.query.oninput();assert.equal(ui.people.children.length,1);
  ui.all.onclick();
  failure=503;await ui.reloadData.onclick();assert.equal(ui.error.hidden,false);
  assert.equal(ui.sharedTotal.textContent,'–');
  assert.equal(ui.people.children[0].children[1].children[0].textContent,'Update unavailable');
  failure=null;await interval();assert.equal(ui.error.hidden,true);
  await ui.viewHistory.onclick();
  assert(ui.directoryPane.hidden&&!ui.historyPane.hidden);
  assert.match(ui.feedSummary.textContent,/2 viewers/);
  assert.equal(ui.feedList.children.length,1);
  const first=ui.feedList.children[0];
  assert.equal(first.children[1].children[0].textContent,'<script>Sample');
  assert.equal(first.children[1].children[0].rel,'noopener noreferrer');
  await first.children[0].children[1].children[2].onclick();
  assert(ui.watchDialog.open);ui.watchClose.onclick();
  await ui.feedNext.onclick();assert(ui.feedNext.disabled);
  await ui.feedBack.onclick();assert(ui.feedBack.disabled);
  ui.feedType.value='shorts';await ui.feedType.onchange();
  assert(!ui.feedEmpty.hidden);assert(!ui.feedClear.hidden);
  await ui.feedClear.onclick();assert(ui.feedEmpty.hidden);
  await ui.viewAccounts.onclick();
  assert.equal(ui.feedList.children.length,0);
  await ui.viewHistory.onclick();
  failure=403;await interval();assert.equal(ui.feedList.children.length,0);assert.equal(ui.people.children.length,0);assert.equal(replacement,'/admin');
  console.log('Admin UI tests passed for owner entry, video status, links, viewer filters, activity totals, sorting, pagination, refresh and session expiry.');
}
run().catch(e=>{console.error(e);process.exitCode=1});
