// Hosted owner identity is required on every request, including setup.
// The browser stretches the separate portal password using PBKDF2. Only
// its one-way verifier and a digest of the short-lived cookie go into D1.
const adminLifetime=30*60*1000;
const adminCookie='__Host-playmatrix-admin';
const ownerEncoder=new TextEncoder();
function ownerHex(bytes){
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function newOwnerToken(){
  return ownerHex(crypto.getRandomValues(new Uint8Array(32)));
}
async function ownerDigest(value){
  return ownerHex(await crypto.subtle.digest('SHA-256',ownerEncoder.encode(value)));
}
function adminToken(request){
  const pair=(request.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(adminCookie+'='));
  const token=pair?.slice(adminCookie.length+1);
  return /^[0-9a-f]{64}$/.test(token||'')?token:null;
}
async function isUnlocked(request,env,user){
  if(!user?.owner)return false;
  const token=adminToken(request);
  if(!token)return false;
  const digest=await ownerDigest('session:'+token);
  const result=await env.DB.prepare('SELECT 1 FROM playmatrix_admin_access WHERE singleton=1 AND owner_id=? AND session_digest=? AND expires>?')
    .bind(user.uid,digest,Date.now()).all();
  return Boolean(result.results.length);
}
function sessionResult(token){
  const res=json({ok:true});
  res.headers.set('Set-Cookie',adminCookie+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(token?adminLifetime/1000:0));
  return res;
}
async function ownerGate(env,user,head){
  const {results}=await env.DB.prepare('SELECT owner_id,salt FROM playmatrix_admin_access WHERE singleton=?').bind(1).all();
  const record=results[0];
  if(record&&record.owner_id!==user.uid)return html(adminEntry(true),head,403);
  const setup=!record;
  const salt=setup?newOwnerToken():record.salt;
  const page=assets['/unlock.html'].body
    .replaceAll('__HEADING__',setup?'Create admin password':'Unlock admin portal')
    .replace('__SALT__',salt).replace('__MODE__',setup?'setup':'unlock')
    .replace('__DETAIL__',setup?'You’re signed in as the owner. Choose a separate PlayMatrix admin password with at least 12 characters. Save it in your password manager.':'Enter your PlayMatrix admin password. Access expires after 30 minutes.')
    .replace('__AUTOCOMPLETE__',setup?'new-password':'current-password')
    .replace('__CONFIRM__',setup?'':'hidden').replace('__ACTION__',setup?'Create password and open portal':'Unlock portal');
  const response=html(page,head);
  response.headers.set('content-security-policy',"default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  return response;
}
async function ownerAccess(request,env,user){
  if(!user.owner)return json({error:'Owner access required.'},403);
  if(request.method!=='POST'||request.headers.get('x-playmatrix-admin')!=='1')return json({error:'Forbidden'},403);
  const origin=request.headers.get('origin');
  if(origin&&origin!==new URL(request.url).origin)return json({error:'Forbidden'},403);
  if(request.headers.get('content-type')!=='application/json'||Number(request.headers.get('content-length'))>512)return json({error:'Invalid request.'},400);
  let data;
  try{data=await request.json()}catch{return json({error:'Invalid request.'},400)}
  const db=env.DB;
  if(data?.action==='lock'){
    const token=adminToken(request);
    if(token)await db.prepare('UPDATE playmatrix_admin_access SET session_digest=NULL, expires=0 WHERE singleton=1 AND owner_id=? AND session_digest=?')
      .bind(user.uid,await ownerDigest('session:'+token)).run();
    return sessionResult('');
  }
  const {action,salt,proof}=data||{};
  if(!['setup','unlock'].includes(action)||![salt,proof].every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)))return json({error:'Invalid request.'},400);
  const verifier=await ownerDigest('password:'+salt+':'+proof);
  const now=Date.now(),token=newOwnerToken(),digest=await ownerDigest('session:'+token);
  if(action==='setup'){
    // A second setup request, including a racing one, cannot replace a password.
    const result=await db.prepare('INSERT INTO playmatrix_admin_access (singleton,owner_id,salt,verifier,session_digest,expires) VALUES (1,?,?,?,?,?) ON CONFLICT(singleton) DO NOTHING RETURNING singleton')
      .bind(user.uid,salt,verifier,digest,now+adminLifetime).all();
    if(!result.results.length)return json({error:'A password is already set. Reload and enter it.'},409);
  }else{
    // Limit attempts in the database, including simultaneous requests.
    const accepted=await db.prepare('UPDATE playmatrix_admin_access SET session_digest=?,expires=?,failures=0,retry_after=0 WHERE singleton=1 AND owner_id=? AND salt=? AND verifier=? AND retry_after<=? RETURNING singleton')
      .bind(digest,now+adminLifetime,user.uid,salt,verifier,now).all();
    if(!accepted.results.length){
      const failure=await db.prepare('UPDATE playmatrix_admin_access SET failures=(failures+1)%5, retry_after=CASE WHEN failures>=4 THEN ? ELSE 0 END WHERE singleton=1 AND owner_id=? AND retry_after<=? RETURNING retry_after')
        .bind(now+300000,user.uid,now).all();
      if(!failure.results.length||failure.results[0].retry_after>now)return json({error:'Too many attempts. Try again in five minutes.'},429);
      return json({error:'Incorrect admin password. Try again.'},403);
    }
  }
  return sessionResult(token);
}
