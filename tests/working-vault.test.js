'use strict';
const {assert,F,C,capture,newDir,access,runtime,fixtures}=require('./fsa-v3-fixture');
require('../lib/working-vault');
const W=global.CAEWorkingVault;
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const record=fixtures.captureArchive(provider,{browserScope:true}),id=record.artifact.identity,ac=access(provider,newDir());
  await F.initialize(ac,id);
  const p=await runtime().bind(id,ac),base=await p.publish(record);
  const s=await W.inspect(p,id);
  const request={...s.items[0],revision:s.revision};
  const read=async()=>({name:'copy.txt',mime:'text/plain',base64:'YWJj',bytes:3,representation:'user_copy'});
  const put=(o=request,f=read)=>W.append(p,id,o,f,async()=>{});
  assert.equal((await put()).state,'saved');
  assert.equal((await put()).state,'skipped');
  await assert.rejects(put({...request,variantId:'wrong'}));
  await assert.rejects(put({...request,revision:'wrong'}));
  await assert.rejects(put({...request,resourceId:'unverified'}));
  await assert.rejects(put(request,async()=>({...await read(),representation:'original'})));
  assert.equal((await p.read(id)).revision,base.revision);
  assert.equal(C.serialize((await p.read(id)).record),C.serialize(record));
  const cold=await runtime().bind(id,ac);
  const rows=await cold.enumerate('cae.storage.binary');
  assert.equal(rows.length,1);
  assert((await cold.resolve(rows[0].record)).complete);
 }
 console.log('PASS Working Vault late binary, exact placement, cold read, no base mutation');
})().catch(e=>{console.error(e);process.exitCode=1;});
