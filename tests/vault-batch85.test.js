'use strict';
const {assert}=require('./fsa-v3-fixture');
require('../lib/working-vault');
const create=global.CAEWorkingVault.createBatches;
(async()=>{
 const rows={},session={set:async o=>Object.assign(rows,structuredClone(o)),get:async k=>({[k]:rows[k]})};
 const o={provider:'claude',account:'one',operationId:'test1',action:'uploads',handle:'handle1'};
 let resume,entered;const started=new Promise(r=>entered=r);
 const manager=create(async(opts,progress)=>{
  await progress('readback',{saved:10,skipped:0,remaining:1});entered();
  await new Promise(r=>resume=r);
  return {state:'partial',saved:10,remaining:1};
 },session,()=>new Promise(()=>{}));
 const job=manager.submit(o);await started;
 assert.equal((await manager.status(o)).saved,10);
 assert.equal((await manager.status({...o,account:'two'})).state,'none');
 await assert.rejects(manager.submit({...o,operationId:'test2',handle:'handle2'}),/already running/);
 const restarted=create(null,session,null);
 assert.equal((await restarted.status(o)).state,'interrupted');
 resume();assert.equal((await job).state,'partial');
 assert.equal((await restarted.status(o)).stage,'settled');
 const broken=create(async()=>{throw Error('interruption');},session,async()=>{});
 await assert.rejects(broken.submit(o),/interruption/);
 assert.equal((await broken.status(o)).state,'failed');
 console.log('PASS status survives panel loss, session restart, concurrent admission and stalled cleanup');
})().catch(e=>{console.error(e);process.exitCode=1;});
