'use strict';
const assert=require('node:assert/strict');
const {maintenance}=require('../lib/vault-access');
const diagnostics=require('../lib/provider-diagnostics');
globalThis.CAEUIState={async reviewReceiptBatches(step,{check}){
 await check();const result=await step();await check();return result;
}};
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const dir={},other={},account='fixture',binding={dir,account,context:1};
  let current=dir,writes=0,change=false,fail=false;
  const events=[],store={
   async useWorkspace(prefix,a){assert.equal(a,account);assert.equal(prefix,'scope');},
   async reconcileVerifiedReceipts(){if(fail)throw Error('read failed');return ++writes;},
   async trashChat(id,record,{evidence}){writes++;return evidence;}
  };
  const writer={
   storage:{providerId:provider,validAccount:a=>a===account},
   restoreWorkspaceDirectory:async()=>current,verifySameDirectory:async(a,b)=>{if(a!==b)throw Error('changed');},
   inspectWriterClaims:async()=>[{}],clearWriterClaims:async(h,r,yes,a,validate)=>{
    if(change)current=other;
    await validate();return ++writes;
   },
   inspectMaintenanceClaims:async()=>[{}],clearMaintenanceClaims:async()=>++writes,
   acquireLock:async()=>{events.push('lock');return async()=>events.push('unlock');},
   acquireVaultGuard:async()=>{events.push('guard');if(change)current=other;return async()=>events.push('release');},
   registeredWorkspace:async()=>({prefix:'scope'}),openStore:async()=>store
  };
  const run=(action,opts={})=>maintenance(action,{writer,provider,binding,check:()=>{},...opts});
  const issue=async()=>({review:await run('reviewWriter'),confirmed:true});
  const first=await issue();
  await assert.rejects(run('clearWriter',{...first,confirmed:false}));
  await assert.rejects(run('clearWriter',first));
  await assert.rejects(run('clearWriter',{...await issue(),binding:{...binding,context:2}}));
  await assert.rejects(run('clearWriter',{...await issue(),provider:'other'}));
  await assert.rejects(run('clearLocks',await issue()));
  let stale=await issue();current=other;
  await assert.rejects(run('clearWriter',stale),/changed/);current=dir;
  await assert.rejects(run('clearWriter',stale));
  change=true;await assert.rejects(run('clearWriter',await issue()),/changed/);current=dir;
  await assert.rejects(run('receipts'),/changed/);
  assert.deepEqual(events.splice(0),['lock','guard','release','unlock']);
  current=dir;change=false;fail=true;
  await assert.rejects(run('receipts'),/read failed/);
  assert.deepEqual(events.splice(0),['lock','guard','release','unlock']);
  fail=false;
  const move={prefix:'scope',complete:true,id:'id',record:{},response:{id:'id',state:'deleted'}};
  for(const patch of [{complete:false},{prefix:'other'},{response:{id:'other',state:'deleted'}},{response:{id:'id',state:'live'}}])
   await assert.rejects(run('move',{confirmed:true,move:{...move,...patch}}));
  assert.equal(writes,0);
  assert.equal(await run('move',{move,confirmed:true}),'provider_flag');
  move.response.state='unavailable';
  assert.equal(await run('move',{move,confirmed:true}),'user_confirmed');
  assert.equal(await run('receipts'),3);
  const single=await issue();
  const results=await Promise.allSettled([run('clearWriter',single),run('clearWriter',single)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(await run('clearLocks',{confirmed:true,review:await run('reviewLocks')}),5);
  const payload={schema:'cae.provider-diagnostics.v1',provider,scopeVerified:true,account:'PRIVATE',events:[
   {kind:'http',name:'/backend-api/conversation/PRIVATE?token=PRIVATE',outcome:'ok',data:'PRIVATE'},
   {kind:'operation',name:'CAE_LIST',outcome:'error',code:'PRIVATE',coverage:{activeChats:true,extra:'PRIVATE'}},
   {kind:'operation',name:'PRIVATE',outcome:'ok'}]};
  const report=diagnostics.report(provider,payload);
  assert.equal(report.events.length,2);assert(!JSON.stringify(report).includes('PRIVATE'));
  assert.throws(()=>diagnostics.report('other',payload));
  console.log('PASS',provider,'maintenance scope, replay, guard release, evidence and redaction');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
