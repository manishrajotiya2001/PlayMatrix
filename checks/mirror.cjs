const assert=require('node:assert/strict');
const m=require('../dist/mirrors.js');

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
