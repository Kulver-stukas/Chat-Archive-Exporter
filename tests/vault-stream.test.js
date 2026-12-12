'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createEnvironment}=require('./manual-fixtures');
(async()=>{
  const e=createEnvironment(),V=e.box.ChatArchiveVault,account=e.account,project=e.pid;
  let guard=await e.guardedStore(),v=guard.v,prefix=guard.prefix,T=e.box.ChatArchiveVaultTransfer;
  await v.registerContainers(V.storage.containerSpecs([{id:project,name:'Project'}]));
  const folder=await e.containerPath('project',project),sourcePath=folder+'/Sources/bytes.bin',
    cid=e.chat(1).id,textPath=folder+'/Conversation ['+cid+'].md';
  const contents=async p=>Buffer.from(await (await (await V.lookupFile(e.root,p)).handle.getFile()).arrayBuffer());
  const restart=async()=>{await guard.release();e.reload();guard=await e.guardedStore();v=guard.v;T=e.box.ChatArchiveVaultTransfer;assert.equal(guard.prefix,prefix);};
  const source={key:project+':file_123',projectId:project,fileId:'file_123',name:'bytes.bin',category:'uploaded_file',
    sourceModifiedMs:20261109,sourceLocation:'fs',expectedBytes:null,path:sourcePath,localPath:'Sources/bytes.bin'};
  const bytes=crypto.randomBytes(1024*1024+89),sha=crypto.createHash('sha256').update(bytes).digest('hex');
  let started=0,closed=0,served=0,failAfter=-1,wrongTotal=false;
  const transport=()=>({start:async()=>{started++;served=0;return {contentType:'application/octet-stream'};},
    read:async()=>{if(failAfter>=0&&served>=failAfter)throw Object.assign(Error('broken connection'),{code:'SOURCE_NETWORK'});
      if(served>=bytes.length)return {done:true,totalBytes:served+(wrongTotal?1:0)};
      const chunk=bytes.subarray(served,Math.min(served+123457,bytes.length));served+=chunk.length;return {done:false,base64:chunk.toString('base64'),byteLength:chunk.length};},
    close:async()=>{closed++;}});
  const run=(job,extra={})=>T.run([job],{transport:transport(),vault:v,expectedAccountId:account,pause:async()=>{},...extra});
  assert(V.validPath(textPath));for(const p of ['ChatGPT/../../bad.txt','ChatGPT/A/C:/bad.txt','ChatGPT/A/CON.txt'])assert(!V.validPath(p));
  const chatText=(body,updated='2026-11-09T15:03:47.465Z')=>`---\ntitle: "Conversation"\nconversation_id: "${cid}"\nupdated: "${updated}"\n---\n\n${body}`;
  const writeChat=(text,remoteChat)=>v.writeText(textPath,text,{kind:'chats',key:account+'|'+cid,remoteChat});
  assert.equal((await writeChat(chatText('Original'))).status,'saved');
  assert.equal((await contents(textPath)).toString(),chatText('Original'));
  assert.equal((await writeChat(chatText('Original'))).status,'recovered');
  const unordered=await writeChat(chatText('Remote changed'));assert.equal(unordered.code,'REVISION_ORDER_UNVERIFIED');assert.equal((await contents(textPath)).toString(),chatText('Original'));
  const newer=chatText('Remote changed','2026-11-10T15:03:47.465Z');assert.equal((await writeChat(newer)).status,'saved');assert.equal((await contents(textPath)).toString(),newer);
  const priorSnapshot=Object.values((await V.readIndex(e.root,prefix,account)).metadata).find(x=>x.path.includes('/PreservedCoverage/'));assert(priorSnapshot);assert.equal((await contents(priorSnapshot.path)).toString(),chatText('Original'));
  await V.writeFile(e.root,textPath,'Local modified');
  assert.equal((await writeChat(chatText('Server changed'),{reconcile:true})).status,'conflict');
  assert.equal((await contents(textPath)).toString(),'Local modified');
  await restart();assert.equal(Object.keys((await V.readWorkspaceIndex(e.root,prefix,account)).chats).length,1);
  let report=await run(source);assert.equal(report.counts.saved,1);assert.equal(report.results[0].sha256,sha);
  assert.deepEqual(await contents(sourcePath),bytes,'exact bytes persisted');assert.equal(started,1);
  await restart();report=await run(source);assert.equal(report.counts.skipped,1);assert.equal(started,1,'unchanged bytes not fetched');
  assert.equal(report.results[0].sha256,sha);assert.equal(report.results[0].local_path,'Sources/bytes.bin');
  const changed={...source,sourceModifiedMs:20261110};
  // v2 verifies new provider bytes rather than treating any change as a permanent conflict.
  report=await run(changed);assert.equal(report.counts.saved,1);assert.equal(started,2);
  assert.deepEqual(await contents(sourcePath),bytes);assert.equal(v.getSourceIndex(account+'|'+source.key).sha256,sha);
  const edited=Buffer.alloc(bytes.length,0);await V.writeFile(e.root,sourcePath,edited);
  // A failed refresh of an edited original must not replace it or publish a new hash.
  failAfter=100000;report=await run(changed);assert.equal(report.counts.failed,1);
  assert.deepEqual(await contents(sourcePath),edited);assert.equal(v.getSourceIndex(account+'|'+source.key).sha256,sha);
  failAfter=-1;
  const source2={...source,key:project+':file_456',fileId:'file_456'};
  report=await run(source2);assert.equal(report.counts.saved,1);assert(report.results[0].local_path.includes('file_456'));
  assert.deepEqual(await contents(sourcePath),edited,'different ID cannot overwrite the previous file');
  report=await run(changed);assert.equal(report.counts.saved,1);assert.deepEqual(await contents(sourcePath),bytes,'verified provider refresh replaces mismatch');
  const source3={...source,key:project+':file_789',fileId:'file_789',path:folder+'/Sources/failure.bin'};
  failAfter=100000;report=await run(source3);assert.equal(report.counts.failed,1);
  assert.equal(v.getSourceIndex(account+'|'+source3.key),null);assert.equal(await V.lookupFile(e.root,source3.path),null);
  await restart();assert.equal(v.getSourceIndex(account+'|'+source3.key),null);
  failAfter=-1;wrongTotal=true;report=await run(source3);assert.equal(report.counts.failed,1);
  assert.equal(v.getSourceIndex(account+'|'+source3.key),null);assert.equal(await V.lookupFile(e.root,source3.path),null);
  wrongTotal=false;report=await run(source3);assert.equal(report.counts.saved,1);assert.deepEqual(await contents(source3.path),bytes);
  const otherPath=folder+'/_project.md';await V.writeFile(e.root,otherPath,'Human-authored file');
  const r=await v.writeText(otherPath,'Generated',{kind:'metadata',key:account+'|'+otherPath,protectLocal:true});
  assert.equal(r.status,'conflict');assert.equal((await contents(otherPath)).toString(),'Human-authored file');
  report=await run(source3,{cancelled:()=>true});assert.equal(report.counts.cancelled,1);assert.deepEqual(await contents(source3.path),bytes);
  const source4={...source3,key:project+':file_999',fileId:'file_999',path:folder+'/Sources/cancel.bin'};
  served=0;const beforeCancel=started;
  report=await run(source4,{cancelled:()=>served>100000});
  assert.equal(started,beforeCancel+1);assert(served>100000,'cancel after a real chunk');
  assert.equal(v.getSourceIndex(account+'|'+source4.key),null);
  assert.equal(report.counts.cancelled,1);assert.equal(await V.lookupFile(e.root,source4.path),null);
  await assert.rejects(v.decideSource({...source,path:'ChatGPT/Other/Sources/out.bin'},account),/workspace/i);
  await assert.rejects(v.decideSource(source,'different-workspace'),/workspace/i);
  await guard.release();const tx=await V.inspectTransactions(e.root,account);assert.equal(tx.counts.unresolved,0);assert.equal(tx.counts.invalid,0);assert.equal(closed,started,'each started transfer closes');
  console.log('PASS: v2 byte streaming, durable dedupe, revision refresh, failed replacement and identity safety, exact hash, count mismatch, cancellation, guarded receipts');
})().catch(e=>{console.error(e);process.exitCode=1;});
