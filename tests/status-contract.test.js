'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),S=require('../contracts/status.js'),U=require('../ui/state.js');
const path=require('node:path'),read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
assert(!/chrome\.|document\.|indexedDB|backend-api|chatgpt\.com|claude\.ai/.test(read('contracts/status.js')),'contract must not depend on provider or browser');
const m={status:'running',active:true,destination:'vault',chatsDone:1,totalChats:4,counts:{saved:1},logs:[{message:'Saved first chat'}]};
const p={status:'running',cursor:1,total:4,counts:{saved:1},outcomes:[{kind:'chat',status:'saved'}]};
const legacy=S.fromLegacy(m,{enabled:false},{enabled:true,status:'idle',trackedChats:8,queue:2,totals:{chats_saved:30},buffer:{pending:0,conflicts:0}});
const polling=S.fromPolling(p,{enabled:true,status:'idle',trackedChats:8,queue:2,counts:{saved:30,conflict:0},alarmArmed:true,scanHistory:[{at:1,observed:8,eligible:2,unsettled:0}],captureHistory:[{at:2,status:'saved'}]});
assert.equal(legacy.schema,polling.schema);assert.equal(legacy.activity.code,'REC');assert.equal(polling.activity.code,'REC');
assert.equal(S.manualSummary(legacy.manual),S.manualSummary(polling.manual));assert.deepEqual(S.task(legacy),S.task(polling));
for(const x of [legacy,polling]){assert.equal(x.monitor.counts.indexedChats,8);assert.equal(x.monitor.counts.captureWrites,30);assert.equal(x.monitor.counts.queued,2);}
assert.equal(legacy.monitor.counts.captureConflicts,null);assert.equal(polling.monitor.counts.bufferConflicts,null);assert.equal(polling.monitor.counts.captureConflicts,0);
assert(polling.manual.logs.length);assert.equal(polling.monitor.logs.length,2);assert.equal(polling.library.availability,S.CAP.UNIMPLEMENTED);assert.equal(polling.trash.availability,S.CAP.UNIMPLEMENTED);
assert(S.librarySummary(polling.library).includes('not yet implemented'));
const missing=S.fromPolling(null,{enabled:true,status:'idle',counts:{saved:22},alarmArmed:true});assert.equal(missing.monitor.counts.indexedChats,null);assert.match(S.monitorSummary(missing.monitor),/unknown/);
assert.equal(S.fromLegacy(null,null,null).activity.code,'MAN');assert.equal(S.fromPolling(null,null).activity.code,'?');assert.equal(S.fromLegacy(null,null,null,{libraryKnown:false}).activity.monitoring,null);
assert.equal(S.fromLegacy(null,null,null,{libraryKnown:false}).activity.code,'?');
assert.equal(S.fromPolling(null,{enabled:true,status:'waiting',lastCode:'VAULT_BUSY',alarmArmed:true}).activity.code,'WAIT');
const rebuilding=S.fromPolling(null,{enabled:true,status:'waiting',lastCode:'V3_INDEX_BUILDING',alarmArmed:true,headIndexProgress:{state:'building',processed:128,total:300,indexed:90,evidence:'derived_only'}});
assert.equal(rebuilding.activity.code,'WAIT');assert.equal(rebuilding.monitor.flags.blocked,false);assert.match(S.monitorSummary(rebuilding.monitor),/rebuilding local index/);assert.match(S.monitorDetails(rebuilding.monitor),/128 \/ 300 record directories/);
const derived=S.fromPolling(null,{enabled:true,status:'idle',alarmArmed:true,trackedChats:300,queue:0,headIndexProgress:{state:'ready',indexed:300,evidence:'derived_only'},scanStats:{verificationPending:280},captureProgress:{indexed:300,indexedContractCurrent:300,contractCurrent:20,contractPending:280,evidence:'derived_only'}});
assert.match(S.monitorSummary(derived.monitor),/280 awaiting local verification/);
assert.match(S.monitorDetails(derived.monitor),/Derived local index: 300 heads/);assert.match(S.monitorDetails(derived.monitor),/20 positively checked in the scan/);assert.match(S.monitorDetails(derived.monitor),/local verification pending 280/);assert.doesNotMatch(S.monitorDetails(derived.monitor),/300 current/);

