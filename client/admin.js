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
      byId('watchHelp').hidden=Boolean(data.history.length);
      if(!data.history.length){
        const self=Boolean(record.isSelf);
        byId('checkMine').hidden=!self;
        byId('watchHint').textContent=self?
          'Play a YouTube or library video inside PlayMatrix with history sharing on. Look for “History saved” in the player, then refresh here.':
          'This viewer needs to share watch history and play a YouTube or library video inside PlayMatrix. Opening a link or watching on YouTube won’t add a play. Earlier private plays stay private.';
      }
    }catch{
      if(!current())return;
      byId('watchRows').replaceChildren();
      byId('watchRows').dataset.snapshot='';
      byId('watchMessage').hidden=false;
      byId('watchMessage').textContent='Couldn’t load watch history. Try refreshing.';
      byId('watchHelp').hidden=false;
      byId('checkMine').hidden=true;
      byId('watchHint').textContent='';
    }
  }
  byId('refreshWatch').onclick=async()=>{
    byId('refreshWatch').disabled=true;
    byId('watchMessage').textContent='Checking for shared plays…';
    try{await loadHistory()}finally{byId('refreshWatch').disabled=false}
  };
  function showHistory(record){
    byId('watchHelp').hidden=true;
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

  let inHistory=false,feedOffset=0,feedGeneration=0,feedTimer,feedSnapshot='',feedLimit=12;
  function feedRow(item){
    const li=node('li',null),profile=node('div',null,'accountCell');
    const initials=item.name.trim().split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase();
    const avatar=node('span',initials||'?', 'accountAvatar');
    avatar.setAttribute('aria-hidden','true');
    const user=node('div',null,'profileText');
    user.append(node('strong',item.name));
    if(item.email&&item.email!==item.name)user.append(node('span',item.email));
    const drill=node('button','View history','historyButton');
    drill.type='button';drill.setAttribute('aria-haspopup','dialog');
    drill.setAttribute('aria-label','All shared videos for '+(item.email||item.name));
    drill.onclick=()=>showHistory(item);
    user.append(drill);profile.append(avatar,user);
    const video=node('div',null,'feedVideo');
    const link=node('a',item.title||item.id,'mediaTitle');
    link.href=item.href;link.target='_blank';link.rel='noopener noreferrer';
    const arrow=node('span',null);arrow.innerHTML=svg('ExternalLink');link.append(arrow);
    video.append(link,node('span',item.kind==='library'?'Ad-free library':types[item.kind],'feedKind'));
    const stamp=node('time',formatDate.format(item.played));
    stamp.dateTime=new Date(item.played).toISOString();
    stamp.append(node('span',formatTime.format(item.played)));
    li.append(profile,video,stamp);
    return li;
  }
  function clearReport(message='Loading shared history…'){
    feedSnapshot='';
    byId('feedList').replaceChildren();
    byId('feedSummary').textContent='Last 7 days';
    byId('feedCount').textContent='';
    byId('feedPages').hidden=true;
    byId('feedEmpty').hidden=false;
    byId('feedClear').hidden=true;
    byId('feedCheck').hidden=true;
    byId('feedMessage').textContent=message;
  }
  async function loadReport(pulse=false){
    if(expired||!inHistory||document.visibilityState==='hidden')return;
    const generation=++feedGeneration;
    const current=()=>generation===feedGeneration&&!expired&&inHistory;
    const query=byId('feedQuery').value.trim(),kind=byId('feedType').value||'all';
    byId('historyPane').setAttribute('aria-busy','true');
    try{
      if(pulse){
        const seen=await getJson('/api/seen',{method:'POST',headers:{'X-Playnest-Visit':'1'}});
        if(!current())return;
        if(seen.uid!==account.uid){leave();return}
      }
      const data=await getJson('/api/admin/history',{method:'POST',
        headers:{'content-type':'application/json','X-PlayMatrix-Admin':'1'},
        body:JSON.stringify({query,kind,offset:feedOffset})});
      if(!current())return;
      if(feedOffset&&feedOffset>=data.total){feedOffset=0;return loadReport()}
      const {items,total,viewers,limit}=data;
      feedLimit=limit;
      const snapshot=JSON.stringify(items);
      if(feedSnapshot!==snapshot){byId('feedList').replaceChildren(...items.map(feedRow));feedSnapshot=snapshot}
      byId('feedSummary').textContent='Last 7 days · '+viewers+(viewers===1?' viewer':' viewers');
      byId('feedCount').textContent=total?(feedOffset+1)+'–'+(feedOffset+items.length)+' of '+total:'No records';
      byId('feedPages').hidden=total<=limit;
      byId('feedBack').disabled=feedOffset===0;
      byId('feedNext').disabled=feedOffset+limit>=total;
      byId('feedEmpty').hidden=total>0;
      const filtered=Boolean(query)||kind!=='all';
      byId('feedClear').hidden=!filtered;
      byId('feedCheck').hidden=filtered||total>0;
      byId('feedMessage').textContent=filtered?'No shared videos match your search.':'No shared plays yet. Only videos played inside PlayMatrix with history sharing on appear here.';
      byId('updated').textContent='Updated '+formatTime.format(data.now);
      if(historyDialog.open)await loadHistory();
    }catch{
      if(!current())return;
      clearReport('Couldn’t load shared history. Select Refresh to try again.');
      if(historyDialog.open)historyDialog.close();
    }finally{if(current())byId('historyPane').setAttribute('aria-busy','false')}
  }
  function changeView(historyMode){
    inHistory=historyMode;feedGeneration++;
    if(feedTimer)clearTimeout(feedTimer);
    if(historyDialog.open)historyDialog.close();
    byId('viewHistory').setAttribute('aria-pressed',String(inHistory));
    byId('viewAccounts').setAttribute('aria-pressed',String(!inHistory));
    byId('directoryPane').hidden=inHistory;
    byId('historyPane').hidden=!inHistory;
    byId('updated').textContent='';
    if(inHistory)return loadReport();
    clearReport();
    return refresh();
  }
  function switchPane(on){
    if(window.history?.replaceState)window.history.replaceState(null,'',on?'/admin#history':'/admin');
    return changeView(on);
  }
  byId('viewHistory').onclick=()=>switchPane(true);
  byId('viewAccounts').onclick=()=>switchPane(false);
  window.addEventListener('hashchange',()=>changeView(location.hash==='#history'));
  function showPage(offset){
    if(feedTimer)clearTimeout(feedTimer);
    feedOffset=Math.max(0,offset);
    clearReport();
    return loadReport();
  }
  byId('feedBack').onclick=()=>showPage(feedOffset-feedLimit);
  byId('feedNext').onclick=()=>showPage(feedOffset+feedLimit);
  byId('feedType').onchange=()=>showPage(0);
  byId('feedQuery').oninput=()=>{
    feedGeneration++;
    clearTimeout(feedTimer);
    clearReport();feedOffset=0;
    feedTimer=setTimeout(()=>loadReport(),250);
  };
  byId('feedClear').onclick=()=>{
    byId('feedQuery').value='';byId('feedType').value='all';
    return showPage(0);
  };

  function leave(){
    expired=true;
    clearReport('');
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
    if(inHistory)return loadReport(pulse);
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
      if(expired||inHistory)return;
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
  if(location.hash==='#history')changeView(true);
  else refresh(!account.recorded);
})();
