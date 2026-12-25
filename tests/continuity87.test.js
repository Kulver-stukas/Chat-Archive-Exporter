'use strict';
const {assert,F,newDir,access,runtime,fixtures}=require('./fsa-v3-fixture');
require('../contracts/provider');
require('../lib/working-vault');
(async()=>{
 const record=fixtures.captureArchive('chatgpt',{browserScope:true,upload:{id:'file-123456789012345678901234',name:'sample.svg',size:3,mime_type:'image/svg+xml'}}),id=record.artifact.identity,ac=access('chatgpt',newDir());
 await F.initialize(ac,id);
 const p=await runtime().bind(id,ac),base=await p.publish(record),W=global.CAEWorkingVault;
 const s=await W.inspect(p,id);assert.equal(s.resources.length,1);
 const {resource,item}=s.resources[0];assert.equal(resource.size,3);
 assert.equal(resource.occurrence.messageId,item.sourceId);
 const put=()=>W.append(p,id,{...item,revision:s.revision,resourceId:resource.id},async r=>({id:r.id,representation:'original',bytes:3,mime:r.mime,base64:'YWJj'}),async()=>{});
 assert.equal((await put()).state,'saved');assert.equal((await put()).state,'skipped');
 assert.equal((await p.read(id)).revision,base.revision);

 const changed=fixtures.captureArchive('chatgpt',{browserScope:true,append:true,upload:{id:resource.fileId,name:'sample.svg',size:3,mime_type:'image/svg+xml'}});
 await p.publish(changed,{expectedRevision:base.revision});
 const now=await W.inspect(p,id),out=newDir(),build=()=>W.collection(p,id,ac,out,async()=>{});
 assert.notEqual(now.revision,s.revision);
 const result=await build();assert.equal(result.inherited,1);assert.equal(result.placements,1);
 assert.equal((await build()).written,0);
 function verify(projected){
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
   assert.equal(!!report.results[0].inherited,projected);
   assert.deepEqual(report.gaps,[]);
  }finally{fs.rmSync(folder,{recursive:true,force:true});}
 }
 verify(true);
 const entry=now.resources[0],again=()=>W.append(p,id,{...entry.item,revision:now.revision,resourceId:entry.resource.id},()=>assert.fail('network'),async()=>{});
 assert.equal((await again()).carried,true);assert.equal((await again()).state,'skipped');
 verify(false);
 const different=fixtures.captureArchive('chatgpt',{browserScope:true,append:true,upload:{id:'file-999999999999999999999999',name:'sample.svg',size:3,mime_type:'image/svg+xml'}});
 await p.publish(different,{expectedRevision:now.revision});
 assert.equal((await build()).placements,0);
 console.log('PASS verified ChatGPT continuity and changed file exclusion');
})().catch(e=>{console.error(e);process.exitCode=1;});
