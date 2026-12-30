// Identity comes from Sites' authenticated request headers at the hosting boundary.
// Do not take account, role, or timestamps from form fields, queries, or JSON.
function getChatGPTUser(request,env) {
  const h=request.headers;
  const uid=h.get('oai-authenticated-user-id')?.trim();
  if(!uid)return null;
  // A hosted sign-in can identify a visitor without supplying an email.
  // The owner role still requires an exact match on a nonempty hosted email.
  const email=h.get('oai-authenticated-user-email')?.trim()||'';
  const raw=h.get('oai-authenticated-user-full-name');
  let name=null;
  if(raw && h.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8'){
    try{name=decodeURIComponent(raw).trim().slice(0,200)||null}catch{}
  }
  const ownerEmail=env.PLAYNEST_OWNER_EMAIL?.trim().toLowerCase();
  return {uid,email,name,owner:Boolean(email && ownerEmail && ownerEmail===email.toLowerCase())};
}
const privateHeaders={
  'cache-control':'private, no-store, max-age=0',
  'referrer-policy':'strict-origin-when-cross-origin',
  'x-content-type-options':'nosniff'
};
function json(data,status=200){
  return Response.json(data,{status,headers:privateHeaders});
}
const appMeta=`<link rel="manifest" href="/manifest.webmanifest">
  <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="PlayMatrix">
  <script defer src="/launch.js"></script>`;
function html(markup,head=false,status=200){
  const theme=markup.includes('name="theme-color"')?'':'<meta name="theme-color" content="#0e1012">';
  markup=markup.replace('</head>',theme+appMeta+'</head>');
  return new Response(head?null:markup,{status,headers:{...privateHeaders,'content-type':'text/html; charset=utf-8'}});
}
const sharingOptions=assets['/sharing-options.html'].body;
const loginPage=`<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sign in to PlayMatrix</title>
  <link rel="icon" href="/assets/logo.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/account.css">
  <script defer src="/signin.js"></script>
</head><body class="login"><main class="viewerLogin">
  <div class="brand"><img src="/assets/logo.svg" width="38" alt="">PlayMatrix</div>
  <h1>Sign in to PlayMatrix</h1>
  <p id="signInSteps">On the ChatGPT sign-in screen, choose <strong>Continue with Google</strong> for Gmail or use your <strong>phone number</strong> if that option is available.</p>
  <p class="smallNote">The owner sees your visit times and any name or email ChatGPT provides.</p>
  <div id="signinChoices" hidden>
    <h2 id="signinSharing">Share with the PlayMatrix owner</h2>
    ${sharingOptions}
    <p class="smallNote">You can change these settings in My account. Local files and searches stay private.</p>
  </div>
  <a class="button primary" id="startSignIn" aria-describedby="signInSteps" target="_top" href="/signin-with-chatgpt?return_to=%2F">Sign in with Gmail or phone number</a>
  <a class="button secondary" id="privateSignIn" hidden target="_top" href="/signin-with-chatgpt?return_to=%2F">Sign in without sharing videos</a>
  <a href="/" class="setupLink">Continue as guest</a>
  <details class="loginHelp">
    <summary>Phone sign-in asks for a different method?</summary>
    <p>Use the method you originally used for the account shown. If you signed up with Google, choose <strong>Continue with Google</strong> and select that Gmail account.</p>
  </details>
</main></body></html>`;

function adminEntry(signedIn){
  const heading=signedIn?'Owner account required':'Admin portal';
  const copy=signedIn?
    'This account does not have admin access. Switch to the ChatGPT account that owns PlayMatrix.':
    'Sign in with the owner account, then enter your separate PlayMatrix admin password. Choose Continue with Google for Gmail or use your linked phone number if offered.';
  const route=signedIn?'/signout-with-chatgpt':'/signin-with-chatgpt';
  const label=signedIn?'Sign out and switch accounts':'Sign in with Gmail or phone number';
  return `<!doctype html>
    <html lang="en"><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <meta name="robots" content="noindex,nofollow">
      <title>${heading} · PlayMatrix</title>
      <link rel="icon" href="/assets/logo.svg" type="image/svg+xml">
      <link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/account.css">
      <link rel="stylesheet" href="/admin.css">
    </head><body class="login adminGate"><main>
      <a class="brand" href="/"><img src="/assets/logo.svg" width="38" alt="">PlayMatrix</a>
      <h1>${heading}</h1><p>${copy}</p>
      <a class="button primary" target="_top" href="${route}?return_to=%2Fadmin">${label}</a>
      <a class="backLink" href="/">Back to player</a>
    </main></body></html>`;
}

