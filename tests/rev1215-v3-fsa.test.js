'use strict';
// Node 18 has WebCrypto but may not expose it globally. Runtime stays browser-only.
if(!globalThis.crypto)globalThis.crypto=require('node:crypto').webcrypto;
// Deterministic async FSA-shaped fixture, actual common writer and typed
// storage registry. Native Chromium/OPFS qualification is a separate test.
const assert=require('node:assert/strict');
require('../contracts/resources');require('../contracts/vault-layout');require('../providers/chatgpt/storage-profile');require('../providers/claude/storage-profile');require('../lib/hash');require('../lib/paths');require('../lib/writer-coordinator');
const V=require('../lib/vault'),A=require('../contracts/artifact-observation'),C=require('../lib/csd-artifact');
require('../lib/archive-job-runtime');require('../lib/archive-storage-port');require('../lib/markdown-primitives');require('../providers/chatgpt/markdown-profile');
const R=require('../lib/readable-vault'),F=require('../lib/vault-v3-fsa'),RF=require('../lib/readable-vault-fsa');require('../lib/vault-v3-runtime');
const fixtures=require('./readable-vault-fixtures'),capture=p=>fixtures.capture(p,undefined,false,{browserScope:true});
const settings={},lockNames=new Set(),pins=new WeakMap();
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{async request(name,options,fn){if(typeof options==='function'){fn=options;options={};}if(lockNames.has(name))return fn(null);lockNames.add(name);try{return await fn({name});}finally{lockNames.delete(name);}}}}});
globalThis.chrome={storage:{local:{async get(key){return {[key]:settings[key]};},async set(o){Object.assign(settings,o);}}},runtime:{getManifest:()=>({version:'0.2.2.71'})}};
let seq=0,hook=null;
const missing=()=>Object.assign(Error('missing'),{name:'NotFoundError'}),wrong=()=>Object.assign(Error('wrong type'),{name:'TypeMismatchError'});
class File{
 constructor(){this.kind='file';this.data=new Uint8Array();this.modified=++seq;this.writing=false;}
 async getFile(){return Object.assign(new Blob([this.data]),{lastModified:this.modified});}
 async isSameEntry(x){return this===x;}
 async createWritable(o){assert.equal(o.mode,'exclusive');if(this.writing)throw Error('busy stream');this.writing=true;let pending=null;
  return {write:async body=>{pending=typeof body==='string'?new TextEncoder().encode(body):new Uint8Array(body);await hook?.(this,'write');},
   close:async()=>{this.data=pending;this.modified=++seq;this.writing=false;},abort:async()=>{this.writing=false;}};
 }
}
class Dir{
 constructor(){this.kind='directory';this.children=new Map();this.permission='granted';}
 async queryPermission(){return this.permission;}
 async isSameEntry(x){return this===x;}
 async resolve(x){if(x===this)return [];for(const [name,e] of this.children){if(e===x)return [name];if(e.kind==='directory'){const sub=await e.resolve(x);if(sub)return [name,...sub];}}return null;}
 async *entries(){yield* this.children.entries();}
 async getDirectoryHandle(n,{create=false}={}){if(!this.children.has(n)){if(!create)throw missing();this.children.set(n,new Dir());}const h=this.children.get(n);if(h.kind!=='directory')throw wrong();return h;}
 async getFileHandle(n,{create=false}={}){if(!this.children.has(n)){if(!create)throw missing();this.children.set(n,new File());}const h=this.children.get(n);if(h.kind!=='file')throw wrong();return h;}
 async removeEntry(n){if(!this.children.delete(n))throw missing();}
}
const writer=provider=>{
 const base=provider==='chatgpt'?V:globalThis.CAEProviderStorageProfiles.claude.writer();
 // Only IndexedDB native physical handle identity is simulated. Common
 // writer uses its conservative global lock fallback without IndexedDB.
 return {...base,physicalRootIdentity:async h=>{if(!pins.has(h))pins.set(h,crypto.randomUUID());return pins.get(h);}};
};
const access=(provider,dir,check=async()=>{})=>({development:true,dir,writer:writer(provider),check});
const target=(dir,check=async()=>{})=>({dir,check});
const runtime=()=>globalThis.CAEVaultV3Runtime.create(),newDir=()=>new Dir();
const list=async(d,prefix='')=>{const rows=[];for await(const [name,e] of d.entries())if(e.kind==='directory')rows.push(...await list(e,prefix+name+'/'));else rows.push(prefix+name);return rows;};
async function entry(d,parts){for(const n of parts.slice(0,-1))d=await d.getDirectoryHandle(n);return d.getFileHandle(parts.at(-1));}
const overwrite=async(h,text)=>{const w=await h.createWritable({mode:'exclusive'});await w.write(text);await w.close();};
(async()=>{
 // Review is a bounded, whole-scope, read-only policy evaluation, not
 // compaction. An observation timestamp alone is not unique material.
 {
  const d=newDir(),record=capture('chatgpt'),id=record.artifact.identity,ac=access('chatgpt',d),rt=runtime();
  await F.initialize(ac,id);const p=await rt.bind(id,ac),first=await p.publish(record);
  const next=C.encode(A.make({...record.artifact,providerUpdated:'2030-01-01T00:00:00Z'}));
  const second=await p.publish(next,{expectedRevision:first.revision});assert.equal(second.status,'saved');
  const inventory=await list(d),state=await p.reviewRetention('mirror');
  assert.equal(state.state,'review_only',JSON.stringify(state.gaps));assert.equal(state.deletionAuthorized,false);assert.equal(state.complete,true);assert.equal(state.counts.generations,2);assert.equal(state.counts.candidates,1);
  assert.equal(state.entries.find(x=>x.revision===first.revision).disposition,'review_candidate');
  assert.equal((await p.reviewRetention('readable_ro')).counts.candidates,1);
  assert.equal((await p.reviewRetention('full_editable')).counts.candidates,0);
  assert.equal((await p.reviewRetention('mirror',{pins:[{identity:id,revision:first.revision}]})).counts.candidates,0);
  const pin={identity:id,revision:null};assert.equal((await p.reviewRetention('mirror',{pins:[pin]})).counts.candidates,0);
  assert.equal((await p.reviewRetention('mirror',{maxRecords:1})).state,'blocked');
  assert.equal((await p.reviewRetention('mirror',{maxBytes:1})).counts.candidates,0);
  assert.deepEqual(await list(d),inventory);assert.deepEqual((await p.read(id,first.revision)).record,record);
  const share={...id,namespace:'share'},sp=await rt.bind(share,ac);
  assert.equal((await sp.publish(C.encode(A.make({...record.artifact,identity:share,providerUpdated:record.artifact.revision.providerUpdated})))).status,'saved');
  assert((await p.reviewRetention('mirror')).entries.every(r=>r.identity.namespace===null));
  assert.equal((await sp.reviewRetention('mirror')).counts.generations,1);
  const intent=await rt.pinDialogue('retention-review',id,{scope:record.artifact.content.data.scope,leaf:record.artifact.content.data.active},ac),accepted={intent,stage:null,blob:null,ack:null};
  let rounds=0;
  globalThis.ChatArchiveManualStore={retentionCheckpoints:async()=>[accepted]};
  try{
   const local=await rt.reviewRetention(id,ac,'mirror');assert.equal(local.jobPinEvidence,'local_checkpoint_readback');assert.equal(local.counts.candidates,0);assert(local.entries.every(r=>r.reasons.includes('accepted_job')));
   globalThis.ChatArchiveManualStore.retentionCheckpoints=async()=>++rounds===1?[]:[accepted];
   const changed=await rt.reviewRetention(id,ac,'mirror');assert.equal(changed.state,'blocked');assert.equal(changed.jobPinEvidence,'changed');assert.equal(changed.counts.candidates,0);
  }finally{delete globalThis.ChatArchiveManualStore;}
  const body=await entry(d,['.cae','records',A.digest(id),'payloads',first.revision+'.csd.json']),read=body.getFile.bind(body);let reads=0;
  body.getFile=async()=>{const f=await read();if(++reads===2){body.data=new TextEncoder().encode('changed');body.modified=++seq;}return f;};
  const raced=await p.reviewRetention('mirror');assert.equal(raced.state,'blocked');assert.equal(raced.counts.candidates,0);assert(raced.gaps.some(g=>g.code==='V3_INDEX_CHANGED'));
  body.getFile=read;await overwrite(body,C.serialize(record));

  const extra={...record.artifact,extensions:[...record.artifact.extensions,{id:'opaque-review',type:'cae.future.extra',version:1,ownership:'provider',requiredFor:[],data:{x:1}}],providerUpdated:'2031-01-01T00:00:00Z'};
  assert.equal((await p.publish(C.encode(A.make(extra)),{expectedRevision:second.revision})).status,'saved');
  const opaque=await p.reviewRetention('mirror');assert.equal(opaque.state,'blocked');assert(opaque.gaps.some(g=>g.code==='OPAQUE_SEMANTICS'));assert.equal(opaque.counts.candidates,0);
  // Unresolved orphan or corrupt predecessor blocks even a valid head.
  const loc=await (await (await d.getDirectoryHandle('.cae')).getDirectoryHandle('records')).getDirectoryHandle(A.digest(id)),payloads=await loc.getDirectoryHandle('payloads');
  const old=await payloads.getFileHandle(first.revision+'.csd.json');await overwrite(old,'corrupt');
  const corrupt=await p.reviewRetention('mirror');assert.equal(corrupt.state,'blocked');assert.equal(corrupt.complete,false);assert.equal(corrupt.counts.candidates,0);
  await overwrite(old,C.serialize(record));
  const orphan=await payloads.getFileHandle('orphan.csd.json',{create:true});await overwrite(orphan,'orphan');
  assert((await p.reviewRetention('full_editable')).gaps.some(g=>g.code==='V3_UNRESOLVED'));
 }
 const canonical=newDir(),readable=newDir(),html=newDir(),old=newDir();await old.getDirectoryHandle('.cae',{create:true});
 const scope=capture('chatgpt').artifact.identity;
 await assert.rejects(F.initialize(access('chatgpt',old),scope),/empty/);
 assert.equal((await list(old)).length,0);
 await assert.rejects(runtime().bind(scope,access('chatgpt',old)),/marker/);
 const oldMarker=await (await old.getDirectoryHandle('.cae')).getFileHandle('vault.json',{create:true});
 await overwrite(oldMarker,'{"schema":"cae.vault.v2","schema_version":2}');
 await assert.rejects(runtime().bind(scope,access('chatgpt',old)),/Unsupported root/);
 assert.equal(await (await oldMarker.getFile()).text(),'{"schema":"cae.vault.v2","schema_version":2}');
 await F.initialize(access('chatgpt',canonical),scope);
 for(const provider of ['chatgpt','claude']){
  const record=capture(provider),id=record.artifact.identity,ac=access(provider,canonical),rt=runtime(),port=await rt.bind(id,ac);
  const first=await port.publish(record);assert.equal(first.status,'saved');assert.equal((await port.publish(record)).status,'skipped');
  await assert.rejects(port.read({...id,namespace:'share'}),/outside bound/);
  const result=await rt.reconcileReadable(id,ac,target(readable),'md',{title:'Fixture'});assert.equal(result.state,'verified');
  const md=await RF.bind(port,id,ac,target(readable),'md',{title:'Changed title'}),before=await md.read();
  assert(md.parts.at(-1).startsWith('Fixture'));assert(before.includes('Answer A')&&!before.includes('PRIVATE SIBLING'));
  await assert.rejects(RF.bind(port,id,ac,target(canonical),'md'),/disjoint/);
  const nested=await canonical.getDirectoryHandle('nested',{create:true});await assert.rejects(RF.bind(port,id,ac,target(nested),'md'),/Mixed|disjoint/);await canonical.removeEntry('nested');
  await overwrite(await entry(readable,md.parts),before.replace('Answer A','Local FSA edit'));
  const edit=await runtime().reconcileReadable(id,ac,target(readable),'md',{title:'Different'});assert.equal(edit.imported,1);
  const after=await port.read(id);assert.equal(after.record.artifact.revision.semanticSha256,record.artifact.revision.semanticSha256);
  assert.deepEqual((await port.read(id,first.revision)).record,record);
  const ht=await rt.reconcileReadable(id,ac,target(html),'html',{title:'Fixture'});assert.equal(ht.state,'verified');
  const output=await RF.bind(port,id,ac,target(html),'html');assert((await output.read()).includes('Local FSA edit'));
  await overwrite(await entry(html,output.parts),'bad HTML');assert.equal((await rt.reconcileReadable(id,ac,target(html),'html')).state,'verified');
  assert((await output.read()).includes('Local FSA edit'));assert.equal((await port.read(id)).revision,after.revision);
  const inventory=await list(canonical),review=await port.reviewRetention('mirror');
  assert.equal(review.state,'review_only',JSON.stringify(review.gaps));assert.equal(review.counts.candidates,0);
  assert(review.entries.some(x=>x.revision===first.revision&&x.reasons.includes('local_exact_base')));
  assert(review.entries.some(x=>x.identity.kind===R.SNAPSHOT&&x.reasons.includes('active_projection_base')));
  assert(review.entries.every(x=>x.identity.providerId===provider));assert.deepEqual(await list(canonical),inventory);
  // Permission loss and unmanaged output never trigger provider access.
  readable.permission='denied';await assert.rejects(rt.reconcileReadable(id,ac,target(readable),'md'),/permission/);readable.permission='granted';
  const altered=(await md.read()).replace('# Fixture','# Local structural edit');await overwrite(await entry(readable,md.parts),altered);
  assert.equal((await rt.reconcileReadable(id,ac,target(readable),'md')).state,'local_review');
  assert.equal(await md.read(),altered);assert.equal((await rt.reconcileReadable(id,ac,target(readable),'md')).imported,0);
 }
 assert.equal((await list(readable)).length,2);assert((await list(readable)).every(p=>p.endsWith('.md')));
 assert.equal((await list(html)).length,2);assert((await list(html)).every(p=>p.endsWith('.html')));
 const id=scope,ac=access('chatgpt',canonical),port=await runtime().bind(id,ac),before=await port.read(id);
 const candidate=C.editTitle(before.record,'Next',()=>true),other=C.editTitle(before.record,'Other',()=>true);
 const unlock=await V.acquireLock(true);
 try{assert.equal((await port.publish(candidate,{expectedRevision:before.revision})).code,'VAULT_BUSY');}finally{await unlock();}
 const failing=await globalThis.CAEVaultV3Runtime.create({fault:stage=>{if(stage==='after_payload')throw Error('before receipt');}}).bind(id,ac);
 await assert.rejects(failing.publish(candidate,{expectedRevision:before.revision}),/before receipt/);
 assert.equal((await port.read(id)).revision,before.revision);
 assert.equal((await port.publish(other,{expectedRevision:before.revision})).code,'UNRESOLVED_GENERATION');
 assert.equal((await port.publish(candidate,{expectedRevision:before.revision})).status,'saved');
 const head=await port.read(id),next=C.editTitle(head.record,'After receipt',()=>true);
 const fail2=await globalThis.CAEVaultV3Runtime.create({fault:stage=>{if(stage==='after_receipt')throw Error('after receipt');}}).bind(id,ac);
 await assert.rejects(fail2.publish(next,{expectedRevision:head.revision}),/after receipt/);assert.equal((await port.publish(next)).status,'skipped');
 const latest=await port.read(id),body=await entry(canonical,['.cae','records',A.digest(id),'payloads',latest.revision+'.csd.json']);
 const exact=new Uint8Array(await (await body.getFile()).arrayBuffer());await overwrite(body,(await (await body.getFile()).text())+'\n');assert.equal((await port.read(id)).state,'corrupt');
 // A receipt-only scan is scoped and must never certify a corrupt payload.
 const getBody=body.getFile;body.getFile=async()=>{throw Error('head scan read the payload');};
 const frames=[];for await(const page of port.scanHeads('cae.conversation',{batchSize:1}))frames.push(page);
 body.getFile=getBody;
 assert.equal(frames.length,2);assert.equal(frames[0].evidence,'receipts_only');assert.equal(frames[0].consistency,'non_atomic');assert.equal(frames[0].rows.length,1);assert.deepEqual(frames[0].rows[0].identity,id);assert.equal(frames[0].rows[0].revision,latest.revision);assert.equal(frames[1].complete,true);assert.equal((await port.read(id)).state,'corrupt');
 const badBatch=port.scanHeads('cae.conversation',{batchSize:257});await assert.rejects(badBatch.next(),e=>e.code==='STORAGE_UNSUPPORTED');
 const interrupted=port.scanHeads('cae.conversation',{batchSize:1});assert.equal((await interrupted.next()).value.complete,false);
 const recordDirs=await (await canonical.getDirectoryHandle('.cae')).getDirectoryHandle('records');await recordDirs.getDirectoryHandle('f'.repeat(64),{create:true});
 await assert.rejects(interrupted.next(),e=>e.code==='V3_INDEX_CHANGED');
 await assert.rejects(async()=>{for await(const page of port.scanHeads('cae.conversation'))void page;},e=>e.code==='V3_UNRESOLVED');
 await recordDirs.removeEntry('f'.repeat(64));
 assert.equal((await port.publish(next)).code,'ARCHIVE_EVIDENCE_MISMATCH');
 assert.equal((await port.recoverExact(id,latest.revision,new TextEncoder().encode('invalid'))).code,'RECOVERY_COPY_UNVERIFIED');
 assert.equal((await port.recoverExact(id,latest.revision,exact)).status,'recovered');
 assert.equal((await port.read(id)).revision,latest.revision);
 assert((await list(canonical)).some(n=>n.startsWith('.cae/integrity-recovery/')&&n.endsWith('.suspect')));
 assert.equal((await port.recoverExact(id,latest.revision,exact)).status,'skipped');
 // A physical target changing during an open stream must not be overwritten.
 const out=await RF.bind(await runtime().bind(capture('claude').artifact.identity,access('claude',canonical)),capture('claude').artifact.identity,access('claude',canonical),target(html),'html');
 const oldText=await out.read(),outFile=await entry(html,out.parts);
 hook=async h=>{if(h===outFile){h.data=new TextEncoder().encode('external change');h.modified=++seq;}};
 assert.equal(await out.replace(A.textDigest(oldText),'replacement'),false);hook=null;assert.equal(await out.read(),'external change');
 // The real FSA output adapter must expose contention, not a hash change.
 const held=await V.acquireLock(true);
 try{await assert.rejects(out.replace(A.textDigest('external change'),'next'),e=>e.code==='VAULT_BUSY');}
 finally{await held();}
 assert.equal(await out.read(),'external change');
 // Durable typed dialogue command, through the common archiveItem runner.
 for(const provider of ['chatgpt','claude']){
  const rootDir=newDir(),ac=access(provider,rootDir),base=capture(provider),id=base.artifact.identity,
   sel={scope:'observed_graph',leaf:base.artifact.content.data.active},rt=runtime();
  await F.initialize(ac,id);
  const makeJob=async (operation,record=base,selection=sel)=>{
   const intent=await rt.pinDialogue(operation,id,selection,ac);let saved=null,pending=null,reads=0,acks=0,failAck=false;
   const hooks=()=>({pending,load:async()=>saved,stage:async row=>{saved=structuredClone(row);pending=row.checksum;},
    capture:async selection=>{assert.deepEqual(selection,intent.selection);reads++;return record.artifact;},
    acknowledge:async(result,checksum)=>{assert.equal(checksum,pending);assert.equal(result.dialogueReceipt.intent,intent.checksum);if(failAck)throw Error('ack interruption');acks++;},
    release:async checksum=>{assert.equal(checksum,pending);saved=null;pending=null;}});
   return {intent,hooks,counts:()=>[reads,acks],snapshot:()=>saved,mutate:fn=>{saved=fn(saved);},interruptAck:v=>{failAck=v;}};
  };
  const one=await makeJob('typed-first');
  const afterPayload=globalThis.CAEVaultV3Runtime.create({fault:stage=>{if(stage==='after_payload')throw Error('typed payload fault');}});
  await assert.rejects(afterPayload.executeDialogue(one.intent,ac,one.hooks()),/typed payload fault/);
  assert.deepEqual(one.counts(),[1,0]);assert(one.snapshot());
  // A copied marker does not confer authority over another directory.
  const copy=newDir(),copyAccess=access(provider,copy),meta=await copy.getDirectoryHandle('.cae',{create:true});
  await meta.getDirectoryHandle('records',{create:true});
  await overwrite(await meta.getFileHandle('vault.json',{create:true}),await (await (await (await rootDir.getDirectoryHandle('.cae')).getFileHandle('vault.json')).getFile()).text());
  await assert.rejects(runtime().executeDialogue(one.intent,copyAccess,one.hooks()),e=>e.code==='V3_ROOT_CHANGED');
  assert.deepEqual(one.counts(),[1,0]);
  const sealed=structuredClone(one.snapshot());
  one.mutate(x=>({...x,text:x.text+' '}));await assert.rejects(rt.executeDialogue(one.intent,ac,one.hooks()),e=>e.code==='STAGED_CHECKSUM');
  one.mutate(()=>null);await assert.rejects(rt.executeDialogue(one.intent,ac,one.hooks()),e=>e.code==='STAGED_CHECKSUM');
  one.mutate(()=>sealed);
  const afterReceipt=globalThis.CAEVaultV3Runtime.create({fault:stage=>{if(stage==='after_receipt')throw Error('typed receipt fault');}});
  await assert.rejects(afterReceipt.executeDialogue(one.intent,ac,one.hooks()),/typed receipt fault/);
  assert.deepEqual(one.counts(),[1,0]);
  one.interruptAck(true);await assert.rejects(runtime().executeDialogue(one.intent,ac,one.hooks()),/ack interruption/);
  assert(one.snapshot());one.interruptAck(false);
  const receipt=await runtime().executeDialogue(one.intent,ac,one.hooks());assert.equal(receipt.status,'recovered');assert.deepEqual(one.counts(),[1,1]);assert.equal(one.snapshot(),null);
  const p=await rt.bind(id,ac),head=await p.read(id);assert.equal(head.revision,receipt.revision);assert.deepEqual(head.record,base);
  const noop=await makeJob('typed-noop');assert.equal((await rt.executeDialogue(noop.intent,ac,noop.hooks())).status,'skipped');
  const badSelection=await makeJob('typed-wrong-branch',base,{...sel,leaf:'different'});
  await assert.rejects(rt.executeDialogue(badSelection.intent,ac,badSelection.hooks()),e=>e.code==='SELECTION_CHANGED');
  assert.deepEqual(badSelection.counts(),[1,0]);assert.equal(badSelection.snapshot(),null);
  const wrongScope=await makeJob('typed-wrong-scope',base,{...sel,scope:'selected_path'});
  await assert.rejects(rt.executeDialogue(wrongScope.intent,ac,wrongScope.hooks()),e=>e.code==='SELECTION_CHANGED');
  // Concurrent later commit cannot be overwritten by a staged command.
  const stale=await makeJob('typed-stale',C.editTitle(base,'Staged title',()=>true)),hooks=stale.hooks();
  const stopAfterStage={...hooks,stage:async row=>{await hooks.stage(row);throw Error('stage interrupted');}};
  await assert.rejects(rt.executeDialogue(stale.intent,ac,stopAfterStage),/stage interrupted/);
  assert.equal((await p.publish(C.editTitle(base,'Concurrent title',()=>true),{expectedRevision:head.revision})).status,'saved');
  await assert.rejects(rt.executeDialogue(stale.intent,ac,stale.hooks()),e=>e.code==='REVISION_CHANGED');
  assert.deepEqual(stale.counts(),[1,0]);assert(stale.snapshot());
  // Later generation after durable publication still allows verified
  // historical acknowledgement of the exact staged predecessor receipt.
  const historical=await makeJob('typed-historical',C.editTitle(base,'Historical title',()=>true));
  await assert.rejects(afterReceipt.executeDialogue(historical.intent,ac,historical.hooks()),/typed receipt fault/);
  const hist=await p.read(id);assert.equal(hist.record.artifact.metadata.title,'Historical title');
  assert.equal((await p.publish(C.editTitle(base,'Newest title',()=>true),{expectedRevision:hist.revision})).status,'saved');
  assert.equal((await rt.executeDialogue(historical.intent,ac,historical.hooks())).revision,hist.revision);
  assert.equal((await p.read(id)).record.artifact.metadata.title,'Newest title');
  const denied=await makeJob('typed-permission');rootDir.permission='denied';
  await assert.rejects(rt.executeDialogue(denied.intent,ac,denied.hooks()),/permission/);assert.deepEqual(denied.counts(),[0,0]);rootDir.permission='granted';
  const incomplete=structuredClone(base.artifact);
  incomplete.content.data.admittedGraphComplete=false;incomplete.coverage.graph=false;
  const downgraded=await makeJob('typed-coverage-downgrade',C.encode(A.make({...incomplete,providerUpdated:incomplete.revision.providerUpdated})));
  await assert.rejects(rt.executeDialogue(downgraded.intent,ac,downgraded.hooks()),e=>e.code==='COVERAGE_DOWNGRADE');
  assert.equal(downgraded.snapshot(),null);
  if(provider==='claude'){
   const previous=await p.read(id);
   const unknownSame=fixtures.capture(provider,'Answer A',false,{browserScope:true,unknownRefs:true});
   assert.equal(unknownSame.artifact.coverage.references,false);
   assert.equal(unknownSame.artifact.coverage.dialogue,true);
   const noOrder=await makeJob('typed-incomplete-same-time',unknownSame);
   await assert.rejects(rt.executeDialogue(noOrder.intent,ac,noOrder.hooks()),e=>e.code==='COVERAGE_DOWNGRADE');
   // Advance in a separate disposable root, without changing following fixtures.
   const d=newDir(),ca=access(provider,d);await F.initialize(ca,id);
   const pp=await rt.bind(id,ca),first=await pp.publish(base);
   const newer=fixtures.capture(provider,'Later dialogue',false,{browserScope:true,unknownRefs:true,updatedAt:'2026-12-13T12:00:00Z'});
   const intent=await rt.pinDialogue('typed-incomplete-newer',id,sel,ca);
   let stage=null;
   const saved=await rt.executeDialogue(intent,ca,{pending:null,load:async()=>stage,capture:async()=>newer.artifact,
    stage:async row=>{stage=row;},acknowledge:async()=>{},release:async()=>{stage=null;}});
   assert.equal(saved.status,'saved');assert.equal((await pp.read(id)).record.artifact.coverage.references,false);
   assert.deepEqual((await pp.read(id,first.revision)).record,base);
   assert.equal((await p.read(id)).revision,previous.revision);
  }
  // A provider recapture stages the merged canonical bytes, not merely its
  // provider projection: exact receipt replay preserves prior local edits.
  const outputDir=newDir();
  assert.equal((await rt.reconcileReadable(id,ac,target(outputDir),'md',{title:'Typed edits'})).state,'verified');
  const md=await RF.bind(p,id,ac,target(outputDir),'md');
  await overwrite(await entry(outputDir,md.parts),(await md.read()).replace('Answer A','Typed local edit'));
  assert.equal((await rt.reconcileReadable(id,ac,target(outputDir),'md',{})).imported,1);
  const local=(await p.read(id)).record.artifact.extensions.find(x=>x.ownership==='local');
  assert(local);
  const changed=capture(provider,'Updated provider answer'),merged=await makeJob('typed-local-retained',changed);
  await assert.rejects(afterReceipt.executeDialogue(merged.intent,ac,merged.hooks()),/typed receipt fault/);
  assert(C.parse(merged.snapshot().text).artifact.extensions.some(x=>A.canonical(x)===A.canonical(local)));
  assert.equal((await runtime().executeDialogue(merged.intent,ac,merged.hooks())).status,'recovered');
  const retained=(await p.read(id)).record;
  assert(retained.artifact.extensions.some(x=>A.canonical(x)===A.canonical(local)));
  assert.equal(retained.artifact.revision.semanticSha256,changed.artifact.revision.semanticSha256);

 }
 // The existing manual controller + real manual-store implementation
 // accepts and resumes the typed job without a V2 writer or new scheduler.
 const fake=require('./fake-idb').createFakeIndexedDB();globalThis.indexedDB=fake.indexedDB;globalThis.IDBKeyRange=fake.IDBKeyRange;
 require('../lib/manual-store');require('../lib/archive-job-diagnostics');
 const store=globalThis.ChatArchiveManualStore,realRuntime=globalThis.CAEVaultV3Runtime,alarms=new Map();
 const clear=store.clearPayload;store.clearPayload=async id=>{if((await store.get(id))?.typed_ack)assert.equal(await store.loadTyped(id),null,'typed release must occur before generic cleanup');return clear(id);};
 chrome.alarms={get:async n=>alarms.get(n),create:async(n,v)=>alarms.set(n,v),clear:async n=>alarms.delete(n)};
 chrome.runtime.sendMessage=async()=>({ok:true});
 const descriptors=['chatgpt','claude'].map(id=>({id,displayName:id}));
 globalThis.ChatArchiveProviders={legacy:descriptors[0],get:id=>descriptors.find(d=>d.id===id),isLegacyUrl:()=>false};
 globalThis.CAEDialogueStorage={active:'vault.v2'};
 globalThis.CAEProviderJobProfiles=Object.fromEntries(descriptors.map(d=>[d.id,{descriptor:d,wire:{observation:'CAE_OBSERVE_CONVERSATION'},storage:()=>writer(d.id).storage,writer:()=>writer(d.id),matches:()=>true,verified:(s,a)=>s.accountId===a}]));
 let reads=0,chosen=null,activeProvider=null;
 chrome.tabs={get:async()=>({id:1,url:'https://fixture.invalid/chat',windowId:1})};
 globalThis.ChatArchiveJobTransport={forProvider:provider=>{
  const scope=()=>({accountId:chosen.artifact.identity.workspaceId,currentId:chosen.artifact.identity.artifactId});
  const rpc=()=>({close(){},async call(op,opts){assert.equal(provider,activeProvider);if(op==='status')return scope();assert.equal(op,'observation');assert.equal(opts.scope,'observed_graph');assert.equal(opts.purpose,'graph');reads++;return chosen.artifact;}});
  return {verifyTab:async()=>({rpc:rpc(),tabId:1,scope:scope()}),findVerified:async()=>({rpc:rpc(),tabId:1,scope:scope()})};
 }};
 const reloadController=()=>{delete require.cache[require.resolve('../lib/manual-jobs')];require('../lib/manual-jobs');return globalThis.ChatArchiveManualJobs;};
 // The controller's wake timer is not the test's clock; drive ticks explicitly.
 const origSet=globalThis.setTimeout,origClear=globalThis.clearTimeout;
 globalThis.setTimeout=(fn,ms)=>{if(ms>900&&ms<=1400)queueMicrotask(fn);return 1;};globalThis.clearTimeout=()=>{};
 try{
  for(const provider of ['chatgpt','claude']){
   activeProvider=provider;chosen=capture(provider);const id=chosen.artifact.identity,dir=newDir(),ac=access(provider,dir),selection={scope:'observed_graph',leaf:chosen.artifact.content.data.active};
   await F.initialize(ac,id);let controller=reloadController(),jobId='typed-controller-'+provider;
   const beforeReads=reads;
   await controller.submitTyped({development:true,requestId:jobId,provider,identity:id,selection,tabId:1},dir);
   const accepted=await store.get(jobId);assert.equal(accepted.typed_pending,null);assert.equal(await store.directory(jobId),dir);
   // Fault after receipt; both the exact staged bytes and root pin persist.
   globalThis.CAEVaultV3Runtime={create:()=>realRuntime.create({fault:stage=>{if(stage==='after_receipt')throw Error('durable controller interruption');}})};
   await controller.tick();const pending=await store.get(jobId);assert.equal(pending.status,'storage_error');assert(pending.typed_pending);assert.equal(reads,beforeReads+1);
   assert.equal((await store.loadTyped(jobId)).checksum,pending.typed_pending);
   // An attempted replacement handle cannot drive a provider read or mutate
   // the other directory; restore the original, then retry locally.
   globalThis.CAEVaultV3Runtime=realRuntime;controller=reloadController();
   const wrong=newDir();await F.initialize(access(provider,wrong),id);await store.bind(jobId,wrong);
   await controller.retry(jobId,provider,id.workspaceId);await controller.tick();
   assert.equal((await store.get(jobId)).status,'storage_error');assert.equal(reads,beforeReads+1);
   assert.equal((await (await runtime().bind(id,access(provider,wrong))).read(id)).state,'missing');
   await store.bind(jobId,dir);await controller.retry(jobId,provider,id.workspaceId);
   await controller.cancel(jobId,provider,id.workspaceId);await controller.tick();
   const paused=await store.get(jobId);assert.equal(paused.status,'typed_paused');assert.equal(paused.typed_pending,pending.typed_pending);
   await controller.retry(jobId,provider,id.workspaceId);await controller.tick();
   const completed=await store.get(jobId);assert.equal(completed.status,'completed');assert.equal(completed.typed_ack.status,'recovered');
   assert.equal(completed.chat_index,1);assert.equal(completed.typed_pending,null);assert.equal(reads,beforeReads+1);assert.equal(await store.loadTyped(jobId),null);
   assert.equal((await (await runtime().bind(id,ac)).read(id)).revision,completed.typed_ack.receipt.revision);
  }
 }finally{globalThis.setTimeout=origSet;globalThis.clearTimeout=origClear;globalThis.CAEVaultV3Runtime=realRuntime;}
 // Actual common polling controller + IDB slot, both normalized providers:
 // physical commit, interrupted controller acknowledgement, pause, restart,
 // and wrong handle. No network read for a staged replay.
 const {captureArchive}=require('./readable-vault-fixtures'),M=require('../lib/background-monitor');
 require('../contracts/capability-catalog');require('../contracts/capabilities');require('../contracts/provider');require('../contracts/background');
 for(const provider of ['chatgpt','claude']){
  const record=captureArchive(provider,{browserScope:true}),id=record.artifact.identity,dir=newDir(),ac=access(provider,dir),handle='polling-typed-'+provider;
  await F.initialize(ac,id);const pin=await runtime().pinMonitorBinding(id,ac);await store.bind(handle,dir);
  const item={id:id.artifactId,title:record.artifact.metadata.title,updated:record.artifact.revision.providerUpdated,created:record.artifact.metadata.created,projectId:'',archived:false,projectMembershipKnown:true};
  let t=Date.parse(item.updated)+120000,fetches=0,scans=0,failReceipt=true,failQueueAck=true;const db={},alarm=new Map();
  const config={provider,account:id.workspaceId,tabId:1,enrollment:'all',development:true};
  const io={validAccount:a=>a===id.workspaceId,get:async k=>structuredClone(k===null?db:{[k]:db[k]}),set:async v=>Object.assign(db,structuredClone(v)),verify:async()=>{},bind:async()=>{throw Error('V2 route forbidden');},bindTyped:async(o,h,old)=>{assert.equal(h,dir);if(old)assert.equal(old.handle,handle);return {handle,pin};},rootRelation:async()=>({state:'current'}),getAlarm:async n=>alarm.get(n),createAlarm:async(n,when)=>alarm.set(n,{scheduledTime:when}),clearAlarm:async n=>alarm.delete(n),directory:s=>store.directory(s.handle),index:(s,d)=>runtime().monitorIndex(s,d,ac.writer),inventory:async()=>{scans++;return {items:[item],tabId:1,coverage:{complete:true}};},releaseCapture:(s,ack)=>store.releaseMonitorTyped(s.handle,ack.operationId,ack.checksum),
   capture:async(s,d,i,check,accepted)=>{const rt=failReceipt?realRuntime.create({fault:stage=>{if(stage==='after_receipt'){failReceipt=false;throw Error('polling receipt interruption');}}}):runtime();const r=await rt.executeMonitorCapture(s,d,ac.writer,i,async()=>{fetches++;return record.artifact;},{check,accepted});if(failQueueAck){failQueueAck=false;throw Error('interrupted queue acknowledgement');}return r;},
   drainCapture:async(s,d,i,check)=>{const r=await runtime().drainMonitorCapture(s,d,ac.writer,i,check);if(failQueueAck){failQueueAck=false;throw Error('interrupted queue acknowledgement');}return r;}};
  const boot=()=>M.create({id:provider,io,capabilities:{monitoring:'polling_beta'},now:()=>t});let monitor=boot();
  await monitor.enableTyped(config,dir);await monitor.tick();let s=await monitor.inspectCached(id.workspaceId);assert.equal(s.status,'waiting');assert.equal(fetches,1);assert.equal(scans,1);const staged=await store.loadMonitorTyped(handle);assert(staged.stage);assert.equal(staged.ack,null);
  const other=newDir();await F.initialize(access(provider,other),id);await store.bind(handle,other);t=s.retryAt+1;monitor=boot();await monitor.startup();await monitor.tick();s=await monitor.inspectCached(id.workspaceId);assert.equal(s.lastCode,'V3_ROOT_CHANGED');assert.equal(fetches,1);assert.equal(scans,1);assert.equal((await (await runtime().bind(id,access(provider,other))).read(id)).state,'missing');
  s=await monitor.pause(config);assert(!s.enabled);assert.equal(s.localDrain.state,'blocked');assert.equal(s.localDrain.code,'V3_ROOT_CHANGED');assert.equal(s.queue,1);assert.equal(fetches,1);assert.equal(scans,1);assert((await store.loadMonitorTyped(handle)).stage);
  await store.bind(handle,dir);s=await monitor.pause(config);assert(!s.enabled);assert.equal(s.localDrain.state,'blocked');assert((await store.loadMonitorTyped(handle)).ack);assert.equal(s.queue,1);
  t+=120000;monitor=boot();await monitor.startup();await monitor.tick();s=await monitor.inspectCached(id.workspaceId);assert(!s.enabled);assert.equal(s.queue,1);assert.equal(fetches,1);assert.equal(scans,1);
  s=provider==='claude'?await monitor.enableTyped({...config,enrollment:'tracked'},dir):await monitor.pause(config);assert.equal(s.enabled,provider==='claude');assert.equal(s.localDrain.state,'complete');assert.equal(s.localDrain.handled,1);assert.equal(s.queue,0);assert.equal(s.counts.recovered,1);assert.equal(fetches,1);assert.equal(scans,1);assert.equal(await store.loadMonitorTyped(handle),null);
  await assert.rejects(monitor.enable(config),e=>e.code==='INVALID_STORAGE_CONTRACT');
  const empty={...config,account:id.workspaceId,dialogue_backend:'vault-v3-fsa',handle,typed_binding:pin,captureCheckpoint:{operationId:crypto.randomUUID(),item,accepted:false}};
  const noStage=await runtime().drainMonitorCapture(empty,dir,ac.writer,item,()=>{});assert.equal(noStage.status,'retained');assert.equal(await store.loadMonitorTyped(handle),null,'stop cannot admit new capture');
  const port=await runtime().bind(id,ac),rows=await port.enumerate('cae.conversation');assert.equal(rows.length,1);assert.equal(rows[0].record.integrity.recordSha256,record.integrity.recordSha256);
  const boundMonitor={...config,account:id.workspaceId,dialogue_backend:'vault-v3-fsa',handle,typed_binding:pin};
  const cached=await runtime().monitorIndex(boundMonitor,dir,ac.writer);assert.equal(cached[id.artifactId].index_evidence,'derived');
  const direct=await runtime().monitorRecord(boundMonitor,dir,ac.writer,id.artifactId);assert.equal(direct[id.artifactId].typed_revision,cached[id.artifactId].typed_revision);
  assert.equal((await runtime().monitorLocal(boundMonitor,dir,ac.writer,cached,[id.artifactId])).get(id.artifactId),'verified');

  assert.equal(runtime().storage.profileStatus('vault-v3-fsa','mirror').ready,false);assert.equal(runtime().storage.profileStatus('vault-v3-fsa','readable_ro').ready,false);assert.equal(runtime().storage.profileStatus('vault-v3-fsa','full_editable').ready,false);
  await assert.rejects(runtime().storage.bind({...id,backend:'vault-v3-fsa',profile:'mirror',access:ac}),e=>e.code==='STORAGE_UNSUPPORTED');
  await monitor.pause(config);
 }
 // Actual common polling planner: two captured rows, one inventory,
 // then a selected-record-only wake between inventory scans.
 {const provider='chatgpt',one=fixtures.captureArchive(provider,{browserScope:true}),id=one.artifact.identity,id2={...id,artifactId:'aaaaaaaa-1111-4222-8333-000000000078'};
  const two=C.encode(A.make({...one.artifact,identity:id2,providerUpdated:one.artifact.revision.providerUpdated})),dir=newDir(),ac=access(provider,dir),handle='index-pending-monitor',db={},alarms=new Map();
  await F.initialize(ac,id);const pin=await runtime().pinMonitorBinding(id,ac);await store.bind(handle,dir);
  const items=[one,two].map(r=>({id:r.artifact.identity.artifactId,title:r.artifact.metadata.title,updated:r.artifact.revision.providerUpdated,created:r.artifact.metadata.created,projectId:'',archived:false,projectMembershipKnown:true}));
  let t=Date.parse(items[0].updated)+120000,inventory=0,indexes=0,selected=0,reads=0;
  const io={validAccount:a=>a===id.workspaceId,get:async k=>structuredClone(k===null?db:{[k]:db[k]}),set:async v=>Object.assign(db,structuredClone(v)),verify:async()=>{},bindTyped:async()=>({handle,pin}),rootRelation:async()=>({state:'current'}),getAlarm:async n=>alarms.get(n),createAlarm:async(n,when)=>alarms.set(n,{scheduledTime:when}),clearAlarm:async n=>alarms.delete(n),directory:s=>store.directory(s.handle),
   index:async(s,d,c,o)=>{indexes++;return runtime().monitorIndex(s,d,ac.writer,c,o);},indexRecord:async(s,d,i,c)=>{selected++;return runtime().monitorRecord(s,d,ac.writer,i,c);},
   checkLocal:(s,d,r,ids,c)=>runtime().monitorLocal(s,d,ac.writer,r,ids,c),
   inventory:async()=>{inventory++;return {items,tabId:1,coverage:{complete:true}};},releaseCapture:(s,ack)=>store.releaseMonitorTyped(s.handle,ack.operationId,ack.checksum),
   capture:(s,d,i,check,accepted)=>runtime().executeMonitorCapture(s,d,ac.writer,i,async()=>{reads++;return (i.id===id.artifactId?one:two).artifact;},{check,accepted})};
  const monitor=M.create({id:provider,io,capabilities:{monitoring:'polling_beta'},now:()=>t}),config={provider,account:id.workspaceId,tabId:1,enrollment:'all',development:true};
  await monitor.enableTyped(config,dir);await monitor.tick();let s=await monitor.inspectCached(id.workspaceId);assert.equal(s.queue,1);assert.equal(inventory,1);assert.equal(indexes,1);assert.equal(reads,1);
  t+=60001;await monitor.tick();s=await monitor.inspectCached(id.workspaceId);assert.equal(s.queue,0);assert.equal(indexes,1);assert.equal(inventory,1);assert.equal(selected,1);assert.equal(reads,2);
  await monitor.pause(config);
 }
 // Durable head index: scoped snapshots, crash after shard publication,
 // canonical publication fence, stale/corrupt payload, exact repair.
 {const dir=newDir(),record=fixtures.captureArchive('chatgpt',{browserScope:true}),id=record.artifact.identity,ac=access('chatgpt',dir),rt=runtime();
  await F.initialize(ac,id);let port=await rt.bind(id,ac),first=await port.publish(record);
  const other=fixtures.captureArchive('claude',{browserScope:true}),otherPort=await rt.bind(other.artifact.identity,access('claude',dir));await otherPort.publish(other);
  let index=await port.headIndex('cae.conversation',{maxEntries:1});
  assert.equal(index.state,'building');assert.equal(index.rows.length,0);assert.equal(index.progress.processed,1);assert.equal(index.progress.total,2);
  // New composition and binding resume the durable cursor, not a full scan.
  port=await runtime().bind(id,ac);index=await port.headIndex('cae.conversation',{maxEntries:1});assert.equal(index.state,'ready');
  assert.equal(index.rows.length,1);assert.equal(index.rows[0].state,'materialized');assert.equal(index.rows[0].revision,first.revision);assert.equal(index.rows[0].summary.title,record.artifact.metadata.title);
  const body=await entry(dir,['.cae','records',A.digest(id),'payloads',first.revision+'.csd.json']),getBody=body.getFile;
  body.getFile=async()=>{throw Error('warm index must not read canonical payload');};
  assert.equal((await port.headIndex('cae.conversation')).rows[0].revision,first.revision);body.getFile=getBody;
  const next=C.editTitle(record,'Indexed title 2',()=>true);
  const failReceipt=await realRuntime.create({fault:where=>{if(where==='after_receipt')throw Error('index dirty receipt');}}).bind(id,ac);
  await assert.rejects(failReceipt.publish(next,{expectedRevision:first.revision}),/index dirty receipt/);
  const actual=await port.read(id);assert.equal(actual.record.artifact.metadata.title,'Indexed title 2');
  port=await runtime().bind(id,ac);index=await port.headIndex('cae.conversation');assert.equal(index.state,'ready');assert.equal(index.rows[0].revision,actual.revision);assert.equal(index.rows[0].summary.title,'Indexed title 2');
  const last=C.editTitle(next,'Indexed title 3',()=>true),failShard=await realRuntime.create({fault:where=>{if(where==='after_index_shard')throw Error('index shard interruption');}}).bind(id,ac);
  await assert.rejects(failShard.publish(last,{expectedRevision:actual.revision}),/index shard interruption/);
  const latest=await port.read(id);assert.equal(latest.record.artifact.metadata.title,'Indexed title 3');
  const clean=await (await runtime().bind(id,ac)).headIndex('cae.conversation');assert.equal(clean.rows[0].revision,latest.revision);assert.equal(clean.rows[0].summary.title,'Indexed title 3');
  // A cached materialized row cannot certify later corruption.
  const currentBody=await entry(dir,['.cae','records',A.digest(id),'payloads',latest.revision+'.csd.json']),backup=new Uint8Array(await (await currentBody.getFile()).arrayBuffer());await overwrite(currentBody,'damaged');
  assert.equal((await port.headIndex('cae.conversation')).rows[0].state,'materialized');
  assert.equal((await port.reconcileHeads('cae.conversation',[id]))[0].state,'unverified');index=await port.headIndex('cae.conversation');assert.equal(index.rows[0].state,'unverified');assert.equal(index.rows[0].summary,null);
  assert.equal((await port.recoverExact(id,latest.revision,backup)).status,'recovered');
  assert.equal((await port.reconcileHeads('cae.conversation',[id]))[0].state,'changed');assert.equal((await port.reconcileHeads('cae.conversation',[id]))[0].state,'verified');
  // A corrupt derived shard cannot become an empty ready catalog; rebuild
  // with bounded slices. Failure after writing inactive shard is restartable.
  const indexKey=A.digest({...id,artifactId:'head-index'}),base=await (await (await dir.getDirectoryHandle('.cae')).getDirectoryHandle('head-index')).getDirectoryHandle(indexKey);
  const manifest=JSON.parse(await (await (await base.getFileHandle('manifest.json')).getFile()).text()),bucket=A.digest(id).slice(0,2),slot=manifest.shards[bucket].slot;
  await overwrite(await base.getFileHandle(bucket+'-'+slot+'.json'),'corrupted derived shard');
  const interrupted=await realRuntime.create({fault:where=>{if(where==='after_index_shard')throw Error('rebuild interruption');}}).bind(id,ac);
  await assert.rejects(interrupted.headIndex('cae.conversation'),/rebuild interruption/);
  port=await runtime().bind(id,ac);index=await port.headIndex('cae.conversation',{maxEntries:1});assert.equal(index.state,'building');assert.equal(index.rows.length,0);
  index=await port.headIndex('cae.conversation',{maxEntries:1});assert.equal(index.state,'ready');assert.equal(index.rows[0].revision,latest.revision);
  assert.equal((await port.read(id,first.revision)).state,'verified');
  const newId={...id,artifactId:'aaaaaaaa-1111-4222-8333-000000000077'},artifact=A.make({...record.artifact,identity:newId,providerUpdated:record.artifact.revision.providerUpdated}),added=C.encode(artifact);
  assert.equal((await port.publish(added)).status,'saved');
  index=await port.headIndex('cae.conversation');assert.equal(index.state,'ready');assert.equal(index.rows.length,2);assert.equal(index.progress.total,3);assert(index.rows.some(x=>x.identity.artifactId===newId.artifactId));
  await assert.rejects(port.reconcileHeads('cae.conversation',[other.artifact.identity]),e=>e.code==='OBSERVATION_SCOPE');
  console.log('PASS persistent derived index: bounded resume, scoped cache, dirty receipt/shard recovery, targeted physical reconciliation, incremental insertion.');
 }
 // Synthetic root-scale receipt inventory; no CSD bodies at all.
 // Proves batching/scope/terminal semantics in memory, NOT native-FSA throughput.
 {const scaleRoot=newDir(),id=scope,ac=access('chatgpt',scaleRoot),marker=await F.initialize(ac,id),dirs=await (await scaleRoot.getDirectoryHandle('.cae')).getDirectoryHandle('records');
  const count=38000,encoder=new TextEncoder(),sha='a'.repeat(64);
  for(let i=0;i<count+17;i++){
   const identity={...id,artifactId:'scale-'+String(i).padStart(6,'0'),namespace:i<count?null:'share'};
   const base=await dirs.getDirectoryHandle(A.digest(identity),{create:true}),receipts=await base.getDirectoryHandle('receipts',{create:true});await base.getDirectoryHandle('payloads',{create:true});
   const fields={schema:'cae.vault.v3.generation.v1',root_id:marker.root_id,generation:1,previous:null,identity,bytes:1024,sha256:sha,semantic_sha256:sha};
   const f=await receipts.getFileHandle('00000001.json',{create:true});f.data=encoder.encode(JSON.stringify({...fields,revision:A.digest(fields)}));
  }
  const port=await runtime().bind(id,ac);let received=0,terminal=false,pages=0;
  for await(const page of port.scanHeads('cae.conversation',{batchSize:256})){assert(!terminal);assert.equal(page.evidence,'receipts_only');assert(page.rows.length<=256);for(const row of page.rows)assert.equal(row.identity.namespace,null);received+=page.rows.length;if(page.complete)terminal=true;else pages++;}
  assert(terminal);assert.equal(received,count);assert.equal(pages,Math.ceil(count/256));
  assert.equal((await port.read({...id,artifactId:'scale-000000'})).state,'corrupt','receipt stream never certifies missing payloads');
  console.log('PASS receipt scan: 38000 scoped synthetic heads, 17 excluded share heads, 149 bounded pages, no CSD payload reads.');
  // Full persistent scale case uses synthetic missing payloads, not real CSD.
  // Must retain unverified evidence, never report empty or current.
  let derived,iterations=0;
  do{derived=await (await runtime().bind(id,ac)).headIndex('cae.conversation',{maxEntries:512,maxMs:8000});assert(++iterations<=500);if(derived.state==='building')assert.equal(derived.rows.length,0);}while(derived.state!=='ready');
  assert.equal(derived.rows.length,count);assert.equal(derived.progress.total,count+17);assert(derived.rows.every(x=>x.state==='unverified'&&x.summary===null&&x.identity.namespace===null));
  const warm=await port.headIndex('cae.conversation');assert.equal(warm.rows.length,count);assert.equal(warm.state,'ready');
  console.log('PASS persistent head index: 38000 derived heads, 17 excluded share heads, '+iterations+' durable slices, missing payloads never certified.');
 }
 console.log('PASS async FSA-shaped fixture: common guard, V3 typed scope, generation recovery, local edit/import, pinned placement, corrupt canonical bytes, HTML repair, permission loss and conditional output.');
})().catch(e=>{console.error(e);process.exitCode=1;});
