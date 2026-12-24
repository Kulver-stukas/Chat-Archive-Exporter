'use strict';
const assert=require('node:assert/strict');
require('../contracts/provider');
require('../contracts/background');
const M=require('../lib/background-monitor');
(async()=>{
 let clock=Date.now(),scans=0,attempts=0,drops=0;
 const db={},alarm=new Set(),item={id:'chat-001',title:'old',updated:new Date(clock-180000).toISOString(),archived:false,projectId:'',projectMembershipKnown:true};
 const opts={provider:'fixture',account:'scope',tabId:1,enrollment:'all',development:true};
 const io={
  validAccount:()=>true,verify:async()=>{},bindTyped:async()=>({handle:'pin',pin:{}}),
  directory:async()=>({}),get:async k=>structuredClone(k===null?db:{[k]:db[k]}),
  set:async v=>Object.assign(db,structuredClone(v)),getAlarm:async n=>alarm.has(n),
  createAlarm:async n=>alarm.add(n),clearAlarm:async n=>alarm.delete(n),index:async()=>({}),
  inventory:async()=>{scans++;return {tabId:1,items:[{...item}]};},
  capture:async(s,d,i,check,accepted)=>{
   attempts++;const op=s.captureCheckpoint.operationId;await accepted(op);
   throw Object.assign(Error('changed'),{code:'SELECTION_CHANGED',selectionReason:'TITLE',unstagedOperation:op});
  },
  releaseCapture:async()=>assert.fail('No receipt'),discardEmpty:async(s,op)=>{assert.equal(op,s.captureCheckpoint.operationId);drops++;}
 };
 const boot=()=>M.create({id:'fixture',io,capabilities:{},now:()=>clock});
 let m=boot();await m.enableTyped(opts,{kind:'directory'});
 for(let i=0;i<3;i++){
  await m.tick();const s=await m.inspectCached('scope');
  assert.equal(s.selectionReason,'TITLE');assert.equal(s.queue,0);assert.equal(s.lastCapture,null);
  clock=s.retryAt+1;m=boot();
 }
 await m.tick();assert.equal(scans,4);assert.equal(attempts,3);assert.equal(drops,3);
 const held=await m.inspectCached('scope');assert.equal(held.stage,'selection_review');
 item.title='changed';clock=held.nextScan+1;await m.tick();assert.equal(attempts,4);
 console.log('PASS stale inventory refresh, restart, bounded attempts and revised listing');
})().catch(e=>{console.error(e);process.exitCode=1;});
