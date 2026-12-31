const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const Media=require('../client/media.js');
const read=name=>fs.readFileSync('client/'+name,'utf8');
for(const name of ['index.html','library.html']){
  const html=read(name);
  for(const id of ['downloads','createPlaylist','myPlaylists','playlistCount','mediaTools']){
    assert.equal(html.split('id="'+id+'"').length,2);
  }
  assert(html.indexOf('media.js')<html.indexOf('playlists.js'));
}
const stored=new Map();
function setup({uid='main',items=[],hash='',library=false}={}){
  const nodes={},clicks=[],requests=[],played=[],created=[];
  class El{
    constructor(tag){this.tag=tag;this.children=[];this.value='';this.className='';this.textContent=''}
    setAttribute(k,v){this[k]=v}
    append(...els){for(const el of els){el.parent=this;this.children.push(el)}}
    prepend(el){this.children.unshift(el);el.parent=this}
    replaceChildren(...els){this.children=[];this.append(...els)}
    before(el){this.parent.children.splice(this.parent.children.indexOf(this),0,el);el.parent=this.parent}
    after(el){this.parent.children.splice(this.parent.children.indexOf(this)+1,0,el);el.parent=this.parent}
    focus(){}
    click(){clicks.push(this);return this.onclick?.()}
    close(){this.open=false;this.onclose?.()}
    showModal(){this.open=true}
    tree(){return [this,...this.children.flatMap(el=>el.tree())]}
  }
  const get=id=>nodes[id]??=new El(id);
  const source={uid,items,selected:items.at(-1)};
  if(!library)source.play=videos=>played.push(videos);
  const location={hash};
  const ctx=vm.createContext({console,crypto,URL,URLSearchParams,Blob,AbortController,Media,location,
    history:{replaceState(a,b,path){location.href=path}},
    setTimeout(){},document:{getElementById:get,createElement(tag){const el=new El(tag);created.push(el);return el}},
    localStorage:{getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v)},
    window:{PlayMatrixSource:source,addEventListener(){}},
    fetch:async (url,opts)=>{requests.push({url,opts});return new Response('video data',{headers:{'content-type':'video/mp4'}})}
  });
  vm.runInContext(read('icons.js')+'\n'+read('playlists.js'),ctx);
  const all=()=>get('mediaTools').tree();
  const find=fn=>{const el=all().find(fn);assert(el,String(fn));return el};
  const text=s=>find(el=>el.textContent===s);
  const press=s=>find(el=>el.tag==='button'&&(el.textContent===s||el['aria-label']===s)).click();
  const name=value=>{find(el=>el.placeholder==='Playlist name').value=value};
  const selectAll=()=>{const box=find(el=>el.type==='checkbox');box.checked=true;box.onchange()};
  return {get,all,find,text,press,name,selectAll,ctx,clicks,requests,played,location,source};
}
const key='playmatrix-playlists-v1:main';
const file={name:'My <video>.mp4',size:1000};
const device={url:'blob:local',native:true,platform:'Device file',file,title:file.name};
const direct=Media.direct('https://example.org/rain.mp4');
const signed=Media.direct('https://private.example.org/secret.mp4?key=SECRET');
const yt=Media.parse('https://youtu.be/M7lc1UVf-VE?t=40');
const short=Media.parse('https://www.youtube.com/shorts/aqz-KE-bpKQ');
const hls=Media.direct('https://example.org/stream.m3u8');
const library={id:crypto.randomUUID(),title:'Rain in the city'};
async function main(){
  const a=setup({items:[device,direct,signed,yt,short,hls]});
  a.get('createPlaylist').click();a.press('Create playlist');a.text('Enter a playlist name.');
  a.name('Trips <b>');a.selectAll();a.press('Create playlist');
  a.text('Trips <b>');assert.equal(a.get('playlistCount').textContent,'1');
  assert.equal(JSON.parse(stored.get(key))[0].items.length,5);
  assert.doesNotMatch(stored.get(key),/blob:|SECRET|private.example|secret.mp4/);
  a.press('Move down');a.press('Play playlist');
  assert.equal(a.played[0].length,6);
  assert.equal(a.played[0][0].url,direct.url);
  assert.equal(a.played[0][1].file,file);
  assert.equal(a.played[0][2].url,signed.url);
  assert.equal(a.played[0][3].start,40);
  assert.equal(a.played[0][4].kind,'shorts');
  assert.equal(a.played[0][5].hls,true);

  const old=JSON.parse(stored.get(key));
  old[0].items.push({type:'link',title:'Old reel',url:'https://www.instagram.com/reel/C3XrIkehuO2/'});
  stored.set(key,JSON.stringify(old));
  const b=setup();
  b.get('myPlaylists').click();b.find(el=>el.className==='pmList').click();
  b.press('Reconnect');
  const picker=b.clicks.at(-1);
  picker.files=[{name:'wrong.mkv',size:1}];picker.onchange();b.text('Choose the original file named '+file.name+'.');
  picker.files=[file];picker.onchange();
  b.press('Rename playlist');b.name('Travel');b.press('Save name');b.press('Play playlist');
  assert.equal(b.played[0].length,5);
  assert.equal(b.played[0][1].file,file);
  const c=setup({uid:'other'});
  c.get('myPlaylists').click();
  assert(!c.all().some(el=>el.textContent==='Travel'));
  c.get('createPlaylist').click();c.name('Empty');c.press('Create playlist');
  assert(c.text('Play playlist').disabled);
  c.press('Delete playlist');c.press('Delete playlist');
  assert.equal(c.get('myPlaylists').hidden,true);

  const lib=setup({items:[library],library:true});
  lib.get('myPlaylists').click();lib.find(el=>el.className==='pmList').click();
  lib.press('Add videos');lib.press('Add videos');lib.press('Open in player');
  const fromLibrary=setup({hash:lib.location.href.slice(1)});
  fromLibrary.text('Travel');fromLibrary.press('Play available');
  assert.equal(fromLibrary.played[0].at(-1).url,'/api/library/'+library.id);
  lib.get('downloads').click();
  assert.equal(lib.text('Download').href,'/api/library/'+library.id+'?download=1');
  assert.equal(lib.text('Download').download,'');

  a.get('downloads').click();
  assert.equal(a.text('Open YouTube').href,yt.url);
  assert(!a.all().some(el=>/instagram/i.test(el.textContent+' '+el.href)));
  assert.equal(a.text('Save copy').download,file.name);
  assert.equal(a.text('Save copy').href,device.url);
  a.text('Stream only');assert.equal(a.requests.length,0);
  await a.press('Download');
  assert.equal(a.requests[0].opts.credentials,'omit');
  assert.equal(a.requests[0].opts.referrerPolicy,'no-referrer');
  assert.equal(a.clicks.at(-1).download,'rain.mp4');
  assert.match(a.clicks.at(-1).href,/^blob:/);
  URL.revokeObjectURL(a.clicks.at(-1).href);
  for(const bad of [
    ()=>Promise.reject(Error('CORS')),
    ()=>new Response('<p>blocked</p>',{headers:{'content-type':'text/html'}}),
    ()=>new Response('too large',{headers:{'content-type':'video/mp4','content-length':String(200*1024*1024)}})
  ]){
    a.get('downloads').click();a.ctx.fetch=bad;
    await a.press('Download');
    assert.equal(a.text('Open original video').href,direct.url);
  }
  const edit=setup();
  edit.ctx.window.PlayMatrixLists.add(yt);
  edit.find(el=>el.className==='pmList').click();
  assert(edit.text('Add videos').disabled);
  edit.press('Cancel');edit.press('Remove from playlist');
  assert.equal(JSON.parse(stored.get(key))[0].items.length,5);
  edit.get('createPlaylist').click();edit.name('travel');edit.press('Create playlist');
  edit.text('That name is already in use.');
  edit.name('Another');
  stored.set(key,'[]');
  edit.press('Create playlist');
  edit.text('Playlists changed in another tab. Please try your edit again.');
  assert.equal(stored.get(key),'[]');
  console.log('Playlist controls, privacy, reordering, reconnect, account isolation, library handoff and download success and failure cases passed.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
