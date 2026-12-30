const assert=require('node:assert/strict');
const m=require('../client/mirrors.js');

function scenario(mode){
  const elem={name:'stage'};
  const log=[];
  const stream={
    getTracks:()=>[video],
    getVideoTracks:()=>[video],
    getAudioTracks:()=>mode==='audio'?[{}]:[]
  };
  const video={
    readyState:'live',stop(){this.readyState='ended';log.push('stop')},
    getSettings(){return {displaySurface:mode==='screen'?'monitor':'browser'}},
    async restrictTo(target){
      if(mode==='wrong tab')throw Error('Not this tab');
      assert.equal(target.elem,elem);
      log.push('restricted');
    },
    async cropTo(target){assert.equal(target.elem,elem);log.push('cropped')}
  };
  const env={
    navigator:{mediaDevices:{async getDisplayMedia(settings){
      assert.equal(settings.audio,false);
      assert.equal(settings.preferCurrentTab,true);
      assert.equal(settings.surfaceSwitching,'exclude');
      if(mode==='cancel')throw Object.assign(new Error('Canceled'),{name:'NotAllowedError'});
      return stream;
    }}},
    BrowserCaptureMediaStreamTrack:{prototype:video},
    RestrictionTarget:{fromElement:async elem=>({elem})},
    CropTarget:{fromElement:async elem=>({elem})}
  };
  if(mode==='crop')delete env.RestrictionTarget;
  return {log,stream,env,elem};
}

(async()=>{
  assert.equal(m.capabilities({}),false);
  for(const mode of ['ok','crop','screen','wrong tab','cancel','audio']){
    const {env,stream,elem,log}=scenario(mode);
    assert(m.capabilities(env));
    if(mode==='ok'||mode==='crop'){
      assert.equal(await m.capture(env,elem),stream);
      assert.deepEqual(log,[mode==='ok'?'restricted':'cropped']);
    }else{
      await assert.rejects(m.capture(env,elem));
      assert.deepEqual(log,mode==='cancel'?[]:['stop']);
    }
  }
  console.log('Mirroring permission, capture scope, cancellation and input checks passed.');
})().catch(error=>{console.error(error);process.exitCode=1});

function layouts(){
  const widths=[300,320,360,390,440,540,650,720,768,900,1060,1160,1182,1280,1480];
  for(const width of widths)for(const count of [2,3,4,5])for(const portrait of [true,false]){
    const plan=m.plan(width,count,portrait);
    const {w,h,stepX,stepY,layers,columns,rows}=plan;
    assert(columns*stepX-plan.gap<=width);
    assert(w>=200 && h>=200);
    assert(layers.length<=3);
    assert(columns*rows>=count && columns*(rows-1)<count);
    // Simulate each pair of reflections on the four corners of the video.
    for(const [x0,y0] of [[1,45],[w-1,45],[1,h+43],[w-1,h+43]]){
      let pixels=[[x0,y0]];
      for(const layer of layers){
        const flip=([x,y],gap)=>layer.axis==='x'?[-gap-x,y]:[x,-gap-y];
        const flipped=pixels.map(pt=>flip(pt,layer.axis==='x'?layer.x:layer.y));
        const both=[...pixels,...flipped];
        pixels=[...both,...both.map(pt=>flip(pt,0))].filter(([x,y])=>x>=0&&y>=0&&x<layer.afterX&&y<layer.afterY);
      }
      for(let i=0;i<count;i++){
        const left=(i%columns)*stepX,top=Math.floor(i/columns)*stepY;
        assert(pixels.some(([x,y])=>x===left+x0&&y===top+y0));
      }
    }
  }
  console.log('120 layouts checked for pane count, dimensions, spacing and orientation.');
}
layouts();
