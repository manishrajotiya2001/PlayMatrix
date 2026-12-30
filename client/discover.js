'use strict';
// Shared matching rules for the browser catalog and public channel feeds.
const Discovery=(()=>{
  function isQuery(value){
    const q=String(value).trim();
    return /[\p{L}\p{N}]/u.test(q)&&!/[\r\n@\\/=?&#]|(?:^|\s)[\w+.-]+:|\.[\p{L}\p{N}]{2,}(?:\s|$|[.:])/iu.test(q);
  }
  function words(text){
    return String(text).normalize('NFKC').toLowerCase()
      .replace(/ਪੰਜਾਬੀ|ਪੰਜਾਬ|पंजाबी|panjabi|punjab(?!i)/gu,'punjabi')
      .replace(/ਗਾਣੇ|ਗੀਤ|ਗਾਣਾ|गाने|गाना|\b(?:songs?|gana|gaana|gaane|gane|geet|sangeet)\b/gu,'music')
      .replace(/हिन्दी|हिंदी/gu,'hindi')
      .replace(/ਨਵੇਂ|ਨਵਾਂ|नए|नया|\b(?:nava|nave|latest|recent|newest|trending)\b/gu,'new')
      .replace(/\bvideos\b/g,'video').replace(/\bhighlights\b/g,'highlight')
      .split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  }
  function terms(q){
    const tokens=words(q).filter(w=>!['youtube','video','official','full','on','the','a','in','hd','play'].includes(w));
    return tokens.filter(w=>w!=='new');
  }
  function matches(q,item){
    const query=terms(q);
    if(item.date&&words(q).includes('new')&&!query.some(t=>/^\d{4}$/.test(t))){
      const published=Date.parse(item.date);
      if(Number.isFinite(published)&&published<Date.now()-365*86400000)return false;
    }
    const haystack=words([item.title,item.creator,item.heading,item.platform,item.tags,item.date?.slice(0,4)].filter(Boolean).join(' '));
    return query.length?query.every(t=>haystack.some(w=>w===t||(t.length>=3&&w.startsWith(t)))):words(q).some(w=>['new','youtube','video'].includes(w));
  }
  // Public music videos also available when a channel feed is unavailable.
  const music=[
    ['78iVnV4HU9Y','Straight Up · Karan Aujla','Karan Aujla','2026-12-16'],
    ['214_iL5BQrI','Luxury · Cheema Y & Gur Sidhu','Brown Town Music','2026-12-11'],
    ['FPY2L-ImlOw','Leeran · Labh Heera','Hot Shot Music','2026-12-11'],
    ['HuDVJ7HvXsY','Taama Jaama · Gippy Grewal','Humble Music','2026-12-10'],
    ['BJHv1xDrkHU','December · Rana Brass','Brass Plosive Studios','2026-12-06'],
    ['qA_doR1lYe8','2 Peg · Gulab Sidhu','Saregama Punjabi','2026-11-24'],
    ['1rwq13M0zEw','Tareef · Surjit Bhullar & Sudesh Kumari','Motivate Music','2026-10-16'],
    ['qdc1zBwULv8','Top Bande · Hunar Sidhu','T-Series Apna Punjab','2026-10-15'],
    ['-JX0Iqil3T8','Soho · Veer Sandhu','T-Series Apna Punjab','2026-10-01'],
    ['vbloSP2EF9Q','Pyar · Diljit Dosanjh','Speed Records','2026-08-06'],
    ['4tywp83zkmk','Cheques · Shubh','Shubh','2023-07-21'],
    ['GauAxW3x2l4','Bloodlust · Sidhu Moose Wala','Sidhu Moose Wala','2022-04-25'],
    ['pIcaB6MsmdA','Ek Naya Dil · MYNK','T-Series','2026-12-15','Hindi Bollywood'],
    ['2Ci018ZZ8M4','Humdum Mere · Garvit-Priyansh','T-Series','2026-10-13','Hindi Bollywood']
  ].map(([id,title,creator,date,genre='Punjabi'])=>({id,title,creator,date,tags:genre+' music'}));
  return {isQuery,terms,matches,music};
})();
if(typeof module!=='undefined')module.exports=Discovery;
