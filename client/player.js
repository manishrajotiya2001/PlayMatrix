'use strict';

// File handles and signed URLs stay in memory for the current page.
const NativeMedia=(()=>{
  const mounted=new Map();
  let autoNext=true,speed=1,captionTarget=null,stopAfter=null;
  function fileItem(file){
    const url=URL.createObjectURL(file);
    return {key:url,url,title:file.name||'Device video',file,platform:'Device file',native:true,kind:'video'};
  }
  function release(item){
    if(item.file)URL.revokeObjectURL(item.url);
    if(item.subtitle)URL.revokeObjectURL(item.subtitle);
    if(item.converted)URL.revokeObjectURL(item.converted);
    if(item===captionTarget)captionTarget=null;
  }
  function clean(){
    for(const [wrap,slot] of mounted){
      if(wrap.isConnected)continue;
      mounted.delete(wrap);
      slot.disposed=true;
      slot.job?.cancel().catch(()=>{});
      slot.hls?.destroy();
      slot.video.pause();
      slot.video.removeAttribute('src');
      slot.video.load();
    }
  }
  function attachText(video,item){
    video.querySelector('track')?.remove();
    if(!item.subtitle)return;
    const track=document.createElement('track');
    track.kind='subtitles';track.label=item.captionName;track.default=true;
    track.src=item.subtitle;
    track.onerror=()=>notice('Couldn’t load those subtitles. Try a UTF-8 SRT or VTT file.');
    video.append(track);
    if(track.track)track.track.mode='showing';
  }
  function captionText(raw){
    const text=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
    if(/^WEBVTT(?:\s|$)/.test(text)&&text.includes('-->'))return text;
    const stamp=/^(\d{1,2}:\d\d:\d\d),(\d{3})\s*-->\s*(\d{1,2}:\d\d:\d\d),(\d{3}).*$/gm;
    if(!stamp.test(text))throw Error('Invalid captions');
    return 'WEBVTT\n\n'+text.replace(stamp,'$1.$2 --> $3.$4')+'\n';
  }
  async function loadCaptions(item,file){
    if(!item||!file)return;
    if(file.size>5*1024*1024)return notice('Choose an SRT or VTT subtitle file smaller than 5 MB.');
    try{
      const content=captionText(await file.text());
      if(!queue.includes(item))return;
      if(item.subtitle)URL.revokeObjectURL(item.subtitle);
      item.captionName=file.name;
      item.subtitle=URL.createObjectURL(new Blob([content],{type:'text/vtt'}));
      for(const slot of mounted.values())if(slot.item===item)attachText(slot.video,item);
      if(current===item)renderNow();
      notice('Subtitles added. Use the video controls to show or hide them.');
    }catch{notice('Use a UTF-8 SRT or WebVTT subtitle file.')}
  }
  function play(slot){
    if(slot.disposed)return;
    if(slot.waiting){slot.startWhenReady=true;return}
    slot.video.play().catch(err=>{
      if(!slot.disposed&&err.name==='NotAllowedError')notice('Press Play to start this video.');
    });
  }
  function mainSlot(){return [...mounted.values()].find(s=>s.wrap.isConnected&&s.item===current&&!multi)}
  function start(){
    const slot=mainSlot();
    if(slot)play(slot);
  }
  function end(slot){
    const {item}=slot;
    item.position=0;
    if(!autoNext||stopAfter===item.key||slot.disposed||!slot.wrap.isConnected||multi||page!=='player'||current!==item||PlayerMirrors.active())return;
    const next=queue[queue.indexOf(current)+1];
    if(next?.native){select(next,false);start()}
  }
  function message(slot,text,action,handler){
    const box=slot.error;
    box.replaceChildren();
    const p=document.createElement('p');
    p.textContent=text;
    box.append(p);
    if(action){
      const button=document.createElement('button');
      button.className='secondary';button.type='button';button.textContent=action;
      button.onclick=handler;box.append(button);
    }
    box.hidden=false;
  }
  function fail(slot){
    if(slot.disposed||slot.job||slot.preparing)return;
    slot.video.pause();
    const {item,video}=slot;
    if(item.file){
      if(!item.converted&&!item.attempted&&item.file.size<=128*1024*1024){
        message(slot,'This browser can’t play the original file. Try preparing a temporary MP4 on this device.','Try compatibility mode',()=>prepare(slot));
      }else{
        const limit=item.file.size>128*1024*1024?' Compatibility mode is limited to 128 MB.':'';
        message(slot,'This browser can’t play the file.'+limit+' Try an MP4 with H.264 video and AAC audio.','Open another file',()=>$('filePicker').click());
      }
    }else{
      const reason=item.libraryId?'This library video is unavailable. Refresh the library to check whether it is still shared.':
        item.hls?'This stream may be unavailable or may block playback on other sites.':
        video.error?.code===2?'The video connection failed. Check the link and your connection.':
        'Can’t play this link. Use a direct video URL that allows playback here, or open a file from your device.';
      message(slot,reason,'Retry',()=>{slot.error.hidden=true;slot.hls?.destroy();slot.hls=null;load(slot);play(slot)});
    }
  }
  async function prepare(slot){
    if(slot.disposed||slot.preparing)return;
    const {item,video}=slot;
    slot.preparing=true;
    item.attempted=true;
    let input;
    try{
      message(slot,'Checking the file on this device…');
      const lib=await import('/vendor/mediabunny.js');
      if(slot.disposed)return;
      input=new lib.Input({formats:lib.ALL_FORMATS,source:new lib.BlobSource(item.file)});
      const target=new lib.BufferTarget();
      const output=new lib.Output({format:new lib.Mp4OutputFormat(),target});
      const job=await lib.Conversion.init({input,output,tracks:'primary',tags:{},showWarnings:false});
      if(slot.disposed)return;
      if(!job.isValid||!job.utilizedTracks.some(t=>t.type==='video'))throw Error('No compatible video');
      slot.job=job;
      message(slot,'Preparing a temporary MP4…','Cancel',()=>job.cancel().catch(()=>{}));
      job.onProgress=progress=>{
        if(!slot.disposed)slot.error.firstElementChild.textContent='Preparing video · '+Math.round(progress*100)+'%';
      };
      await job.execute();
      if(slot.disposed)return;
      const blob=new Blob([target.buffer],{type:'video/mp4'});
      item.converted=URL.createObjectURL(blob);
      slot.error.hidden=true;
      video.src=item.converted;
      if(job.discardedTracks.some(t=>t.track?.type==='audio'))notice('This audio format couldn’t be included.');
      play(slot);
    }catch{
      if(!slot.disposed){
        if(slot.job?.state==='canceled')item.attempted=false;
        slot.job=null;slot.preparing=false;fail(slot);
      }
    }finally{
      input?.dispose();slot.job=null;slot.preparing=false;
    }
  }
  async function load(slot){
    const {video,item}=slot;
    if(!item.hls||video.canPlayType('application/vnd.apple.mpegurl')){
      video.src=item.converted||item.url;
      return;
    }
    slot.waiting=true;
    try{
      const {default:Hls}=await import('/vendor/hls.js');
      if(slot.disposed)return;
      if(!Hls.isSupported())throw Error('HLS unavailable');
      const hls=new Hls({maxBufferLength:20});
      slot.hls=hls;
      hls.on(Hls.Events.ERROR,(_,data)=>{if(data.fatal)fail(slot)});
      hls.loadSource(item.url);
      hls.attachMedia(video);
      slot.waiting=false;
      if(slot.startWhenReady)play(slot);
    }catch{slot.waiting=false;fail(slot)}
  }
  function frame(item){
    const wrap=document.createElement('div');
    wrap.className='nativeFrame';
    const video=document.createElement('video'),error=document.createElement('div');
    const slot={wrap,item,video,error};
    mounted.set(wrap,slot);
    video.className='deviceVideo';video.controls=true;video.playsInline=true;
    video.preload='metadata';video.defaultPlaybackRate=speed;
    video.setAttribute('aria-label',title(item));
    video.onerror=()=>fail(slot);
    video.onloadedmetadata=()=>{
      if(slot.disposed)return;
      video.playbackRate=speed;
      if(item.position>0&&item.position<video.duration-1)video.currentTime=item.position;
      if(video.videoWidth){
        item.resolution=video.videoWidth+' × '+video.videoHeight;
        if(item===current&&!multi&&$('fileInfo'))$('fileInfo').textContent=description(item);
      }
    };
    video.onloadeddata=()=>{
      if(!slot.disposed&&!video.videoWidth&&!item.hls){video.pause();fail(slot)}
    };
    video.ontimeupdate=()=>{
      if(!slot.disposed&&!video.ended&&Number.isFinite(video.duration)&&video.currentTime>0)item.position=video.currentTime;
    };
    video.onended=()=>end(slot);
    video.onratechange=()=>{
      if(!slot.disposed&&current===item&&!multi&&$('fileSpeed'))$('fileSpeed').value=String(video.playbackRate);
    };
    error.className='fileError';error.setAttribute('role','status');error.hidden=true;
    wrap.append(video,error);
    attachText(video,item);load(slot);
    return wrap;
  }
  function description(item){
    const details=[item.platform];
    if(item.file)details.push(item.file.size>=1048576?(item.file.size/1048576).toFixed(1)+' MB':Math.ceil(item.file.size/1024)+' KB');
    if(item.resolution)details.push(item.resolution);
    details.push('This session only');
    return details.join(' · ');
  }
  function render(box,item){
    box.innerHTML='<div class="nativeTitle"><h1>'+safe(title(item))+'</h1><p id="fileInfo"></p></div>'+
      '<div class="nativeTools"><label>Speed <select id="fileSpeed" aria-label="Playback speed">'+
      [.25,.5,.75,1,1.25,1.5,1.75,2].map(n=>'<option value="'+n+'">'+n+'×</option>').join('')+
      '</select></label><button class="secondary" id="loadCaption" type="button">'+(item.subtitle?'Replace subtitles':'Add subtitles')+'</button>'+
      '<label><input type="checkbox" id="autoNext">Play next</label></div>';
    $('fileInfo').textContent=description(item);
    $('fileSpeed').value=String(speed);
    $('fileSpeed').onchange=e=>{
      speed=Number(e.target.value);
      const slot=mainSlot();
      if(slot)slot.video.playbackRate=speed;
    };
    $('autoNext').checked=autoNext;
    $('autoNext').onchange=e=>autoNext=e.target.checked;
    $('loadCaption').onclick=()=>{captionTarget=item;$('captionPicker').click()};
  }
  function openFiles(files){
    const all=Array.from(files),videos=all.filter(Media.isVideoFile);
    const caption=all.find(f=>/\.(vtt|srt)$/i.test(f.name));
    if(!videos.length){
      if(caption&&current?.native){loadCaptions(current,caption);return}
      return showError('Select a video file. For HLS, paste the HTTPS stream link instead.');
    }
    const items=videos.map(fileItem);
    openBatch(items,0,false,true);
    if(caption)loadCaptions(current,caption);
    if(all.length>videos.length+(caption?1:0))notice('Skipped files that aren’t videos.');
  }
  function init(){
    const picker=$('filePicker'),captions=$('captionPicker');
    if(window.launchQueue?.setConsumer){
      window.launchQueue.setConsumer(async launch=>{
        if(!launch.files?.length)return;
        try{
          const selected=await Promise.all(launch.files.map(handle=>handle.getFile()));
          openFiles(selected);
        }catch{showError('Couldn’t read this video. Use Open files to select it again.')}
      });
    }
    $('openFiles').onclick=()=>picker.click();
    picker.onchange=()=>{if(picker.files?.length)openFiles(picker.files);picker.value=''};
    captions.onchange=()=>{loadCaptions(captionTarget,captions.files?.[0]);captions.value='';captionTarget=null};
    const hasFiles=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
    const hide=()=>{$('dropVideos').hidden=true};
    document.addEventListener('dragover',e=>{
      if(!hasFiles(e))return;
      e.preventDefault();e.dataTransfer.dropEffect='copy';$('dropVideos').hidden=false;
    });
    document.addEventListener('dragleave',e=>{if(!e.relatedTarget)hide()});
    document.addEventListener('drop',e=>{
      if(!hasFiles(e))return;
      e.preventDefault();hide();openFiles(e.dataTransfer.files);
    });
    window.addEventListener('blur',hide);
    if(typeof MutationObserver!=='undefined')new MutationObserver(clean).observe($('viewing'),{childList:true,subtree:true});
    window.addEventListener('pagehide',e=>{if(!e.persisted)queue.forEach(release)});
    function sharingLabel(){
      const live=$('liveControls').dataset.sharing==='true',history=$('sharePlays').checked;
      $('sharingStatus').textContent=live&&history?'Live and history on':live?'Live on':history?'History on':'Sharing off';
      $('sharingStatus').dataset.active=String(Boolean(live||history));
    }
    $('shareActivity').addEventListener?.('click',()=>queueMicrotask(sharingLabel));
    document.addEventListener('playmatrix-history',sharingLabel);
    sharingLabel();
  }
  return {init,frame,render,openFiles,start,release,captionText,fileItem,
    setPlaylistEnd(key){stopAfter=key}};
})();
