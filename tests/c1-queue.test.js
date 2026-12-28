'use strict';
const {assert,fixtures,access,runtime,newDir,F,list}=require('./fsa-v3-fixture');
require('../lib/working-vault');
const {fixture,store,reload:restart}=require('./c1-queue-fixture');
function reload(){const manual=restart();manual.selectWorkingQueues();return manual;}
const real=global.CAEVaultV3Runtime;
(async()=>{
 const timer=global.setTimeout;
 // Deterministic worker restarts and ticks. Skip inter-read delays only.
 global.setTimeout=(fn,delay,...args)=>{if(delay>600&&delay<=1400)queueMicrotask(()=>fn(...args));return 1;};
 try{
  for(const provider of ['chatgpt','claude']){
   const records=Array.from({length:3},()=>fixtures.captureArchive(provider,{browserScope:true,cid:crypto.randomUUID()}));
   const identities=records.map(r=>r.artifact.identity),ids=identities.map(i=>i.artifactId),id=identities[0],account=id.workspaceId;
   const dir=newDir(),other=newDir(),ac=access(provider,dir),writer={...ac.writer,
    restoreWorkspaceDirectory:()=>assert.fail('legacy binding'),openStore:()=>assert.fail('v2 store')};
   const {reads,scope}=fixture(provider,writer,records);
   const rootId=(await F.initialize(ac,id)).root_id,handle=crypto.randomUUID();
   await store.bind(handle,dir);
   let jobs=reload();
   const run=(action,data={})=>global.CAEWorkingVault.run({provider,account,tabId:3,handle,rootId,action,...data});
   await assert.rejects(run('selected',{ids:[...ids,ids[0]]}));
   await assert.rejects(run('selected',{ids:Array.from({length:31},()=>crypto.randomUUID())}));
   await assert.rejects(run('selected',{ids,rootId:crypto.randomUUID()}));
   const batch=await run('selected',{ids}),key=batch.job;
   assert.equal(batch.state,'queued');assert.equal(batch.total,3);assert.equal(reads.length,0);
   await assert.rejects(run('selected',{ids}),/Monitor/);
   await store.clearPayload(handle); // panel closed and released its temporary handle
   assert.equal(await store.directory(key),dir);
   assert.equal((await store.retentionCheckpoints()).length,3);
   const accepted=await store.get(key);
   for(const damage of [j=>j.items.reverse(),j=>j.typed_batch.intents.reverse(),j=>j.chat_index++,j=>j.account='other']){
    const clone=structuredClone(accepted);damage(clone);assert(!store.validTypedBatch(clone));
   }
   scope.currentId=ids[2];
   await jobs.tick();
   let row=await store.get(key);
   assert.equal(row.chat_index,1,row.message);assert.equal(row.status,'queued');
   assert.equal(row.typed_receipts.length,1);assert.equal(await store.loadTyped(key),null);
   assert.equal((await store.retentionCheckpoints()).length,2);
   assert.equal((await jobs.inspect(account,provider)).chatsDone,1);
   await jobs.cancel(key,provider,account);await jobs.tick();
   assert.equal((await store.get(key)).status,'typed_paused');
   jobs=reload();await jobs.startup();await jobs.tick();assert.equal(reads.length,1);
   await assert.rejects(jobs.retry(key,provider,'wrong'));
   await jobs.retry(key,provider,account);
   // The second write is durable, but its worker dies before the IDB acknowledgement.
   global.CAEVaultV3Runtime={create:()=>real.create({fault:where=>{if(where==='after_receipt')throw Error('test interruption');}})};
   await jobs.tick();row=await store.get(key);assert.equal(row.status,'storage_error',row.message);
   assert.equal(row.chat_index,1);assert(row.typed_pending);assert.equal(reads.length,2);
   global.CAEVaultV3Runtime=real;
   await store.bind(key,other);jobs=reload();await jobs.retry(key,provider,account);await jobs.tick();
   assert.equal((await store.get(key)).status,'storage_error');assert.deepEqual(await list(other),[]);
   await store.bind(key,dir);await jobs.retry(key,provider,account);await jobs.tick();
   row=await store.get(key);assert.equal(row.chat_index,2,row.message);assert.equal(reads.length,2);
   assert.equal(row.typed_receipts[1].status,'recovered');
   const bad=structuredClone(row);bad.typed_receipts[0].receipt.identity.artifactId=ids[1];assert(!store.validTypedBatch(bad));
   jobs=reload();await jobs.startup();await jobs.tick();
   row=await store.get(key);assert.equal(row.status,'completed',row.message);assert.equal(row.counts.saved,3);
   assert.equal(row.typed_receipts.length,3);assert.equal(await store.directory(key),null);
   assert.equal((await store.retentionCheckpoints()).length,0);
   assert.deepEqual(reads.map(r=>r.id),ids);assert(reads.every(r=>!r.current));
   for(const [n,i] of identities.entries()){
    const read=await (await runtime().bind(i,ac)).read(i);
    assert.equal(read.state,'verified');assert.equal(read.revision,row.typed_receipts[n].receipt.revision);
    assert.equal(read.record.artifact.content.data.active,records[n].artifact.content.data.active);
   }
   await store.bind(handle,dir);
   scope.currentId=ids[0];
   const single=await run('save');await jobs.tick();
   assert.equal((await store.get(single.job)).counts.skipped,1);
   assert.equal(reads.at(-1).current,true);
   console.log('PASS',provider,'batch admission, progress, worker restart, pause, wrong root, receipt recovery, cold readback, Current parity');
  }
 }finally{global.setTimeout=timer;global.CAEVaultV3Runtime=real;}
})().catch(e=>{console.error(e);process.exitCode=1;});
