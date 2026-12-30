'use strict';

// Only the files the person chooses are available to this local preview.
// Keep a single object URL alive at a time, even for a large selection.
(function deviceGallery(){
  const get=id=>document.getElementById(id);
  const dialog=get('deviceGallery'),picker=get('galleryPicker'),body=get('galleryBody');
  const preview=get('galleryPreview'),problem=get('galleryError');
  const choose=get('galleryChoose'),play=get('galleryPlay');
  const previous=get('galleryPrev'),next=get('galleryNext');
  let items=[],index=0,url=null;
  function release(){
    const media=preview.firstElementChild;
    if(media){
      media.onerror=null;
      if(media.pause){media.pause();media.removeAttribute('src');media.load()}
      preview.replaceChildren();
    }
    if(url){URL.revokeObjectURL(url);url=null}
  }
  function reset(){
    release();
    items=[];index=0;picker.value='';
    body.hidden=play.hidden=problem.hidden=true;
    choose.textContent='Choose photos or videos';
    choose.className='primary';
    get('galleryName').textContent=get('galleryPosition').textContent='';
  }
  function error(text){
    problem.hidden=!text;
    problem.textContent=text;
  }
  function show(at){
    if(at<0||at>=items.length)return;
    release();
    index=at;
    const file=items[index],video=Media.isVideoFile(file);
    const media=document.createElement(video?'video':'img');
    const name=file.name||(video?'Video':'Photo');
    if(video){
      media.controls=true;
      media.playsInline=true;
      media.preload='metadata';
      media.setAttribute('aria-label',name);
    }else media.alt=name;
    function failed(){
      if(preview.firstElementChild!==media)return;
      const note=document.createElement('p');
      note.textContent=video?'Preview unavailable. Try Open in player for more playback options.':
        'This photo can’t be displayed here. Try a JPEG or PNG photo.';
      preview.replaceChildren(note);
    }
    media.onerror=failed;
    preview.replaceChildren(media);
    try{url=URL.createObjectURL(file);media.src=url}catch{failed()}
    get('galleryName').textContent=name;
    get('galleryPosition').textContent=(index+1)+' of '+items.length+' · '+(video?'Video':'Photo');
    previous.disabled=index===0;next.disabled=index===items.length-1;
    body.hidden=false;
    play.hidden=!video;
    choose.textContent='Choose again';
    choose.className='secondary';
  }
  get('openGallery').onclick=()=>{
    reset();dialog.showModal();choose.focus();
  };
  function openShortcut(){
    if(location.hash!=='#gallery'||dialog.open)return;
    const review=get('sharingChoice');
    if(review?.open){review.addEventListener('close',openShortcut,{once:true});return}
    history.replaceState(null,'',location.pathname+location.search+'#player');
    get('openGallery').onclick();
  }
  window.addEventListener('hashchange',openShortcut);
  openShortcut();
  get('galleryClose').onclick=()=>dialog.close();
  dialog.onclose=reset;
  window.addEventListener('pagehide',()=>{if(dialog.open)dialog.close();reset()});
  choose.onclick=()=>{
    picker.value='';
    error('');
    try{picker.click()}catch{error('Couldn’t open the picker. Try opening PlayMatrix directly in your browser.')}
  };
  picker.onchange=()=>{
    const selected=Array.from(picker.files||[]);
    picker.value='';
    if(!selected.length)return;
    const supported=selected.filter(f=>Media.isVideoFile(f)||
      (f.size>0&&(/^image\/(jpeg|png|webp|gif|avif|heic|heif|bmp)$/i.test(f.type)||
        (!f.type&&/\.(jpe?g|png|webp|gif|avif|hei[cf]|bmp)$/i.test(f.name)))));
    if(!supported.length){error('Choose a photo or video that this device can open.');return}
    items=supported;
    error(items.length<selected.length?'Skipped unsupported or empty files.':'');
    show(0);
  };
  previous.onclick=()=>show(index-1);
  next.onclick=()=>show(index+1);
  dialog.onkeydown=e=>{
    if(e.target?.tagName==='VIDEO')return;
    if(e.key==='ArrowLeft')previous.onclick();
    if(e.key==='ArrowRight')next.onclick();
  };
  play.onclick=()=>{
    const file=items[index];
    if(!Media.isVideoFile(file))return;
    release();
    dialog.close();
    NativeMedia.openFiles([file]);
  };
})();
