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
  const {target,entry,overwrite,RF}=require('./fsa-v3-fixture');
  const out=newDir(),build=()=>W.collection(p,id,ac,out,async()=>{});
  await assert.rejects(W.collection(p,id,ac,ac.dir,async()=>{}));
  assert.equal((await build()).written,4);
  assert.equal((await build()).skipped,4);
  const index=F.decode(await F.bytes(out,'main.html',1e6));
  for(const name of index.match(/chat-\w+\.(html|md)/g)){
   const text=F.decode(await F.bytes(out,name,1e6));
   assert(text.includes('Answer A')&&text.includes('asset-'+F.sha(F.encode('abc'))+'.txt'));
  }
  await overwrite(await entry(out,['main.html']),index+' edit');
  await assert.rejects(build(),/Edited/);
  assert.equal(F.decode(await F.bytes(out,'main.html',1e6)),index+' edit');
  const dest=target(newDir());
  for(const format of ['md','html']){
   const project=(revision=base.revision)=>runtime().reconcileReadable(id,ac,dest,format,{title:'QA'},{protectEdits:true,expectedRevision:revision});
   assert.equal((await project()).state,'verified');
   const output=await RF.bind(p,id,ac,dest,format,{title:'QA'});
   const original=await output.read();assert(original.includes('Answer A'));
   assert.equal((await project('invalid')).state,'canonical_changed');
   await overwrite(await entry(dest.dir,output.parts),original+' local');
   assert.equal((await project()).state,'local_review');
   assert.equal(await output.read(),original+' local');
   assert.equal((await p.read(id)).revision,base.revision);
  }
  const cold=await runtime().bind(id,ac);
  const rows=await cold.enumerate('cae.storage.binary');
  assert.equal(rows.length,1);
  assert((await cold.resolve(rows[0].record)).complete);
  const fs=require('node:fs'),path=require('node:path'),folder=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'cae-attachments-'));
  function copy(dir,into){
   for(const [name,x] of dir.children){
    const dest=path.join(into,name);
    if(x.kind==='file')fs.writeFileSync(dest,x.data);
    else{fs.mkdirSync(dest);copy(x,dest);}
   }
  }
  try{
   copy(ac.dir,folder);
   const report=JSON.parse(require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'../tools/vault-v3-reader.js'),'attachments',folder,JSON.stringify(id)],{encoding:'utf8'}));
   assert.equal(report.results.length,1);
   assert.equal(report.results[0].representation,'user_copy');
   assert.equal(report.results[0].bytes,3);
   assert.deepEqual(report.gaps,[]);
  }finally{fs.rmSync(folder,{recursive:true,force:true});}
 }
 console.log('PASS Working Vault late binary, exact placement, cold read, no base mutation');
})().catch(e=>{console.error(e);process.exitCode=1;});
