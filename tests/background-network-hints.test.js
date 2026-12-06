'use strict';
const assert=require('node:assert/strict');
const {boot}=require('./provider-bootstrap');
const b=boot({URL,URLSearchParams}),C=b.CAEBackgroundContract;
function fixture(){
 let now=Date.parse('2026-12-06T12:00:00Z'),alarm=null,identifyCalls=0,inventoryCalls=0,captures=0,failIdentity=null;
 const data={},rows=[],account='fixture-account',options={provider:'claude',account,tabId:7,enrollment:'all'},received=[];
 const io={validAccount:a=>a===account,get:async k=>structuredClone(k===null?data:{[k]:data[k]}),set:async x=>Object.assign(data,structuredClone(x)),
  getAlarm:async()=>alarm,createAlarm:async(name,when)=>{alarm={name,scheduledTime:when};},clearAlarm:async()=>{alarm=null;},wake(){},verify:async()=>{},bind:async()=> 'vault',directory:async()=> 'vault',index:async()=>({}),
  inventory:async()=>{inventoryCalls++;return {tabId:7,items:rows,coverage:{complete:false}};},capture:async()=>{captures++;return {status:'saved'};}};
 const monitor=b.CAEBackgroundMonitor.create({id:'claude',io,capabilities:{monitoring:'polling_beta'},now:()=>now});
 const service=()=>b.CAEBackgroundActivity.create({id:'claude',monitor:{...monitor,activity:async(o,e)=>{received.push(e);return monitor.activity(o,e);}},now:()=>now,
  getTab:async id=>({id,url:'https://claude.ai/',active:true,windowId:1}),focused:async()=>true,watch:async()=>{},identify:async()=>{identifyCalls++;if(failIdentity)throw failIdentity;return {providerId:'claude',observed:true,accountId:account};}});
 return {monitor,service,options,received,get now(){return now;},set now(x){now=x;},get identifyCalls(){return identifyCalls;},get inventoryCalls(){return inventoryCalls;},get captures(){return captures;},set fail(e){failIdentity=e;},
  event(reason,extra={}){return C.event({entity:'conversation',action:'activity',evidence:'hint',id:'bbbbbbbb-1111-4222-8333-000000000001',at:now,reason,streaming:reason==='request_started',...extra});},state:()=>monitor.inspectCached(account)};
}
(async()=>{
 const f=fixture(),s=f.service();await f.monitor.enable(f.options);await f.monitor.tick();const periodic=(await f.state()).nextScan;
 f.now+=70000;assert.equal((await s.hint(7,f.event('request_started'))).accepted,true);assert.equal((await f.state()).nextScan,periodic,'Request start is not completion proof.');
 f.now+=2000;const end=await s.hint(7,f.event('request_completed'));assert.equal(end.accepted,true);assert.equal(end.coalesced,undefined,'A short response completion must not collapse into its preceding start.');
 assert.deepEqual(f.received.map(e=>e.reason),['request_started','request_completed']);assert.equal((await f.state()).nextScan,f.now+5000);assert.equal(f.captures,0,'Network hints only request verification.');
 const completedIdentities=f.identifyCalls;f.now+=1000;assert.equal((await s.hint(7,f.event('request_completed'))).coalesced,true);assert.equal(f.identifyCalls,completedIdentities,'Identical completion callback does not repeat verification.');

 const failure=fixture(),failureService=failure.service();await failure.monitor.enable(failure.options);await failure.monitor.tick();const failureDue=(await failure.state()).nextScan;
 failure.now+=70000;assert.equal((await failureService.hint(7,failure.event('request_failed'))).accepted,true);assert.equal((await failure.state()).nextScan,failureDue,'Failed HTTP request cannot expedite capture/inventory.');await failure.monitor.tick();assert.equal(failure.inventoryCalls,1);assert.equal(failure.captures,0);assert.equal((await failure.state()).lastSignal.reason,'request_failed');

 const limited=fixture(),limitedService=limited.service();await limited.monitor.enable(limited.options);await limited.monitor.tick();limited.now+=70000;
 limited.fail=Object.assign(Error('Rate limited'),{httpStatus:429,retryAfterMs:480000});assert.equal((await limitedService.hint(7,limited.event('request_started'))).accepted,false);const retry=(await limited.state()).retryAt,reads=limited.identifyCalls,inventory=limited.inventoryCalls;
 assert.equal(retry,limited.now+480000);limited.fail=null;limited.now+=2000;assert.equal((await limitedService.hint(7,limited.event('request_completed'))).accepted,false);
 limited.now+=30000;assert.equal((await limitedService.hint(7,limited.event('request_failed'))).accepted,false);await limited.monitor.tick();assert.equal(limited.identifyCalls,reads);assert.equal(limited.inventoryCalls,inventory);assert.equal(limited.captures,0);
 const afterRestart=limited.service();assert.equal((await afterRestart.hint(7,limited.event('request_completed'))).accepted,false,'A new subscription controller must respect durable rate limits.');assert.equal(limited.identifyCalls,reads);
 limited.now=retry-1;await limited.monitor.tick();assert.equal(limited.inventoryCalls,inventory);limited.now=retry;assert.equal((await afterRestart.hint(7,limited.event('request_completed'))).accepted,true);assert.equal(limited.identifyCalls,reads+1);
 console.log('PASS: short request start/completion remain distinct, duplicate completion coalesces, failed hints cannot expedite capture, and 429 suppresses identity/inventory across controller restart');
})().catch(error=>{console.error(error);process.exitCode=1;});