async function recordActivity(db,user,now){
  await db.prepare(
    'INSERT INTO playnest_accounts (user_id,email,full_name,first_seen,last_seen) VALUES (?,?,?,?,?) '+
    'ON CONFLICT(user_id) DO UPDATE SET email=excluded.email, '+
    'full_name=COALESCE(excluded.full_name,playnest_accounts.full_name), last_seen=excluded.last_seen '+
    'WHERE excluded.last_seen>=playnest_accounts.last_seen AND '+
    '(excluded.last_seen-playnest_accounts.last_seen>=30000 OR excluded.email<>playnest_accounts.email '+
    'OR excluded.full_name IS NOT playnest_accounts.full_name)'
  ).bind(user.uid,user.email,user.name,now,now).run();
}
// One replaceable snapshot per account, never an append-only viewing log.
const liveLifetime=45000;
function sharedVideo(item) {
  if(!item || typeof item.id!=='string' || typeof item.kind!=='string')return null;
  const {id,kind,state}=item;
  const youtube=['shorts','video'].includes(kind);
  if(youtube){
    if(!/^[\w-]{11}$/.test(id)||!['playing','paused','open'].includes(state))return null;
  }else if(!['reel','p','tv'].includes(kind)||!/^[\w-]{5,24}$/.test(id)||state!=='open')return null;
  const title=typeof item.title==='string'?item.title.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,160):'';
  const href=youtube?'https://www.youtube.com/'+(kind==='shorts'?'shorts/':'watch?v=')+id:
    'https://www.instagram.com/'+kind+'/'+id+'/';
  return {kind,id,state,title,href};
}
function purgeExpired(db,now){
  return db.prepare('DELETE FROM playnest_live WHERE updated_at <= ?').bind(now-liveLifetime);
}
async function shareActivity(request,db,user){
  if(request.method!=='POST')return json({error:'Method not allowed'},405);
  if(request.headers.get('x-playmatrix-live')!=='1'||
     request.headers.get('content-type')?.split(';')[0]!=='application/json')return json({error:'Forbidden'},403);
  if(Number(request.headers.get('content-length'))>8192)return json({error:'Too large'},413);
  let data;
  try{
    const raw=await request.text();
    if(raw.length>8192)return json({error:'Too large'},413);
    data=JSON.parse(raw);
  }catch{return json({error:'Invalid request'},400)}
  // Reject a stale page after an account switch. Only the authenticated ID is used in SQL.
  if(data?.uid!==user.uid)return json({error:'Session changed'},403);
  const {session,sequence,items}=data;
  if(typeof session!=='string'||!/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(session)||
     !Number.isSafeInteger(sequence)||sequence<1||!Array.isArray(items)||items.length>4)
    return json({error:'Invalid snapshot'},400);
  const media=items.map(sharedVideo);
  if(media.some(v=>!v)||new Set(media.map(v=>v.href)).size!==media.length)return json({error:'Invalid video'},400);
  const now=Date.now();
  // Clearing removes video details and keeps only the ordering marker. A delayed
  // update from this tab cannot restore an earlier snapshot after an opt-out.
  const upsert=db.prepare(
    'INSERT INTO playnest_live (user_id,session_id,sequence,updated_at,videos) VALUES (?,?,?,?,?) '+
    'ON CONFLICT(user_id) DO UPDATE SET session_id=excluded.session_id,sequence=excluded.sequence,'+
    'updated_at=excluded.updated_at,videos=excluded.videos WHERE '+
    '(excluded.session_id=playnest_live.session_id AND excluded.sequence>playnest_live.sequence) OR '+
    '(excluded.session_id<>playnest_live.session_id AND excluded.videos IS NOT NULL AND excluded.updated_at>=playnest_live.updated_at)'
  ).bind(user.uid,session,sequence,now,media.length?JSON.stringify(media):null);
  await db.batch([purgeExpired(db,now),upsert]);
  return json({ok:true});
}

