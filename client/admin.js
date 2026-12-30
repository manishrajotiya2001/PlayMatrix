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
  let others=false,shared=false,unavailable=false,displayed='';
  const isSharing=r=>Boolean(r.videos?.length);
  const filters={
    all:()=>true,
    recent:r=>r.lastSeen>=now-120000,
    new:r=>r.firstSeen>=now-7*86400000,
    gmail:r=>/@(?:gmail|googlemail)\.com$/i.test(r.email)
  };
  const names={all:'Signed-in accounts',recent:'Active in the last 2 minutes',new:'New in the last 7 days',gmail:'Gmail accounts'};
  const orders={
    live:(a,b)=>Number(isSharing(b))-Number(isSharing(a))||b.lastSeen-a.lastSeen,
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
  const types={shorts:'YouTube Short',video:'YouTube',reel:'Instagram Reel',p:'Instagram post',tv:'Instagram video'};
  const statuses={playing:'Playing',paused:'Paused',open:'Open'};
  function videoCell(record){
    const cell=node('td',null,'videoCell');
    cell.dataset.label='Video activity';
    if(!isSharing(record)){
      cell.append(node('span',unavailable?'Update unavailable':'No live video shared','noVideo'));
      return cell;
    }
    for(const item of record.videos){
      const box=node('div',null,'liveVideo');
      const meta=node('div',null,'liveMeta');
      meta.append(node('span',statuses[item.state],'videoState '+item.state),node('span',types[item.kind]));
      const link=node('a',item.title||item.id,'mediaTitle');
      link.href=item.href;
      link.target='_blank';
      link.rel='noopener noreferrer';
      link.title=item.href;
      const arrow=node('span',null);
      arrow.innerHTML=svg('ExternalLink');
      link.append(arrow);
      box.append(meta,link);
      cell.append(box);
    }
    return cell;
  }
  const historyDialog=byId('watchDialog');
  let historyTarget=null,requestId=0;
  function historyRow(item){
    const row=node('li',null);
    const title=node('a',item.title||item.id,'mediaTitle');
    title.href=item.href;
    title.target='_blank';title.rel='noopener noreferrer';
    const meta=node('div',null,'watchMeta');
    const date=node('time',formatDate.format(item.played)+' · '+formatTime.format(item.played));
    date.dateTime=new Date(item.played).toISOString();
    meta.append(node('span',item.kind==='library'?'Ad-free library':types[item.kind]),date);
    row.append(title,meta);
    return row;
  }
  async function loadHistory(){
    if(!historyTarget||!historyDialog.open||expired)return;
    const request=++requestId;
    const record=historyTarget;
    const current=()=>requestId===request&&historyDialog.open&&!expired;
    try{
      const data=await getJson('/api/history?account='+record.accountNumber);
      if(!current())return;
      const previous=byId('watchRows').dataset.snapshot;
      const snapshot=JSON.stringify(data.history);
      if(previous!==snapshot){
        byId('watchRows').replaceChildren(...data.history.map(historyRow));
        byId('watchRows').dataset.snapshot=snapshot;
      }
      byId('watchMessage').textContent=data.history.length?'':'No shared plays in the last 7 days.';
      byId('watchMessage').hidden=Boolean(data.history.length);
    }catch{
      if(!current())return;
      byId('watchRows').replaceChildren();
      byId('watchRows').dataset.snapshot='';
      byId('watchMessage').hidden=false;
      byId('watchMessage').textContent='Couldn’t load watch history. Close and reopen to try again.';
    }
  }
  function showHistory(record){
    historyTarget=record;
    byId('watchAccount').textContent=[record.name,record.email].filter(Boolean).join(' · ');
    byId('watchMessage').textContent='Loading shared plays…';
    byId('watchMessage').hidden=false;
    historyDialog.showModal();
    return loadHistory();
  }
  byId('watchClose').onclick=()=>historyDialog.close();
  historyDialog.onclose=()=>{
    historyTarget=null;requestId++;
    byId('watchRows').replaceChildren();
    byId('watchRows').dataset.snapshot='';
    byId('watchAccount').textContent='';
  };
  function accountRow(record){
    const tr=node('tr',null);
    const first=node('td',null);
    const cell=node('div',null,'accountCell');
    const name=record.name||record.email.split('@')[0];
    const initials=name.trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]).join('').toUpperCase();
    const avatar=node('span',initials||'?', 'accountAvatar');
    avatar.setAttribute('aria-hidden','true');
    const who=node('div',null,'profileText');
    who.append(node('strong',name),node('span',record.email||'No email provided'));
    const history=node('button','Watch history','historyButton');
    history.type='button';
    history.setAttribute('aria-haspopup','dialog');
    history.setAttribute('aria-label','Watch history for '+(record.email||name));
    history.onclick=()=>showHistory(record);
    who.append(history);
    cell.append(avatar,who);first.append(cell);
    const role=node('td',null);
    role.append(node('span',record.isSelf?'Owner':'Visitor',record.isSelf?'roleTag':'roleTag member'));
    tr.append(first,videoCell(record),dateCell(record.firstSeen,'First seen',false),dateCell(record.lastSeen,'Last seen',filters.recent(record)),role);
    return tr;
  }
  function render(){
    if(expired)return;
    for(const [key,match] of Object.entries(filters)){
      byId(key+'Count').textContent=String(rows.filter(match).length);
      byId(key).setAttribute('aria-pressed',String(key===filter));
    }
    const q=byId('query').value.trim().toLowerCase();
    const base=rows.filter(r=>filters[filter](r)&&(
      ((r.name||'')+' '+r.email).toLowerCase().includes(q)||
      r.videos?.some(v=>[v.title,v.href,v.id,types[v.kind]].join(' ').toLowerCase().includes(q))
    ));
    const scoped=base.filter(r=>!others||!r.isSelf);
    const filtered=scoped.filter(r=>!shared||isSharing(r));
    const sharingCount=scoped.filter(isSharing).length;
    byId('othersOnly').setAttribute('aria-pressed',String(others));
    byId('sharedOnly').setAttribute('aria-pressed',String(shared));
    byId('othersTotal').textContent=String(base.filter(r=>!r.isSelf).length);
    byId('sharedTotal').textContent=unavailable?'–':String(sharingCount);
    byId('liveHint').textContent=unavailable?'Live video activity is unavailable.':
      sharingCount?'Select a video to open the original in a new tab.':
      'Viewers can select “Share activity” in the player to show you their current videos.';
    filtered.sort(orders[byId('sort').value]||orders.live);
    const count=filtered.length;
    page=Math.min(Math.max(page,0),Math.max(Math.ceil(count/pageSize)-1,0));
    const from=page*pageSize,to=Math.min(from+pageSize,count);
    byId('listHeading').textContent=names[filter];
    // Leave links in place during quiet refreshes so keyboard focus is preserved.
    const visibleRows=filtered.slice(from,to);
    const signature=JSON.stringify([visibleRows,visibleRows.map(filters.recent),unavailable]);
    if(displayed!==signature){
      byId('people').replaceChildren(...visibleRows.map(accountRow));
      displayed=signature;
    }
    byId('accounts').hidden=count===0;
    byId('emptyState').hidden=count>0;
    byId('emptyText').textContent=shared&&scoped.length?
      (unavailable?'Video activity is unavailable.':'No matching accounts are sharing videos right now.'):rows.length?'No accounts match these filters.':'There are no recorded visits yet.';
    byId('resetFilter').hidden=count>0 || (filter==='all'&&!q&&!shared&&!others);
    byId('resultCount').textContent=count?String(from+1)+'–'+to+' of '+count+(count===1?' account':' accounts'):'0 accounts';
    byId('pageControls').hidden=count<=pageSize;
    byId('earlier').disabled=page===0;
    byId('later').disabled=to===count;
  }
  function resetPage(){page=0;render()}
  byId('othersOnly').onclick=()=>{others=!others;resetPage()};
  byId('sharedOnly').onclick=()=>{shared=!shared;resetPage()};
  for(const key of Object.keys(filters))byId(key).onclick=()=>{
    filter=key;
    if(key==='all'){others=false;shared=false;byId('query').value=''}
    resetPage();
  };
  byId('query').oninput=resetPage;
  byId('sort').onchange=resetPage;
  byId('resetFilter').onclick=byId('all').onclick;
  byId('earlier').onclick=()=>{page--;render()};
  byId('later').onclick=()=>{page++;render()};

  function leave(){
    expired=true;
    rows=[];
    byId('people').replaceChildren();
    if(historyDialog.open)historyDialog.close();
    document.body.hidden=true;
    location.replace('/admin');
  }
  async function getJson(path,options={}){
    const signal=window.AbortSignal?.timeout?.(9000);
    const res=await fetch(path,{credentials:'same-origin',cache:'no-store',redirect:'error',signal,...options});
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
        const data=await getJson('/api/accounts?offset='+offset+'&live=1');
        if(data.next!==null && (!Number.isInteger(data.next)||data.next<=offset))throw Error('Invalid page');
        nextRows.push(...data.accounts);
        offset=data.next;stamp=data.now;
      }while(offset!==null);
      unavailable=false;
      rows=nextRows;
      now=stamp;
      byId('updated').textContent='Updated '+formatTime.format(now);
      byId('error').hidden=true;
      render();
      if(historyDialog.open)await loadHistory();
    }catch{
      if(expired)return;
      if(historyDialog.open)historyDialog.close();
      unavailable=true;
      for(const row of rows)row.videos=[];
      if(now)render();
      byId('error').hidden=false;
      byId('error').textContent=now?'Couldn’t refresh. Account details are from the last update. Live videos are hidden.':'Couldn’t load accounts. Use Refresh to try again.';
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
  let tick=0;
  window.setInterval(()=>refresh(++tick%6===0),10000);
  refresh(!account.recorded);
})();
