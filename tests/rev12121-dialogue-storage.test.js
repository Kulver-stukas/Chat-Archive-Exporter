'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {createEnvironment}=require('./manual-fixtures');
const account='11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222';
const conversationId='aaaaaaaa-1111-4222-8333-000000000001';
const operationId='fixture-dialogue-0001';
const digest=text=>crypto.createHash('sha256').update(text).digest('hex');
const code=c=>e=>e.code===c;
const resolveIntent=(providerId,backend)=>({providerId,workspaceId:account,operationId,backend,conversationId});

// Independent CSD-only test implementation. A new binding reopens the same
// serialized bytes. It has no workspace directories or Markdown renderer.
function jsonBackend(box,rows){
  const A=box.CAEArchiveStoragePort;
  return {id:'fixture.json',open(intent,access){
    const expected=intent.identity;
    const key=JSON.stringify([expected.providerId,expected.workspaceId,expected.conversationId]);
    function assertIdentity(id){
      assert.equal(id.providerId,expected.providerId);
      assert.equal(id.workspaceId,expected.workspaceId);
      assert.equal(id.conversationId,expected.conversationId);
    }
    async function read(id){
      assertIdentity(id);
      const bytes=rows.get(key);
      if(!bytes)return {revision:null,exists:false,integrity:'not_indexed'};
      const d=box.CAEStructuredDocument.parse(bytes,{legacy:false});
      assertIdentity(d.identity);
      const sha256=digest(bytes);
      return {revision:sha256,providerUpdated:d.revision.providerUpdated,exists:true,sha256,
        priorSha256:sha256,integrity:'verified',coverage:{dialogue:d.completeness.conversation}};
    }
    const port={schema:A.SCHEMA,assertIdentity,read,
      async assertBound(){assert.equal(access.owner,operationId);},
      async inspectObservation(record){
        const prior=await read(record.identity);
        return {...prior,sameRevision:prior.providerUpdated===record.revision.providerUpdated,
          sameSemantic:prior.exists&&JSON.parse(rows.get(key)).revision.semanticSha256===record.revision.semanticSha256};
      },
      async commit(record,{expectedRevision,check}){
        await check();
        assertIdentity(record.identity);
        const old=rows.get(key);
        if((old?digest(old):null)!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
        const body=box.CAECSDCore.projectArchive(record,null,'json').text;
        box.CAEStructuredDocument.parse(body,{legacy:false});
        rows.set(key,body);
        return {status:'saved',sha256:digest(body)};
      },
      async writeCandidate(){throw Error('Unexpected candidate');},
      async preserveCoverage(){throw Error('Unexpected replacement');}
    };
    return port;
  }};
}

function fixture(box,providerId,id){
  const updated='2026-11-03T00:00:00Z';
  const observation={id,title:'Fixture',created:'2026-11-02T00:00:00Z',updated,
    archived:false,projectId:'',archiveStateKnown:true,projectMembershipKnown:true,
    complete:true,completeness:{conversation:true,resources:true,metadata:true},
    resourceReferencesComplete:true,resourceInventoryComplete:true,coverageContract:1,
    messages:[{id:'q',role:'user',content:'Test question'},{id:'a',role:'assistant',content:'Test answer'}],
    resources:[],excludedCategories:['account_and_project_memory']};
  const record=box.CAEArchiveStoragePort.capture(observation,{providerId,workspaceId:account,
    conversationId:id,workspace:'Fixture',exportedAt:updated,legacyResourceReferences:true});
  return {observation,record};
}

async function substitution(providerId){
  const e=createEnvironment(),b=e.box,A=b.CAEArchiveStoragePort,D=b.CAEDialogueStorageRegistry;
  const V=b.CAEProviderJobProfiles[providerId].writer(),renderer=b.CAEProviderJobProfiles[providerId].renderer();
  const lock=await V.acquireLock(true,{rootHandle:e.root,workspaceId:account});
  let release,closed;
  try{
    release=await V.acquireVaultGuard(e.root,lock,{workspaceId:account,jobId:operationId,operation:'manual_export'});
    const prefix=await V.resolveWorkspacePrefix(e.root,V.storage.folderName+'/Workspace_Fixture',account);
    const store=await V.openStore(e.root,{requireGuard:true,guardToken:lock});
    await store.useWorkspace(prefix,account);
    const access={writer:V,store,prefix},rows=new Map(),json=jsonBackend(b,rows);
    const make=()=>D.create({active:json.id,legacy:A.dialogueBackend.id,backends:[A.dialogueBackend,json]});
    assert.throws(()=>D.create({active:json.id,legacy:json.id,backends:[json,json]}),code('INVALID_STORAGE_CONTRACT'));
    assert.throws(()=>make().item(resolveIntent(providerId,'unknown')),code('INVALID_STORAGE_CONTRACT'));
    assert.equal(make().item(resolveIntent(providerId)).intent.backendId,A.dialogueBackend.id);
    const wrong={...resolveIntent(providerId,A.dialogueBackend.id),operationId:'someone-else'};
    await assert.rejects(make().item(wrong).bind(access),code('VAULT_GUARD_UNAVAILABLE'));
    const accepted=make().item(resolveIntent(providerId,A.dialogueBackend.id));
    await assert.rejects(accepted.bind({...access,prefix:'other'}),code('VAULT_GUARD_UNAVAILABLE'));
    await assert.rejects(accepted.bind({...access,store:{...store,rootHandle:{}}}),code('VAULT_GUARD_UNAVAILABLE'));
    const {observation,record}=fixture(b,providerId,conversationId);
    for(const [backend,binding] of [[A.dialogueBackend.id,access],[json.id,{owner:operationId}]]){
      const spec=resolveIntent(providerId,backend);
      const stages=new Map();
      let reads=0,stopped=false;
      async function run(){
        const item=make().item(spec);
        return b.CAEArchiveJobRuntime.archiveItem({
          load:()=>stages.get(conversationId),
          prepare:()=>{reads++;return A.checkpoint(record);},
          stage:cp=>{
            const s={jobId:operationId,blob:cp.blob,...item.seal({archive_checkpoint:cp.archive_checkpoint,
              observed:observation,sha256:cp.sha256})};
            stages.set(conversationId,s);
            return s;
          },
          commit:async s=>{
            item.verify(s);
            const bindingPort=await item.bind(binding);
            if(backend===A.dialogueBackend.id)closed=bindingPort;
            const restored=await A.decodeCheckpoint(item.intent.identity,s);
            return bindingPort.publish({kind:'observation',record:restored,observation:s.observed},{renderer});
          },
          acknowledge:result=>{
            assert.equal(result.dialogueReceipt?.integrity,'verified');
            assert.equal(result.dialogueReceipt.coverage.dialogue,true);
            assert.equal(result.dialogueReceipt.coverage.graph,null);
            assert.equal(result.dialogueReceipt.backendId,backend);
            if(!stopped){stopped=true;throw Error('Lost acknowledgement');}
          },
          release:()=>stages.delete(conversationId)
        });
      }
      await assert.rejects(run(),/Lost acknowledgement/);
      assert.equal(stages.size,1);
      const stage=stages.get(conversationId);
      const item=make().item(spec);
      assert.throws(()=>item.verify({...stage,observed:{...stage.observed,complete:false}}),code('STAGED_CHECKSUM'));
      assert.throws(()=>item.verify({...stage,dialogue_intent:undefined}),code('STAGED_CHECKSUM'));
      assert.throws(()=>make().item({...spec,conversationId:'other-id'}).verify(stage),code('STAGED_CHECKSUM'));
      assert.throws(()=>make().item({...spec,providerId:'other'}).verify(stage),code('STAGED_CHECKSUM'));
      assert.throws(()=>make().item({...spec,backend:backend===json.id?A.dialogueBackend.id:json.id}).verify(stage),code('STAGED_CHECKSUM'));
      assert.throws(()=>make().item({...spec,backend:undefined}).verify(stage),code('STAGED_CHECKSUM'));
      assert.throws(()=>item.verify({...stage,jobId:'other-job'}),code('STAGED_CHECKSUM'));
      assert.throws(()=>item.verify({...stage,entryId:'chat:other-id'}),code('STAGED_CHECKSUM'));
      const before=await (await item.bind(binding)).read();
      const result=await run();
      assert.equal(result.code,'VERIFIED_CURRENT');
      assert.equal(stages.size,0);
      assert.equal(reads,1);
      assert.equal(result.dialogueReceipt.sha256,before.sha256);
      const bound=await item.bind(binding);
      const input={kind:'observation',record,observation};
      await assert.rejects(bound.publish(input,{renderer,check(){throw Error('Stopped');}}),/Stopped/);
      await assert.rejects(bound.publish({...input,record:{...record,identity:{...record.identity,workspaceId:'other'}}},{renderer}),code('STAGED_CHECKSUM'));
      assert.equal((await bound.read()).revision,before.revision);
      console.log('PASS dialogue storage:',providerId,backend);
    }
    assert.equal(rows.size,1);
    const invalid=open=>D.create({active:json.id,legacy:json.id,backends:[{id:json.id,open}]})
      .item(resolveIntent(providerId,json.id)).bind({owner:operationId});
    await assert.rejects(invalid(()=>({schema:'cae.unrecognized.v1'})),code('INVALID_STORAGE_CONTRACT'));
    const incomplete=await invalid((...args)=>({...json.open(...args),preserveCoverage:null}));
    const input={kind:'observation',record,observation};
    await assert.rejects(incomplete.publish(input,{renderer}),code('INVALID_STORAGE_CONTRACT'));
    const changed=await invalid((...args)=>({...json.open(...args),read:async id=>({
      ...await json.open(...args).read(id),sha256:'0'.repeat(64)})}));
    await assert.rejects(changed.publish(input,{renderer}),code('VAULT_DISK_VERIFY'));
  }finally{await release?.();await lock();}
  await assert.rejects(closed.read(),code('VAULT_GUARD_UNAVAILABLE'));
}

async function physicalMismatch(throwOnRead){
  const e=createEnvironment();
  const opts=e.opts('manual-dialogue-12345',[e.chat(1)],'vault','current');
  await e.submit(opts);
  const V=e.box.ChatArchiveVault;
  const sample=V.sampleChatIntegrity;
  let reads=0;
  V.sampleChatIntegrity=async(...args)=>{
    const state=await sample(...args);
    reads++;
    if(throwOnRead)throw Error('Interrupted device read');
    for(const k of Object.keys(state))state[k]='modified';
    return state;
  };
  await e.C.tick();
  assert(reads>0);
  const held=await e.S.get(opts.requestId);
  assert.equal(held.status,'storage_error');
  assert.equal(held.chat_index,0);
  assert.equal(held.last_dialogue_receipt,undefined);
  const [stage]=await e.S.entries(opts.requestId);
  assert.equal(stage.dialogue_intent.operationId,opts.requestId);
  assert.equal(stage.dialogue_intent.backendId,held.dialogue_backend);
  const item=e.box.CAEDialogueStorage.item({operationId:held.id,providerId:held.provider,workspaceId:held.account,
    conversationId:e.chat(1).id,backend:held.dialogue_backend});
  assert.throws(()=>item.verify({...stage,path:stage.path+'.other'}),code('STAGED_CHECKSUM'));
  e.reload();await e.C.resume();e.advance(70000);
  assert.equal((await e.S.get(opts.requestId)).status,'storage_error');
  await e.C.retry(opts.requestId);
  const job=await e.drain();
  assert.equal(job.active,false);
  const saved=await e.S.get(opts.requestId);
  assert.equal(saved.last_dialogue_receipt.integrity,'verified');
  assert.equal(saved.last_dialogue_receipt.coverage.graph,null);
  assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT').length,1);
  console.log('PASS dialogue storage: retained checkpoint, one fetch after',throwOnRead?'read exception':'digest mismatch');
}
(async()=>{
  const source=name=>require('node:fs').readFileSync(require.resolve(name==='manual-jobs'?'./history/manual-jobs.js':'../lib/'+name+'.js'),'utf8');
  for(const controller of ['manual-jobs','workspace-snapshot']){
    assert.doesNotMatch(source(controller),/\.vaultV2\b|['"]vault\.v2['"]/);
    assert.match(source(controller),/CAEDialogueStorage\.item\(/);
  }
  assert.doesNotMatch(source('dialogue-storage'),/\b(?:chatgpt|claude|gemini|grok|vaultV2)\b/i);
  for(const p of ['chatgpt','claude'])await substitution(p);
  for(const throwing of [true,false])await physicalMismatch(throwing);
})().catch(e=>{console.error(e);process.exitCode=1;});
