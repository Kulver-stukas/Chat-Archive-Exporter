'use strict';
const {assert,F,fixtures,access,runtime,newDir,list}=require('./fsa-v3-fixture');
const I=require('../providers/chatgpt/library-inventory');
require('../contracts/provider');require('../lib/resource-catalog');require('../lib/working-vault');require('../lib/sources');
const {fixture,store}=require('./c1-queue-fixture');
global.ChatArchiveProviders.get=id=>({id});
require('../providers/chatgpt/job-profile');require('../providers/claude/job-profile');
require('../lib/working-catalog');require('../lib/working-host');
const profiles=global.CAEProviderJobProfiles;
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const db={},handles=new Map();
  chrome.storage.local={get:async k=>structuredClone(k===null?db:{[k]:db[k]}),set:async data=>Object.assign(db,structuredClone(data))};
  const id=fixtures.captureArchive(provider,{browserScope:true}).artifact.identity,account=id.workspaceId;
  const dir=newDir(),ac=access(provider,dir),rootId=(await F.initialize(ac,id)).root_id;
  const {scope}=fixture(provider,{...ac.writer,restoreWorkspaceDirectory:()=>assert.fail('v2'),openStore:()=>assert.fail('v2')},[{artifact:{identity:id}}]);
  const profile=global.CAEProviderJobProfiles[provider];
  for(const k of ['projectCatalog','catalogRoute','catalogBytes'])profile[k]=profiles[provider][k];
  profile.wire.libraryInventory='inventory';
  let bound=dir,time=1000000,scans=0,reads=0,mode='',intercept=null;
  const key=JSON.stringify([provider,account]),fresh=()=>newDir(),projectId=crypto.randomUUID();
  const ids=Array.from({length:5},()=>crypto.randomUUID());
  const response=provider==='chatgpt'?{
   schema:'cae.library-inventory.v2',active_scope:{account_id:account},status:'complete',classification_status:'complete',links_status:'complete',
   folders:[],unmatched_project_refs:[],items:I.linkCatalog(I.buildCatalog(ids.map((s,i)=>I.fromNode({kind:'file',file_id:'file_'+s,
    id:'folderfile'+i,name:'fixture'+i,size_bytes:3})),[]),[]).items
  }:{complete:false,warnings:[],coverage:{projectSources:'active'},items:ids.map((fileId,i)=>({
   id:'project-file:'+fileId,fileId,kind:'File',name:'fixture'+i,representation:'original',requestable:true,
   mime:'image/png',size:3,projectId,placements:[{projectId}]}))};
  for(const item of response.items){item.updated=item.updated_at='2026-12-01T01:02:03Z';}
  const download=()=>{reads++;return {byteLength:3,bytes:3,base64:'YWJj'};};
  const api={findVerified:async o=>{
   assert(o.includeBackground);assert.equal(o.accountId,account);
   if(mode==='offline')throw Object.assign(Error('offline'),{code:'WAIT_TAB'});
   return {tabId:5,scope,rpc:{close(){}}};
  },verifyTab:async o=>{
   assert.equal(o.accountId,account);let part=0;
   return {scope,rpc:{close(){},call:async op=>{
    if(op==='assetStart')return {contentType:'application/octet-stream'};
    if(op==='sourceRead')return part++?{done:true,totalBytes:3}:download();
    assert.equal(op,'sourceClose');
   }}};
  },readBound:async(o,op,x)=>{
   assert.equal(o.accountId,account);assert.equal(o.tabId,5);
   if(op==='resourceRead')return {result:{...x.resource,...download()}};
   assert.equal(op,'libraryInventory');scans++;
   if(intercept)await intercept();
   if(mode==='cooldown')throw Object.assign(Error('private'),{httpStatus:429,retryAfterMs:600000});
   return {result:response};
  }};
  global.ChatArchiveJobTransport.forProvider=()=>api;
  store.workingFolders=async()=>({dir:bound,rootId});
  store.bind=async(h,d)=>handles.set(h,d);store.directory=async h=>handles.get(h);store.clearPayload=async h=>handles.delete(h);
  const p={id:provider,capabilityDeclaration:{features:{'monitor.resources.metadata':{support:'implemented'}}}};
  const registry={get:()=>p,legacy:{id:'chatgpt'},resolve:()=>p,bind:()=>({ok:true,identity:{providerId:provider,accountId:account}})};
  const inactive=async()=>({enabled:false});
  const background={port:()=>({unified:true,inspect:inactive,inspectCached:inactive,pin:async()=>rootId})};
  const o={provider,account,tabId:3,v3Root:rootId,catalogV3:true};
  let service,host;
  const build=()=>{
   service=global.CAEWorkingCatalogFactory.create({now:()=>time});
   host=global.CAEArchiveJobs.create({manual:{selectWorkingQueues(){},ALARM:"manual"},workingCatalog:service,registry,background,library:{inspect:()=>assert.fail('unexpected v2 library')},catalog:{supports:()=>true,inspect:()=>assert.fail('unexpected v2 catalog')}});
  };
  build();
  const apply=(enabled,originals=false,opts={})=>host.command('monitoring','apply',{...o,desired:{chat:{enabled:false,sources:false},library:{enabled,originals}},...opts});
  const status=()=>host.command('library','inspect',o);
  const tick=async(ms=0)=>{time+=ms;await host.alarm(service.ALARM);return status();};
  const port=await runtime().bind(id,ac),count=async kind=>(await port.enumerate(kind)).length;
  await host.startup();assert(!await chrome.alarms.get(service.ALARM));
  await assert.rejects(apply(true,false,{catalogV3:false}));
  assert.equal((await apply(true,false,{v3Root:'wrong'})).status,'incomplete');
  assert.equal((await apply(true)).status,'complete');
  assert.equal((await tick()).phase,'complete');assert.equal(scans,1);assert.equal(reads,0);
  assert.equal((await tick(59000)).counts.records,5);assert.equal(scans,1);
  const handle=crypto.randomUUID();handles.set(handle,dir);
  const run=(action,more={})=>global.CAEWorkingVault.run({action,provider,account,tabId:5,handle,rootId,confirmed:true,...more});
  const view=await run('catalogFiles'),one=[view.rows[0].key];
  await run('catalogExclude',{token:view.token,keys:one});
  const preview=()=>host.command('library','preview',o);
  assert.equal((await apply(true,true)).status,'incomplete');
  assert.equal((await status()).originals,false);
  assert.equal((await apply(true,true,{catalogApproval:view.token})).status,'incomplete');
  assert.equal((await apply(true,true,{catalogApproval:(await preview()).token})).status,'complete');
  assert.equal((await tick()).phase,'continuing');assert.equal(reads,3);
  assert.equal(await count('cae.storage.binary'),1);
  assert.equal(await count('cae.inventory.original'),3);
  await chrome.alarms.clear(service.ALARM);build();await host.startup();
  assert(await chrome.alarms.get(service.ALARM));
  const last=await tick(60000);assert.equal(last.counts.excluded,1);
  assert.equal(last.phase,'complete');assert.equal(last.counts.verified,4);assert.equal(reads,4);
  const stable=await list(dir);
  const complete=await tick(300000);assert.equal(complete.counts.unchanged,true);
  const noMore=scans;await tick(60000);assert.equal(scans,noMore);assert.equal(reads,4);assert.deepEqual(await list(dir),stable);
  await run('catalogInclude',{token:(await run('catalogFiles')).token,keys:one});
  await tick(300000);await tick(60000);assert.equal(reads,5);
  response.items[0].name='updated';
  await tick(300000);const changed=await tick(60000);
  assert.equal(changed.counts.carried,4);assert.equal(reads,6);
  assert.equal(await count('cae.inventory.original'),10);assert.equal(await count('cae.storage.binary'),1);
  const after=await list(dir),prior=scans;dir.permission='prompt';
  assert.equal((await tick(300000)).lastCode,'VAULT_PERMISSION_REQUIRED');
  dir.permission='granted';bound=fresh();
  assert.equal((await tick(60000)).lastCode,'V3_ROOT_CHANGED');assert.equal(scans,prior);
  bound=dir;mode='offline';assert.equal((await tick(120000)).lastCode,'WAIT_TAB');
  mode='cooldown';const cooldown=await tick(240000);
  assert.equal(cooldown.lastCode,'HTTP_429');assert(cooldown.next_at>=time+600000);
  await tick(599999);assert.equal(scans,prior+1);assert.deepEqual(await list(dir),after);
  mode='';response.items[1].name='cancelled';intercept=async()=>{assert.equal((await apply(false)).status,'complete');};
  await tick(1);assert.equal((await status()).enabled,false);assert.deepEqual(await list(dir),after);
  assert(!await chrome.alarms.get(service.ALARM));assert(!JSON.stringify(db['cae.v3.catalog.monitor.'+key]).includes('fixture0'));
  // QA-0066 G02: 46 exclusions must be atomic, and a two-file list must
  // stay narrow across a cold worker, an Allow and a new catalog revision.
  intercept=null;const first=response.items[0];
  for(let i=5;i<48;i++){
   const fileId=crypto.randomUUID();
   if(provider==='chatgpt'){
    const node=I.fromNode({kind:'file',file_id:'file_'+fileId,id:'extra'+i,name:'extra'+i,size_bytes:3});
    response.items.push(I.linkCatalog(I.buildCatalog([node],[]),[]).items[0]);
   }else response.items.push({...first,id:'project-file:'+fileId,fileId,name:'extra'+i});
  }
  await apply(true);await tick();
  const all=await run('catalogFiles');assert.equal(all.rows.length,48);
  const keys=all.rows.slice(2).map(x=>x.key),two=all.rows.slice(0,2).map(x=>x.key);
  await assert.rejects(run('catalogFetch',{keys,token:all.token}));
  await assert.rejects(run('catalogExclude',{keys:[...keys,keys[0]],token:all.token}));
  assert.equal((await preview()).excluded,0);
  assert.equal((await run('catalogExclude',{keys,token:all.token})).count,46);
  const limited=await preview();assert.equal(limited.eligible,2);assert.equal(limited.excluded,46);
  await assert.rejects(run('catalogLimit',{keys,token:limited.token}));
  await run('catalogLimit',{keys:two,token:limited.token});
  await run('catalogInclude',{keys,token:(await preview()).token});
  const final=await preview();assert(final.limited);assert.equal(final.eligible,2);assert.equal(final.excluded,0);
  assert.equal((await apply(true,true,{catalogApproval:limited.token})).status,'incomplete');
  assert.equal((await apply(true,true,{catalogApproval:final.token})).status,'complete');
  await assert.rejects(run('catalogAll',{keys:[],token:final.token}));
  build();await host.startup();assert.equal((await tick()).counts.verified,2);
  response.items[2].name='changed again';
  assert.equal((await tick(300000)).counts.eligible,2);
  const k=Object.keys(db).find(x=>x.startsWith('cae.catalog.allowed.v1.'));
  const previous=db[k],n=reads;delete db[k];
  assert.equal((await tick(300000)).phase,'waiting');assert.equal(reads,n);db[k]=previous;
  await apply(false);
  await run('catalogAll',{token:(await preview()).token,keys:[]});
  assert.equal((await preview()).eligible,48);
  console.log('PASS',provider,'46 exclusions, limited scope, stale approval, lost policy, restart');
  console.log('PASS',provider,'Apply, metadata, originals, exclusions, restart, replay, changed version, pin, prompt, offline, cooldown, in-flight pause');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
