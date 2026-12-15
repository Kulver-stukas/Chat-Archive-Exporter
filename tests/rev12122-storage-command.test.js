'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),os=require('node:os'),path=require('node:path');
const {createEnvironment}=require('./manual-fixtures');
const F=require('../contracts/artifact-observation');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const id=n=>'aaaaaaaa-1111-2222-3333-'+String(n).padStart(12,'0');
const account=id(11)+'_'+id(12);
const branch=id(31),other=id(32);
const source=path=>fs.readFileSync(require.resolve('../'+path),'utf8');
const error=code=>e=>e.code===code;

function fixture(e,n,label='CAE_FIXTURE_ALPHA'){
  const c=e.chat(n);
  return {...c,branchNode:branch,projectId:'',archiveStateKnown:true,projectMembershipKnown:true,
    archived:false,complete:!label,completeness:{conversation:!label,resources:true,metadata:true},
    resourceReferencesComplete:true,resourceInventoryComplete:true,resources:[],
    messages:[{id:id(30),role:'user',content:'Question'},
      {id:branch,role:'assistant',parentId:id(30),content:label?'Before [Content not interpreted] after':'Answer',
        ...(label?{sourceFragments:[F.sourceFragment([1],'retained','no_decoder',label),
          F.sourceFragment([2],'excluded','policy_excluded')]}:{})}],warnings:[]};
}

