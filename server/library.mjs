// Public viewing, with publishing and deletion restricted to the unlocked owner.
const videoId=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const maxVideoBytes=90*1024*1024;
const objectKey=id=>'library/'+id;
const dayMs=86400000;
const historyWindow=7*dayMs;
const trimLabel=text=>String(text||'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,140);
async function findVideo(db,id){
  return (await db.prepare('SELECT * FROM playmatrix_videos WHERE id=?').bind(id).all()).results[0];
}
async function uploadVideo(request,env){
  const bytes=Number(request.headers.get('content-length'));
  const mime=request.headers.get('content-type');
  if(!['video/mp4','video/webm'].includes(mime))return json({error:'Select an MP4 or WebM video.'},415);
  if(!request.body||!Number.isSafeInteger(bytes)||bytes<12||bytes>maxVideoBytes)
    return json({error:'Select a video up to 90 MB.'},413);
  let title;
  try{title=trimLabel(decodeURIComponent(request.headers.get('x-video-title')||''))}catch{}
  if(!title)return json({error:'Enter a video title.'},400);
  const id=crypto.randomUUID(),key=objectKey(id),published=Date.now();
  // The body streams to storage. No library listing or playback until verified.
  await env.BUCKET.put(key,request.body,{httpMetadata:{contentType:mime}});
  try{
    const sample=await env.BUCKET.get(key,{range:{offset:0,length:12}});
    const head=new Uint8Array(await sample.arrayBuffer());
    const valid=mime==='video/mp4'?String.fromCharCode(...head.slice(4,8))==='ftyp':
      head[0]===0x1a&&head[1]===0x45&&head[2]===0xdf&&head[3]===0xa3;
    if(!valid){
      await env.BUCKET.delete(key);
      return json({error:'The file does not match its video format.'},415);
    }
    await env.DB.prepare('INSERT INTO playmatrix_videos (id,title,mime,bytes,published) VALUES (?,?,?,?,?)')
      .bind(id,title,mime,bytes,published).run();
  }catch(e){await env.BUCKET.delete(key);throw e}
  return json({video:{id,title,mime,bytes,published}},201);
}
function byteRange(range,bytes){
  let start=0,end=bytes-1;
  if(range){
    const match=/^bytes=(\d*)-(\d*)$/i.exec(range);
    if(!match||(!match[1]&&!match[2]))return null;
    if(!match[1])start=Math.max(0,bytes-Number(match[2]));
    else{
      start=Number(match[1]);
      if(match[2])end=Math.min(end,Number(match[2]));
    }
    if(start>end||!Number.isSafeInteger(start)||!Number.isSafeInteger(end))return null;
  }
  return {start,end};
}
async function streamVideo(request,env,id){
  const video=await findVideo(env.DB,id);
  if(!video)return json({error:'Video unavailable.'},404);
  const {bytes,mime}=video;
  const download=new URL(request.url).searchParams.get('download')==='1';
  const ext=mime==='video/webm'?'.webm':'.mp4';
  const name=trimLabel(video.title).replace(/[\\/:*?"<>|]/g,'-').replace(/\.(mp4|webm)$/i,'').replace(/^[. ]+|[. ]+$/g,'')||'PlayMatrix';
  const filename=encodeURIComponent(new TextDecoder().decode(new TextEncoder().encode(name+ext))).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16));
  const headers={...privateHeaders,'content-type':mime,'accept-ranges':'bytes',
    'cross-origin-resource-policy':'same-origin','content-security-policy':"default-src 'none'; sandbox",
    'content-disposition':download?`attachment; filename="PlayMatrix${ext}"; filename*=UTF-8''${filename}`:'inline'};
  const head=request.method==='HEAD';
  const range=!head&&request.headers.get('range');
  const part=byteRange(range,bytes);
  if(!part)return new Response(null,{status:416,headers:{...headers,'content-range':'bytes */'+bytes}});
  const {start,end}=part;
  if(range){
    headers['content-range']='bytes '+start+'-'+end+'/'+bytes;
  }
  const length=end-start+1;
  headers['content-length']=String(length);
  if(head)return new Response(null,{headers});
  const object=await env.BUCKET.get(objectKey(id),{range:{offset:start,length}});
  if(!object)return json({error:'Video unavailable.'},404);
  return new Response(object.body,{headers,status:range?206:200});
}
async function libraryApi(request,env,user,path){
  const base=path==='/api/library';
  const id=path.slice('/api/library/'.length);
  if(!base&&!videoId.test(id))return json({error:'Video unavailable.'},404);
  if(base&&request.method==='GET'){
    const res=await env.DB.prepare('SELECT * FROM playmatrix_videos ORDER BY published DESC,id LIMIT ?').bind(1001).all();
    return json({videos:res.results});
  }
  if(!base&&['HEAD','GET'].includes(request.method))return streamVideo(request,env,id);
  if(!user?.owner||request.headers.get('x-playmatrix-library')!=='1')return json({error:'Owner access required.'},403);
  if(base&&request.method==='POST')return uploadVideo(request,env);
  if(!base&&request.method==='DELETE'){
    await env.BUCKET.delete(objectKey(id));
    await env.DB.batch([
      env.DB.prepare('DELETE FROM playmatrix_videos WHERE id=?').bind(id),
      env.DB.prepare("DELETE FROM playmatrix_history WHERE kind='library' AND video_id=?").bind(id)
    ]);
    return json({ok:true});
  }
  return json({error:'Method not allowed.'},405);
}

// Playback history is separate from both browser history and live presence.
// Store a single latest play per video. Never accept a visitor-selected user ID.
async function historyApi(request,env,user,url){
  const db=env.DB,now=Date.now();
  const purge=db.prepare('DELETE FROM playmatrix_history WHERE played<=?').bind(now-historyWindow);
  if(request.method==='GET'){
    if(!user.owner)return json({error:'Owner access required.'},403);
    const account=Number(url.searchParams.get('account'));
    if(!Number.isSafeInteger(account)||account<1)return json({error:'Choose an account.'},400);
    const select=db.prepare('SELECT h.video_id AS id,h.kind,h.title,h.played FROM playmatrix_history h '+
      'JOIN playnest_accounts a ON h.user_id=a.user_id WHERE a.rowid=? AND h.played>? ORDER BY h.played DESC,h.video_id LIMIT 100')
      .bind(account,now-historyWindow);
    const [,res]=await db.batch([purge,select]);
    return json({history:res.results.map(row=>({...row,href:row.kind==='library'?'/library?v='+row.id:
      'https://www.youtube.com/'+(row.kind==='shorts'?'shorts/':'watch?v=')+row.id}))});
  }
  if(!['POST','DELETE'].includes(request.method))return json({error:'Method not allowed.'},405);
  if(request.headers.get('x-playmatrix-history')!=='1'||request.headers.get('content-type')!=='application/json')
    return json({error:'Forbidden'},403);
  if(Number(request.headers.get('content-length'))>4096)return json({error:'Request too large.'},413);
  let data;
  try{data=await request.json()}catch{return json({error:'Invalid request.'},400)}
  if(data?.uid!==user.uid)return json({error:'Session changed.'},403);
  if(request.method==='DELETE'){
    await db.prepare('DELETE FROM playmatrix_history WHERE user_id=?').bind(user.uid).run();
    return json({ok:true});
  }
  if(data.consent!==true)return json({error:'Enable sharing first.'},403);
  const {video}=data;
  if(!video||typeof video.id!=='string'||video.state!=='playing')return json({error:'Invalid playback.'},400);
  let title;
  if(video.kind==='library'&&videoId.test(video.id)){
    const file=await findVideo(db,video.id);
    if(!file)return json({error:'Video unavailable.'},404);
    title=file.title;
  }else{
    const valid=sharedVideo(video);
    if(!valid||!['shorts','video'].includes(valid.kind))return json({error:'Invalid playback.'},400);
    title=valid.title;
  }
  const upsert=db.prepare('INSERT INTO playmatrix_history (user_id,kind,video_id,title,played) VALUES (?,?,?,?,?) '+
    'ON CONFLICT(user_id,kind,video_id) DO UPDATE SET played=excluded.played,title=excluded.title WHERE excluded.played>=playmatrix_history.played')
    .bind(user.uid,video.kind,video.id,title,now);
  const trim=db.prepare('DELETE FROM playmatrix_history WHERE user_id=? AND rowid NOT IN '+
    '(SELECT rowid FROM playmatrix_history WHERE user_id=? ORDER BY played DESC,video_id LIMIT 100)').bind(user.uid,user.uid);
  // Confirm the same row the admin report can actually show. A successful
  // playback write alone doesn't guarantee a matching signed-in account.
  const confirm=db.prepare('SELECT h.played FROM playmatrix_history h JOIN playnest_accounts a ON a.user_id=h.user_id '+
    'WHERE h.user_id=? AND h.kind=? AND h.video_id=? AND h.played>=?').bind(user.uid,video.kind,video.id,now);
  const result=await db.batch([purge,upsert,trim,confirm]);
  const saved=result[3].results[0];
  if(!saved)return json({error:'Could not confirm shared play.'},503);
  return json({ok:true,played:saved.played});
}

// Called only after both the hosting identity and owner session checks pass.
// Keep the viewer search out of URLs and send only the current page to the client.
async function sharedHistoryReport(request,db){
  if(request.method!=='POST')return json({error:'Method not allowed.'},405);
  if(request.headers.get('x-playmatrix-admin')!=='1'||request.headers.get('content-type')!=='application/json'||
    (request.headers.has('origin')&&request.headers.get('origin')!==new URL(request.url).origin))return json({error:'Forbidden'},403);
  if(Number(request.headers.get('content-length'))>2048)return json({error:'Query too long.'},413);
  let input;
  try{input=await request.json()}catch{return json({error:'Invalid search.'},400)}
  const {query='',kind='all',offset=0}=input||{};
  if(typeof query!=='string'||query.length>120||!['all','video','shorts','library'].includes(kind)||
     !Number.isSafeInteger(offset)||offset<0||offset>10000000)return json({error:'Invalid search.'},400);
  const stamp=Date.now(),cutoff=stamp-historyWindow,limit=12;
  let scope=' FROM playmatrix_history h JOIN playnest_accounts a ON h.user_id=a.user_id WHERE h.played>?';
  const params=[cutoff];
  if(kind!=='all'){scope+=' AND h.kind=?';params.push(kind)}
  if(query.trim()){
    scope+=" AND instr(lower(coalesce(a.full_name,'')||' '||a.email||' '||h.title||' '||h.video_id),lower(?))>0";
    params.push(query.trim());
  }
  const [,totals,records]=await db.batch([
    db.prepare('DELETE FROM playmatrix_history WHERE played<=?').bind(cutoff),
    db.prepare('SELECT count(*) AS total,count(DISTINCT h.user_id) AS viewers'+scope).bind(...params),
    db.prepare("SELECT a.rowid AS accountNumber,coalesce(nullif(a.full_name,''),nullif(a.email,''),'Visitor '||a.rowid) AS name,"+
      'a.email,h.video_id AS id,h.title,h.kind,h.played'+scope+' ORDER BY h.played DESC,h.rowid DESC LIMIT ? OFFSET ?')
      .bind(...params,limit,offset)
  ]);
  return json({...totals.results[0],now:stamp,limit,items:records.results.map(row=>({...row,
    href:row.kind==='library'?'/library?v='+row.id:'https://www.youtube.com/'+(row.kind==='shorts'?'shorts/':'watch?v=')+row.id
  }))});
}
