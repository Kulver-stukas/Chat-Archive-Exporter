'use strict';
const {assert,F,newDir,access,runtime,fixtures}=require('./fsa-v3-fixture');
require('../contracts/provider');
require('../lib/working-vault');
const {fixture,store,reload}=require('./c1-queue-fixture');
const W=global.CAEWorkingVault,provider='chatgpt';
(async()=>{
 const upload={id:'file-123456789012345678901234',name:'input.csv',size:3,mime_type:'text/csv'};
 const capture=opts=>fixtures.captureArchive(provider,{browserScope:true,upload,...opts});
 const record=capture(),id=record.artifact.identity,account=id.workspaceId;
 const dir=newDir(),ac=access(provider,dir),handle=crypto.randomUUID();
 const rootId=(await F.initialize(ac,id)).root_id;
 const {reads}=fixture(provider,ac.writer,[record]);
 await store.bind(handle,dir);
 let jobs=reload();
 const run=async action=>{
  const accepted=await W.run({action,provider,account,tabId:3,handle,rootId,ids:[id.artifactId]});
  await jobs.tick();return store.get(accepted.job);
 };
 const none={verified:0,missing:1,unchecked:0},one={verified:1,missing:0,unchecked:0};
 const first=await run('save');
 assert.equal(first.status,'completed',first.message);
 assert.deepEqual(first.typed_ack.originals,none);assert.match(first.message,/1 missing/);
 const p=await runtime().bind(id,ac),snap=await W.inspect(p,id);
 const {item,resource}=snap.resources[0];
 const check=async()=>{},review=(port=p,revision=snap.revision)=>W.reviewOriginals(port,id,revision,check);
 const put=()=>W.append(p,id,{...item,revision:snap.revision,resourceId:resource.id},
  async r=>({id:r.id,representation:'original',bytes:3,mime:r.mime,base64:'YWJj'}),check);
 await put();
 assert.deepEqual(await review(),one);
 const alter=fn=>({...p,async read(i,r){
  const row=structuredClone(await p.read(i,r));
  if(row.state==='verified')fn(row.record.artifact);
  return row;
 }});
 for(const field of ['sourceId','variantId','providerVersion','providerFile','resourceId','leaf','representation','mime']){
  await assert.rejects(review(alter(d=>{
   if(d.identity.kind==='cae.storage.placement')d.relations.find(x=>x.id==='placement').data[field]='wrong';
  })));
 }
 await assert.rejects(review(alter(d=>{if(d.identity.kind==='cae.storage.binary')d.content.data.base64='YWJk';})),/bytes changed/);
 await assert.rejects(review({...p,resolve:async()=>({complete:false})}));
 await assert.rejects(W.reviewOriginals(p,id,snap.revision,async()=>{throw Error('pause');}),/pause/);
 // Interruption between publication and acknowledgement retains the stage.
 global.CAEWorkingVault={...W,reviewOriginals:async()=>{throw Error('read interrupted');}};
 const failed=await run('selected');
 assert.equal(failed.status,'storage_error',failed.message);assert(failed.typed_pending);
 assert.equal(failed.chat_index,0);assert.equal(failed.typed_receipts.length,0);
 global.CAEWorkingVault=W;
 jobs=reload();await jobs.retry(failed.id,provider,account);await jobs.tick();
 const done=await store.get(failed.id);
 assert.equal(done.status,'completed',done.message);assert.equal(reads.length,2);
 assert.deepEqual(done.typed_receipts[0].originals,one);
 assert.match(jobs.publicState(done).message,/1 verified, 0 missing/);
 assert(!done.message.includes(upload.name));
 for(const k of ['typed_ack','typed_receipts']){
  const bad=structuredClone(done);
  (k==='typed_ack'?bad.typed_ack:bad.typed_receipts[0]).originals.missing=-1;
  assert(!store.validTypedBatch(bad));
 }
 const older=structuredClone(done);
 delete older.typed_ack.originals;delete older.typed_receipts[0].originals;
 assert(store.validTypedBatch(older));
 const next=await p.publish(capture({append:true}),{expectedRevision:snap.revision});
 assert.deepEqual(await review(p,next.revision),none);
 assert.deepEqual(await review(),one);
 const large=await p.publish(capture({append:true,upload:{...upload,size:16777217},updatedAt:'2026-12-23T10:00:00Z'}),{expectedRevision:next.revision});
 assert.deepEqual(await review(p,large.revision),{verified:0,missing:0,unchecked:1});
 console.log('PASS C1 direct original, scoped receipt, no implicit acquisition, recovery, old jobs, revision isolation and size guard');
})().catch(e=>{console.error(e);process.exitCode=1;});
