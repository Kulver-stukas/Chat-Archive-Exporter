'use strict';
const {assert,F,fixtures,access,runtime,newDir,A}=require('./fsa-v3-fixture');
const fake=require('./fake-idb').createFakeIndexedDB();
globalThis.indexedDB=fake.indexedDB;
globalThis.IDBKeyRange=fake.IDBKeyRange;
require('../lib/manual-store');
require('../contracts/provider');
require('../contracts/background');
const M=require('../lib/background-monitor'),store=globalThis.ChatArchiveManualStore;
async function exercise(provider,mode){
 const base=fixtures.captureArchive(provider,{browserScope:true}),id=base.artifact.identity;
 const start=Date.parse(base.artifact.revision.providerUpdated);
 const next=fixtures.captureArchive(provider,{browserScope:true,append:true,updatedAt:new Date(start+1000).toISOString()});
 const dir=newDir(),ac=access(provider,dir),rt=runtime(),handle='test-revision-'+provider+'-'+mode;
 await F.initialize(ac,id);
 const port=await rt.bind(id,ac),first=await port.publish(base);
 const pin=await rt.pinMonitorBinding(id,ac);
 await store.bind(handle,dir);
 let t=start+180000,reads=0,scans=0;
 const db={},alarm=new Map(),config={provider,account:id.workspaceId,tabId:1,enrollment:'tracked',development:true};
 const item={id:id.artifactId,title:base.artifact.metadata.title,updated:new Date(start+999).toISOString(),
  projectId:'',archived:false,projectMembershipKnown:true};
 const io={
  validAccount:a=>a===id.workspaceId,get:async k=>structuredClone(k===null?db:{[k]:db[k]}),
  set:async v=>Object.assign(db,structuredClone(v)),verify:async()=>{},bindTyped:async()=>({handle,pin}),
  rootRelation:async()=>({state:'current'}),getAlarm:async n=>alarm.get(n),
  createAlarm:async(n,when)=>alarm.set(n,{scheduledTime:when}),clearAlarm:async n=>alarm.delete(n),
  directory:s=>store.directory(s.handle),index:(s,d)=>rt.monitorIndex(s,d,ac.writer),
  inventory:async()=>{scans++;return {items:[{...item,detailProof:{digest:'forged'}},{...item,id:'untracked'}],tabId:1};},
  discardEmpty:(s,op)=>store.discardEmptyMonitor(handle,op),
  releaseCapture:(s,ack)=>store.releaseMonitorTyped(handle,ack.operationId,ack.checksum),
  capture:(s,d,i,check,accepted)=>rt.executeMonitorCapture(s,d,ac.writer,i,async()=>{
   assert.equal(i.id,item.id);reads++;
   if(reads===1)assert(!i.detailProof);
   if(mode==='older')return base.artifact;
   if(reads===2&&mode==='unstable'){
    const a=structuredClone(next.artifact);
    a.metadata.source='changed';
    return A.make({...a,providerUpdated:a.revision.providerUpdated});
   }
   return next.artifact;
  },{check,accepted})
 };
 const boot=()=>M.create({id:provider,io,capabilities:{},now:()=>t});
 let m=boot();await m.enableTyped(config,dir);
 await m.tick();const state=()=>m.inspectCached(config.account);
 let s=await state();
 assert.equal(s.selectionReason,'UPDATED',JSON.stringify(s));
 assert.equal(s.selectionDeltaMs,mode==='older'?-999:1);
 assert.equal(s.queue,0);assert.equal(s.lastCapture,null);
 assert.equal(await store.loadMonitorTyped(handle),null);
 assert.equal((await port.read(id)).revision,first.revision);
 if(mode==='relisted')item.updated=next.artifact.revision.providerUpdated;
 t=s.retryAt+1;m=boot();await m.startup();await m.tick();s=await state();
 assert.equal(reads,2);assert.equal(scans,2);
 if(mode==='stable'||mode==='relisted'){
  assert(s.lastCapture,JSON.stringify(s));assert.equal(s.captureHistory.at(-1).confirmedDeltaMs,mode==='stable'?1:undefined);
  assert.equal((await port.read(id)).record.artifact.revision.semanticSha256,next.artifact.revision.semanticSha256);
  t=s.nextScan+1;await m.tick();assert.equal(reads,2);
 }else{
  assert.equal(s.selectionReason,'UPDATED');assert.equal(s.lastCapture,null);
  assert.equal((await port.read(id)).revision,first.revision);
 }
 assert.equal(await store.loadMonitorTyped(handle),null);
 console.log('PASS',provider,mode);
}
(async()=>{for(const provider of ['chatgpt','claude'])for(const mode of ['stable','older','unstable','relisted'])await exercise(provider,mode);})().catch(e=>{console.error(e);process.exitCode=1;});
