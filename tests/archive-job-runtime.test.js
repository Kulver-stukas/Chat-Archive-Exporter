'use strict';
const assert=require('node:assert/strict'),R=require('../lib/archive-job-runtime');
(async()=>{
 const q=R.serial(),trace=[];await Promise.allSettled([q(async()=>{trace.push(1);throw Error('failed');}),q(async()=>trace.push(2))]);assert.deepEqual(trace,[1,2]);
 let release;const held=q(()=>new Promise(r=>release=r));await assert.rejects(q.tryRun(()=>{throw Error('unreachable');}),e=>e.code==='VAULT_BUSY');release();await held;assert.equal(await q.tryRun(()=>42),42);
 let time=1000,seq=0,run=0;const timers=new Map(),io={now:()=>time,set:(fn,ms)=>{const id=++seq;timers.set(id,{fn,at:time+ms});return id;},clear:id=>timers.delete(id)};
 const t=R.wakeTimer(()=>run++,io);t.wake(100);t.wake(200);assert.equal([...timers.values()][0].at,1100);t.wake(50);assert.equal(timers.size,1);assert.equal([...timers.values()][0].at,1050);[...timers.values()][0].fn();assert.equal(run,1);assert(!t.pending());
 assert.equal(R.retryDelay({httpStatus:429,retryAfterMs:900000}),900000);assert.equal(R.retryDelay({code:'API_COOLDOWN'}),300000);
 assert.deepEqual(R.dueRows([{at:2},{at:1},{at:3}],{deadline:x=>x.at,order:(a,b)=>a.at-b.at,now:2}),[{at:1},{at:2}]);
 let alarm=null,create=0,needed=true;const arm=R.periodic({name:'fixture',needed:()=>needed,alarms:()=>({get:async()=>alarm,create:async(_,o)=>{alarm=o;create++;},clear:async()=>{alarm=null;}})});await Promise.all([arm(),arm()]);assert.equal(create,1);needed=false;await arm();assert.equal(alarm,null);
 let wakeAt=null,due=[time+50000];const deadlines=R.deadlines({name:'deadline',due:()=>due,now:()=>time,io:{getAlarm:async()=>alarm,createAlarm:async(_,when)=>{alarm={scheduledTime:when};},clearAlarm:async()=>{alarm=null;},wake:x=>wakeAt=x}});await deadlines();assert.equal(alarm.scheduledTime,time+60000);assert.equal(wakeAt,null);due=[time+20000];await deadlines();assert.equal(wakeAt,time+20000);due=[];await deadlines();assert.equal(alarm,null);
 const H=R.host([{startup:()=>{throw Error('lane failed');}},{startup:()=>trace.push(3),alarm:n=>trace.push(n)}]);const result=await H.startup();assert.equal(result[0].status,'rejected');assert.equal(result[1].status,'fulfilled');await H.alarm('catalog');assert.deepEqual(trace,[1,2,3,'catalog']);
 const drained=await R.localDrain({now:()=>time,maxMs:10,run:async({check,complete})=>{check();time+=12;complete();check();throw Error('unreachable');}});
 assert.equal(drained.state,'blocked');assert.equal(drained.code,'LOCAL_DRAIN_BUDGET');assert.equal(drained.handled,1);
 const settled=await R.localDrain({now:()=>time,maxMs:10,run:async({check,complete})=>{check();time+=12;complete();return 'complete';}});
 assert.equal(settled.state,'complete');assert.equal(settled.handled,1,'already committed operation still settles');
 console.log('PASS: shared queue, timer policies, alarm coalescing, deadlines, Retry-After and isolated job lanes');
})().catch(e=>{console.error(e);process.exitCode=1;});
