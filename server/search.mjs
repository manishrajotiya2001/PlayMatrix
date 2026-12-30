// Query the full YouTube index only with a configured server key. Otherwise
// use public Atom feeds. Feed requests never contain a visitor's search.
const channels=[
  ['UCcvNYxWXR_5TjVK7cSCdW-g','T-Series Apna Punjab','Punjabi music'],
  ['UCOsyDsO5tIt-VZ1iwjdQmew','Speed Records','Punjabi music'],
  ['UCSdWkYk9pk3DHTXbof_R7XQ','Saregama Punjabi','Punjabi music'],
  ['UC3XBkDeCVXCoCofFgfUZXGw','Karan Aujla','Punjabi music'],
  ['UCZRdNleCgW-BGUJf-bbjzQg','Diljit Dosanjh','Punjabi music'],
  ['UCtGbExCzlwmsyWKpxLnyEww','Shubh','Punjabi music'],
  ['UC9ChdqQRCaZmTCwSJ49tcbw','Sidhu Moose Wala','Punjabi music'],
  ['UCq-Fj5jknLsUf-MWSy4_brA','T-Series','Hindi Bollywood music'],
  ['UCJrDMFOdv1I2k8n9oK_V21w','Tips Official','Hindi Bollywood music'],
  ['UCFFbwnve3yF62-tVXkTyHqg','Zee Music Company','Hindi Bollywood music'],
  ['UCt2JXOLNxqry7B_4rRZME3Q','ICC','sports cricket'],
  ['UCmqfX0S3x0I3uwLkPdpX03w','Star Sports','sports cricket'],
  ['UCt4t-jeY85JegMlZ-E5UWtA','Aaj Tak','Hindi news India'],
  ['UCOhHO2ICt0ti9KAh-QHvttQ','Technical Guruji','tech technology gadgets phones'],
  ['UCpVm7bg6pXKo1Pr6k5kxG9A','National Geographic','nature animals travel documentary'],
  ['UCFDN-w9qkJcuw-t43PJNmqA','4K Scenic Relaxation','nature travel relaxation music']
];
const publicVideoId=/^[a-zA-Z0-9_-]{11}$/;
function plainText(s){
  const entities={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'};
  return trimLabel(String(s||'').replace(/&(amp|quot|lt|gt|apos|#\d{1,7}|#x[a-f\d]{1,6});/gi,(_,name)=>{
    if(name[0]!=='#')return entities[name.toLowerCase()];
    const code=name[1].toLowerCase()==='x'?parseInt(name.slice(2),16):Number(name.slice(1));
    return code<=0x10ffff?String.fromCodePoint(code):'';
  }));
}
async function channelVideos([id,creator,tags]){
  const response=await fetch('https://www.youtube.com/feeds/videos.xml?channel_id='+id,{
    headers:{Accept:'application/atom+xml, application/xml'},signal:AbortSignal.timeout(4000),
    redirect:'error',cf:{cacheEverything:true,cacheTtl:900}
  });
  if(!response.ok)return [];
  const xml=await response.text();
  const results=[];
  for(const [,entry] of xml.slice(0,700000).matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/g)){
    const id=entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
    const title=plainText(entry.match(/<title(?:\s[^>]*)?>([^<]*)<\/title>/)?.[1]);
    const date=entry.match(/<published>(\d{4}-\d\d-\d\d)/)?.[1]||'';
    if(title&&publicVideoId.test(id||''))results.push({id,title,creator,date,tags});
  }
  return results;
}
async function youtubeVideos(query,key){
  const url=new URL('https://youtube.googleapis.com/youtube/v3/search');
  url.search=new URLSearchParams({part:'snippet',type:'video',q:query,videoEmbeddable:'true',
    videoSyndicated:'true',safeSearch:'moderate',maxResults:'24',fields:'items(id/videoId,snippet(title,channelTitle,publishedAt))'});
  const response=await fetch(url,{headers:{'X-Goog-Api-Key':key},redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error('YouTube search unavailable');
  const {items}=await response.json();
  if(!Array.isArray(items))throw Error('Invalid response');
  return items.flatMap(({id,snippet})=>{
    if(!publicVideoId.test(id?.videoId||'')||!snippet?.title)return [];
    return [{id:id.videoId,title:plainText(snippet.title),creator:plainText(snippet.channelTitle),date:String(snippet.publishedAt||'').slice(0,10)}];
  });
}
async function searchVideos(request,env){
  if(request.method!=='POST')return json({error:'Use POST.'},405);
  if(request.headers.get('x-playmatrix-search')!=='1')return json({error:'Invalid request.'},403);
  if(Number(request.headers.get('content-length'))>1500)return json({error:'Search is too long.'},400);
  let q;
  try{q=(await request.json()).q.trim()}catch{}
  if(!q||q.length>120||!Discovery.isQuery(q))return json({error:'Enter a song, artist or topic.'},400);
  if(env.YOUTUBE_API_KEY){
    try{return json({source:'youtube',videos:await youtubeVideos(q,env.YOUTUBE_API_KEY)})}catch{}
  }
  const query=Discovery.terms(q);
  const chosen=channels.map(channel=>{
    const [,name,tags]=channel;
    const score=query.reduce((n,w)=>n+(name.toLowerCase().includes(w)?4:0)+(tags.toLowerCase().includes(w)?1:0),0);
    return {channel,score};
  }).sort((a,b)=>b.score-a.score).filter(row=>row.score>0).slice(0,5);
  const list=chosen.length?chosen.map(row=>row.channel):[channels[0],channels[1],channels[7],channels[10],channels[14]];
  const groups=await Promise.all(list.map(channel=>channelVideos(channel).catch(()=>[])));
  const videos=groups.flat().filter(item=>Discovery.matches(q,item))
    .sort((a,b)=>b.date.localeCompare(a.date)).slice(0,36);
  return json({source:videos.length?'channels':'catalog',videos});
}
