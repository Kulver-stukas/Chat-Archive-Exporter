'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const base=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(base,file),'utf8');
const env=vm.createContext({URL,URLSearchParams});
for(const file of ['contracts/capability-catalog.js','contracts/capabilities.js','contracts/provider.js','providers/chatgpt/capabilities.js','providers/claude/capabilities.js','providers/chatgpt/descriptor.js','providers/claude/descriptor.js','providers/registry.js','contracts/background.js','providers/chatgpt/activity-profile.js','providers/claude/activity-profile.js','lib/activity-hub.js','lib/network-activity.js'])vm.runInContext(read(file),env,{filename:file});
const C=env.CAEBackgroundContract,chat='bbbbbbbb-1111-4222-8333-000000000002';
const hint=()=>C.event({entity:'conversation',action:'activity',evidence:'hint',id:chat,reason:'request_completed',at:1000,streaming:false});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function harness(){
 const state={tab:{id:7,url:'https://claude.ai/chat/'+chat},notifyFail:false},watched=[],notified=[],monitored=[];
 const background={hint:async(...args)=>{monitored.push(args);return {accepted:false,reason:'disabled'};}};
 const hub=env.CAEActivityHub.create({registry:env.ChatArchiveProviders,contract:C,getTab:async()=>state.tab,
  watch:async(...args)=>watched.push(args),notify:message=>{if(state.notifyFail)throw Error('UI unavailable');notified.push(message);},background});
 return {state,watched,notified,monitored,background,hub};
}
(async()=>{
 const h=harness();assert.equal((await h.hub.currentWatch({tabId:7,providerId:'claude',subscriberId:'panel_1',enabled:true})).accepted,true);
 assert.equal(h.watched[0][1].type,'CAE_ACTIVITY_CURRENT');assert.equal(h.watched[0][1].enabled,true);assert.equal(h.monitored.length,0,'Read-only UI subscription never enables monitoring.');
 for(const patch of [{subscriberId:''},{subscriberId:'invalid/subscriber'},{subscriberId:'a'.repeat(81)},{tabId:-1},{providerId:'chatgpt'},{providerId:'unknown'},{providerId:undefined}])assert.equal((await h.hub.currentWatch({tabId:7,providerId:'claude',subscriberId:'panel_1',enabled:true,...patch})).accepted,false);
 h.state.tab={id:7,url:'https://unsupported.invalid/'};assert.equal((await h.hub.currentWatch({tabId:7,subscriberId:'panel_1',enabled:true})).accepted,false,'Missing provider cannot authorize an unsupported tab.');
 h.state.tab={id:7,url:'https://claude.ai/',discarded:true};assert.equal((await h.hub.currentWatch({tabId:7,providerId:'claude',subscriberId:'panel_1',enabled:true})).accepted,false);
 h.state.tab={id:7,url:'https://claude.ai/'};
 const result=await h.hub.publish(7,'claude',{...hint(),accountId:'spoofed',body:'private text',headers:'private headers'});
 assert.equal(result.reason,'disabled');assert.equal(h.notified.length,1,'Current receives a signal while background monitoring is disabled.');
 assert.equal(h.notified[0].type,'CAE_CURRENT_ACTIVITY');assert.equal(h.notified[0].providerId,'claude');assert.equal(h.notified[0].tabId,7);assert(!JSON.stringify(h.notified).includes('private'));assert(!JSON.stringify(h.notified).includes('spoofed'));
 let finish;h.background.hint=()=>new Promise(resolve=>finish=resolve);const pending=h.hub.publish(7,'claude',hint());await flush();assert.equal(h.notified.length,2,'Current delivery does not wait for a busy monitor.');finish({accepted:false,reason:'cooldown'});assert.equal((await pending).reason,'cooldown');
 h.background.hint=async()=>{throw Error('Monitor unavailable');};await assert.rejects(h.hub.publish(7,'claude',hint()),/Monitor unavailable/);assert.equal(h.notified.length,3,'Current receives the signal before a monitor error.');
 h.background.hint=async(...args)=>{h.monitored.push(args);return {accepted:true};};h.state.notifyFail=true;assert.equal((await h.hub.publish(7,'claude',hint())).accepted,true,'Unavailable UI cannot block monitor delivery.');h.state.notifyFail=false;
 const before=h.notified.length;
 for(const input of [{...hint(),schema:'unknown'},{...hint(),action:'deleted'},{...hint(),evidence:'observed'},{...hint(),entity:'resource'},{...hint(),id:''}])assert.equal((await h.hub.publish(7,'claude',input)).accepted,false);
 h.state.tab={id:7,url:'https://chatgpt.com/'};assert.equal((await h.hub.publish(7,'claude',hint())).accepted,false);h.state.tab=null;assert.equal((await h.hub.publish(7,'claude',hint())).accepted,false);assert.equal(h.notified.length,before,'Invalid or switched tab signals cannot reach either UI binding.');

 // Exercise the actual Worker authorization boundary with inert archive services.
 const event=()=>({listeners:[],addListener(fn){this.listeners.push(fn);}}),watch=[],notifications=[],monitor=[];
 const chrome={storage:{local:{get:async()=>({}),set:async()=>{}}},runtime:{id:'self',getURL:p=>'chrome-extension://self/'+p,onMessage:event(),onConnect:event(),onStartup:event(),onInstalled:event(),sendMessage:async m=>notifications.push(m)},
  alarms:{onAlarm:event(),clear:async()=>true},downloads:{onChanged:event()},windows:{onFocusChanged:event(),WINDOW_ID_NONE:-1},
  tabs:{onActivated:event(),onUpdated:event(),get:async id=>({id,url:'https://claude.ai/'}),query:async()=>[],sendMessage:async(...args)=>watch.push(args)}};
 const background={hint:async(...args)=>{monitor.push(args);return {accepted:false};},armTab:async()=>false,startup:async()=>{},alarm:async()=>{},observeAccess(){}};
 const worker=vm.createContext({URL,URLSearchParams,chrome,console,setTimeout,importScripts(){},
  ChatArchiveProviders:env.ChatArchiveProviders,CAEBackgroundContract:C,CAEProviderActivityProfiles:env.CAEProviderActivityProfiles,
  CAEActivityHub:env.CAEActivityHub,CAENetworkActivity:env.CAENetworkActivity,
  CAEBackgroundHostFactory:{create:()=>background},CAEBackgroundServices:{createWorkingPorts:()=>[],createPorts:()=>({})},ChatArchiveManualJobs:{selectWorkingQueues(){},wakeWaiting:async()=>{},ALARM:'manual',startup:async()=>{},resume:async()=>{}}});
 for(const f of ['lib/archive-job-runtime.js','lib/journal-maintenance.js','lib/catalog-jobs.js','lib/archive-jobs.js','lib/capability-runtime.js'])vm.runInContext(read(f),worker,{filename:f});
 vm.runInContext(read('worker.js'),worker,{filename:'worker.js'});const route=chrome.runtime.onMessage.listeners[0];
 const ui={id:'self',url:'chrome-extension://self/panel.html'},content={id:'self',url:'https://claude.ai/',tab:{id:7,url:'https://claude.ai/'},frameId:0};
 const command={type:'CAE_CURRENT_WATCH',tabId:7,providerId:'claude',subscriberId:'panel_1',enabled:true};
 const invoke=(m,s)=>new Promise(resolve=>{const handled=route(m,s,resolve);if(handled!==true)resolve({handled});});
 for(const sender of [content,{...content,frameId:1},{...ui,id:'foreign'},{...ui,url:'chrome-extension://self/offscreen.html'}])assert.equal((await invoke(command,sender)).handled,false,'Only allowlisted extension UI may lease Current observation.');
 assert.equal((await invoke(command,ui)).result.accepted,true);assert.equal(watch.length,1);assert.equal(watch[0][2].frameId,0,'Lease goes only to the top-level provider bridge.');
 assert.equal((await invoke({type:'CAE_BACKGROUND_HINT',event:hint()},content)).ok,true);assert.equal(notifications.length,1);assert.equal(monitor.length,1);
 for(const sender of [ui,{...content,frameId:1},{...content,id:'foreign'},{...content,tab:{id:7,url:'https://chatgpt.com/'}}])assert.equal((await invoke({type:'CAE_BACKGROUND_HINT',event:hint()},sender)).handled,false);
 assert.equal(notifications.length,1);console.log('PASS: independent Current/background delivery, scope checks, normalized payloads and actual Worker UI/content authorization');
})().catch(error=>{console.error(error);process.exitCode=1;});