async function api(request,env,user,url) {
  const fetchSite=request.headers.get('sec-fetch-site');
  if(fetchSite && fetchSite!=='same-origin' && fetchSite!=='none')return json({error:'Forbidden'},403);
  const path=url.pathname;
  const library=path==='/api/library'||path.startsWith('/api/library/');
  if(path==='/api/search')return searchVideos(request,env);
  if(library&&['GET','HEAD'].includes(request.method)){
    if(!user&&url.searchParams.get('download')==='1')return json({error:'Sign in to download.'},401);
    return libraryApi(request,env,user,path);
  }
  if(!user)return json({error:'Sign in to PlayMatrix.'},401);
  if(path==='/api/admin/session'){
    if(request.method==='GET')return await isUnlocked(request,env,user)?json({ok:true}):json({error:'Admin password required.'},403);
    return ownerAccess(request,env,user);
  }
  if(library||path==='/api/accounts'||path==='/api/admin/history'||(path==='/api/history'&&request.method==='GET')){
    if(!user.owner)return json({error:'Owner account required.'},403);
    if(!await isUnlocked(request,env,user))return json({error:'Unlock the admin portal first.'},403);
  }
  if(path==='/api/admin/history')return sharedHistoryReport(request,env.DB);
  if(library)return libraryApi(request,env,user,path);
  if(url.pathname==='/api/history')return historyApi(request,env,user,url);
  if(url.pathname==='/api/live')return shareActivity(request,env.DB,user);
  if(url.pathname==='/api/seen'){
    if(request.method!=='POST')return json({error:'Method not allowed'},405);
    if(request.headers.get('x-playnest-visit')!=='1')return json({error:'Forbidden'},403);
    await recordActivity(env.DB,user,Date.now());
    return json({ok:true,uid:user.uid});
  }
  if(url.pathname==='/api/accounts'){
    if(!user.owner)return json({error:'Owner access required.'},403);
    if(request.method!=='GET')return json({error:'Method not allowed'},405);
    const offset=Number(url.searchParams.get('offset')||0);
    if(!Number.isSafeInteger(offset)||offset<0||offset>1000000)return json({error:'Invalid offset'},400);
    const live=url.searchParams.get('live')==='1';
    const now=Date.now();
    const query="SELECT a.email,CASE WHEN a.email='' AND a.full_name IS NULL THEN 'Visitor '||a.rowid ELSE a.full_name END AS name,"+
      'a.first_seen AS firstSeen,a.last_seen AS lastSeen,'+
      'a.user_id = ? AS isSelf'+(live?',a.rowid AS accountNumber,l.videos AS videos':'')+' FROM playnest_accounts a '+
      (live?'LEFT JOIN playnest_live l ON l.user_id=a.user_id AND l.updated_at>? ':'')+
      'ORDER BY a.last_seen DESC, a.user_id LIMIT 101 OFFSET ?';
    const args=live?[user.uid,now-liveLifetime,offset]:[user.uid,offset];
    const select=env.DB.prepare(query).bind(...args);
    const result=live && offset===0?(await env.DB.batch([purgeExpired(env.DB,now),select]))[1]:await select.all();
    const accounts=result.results.slice(0,100);
    if(live)for(const row of accounts)row.videos=row.videos?JSON.parse(row.videos):[];
    return json({accounts,next:result.results.length>100?offset+100:null,now});
  }
  return json({error:'Not found'},404);
}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    const path=url.pathname;
    const user=getChatGPTUser(request,env);
    if(path.startsWith('/api/')){
      try{return await api(request,env,user,url)}
      catch{return json({error:'Account activity is temporarily unavailable.'},503)}
    }
    const head=request.method==='HEAD';
    if(!head && request.method!=='GET')return new Response(null,{status:405,headers:{allow:'GET, HEAD'}});
    if(path==='/download'||path==='/download/'){
      const page=html(assets['/download.html'].body,head);
      page.headers.set('content-security-policy',"default-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'");
      return page;
    }
    if(path==='/install'||path==='/install/')return html(assets['/install.html'].body,head);
    const admin=['/admin','/admin/','/admin.html'].includes(path);
    const library=path==='/library'||path==='/library/';
    // The history check follows normal sign-in and never changes sharing itself.
    const check=url.searchParams.get('check')==='history';
    if(path==='/'&&check&&!user)return Response.redirect(new URL('/signin?check=history',url),303);
    if(path==='/signin'){
      const video=url.searchParams.get('v');
      const next=check?'/?check=history':url.searchParams.get('page')==='library'?'/library'+(videoId.test(video||'')?'?v='+video:''):'/';
      if(user)return Response.redirect(new URL(next,url),303);
      const page=html(loginPage.replaceAll('return_to=%2F"', 'return_to='+encodeURIComponent(next)+'"'),head);
      page.headers.set('content-security-policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
      return page;
    }
    if(admin || library || ['/', '/index.html', '/accounts'].includes(path)){
      const protectedPage=admin||path==='/accounts';
      if(protectedPage&&!user?.owner)return html(adminEntry(Boolean(user)),head,user?403:200);
      let unlocked=false;
      if(user?.owner){
        try{
          unlocked=await isUnlocked(request,env,user);
          if(protectedPage&&!unlocked)return await ownerGate(env,user,head);
        }catch{
          if(protectedPage)return html('<h1>Admin access unavailable</h1><a href="/">Back to player</a>',head,503);
        }
      }
      let recorded=false;
      if(user&&!head){
        try{await recordActivity(env.DB,user,Date.now());recorded=true}catch{}
      }
      const data=encodeURIComponent(JSON.stringify(user?{...user,recorded,unlocked}:null));
      let markup=assets[admin?'/admin.html':library?'/library.html':'/index.html'].body.replace('__PLAYNEST_ACCOUNT__',data);
      if(library&&!unlocked)markup=markup.replace(/<!-- manage -->[\s\S]*?<!-- end manage -->/g,'');
      if(user&&!admin)markup=markup.replace('<!-- sharing choices -->',assets['/sharing.html'].body.replace('<!-- sharing options -->',sharingOptions));
      if(!user){
        // No directory, account controls, sharing scripts or sign-out link on guest pages.
        markup=markup.replace(/<!-- member -->[\s\S]*?<!-- end member -->/g,'')
          .replace('id="guestSignIn" hidden','id="guestSignIn"');
      }
      const page=html(markup,head);
      if(admin)page.headers.set('content-security-policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
      return page;
    }
    if(path.endsWith('.html'))return new Response('Not found',{status:404,headers:privateHeaders});
    const file=Object.hasOwn(assets,path)?assets[path]:null;
    if(!file)return new Response('Not found',{status:404,headers:privateHeaders});
    const body=head?null:(file.binary?Uint8Array.from(atob(file.body),c=>c.charCodeAt(0)):file.body);
    if(path==='/PlayMatrix-Portable.zip'){
      return new Response(body,{headers:{
        'content-type':file.type,'content-disposition':'attachment; filename="PlayMatrix-Portable.zip"',
        'x-content-type-options':'nosniff','cache-control':'public, max-age=600',
        'content-length':String(body?.byteLength??atob(file.body).length)
      }});
    }
    if(path==='/assets/playback-test.mp4'||path==='/assets/scenes.mp4'){
      const size=body?.byteLength??atob(file.body).length;
      const headers={'content-type':'video/mp4','accept-ranges':'bytes','cache-control':'public, max-age=3600','content-length':String(size)};
      const range=!head&&request.headers.get('range');
      if(range){
        const part=byteRange(range,size);
        if(!part)return new Response(null,{status:416,headers:{'content-range':'bytes */'+size}});
        const {start,end}=part;
        headers['content-range']='bytes '+start+'-'+end+'/'+size;
        headers['content-length']=String(end-start+1);
        return new Response(body.slice(start,end+1),{status:206,headers});
      }
      return new Response(body,{headers});
    }
    return new Response(body,{headers:{
      'content-type':file.type,'x-content-type-options':'nosniff',
      'cache-control':file.binary?'private, max-age=86400':'private, no-cache'
    }});
  }
};
