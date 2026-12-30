'use strict';

(function adminPortal(){
  const byId=id=>document.getElementById(id);
  const account=JSON.parse(decodeURIComponent(document.querySelector('meta[name=playnest-account]').content));
  if(!account.owner){location.replace('/admin');return}
  const svg=key=>'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+glyphs[key]+'</svg>';
  document.querySelectorAll('[data-icon]').forEach(el=>{el.innerHTML=svg(el.dataset.icon)});
  byId('ownerEmail').textContent=account.email;
  const storedKey='playnest-v2:'+account.uid;
  const themeKey='playmatrix-admin-theme:'+account.uid;
  let theme='dark';
  try{
    const stored=localStorage.getItem(themeKey)||JSON.parse(localStorage.getItem(storedKey)||'{}')?.theme;
    if(stored==='light')theme=stored;
  }catch{}
  function drawTheme(){
    document.documentElement.dataset.theme=theme;
    const btn=byId('palette');
    btn.innerHTML=svg(theme==='dark'?'Sun':'Moon');
    btn.title='Switch to '+(theme==='dark'?'light':'dark')+' mode';
    btn.setAttribute('aria-label',btn.title);
  }
  byId('palette').onclick=()=>{
    theme=theme==='dark'?'light':'dark';
    try{localStorage.setItem(themeKey,theme)}catch{}
    drawTheme();
  };
  drawTheme();

  const formatDate=new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',year:'numeric'});
  const formatTime=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
  const pageSize=12;
  let rows=[],now=0,filter='all',page=0,loading=false,expired=false;
  const filters={
    all:()=>true,
    recent:r=>r.lastSeen>=now-120000,
    new:r=>r.firstSeen>=now-7*86400000,
    gmail:r=>/@(?:gmail|googlemail)\.com$/i.test(r.email)
  };
  const names={all:'Signed-in accounts',recent:'Active in the last 2 minutes',new:'New in the last 7 days',gmail:'Gmail accounts'};
  const orders={
    active:(a,b)=>b.lastSeen-a.lastSeen,
    new:(a,b)=>b.firstSeen-a.firstSeen,
    old:(a,b)=>a.firstSeen-b.firstSeen,
    name:(a,b)=>(a.name||a.email).localeCompare(b.name||b.email)
  };
  const node=(kind,text,cls)=>{
    const el=document.createElement(kind);
    if(text!==null)el.textContent=text;
    if(cls)el.className=cls;
    return el;
  };
  function dateCell(ms,label,active){
    const td=node('td',null);
    td.dataset.label=label;
    const date=node('time',formatDate.format(ms));
    date.dateTime=new Date(ms).toISOString();
    date.append(node('span',formatTime.format(ms)+(active?' · Recent':''),active?'recently':''));
    td.append(date);return td;
  }
  function accountRow(record){
    const tr=node('tr',null);
    const first=node('td',null);
    const cell=node('div',null,'accountCell');
    const name=record.name||record.email.split('@')[0];
    const initials=name.trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]).join('').toUpperCase();
    const avatar=node('span',initials||'?', 'accountAvatar');
    avatar.setAttribute('aria-hidden','true');
    const who=node('div',null,'profileText');
    who.append(node('strong',name),node('span',record.email));
    cell.append(avatar,who);first.append(cell);
    const role=node('td',null);
    role.append(node('span',record.isSelf?'Owner':'Visitor',record.isSelf?'roleTag':'roleTag member'));
    tr.append(first,dateCell(record.firstSeen,'First seen',false),dateCell(record.lastSeen,'Last seen',filters.recent(record)),role);
    return tr;
  }
  function render(){
    if(expired)return;
    for(const [key,match] of Object.entries(filters)){
      byId(key+'Count').textContent=String(rows.filter(match).length);
      byId(key).setAttribute('aria-pressed',String(key===filter));
    }
    const q=byId('query').value.trim().toLowerCase();
    const filtered=rows.filter(r=>filters[filter](r)&&((r.name||'')+' '+r.email).toLowerCase().includes(q));
    filtered.sort(orders[byId('sort').value]||orders.active);
    const count=filtered.length;
    page=Math.min(Math.max(page,0),Math.max(Math.ceil(count/pageSize)-1,0));
    const from=page*pageSize,to=Math.min(from+pageSize,count);
    byId('listHeading').textContent=names[filter];
    byId('people').replaceChildren(...filtered.slice(from,to).map(accountRow));
    byId('accounts').hidden=count===0;
    byId('emptyState').hidden=count>0;
    byId('emptyText').textContent=rows.length?'No accounts match these filters.':'There are no recorded visits yet.';
    byId('resetFilter').hidden=count>0 || (filter==='all'&&!q);
    byId('resultCount').textContent=count?String(from+1)+'–'+to+' of '+count+(count===1?' account':' accounts'):'0 accounts';
    byId('pageControls').hidden=count<=pageSize;
    byId('earlier').disabled=page===0;
    byId('later').disabled=to===count;
  }
  function resetPage(){page=0;render()}
  for(const key of Object.keys(filters))byId(key).onclick=()=>{filter=key;resetPage()};
  byId('query').oninput=resetPage;
  byId('sort').onchange=resetPage;
  byId('resetFilter').onclick=()=>{filter='all';byId('query').value='';resetPage()};
  byId('earlier').onclick=()=>{page--;render()};
  byId('later').onclick=()=>{page++;render()};

  function leave(){
    expired=true;
    rows=[];
    byId('people').replaceChildren();
    document.body.hidden=true;
    location.replace('/admin');
  }
  async function getJson(path,options={}){
    const res=await fetch(path,{credentials:'same-origin',cache:'no-store',redirect:'error',...options});
    if(res.status===401||res.status===403){leave();throw Error('Sign-in required')}
    if(!res.ok)throw Error('Unavailable');
    return res.json();
  }
  async function refresh(pulse=false){
    if(expired || loading || document.visibilityState==='hidden')return;
    loading=true;
    byId('reloadData').disabled=true;
    byId('accounts').setAttribute('aria-busy','true');
    try{
      if(pulse){
        const active=await getJson('/api/seen',{method:'POST',headers:{'X-Playnest-Visit':'1'}});
        if(active.uid!==account.uid){leave();return}
      }
      const nextRows=[];
      let offset=0,stamp;
      do{
        const data=await getJson('/api/accounts?offset='+offset);
        if(data.next!==null && (!Number.isInteger(data.next)||data.next<=offset))throw Error('Invalid page');
        nextRows.push(...data.accounts);
        offset=data.next;stamp=data.now;
      }while(offset!==null);
      rows=nextRows;
      now=stamp;
      byId('updated').textContent='Updated '+formatTime.format(now);
      byId('error').hidden=true;
      render();
    }catch{
      if(expired)return;
      byId('error').hidden=false;
      byId('error').textContent=now?'Couldn’t refresh. Showing the previous results.':'Couldn’t load accounts. Use Refresh to try again.';
      if(!now){byId('accounts').hidden=true;byId('emptyState').hidden=true}
    }finally{
      loading=false;
      byId('reloadData').disabled=false;
      byId('accounts').setAttribute('aria-busy','false');
    }
  }
  byId('reloadData').onclick=()=>refresh(true);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh(true)});
  window.addEventListener('pageshow',ev=>{if(ev.persisted)leave()});
  window.setInterval(()=>refresh(true),60000);
  refresh(!account.recorded);
})();
