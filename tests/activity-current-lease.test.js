'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const base=path.join(__dirname,'..'),env=vm.createContext({});
for(const file of ['contracts/background.js','lib/tab-activity.js'])vm.runInContext(fs.readFileSync(path.join(base,file),'utf8'),env,{filename:file});
function harness(){
 let now=100000,next=0;const timers=new Map(),listeners=new Set(),events=new Map(),sent=[];let snapshots=0;
 const runtime={id:'self',onMessage:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)},sendMessage:async m=>{sent.push(m);return {ok:true,result:{accepted:false,reason:'disabled'}};}};
 const document={visibilityState:'visible',addEventListener:(n,f)=>events.set(n,f),removeEventListener:(n,f)=>{if(events.get(n)===f)events.delete(n);}};
 const controller=env.CAEActivityController.create({runtime,document,window:{addEventListener:(n,f)=>events.set(n,f),removeEventListener:(n,f)=>{if(events.get(n)===f)events.delete(n);}},location:{},contract:env.CAEBackgroundContract,
  profile:{conversationSignals:false,snapshot(){snapshots++;return {workspace:{route:'/',signature:'stable'},conversation:null};}},now:()=>now,
  schedule:(fn,ms)=>{const id=++next;timers.set(id,{fn,at:now+ms});return id;},cancel:id=>timers.delete(id)});
 const command=(type,extra={},sender='self')=>{let replies=0;for(const fn of listeners)fn({type,...extra},{id:sender},()=>replies++);return replies;};
 const step=ms=>{const until=now+ms;for(;;){const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>until)break;timers.delete(next[0]);now=next[1].at;next[1].fn();}now=until;};
 return {controller,runtime,document,events,timers,listeners,sent,command,step,snapshots:()=>snapshots};
}
(async()=>{
 const h=harness();h.controller.install();h.controller.install();assert.equal(h.listeners.size,1);assert.equal(h.timers.size,0);assert.equal(h.snapshots(),0);
 assert.equal(h.command('CAE_ACTIVITY_CURRENT',{subscriberId:'ui',enabled:true},'foreign'),0);assert.equal(h.timers.size,0);
 assert.equal(h.command('CAE_ACTIVITY_CURRENT',{subscriberId:'invalid/id',enabled:true}),0);assert.equal(h.timers.size,0);
 h.command('CAE_ACTIVITY_CURRENT',{subscriberId:'panel_1',enabled:true});assert.equal(h.timers.size,1);assert.equal(h.snapshots(),1,'A visible Current UI can observe with monitoring off.');
 h.command('CAE_ACTIVITY_WATCH',{enabled:false});assert.equal(h.timers.size,1,'Monitor pause does not cancel a Current lease.');h.step(44000);assert.equal(h.timers.size,1);h.step(1000);assert.equal(h.timers.size,0,'Unrenewed Current observation stops after the 45-second lease.');
 const stopped=h.snapshots();h.step(60000);assert.equal(h.snapshots(),stopped,'Closed/crashed UI cannot leave sampling running.');
 h.command('CAE_ACTIVITY_CURRENT',{subscriberId:'panel_1',enabled:true});h.step(30000);h.command('CAE_ACTIVITY_CURRENT',{subscriberId:'panel_1',enabled:true});h.step(30000);assert.equal(h.timers.size,1,'Renewal extends the same lease.');
 h.command('CAE_ACTIVITY_CURRENT',{subscriberId:'panel_2',enabled:true});h.command('CAE_ACTIVITY_CURRENT',{subscriberId:'panel_1',enabled:false});assert.equal(h.timers.size,1,'Closing one UI cannot cancel another UI subscriber.');
 h.command('CAE_ACTIVITY_CURRENT',{subscriberId:'panel_2',enabled:false});assert.equal(h.timers.size,0);
 h.command('CAE_ACTIVITY_WATCH',{enabled:true});h.command('CAE_ACTIVITY_CURRENT',{subscriberId:'panel_3',enabled:true});h.command('CAE_ACTIVITY_CURRENT',{subscriberId:'panel_3',enabled:false});assert.equal(h.timers.size,1,'Closing Current cannot cancel an enabled monitor.');h.step(60000);assert.equal(h.timers.size,1);h.command('CAE_ACTIVITY_WATCH',{enabled:false});assert.equal(h.timers.size,0);
 h.command('CAE_ACTIVITY_CURRENT',{subscriberId:'panel_4',enabled:true});const hellos=h.sent.filter(x=>x.type==='CAE_ACTIVITY_HELLO').length;h.step(30000);await new Promise(resolve=>setImmediate(resolve));assert.equal(h.sent.filter(x=>x.type==='CAE_ACTIVITY_HELLO').length,hellos,'Disabled-monitor replies do not trigger repeated monitoring handshakes for Current.');
 h.controller.dispose();assert.equal(h.timers.size,0);assert.equal(h.listeners.size,0);assert.equal(h.events.size,0);h.step(60000);
 h.controller.install();assert.equal(h.timers.size,0,'Disposed subscriptions are not resurrected by installation.');h.command('CAE_ACTIVITY_CURRENT',{subscriberId:'panel_5',enabled:true});h.runtime.id='';h.step(3000);assert.equal(h.timers.size,0,'Invalidated extension context releases the sampler and leases.');h.controller.dispose();
 console.log('PASS: Current-only activity leases, independent monitor/UI pause, expiry, renewal, multiple subscribers and lifecycle cleanup');
})().catch(error=>{console.error(error);process.exitCode=1;});
