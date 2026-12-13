'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createEnvironment}=require('./manual-fixtures'),F=require('../contracts/artifact-observation');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const id=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0'),account=id(11)+'_'+id(12);
const msg=(id,role,content)=>({id,role,content,textContent:content});
function fixture(n){return {id:id(n),title:'Fixture '+n,created:'2026-11-01T00:00:00Z',updated:'2026-11-02T00:00:00Z',branchNode:'a1',projectId:'',archived:false,archiveStateKnown:true,projectMembershipKnown:true,complete:true,completeness:{conversation:true,resources:true,metadata:true},resourceReferencesComplete:true,resourceInventoryComplete:true,coverageContract:1,messages:[msg('q1','user','Question'),msg('a1','assistant','Answer')],resources:[],warnings:[],normalizerVersion:'fixture.1'};}
function fragment(c,label){return {...c,complete:false,completeness:{...c.completeness,conversation:false},messages:[c.messages[0],{...c.messages[1],sourceFragments:[F.sourceFragment([1],'retained','no_decoder',label)]}]};}
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const e=createEnvironment(),b=e.box,A=b.CAEArchiveStoragePort,C=b.CAEStructuredDocument,V=b.CAEProviderJobProfiles[provider].writer(),renderer=b.CAEProviderJobProfiles[provider].renderer();
  const context=c=>({providerId:provider,workspaceId:account,conversationId:c.id,workspace:'Fixture',exportedAt:c.updated,timeZone:'UTC',legacyResourceReferences:true});
  const capture=c=>A.capture(c,context(c)),ev=r=>A.semanticEvidence(r.core.document);
  const c=fixture(1),upgrade={...c,normalizerVersion:'fixture.2'},changed={...upgrade,messages:[c.messages[0],msg('a1','assistant','Different answer')]};
  const r=capture(c),u=capture(upgrade),d=capture(changed);
  assert.notEqual(r.revision.semanticSha256,u.revision.semanticSha256);
  assert.equal(A.compareRevisions(ev(r),ev(r)).relation,'equal');assert.equal(A.compareRevisions(ev(r),ev(u)).relation,'equivalent');
  assert.equal(A.compareRevisions(ev(r),ev(d)).relation,'unknown');
  assert.equal(A.compareRevisions(ev(r),{...ev(r),compiler:'future'}).relation,'unknown');assert.equal(A.compareRevisions(ev(r),null).relation,'unknown');
  assert.equal(A.compareRevisions(ev(r),ev(capture(fixture(2)))).rules,'unrelated');
  const x=capture(fragment(c,'CAE_FIXTURE_ALPHA')),y=capture(fragment(c,'CAE_FIXTURE_BETA'));
  assert.equal(b.CAECSDCore.projectArchive(x,renderer,'markdown').text,b.CAECSDCore.projectArchive(y,renderer,'markdown').text);
  assert.equal(A.compareRevisions(ev(x),ev(y)).relation,'different');
  const lock=await V.acquireLock(true,{rootHandle:e.root,workspaceId:account});let release;
  try{release=await V.acquireVaultGuard(e.root,lock,{workspaceId:account,operation:'manual_export'});const prefix=await V.resolveWorkspacePrefix(e.root,(provider==='claude'?'Claude':'ChatGPT')+'/Workspace_Fixture',account);const store=await V.openStore(e.root,{requireGuard:true,guardToken:lock});await store.useWorkspace(prefix,account);const port=A.vaultV2({provider,account,prefix,writer:V,store});
   const observed=c=>A.archiveObserved(port,capture(c),{observation:c,renderer});
   const row=async c=>(await V.readWorkspaceIndex(e.root,prefix,account)).chats[c.id],read=async r=>(await (await V.lookupFile(e.root,r.path)).handle.getFile()).text();
   assert.equal((await observed(c)).status,'saved');const prior=await row(c),text=await read(prior);
   assert.equal((await observed(upgrade)).code,'VERIFIED_CURRENT');assert.equal((await observed(changed)).code,'REVISION_COMPARISON_UNVERIFIED');
   assert.equal((await observed({...c,complete:false,completeness:{...c.completeness,conversation:false}})).code,'BRANCH_INCOMPLETE');
   assert.equal((await row(c)).sha256,prior.sha256);assert.equal(await read(prior),text);
   const readback=await port.read(r.identity,{integrity:true});assert.equal(readback.retainedScope,'projection');assert.equal(readback.coverage.graph,null);
   if(provider==='chatgpt'){
   const placement={display:'Fixture',projects:[],containers:[]};
   const plan=async c=>{const record=capture(c),out={...c,project:'',gptId:'',gptName:''},inspection=await port.inspect(record.identity,{item:out,placement,refresh:true});return {record,staged:port.prepare(record.identity,{record,info:context(c),out,placement,inspection,renderer,forceRefresh:true})};};
   const commit=async c=>{const {record,staged}=await plan(c);return port.commitPrepared(record,staged,{renderer});};
   const m=fixture(3);assert.equal((await commit(m)).status,'saved');const mp=await row(m),mt=await read(mp);
   assert.equal((await commit({...m,normalizerVersion:'fixture.2'})).code,'VERIFIED_CURRENT');
   assert.equal((await commit({...m,normalizerVersion:'fixture.2',messages:changed.messages})).code,'REVISION_COMPARISON_UNVERIFIED');assert.equal(await read(mp),mt);
   // Replay an actual v1 projection format into an empty row, then compare it
   // with the new plan. The only v2 witness addition is comparison evidence.
   const legacy=fixture(4),{record,staged}=await plan(legacy),doc=record.core.document,cap=doc.capture;
   const H=C.digest,dialogue=doc.messages.filter(m=>['user','assistant'].includes(m.role)).map(m=>[m.sourceMessageId,m.role,m.children.filter(x=>x.type==='markdown').map(x=>x.text).join('\n\n')]),optional=[...doc.messages.filter(m=>m.role==='thinking'),...doc.sections];
   const witness={schema:1,messages:doc.messages.length,sections:doc.sections.length,prefix:H([doc.messages,doc.sections]),dialogue:H(dialogue),optionalCount:optional.length,optionalHash:H(optional),semantic:doc.revision.semanticSha256};
   const old=port.project(record,renderer,staged.projection_info,md=>md.replace('\n---\n','\n'+['capture_complete: '+cap.complete,...['conversation','resources','metadata'].map(k=>'capture_'+k+'_complete: '+doc.completeness[k]),'capture_resource_references_complete: '+cap.resourceReferencesComplete,'capture_resource_inventory_complete: '+cap.resourceInventoryComplete,'capture_resource_originals_verified: null','excluded_categories: '+JSON.stringify(doc.excludedCategories),'capture_preservation_v1: '+JSON.stringify(witness)].join('\n')+'\n---\n'));
   const historical={...staged,projection_version:1,projection_sha256:old.sha256};delete historical.projection_witness;
   assert.equal((await port.commitPrepared(record,historical,{renderer})).status,'saved');const lr=await row(legacy);assert.equal(await read(lr),old.text);
   const replay=await plan(legacy);assert.equal(replay.staged.projection_witness,1);assert.equal(replay.staged.projection_sha256,lr.sha256);
   assert(['recovered','skipped'].includes((await port.commitPrepared(replay.record,replay.staged,{renderer})).status));assert.equal(await read(lr),old.text);

   // Historical .56 witness (v2) and current .57 publication witness (v3).
   const h=fixture(5),hp=await plan(h),hd=hp.record.core.document;
   const historicalV2=port.project(hp.record,renderer,hp.staged.projection_info,md=>md.replace('\n---\n','\n'+['capture_complete: '+hd.capture.complete,...['conversation','resources','metadata'].map(k=>'capture_'+k+'_complete: '+hd.completeness[k]),'capture_resource_references_complete: '+hd.capture.resourceReferencesComplete,'capture_resource_inventory_complete: '+hd.capture.resourceInventoryComplete,'capture_resource_originals_verified: null','excluded_categories: '+JSON.stringify(hd.excludedCategories),'capture_preservation_v1: '+JSON.stringify({...witness,semantic:hd.revision.semanticSha256,comparison:A.semanticEvidence(hd,2)})].join('\n')+'\n---\n'));
   assert.equal((await port.commitPrepared(hp.record,{...hp.staged,projection_witness:2,projection_sha256:historicalV2.sha256},{renderer})).status,'saved');
   const hr=await row(h);assert.equal(await read(hr),historicalV2.text);assert.equal((await plan(h)).staged.projection_witness,2);
   const observation={...h,toolActivityCoverage:'reported_complete'};
   assert.notEqual(capture(h).revision.semanticSha256,capture(observation).revision.semanticSha256);
   assert.equal((await commit(observation)).code,'PROJECTION_UNCHANGED');assert.equal(await read(hr),historicalV2.text);assert.equal((await row(h)).sha256,hr.sha256);
   const n=fixture(6);assert.equal((await commit(n)).status,'saved');const nr=await row(n),nt=await read(nr);assert(nt.includes('"publication":'));
   const obs=await commit({...n,toolActivityCoverage:'reported_complete'});assert.equal(obs.code,'VERIFIED_CURRENT');assert.equal(obs.observationOnly,true);
   const rel=await commit({...n,branchNode:'other'});assert.equal(rel.code,'REVISION_COMPARISON_UNVERIFIED');assert.equal(await read(nr),nt);assert.equal((await row(n)).sha256,nr.sha256);
   }
   console.log('PASS revision comparison and v2 compatibility:',provider);
  }finally{await release?.();await lock();}
  // Independent filesystem backend: content objects and a head pointer, no
  // Vault path, header, index, or Markdown. Fault before head publication
  // retains the old object; fault after publication reopens exact bytes.
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cae-csd-'));try{
   fs.mkdirSync(path.join(dir,'objects'));fs.mkdirSync(path.join(dir,'heads'));
   const head=path.join(dir,'heads',digest([provider,account,c.id].join('|'))),object=h=>path.join(dir,'objects',h),check=()=>{};let fault=null;
   const assertIdentity=i=>assert.equal(JSON.stringify([i.providerId,i.workspaceId,i.conversationId]),JSON.stringify([provider,account,c.id]));
   async function read(i){assertIdentity(i);if(!fs.existsSync(head))return {exists:false,revision:null,integrity:'not_indexed'};const h=fs.readFileSync(head,'utf8'),bytes=fs.readFileSync(object(h),'utf8');assert.equal(digest(bytes),h);const doc=C.parse(bytes,{legacy:false});assertIdentity(doc.identity);return {exists:true,revision:h,sha256:h,integrity:'verified',providerUpdated:doc.revision.providerUpdated,evidence:A.semanticEvidence(doc),retainedScope:'csd_observation',coverage:{dialogue:doc.completeness.conversation,graph:null}};}
   const storeRecord=record=>{const bytes=b.CAECSDCore.projectArchive(record,null,'json').text,h=digest(bytes);if(!fs.existsSync(object(h)))fs.writeFileSync(object(h),bytes,{flag:'wx'});return h;};
   const port={schema:A.SCHEMA,assertIdentity,assertBound:check,read,async commit(record,{expectedRevision}){const prior=await read(record.identity),h=storeRecord(record);if(prior.sha256===h)return {status:'recovered',sha256:h};if(prior.revision!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};if(prior.exists&&A.compareRevisions(prior.evidence,ev(record)).relation==='different'&&prior.providerUpdated===record.revision.providerUpdated)return {status:'conflict',code:'REVISION_ORDER_UNVERIFIED',candidateSaved:true};if(fault==='before')throw Error('Injected head failure');fs.writeFileSync(head+'.tmp',h);fs.renameSync(head+'.tmp',head);if(fault==='after')throw Error('Injected acknowledgement failure');return {status:'saved',sha256:h};}};
   fault='before';await assert.rejects(A.archive(port,x),/Injected head failure/);assert.equal((await read(x.identity)).exists,false);assert.equal(fs.readdirSync(path.join(dir,'objects')).length,1);
   fault='after';await assert.rejects(A.archive(port,x),/Injected acknowledgement failure/);const first=await read(x.identity);assert.equal(first.retainedScope,'csd_observation');assert.equal(first.coverage.graph,null);
   fault=null;assert.equal((await A.archive(port,x)).status,'recovered');assert.equal((await A.archive(port,y)).code,'REVISION_ORDER_UNVERIFIED');assert.equal((await read(x.identity)).sha256,first.sha256);assert.equal(fs.readdirSync(path.join(dir,'objects')).length,2);assert.equal(C.parse(fs.readFileSync(object(first.sha256),'utf8'),{legacy:false}).revision.semanticSha256,x.revision.semanticSha256);
   console.log('PASS independent filesystem object retention and failure/retry:',provider);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
 }
 const common=fs.readFileSync(require.resolve('../lib/archive-storage-port.js'),'utf8'),sync=fs.readFileSync(require.resolve('../lib/sync.js'),'utf8');assert.doesNotMatch(common,/capture_preservation_v1|readChatHeader|lookupFile|readWorkspaceIndex/);assert.doesNotMatch(sync,/readChatHeader\(|\.renderDocument\(|\.matchesChatFile\(/);
})().catch(e=>{console.error(e);process.exitCode=1;});
