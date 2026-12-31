'use strict';
const assert=require('node:assert/strict'),{createEnvironment}=require('./manual-fixtures');
const setup=()=>{const e=createEnvironment({working:true});e.C.selectWorkingQueues();return e;};
const options=(e,key,ids)=>e.opts('manual-control-'+key,ids.map(id=>e.chat(id)),'download');
const submit=(e,key,ids)=>e.C.submit(options(e,key,ids));
const edit=async(e,id,values)=>e.S.put(Object.assign(await e.S.get(id),values));
const reload=e=>{e.reload();e.C.selectWorkingQueues();return e.C.startup();};
async function admission(){
 for(const status of ['error','storage_error','delivery_uncertain','download_failed','queued','completed','cancelled','legacy']){
  const e=setup(),a=await submit(e,1,[1]);
  await edit(e,a.id,status==='legacy'?{status:'error',capture_contract:null}:{status});
  await reload(e);
  if(!['queued'].includes(status))assert(!await e.C.hasActive(),status);
  const b=await submit(e,2,[2,3]);
  const rows=await e.C.list(e.account,'chatgpt',b.id);
  assert.equal(rows.job.id,b.id);assert.equal(rows.items.length,status==='legacy'?1:2);
  assert.equal((await e.C.list('another-account','chatgpt')).items.length,0);
  await assert.rejects(e.C.cancel(b.id,'chatgpt','another-account'));
  await assert.rejects(submit(e,3,[3,4]),/already accepted/);
  assert.equal((await submit(e,2,[2,3])).id,b.id);
  await assert.rejects(submit(e,2,[3,4]),/mismatch/);
  if(rows.job.parkedCount){
   assert.equal(rows.job.activeCount,1);
   assert.equal(await e.C.dismiss(a.id,'chatgpt',e.account).then(()=>true,()=>false),['error','storage_error'].includes(status));
   assert.equal(e.downloads.length,0);
  }
 }
 const e=setup();
 for(let i=0;i<8;i++){const a=await submit(e,i,[i+1]);await edit(e,a.id,{status:'error'});}
 const j=await submit(e,9,[20]);assert.equal((await e.C.inspect(e.account)).parkedCount,8);
 const race=await Promise.allSettled([submit(e,10,[50,51]),submit(e,11,[51,52])]);
 assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
 await assert.rejects(e.C.dismiss(j.id,'chatgpt',e.account));
 await assert.rejects(e.C.retry('manual-control-1','chatgpt',e.account,{status:'delivery_uncertain',attempt:0}));
 console.log('PASS admission, overlap, idempotency, durable review, isolation and capacity');
}
async function interrupt(){
 const e=setup(),a=await submit(e,1,[1,2]);
 let unblock,arrived;
 const ready=new Promise(r=>{arrived=r;});
 e.onCall=type=>{if(type==='CAE_GET_CHAT')return new Promise(r=>{unblock=r;arrived();});};
 const tick=e.C.tick();await ready;
 const b=await submit(e,2,[3]);
 await e.C.cancel(b.id,'chatgpt',e.account);
 assert(e.C.isRunning());
 await e.C.cancel(a.id,'chatgpt',e.account);await tick;
 assert(!e.C.isRunning());unblock();e.onCall=null;
 for(let i=0;i<3;i++)await e.C.tick();
 assert.equal((await e.S.get(a.id)).status,'cancelled');
 assert.equal((await e.S.get(b.id)).status,'cancelled');
 assert.equal((await e.S.entries(a.id)).length,0);assert.equal(e.downloads.length,0);
 assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT').length,1);
 console.log('PASS hung read, unrelated Stop, late completion and no unrequested delivery');
}
async function scheduling(){
 const e=setup(),policy=e.box.CAEManualQueue,ctl=policy.create();
 const small={id:'1',items:[{}],destination:'download',phase:'chats',exportSelection:{uploadedFiles:false,generatedFiles:false}};
 const big={...small,id:'2',items:[{},{}]};
 assert.deepEqual(Array.from({length:4},()=>ctl.pick([big,small],()=>false).id),['1','1','1','2']);
 const typed={...big,provider:'chatgpt',account:e.account,status:'typed_paused',destination:'vault',items:[{id:'c'}]};
 assert.throws(()=>policy.admit([typed],{...typed,id:'3',items:[{id:'d'}]},8),/Working Vault/);
 assert.doesNotThrow(()=>policy.admit([typed],{...typed,id:'3',items:[{id:'d'}],destination:'download'},8));
 const heavy=await submit(e,'heavy',[1,2,3,4]);
 let light;
 e.onCall=async type=>{
  if(type==='CAE_GET_CHAT'&&!light)light=await e.C.submit({...options(e,'light',[5]),batchPreferences:{uploadedFiles:false,generatedFiles:false}});
 };
 await e.C.tick();assert.equal((await e.S.get(heavy.id)).chat_index,0);
 e.downloadState='complete';await e.C.tick();await e.C.tick();
 assert.equal((await e.S.get(light.id)).status,'completed');
 assert.equal((await e.S.get(heavy.id)).chat_index,0);
 for(let i=0;i<10&&await e.C.hasActive();i++)await e.C.tick();
 assert.equal((await e.S.get(heavy.id)).status,'completed');
 assert.equal(e.downloads.length,2);
 console.log('PASS real short download preempts at checkpoint, both jobs finish, typed writer fence');
}
async function timeout(){
 const e=setup(),j=await submit(e,1,[1]);
 let deadline;
 e.box.setTimeout=(fn,delay)=>{if(delay===40000)deadline=fn;else if(delay===1400)queueMicrotask(fn);return 1;};
 e.onCall=type=>{if(type==='CAE_GET_CHAT'){deadline();return new Promise(()=>{});}};
 await e.C.tick();
 assert.equal((await e.S.get(j.id)).status,'error');assert.equal(await e.box.chrome.alarms.get(e.C.ALARM),undefined);
 e.onCall=null;await e.C.retry(j.id,'chatgpt',e.account);
 assert(await e.box.chrome.alarms.get(e.C.ALARM));await e.C.tick();await e.C.tick();assert.equal(e.downloads.length,1);
 console.log('PASS watchdog parks without idle alarm, Retry rearms execution');
}
(async()=>{
 const expiry=setTimeout(()=>{throw Error('Manual queue test stalled');},20000);
 try{await admission();await interrupt();await scheduling();await timeout();}finally{clearTimeout(expiry);}
})().catch(e=>{console.error(e);process.exitCode=1;});