// Independent logical store. Reopen serialized bytes, never a Markdown layout.
// These tests substitute only the dialogue port. The outer workspace and
// configuration still use the existing writer and real scheduler code.
function alternate(b,rows){
  const A=b.CAEArchiveStoragePort;
  const backend={id:'test.csd',open({identity,operationId},access){
    const key=[identity.providerId,identity.workspaceId,identity.conversationId].join('/');
    const assertIdentity=i=>assert.deepEqual({...i,branchNode:undefined},{...identity,branchNode:undefined});
    async function read(i){
      assertIdentity(i);
      const bytes=rows.get(key);
      if(!bytes)return {exists:false,revision:null,integrity:'not_indexed'};
      const doc=b.CAEStructuredDocument.parse(bytes,{legacy:false});assertIdentity(doc.identity);
      return {exists:true,revision:digest(bytes),sha256:digest(bytes),integrity:'verified',
        providerUpdated:doc.revision.providerUpdated,semantic:doc.revision.semanticSha256,
        coverage:{dialogue:doc.completeness.conversation}};
    }
    async function commit(record,{expectedRevision,check}){
      await check();
      const prior=await read(record.identity);
      if(prior.semantic===record.revision.semanticSha256)return {status:'recovered',sha256:prior.sha256};
      if(prior.revision!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
      const bytes=b.CAECSDCore.projectArchive(record,null,'json').text;
      rows.set(key,bytes);
      return {status:'saved',sha256:digest(bytes)};
    }
    return {schema:A.SCHEMA,read,assertIdentity,commit,
      assertBound:()=>access.store.verifyDialogueScope(identity,operationId,access.prefix,access.store.rootHandle),
      async inspect(i){return {action:'read',expectedRevision:(await read(i)).revision};},
      prepare(i,{inspection}){assertIdentity(i);return {path:null,expected:inspection.expectedRevision};},
      commitPrepared:(record,stage,options)=>commit(record,{...options,expectedRevision:stage.expected}),
      async inspectObservation(record){
        const prior=await read(record.identity);
        return {...prior,priorSha256:prior.sha256,sameRevision:prior.providerUpdated===record.revision.providerUpdated,
          sameSemantic:prior.semantic===record.revision.semanticSha256};
      },
      writeCandidate(){assert.fail('unexpected candidate');},
      preserveCoverage(){assert.fail('unexpected backup');}};
  }};
  b.CAEDialogueStorage=b.CAEDialogueStorageRegistry.create({
    active:backend.id,legacy:A.dialogueBackend.id,backends:[backend,A.dialogueBackend]});
}

// Separate on-disk logical backend. Each reboot opens the same bytes from disk,
// not an in-memory object retained by the scheduler.
function diskRows(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cae-csd-'));
  const file=key=>path.join(dir,encodeURIComponent(key));
  process.once('exit',()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {get(key){try{return fs.readFileSync(file(key),'utf8');}catch(e){if(e.code!=='ENOENT')throw e;}},
    set(key,bytes){const target=file(key);fs.writeFileSync(target+'.tmp',bytes);fs.renameSync(target+'.tmp',target);},
    get size(){return fs.readdirSync(dir).length;},
    values(){return fs.readdirSync(dir).sort().map(f=>fs.readFileSync(path.join(dir,f),'utf8'));}};
}
function environment(provider,substitute){
  const e=createEnvironment(),claude=provider==='claude',rows=substitute?diskRows():null;
  if(claude){e.scopeAccount=account;e.tabProvider=provider;}
  e.normalizedChats.set(id(1),fixture(e,1));e.normalizedChats.set(id(2),fixture(e,2,null));
  function boot(){
    e.reload();const b=e.box;
    if(substitute)alternate(b,rows);
    if(!claude)return e.C;
    b.chrome.tabs.get=async tabId=>({id:tabId,url:'https://claude.ai/chat/'+id(1)});
    b.chrome.storage.local.get=async k=>k===null?structuredClone(e.storage):{[k]:structuredClone(e.storage[k])};
    for(const file of ['lib/vault-diagnostics.js','lib/vault-integrity.js','lib/workspace-snapshot.js'])
      vm.runInContext(source(file),b,{filename:file});
    const J=b.CAEWorkspaceSnapshot,V=J.writer(provider);
    V.restoreWorkspaceDirectory=async()=>e.root;
    return J;
  }
  return {e,rows,boot};
}

async function exercise(provider,substitute,mode,fault){
  const {e,rows,boot}=environment(provider,substitute),claude=provider==='claude';
  const current=mode==='current',ids=current?[id(1)]:[id(1),id(2)];
  const o={provider,account,tabId:1,kind:mode,currentId:id(1),ids,...(current?{branchNode:branch}:{})};
  const jobId='command-'+provider+'-'+mode,storageKey='cae.workspace-snapshot.v1.'+provider+'.'+account;
  let J=boot();
  const first=claude?await J.submit(o):await e.submit({...e.opts(jobId,ids.map((_,i)=>e.chat(i+1)),'vault',current?'current':'all'),branchNode:o.branchNode});
  const op=claude?first.id:jobId;
  const readJob=async()=>claude?structuredClone(e.storage[storageKey]):e.S.get(op);
  const key=(claude?'observation:':'chat:')+ids[0];
  // Fail the progress write after the physical commit. The durable cursor and
  // checkpoint must survive. Resume through the original backend, freshly bound.
  let interrupted=false;
  const hook=(owner,method,job)=>{
    const original=owner[method];
    owner[method]=async v=>{
      if(!interrupted&&job(v)?.last_dialogue_receipt){interrupted=true;throw Error('simulated crash before ack');}
      return original(v);
    };
  };
  if(fault==='stage'){
    const method=claude?'stageObservation':'stage',original=e.S[method];
    e.S[method]=async(...args)=>{
      const saved=await original(...args);
      if(!interrupted&&args[1]===key){interrupted=true;throw Object.assign(Error('simulated interruption after durable stage'),{code:'VAULT_JOURNAL'});}
      return saved;
    };
  }else if(claude)hook(e.box.chrome.storage.local,'set',v=>v[storageKey]);
  else hook(e.S,'put',j=>j);
  await J.tick();
  const held=await readJob();assert(interrupted,JSON.stringify(held).slice(0,500));
  assert.equal(held.cursor??held.chat_index,0);assert.equal(held.last_dialogue_receipt,undefined);
  const cp=await e.S.entry(op,key);
  assert(cp);
  if(fault!=='stage'||held.pending_dialogue!==undefined)assert.equal(held.pending_dialogue,cp.dialogue_intent.checksum);
  assert.equal(cp.command.selection.mode,mode);assert.equal(cp.command.capturedBranch,branch);
  assert.equal(cp.command.selection.branchNode,current?branch:null);
  const bytes=await cp.blob.text(),doc=JSON.parse(bytes);
  assert.equal(doc.revision.semanticSha256,cp.command.semantic);assert.equal(doc.completeness.conversation,false);
  const fragments=doc.messages.at(-1).sourceFragments;
  assert.equal(fragments[0].source.representation.label,'CAE_FIXTURE_ALPHA');
  assert.deepEqual(fragments[0].source.ordinal,[1]);
  assert.equal(fragments[1].source.reason,'policy_excluded');
  assert(!('representation' in fragments[1].source));
  assert.equal(fragments[0].href,'#'+doc.messages.at(-1).id);
  if(substitute)assert.equal(rows.size,fault==='stage'?0:1);
  else if(fault==='stage'){
    const V=e.box.CAEProviderJobProfiles[provider].writer(),ws=claude?account:e.account;
    const reg=await V.registeredWorkspace(e.root,ws);
    if(reg)assert.equal(Object.keys((await V.readWorkspaceIndex(e.root,reg.prefix,ws)).chats).length,0);
  }
  // The live provider now offers B. Recovery must reuse sealed A.
  e.normalizedChats.get(id(1)).branchNode=other;
  J=boot();e.advance(600000);
  if(!claude)await J.retry(op);
  for(let i=0;i<4;i++)await J.tick();
  const saved=await readJob();
  assert.equal(saved.cursor??saved.chat_index,ids.length,JSON.stringify(saved).slice(0,470));
  assert.equal(saved.pending_dialogue,undefined);
  assert.equal(saved.last_dialogue_receipt.identity.conversationId,ids.at(-1));
  assert.equal(saved.last_dialogue_receipt.coverage.dialogue,!current);
  assert.equal(saved.last_dialogue_receipt.coverage.graph,null);
  assert.equal(saved.last_dialogue_receipt.integrity,'verified');
  assert.equal(await e.S.entry(op,key),null);
  assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT').length,ids.length);
  if(!claude)assert(e.wireCalls.some(x=>x.type==='CAE_OBSERVE_CONVERSATION'&&x.purpose==='archive'));
  if(substitute){
    assert.equal(rows.size,ids.length);const restored=JSON.parse([...rows.values()][0]);
    assert.equal(restored.revision.semanticSha256,cp.command.semantic);
    assert.deepEqual(restored.messages,doc.messages);
  }else{
    const V=e.box.CAEProviderJobProfiles[provider].writer();
    const workspaceId=claude?account:e.account;
    const {prefix}=await V.registeredWorkspace(e.root,workspaceId);
    const records=(await V.readWorkspaceIndex(e.root,prefix,workspaceId)).chats;
    assert.equal(Object.keys(records).length,ids.length);
    const file=await (await V.lookupFile(e.root,records[id(1)].path)).handle.getFile();
    assert(!(await file.text()).includes('CAE_FIXTURE_ALPHA'));
    if(!claude)await V.rememberWorkspaceDirectory(workspaceId,e.root);
    const access={writer:V,dir:e.root,prefix,records};
    const enumerate=()=>e.box.CAEDialogueStorage.enumerate({providerId:provider,workspaceId,access});
    const list=await enumerate();
    assert.equal(list.coverage[id(1)].conversation,false);assert.equal(list.coverage[id(1)].graph,null);
    if(!current)assert.equal(list.coverage[id(2)].conversation,true);
    const original=V.readWorkspaceIndex;
    V.readWorkspaceIndex=async(...args)=>{const v=await original(...args);v.chats[id(1)].updated='2030-01-01';return v;};
    const drift=await enumerate();
    assert.equal(drift.integrity[id(1)],'unverified');assert(!drift.coverage[id(1)]);
    V.readWorkspaceIndex=original;
    e.root.granted=false;await assert.rejects(enumerate,error('VAULT_PERMISSION_REQUIRED'));
  }
  console.log('PASS',provider,mode,substitute?'independent CSD':'production v2',fault+' recovery and branch pin');
}
async function changedSelection(provider){
  const {e,boot}=environment(provider,false),J=boot(),claude=provider==='claude';
  const jobId='selection-change-'+provider;
  const o={provider,account,tabId:1,kind:'current',currentId:id(1),branchNode:other};
  if(claude)await J.submit(o);
  else await e.submit({...e.opts(jobId,[e.chat(1)],'vault','current'),branchNode:other});
  for(let i=0;i<3;i++)await J.tick();
  const job=claude?await J.inspect(o):await e.S.get(jobId);
  assert.equal(job.counts.conflict,1);
  assert.equal((claude?job.outcomes:job.audit.outcomes)[0].code,'SELECTION_CHANGED');
  assert.equal(job.last_dialogue_receipt,undefined);
  const V=e.box.CAEProviderJobProfiles[provider].writer(),ws=claude?account:e.account;
  const reg=await V.registeredWorkspace(e.root,ws);
  if(reg)assert.deepEqual(Object.keys((await V.readWorkspaceIndex(e.root,reg.prefix,ws)).chats),[]);
}
async function missingStage(){
  const e=createEnvironment(),opts=e.opts('command-missing-stage',[e.chat(1)],'vault','current');
  await e.submit(opts);
  e.box.ChatArchiveVault.sampleChatIntegrity=async()=>{throw Error('read fault');};
  await e.C.tick();
  const held=await e.S.get(opts.requestId);
  assert(held.pending_dialogue);
  await e.S.dropEntry(held,'chat:'+id(1));
  e.reload();await e.C.retry(held.id);await e.C.tick();
  const after=await e.S.get(held.id);
  assert.equal(after.status,'storage_error');assert.equal(after.chat_index,0);
  assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT').length,1);
}
async function verifiedSkip(){
  const e=createEnvironment(),V=e.box.ChatArchiveVault;
  e.normalizedChats.set(id(1),{...fixture(e,1,null),normalizerVersion:e.box.ChatArchiveProviders.legacy.dialogueCaptureRevision});
  const run=async n=>{
    const o=e.opts('command-skip-'+n);
    await e.submit(o);await e.drain();return e.S.get(o.requestId);
  };
  const seed=await run(1),skip=await run(2);
  assert.equal(skip.audit.outcome_counts.verified_current,1);
  assert.equal(skip.last_dialogue_receipt.operationId,skip.id);
  assert.equal(skip.last_dialogue_receipt.sha256,seed.last_dialogue_receipt.sha256);
  const sample=V.sampleChatIntegrity;
  V.sampleChatIntegrity=async(...args)=>({...await sample(...args),[id(1)]:'modified'});
  const drift=await run(3);
  assert.equal(drift.status,'storage_error');
  assert.equal(drift.chat_index,0);assert.equal(drift.last_dialogue_receipt,undefined);
  assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT').length,1);
}
async function isolatedSource(){
  const e=createEnvironment(),b=e.box,A=b.CAEArchiveStoragePort;
  const i={providerId:'chatgpt',workspaceId:e.account,conversationId:id(1)};
  const run=async label=>{
    const record=A.capture(fixture(e,1,label),{...i,workspace:'Fixture',exportedAt:'2026-11-02T12:00:00Z'});
    const cp=A.checkpoint(record),restored=await A.decodeCheckpoint(i,cp);
    const md=b.CAECSDCore.projectArchive(restored,b.ChatArchiveNormalize,'markdown').text;
    assert.equal(restored.revision.semanticSha256,record.revision.semanticSha256);
    assert(!md.includes(label));
    return {md,sha:restored.revision.semanticSha256};
  };
  const a=await run('CAE_FIXTURE_ALPHA'),b2=await run('CAE_FIXTURE_BETA');
  assert.equal(a.md,b2.md);assert.notEqual(a.sha,b2.sha);
  const registry=b.CAEDialogueStorage,backend=registry.active;
  const command=registry.item({...i,backend,operationId:'scope-drift'});
  const selection={version:1,mode:'current',index:0,branchNode:branch};
  let stored;
  const test=opts=>command.execute({selection,load:async()=>stored,prepare:async()=>({
    record:A.capture(fixture(e,1),{...i,workspace:'Fixture'}),metadata:{path:null}}),
    stage:async({blob,details})=>{
      const entryId='chat:'+i.conversationId;
      stored={...details,jobId:'scope-drift',key:'scope-drift|'+entryId,entryId,blob};
      throw Error('interrupted');
    },withBinding:()=>assert.fail('unexpected write'),...opts});
  await assert.rejects(test({}),/interrupted/);
  for(const change of [{index:1,mode:'selected'},{mode:'selected'},{branchNode:other},{version:2}]){
    await assert.rejects(test({selection:{...selection,...change}}),error('STAGED_CHECKSUM'));
  }
  await assert.rejects(test({load:async()=>({...stored,blob:new Blob(['{}'])})}),error('STAGED_CHECKSUM'));
  await assert.rejects(registry.enumerate({...i,backend:'not-a-store'}),error('INVALID_STORAGE_CONTRACT'));
}
(async()=>{
  await isolatedSource();await missingStage();await verifiedSkip();
  for(const provider of ['chatgpt','claude'])await changedSelection(provider);
  console.log('PASS scoped intent, changed branch, rejected stage loss and verified preflight');
  for(const provider of ['chatgpt','claude'])for(const store of [false,true])
    for(const mode of ['current','selected'])for(const fault of ['stage','ack'])await exercise(provider,store,mode,fault);
})().catch(e=>{console.error(e);process.exitCode=1;});
