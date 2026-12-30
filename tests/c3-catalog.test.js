'use strict';
const {assert,F,fixtures,access,runtime,newDir,list}=require('./fsa-v3-fixture');
const I=require('../providers/chatgpt/library-inventory');
require('../contracts/provider');require('../lib/resource-catalog');require('../lib/working-vault');
const {fixture,store}=require('./c1-queue-fixture');
global.ChatArchiveProviders.get=id=>({id});
require('../providers/chatgpt/job-profile');require('../providers/claude/job-profile');
require('../lib/sources');
const profiles=global.CAEProviderJobProfiles;
function sample(provider,account){
 if(provider==='chatgpt'){
  const project={id:'g-p-'+'a'.repeat(32),name:'Shared'};
  const nodes=[I.fromNode({kind:'file',file_id:'file_1234567890',id:'folderfile1',name:'same.png',size_bytes:11}),
   I.fromNode({kind:'directory',id:'folder111',name:'test'})];
  const refs=['file_1234567890','file_0123456789'].map((file_id,n)=>I.sourceReference({file_id,id:'source-'+n,name:'same.png'},project));
  const v=I.linkCatalog(I.buildCatalog(nodes,[]),refs);
  return {schema:'cae.library-inventory.v2',active_scope:{account_id:account},items:v.items,folders:v.folders,
   unmatched_project_refs:v.project_source_refs.unmatched,status:'complete',classification_status:'complete',links_status:'complete'};
 }
 const projectId=crypto.randomUUID(),items=['project-file:','project-doc:','native:'].map((prefix,n)=>{
  const fileId=crypto.randomUUID();
  return {id:prefix+fileId,fileId,name:'same.png',kind:'File',requestable:n===0,size:11,mime:'application/octet-stream',representation:['original','extracted_text','metadata_only'][n],
   ...(n<2?{projectId,placements:[{projectId}]}:{})};
 });
 return {items,complete:false,warnings:['PRIVATE'],coverage:{projectSources:'active',nativeArtifacts:'first_page'}};
}
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const rec=fixtures.captureArchive(provider,{browserScope:true}),id=rec.artifact.identity,account=id.workspaceId;
  const dir=newDir(),ac=access(provider,dir),handle=crypto.randomUUID(),rootId=(await F.initialize(ac,id)).root_id;
  fixture(provider,{...ac.writer,restoreWorkspaceDirectory:()=>assert.fail('v2 access'),openStore:()=>assert.fail('v2 writer')},[rec]);
  const profile=global.CAEProviderJobProfiles[provider];
  profile.catalogRoute=profiles[provider].catalogRoute;profile.catalogBytes=profiles[provider].catalogBytes;
  profile.projectCatalog=profiles[provider].projectCatalog;
  profile.wire.libraryInventory=profiles[provider].wire.libraryInventory;
  const api=global.ChatArchiveJobTransport.forProvider(provider),initial=sample(provider,account);
  let response=structuredClone(initial),pinned=dir,calls=0,switchRoot=false;
  store.directory=async()=>dir;store.workingFolders=async()=>({dir:pinned,rootId});
  api.readBound=async(o,op)=>{
   assert.equal(op,'libraryInventory');assert.equal(o.accountId,account);calls++;
   if(switchRoot)pinned=newDir();
   return {result:response};
  };
  global.ChatArchiveJobTransport.forProvider=()=>api;
  const run=(action='saveCatalog',confirmed=true,more={})=>global.CAEWorkingVault.run({action,provider,account,tabId:3,rootId,handle,confirmed,...more});
  const inspect=()=>run('inspectCatalog');
  assert.equal((await inspect()).state,'missing');
  await assert.rejects(run('saveCatalog',false));assert.equal(calls,0);
  response.memory='PRIVATE';response.items[0].url='PRIVATE';response.items[0].original_asset={url:'PRIVATE'};
  const first=await run();assert.equal(first.state,'saved');assert.equal(first.sources,2);
  assert.equal(first.records,provider==='chatgpt'?2:3);assert.equal(first.projects,1);
  assert.equal(first.coverage,provider==='chatgpt'?'complete':'partial');
  assert.equal((await inspect()).state,'verified');assert.equal(calls,1);
  const port=await runtime().bind(id,ac),address={...id,kind:'cae.inventory.resources',artifactId:'workspace-resources'};
  const saved=await port.read(address),doc=saved.record.artifact;
  assert(!JSON.stringify(doc).includes('PRIVATE'));assert.equal(doc.coverage.originals,false);
  assert.equal((await port.enumerate('cae.storage.binary')).length,0);
  const files=await list(dir);
  response.items.reverse();response.captured_at='later';
  assert.equal((await run()).state,'unchanged');assert.deepEqual(await list(dir),files);
  response.items.find(x=>x.placements?.length).placements[0].account_id='wrong';
  await assert.rejects(run(),/scope/);
  response=structuredClone(initial);response.items.push({...response.items[0],name:'ambiguous'});
  await assert.rejects(run(),/ambiguous/);
  response=structuredClone(initial);response.items=[];response.folders=[];response.status='partial';
  await assert.rejects(run(),/Incomplete empty/);assert.deepEqual(await list(dir),files);
  response=structuredClone(initial);response.items[0].name='changed';switchRoot=true;
  await assert.rejects(run(),/folder changed/);assert.deepEqual(await list(dir),files);
  pinned=dir;switchRoot=false;
  if(provider==='chatgpt')response.links_status='partial';
  assert.equal((await run()).coverage,'partial');
  assert.notEqual((await port.read(address)).revision,saved.revision);
  assert.deepEqual((await port.read(address,saved.revision)).record,saved.record);
  if(provider==='claude'){
   const fileId=crypto.randomUUID();
   response.items.push({...response.items[0],id:'project-file:'+fileId,fileId});await run();
  }
  let bad=false,reads=0;
  const operations=[],readBound=api.readBound,verifyTab=api.verifyTab,bytes=Buffer.from('hello world');
  api.readBound=async(o,op,args)=>{
   if(op!=='resourceRead')return readBound(o,op,args);
   const r=args.resource;assert.equal(o.accountId,account);assert.equal(r.representation,'original');
   reads++;return {result:{...r,bytes:bad?0:bytes.length,base64:bytes.toString('base64')}};
  };
  api.verifyTab=async o=>{
   const v=await verifyTab(o),call=v.rpc.call;let sent=false;
   v.rpc.call=async(op,x)=>{
    if(['sourceStart','assetStart'].includes(op)){
     assert.equal(x.expectedAccountId,account);if(op==='sourceStart')assert(x.projectId);
     operations.push(op);reads++;return {contentType:'application/octet-stream'};
    }
    if(op==='sourceRead'){
     if(sent)return {done:true,totalBytes:bad?0:bytes.length};
     sent=true;return {base64:bytes.toString('base64'),byteLength:bytes.length};
    }
    if(op!=='sourceClose')return call(op,x);
   };
   return v;
  };
  if(provider==='chatgpt'){
   const f=profile.catalogRoute;
   const native=structuredClone(response);native.items[0].library_artifact_type='deep_research_report';
   const d=global.CAEResourceCatalog.snapshot(profile,account,native);
   assert.equal(f(d.records.find(x=>x.name==='changed'),[]),null);
   const conflict=structuredClone(response);
   conflict.unmatched_project_refs.push({identityConflict:true,file_id:response.items[0].file_id});
   const c=global.CAEResourceCatalog.snapshot(profile,account,conflict);
   assert.equal(c.records.filter(x=>x.conflict).length,1);
  }
  const review=()=>run('catalogFiles'),view=await review();
  const keys=view.rows.filter(x=>!x.reason).map(x=>x.key);
  assert.equal(keys.length,2,JSON.stringify(view.rows));
  const pick={keys,token:view.token},fetch=(o=pick)=>run('catalogFetch',true,o);
  await assert.rejects(run('catalogFetch',false,pick));
  await assert.rejects(fetch({...pick,keys:[keys[0],keys[0]]}));
  if(provider==='claude')await assert.rejects(fetch({...pick,keys:[view.rows.find(x=>x.reason).key]}));
  const one={...pick,keys:keys.slice(0,1)};
  await run('catalogExclude',true,one);await assert.rejects(fetch());
  const denied=await review();assert.equal(denied.rows.filter(x=>x.excluded).length,1);
  await assert.rejects(fetch({...pick,token:denied.token}),/excluded/);
  await run('catalogInclude',true,{...one,token:denied.token});assert.equal(reads,0);
  const beforeFiles=await list(dir);response.items[0].name='drift';
  assert.equal((await fetch()).state,'partial');assert.equal(reads,0);response.items[0].name='changed';
  bad=true;assert.equal((await fetch()).verified,0);assert.equal(reads,1);assert.deepEqual(await list(dir),beforeFiles);
  bad=false;
  assert.deepEqual(await fetch(),{state:'verified',verified:2,existing:0,newBlobs:1,reused:1,remaining:0});
  if(provider==='chatgpt')assert.deepEqual(operations.slice(-2).sort(),['assetStart','sourceStart']);
  assert.equal((await port.enumerate('cae.storage.binary')).length,1);
  const originals=await port.enumerate('cae.inventory.original');assert.equal(originals.length,2);
  const display=await run('catalogFiles',true,{placements:true});
  assert.equal(display.rows.filter(x=>x.linked).length,2);
  const done=await list(dir);assert.equal((await fetch()).existing,2);assert.equal(reads,3);
  assert.deepEqual(await list(dir),done);
  response.items[0].name='next';await run();await assert.rejects(fetch());
  const next=await review();assert.equal((await fetch({...pick,token:next.token})).reused,2);
  assert.equal((await port.enumerate('cae.inventory.original')).length,4);
  assert.equal((await port.enumerate('cae.storage.binary')).length,1);
  console.log('PASS',provider,'consent, exclusions, drift, length, alias, SHA reuse, direct links and revision replay');
  const scanLocal=()=>run('workspaceReview');
  const local=await scanLocal(),file=local.rows.find(x=>x.kind==='file');
  assert.equal(local.files,2);assert.equal(local.trashed,0);
  const change={intent:'move',token:local.token,keys:[file.key]};
  await assert.rejects(run('trashChange',false,change));
  await assert.rejects(run('trashChange',true,{...change,keys:[file.key,file.key]}));
  assert.equal((await run('trashChange',true,change)).state,'moved');
  await assert.rejects(run('trashChange',true,change));
  const trash=await scanLocal();
  assert.equal(trash.trashed,1);assert.equal(trash.files,1);
  assert.equal((await review()).rows.filter(x=>x.reason==='in local Trash').length,1);
  await assert.rejects(fetch({...pick,token:next.token}));
  await run('trashChange',true,{...change,intent:'restore',token:trash.token});
  assert.equal((await scanLocal()).files,2);
  assert.equal((await port.enumerate('cae.storage.binary')).length,1);
  assert.equal((await port.enumerate('cae.inventory.original')).length,4);
  console.log('PASS',provider,'file placement Trash, stale selection rejection, shared bytes retained');
  const prior=calls;dir.permission='prompt';
  await assert.rejects(run());assert.equal(calls,prior);
  console.log('PASS',provider,'scoped v3 catalog, aliases, source-only, partial coverage, no bytes, replay, drift, permission, verified history');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
