'use strict';
const {assert,A,F,fixtures,access,runtime,newDir,list}=require('./fsa-v3-fixture');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),V=require('../tools/vault-v3-file-backend');
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const first=fixtures.captureArchive(provider,{browserScope:true}),other=fixtures.captureArchive(provider,{browserScope:true,append:true});
  const id=first.artifact.identity,key=A.digest(id),dir=newDir(),ac=access(provider,dir);
  await F.initialize(ac,id);
  const io=await F.opened(id,ac),port=await runtime().bind(id,ac),records=await F.dir(await F.dir(dir,'.cae'),'records');
  const saved=await port.publish(first),a=records.children.get(key);
  records.children.delete(key);
  const second=await port.publish(other),b=records.children.get(key);
  assert.notEqual(saved.revision,second.revision);
  for(const [local,remote,suffix] of [[a,b,' (1)'],[b,a,' (2)']]){
   records.children.set(key,local);records.children.set(key+suffix,remote);
   const before=await list(dir);
   const review=await io.replicaReview(id),read=await port.read(id);
   console.log(provider,suffix,review.state,read.state);
   assert.equal(review.state,'replica_conflict');assert.equal(review.level,'record_directory');
   assert.equal(read.state,'corrupt');
   assert.equal((await port.read(id,saved.revision)).state,'corrupt');
   assert.equal((await port.publish(other)).code,'ARCHIVE_EVIDENCE_MISMATCH');
   assert.deepEqual(await list(dir),before);
   records.children.delete(key);
   assert.equal((await port.read(id)).state,'corrupt');
   records.children.delete(key+suffix);
  }
  records.children.set(key,a);assert.equal((await port.read(id)).revision,saved.revision);
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'cae-replica-'));
  try{
   V.initialize(folder);
   const io=V.opened(folder),base=path.join(folder,'.cae','records',key);
   const text=global.CAECSDArtifact.serialize(first);
   await io.commit({identity:id,text,expectedRevision:null});
   assert.ok(io.read(id).revision);
   fs.cpSync(base,base+' (1)',{recursive:true});
   assert.equal(io.read(id).state,'corrupt');
   assert(!io.enumerate().some(row=>row.state==='verified'));
   assert.equal((await io.commit({identity:id,text,expectedRevision:null})).status,'conflict');
  }finally{fs.rmSync(folder,{recursive:true,force:true});}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
