'use strict';
const {assert,fixtures,access,newDir,F,runtime}=require('./fsa-v3-fixture');
require('../contracts/provider');
require('../contracts/background');
require('../lib/sync-policy');
require('../lib/background-monitor');
require('../lib/background-services');
require('../lib/working-vault');
const data={},alarms=new Map(),dirs=new Map();
chrome.storage.local={async get(k){return structuredClone(k===null?data:{[k]:data[k]});},async set(v){Object.assign(data,structuredClone(v));}};
chrome.alarms={get:async k=>alarms.get(k),create:async(k,o)=>alarms.set(k,{scheduledTime:o.when}),clear:async k=>alarms.delete(k)};
global.ChatArchiveManualStore={validId:()=>true,bind:async(k,v)=>dirs.set(k,v),directory:async k=>dirs.get(k)};
global.CAEWorkingMonitors=new Map();
global.CAEProviderJobProfiles={};
global.CAEArchiveJobRuntime={...global.CAEArchiveJobRuntime,wakeTimer:()=>({wake(){},cancel(){}})};
require('../lib/workspace-snapshot');
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const record=fixtures.captureArchive(provider,{browserScope:true}),id=record.artifact.identity,account=id.workspaceId;
  const dir=newDir(),ac=access(provider,dir),writer=ac.writer;
  if(provider==="claude")global.CAEProviderStorageProfiles={claude:{profile:writer.storage,writer:()=>writer}};
  const marker=await F.initialize(ac,id);dirs.set('test',dir);
  global.CAEProviderJobProfiles[provider]={storage:()=>writer.storage,writer:()=>writer};
  global.ChatArchiveJobTransport={forProvider:()=>({verifyTab:async()=>({scope:{currentId:id.artifactId},rpc:{close(){}}}),
   readBound:async()=>({result:{items:[]},tabId:3})})};
  const create=()=>global.CAEBackgroundServices.createPollingPort({id:provider,workingVault:true});
  const m=create();global.CAEWorkingMonitors.set(provider,m);
  const run=action=>global.CAEWorkingVault.run({action,provider,account,tabId:3,handle:'test',rootId:marker.root_id});
  assert.equal((await run('monitorStart')).enabled,true);
  assert(alarms.has(m.alarm));assert(m.alarm.includes('working-v3'));
  await m.tick();
  const s=await m.inspectCached(account);
  assert(['idle','V3_INDEX_BUILDING'].includes(s.lastCode||s.status),JSON.stringify(s));
  const reload=create();global.CAEWorkingMonitors.set(provider,reload);
  await reload.startup();assert.equal((await run('monitorStatus')).enabled,true);
  assert.equal((await run('monitorPause')).enabled,false);
  assert(!alarms.has(m.alarm));
  console.log('PASS v3 independent monitor',provider);
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