assert.equal(S.fromPolling(null,{enabled:true,status:'waiting',lastCode:'WAIT_TAB',alarmArmed:true}).activity.code,'WAIT');
assert.equal(S.fromPolling(null,{enabled:false,status:'paused',alarmArmed:false,counts:{conflict:2}}).activity.code,'MAN');
const oldConflict={enabled:true,status:'idle',alarmArmed:true,counts:{saved:20,conflict:28},resourceConflicts:0,activeCaptureConflicts:0};
assert.equal(S.fromPolling(null,oldConflict).activity.code,'IDLE');
assert.equal(S.fromPolling(null,{...oldConflict,resourceConflicts:1}).activity.code,'ATT');
assert.equal(S.fromPolling(null,{...oldConflict,resourceConflicts:1,resourceActionRequired:0}).activity.code,'IDLE');
assert.equal(S.fromPolling(null,{...oldConflict,resourceConflicts:1,resourceActionRequired:1}).activity.code,'ATT');
assert.equal(S.fromPolling(null,oldConflict,{librarySupported:true,library:{enabled:true,job:{status:'waiting',lastCode:'WAIT_TAB',autoRetry:true}}}).activity.code,'WAIT');
assert.equal(S.fromPolling(null,oldConflict,{librarySupported:true,library:{enabled:true,job:{status:'paused',lastCode:'VAULT_PERMISSION_REQUIRED'}}}).activity.code,'ATT');
assert.equal(S.fromPolling(null,{...oldConflict,activeCaptureConflicts:1}).activity.code,'ATT');
assert.equal(S.fromPolling(null,oldConflict).monitor.counts.captureConflicts,28);
const trashJob={action:'move',status:'complete',active:false,done:1,total:1,message:'Finished 1 selected items.'};
assert.match(S.trashSummary(S.trash([trashJob])),/Move to Trash · complete · 1\/1/);
assert.equal(S.trashSummary(S.trash([])),'');
assert.match(S.trashSummary(S.trash([{...trashJob,action:'purge',createdAt:'2026-12-01',finishedAt:'2026-12-07'},{...trashJob,createdAt:'2026-12-03',finishedAt:'2026-12-06'}])),/Delete · complete/);
assert.match(S.trashSummary(S.trash([{...trashJob,action:'move_restored'}])),/Move to Trash · complete/);
assert.equal(S.fromPolling(null,oldConflict,{trashSupported:true,trashKnown:true,trash:[{...trashJob,status:'waiting',active:true,lastCode:'VAULT_BUSY'}]}).activity.code,'WAIT');
assert(!S.safeLine('Bearer secret https://example.com/private?token=secret').includes('secret'));
const dom=()=>{const nodes={};return {getElementById:k=>nodes[k]??(nodes[k]={textContent:'',classList:{toggle(){}}})};};
const d1=dom(),d2=dom();U.paintManual(d1,legacy.manual);U.paintManual(d2,polling.manual);assert.equal(d1.getElementById('manualSummary').textContent,d2.getElementById('manualSummary').textContent);assert.equal(d2.getElementById('progress').value,1);assert.match(d2.getElementById('log').textContent,/Chat saved/);
U.paintMonitor(d2,polling.monitor);assert.match(d2.getElementById('monitorDetails').textContent,/Scheduler: armed/);assert.match(d2.getElementById('syncLog').textContent,/Chat capture saved/);
assert(!read('ui/worker-ui.js').includes('function pollingWidget('));assert(read('panel.js').includes('U.paintMonitor(document'));assert(read('ui/polling-monitor.js').includes('paintMonitor(document'));assert(read('ui/snapshot-vault.js').includes('paintManual(document'));
console.log('PASS: pure versioned status contract, index vs capture semantics, honest unknown/unavailable states, common UI projection and polling histories');

assert.notEqual(S.fromLegacy({status:'failed',active:false},null,null).activity.code,'ATT');
assert.equal(S.fromLegacy({status:'review_required',active:false},null,null).activity.code,'ATT');

// Library-only is valid; do not label it as Chat monitoring.
{const S=require('../contracts/status');
for(const [chat,library,expected] of [
 [false,false,'Monitoring disabled'],[true,false,'Chat monitoring enabled; Library off'],
 [false,true,'Library monitoring enabled; Chat off or paused'],[true,true,'Chat and Library monitoring enabled']]){
 assert.equal(S.monitoringSummary(S.fromLegacy(null,{enabled:library},{enabled:chat,status:'idle'})),expected);
}
assert.equal(S.monitoringSummary(S.fromLegacy(null,null,{enabled:true},{libraryKnown:false})),'Monitoring status partially unavailable');}
