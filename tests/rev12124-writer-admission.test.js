'use strict';
const assert=require('node:assert/strict');
const {createEnvironment}=require('./manual-fixtures');
const id=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0'),account=id(11)+'_'+id(12);
const msg=(id,role,content)=>({id,role,content,textContent:content});
function fixture(n){return {id:id(n),title:'Fixture '+n,created:'2026-11-01T00:00:00Z',updated:'2026-11-02T00:00:00Z',branchNode:'a1',projectId:'',archiveStateKnown:true,projectMembershipKnown:true,archived:false,complete:true,completeness:{conversation:true,resources:true,metadata:true},resourceReferencesComplete:true,resourceInventoryComplete:true,coverageContract:1,messages:[msg('q1','user','Question'),msg('a1','assistant','Answer')],resources:[],warnings:[],normalizerVersion:'fixture.1'};}
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const e=createEnvironment(),b=e.box,A=b.CAEArchiveStoragePort,V=b.CAEProviderJobProfiles[provider].writer(),renderer=b.CAEProviderJobProfiles[provider].renderer();
  const context=c=>({providerId:provider,workspaceId:account,conversationId:c.id,workspace:'Fixture',exportedAt:'2026-12-13T12:00:00Z',timeZone:'UTC',legacyResourceReferences:true});
  const record=c=>A.capture(c,context(c)),placement={display:'Fixture',projects:[],containers:[]},jobId='writer-admission-'+provider;
  const lock=await V.acquireLock(true,{rootHandle:e.root,workspaceId:account});let release;
  try{
   release=await V.acquireVaultGuard(e.root,lock,{workspaceId:account,operation:'manual_export',jobId});
   const prefix=await V.resolveWorkspacePrefix(e.root,(provider==='claude'?'Claude':'ChatGPT')+'/Workspace_Fixture',account),store=await V.openStore(e.root,{requireGuard:true,guardToken:lock});await store.useWorkspace(prefix,account);
   const port=A.vaultV2({provider,account,prefix,writer:V,store});
   const row=async c=>(await V.readWorkspaceIndex(e.root,prefix,account)).chats[c.id];
   const file=async r=>(await V.lookupFile(e.root,r.path)).handle.getFile();
   const inspect=c=>port.inspect(record(c).identity,{item:c,placement,refresh:true});
   const prepare=async c=>{const r=record(c),inspection=await inspect(c);return port.prepare(r.identity,{record:r,info:context(c),out:c,placement,inspection,renderer,forceRefresh:true});};
   const prepared=async c=>port.commitPrepared(record(c),await prepare(c),{renderer});
   const observed=c=>A.archiveObserved(port,record(c),{observation:c,renderer});
   const live=async c=>{
    const binding=await b.CAEDialogueStorage.item({operationId:jobId,backend:b.CAEDialogueStorage.active,providerId:provider,workspaceId:account,conversationId:c.id}).bind({writer:V,store,prefix});
    const inspection=await binding.inspect({item:c,placement,refresh:true});
    if(inspection.action==='skip')return inspection.result;
    return binding.publish({kind:'live_observation',record:record(c),preparation:{info:context(c),out:c,placement,inspection,renderer,forceRefresh:true}},{renderer,background:true});
   };
   const seed=async c=>{const initial=provider==='chatgpt'?await inspect(c):{path:prefix+'/_Unassigned/'+c.title+' ['+c.id+'].md'},plain=port.project(record(c),renderer,{...context(c),exportedAt:c.updated});const s=await store.writeText(initial.path,plain.text,{kind:'chats',key:account+'|'+c.id,remoteChat:c,recovery:true,protectLocal:true});assert.equal(s.status,'saved');return row(c);};
   // Test each admission route against a different genuine pre-witness fixture.
   for(const [n,route] of provider==='chatgpt'?[[1,prepared],[2,observed],[3,live]]:[[2,observed]]){
    const c=fixture(n),prior=await seed(c),before=await file(prior),text=await before.text();assert(!text.includes('capture_preservation_v1:'));
    const r=await route(c);assert.equal(r.status,'skipped');assert.equal(r.code,'VERIFIED_CURRENT');
    const next=await row(c),after=await file(next);assert.equal(next.sha256,prior.sha256);assert.equal(next.bytes,prior.bytes);assert.equal(next.exported,prior.exported);assert.equal(await after.text(),text);assert.equal(after.lastModified,before.lastModified);
   }
   const save=provider==='chatgpt'?prepared:observed;const c=fixture(4);assert.equal((await save(c)).status,'saved');const prior=await row(c),old=await (await file(prior)).text();
   assert.equal((await save(c)).status,'skipped');
   const sibling={...c,messages:[c.messages[0],msg('a2','assistant','Unordered sibling')],branchNode:'a2'};
   assert.equal((await save(sibling)).code,'REVISION_ORDER_UNVERIFIED');assert.equal((await row(c)).sha256,prior.sha256);
   const next={...sibling,updated:'2026-11-03T00:00:00Z'};
   const reject=await A.archiveObserved({...port,preserveCoverage:async()=>null},record(next),{observation:next,renderer});assert.equal(reject.code,'PRIOR_REVISION_UNPRESERVED');assert.equal((await row(c)).sha256,prior.sha256);
   const accepted=await save(next);assert.equal(accepted.status,'saved');assert.equal(accepted.priorRevisionRetained,true);const backup=await V.lookupFile(e.root,accepted.priorRevisionPath);assert.equal(await (await backup.handle.getFile()).text(),old);
   const newer=await row(c);assert.equal((await save(c)).code,'STALE_REVISION');assert.equal((await row(c)).sha256,newer.sha256);
   const weak={...next,updated:'2026-11-04T00:00:00Z',complete:false,completeness:{...next.completeness,conversation:false}};assert.equal((await save(weak)).code,'BRANCH_INCOMPLETE');assert.equal((await row(c)).sha256,newer.sha256);
   assert.equal((await port.read(record(next).identity,{integrity:true})).coverage.graph,null);
   console.log('PASS pre-witness exact no-op in enabled admission routes; unordered sibling, failed backup, retained predecessor, stale/weak replacement:',provider);
  }finally{await release?.();await lock();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
