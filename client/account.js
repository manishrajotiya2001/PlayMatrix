'use strict';

(function accountArea(){
  if(!activeAccount)return;
  const user=activeAccount;
  const canManage=user.owner&&user.unlocked===true;
  const dialog=$('accountPanel');
  const isGmail=email=>/@(?:gmail|googlemail)\.com$/i.test(email);
  const stamp=new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const initials=(name,email)=>{
    const pieces=(name||email.split('@')[0]||'Visitor').split(/[\s._-]+/).filter(Boolean);
    return (pieces.length>1?pieces[0][0]+pieces.at(-1)[0]:Array.from(pieces[0]||'?').slice(0,2).join('')).toUpperCase();
  };
  const textNode=(tag,cls,text)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    el.textContent=text;
    return el;
  };
  let gmailOnly=false,rows=[],now=0,shown=25,busy=false,initialized=false;
  let requestNumber=0;

  $('accountButton').hidden=false;
  $('adminLink').hidden=!user.owner;
  $('myInitials').textContent=$('profileInitials').textContent=initials(user.name,user.email);
  $('profileName').textContent=user.name || (user.owner?'PlayMatrix owner':'Signed in');
  $('profileEmail').textContent=user.email||'No email provided';
  $('accountButtonText').textContent=canManage?'Accounts':'Account';
  $('accountButton').title=canManage?'View signed-in accounts':'My account';
  $('accountButton').setAttribute('aria-label',$('accountButton').title);
  $('accountTitle').textContent=canManage?'Signed-in accounts':'My account';
  $('accountDirectory').hidden=!canManage;
  $('unlockDirectory').hidden=!user.owner||canManage;
  $('activityNotice').hidden=user.owner;
  $('activityWarning').hidden=user.recorded;

  function renderDirectory(){
    const term=$('findAccount').value.trim().toLowerCase();
    const filtered=rows.filter(row=>(!gmailOnly || isGmail(row.email)) &&
      ((row.name||'')+' '+row.email).toLowerCase().includes(term));
    $('gmailAccounts').setAttribute('aria-pressed',String(gmailOnly));
    $('allAccounts').setAttribute('aria-pressed',String(!gmailOnly));
    if(!initialized)return;
    const recent=row=>now-row.lastSeen<=120000;
    const list=$('directoryRows');
    list.replaceChildren();
    const total=filtered.length;
    const matching=total===1?'account':'accounts';
    $('directorySummary').textContent=total+' '+matching+' · '+filtered.filter(recent).length+' recent';
    $('moreAccounts').hidden=shown>=total;
    if(!total){
      list.append(textNode('p','noMatches',rows.length?'No matching accounts.':'No signed-in visits recorded yet.'));
      return;
    }
    for(const row of filtered.slice(0,shown)){
      const entry=document.createElement('article');
      entry.className='userRow';
      const main=document.createElement('div');
      main.className='userMain';
      const avatar=textNode('span','accountAvatar',initials(row.name,row.email));
      avatar.setAttribute('aria-hidden','true');
      const identity=document.createElement('div');
      identity.className='profileText';
      const name=textNode('strong','',row.name||row.email.split('@')[0]);
      if(row.isSelf)name.append(textNode('span','selfTag','You'));
      identity.append(name,textNode('span','',row.email||'No email provided'));
      main.append(avatar,identity);
      entry.append(main);
      for(const [label,ms] of [['First seen',row.firstSeen],['Last seen',row.lastSeen]]){
        const cell=document.createElement('div');
        cell.className='when';
        const desc=textNode('span','',label);
        if(label==='Last seen'&&recent(row))desc.append(textNode('span','recentTag','Recent'));
        const date=textNode('time','',stamp.format(new Date(ms)));
        date.dateTime=new Date(ms).toISOString();
        cell.append(desc,date);entry.append(cell);
      }
      list.append(entry);
    }
  }
  function reportSignedOut(){
    rows=[];initialized=false;
    $('directoryRows').replaceChildren();
    $('directorySummary').textContent='Your session changed. Reload PlayMatrix to sign in again.';
    $('moreAccounts').hidden=true;
    $('accountDirectory').hidden=true;
    $('profileName').textContent='Session changed';
    $('profileEmail').textContent='';
    location.reload();
  }
  async function getAccounts(){
    if(!canManage||busy||!dialog.open)return;
    busy=true;
    const index=++requestNumber;
    $('refreshAccounts').disabled=true;
    if(!initialized)$('directorySummary').textContent='Loading accounts…';
    try{
      let offset=0;
      const result=[];
      let at;
      do{
        const response=await fetch('/api/accounts?offset='+offset,{cache:'no-store',credentials:'same-origin',redirect:'error'});
        if(index!==requestNumber || !dialog.open)return;
        if(response.status===401 || response.status===403){reportSignedOut();return}
        if(!response.ok)throw new Error('Could not read account activity');
        const body=await response.json();
        if(index!==requestNumber||!dialog.open)return;
        result.push(...body.accounts);at=body.now;offset=body.next;
      }while(offset!==null);
      rows=result;now=at;initialized=true;renderDirectory();
    }catch{
      if(index===requestNumber){
        $('directorySummary').textContent=initialized?'Couldn’t refresh. Showing the previous list.':'Unable to load accounts. Try Refresh.';
      }
    }finally{
      if(index===requestNumber){busy=false;$('refreshAccounts').disabled=false}
    }
  }
  async function updateActivity(){
    if(document.visibilityState!=='visible')return;
    try{
      const response=await fetch('/api/seen',{
        method:'POST',headers:{'X-Playnest-Visit':'1'},credentials:'same-origin',cache:'no-store',redirect:'error'
      });
      if(response.status===401){reportSignedOut();return}
      if(!response.ok)throw new Error('Could not update activity');
      const body=await response.json();
      if(body.uid!==user.uid){reportSignedOut();return}
      $('activityWarning').hidden=true;
    }catch{$('activityWarning').hidden=false}
    if(dialog.open&&canManage)await getAccounts();
  }

  function showAccounts(){
    if(dialog.open)return;
    dialog.showModal();
    if(canManage)getAccounts();
  }
  $('accountButton').onclick=showAccounts;
  $('accountClose').onclick=()=>dialog.close();
  $('refreshAccounts').onclick=getAccounts;
  $('findAccount').oninput=()=>{shown=25;renderDirectory()};
  $('gmailAccounts').onclick=()=>{gmailOnly=true;shown=25;renderDirectory()};
  $('allAccounts').onclick=()=>{gmailOnly=false;shown=25;renderDirectory()};
  $('moreAccounts').onclick=()=>{shown+=25;renderDirectory()};
  dialog.addEventListener('close',()=>{
    requestNumber++;busy=false;initialized=false;rows=[];shown=25;
    $('refreshAccounts').disabled=false;
    $('directoryRows').replaceChildren();
    $('directorySummary').textContent='';
    $('moreAccounts').hidden=true;
    if(location.pathname==='/accounts')history.replaceState(null,'','/'+location.hash);
  });
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')updateActivity()});
  window.setInterval(updateActivity,60000);
  if(location.pathname==='/accounts'&&user.owner)showAccounts();
  function showSharing(){
    if(location.hash!=='#sharing')return;
    history.replaceState(null,'','/#player');
    $('sharingPanel').open=true;
    showAccounts();
  }
  window.addEventListener('hashchange',showSharing);
  showSharing();
})();
