'use strict';

(function liveActivity(){
  if(!activeAccount || !window.crypto?.randomUUID)return;
  const session=window.crypto.randomUUID();
  const controls=$('liveControls'),button=$('shareActivity'),error=$('liveError');
  const players=new Map();
  let sharing=false,sequence=0,previous='[]',apiLoading=false,closing=false;
  controls.hidden=false;

  function showControls(){
    controls.dataset.sharing=String(sharing);
    $('liveHeading').textContent=sharing?'Sharing live video activity with the owner':'Live video activity is off';
    $('liveDetail').textContent=sharing?
      'The owner can see links and playback status for videos in this tab. Sharing pauses while this tab is hidden. Stop sharing here at any time.':
      'If you share, only the owner can see your current video links and playback status while this tab is visible.';
    button.textContent=sharing?'Stop sharing':'Share activity';
  }
  function visible(){
    return (sharing||window.watchSharing?.enabled()) && !closing && document.visibilityState==='visible' && !$('player').hidden;
  }

  // Only connect the official YouTube API when this viewer enables sharing.
  // The player works normally if the API is unavailable or sharing is off.
  function connect(frame){
    if(players.has(frame))return;
    const item=frameMedia.get(frame);
    if(!item || item.platform!=='YouTube')return;
    if(!window.YT?.Player){
      if(apiLoading)return;
      apiLoading=true;
      window.onYouTubeIframeAPIReady=()=>{apiLoading=false;sync()};
      const script=document.createElement('script');
      script.src='https://www.youtube.com/iframe_api';
      script.onerror=()=>{apiLoading=false;script.remove()};
      document.head.append(script);
      return;
    }
    const entry={status:-1};
    players.set(frame,entry);
    function update(status){
      if(players.get(frame)!==entry)return;
      entry.status=status;
      if(visible())sync();
    }
    try{
      entry.player=new window.YT.Player(frame,{events:{
        onReady:e=>update(e.target.getPlayerState()),
        onStateChange:e=>update(e.data),
        onError:()=>update(0)
      }});
    }catch{players.delete(frame)}
  }
  function collect(){
    const items=new Map();
    for(const frame of $('viewing').querySelectorAll('iframe.playerFrame')){
      let item=frameMedia.get(frame);
      if(!item)continue;
      connect(frame);
      const entry=players.get(frame);
      if(entry?.status===0)continue;
      // A suggested video can replace the original inside the same iframe.
      try{
        const actual=Media.parse(entry?.player?.getVideoUrl?.());
        if(actual?.platform==='YouTube'&&actual.id!==item.id)item=actual;
      }catch{}
      const state=entry?.status===1?'playing':entry?.status===2?'paused':'open';
      const title=item.renamed?'':item.title||'';
      const current=items.get(item.key);
      if(!current||state==='playing'||(state==='paused'&&current.state==='open')){
        items.set(item.key,{kind:item.kind,id:item.id,state,title});
      }
    }
    return [...items.values()].slice(0,4);
  }
  async function sync(pulse=false){
    for(const [frame,entry] of players)if(!frame.isConnected){
      players.delete(frame);
      try{entry.player?.destroy()}catch{}
    }
    const active=visible()?collect():[];
    window.watchSharing?.playing(active);
    const items=sharing?active:[];
    const next=JSON.stringify(items);
    if(previous===next && (!pulse||!items.length))return;
    previous=next;
    const seq=++sequence;
    try{
      const response=await fetch('/api/live',{
        method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',keepalive:true,
        headers:{'Content-Type':'application/json','X-PlayMatrix-Live':'1'},
        body:JSON.stringify({uid:activeAccount.uid,session,sequence:seq,items})
      });
      if(seq!==sequence)return;
      if(response.status===401||response.status===403){
        sharing=false;showControls();location.reload();return;
      }
      if(!response.ok)throw Error('Unavailable');
      error.hidden=true;
    }catch{
      if(seq!==sequence)return;
      previous=null;
      error.textContent=items.length?'Can’t update video activity. Retrying soon.':
        'Couldn’t confirm removal. Your last update expires in 45 seconds.';
      error.hidden=false;
    }
  }

  button.onclick=()=>{
    sharing=!sharing;
    window.sharingDefaults?.save({live:sharing});
    showControls();
    sync();
  };
  new MutationObserver(()=>sync()).observe($('viewing'),{childList:true,subtree:true});
  document.addEventListener('playmatrix-preferences',()=>{
    const consent=window.sharingDefaults.get().live;
    if(consent===sharing)return;
    sharing=consent;
    showControls();
    sync();
  });
  document.addEventListener('playmatrix-history',()=>sync());
  document.addEventListener('visibilitychange',()=>sync());
  window.addEventListener('pagehide',()=>{closing=true;sync()});
  window.setInterval(()=>sync(true),15000);
  showControls();
})();
