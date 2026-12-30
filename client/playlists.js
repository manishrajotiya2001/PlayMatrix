'use strict';
(function mediaTools(){
  const source=window.PlayMatrixSource;
  if(!source)return;
  const player=typeof source.play==='function';
  const byId=id=>document.getElementById(id);
  const dialog=byId('mediaTools');
  const key=source.uid?'playmatrix-playlists-v1:'+source.uid:'playmatrix-guest-playlists-v1';
  const storageHint=source.uid?'Saved for your account in this browser.':'Guest playlists are saved in this browser.';
  const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
  const files=new Map();
  let lists=[],snapshot=null,body,feedback,job;
  const make=(tag,className='',text='')=>{
    const el=document.createElement(tag);
    el.className=className;
    el.textContent=text;
    return el;
  };
  function button(label,action,style='pmAction',symbol){
    const el=make('button',style,label);
    el.type='button';
    el.onclick=action;
    if(symbol){
      const icon=make('span');
      icon.innerHTML='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+glyphs[symbol]+'</svg>';
      el.prepend(icon);
    }
    return el;
  }
  function small(symbol,label,action){
    const el=button('',action,'round',symbol);
    el.setAttribute('aria-label',label);
    el.title=label;
    return el;
  }
  function link(label,url,external=false){
    const a=make('a','pmAction button',label);
    a.href=url;
    if(external){a.target='_blank';a.rel='noopener noreferrer'}
    return a;
  }
  function row(...children){
    const el=make('div','pmRow');
    el.append(...children);
    return el;
  }
  function info(title,detail){
    const el=make('span','pmInfo');
    el.append(make('strong','',title),make('small','',detail));
    return el;
  }
  function actions(...items){
    const bar=make('div','pmFoot');
    bar.append(...items);
    dialog.append(bar);
  }
  function cancelJob(){
    job?.abort();
    job=null;
  }
  dialog.onclose=()=>{
    if(dialog.open)return;
    cancelJob();dialog.replaceChildren();
    try{read()}catch{}
  };
  function show(title,description,back){
    cancelJob();
    const head=make('div','dialogHead');
    if(back)head.append(small('ChevronLeft','Back',back));
    const h=make('h2','',title);
    h.id='mediaHeading';
    h.tabIndex=-1;
    head.append(h,small('X','Close',()=>dialog.close()));
    body=make('div','pmBody');
    feedback=make('div','pmStatus');
    feedback.setAttribute('role','status');
    dialog.replaceChildren(head,make('p','pmHint',description),body,feedback);
    if(!dialog.open)dialog.showModal();
    h.focus({preventScroll:true});
    dialog.scrollTop=0;
  }
  function message(text,error=false){
    feedback.className=error?'pmStatus pmError':'pmStatus';
    feedback.textContent=text;
  }

  // Store only references. File objects, blob URLs and direct URLs with
  // parameters or fragments never enter persistent storage.
  const fileKey=item=>JSON.stringify([item.name,item.size]);
  function fileFor(entry){
    return files.get(fileKey(entry))||source.items.find(i=>i.file&&fileKey(i.file)===fileKey(entry))?.file;
  }
  function entryFor(item){
    const title=(item.title||item.platform+' · '+item.id).slice(0,160);
    if(item.file){
      const {name,size}=item.file;
      return {type:'file',name,size,title};
    }
    if(!player||item.libraryId)return {type:'library',id:item.libraryId||item.id,title};
    const entry={type:'link',url:item.url,title};
    if(item.native){
      const url=new URL(item.url);
      if(url.search||url.hash)entry.temporary=true;
    }
    return entry;
  }
  function resolve(entry){
    if(entry.type==='file'){
      const file=fileFor(entry);
      return file?{file,title:entry.title}:null;
    }
    if(entry.type==='library'){
      if(!uuid.test(entry.id))return null;
      return {key:'library:'+entry.id,libraryId:entry.id,url:'/api/library/'+entry.id,
        native:true,kind:'video',platform:'Ad-free library',title:entry.title};
    }
    const video=Media.parse(entry.url)||Media.direct(entry.url,true);
    return video?{...video,title:entry.title}:null;
  }
  function valid(entry){
    if(!entry||typeof entry.title!=='string')return false;
    if(entry.type==='file')return typeof entry.name==='string'&&Number.isSafeInteger(entry.size)&&entry.size>0;
    if(entry.type==='library')return typeof entry.id==='string'&&uuid.test(entry.id);
    return entry.type==='link'&&typeof entry.url==='string'&&Boolean(resolve(entry));
  }
  function identity(entry){
    return entry.type==='file'?'file:'+fileKey(entry):resolve(entry)?.key;
  }
  function count(){
    byId('myPlaylists').hidden=!lists.length;
    byId('playlistCount').textContent=String(lists.length);
  }
  function read(){
    const raw=localStorage.getItem(key);
    if(raw===snapshot)return;
    const saved=JSON.parse(raw||'[]');
    if(!Array.isArray(saved))throw Error('Invalid playlists');
    const previous=lists;
    lists=saved.filter(l=>l&&uuid.test(l.id)&&typeof l.name==='string'&&Array.isArray(l.items)).map(l=>{
      const items=l.items.filter(valid);
      // Keep this page's temporary entries when a second tab edits a playlist.
      previous.find(p=>p.id===l.id)?.items.forEach((entry,i)=>{
        if(entry.temporary)items.splice(i,0,entry);
      });
      return {name:l.name,id:l.id,items};
    });
    snapshot=raw;
    count();
  }
  function write(next){
    try{
      if(localStorage.getItem(key)!==snapshot){
        read();
        overview();
        message('Playlists changed in another tab. Please try your edit again.',true);
        return false;
      }
      const raw=JSON.stringify(next.map(l=>({...l,items:l.items.filter(e=>!e.temporary)})));
      localStorage.setItem(key,raw);
      snapshot=raw;
      lists=next;
      count();
      for(const id of files.keys()){
        if(!lists.some(l=>l.items.some(e=>e.type==='file'&&fileKey(e)===id)))files.delete(id);
      }
      return true;
    }catch{
      message('Couldn’t save. Check the storage available to this site.',true);
      return false;
    }
  }
  function update(list){
    return write(lists.some(l=>l.id===list.id)?lists.map(l=>l.id===list.id?list:l):[list,...lists]);
  }
  function selectRow(list,action){
    const el=button('',action,'pmList');
    const n=list.items.length;
    el.append(info(list.name,n+(n===1?' video':' videos')),make('span','pmArrow','›'));
    return el;
  }
  function overview(){
    show('My playlists',lists.length?storageHint:'Create a playlist to save your first group of videos.');
    lists.forEach(l=>body.append(selectRow(l,()=>detail(l))));
    actions(button('Create playlist',()=>edit(),'primary','ListPlus'));
  }
  function edit(list,only,rename=false){
    const adding=Boolean(list)&&!rename;
    const heading=rename?'Rename playlist':adding?'Add to '+list.name:'Create playlist';
    const options=rename?[]:only?[only]:source.items;
    const existing=new Set(list?.items.map(identity));
    const choices=options.map(item=>({item,entry:entryFor(item)})).filter(o=>!existing.has(identity(o.entry)));
    show(heading,storageHint,list?()=>detail(list):undefined);
    const input=make('input','textInput');
    if(!adding){
      input.placeholder='Playlist name';
      input.setAttribute('aria-label','Playlist name');
      input.maxLength=64;
      input.value=list?.name||'';
      body.before(input);
      input.focus();
    }
    const selected=new Set();
    if(choices.length){
      const all=make('input');
      all.type='checkbox';
      const label=make('label','pmAll');
      label.append(all,make('span','','Select all ('+choices.length+')'));
      body.before(label);
      const sync=()=>{
        all.checked=selected.size===choices.length;
        all.indeterminate=selected.size>0&&!all.checked;
      };
      for(const option of choices){
        const {item,entry}=option;
        const checkbox=make('input');
        checkbox.type='checkbox';
        checkbox.checked=Boolean(only||item===source.selected);
        if(checkbox.checked)selected.add(option);
        checkbox.onchange=()=>{
          if(checkbox.checked)selected.add(option);else selected.delete(option);
          sync();
        };
        option.checkbox=checkbox;
        const line=make('label','pmRow');
        const detail=entry.type==='file'?'Device file · Reconnect after refresh':entry.temporary?'Private link · This page only':item.platform||'Ad-free library';
        line.append(checkbox,info(entry.title,detail));
        body.append(line);
      }
      sync();
      all.onchange=()=>{
        choices.forEach(option=>{option.checkbox.checked=all.checked});
        selected.clear();
        if(all.checked)choices.forEach(o=>selected.add(o));
        sync();
      };
      const notes=[];
      if(choices.some(o=>o.entry.type==='file'))notes.push('Only filenames and sizes are saved. Videos stay on your device.');
      if(choices.some(o=>o.entry.temporary))notes.push('Links with private parameters disappear when you leave this page.');
      if(choices.some(o=>o.item.native&&o.entry.type==='link'&&!o.entry.temporary))notes.push('Direct video addresses are saved in this browser.');
      if(notes.length)body.after(make('p','pmNote',notes.join(' ')));
    }else if(!rename){
      body.append(make('p','pmNote',!adding?'You can add videos after creating this playlist.':options.length?'These videos are already in the playlist.':'Open a video first, then add it here.'));
    }
    function saveList(){
      const name=adding?list.name:input.value.trim().slice(0,64);
      if(!name){input.focus();return message('Enter a playlist name.',true)}
      if(lists.some(l=>l.id!==list?.id&&l.name.toLowerCase()===name.toLowerCase()))return message('That name is already in use.',true);
      if(adding&&!selected.size)return message('Choose at least one video.',true);
      const items=[...(list?.items||[])];
      for(const choice of choices){
        const {entry}=choice,id=identity(entry);
        if(selected.has(choice)&&!existing.has(id)){
          existing.add(id);
          items.push(entry);
        }
      }
      const next={name,id:list?.id||crypto.randomUUID(),items};
      if(!update(next))return;
      for(const {item} of selected)if(item.file)files.set(fileKey(item.file),item.file);
      detail(next);
      message(rename?'Playlist renamed.':adding?'Videos added.':'Playlist created.');
    }
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();saveList()}};
    const submit=button(rename?'Save name':adding?'Add videos':'Create playlist',saveList,'primary');
    submit.disabled=adding&&!choices.length;
    actions(button('Cancel',()=>list?detail(list):dialog.close(),'secondary'),submit);
  }
  function reconnect(entry,list){
    const input=make('input');
    input.type='file';
    input.accept='video/*,.mkv,.m4v,.avi,.ts,.m2ts,.wmv,.flv';
    input.onchange=()=>{
      const file=input.files[0];
      if(!file)return;
      if(fileKey(file)!==fileKey(entry))return message('Choose the original file named '+entry.name+'.',true);
      files.set(fileKey(file),file);
      detail(list);
    };
    input.click();
  }
  function detail(list){
    const videos=list.items.map(resolve);
    const missing=videos.filter(v=>!v).length;
    show(list.name,!list.items.length?'No videos yet. Add videos to get started.':
      missing&&player?'Reconnect your device files or play the available videos.':
      player?'Videos open in this order at the front of your tabs.':'Open this playlist in the video player to watch it.',overview);
    function change(items){
      const next={...list,items};
      const top=body.scrollTop;
      if(update(next)){detail(next);body.scrollTop=top}
    }
    list.items.forEach((entry,i)=>{
      const video=videos[i];
      const note=entry.type==='file'?'Device file':entry.temporary?'This page only':video?.platform;
      const line=row(info(entry.title,note));
      if(!video&&player){
        const connect=button('Reconnect',()=>reconnect(entry,list));
        connect.title=entry.name;
        line.append(connect);
      }
      function move(delta){
        const items=list.items.slice();
        items.splice(i,1);
        items.splice(i+delta,0,entry);
        change(items);
      }
      const controls=make('span','pmControls');
      const up=small('ChevronUp','Move up',()=>move(-1)),down=small('ChevronDown','Move down',()=>move(1));
      up.disabled=i===0;
      down.disabled=i===list.items.length-1;
      controls.append(up,down,small('X','Remove from playlist',()=>change(list.items.filter((_,index)=>i!==index))));
      line.append(controls);
      body.append(line);
    });
    const play=button(player?(missing?'Play available':'Play playlist'):'Open in player',()=>{
      if(!player){location.href='/#playlist='+list.id;return}
      dialog.close();
      source.play(videos.filter(Boolean));
    },'primary','Play');
    play.disabled=player?missing===videos.length:!videos.length;
    const remove=small('Trash2','Delete playlist',()=>{
      show('Delete playlist?','“'+list.name+'” will be removed from this browser. Your videos will stay where they are.',()=>detail(list));
      actions(button('Cancel',()=>detail(list),'secondary'),button('Delete playlist',()=>{
        if(write(lists.filter(l=>l.id!==list.id)))overview();
      },'dangerConfirm'));
    });
    actions(remove,small('Pencil','Rename playlist',()=>edit(list,null,true)),button('Add videos',()=>edit(list),'secondary','Plus'),play);
  }

  function access(run){
    try{read()}catch{
      show('Playlists unavailable','Allow storage for this site to save and open playlists.');
      return;
    }
    run();
  }
  byId('myPlaylists').onclick=()=>access(overview);
  byId('createPlaylist').onclick=()=>access(()=>edit());
  window.PlayMatrixLists={add:item=>access(()=>{
    if(!lists.length)return edit(null,item);
    show('Add to playlist',entryFor(item).title);
    for(const list of lists)body.append(selectRow(list,()=>edit(list,item)));
    actions(button('Create playlist',()=>edit(null,item),'primary','ListPlus'));
  })};
  window.addEventListener('storage',e=>{
    if((e.key===key||e.key===null)&&!dialog.open)try{read()}catch{}
  });
  try{read()}catch{}
  if(player&&location.hash.startsWith('#playlist=')){
    const id=location.hash.slice(10);
    history.replaceState(null,'','/#player');
    access(()=>{
      const list=lists.find(l=>l.id===id);
      if(list)detail(list);else overview();
    });
  }

  // Direct sources are fetched in the viewer's browser, without credentials.
  // Buffer only bounded video responses. Large or restricted files can still
  // be opened at the source, without routing anyone's links through a server.
  const videoTypes={
    'video/mp4':'mp4','video/webm':'webm','video/ogg':'ogv','video/quicktime':'mov',
    'video/x-matroska':'mkv','video/x-msvideo':'avi','video/mp2t':'ts','video/mpeg':'mpeg',
    'video/3gpp':'3gp','video/x-m4v':'m4v','video/x-ms-wmv':'wmv','video/x-flv':'flv'
  };
  function downloadName(item,type){
    const name=item.title.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\\/:*?"<>|]/g,'-')
      .replace(/^[. ]+|[. ]+$/g,'').slice(0,120)||'PlayMatrix';
    const ext=videoTypes[type]||'video';
    return name.replace(/\.(mp4|webm|ogv|mov|mkv|avi|ts|mpeg|3gp|m4v|wmv|flv)$/i,'')+'.'+ext;
  }
  async function downloadDirect(item,trigger){
    if(job)return message('Finish the current download first.');
    const controller=new AbortController();
    job=controller;
    const limit=128*1024*1024;
    const original=link('Open original video',item.url,true);
    const status=feedback;
    trigger.disabled=true;
    message('Preparing download…');
    try{
      const res=await fetch(item.url,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
      const type=(res.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
      const size=Number(res.headers.get('content-length'))||0;
      if(!res.ok||!res.body||res.status===206)throw Error();
      let mime=type;
      if(type==='application/octet-stream'||!type){
        const ext=new URL(item.url).pathname.split('.').pop().toLowerCase();
        mime=Object.keys(videoTypes).find(t=>videoTypes[t]===ext);
      }
      if(!Object.hasOwn(videoTypes,mime))throw Error();
      if(size>limit)throw RangeError();
      const reader=res.body.getReader(),parts=[];
      let bytes=0;
      while(true){
        const {value,done}=await reader.read();
        if(done)break;
        bytes+=value.byteLength;
        if(bytes>limit)throw RangeError();
        parts.push(value);
        if(size)status.textContent='Preparing download · '+Math.min(100,Math.floor(bytes/size*100))+'%';
      }
      if(!bytes||controller.signal.aborted)throw Error();
      const url=URL.createObjectURL(new Blob(parts,{type:mime}));
      const a=link('Save video',url);
      a.download=downloadName(item,mime);
      status.textContent='Download requested. If it didn’t start, choose ';
      status.append(a);
      a.click();
      setTimeout(()=>{URL.revokeObjectURL(url);if(a.isConnected)status.textContent='Download requested. Check your browser’s downloads.'},60000);
    }catch(err){
      if(controller.signal.aborted)return;
      controller.abort();
      status.textContent=err instanceof RangeError?'For files over 128 MB, use the original site. ':'This site couldn’t provide a downloadable video. Try its own save option. ';
      status.append(original);
    }finally{
      trigger.disabled=false;
      if(job===controller)job=null;
    }
  }
  byId('downloads').onclick=()=>{
    const items=source.items.slice();
    const selected=items.indexOf(source.selected);
    if(selected>0)items.unshift(items.splice(selected,1)[0]);
    show('Downloads',items.length?'Save videos you own or have permission to download.':'Open a device file or a direct video link to download a copy.');
    for(const item of items){
      const entry=entryFor(item);
      let action,note=item.platform||'Ad-free library';
      if(entry.type==='library'){
        if(source.uid){
          action=link('Download','/api/library/'+entry.id+'?download=1');
          action.download='';
        }else action=link('Sign in to download','/signin?page=library&v='+entry.id);
      }else if(item.file){
        action=link('Save copy',item.url);
        action.download=item.file.name;
      }else if(!item.native){
        note=item.platform+' · Check the original post for download options';
        action=link('Open '+item.platform,item.url,true);
      }else if(item.hls){
        note='HLS stream · No single video file';
        action=make('small','pmUnavailable','Stream only');
      }else{
        action=button('Download',()=>downloadDirect(item,action));
      }
      const line=row(info(entry.title,note),action);
      if(item===source.selected)line.className+=' pmSelected';
      body.append(line);
    }
    if(player)actions(link('Browse ad-free library','/library'));
  };
})();
