'use strict';
(function library(){
  const $=id=>document.getElementById(id);
  const account=JSON.parse(decodeURIComponent(document.querySelector('meta[name=playnest-account]').content))||{};
  const canManage=account.owner&&account.unlocked===true;
  const player=$('libraryPlayer'),form=$('publishForm'),file=$('videoFile');
  let current=null,videos=[],valid=true;
  window.PlayMatrixSource={
    uid:account.uid,
    get items(){return videos},
    get selected(){return current}
  };
  try{
    const settings=JSON.parse(localStorage.getItem(account.uid?'playnest-v2:'+account.uid:'playmatrix-guest-v1')||'{}');
    if(settings.theme==='light')document.documentElement.dataset.theme='light';
  }catch{}
  document.querySelectorAll('[data-icon]').forEach(el=>{
    el.innerHTML='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+glyphs[el.dataset.icon]+'</svg>';
  });
  if(account.uid)$('libraryAdmin').hidden=!account.owner;
  else{
    const id=new URLSearchParams(location.search).get('v');
    if(/^[0-9a-f-]{36}$/.test(id||''))$('guestSignIn').href='/signin?page=library&v='+id;
  }
  if(canManage)for(const key of ['startUpload','removeVideo'])$(key).hidden=false;
  if(account.owner&&!canManage)$('libraryAdmin').textContent='Unlock admin';
  if(canManage)$('emptyCopy').textContent='Choose Upload video to share your first video with guests and signed-in viewers.';
  function status(text){
    $('libraryStatus').textContent=text;
    $('libraryStatus').hidden=!text;
  }
  function leave(){
    valid=false;
    player.pause();
    document.body.hidden=true;
    location.reload();
  }
  async function api(path,options={}){
    const res=await fetch(path,{cache:'no-store',credentials:'same-origin',redirect:'error',...options});
    if([401,403].includes(res.status)){leave();throw Error('Sign in again.')}
    const data=await res.json();
    if(!res.ok)throw Error(data.error||'Please try again.');
    return data;
  }
  const itemUrl=id=>'/api/library/'+id;
  function select(item){
    if(current?.id===item.id){
      for(const b of $('videoList').children)b.setAttribute('aria-pressed',String(b.dataset.id===item.id));
      return;
    }
    status('');
    player.pause();
    window.watchSharing.playing([]);
    current=item;
    player.src=itemUrl(item.id);
    $('playingTitle').textContent=item.title;
    player.setAttribute('aria-label',item.title);
    history.replaceState(null,'','/library?v='+item.id);
    for(const b of $('videoList').children)b.setAttribute('aria-pressed',String(b.dataset.id===item.id));
  }
  function render(target){
    $('totalVideos').textContent=videos.length+(videos.length===1?' video':' videos');
    $('libraryScreen').hidden=!videos.length;
    $('libraryEmpty').hidden=Boolean(videos.length);
    const list=$('videoList');
    list.replaceChildren();
    if(!videos.length){
      current=null;player.pause();player.removeAttribute('src');player.load();
      history.replaceState(null,'','/library');return;
    }
    videos.forEach((item,index)=>{
      const b=document.createElement('button');
      b.type='button';b.dataset.id=item.id;
      const number=document.createElement('span');
      number.textContent=String(index+1).padStart(2,'0');
      const text=document.createElement('span');text.textContent=item.title;
      const sub=document.createElement('small');
      sub.textContent=(item.mime==='video/mp4'?'MP4':'WebM')+' · '+(item.bytes/1048576).toFixed(1)+' MB';
      text.append(sub);b.append(number,text);
      b.onclick=()=>select(item);list.append(b);
    });
    const requested=videos.find(row=>row.id===target);
    select(requested||videos[0]);
    if(target&&!requested)status('That video is no longer available. Showing the latest upload.');
  }
  function reportPlayback(){
    const active=valid&&current&&!player.paused&&!player.ended&&player.readyState>=2&&
      (player.readyState>=3||player.currentTime>0)&&document.visibilityState==='visible';
    window.watchSharing.playing(active?[{id:current.id,kind:'library',state:'playing',title:current.title}]:[],current?.id||'');
  }
  for(const name of ['playing','timeupdate','pause','ended'])player.addEventListener(name,reportPlayback);
  document.addEventListener('playmatrix-history',reportPlayback);
  player.addEventListener('error',()=>{
    if(current)status('Playback failed. Refresh the library or try another video. Your browser may not support this format.');
  });
  if(canManage){
    $('startUpload').onclick=()=>{form.hidden=false;$('startUpload').hidden=true;file.focus()};
    function closeForm(){
      form.reset();form.hidden=true;$('startUpload').hidden=!canManage;$('uploadStatus').textContent='';
    }
    $('cancelUpload').onclick=closeForm;
    file.onchange=()=>{
      const video=file.files[0];
      if(video)$('videoTitle').value=video.name.replace(/\.(mp4|webm)$/i,'').slice(0,140);
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(!canManage||$('upload').disabled)return;
      const video=file.files[0],label=$('videoTitle').value.trim();
      const mime=video?.type||(/\.webm$/i.test(video?.name)?'video/webm':/\.mp4$/i.test(video?.name)?'video/mp4':'');
      if(!video||!label||!['video/mp4','video/webm'].includes(mime)||!video.size||video.size>90*1048576){
        $('uploadStatus').textContent='Enter a title and choose an MP4 or WebM video up to 90 MB.';return;
      }
      const inputs=[$('upload'),$('cancelUpload'),file,$('videoTitle'),$('removeVideo')];
      inputs.forEach(x=>x.disabled=true);
      $('uploadStatus').textContent='Uploading… Keep this page open.';
      try{
        const data=await api('/api/library',{method:'POST',body:video,headers:{
          'X-PlayMatrix-Library':'1','Content-Type':mime,'X-Video-Title':encodeURIComponent(label)
        }});
        videos.unshift(data.video);closeForm();render(data.video.id);
        status('Video published to the library.');
      }catch(err){$('uploadStatus').textContent='Upload failed. '+err.message}
      finally{inputs.forEach(x=>x.disabled=false)}
    };
    $('removeVideo').onclick=async()=>{
      if(!canManage||!current||!window.confirm('Delete “'+current.title+'” and its shared history for everyone? This cannot be undone.'))return;
      const id=current.id;
      $('removeVideo').disabled=true;
      try{
        await api(itemUrl(id),{method:'DELETE',headers:{'X-PlayMatrix-Library':'1'}});
        videos=videos.filter(item=>item.id!==id);
        if(current?.id===id)current=null;
        render(current?.id);status('Video removed.');
      }catch(err){status('Couldn’t remove the video. '+err.message)}
      finally{$('removeVideo').disabled=false}
    };
  }
  async function pulse(){
    if(!account.uid)return;
    if(document.visibilityState==='hidden'||!valid)return;
    try{
      const me=await api('/api/seen',{method:'POST',headers:{'X-Playnest-Visit':'1'}});
      if(me.uid!==account.uid){leave();return}
      reportPlayback();
    }catch{status('Couldn’t check your session. Try refreshing the library.')}
  }
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')pulse()});
  window.addEventListener('pageshow',e=>{if(e.persisted)leave()});
  if(account.uid)window.setInterval(pulse,60000);
  status('Loading videos…');
  api('/api/library').then(data=>{
    status('');videos=data.videos;render(new URLSearchParams(location.search).get('v'));
  }).catch(()=>status('Couldn’t load the library. Please refresh to try again.'));
})();
