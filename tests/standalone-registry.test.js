'use strict';
const {assert,F,access,runtime,newDir,fixtures}=require('./fsa-v3-fixture');
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const rt=runtime(),record=fixtures.captureArchive(provider,{browserScope:true}),id=record.artifact.identity;
  assert.deepEqual(rt.storage.backends(),['vault-v3-fsa']);
  const dir=newDir(),base=access(provider,dir);
  const {storage,physicalRootIdentity,acquireLock,withArtifactGuard}=base.writer;
  // Only the explicitly admitted writer surface may reach the typed backend.
  const scoped={...base,writer:Object.freeze({storage,physicalRootIdentity,acquireLock,withArtifactGuard})};
  await F.initialize(scoped,id);
  await assert.rejects(rt.storage.bind({...id,backend:'vault-v2',access:scoped}),e=>e.code==='STORAGE_UNSUPPORTED');
  const port=await rt.storage.bind({...id,access:scoped});
  const saved=await port.publish(record);assert.equal(saved.status,'saved');
  assert.equal((await port.read(id)).revision,saved.revision);
  console.log('PASS',provider,'single typed backend and limited writer');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
