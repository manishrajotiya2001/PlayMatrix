// Only canonical, individual media URLs are allowed to reach the embedded players.
const Media = (() => {
  const idPattern = /^[A-Za-z0-9_-]{11}$/;
  const codePattern = /^[A-Za-z0-9_-]{5,24}$/;
  const yt = ['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'];
  const insta = ['instagram.com','www.instagram.com','m.instagram.com','instagr.am','www.instagr.am'];

  function parseTime(text) {
    if (!text) return 0;
    const m = /^(?:(\d{1,4})h)?(?:(\d{1,4})m)?(?:(\d{1,7})s?)?$/i.exec(text);
    return m ? (+m[1] || 0)*3600 + (+m[2] || 0)*60 + (+m[3] || 0) : 0;
  }
  function parse(text) {
    if (typeof text !== 'string') return null;
    text = text.trim();
    if (!text || /[\s\\]/.test(text)) return null;
    let url;
    try {url=new URL(/^https?:\/\//i.test(text) ? text : 'https://'+text)} catch {return null}
    const {hostname,pathname,searchParams:params} = url;
    if (url.username || url.password || url.port) return null;
    const parts = pathname.split('/').filter(Boolean);
    const [path,sub] = parts;
    let id;
    if (yt.includes(hostname)){
      if (path==='watch' && parts.length===1) id=params.get('v');
      else if (['embed','shorts','live','v'].includes(path) && parts.length===2) id=sub;
    } else if (['youtu.be','www.youtu.be'].includes(hostname) && parts.length===1) {
      id=path;
    } else if (insta.includes(hostname)) {
      if (path==='share') return null; // Redirect tokens aren't media shortcodes.
      const types = ['p','reel','reels','tv'];
      if (!types.includes(path) && /^[A-Za-z0-9_.]+$/.test(path) && types.includes(sub)) parts.shift();
      let [kind,code,tail] = parts;
      if (!types.includes(kind) || !code || !codePattern.test(code) || parts.length>3 || (tail && tail!=='embed')) return null;
      kind=kind==='reels'?'reel':kind;
      return {platform:'Instagram',kind,id:code,key:'ig-'+code,url:'https://www.instagram.com/'+kind+'/'+code+'/'};
    }
    if (!id || !idPattern.test(id)) return null;
    const start=parseTime(params.get('t') || params.get('start') || new URLSearchParams(url.hash.slice(1)).get('t'));
    const short=path==='shorts';
    const original=short?'https://www.youtube.com/shorts/'+id:'https://www.youtube.com/watch?v='+id;
    return {platform:'YouTube',kind:short?'shorts':'video',id,start,key:'yt-'+id,
      url:original+(start?(short?'?t=':'&t=')+start+'s':'')};
  }
  function embed(item) {
    if (item.platform==='Instagram') return item.url+'embed/';
    const url=new URL('https://www.youtube.com/embed/'+item.id);
    url.searchParams.set('playsinline','1');
    if(item.start) url.searchParams.set('start',String(item.start));
    return url.href;
  }
  function batch(text) {
    const links=String(text).trim().split(/[\s,]+/).filter(Boolean);
    const items=[],invalid=[],seen=new Set();
    let repeats=0;
    for(const link of links) {
      const item=parse(link);
      if(!item) invalid.push(link);
      else if(seen.has(item.key)) repeats++;
      else {items.push(item);seen.add(item.key)}
    }
    return {items,invalid,repeats};
  }
  return {parse,embed,batch};
})();
if(typeof module!=='undefined') module.exports=Media;
