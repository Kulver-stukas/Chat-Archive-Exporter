'use strict';
const assert=require('node:assert/strict');
require('../contracts/capability-catalog.js');require('../contracts/capabilities.js');require('../contracts/provider.js');
const C=require('../contracts/background.js'),M=require('../lib/background-monitor.js');

function fixture(){
 const initial=Date.parse('2026-12-06T12:00:00Z');
 let clock=initial,alarm=null,wake=null,reads=0,writes=0,fail=null,items=[],inventoryGate=null;
 const store={},records={},alarmCalls=[];
 const options={provider:'fixture',account:'account',tabId:7,enrollment:'all'};
 const io={
  validAccount:a=>a==='account',get:async k=>structuredClone(k===null?store:{[k]:store[k]}),
  set:async data=>Object.assign(store,structuredClone(data)),getAlarm:async()=>alarm,
  createAlarm:async(name,when)=>{assert(when>=clock+60000,'Chrome 116 alarm floor');alarm={name,scheduledTime:when};alarmCalls.push({...alarm});},
  clearAlarm:async()=>{alarm=null;},wake:at=>{wake=at;},verify:async()=>{},bind:async()=> 'vault',directory:async()=> 'vault',index:async()=>records,
  inventory:async()=>{
   reads++;assert(alarm?.scheduledTime>clock,'a recovery alarm must exist before long I/O');
   if(inventoryGate)await inventoryGate;
   if(fail){const e=fail;fail=null;throw e;}
   clock+=2000;return {tabId:7,items:structuredClone(items),coverage:{complete:false}};
  },
  capture:async(s,dir,item,check)=>{check();writes++;clock+=4000;records[item.id]={title:item.title,updated:item.updated,project_id:item.projectId,archived:item.archived};return {status:'saved'};}
 };
 const make=()=>M.create({id:'fixture',io,capabilities:{monitoring:'polling_beta'},now:()=>clock});
 let m=make();
 return {
  options,store,records,alarmCalls,io,initial,
  get monitor(){return m;},get now(){return clock;},set now(at){clock=at;},get alarm(){return alarm;},set alarm(a){alarm=a;},get wake(){return wake;},get reads(){return reads;},get writes(){return writes;},
  set items(rows){items=rows;},set fail(e){fail=e;},set gate(g){inventoryGate=g;},
  row(id,updated=clock-90000){return {id,title:'Synthetic '+id,created:new Date(initial-3600000).toISOString(),updated:new Date(updated).toISOString(),projectId:'',projectMembershipKnown:true,archived:false};},
  restart(){m=make();return m;},
  async state(){return m.inspectCached('account');},
  async fire(){assert(alarm,'alarm exists');clock=alarm.scheduledTime;alarm=null;await m.tick();},
  event(extra={}){return C.event({entity:'workspace',action:'activity',evidence:'hint',id:'workspace',at:clock,reason:'route',...extra});}
 };
}

