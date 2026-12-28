'use strict';
const {assert,F,C,access,newDir,runtime,fixtures}=require('./fsa-v3-fixture');
const E=require('../lib/export-selection'),P=require('../lib/sync-policy'),N=require('../providers/claude/normalize');
require('../contracts/provider');require('../lib/sources');require('../lib/manual-attachments');require('../lib/working-vault');
const {fixture,store,reload}=require('./c1-queue-fixture');
const W=global.CAEWorkingVault,uuid=()=>crypto.randomUUID(),org=uuid(),user=uuid();
const continuations=new Map();
function record(provider,cid){
 if(provider==='chatgpt')return fixtures.captureArchive(provider,{browserScope:true,cid,
  upload:{id:'file-123456789012345678901234',name:'one.csv',size:3,mime_type:'text/csv'}});
 const a=uuid(),b=uuid(),file=uuid();
 const raw={uuid:cid,is_temporary:false,is_archived:false,project_uuid:null,updated_at:fixtures.time,current_leaf_message_uuid:b,name:'Fixture',chat_messages:[
  {uuid:a,parent_message_uuid:null,sender:'human',content:[{type:'text',text:'Question'}],files:[{file_uuid:file,file_name:'one.png',size_bytes:3,media_type:'image/png',
   original_asset:{url:'/api/organizations/'+org+'/files/'+file+'/contents'}}]},
  {uuid:b,parent_message_uuid:a,sender:'assistant',stop_reason:'end_turn',content:[{type:'text',text:'Answer'}]}]};
 continuations.set(cid,(add=false)=>{
  const c=uuid(),d=uuid();
  raw.chat_messages.push({uuid:c,parent_message_uuid:raw.current_leaf_message_uuid,sender:'human',content:[{type:'text',text:'More'}]},
   {uuid:d,parent_message_uuid:c,sender:'assistant',stop_reason:'end_turn',content:[{type:'text',text:'Continuation'}]});
  if(add){
   const fid=uuid();
   raw.chat_messages.at(-2).files=[{file_uuid:fid,file_name:'one.png',size_bytes:3,media_type:'image/png',
    original_asset:{url:'/api/organizations/'+org+'/files/'+fid+'/contents'}}];
  }
  raw.current_leaf_message_uuid=d;raw.updated_at=new Date(Date.parse(raw.updated_at)+120000).toISOString();
  const chat=N.conversation(raw,cid,org);chat.normalizerVersion='fixture-capture-v1';
  return C.encode(N.observeSelected(raw,chat,cid,user+'_'+org,'archive'));
 });
 const chat=N.conversation(raw,cid,org);chat.normalizerVersion='fixture-capture-v1';
 return C.encode(N.observeSelected(raw,chat,cid,user+'_'+org,'archive'));
}
require('../contracts/background');require('../lib/vault-access');require('../lib/background-monitor');
require('../lib/background-activity');require('../lib/background-services');require('../lib/workspace-snapshot');
require('../lib/archive-jobs');
const host=require('../lib/background-host');
let now=Date.now();Date.now=()=>now;
global.CAEArchiveJobRuntime={...global.CAEArchiveJobRuntime,wakeTimer:()=>({wake(){},cancel(){}})};
(async()=>{
 for(const provider of ['chatgpt','claude']){
  delete global.CAEArchiveJobHost;
  const db={},alarms=new Map();
  chrome.storage.local={async get(k){return structuredClone(k===null?db:{[k]:db[k]});},async set(v){Object.assign(db,structuredClone(v));}};
  chrome.alarms={get:async k=>alarms.get(k),create:async(k,o)=>alarms.set(k,{scheduledTime:o.when}),clear:async k=>alarms.delete(k)};
  const ids=[uuid(),uuid()],records=ids.map(cid=>record(provider,cid)),id=records[0].artifact.identity,account=id.workspaceId;
  const dir=newDir(),ac=access(provider,dir),handle=uuid(),rootId=(await F.initialize(ac,id)).root_id;
  const port=await runtime().bind(id,ac);
  const {scope}=fixture(provider,{...ac.writer,restoreWorkspaceDirectory:()=>assert.fail('v2 lookup'),openStore:()=>assert.fail('v2 write')},records);
  global.CAEProviderJobProfiles[provider].wire.resourceRead='resourceRead';
  const session={};chrome.storage.session={get:async k=>({[k]:session[k]}),set:async v=>Object.assign(session,v)};
  const pk='cae.export.preferences.v1',rk=P.restrictionKey(provider,account);
  await chrome.storage.local.set({[pk]:{uploadedFiles:true}});
  let reads=0,fetches=0,part=0;
  const rpc={close(){},async call(type,o){
   if(type==='status')return scope;
   if(type==='observation'){reads++;return records[ids.indexOf(o.chat.id)].artifact;}
   if(type==='resourceRead'){fetches++;return {id:o.resource.id,mime:o.resource.mime,representation:'original',bytes:3,base64:'YWJj'};}
   if(type==='attachmentStart'){fetches++;part=0;return {contentType:'text/csv'};}
   if(type==='sourceRead')return ++part===1?{base64:'YWJj',byteLength:3}:{done:true,totalBytes:3};
   if(type==='sourceClose')return;
   assert.fail(type);
  }};
  const writer=global.CAEProviderJobProfiles[provider].writer(),legacy=provider==='chatgpt';
  const p={id:provider},registry=global.ChatArchiveProviders;
  Object.assign(registry,{resolve:()=>p,get:()=>p,list:()=>[p],bind:()=>({ok:true,identity:{providerId:provider,accountId:account}})});
  global.CAEProviderStorageProfiles={...global.CAEProviderStorageProfiles,[provider]:{profile:writer.storage,writer:()=>writer}};
  global.ChatArchiveStorageProfile=writer.storage;
  global.CAECapabilities={assertOptions:()=>{}};p.capabilityDeclaration={features:{}};
  global.CAEProviderBackgroundProfiles={[provider]:{id:provider}};
  const items=records.map(x=>({id:x.artifact.identity.artifactId,updated:x.artifact.revision.providerUpdated,
   title:x.artifact.metadata.title,projectId:'',created:fixtures.time,archived:false,projectMembershipKnown:true}));
  let lists=0;
  global.ChatArchiveJobTransport={forProvider:()=>({verifyTab:async()=>({scope,rpc}),connect:()=>rpc,findVerified:async()=>({scope,rpc,tabId:3}),
   readBound:async(o,type,args)=>({scope,tabId:3,result:type==='list'?(lists++,{items}):await rpc.call(type,args)})})};
  const opts={provider,account,tabId:3,v3Root:rootId};
  let current={dir,rootId};store.workingFolders=async()=>current;
  const oldKey=legacy?'cae.background.v2':'cae.background-monitor.v1.'+JSON.stringify([provider,account]);
  const oldAlarm=legacy?'cae-background-v2':'cae-provider-monitor-v1-'+provider;
  const prior={enabled:true,provider,account,schema:'cae.background-monitor.v1',pending:['old']};
  db[oldKey]=legacy?{schema:oldKey,workspaces:{[account]:prior}}:prior;alarms.set(oldAlarm,{});
  const make=()=>host.create({registry,ports:CAEBackgroundServices.createPorts({unified:true}),getTab:chrome.tabs.get});
  let bg=make(),m=bg.port(provider);
  const result=await bg.startup();assert.equal(result[0].status,'fulfilled',result[0].reason);
  assert.equal(alarms.size,0);assert.equal((legacy?db[oldKey].workspaces[account]:db[oldKey]).enabled,false);
  await bg.alarm(oldAlarm);assert.equal(lists,0);
  await assert.rejects(m.enable({...opts,scope:'workspace',enrollment:'all',v3Root:uuid()}));
  // Simulate an update with records that still claim to be active. A stale
  // compatibility snapshot cannot block typed capture or a local drain.
  global.CAEArchiveJobHost={workingOnly:true};
  const snapshotKey='cae.workspace-snapshot.v1.'+provider+'.'+account;
  db[snapshotKey]={schema:'cae.workspace-snapshot.v1',provider,account,status:'running'};
  const stored=legacy?db[oldKey].workspaces[account]:db[oldKey];
  stored.enabled=true;
  const unchanged=structuredClone(db[oldKey]);
  alarms.set(oldAlarm,{});
  await bg.startup();await bg.alarm(oldAlarm);
  assert.deepEqual(db[oldKey],unchanged);assert(!alarms.has(oldAlarm));
  const jobs=CAEArchiveJobs.create({registry,background:bg,store,manual:{},library:{inspect:async()=>({enabled:false})}});
  const desired={chat:{enabled:true,scope:'workspace',enrollment:'tracked',sources:false},library:{enabled:false}};
  const policy=await jobs.command('monitoring','apply',{...opts,desired});
  assert.equal(policy.lanes.chat.state,'effective',JSON.stringify(policy));
  assert.deepEqual([...alarms.keys()],[m.alarm]);
  await bg.alarm(m.alarm);assert.equal(reads,0);
  await m.enable({...opts,scope:'workspace',enrollment:'all'});
  const advance=async()=>{now+=180000;await bg.alarm(m.alarm);return m.inspectCached(account);};
  const original=store.monitorOriginals;
  let interrupt=true;
  store.monitorOriginals=h=>{const api=original(h);return {...api,stageOriginal:async(...args)=>{
   await api.stageOriginal(...args);
   if(interrupt){interrupt=false;throw Object.assign(Error('test crash'),{code:'TEST_INTERRUPTION'});}
  }};};
  let state=await advance();
  assert.equal(state.lastCode,'TEST_INTERRUPTION',JSON.stringify(state));
  assert.equal(fetches,1);assert.equal(reads,1);
  bg=make();m=bg.port(provider);await bg.startup();
  state=await advance();assert.equal(state.originals?.verified,1,JSON.stringify(state));assert.equal(fetches,1);assert.equal(reads,1);
  dir.permission='prompt';state=await advance();assert.equal(state.lastCode,'VAULT_PERMISSION_REQUIRED');assert.equal(fetches,1);
  dir.permission='granted';await bg.working('reconnect',opts,dir);
  state=await advance();assert.equal(fetches,2,JSON.stringify(state));
  assert.equal((await port.enumerate('cae.storage.placement')).length,2);
  now+=900000;state=await advance();assert.equal(fetches,2);assert.equal(reads,2);assert.equal(state.scanStats.unchanged,2,JSON.stringify(state.scanStats));
  if(!legacy){
   const currentPath=await W.inspect(port,id),file=currentPath.resources[0].selectionId;
   const sk=E.currentSelectionKey(provider,{accountId:account,conversationId:ids[0]});
   session[sk]={schema:1,branch:currentPath.leaf,files:[[file,'a'.repeat(64)]],excludedFiles:[],review:0};
   for(const n of [1,2]){
    records[0]=continuations.get(ids[0])();items[0].updated=records[0].artifact.revision.providerUpdated;
    now+=900000;state=await advance();
    assert.equal(state.originals?.verified,1,JSON.stringify(state));
    assert.equal(fetches,2);
    assert.equal((await port.enumerate('cae.storage.placement')).length,2+n);
    const path=await W.inspect(port,id);
    assert.equal((await W.reviewOriginals(port,id,path.revision,async()=>{})).verified,1);
   }
   session[sk].files=[];session[sk].excludedFiles=[[file,'a'.repeat(64)]];
   records[0]=continuations.get(ids[0])();items[0].updated=records[0].artifact.revision.providerUpdated;
   now+=900000;state=await advance();
   assert.equal((await port.enumerate('cae.storage.placement')).length,4);
   assert.equal(fetches,2);delete session[sk];
   // M09. Compare the unfiltered chat to a chat with an earlier file selection.
   const second=records[1].artifact.identity;
   const upload=async i=>{
    records[i]=continuations.get(ids[i])(true);items[i].updated=records[i].artifact.revision.providerUpdated;
    now+=900000;return advance();
   };
   state=await upload(1);
   assert.equal(state.originals.verified,2);assert.equal(fetches,3);
   const fresh=await W.inspect(port,second);
   assert.equal((await W.reviewOriginals(port,second,fresh.revision,async()=>{})).verified,2);
   await chrome.storage.local.set({[pk]:{uploadedFiles:false}});
   state=await upload(1);
   assert.equal(state.originals.filtered,3);assert.equal(state.originals.verified,0);assert.equal(fetches,3);
   await chrome.storage.local.set({[pk]:{uploadedFiles:true}});
   session[sk]={schema:1,branch:currentPath.leaf,files:[[file,'a'.repeat(64)]],excludedFiles:[],review:0};
   state=await upload(0);
   assert.equal(state.originals.filtered,1);assert.equal(state.originals.unchecked,1);assert.equal(fetches,3);
   delete session[sk];
   console.log('PASS Claude M09 new upload, uploads off and stale explicit choice, no widening of access');
   console.log('PASS Claude continued path, two direct links, no repeated byte fetch and excluded upload');
  }
  now+=900000;current={dir:newDir(),rootId};state=await advance();assert.equal(state.lastCode,'V3_ROOT_CHANGED');
  current={dir,rootId};await m.pause(opts);assert.equal(alarms.size,0);const prev=lists;await advance();assert.equal(lists,prev);
  store.monitorOriginals=original;
  console.log('PASS',provider,'v3 Apply, one alarm, tracked/all, restart with staged upload, prompt and reconnect, unchanged, wrong root and pause');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
