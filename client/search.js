'use strict';
(function videoSearch(){
  const panel=$('searchResults'),body=$('searchBody'),list=$('resultList');
  const message=$('resultMessage'),expand=$('expandSearch'),more=$('moreResults');
  let query='',pageSize=8,results=[],remote=[],library=[],controller,opening=false;
  const isQuery=()=>Discovery.isQuery(input.value);
  function changed(){
    const search=!input.value.trim()||isQuery();
    const button=$('searchSubmit');
    button.innerHTML=search?icon('Search')+'Search':icon('Plus')+'<span>Open<span class="wide"> links</span></span>';
    button.setAttribute('aria-label',search?'Search videos':'Open video links');
    $('detected').classList.toggle('searching',search);
    if(search)$('detected').innerHTML=icon('Search');
    if(!opening&&!panel.hidden&&input.value.trim()!==query)close();
  }
  function close(){
    controller?.abort();
    panel.hidden=true;
    list.replaceChildren();
    remote=[];library=[];results=[];query='';
  }
  function youtubeItem(record){
    if(!/^[\w-]{11}$/.test(record?.id||'')||typeof record.title!=='string')return null;
    const parsed=Media.parse('https://www.youtube.com/watch?v='+record.id);
    if(!parsed)return null;
    return {...parsed,title:record.title,creator:record.creator||''};
  }
  function selectResult(item){
    if(item.libraryPage){
      location.href='/library?v='+item.libraryId;
      return;
    }
    if(item.file&&!queue.some(q=>q.key===item.key)){
      message.textContent='This file was closed. Open it again from your device.';
      return;
    }
    opening=true;
    try{
      if(page!=='player')location.hash='player';
      openBatch([item],0,false,true);
    }finally{opening=false}
    body.hidden=true;
    expand.hidden=false;
    expand.focus({preventScroll:true});
    $('stage').scrollIntoView({block:'nearest'});
  }
  function card(item){
    const container=document.createElement('article');
    container.className='resultCard';
    const open=document.createElement('button');
    open.type='button';open.className='openResult';
    open.setAttribute('aria-label','Open '+title(item));
    const art=document.createElement('span');
    art.className='resultArt';
    art.innerHTML=icon('PlayCircle');
    const imageUrl=item.cover?'/assets/'+item.cover+'.webp':item.platform==='YouTube'?'https://i.ytimg.com/vi/'+item.id+'/mqdefault.jpg':null;
    if(imageUrl){
      const img=document.createElement('img');
      img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
      img.onerror=()=>img.remove();
      img.src=imageUrl;
      art.append(img);
    }
    const heading=document.createElement('strong');
    heading.textContent=title(item);
    const source=document.createElement('span');
    source.className='resultSource';
    source.textContent=[item.platform,item.creator].filter(Boolean).join(' · ');
    open.append(art,heading,source);
    open.onclick=()=>selectResult(item);
    container.append(open);
    if(window.PlayMatrixLists){
      const add=document.createElement('button');
      add.type='button';add.className='round resultAdd';
      add.innerHTML=icon('ListPlus');
      add.title='Add to playlist';
      add.setAttribute('aria-label','Add '+title(item)+' to playlist');
      add.onclick=()=>window.PlayMatrixLists.add(item);
      container.append(add);
    }
    return container;
  }
  function renderMore(){
    const start=list.childElementCount;
    list.append(...results.slice(start,pageSize).map(card));
    more.hidden=pageSize>=results.length;
  }
  function render(source){
    const values=new Map();
    function add(item){if(item&&!values.has(item.key))values.set(item.key,item)}
    for(const item of [...queue,...saved,...historyList,...library,...starter]){
      if(Discovery.matches(query,item))add(item);
    }
    remote.map(youtubeItem).forEach(add);
    if(source!=='youtube'||!remote.length){
      Discovery.music.filter(item=>Discovery.matches(query,item)).sort((a,b)=>b.date.localeCompare(a.date)).map(youtubeItem).forEach(add);
    }
    results=[...values.values()];
    list.replaceChildren();
    renderMore();
    const count=results.length;
    const scope=source==='youtube'?'YouTube and PlayMatrix':source==='channels'?'Selected YouTube channels and PlayMatrix':'PlayMatrix catalog and your videos';
    message.textContent=source==='loading'?'Checking for more videos…':
      count?count+(count===1?' match':' matches')+' · '+scope:
      'No matches here. Try another title or choose Search on YouTube.';

  }
  async function request(url,signal,extra={}){
    const response=await fetch(url,{signal,credentials:'same-origin',cache:'no-store',redirect:'error',...extra});
    if(!response.ok)throw Error('Search unavailable');
    return response.json();
  }
  async function find(signal){
    const [online,local]=await Promise.all([
      request('/api/search',signal,{method:'POST',headers:{'Content-Type':'application/json','X-PlayMatrix-Search':'1'},body:JSON.stringify({q:query})}).catch(()=>null),
      request('/api/library',signal).catch(()=>null)
    ]);
    if(signal.aborted)return;
    remote=Array.isArray(online?.videos)?online.videos:[];
    library=(Array.isArray(local?.videos)?local.videos:[]).filter(v=>/^[a-f0-9-]{36}$/.test(v.id)).map(v=>({
      title:v.title,key:'library:'+v.id,libraryId:v.id,libraryPage:true,native:true,platform:'Ad-free library'
    }));
    render(remote.length?online?.source:'catalog');
  }
  function submit(){
    const term=input.value.trim();
    if(term&&!isQuery()){
      close();
      return false;
    }
    if(!term){showError('Enter a song, artist or topic, or paste a video link.');return true}
    if(term.length>120){showError('Use 120 characters or fewer for a search.');return true}
    close();
    showError('');
    if(page!=='player')location.hash='player';
    query=term;
    $('resultHeading').textContent='Results for “'+term+'”';
    $('searchYouTube').href='https://www.youtube.com/results?search_query='+encodeURIComponent(term);
    panel.hidden=false;body.hidden=false;expand.hidden=true;
    pageSize=8;
    render('loading');
    controller=new AbortController();
    find(controller.signal);
    input.blur();
    return true;
  }
  expand.onclick=()=>{
    expand.hidden=true;body.hidden=false;
    input.value=query;inputChanged();
    panel.scrollIntoView({block:'nearest'});
  };
  $('closeSearch').onclick=()=>{
    close();
    input.value='';inputChanged();input.focus();
  };
  more.onclick=()=>{pageSize+=8;renderMore()};
  window.VideoSearch={submit,changed,isQuery};
  changed();
})();
