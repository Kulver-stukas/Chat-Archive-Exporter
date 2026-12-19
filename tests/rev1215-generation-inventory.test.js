'use strict';
const {assert,A,C,R,F,RF,capture,access,target,runtime,newDir,list,entry,overwrite,mutate}=require('./fsa-v3-fixture');
const realRuntime=globalThis.CAEVaultV3Runtime,enc=s=>new TextEncoder().encode(s);
async function finish(id,ac,options={},limit=2000){
 let state,count=0;
 do{state=await (await runtime().bind(id,ac)).generationInventory(options);assert(++count<=limit,'inventory failed to finish');}while(['building','verifying'].includes(state.state));
 assert.equal(state.state,'complete',JSON.stringify(state));assert.equal(state.deletionAuthorized,false);assert.equal(state.targetEvidence,'address_only');return state;
}
async function pages(port,r){
 const out=[];
 for(let i=0;i<r.progress.pages;i++){const p=await port.generationInventoryPage(r.run,i);assert.equal(p.page,i);for(const [row,x] of p.rows.entries())out.push({page:i,row,x});}
 return out;
}
(async()=>{
 // Page fault before manifest, interrupted verification, canonical
 // invalidation, independent namespace and exact local/projection links.
 {
  const dir=newDir(),readable=newDir(),record=capture('chatgpt'),id=record.artifact.identity,ac=access('chatgpt',dir);
  await F.initialize(ac,id);const port=await runtime().bind(id,ac),first=await port.publish(record);
  const next=C.encode(A.make({...record.artifact,providerUpdated:'2030-01-01T00:00:00Z'}));const second=await port.publish(next,{expectedRevision:first.revision});
  assert.equal(second.status,'saved');
  const share={...id,namespace:'share'},sp=await runtime().bind(share,ac);assert.equal((await sp.publish(C.encode(A.make({...record.artifact,identity:share,providerUpdated:record.artifact.revision.providerUpdated})))).status,'saved');
  const interrupted=await realRuntime.create({fault:stage=>{if(stage==='after_generation_page')throw Error('page interrupted');}}).bind(id,ac);
  await assert.rejects(interrupted.generationInventory({maxGenerations:1}),/page interrupted/);
  let state=await port.generationInventory({maxGenerations:1});
  assert.equal(state.state,'building');assert.equal(state.progress.generations,1);assert.equal(state.progress.offset,1);
  await assert.rejects(port.generationInventoryPage(state.run,0),e=>e.code==='V3_INDEX_CHANGED');
  const run=state.run;
  while(state.state==='building')state=await (await runtime().bind(id,ac)).generationInventory({maxGenerations:1});
  assert.equal(state.state,'verifying');assert.equal(state.progress.generations,2);assert.equal(state.progress.verified,0);
  const interrupted2=await realRuntime.create({fault:stage=>{if(stage==='after_generation_verify')throw Error('verify interrupted');}}).bind(id,ac);
  await assert.rejects(interrupted2.generationInventory({maxGenerations:1}),/verify interrupted/);
  state=await finish(id,ac,{maxGenerations:1});assert.equal(state.run,run);assert.equal(state.progress.verified,2);
  let indexed=await pages(port,state);assert.deepEqual(indexed.map(r=>r.x.revision),[first.revision,second.revision]);assert.equal(indexed[0].x.summary.materialSha256,indexed[1].x.summary.materialSha256);
  assert(indexed.every(r=>r.x.identity.namespace===null));assert(!JSON.stringify(indexed).includes('Answer A'));
  const foreign=await finish(share,ac);assert.equal(foreign.progress.generations,1);assert((await pages(sp,foreign)).every(r=>r.x.identity.namespace==='share'));
  // A new managed projection publishes canonical service artifacts, so the
  // prior run is stale, even before an edit changes dialogue material.
  assert.equal((await runtime().reconcileReadable(id,ac,target(readable),'md',{title:'Fixture'})).state,'verified');
  assert.equal((await port.generationInventory()).state,'stale');await assert.rejects(port.generationInventoryPage(run,0),e=>e.code==='V3_INDEX_CHANGED');
  const md=await RF.bind(port,id,ac,target(readable),'md');await overwrite(await entry(readable,md.parts),(await md.read()).replace('Answer A','Local inventory edit'));
  assert.equal((await runtime().reconcileReadable(id,ac,target(readable),'md',{title:'Fixture'})).imported,1);
  state=await port.generationInventory({restart:true,maxGenerations:1});assert.notEqual(state.run,run);
  state=await finish(id,ac,{maxGenerations:2});indexed=await pages(port,state);
  const reviewed=await port.reviewInventory(state.run,'readable_ro');
  assert.equal(reviewed.references,state.progress.references);assert(reviewed.targets>0);
  const references=indexed.flatMap(x=>x.x.summary.references.map((ref,reference)=>({...x,ref,reference})));
  assert(references.some(x=>x.ref.reason==='local_exact_base'));assert(references.some(x=>x.ref.reason==='active_projection_base'&&x.ref.identity.kind===R.SNAPSHOT));
  for(const x of references){const result=await port.verifyGenerationReference(state.run,x.page,x.row,x.reference);assert.equal(result.state,'verified',JSON.stringify(result));assert.equal(result.deletionAuthorized,false);}
  // An external file corruption after completion is not hidden by cached
  // addresses. Re-reading the chosen exact target exposes the corruption.
  const local=references.find(x=>x.ref.reason==='local_exact_base'),body=await entry(dir,['.cae','records',A.digest(id),'payloads',local.ref.revision+'.csd.json']),backup=new Uint8Array(await (await body.getFile()).arrayBuffer());
  await overwrite(body,'corrupt');assert.equal((await port.verifyGenerationReference(state.run,local.page,local.row,local.reference)).state,'corrupt');
  assert.equal((await port.recoverExact(id,local.ref.revision,backup)).status,'recovered');assert.equal((await port.generationInventory()).state,'stale');
  state=await port.generationInventory({restart:true,maxGenerations:1});
  while(state.state==='building')state=await port.generationInventory({maxGenerations:2});
  // Corrupt an already committed evidence page before verification. The
  // manifest cannot certify it, and no page is exposed from the bad run.
  const base=await (await (await dir.getDirectoryHandle('.cae')).getDirectoryHandle('generation-index')).getDirectoryHandle(A.digest({...id,kind:'cae.storage.scope',artifactId:'generation-index'}));
  await overwrite(await entry(base,['pages','0000','00000001.json']),'bad page');
  state=await port.generationInventory();assert.equal(state.state,'blocked');assert.equal(state.code,'V3_INDEX_CORRUPT');
  await assert.rejects(port.generationInventoryPage(state.run,0),e=>e.code==='V3_INDEX_CHANGED');
  state=await port.generationInventory({restart:true,maxGenerations:2});while(state.state==='building')state=await port.generationInventory({maxGenerations:2});
  // Same names but changed canonical historical bytes between passes.
  await overwrite(body,'changed');state=await port.generationInventory();assert.equal(state.state,'blocked');
  await overwrite(body,backup);state=await port.generationInventory({restart:true});state=await finish(id,ac);
  assert.equal((await port.read(id,first.revision)).state,'verified');assert.equal(state.progress.generations,indexed.length);
  // Optional references can be observed even when their targets are not
  // verifiable. Never import a foreign namespace, replace null with a head,
  // synthesize a missing revision, or mistake an opaque type for closure.
  const bin={...id,kind:'cae.storage.binary',artifactId:'optional-reference-fixture'},bytes=enc('X'),content={type:'cae.storage.binary',version:1,data:{base64:'WA==',bytes:1,sha256:globalThis.ChatArchiveHash.hex(bytes)}};
  const edge=(n,identity,revisionId,elementId=null)=>({id:'optional-'+n,type:'cae.conversation.visible_predecessor',version:1,data:{},requiredFor:[],from:null,ownership:'provider',target:{kind:'artifact',identity,revisionId,elementId}});
  const optional=C.encode(A.make({identity:bin,content,coverage:Object.fromEntries(A.dimensions.map(k=>[k,null])),relations:[
   edge(1,share,null),edge(2,id,null),edge(3,id,'f'.repeat(64)),edge(4,id,first.revision,'missing-element'),edge(5,id,first.revision)
  ],extensions:[{id:'unknown',type:'cae.future.optional',version:1,requiredFor:[],ownership:'provider',data:{}}]}));
  assert.equal((await port.publish(optional)).status,'saved');
  assert.equal((await port.generationInventory()).state,'stale');
  await port.generationInventory({restart:true});state=await finish(id,ac);const all=await pages(port,state),optionalRow=all.find(x=>x.x.identity.artifactId===bin.artifactId);
  assert(optionalRow.x.summary.gaps.includes('OPAQUE_SEMANTICS'));assert(optionalRow.x.summary.gaps.includes('REFERENCE_SCOPE'));
  const statuses=[];for(let j=0;j<5;j++)statuses.push((await port.verifyGenerationReference(state.run,optionalRow.page,optionalRow.row,j)).state);
  assert.deepEqual(statuses,['outside_scope','unsealed','missing','selector_mismatch','verified']);
  assert.equal((await port.reviewRetention('mirror')).state,'blocked');
  // For a new staged (but uncommitted) payload, the writer must invalidate
  // the derived run before creating the orphan; restart refuses its scan.
  const failed=await realRuntime.create({fault:where=>{if(where==='after_payload')throw Error('orphan staged');}}).bind(id,ac);
  const head=await port.read(id);await assert.rejects(failed.publish(C.editTitle(head.record,'orphan',()=>true),{expectedRevision:head.revision}),/orphan staged/);
  assert.equal((await port.generationInventory()).state,'stale');
  const orphan=await port.generationInventory({restart:true});assert.equal(orphan.state,'blocked');assert.equal(orphan.code,'V3_UNRESOLVED');
  const canonicalFiles=(await list(dir)).filter(p=>p.startsWith('.cae/records/'));
  assert(canonicalFiles.length>=state.progress.generations*2);
  console.log('PASS durable generation pages, partial-chain resume, page and verification fault recovery, exact references, scope and canonical invalidation.');
 }
 // Genuine canonical synthetic CSD bytes, not a receipt-only fixture.
 // The default crosses both previous aggregate review bounds. Scale is
 // independent of browser/cloud I/O; CI exercises native OPFS separately.
 {
  const count=Number(process.env.CAE_GENERATION_SCALE||5000),dir=newDir(),id=capture('chatgpt').artifact.identity,ac=access('chatgpt',dir);
  const marker=await F.initialize(ac,id),records=await (await dir.getDirectoryHandle('.cae')).getDirectoryHandle('records');
  const blob=enc('Z'.repeat(count>10000?64:6144)),base64=Buffer.from(blob).toString('base64'),digest=globalThis.ChatArchiveHash.hex(blob),coverage=Object.fromEntries(A.dimensions.map(k=>[k,null]));
  let totalBytes=0;
  for(let i=0;i<count+13;i++){
   const identity={...id,kind:'cae.storage.binary',artifactId:'generation-scale-'+String(i).padStart(6,'0'),namespace:i<count?null:'share'};
   const base=await records.getDirectoryHandle(A.digest(identity),{create:true}),receipts=await base.getDirectoryHandle('receipts',{create:true}),payloads=await base.getDirectoryHandle('payloads',{create:true});
   const record=C.encode(A.make({identity,content:{type:'cae.storage.binary',version:1,data:{base64,sha256:digest,bytes:blob.length}},coverage}));
   const text=C.serialize(record),bytes=enc(text),fields={schema:F.RECEIPT_SCHEMA,root_id:marker.root_id,generation:1,previous:null,identity,bytes:bytes.length,sha256:globalThis.ChatArchiveHash.hex(bytes),semantic_sha256:record.artifact.revision.semanticSha256},revision=A.digest(fields);
   mutate(await receipts.getFileHandle('00000001.json',{create:true}),JSON.stringify({...fields,revision}));mutate(await payloads.getFileHandle(revision+'.csd.json',{create:true}),bytes);
   if(i<count)totalBytes+=bytes.length;
  }
  const port=await runtime().bind(id,ac),old=await port.reviewRetention('mirror');assert.equal(old.state,'blocked');assert.equal(old.counts.candidates,0);
  const state=await finish(id,ac,{maxDirectories:512,maxGenerations:256},4000);
  assert.equal(state.progress.generations,count);assert.equal(state.progress.verified,count);assert.equal(state.progress.total,count+13);assert.equal(state.progress.payloadBytes,totalBytes);assert.equal(state.progress.gaps,0);assert.equal(state.progress.references,0);
  let seen=0;for(let i=0;i<state.progress.pages;i++){const p=await port.generationInventoryPage(state.run,i);assert(p.rows.every(r=>r.identity.namespace===null&&r.summary.reasons.includes('service_or_non_dialogue')));seen+=p.rows.length;}
  assert.equal(seen,count);
  const reviewed=await port.reviewInventory(state.run,'mirror');
  assert.equal(reviewed.generations,count);assert.deepEqual(reviewed.candidates,[]);
  console.log('PASS scalable generation inventory: '+count+' verified CSD generations / '+totalBytes+' bytes, '+state.progress.pages+' pages, 13 excluded shares; no deletion authority.');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
