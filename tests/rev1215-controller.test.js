'use strict';
const assert=require('node:assert/strict'),runtime=require('../lib/archive-job-runtime');
const {createLibraryEnvironment}=require('./library-job-fixtures');
(async()=>{
 let unfreeze,concurrent=0;const events=[],a={id:'first',active:true},b={id:'later',active:true};
 const gate=new Promise(done=>{unfreeze=done;});
 const controller=runtime.monitorController({load:async()=>[a,b],eligible:x=>x.active,
  run:async row=>{assert.equal(++concurrent,1);events.push(row.id);await gate;concurrent--;},
  settle:async repeat=>events.push(repeat)});
 const before=controller.tick();await new Promise(r=>setImmediate(r));assert(controller.isRunning());
 await controller.tick();b.active=false;unfreeze();await before;
 assert.deepEqual(events,['first',true]);assert(!controller.isRunning());
 const failing=runtime.monitorController({load:async()=>[a],eligible:()=>true,run:async()=>{throw Error('fault');},settle:async()=>events.push('settled')});
 await assert.rejects(failing.tick(),/fault/);assert.equal(events.at(-1),'settled');assert(!failing.isRunning());
 for(const state of ['verified','mismatch','absent','denied']){
  const e=createLibraryEnvironment();e.rootRows=[e.node(1)];await e.start(true);await e.drainLib();
  const c=await e.LS.get(e.account),file=c.prefix+'/_Library/_inventory.json',v=e.box.ChatArchiveVault;
  const loc=await v.lookupFile(e.root,file),body=await loc.handle.getFile(),digest=await v.digestStream(body);
  const receipt={decision:{path:state==='absent'?c.prefix+'/missing':file},bytes:body.size,sha256:state==='mismatch'?'0'.repeat(64):digest,job:{},result:{id:'fixture'}};
  c.job={...c.job,kind:'archive',status:'running',pending_asset:receipt,results:[],archive_index:0};
  await e.LS.put(c);const calls=e.libCalls.length;let ack=0;
  e.box.ChatArchiveLibraryVault.withVault=async(c,fn)=>{
   if(state==='denied')throw Error('No permission');
   return fn({completeSource:async()=>{ack++;}},e.root);
  };
  await e.L.stop(e.account);const saved=await e.LS.get(e.account);
  assert.equal(saved.enabled,false);assert.equal(e.libCalls.length,calls);
  assert.equal(saved.localDrain.state,state==='verified'?'complete':state==='denied'?'blocked':'retained');
  assert.equal(ack,state==='verified'?1:0);assert.equal(!!saved.job.pending_asset,state!=='verified');
 }
 console.log('PASS shared execution fence and Library stop, verified-only settlement without provider requests');
})().catch(e=>{console.error(e);process.exitCode=1;});
