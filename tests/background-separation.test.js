'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {boot}=require('./provider-bootstrap');
// Merely loading the adapter profiles must not touch Chrome, the filesystem,
// a monitor constructor, or any UI. They expose observation capabilities only.
const isolated=vm.createContext({CAEBackgroundContract:{event:x=>x}});
for(const p of ['chatgpt','claude']){
 const src=fs.readFileSync(__dirname+'/../providers/'+p+'/background-profile.js','utf8');
 vm.runInContext(src,isolated);const profile=isolated.CAEProviderBackgroundProfiles[p];assert.equal(profile.id,p);
 assert(!['enable','pause','startup','tick','armTab','capture','bind','inspect','createAlarm','widget','render'].some(k=>k in profile));
}
const b=boot({});assert.equal(b.ChatArchiveProviders.get('claude').bridgeFiles.includes('ui/widget.js'),false);
assert.equal(b.ChatArchiveProviders.get('chatgpt').bridgeFiles.includes('ui/widget.js'),false);
// Generic composition is capability-driven; a future provider need not create
// its own monitor, alarm, or UI profile in order to supply polling observations.
const fake={id:'fixture',observations:Object.freeze({conversationLifecycle:'positive_inventory_only'}),inventory:true};
const registry=b.ChatArchiveProviders;
b.ChatArchiveProviders={...registry,list:()=>[...registry.list(),{id:'fixture'}]};b.CAEProviderBackgroundProfiles.fixture=fake;
const ports=b.CAEBackgroundServices.createPorts();assert.deepEqual(Array.from(ports,p=>p.id),['chatgpt','claude','fixture']);
assert.equal(ports.find(p=>p.id==='fixture').alarm,'cae-provider-monitor-v1-fixture');
// Exercise actual common clock/state with a rev.1.1 persisted schedule.
require('../contracts/capability-catalog.js');require('../contracts/capabilities.js');require('../contracts/provider.js');require('../contracts/background.js');const M=require('../lib/background-monitor.js');
const initial=Date.parse('2026-12-06T12:00:00Z');let now=initial,updated=initial-300000,inventoryDuration=2100,captureDuration=3800,reads=0,writes=0,fail=false;
const key=M.KEY+JSON.stringify(['fixture','account']),store={[key]:{schema:'cae.background-monitor.v1',provider:'fixture',account:'account',tabId:1,handle:'vault',enabled:true,enrollment:'all',since:initial-1000000,status:'idle',pending:[],lastScan:initial,nextScan:initial+900000,lastCapture:initial-50000,counts:{saved:4},events:[]}};
let alarm=true;const records={chat:{title:'Example',updated:new Date(updated).toISOString(),project_id:'',archived:false}};
const io={validAccount:x=>x==='account',get:async k=>structuredClone(k===null?store:{[k]:store[k]}),set:async v=>Object.assign(store,structuredClone(v)),getAlarm:async()=>alarm,createAlarm:async()=>{alarm=true;},clearAlarm:async()=>{alarm=false;},verify:async()=>{},bind:async()=> 'vault',directory:async()=> 'vault',index:async()=>records,
 inventory:async()=>{reads++;if(fail)throw Object.assign(Error('Rate limited'),{httpStatus:429,retryAfterMs:480000});now+=inventoryDuration;return {tabId:1,items:[{id:'chat',title:'Example',created:new Date(initial-500000).toISOString(),updated:new Date(updated).toISOString(),projectId:'',archived:false,projectMembershipKnown:true}],coverage:{complete:false}};},
 capture:async(s,d,item,check)=>{check();writes++;now+=captureDuration;records.chat.updated=item.updated;return {status:'saved'};}};
const opts={provider:'fixture',account:'account',tabId:1,enrollment:'all'},make=()=>M.create({id:'fixture',io,capabilities:{monitoring:'polling_beta'},now:()=>now});
(async()=>{let m=make();await m.startup();let x=await m.inspect(opts);assert.equal(x.nextScan,initial+120000);assert.equal(x.lastCapture,initial-50000);assert.equal(x.counts.saved,4);assert.equal(x.since,initial-1000000);
 now+=60000;await m.tick();assert.equal(reads,0);
 now+=60000;updated=now-20000;await m.tick();x=await m.inspect(opts);assert.equal(reads,1);assert.equal(writes,0);assert.equal(x.scanStats.unsettled,1);assert.equal(x.nextScan,x.lastScan+60000);assert.equal(x.lastScanMs,inventoryDuration);assert.equal(x.lastScanLagMs,0);assert.equal(x.scanHistory.length,1);
 now=x.nextScan+2500;await m.tick();x=await m.inspect(opts);assert.equal(writes,1);assert.equal(x.lastCaptureMs,captureDuration);assert.equal(x.lastScanLagMs,2500);assert.equal(x.nextScan,x.lastScan+120000);assert.equal(x.counts.saved,5);
 const captured=x.lastCapture;await m.pause(opts);await m.enable(opts);x=await m.inspect(opts);assert.equal(x.lastCapture,captured);assert.equal(x.counts.saved,5);assert.equal(x.scanHistory.length,2);
 fail=true;await m.tick();x=await m.inspect(opts);assert.equal(x.lastCode,'HTTP_429');assert(x.retryAt>=now+480000);assert.equal(x.failureHistory[0].stage,'inventory');const n=reads;now+=180000;m=make();await m.startup();await m.tick();assert.equal(reads,n,'restart cannot bypass server cooldown');await assert.rejects(m.scanNow(opts),e=>e.code==='RETRY_PENDING');await m.pause(opts);await m.enable(opts);await m.tick();assert.equal(reads,n,'pause/resume cannot bypass server cooldown');
 await m.pause(opts);assert.equal(alarm,false);assert.equal(writes,1);console.log('PASS: passive provider profiles, common composition, upgrade cadence, settlement recheck, diagnostics, persistent backoff and retained capture history');
})().catch(e=>{console.error(e);process.exitCode=1;});
