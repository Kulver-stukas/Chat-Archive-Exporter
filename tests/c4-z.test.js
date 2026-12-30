'use strict';
const assert=require('node:assert/strict');
require('../contracts/storage-status.js');require('../ui/archive-views.js');
require('../ui/workspace-state.js');
const C=require('../contracts/status.js');
const job={typedVault:true,status:'running',destination:'vault',active:true,chatsDone:1,totalChats:2,counts:{saved:1}};
assert.deepEqual(C.fromPolling(job,null).manual.job.chats,{done:1,total:2});
assert.deepEqual(C.fromPolling({...job,typedVault:false,cursor:3,total:4},null).manual.job.chats,{done:3,total:4});
const monitoring=C.fromPolling(null,{enabled:true,alarmArmed:true,status:'idle'});
assert.equal(C.withVaultAccess(monitoring,'prompt').activity.code,'ATT');
assert.notEqual(C.withVaultAccess(monitoring,'granted').activity.code,'ATT');
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const row=n=>({id:provider+'-'+String(n).padStart(8,'0'),title:'test',archived:false,projectId:'',updated:'2026-12-29T00:00:00Z'});
  const t=row(1),u=row(2),z=row(3),rows=[t,u,z];
  const saved={id:t.id,state:'verified',revision:'proof',summary:{...t,captureContract:'current'}};
  let calls=0,active=true,late;
  const read=async ids=>{
   assert(ids.length<=32);
   if(++calls===2)await new Promise(resolve=>late=resolve);
   if(calls===3)throw Error('unavailable');
   return {schema:'cae.chat-evidence.v1',rows:[saved,{id:u.id,state:'missing'},{id:z.id,state:'trash'}]};
  };
  const service=CAEWorkspaceState.evidence(read,()=>active);
  const project=x=>service.project(x,{requiredCaptureContract:'current',search:'test'});
  const filter=archive=>CAEArchiveViews.chatFilter(rows,project,{archive}).map(c=>c.id);
  const check=()=>new Promise(resolve=>service.observe(rows,true,resolve));
  await check();
  assert.deepEqual(filter('saved'),[t.id]);assert.deepEqual(filter('unsaved'),[u.id]);
  assert.deepEqual(filter('archived'),[t.id]);assert.deepEqual(filter('active'),[u.id]);
  assert.match(project(z).note,/Trash/);
  service.observe(rows,true,()=>assert.fail());assert.equal(calls,1);
  t.updated='2026-12-30T00:00:00Z';
  assert.deepEqual(filter('active'),[t.id,u.id]);
  active=false;assert.deepEqual(filter('saved'),[]);active=true;
  service.clear();service.observe(rows,true,()=>assert.fail('stale response'));
  service.clear();late();await new Promise(r=>setImmediate(r));
  assert.deepEqual(filter('unsaved'),[]);
  await check();assert.deepEqual(filter('unsaved'),[]);assert.match(service.summary(),/Incomplete/);
 }
 console.log('PASS v3 evidence, scope invalidation, stale replies, Trash, four filters, typed progress and access');
})().catch(e=>{console.error(e);process.exitCode=1;});