(async()=>{
 // A two-second inventory must not turn each two-minute deadline into three
 // minutes because of the phase of a previous repeating alarm.
 const f=fixture();assert.equal(await f.monitor.hasEnabled(),false);
 assert.equal(await f.monitor.canObserveActivity(7),false);
 await f.monitor.enable(f.options);assert.equal(await f.monitor.hasEnabled(),true);
 assert.equal(await f.monitor.canObserveActivity(7),true);
 await f.monitor.tick();let previous=await f.state();
 assert.equal(f.alarm.periodInMinutes,undefined);
 assert.equal(f.alarm.scheduledTime,previous.lastScan+120000);
 for(let n=0;n<4;n++){
  await f.fire();const current=await f.state();
  assert.equal(current.lastScan-previous.lastScan,122000);
  assert.equal(current.lastScanMs,2000);assert.equal(current.lastScanLagMs,0);
  assert.equal(f.alarm.scheduledTime,current.nextScan);previous=current;
 }
 // Upgrade an already enabled periodic .10 schedule, preserving its state.
 f.alarm={name:f.monitor.alarm,scheduledTime:f.now+58000,periodInMinutes:1};
 f.restart();await f.monitor.startup();
 assert.equal(f.alarm.periodInMinutes,undefined);
 assert.equal(f.alarm.scheduledTime,previous.nextScan);
 assert.equal((await f.state()).scanHistory.length,5);
 // An earlier one-shot recovery wake survives cold startup and ordinary hints.
 const early=f.now+60000;f.alarm={name:f.monitor.alarm,scheduledTime:early};
 f.restart();await f.monitor.startup();assert.equal(f.alarm.scheduledTime,early);
 await f.monitor.activity(f.options,f.event({reason:'heartbeat'}));
 assert.equal(f.alarm.scheduledTime,early);assert.equal((await f.state()).nextScan,previous.nextScan);

 // Unsettled metadata is never captured just because a page reports activity.
 const settled=fixture();settled.items=[settled.row('fresh',settled.now-30000)];
 await settled.monitor.enable(settled.options);await settled.monitor.tick();
 let s=await settled.state();assert.equal(s.scanStats.unsettled,1);assert.equal(settled.writes,0);
 assert.equal(settled.alarm.scheduledTime,s.lastScan+60000);
 await settled.monitor.activity(settled.options,settled.event({entity:'conversation',id:'fresh',streaming:false,signature:'not-proof'}));
 await settled.monitor.tick();assert.equal(settled.writes,0);
 await settled.fire();s=await settled.state();assert.equal(settled.writes,1);assert.equal(s.lastScanLagMs,0);

 // Coalesce signals without resetting debounce; retain privacy-safe diagnostics.
 const h=fixture();await h.monitor.enable(h.options);await h.monitor.tick();
 const lastScan=(await h.state()).lastScan;h.now=lastScan+90000;
 const due=h.now+5000;
 await h.monitor.activity(h.options,h.event());assert.equal((await h.state()).nextWorkAt,due);assert.equal(h.wake,due);
 h.now+=1000;await h.monitor.activity(h.options,h.event({reason:'sidebar'}));
 assert.equal((await h.state()).nextWorkAt,due);assert.equal(h.wake,due);
 await h.monitor.activity(h.options,h.event({entity:'conversation',id:'private-id',streaming:true,signature:'private-signature'}));
 const signalled=await h.state();assert.equal(signalled.nextWorkAt,due);
 assert.equal(signalled.signalCount,3);assert.equal(signalled.lastSignal.streaming,true);
 assert(!JSON.stringify(signalled.signalHistory).includes('private-'));
 h.now=due;await h.monitor.tick();assert.equal(h.reads,2);
 assert.equal((await h.state()).nextScan,(await h.state()).lastScan+120000);
 // Mere streaming or a heartbeat does not advance the periodic inventory.
 const normalDue=(await h.state()).nextScan;
 await h.monitor.activity(h.options,h.event({entity:'conversation',id:'other',streaming:true}));
 await h.monitor.activity(h.options,h.event({reason:'heartbeat'}));
 assert.equal((await h.state()).nextScan,normalDue);
 for(let n=0;n<30;n++)await h.monitor.activity(h.options,h.event({reason:'heartbeat'}));
 assert.equal((await h.state()).signalHistory.length,24);

 // Invalid, observed and destructive event payloads never acquire write rights.
 const before=h.reads;
 assert.equal((await h.monitor.activity({...h.options,provider:'foreign'},h.event())).accepted,false);
 assert.equal((await h.monitor.activity(h.options,{...h.event(),schema:'foreign'})).accepted,false);
 assert.equal((await h.monitor.activity(h.options,{...h.event(),evidence:'observed'})).accepted,false);
 assert.equal((await h.monitor.activity(h.options,{...h.event(),action:'deleted'})).accepted,false);
 assert.equal((await h.monitor.activity(h.options,{...h.event(),at:NaN})).accepted,false);
 assert.equal(h.reads,before);assert.equal(h.writes,0);
 await h.monitor.pause(h.options);const count=(await h.state()).signalCount;
 assert.equal((await h.monitor.activity(h.options,h.event())).reason,'disabled');
 assert.equal((await h.state()).signalCount,count);assert.equal(h.alarm,null);assert.equal(h.wake,null);

 // Signals and restart cannot drain a queue more often than once per minute.
 const q=fixture(),qRows=[q.row('one'),q.row('two')];q.items=qRows;
 await q.monitor.enable(q.options);await q.monitor.tick();s=await q.state();
 assert.equal(q.writes,1);const captureDue=s.lastCapture+60000;
 assert.equal(s.nextWorkAt,captureDue);
 await q.monitor.activity(q.options,q.event());await q.monitor.tick();assert.equal(q.writes,1);
 q.restart();await q.monitor.startup();q.now=captureDue-1;await q.monitor.tick();assert.equal(q.writes,1);
 q.now=captureDue;await q.monitor.tick();assert.equal(q.writes,2);
 // Draining the final queued item may expose an overdue activity inventory.
 // That inventory can run now, but its newly discovered candidate must retain
 // the yield deadline from the previous capture rather than resetting it.
 const lastQueuedCapture=(await q.state()).lastCapture;
 q.items=[...qRows,q.row('three')];await q.monitor.tick();
 assert.equal(q.reads,2);assert.equal(q.writes,2);assert.equal((await q.state()).queue,1);
 assert.equal((await q.state()).nextWorkAt,lastQueuedCapture+60000);
 q.now=lastQueuedCapture+59999;await q.monitor.tick();assert.equal(q.writes,2);
 q.now=lastQueuedCapture+60000;await q.monitor.tick();assert.equal(q.writes,3);

 // The retry deadline dominates foreground hints, pause/resume and worker restart.
 const r=fixture();await r.monitor.enable(r.options);
 r.fail=Object.assign(Error('Rate limited'),{httpStatus:429,retryAfterMs:480000});
 await r.monitor.tick();s=await r.state();const retry=s.retryAt;
 assert.equal(s.lastCode,'HTTP_429');assert.equal(retry,r.now+480000);
 assert.equal(await r.monitor.canObserveActivity(7),false);assert.equal(await r.monitor.canObserveActivity(99),false);
 await r.monitor.activity(r.options,r.event());assert.equal((await r.state()).nextWorkAt,retry);
 assert.equal(r.wake,null);r.now+=60000;r.restart();await r.monitor.startup();await r.monitor.tick();assert.equal(r.reads,1);
 await r.monitor.pause(r.options);await r.monitor.enable(r.options);await r.monitor.activity(r.options,r.event());await r.monitor.tick();
 assert.equal(r.reads,1);assert.equal((await r.state()).retryAt,retry);assert.equal((await r.state()).signalCount,2);
 r.now=retry;await r.monitor.tick();assert.equal(r.reads,2);assert.equal((await r.state()).retryAt,null);

 // A scope-verification 429 is also durable. Unknown-tab rate limits apply
 // conservatively to enabled provider scopes without changing their bindings.
 const access=fixture();access.items=[access.row('one'),access.row('two')];
 await access.monitor.enable(access.options);await access.monitor.tick();
 const accessBefore=await access.state(),key=M.KEY+C.identity('fixture','account');
 const binding=structuredClone(access.store[key]);
 await access.monitor.activityAccessFailure(99,Object.assign(Error('Rate limited'),{httpStatus:429,retryAfterMs:480000}));
 const accessRetry=access.now+480000;
 s=await access.state();assert.equal(s.retryAt,accessRetry);assert.equal(s.failureHistory.at(-1).stage,'activity_scope');
 assert.equal(s.lastCode,'HTTP_429');assert.equal(s.queue,accessBefore.queue);assert.deepEqual(s.counts,accessBefore.counts);
 assert.equal(access.store[key].handle,binding.handle);assert.equal(access.store[key].since,binding.since);assert.equal(access.store[key].tabId,binding.tabId);
 access.restart();await access.monitor.startup();assert.equal(await access.monitor.canObserveActivity(7),false);
 assert.equal(await access.monitor.canObserveActivity(99),false);access.now=accessRetry-1;await access.monitor.tick();
 assert.equal(access.reads,1);assert.equal(access.writes,1);
 await access.monitor.activityAccessFailure(7,Object.assign(Error('Authentication required'),{httpStatus:401}));
 assert.equal((await access.state()).retryAt,access.now+60000,'later verification failure may extend but never shorten cooldown');

 // If a watchdog fires during long I/O, install another durable wake before
 // returning rather than consuming the only recovery alarm.
 const w=fixture();await w.monitor.enable(w.options);let release;
 w.gate=new Promise(resolve=>{release=resolve;});const running=w.monitor.tick();
 await new Promise(resolve=>setImmediate(resolve));assert(w.alarm);
 w.now=w.alarm.scheduledTime;w.alarm=null;await w.monitor.tick();assert(w.alarm?.scheduledTime>w.now);
 release();await running;assert.equal((await w.state()).status,'idle');
 console.log('PASS: deadline polling, periodic upgrade, watchdog recovery, typed activity coalescing, bounded diagnostics, settlement, queue yield, restart and retry barriers');
})().catch(error=>{console.error(error);process.exitCode=1;});
