'use strict';
const assert=require('node:assert/strict');
require('../contracts/capability-catalog.js');require('../contracts/capabilities.js');require('../contracts/provider.js');require('../contracts/background.js');
const A=require('../lib/vault-access.js'),M=require('../lib/background-monitor.js'),S=require('../contracts/status.js'),T=require('../contracts/ui-strings.js');
const entry=id=>({name:'Same name',id,async isSameEntry(other){return this.id===other.id;}});
const a=entry('a'),b=entry('b'),a2=entry('a');let bound=a,now=1000000,seq=0,alarm=false;
const V={restoreWorkspaceDirectory:async()=>bound};const pins=new Map(),durable={},released=[],opts={provider:'fixture',account:'workspace',tabId:1,enrollment:'tracked'};
const io={validAccount:x=>x==='workspace',get:async k=>structuredClone(k===null?durable:{[k]:durable[k]}),set:async x=>Object.assign(durable,structuredClone(x)),getAlarm:async()=>alarm,createAlarm:async()=>{alarm=true},clearAlarm:async()=>{alarm=false},verify:async()=>{},bind:async(o,old)=>{if(old){assert.equal(await A.compareRoot(V,pins.get(old.handle),bound),'same');return old.handle;}const key='pin-'+(++seq);pins.set(key,bound);return key;},rootRelation:s=>A.rootRelation(V,s.account,pins.get(s.handle)),release:async key=>{released.push(key);pins.delete(key)},directory:async s=>pins.get(s.handle)};
const create=()=>M.create({id:'fixture',io,capabilities:{monitoring:'polling_beta'},now:()=>now});
const checkpoint=()=>Object.values(durable)[0];
(async()=>{
 assert.equal((await A.rootRelation(V,'workspace',a2)).state,'current');
 assert.equal((await A.rootRelation(V,'workspace',b)).state,'parked');
 assert.equal((await A.rootRelation(V,'workspace',null)).state,'unknown');
 assert.equal((await A.rootRelation(V,'workspace',null,false)).state,'none');
 let m=create();await m.enable(opts);await m.pause(opts);
 const original=checkpoint(),oldHandle=original.handle,oldSince=original.since;
 Object.assign(original,{pending:[{id:'retained'}],captureConflicts:[{id:'conflict',code:'LOCAL_EDIT'}],resourceBackoff:[{id:'original',retryAt:now+5000}],captureProgress:{indexed:45,contractCurrent:43,contractPending:2},localCheck:{checked:32,eligible:45},trackedChats:45,access:{worker:'granted',offscreen:'granted',retained:true},events:[{at:now,text:'Original A'}]});
 const rawA=await m.inspectCached('workspace');assert.equal(rawA.vaultRelation.state,'current');assert.match(S.monitorDetails(S.monitor(rawA,{format:'polling'})),/43 \/ 45/);
 bound=null;const offline=await m.inspectCached('workspace');assert.equal(offline.vaultRelation.state,'unbound');const noRoot=S.monitor(offline,{format:'polling'});assert.equal(noRoot.counts.indexedChats,undefined);assert.equal(noRoot.access,null);assert.match(S.monitorSummary(noRoot),/No Vault connected/);
 bound=b;const rawB=await m.inspectCached('workspace');assert.equal(rawB.vaultRelation.state,'parked');const mB=S.monitor(rawB,{format:'polling'});assert.equal(mB.logs.length,0);assert.match(S.monitorSummary(mB),/another Vault/);assert(!S.monitorDetails(mB).includes('45'));assert.match(S.accessSummary(mB),/historical/);
 // A broken identity probe must not release or replace any state.
 bound={name:a.name,async isSameEntry(){throw Error('permission unknown')}};await assert.rejects(m.enable(opts),e=>e.code==='VAULT_STALE');assert.equal(checkpoint().handle,oldHandle);assert.equal(checkpoint().pending.length,1);
 bound=b;now+=10000;await m.enable(opts);const currentB=checkpoint();assert.notEqual(currentB.handle,oldHandle);assert.equal(currentB.pending.length,0);assert.equal(currentB.captureConflicts.length,0);assert.equal(currentB.parked.length,1);assert.equal(currentB.parked[0].captureProgress.contractCurrent,43);assert.equal(currentB.parked[0].handle,oldHandle);assert.equal(released.length,0);
 // Active pin never changes, even if an invalid external binding appeared.
 bound=a;await assert.rejects(m.enable(opts),e=>e.code==='VAULT_STALE');bound=b;await m.pause(opts);
 // Simulate a fresh service worker: both original and B checkpoints persist.
 bound=a2;now+=10000;m=create();const parkedA=await m.inspectCached('workspace');assert.equal(parkedA.vaultRelation.state,'current');assert.equal(parkedA.queue,1);assert.equal(parkedA.enabled,false);await m.enable(opts);const restored=checkpoint();assert.equal(restored.handle,oldHandle);assert.equal(restored.since,oldSince);assert.deepEqual(restored.pending,[{id:'retained'}]);assert.equal(restored.captureConflicts[0].id,'conflict');assert.equal(restored.captureProgress.contractPending,2);assert.equal(restored.parked[0].handle,currentB.handle);assert.equal(released.length,0);
 await m.pause(opts);await m.enable(opts);assert.equal(checkpoint().pending.length,1);
 const staleLibrary={enabled:false,vaultRelation:{state:'parked',rootName:'Same name'},job:{status:'complete',active:false,checked:9},events:[{message:'old'}],baseline_at:'old'};
 const lib=S.library(staleLibrary);assert.equal(lib.job,null);assert.deepEqual(lib.logs,[]);assert.match(S.librarySummary(lib),/another Vault/);
 const conflicting=S.monitor({...rawB,enabled:true},{format:'polling'});assert.equal(conflicting.flags.blocked,true);assert.equal(conflicting.access,null);assert.equal(conflicting.logs.length,0);
 const summary=S.manualSummary(S.manual({status:'completed_with_warnings',cursor:0,total:0,resourceCursor:0,resourceTotal:0,resourceCounts:{unavailable:1},coverage:{catalog:{discovered:1,requestable:0,metadataOnly:1,complete:false}}},{format:'snapshot'}));
 assert.match(summary,/0\/0 processed/);assert.match(summary,/1 observed; 0 requestable; 1 metadata-only/);assert.match(summary,/Unavailable originals: 1/);
 assert.match(S.manualSummary(S.manual({status:'completed_with_warnings',destination:'download',results:{schema:'cae.archive-job-results.v1',capture:{resource_coverage_counts:{complete:0,incomplete:1,unknown:0}},resource_progress:{counts:{unavailable:1}}}})),/1 incomplete, 0 unknown/);
 assert.equal(T.t('trash_unbound'),'Connect a Vault to review its local Trash.');
 console.log('PASS: exact physical root isolation; A -> unbound -> B -> A across restart; same-name and failed identity; retained queue, conflicts, dates, pins; common projections and coverage.');
})().catch(e=>{console.error(e);process.exitCode=1});
