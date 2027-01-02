'use strict';
const assert=require('node:assert/strict');
require('../ui/next/port');require('../ui/next/live');require('../tools/ui1/fake');
require('../contracts/pages');require('../lib/page-controller');
const N=global.CAEUI1;
(async()=>{
 for(const provider of ['chatgpt','claude']){
  let ctx={verified:true,accountId:'acct',epoch:3,tabId:4},rootId='A',mode='ok',calls=0;
  global.ChatArchiveManualStore={workingFolders:async()=>({rootId}),bind(){},clearPayload(){}};
  global.chrome={runtime:{sendMessage:async m=>{
   calls++;assert.deepEqual(m,{type:'CAE_WORKING_BATCH_STATUS',provider,account:'acct',rootId:'A'});
   if(mode==='switch')rootId='B';
   if(mode==='epoch')ctx={...ctx,epoch:4};
   if(mode==='hang')return new Promise(()=>{});
   return {progress:{state:'partial',saved:8,skipped:1,remaining:2,handle:'private'}};
  }}};
  const context=()=>ctx,api=N.live(provider,context,()=>rootId,global.CAEPageController.vault(provider,context),50);
  const sample=N.fake(provider,1),read=(a,id='jobs.batchStatus')=>a.port.query(N.request(a.scope(),id));
  const real=await read(api),fake=await read(sample);
  assert.equal(real.status,'ok');assert.equal(real.data.total,11);assert.deepEqual({...real.data,revision:fake.revision},fake.data);
  assert.equal((await read(api,'jobs.list')).error.code,'UNSUPPORTED');
  assert.equal((await api.port.query(N.request({...api.scope(),provider:'other'},'jobs.batchStatus'))).error.code,'STALE_SCOPE');
  assert.equal(calls,1);
  for(mode of ['hang','switch','epoch']){
   rootId='A';assert.equal((await read(api)).error.code,mode==='hang'?'UNAVAILABLE':'STALE_SCOPE');
  }
  const req=N.request(sample.scope(),'preferences.update',{changes:{theme:true}},'execute',1);
  const result=await sample.port.execute(req);assert.equal(result.revision,2);assert.deepEqual(await sample.port.execute(req),result);
  const save=N.request(sample.scope(),'chats.selected',{snapshotId:'2',items:[{id:'chats1',revision:1}]},'execute',2);
  assert.equal((await sample.port.execute(save)).status,'accepted');
  sample.setAccess('blocked');assert.equal((await sample.port.execute(save)).error.code,'ACCESS_REQUIRED');
  sample.tick();assert.equal((await read(sample,'jobs.list')).data.jobs[0].state,'waitingAccess');
  sample.setAccess('write');sample.tick();assert.equal((await read(sample,'jobs.list')).data.jobs[0].state,'completed');
  req.payload={};assert.equal((await sample.port.execute(req)).error.code,'KEY_REUSED');
 }
 assert.equal(N.normalize({state:'unavailable'}).errorCode,'UNAVAILABLE');
 assert.equal(N.normalize({state:'interrupted'}).inspectRequired,true);
 console.log('PASS UI1 page bridge, fixture parity, replay, timeout and stale scope');
})().catch(e=>{console.error(e);process.exitCode=1});
