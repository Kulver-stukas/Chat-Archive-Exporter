/* Common browser composition: registered typed backend, explicitly scoped
 * development access only. Ordinary v2 dialogue jobs remain unchanged.
 * No message route, migration, automatic capture, or UI activation. */
(function(root){'use strict';
 const F=root.CAEVaultV3FSA,R=root.CAEReadableVault,RF=root.CAEReadableVaultFSA,S=root.CAEArchiveStoragePort;
 const known=new Set(['cae.conversation','cae.conversation.message','cae.conversation.visible_predecessor','cae.conversation.path_context',
  'cae.storage.binary',R.TYPE,R.SNAPSHOT,RF.TYPE]);
 const supports=(type,version)=>version===1&&known.has(type);
 function create({fault}={}){
  const legacy={id:'vault-v2',open:()=>{throw Error('Typed artifacts unsupported by V2; use existing dialogue registry.');}};
  const storage=S.createArtifactStorage({backends:[legacy,F.backend({supports,fault})],active:'vault-v2'});
  // The trusted caller is responsible for persisted development-handle pins
  // and scope verification; ordinary user-selected V2 roots never reach here.
  async function bind(identity,access){
   return storage.bind({...identity,backend:'vault-v3-fsa',access});
  }
  // Trusted controller bridge. The operation, logical namespace, physical
  // root and selected graph are pinned before obtaining provider content.
  const A=root.CAEArtifactObservation,C=root.CAECSDArtifact,O=root.CAEConversationObservation;
  const fail=(message,code)=>{throw Object.assign(Error(message),{code});};
  const bad=()=>fail('Typed dialogue stage or intent mismatch.','STAGED_CHECKSUM');
  const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
  const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
  const plain=x=>JSON.parse(JSON.stringify(x));
  function intentFields(operationId,identity,selection){
   A.identity(identity);
   if(identity.kind!=='cae.conversation'||typeof operationId!=='string'||!/^[a-zA-Z0-9_-]{1,120}$/.test(operationId)||
    !selection||Object.keys(selection).sort().join(',')!=='leaf,scope'||!['selected_path','observed_graph'].includes(selection.scope)||
    typeof selection.leaf!=='string'||!selection.leaf||selection.leaf.length>512||/[\x00-\x1f\x7f]/.test(selection.leaf))bad();
   return {schema:'cae.typed-dialogue-intent.v1',backendId:'vault-v3-fsa',operationId,identity:plain(identity),selection:plain(selection)};
  }
  async function physical(access){
   const id=await access?.writer?.physicalRootIdentity?.(access.dir);
   if(!uuid(id))fail('Verified physical root identity required.','V3_ROOT_CHANGED');
   return id;
  }
  async function pinDialogue(operationId,identity,selection,access){
   const fields=intentFields(operationId,identity,selection),opened=await F.opened(fields.identity,access),physicalRootId=await physical(access);
   await opened.assertBound();
   const pinned={...fields,rootId:opened.rootId,physicalRootId};
   return {...pinned,checksum:A.digest(pinned)};
  }
  function verifyIntent(value){
   const fields=intentFields(value?.operationId,value?.identity,value?.selection);
   const pinned={...fields,rootId:value.rootId,physicalRootId:value.physicalRootId};
   if(!uuid(pinned.rootId)||!uuid(pinned.physicalRootId)||A.canonical({...pinned,checksum:A.digest(pinned)})!==A.canonical(value))bad();
   return plain(value);
  }
  function assertSelection(record,intent){
   C.validate(record);const d=O.validate(record.artifact,intent.identity),g=d.content.data;
   const context=d.extensions.find(x=>x.type==='cae.conversation.path_context'&&x.version===1);
   if(g.scope!==intent.selection.scope||g.active!==intent.selection.leaf||g.activeEvidence!=='provider'||context&&context.data.purpose!=='archive')
    fail('Captured dialogue selection changed.','SELECTION_CHANGED');
  }
  function seal(intent,plan){
   const text=C.serialize(plan.record),fields={schema:'cae.typed-dialogue-stage.v1',intent:intent.checksum,
    expectedRevision:plan.expectedRevision,unchanged:plan.unchanged,sha256:A.textDigest(text)};
   return {...fields,text,checksum:A.digest(fields)};
  }
  function decode(intent,saved){
   if(!saved||Object.keys(saved).sort().join(',')!=='checksum,expectedRevision,intent,schema,sha256,text,unchanged'||
    saved.schema!=='cae.typed-dialogue-stage.v1'||saved.intent!==intent.checksum||
    saved.expectedRevision!==null&&!hex(saved.expectedRevision)||typeof saved.unchanged!=='boolean'||saved.unchanged&&saved.expectedRevision===null||
    !hex(saved.sha256)||typeof saved.text!=='string'||saved.text.length>48*1024*1024||A.textDigest(saved.text)!==saved.sha256)bad();
   const {text,checksum,...fields}=saved;
   if(A.digest(fields)!==checksum)bad();
   const record=C.parse(text);
   if(C.serialize(record)!==text)bad();
   assertSelection(record,intent);return record;
  }
  // The existing common archiveItem runner owns prepare/stage/commit/ack.
  // Its caller must atomically persist intent, stage + pending checksum, and
  // acknowledgement using its durable job store. No provider/legacy route
  // is selected here. A conflict after staging retains the exact checkpoint.
  async function executeDialogue(value,access,io){
   const intent=verifyIntent(value);
   if(!['load','capture','stage','acknowledge','release'].every(k=>typeof io?.[k]==='function')||
      io.pending!==null&&!hex(io.pending))bad();
   const check=async()=>{await io.check?.();await access.check();if(await physical(access)!==intent.physicalRootId)fail('Pinned physical Vault changed.','V3_ROOT_CHANGED');};
   await check();
   const port=await bind(intent.identity,{...access,rootId:intent.rootId,check});
   const id=intent.identity,stop=(code)=>fail('Typed dialogue publication requires review.',code);
   let stageForAck=null;
   const receipt=(status,revision,sha256)=>({status,revision,sha256,dialogueReceipt:{schema:'cae.typed-dialogue-receipt.v1',
    operationId:intent.operationId,intent:intent.checksum,backendId:intent.backendId,rootId:intent.rootId,physicalRootId:intent.physicalRootId,identity:id,revision,sha256,integrity:'verified'}});
   return root.CAEArchiveJobRuntime.archiveItem({
    check,async load(){
     const saved=await io.load();
     if(io.pending!==null&&saved?.checksum!==io.pending||io.pending===null&&saved!==null&&saved!==undefined)bad();
     if(saved)decode(intent,saved);return saved;
    },
    async prepare(){
     const before=await port.read(id);if(before.state==='corrupt')stop('ARCHIVE_EVIDENCE_MISMATCH');
     const observation=await io.capture(plain(intent.selection));await check();
     const record=C.encode(observation);assertSelection(record,intent);
     const prior=before.record?.artifact;
     // Dialogue/graph/metadata are not optional. A positively newer,
     // complete dialogue may have incomplete resource evidence: the exact
     // verified predecessor is retained by this backend, not overwritten.
     if(prior){
      const next=record.artifact,oldGraph=prior.content.data,newGraph=next.content.data;
      const losses=A.dimensions.filter(k=>prior.coverage[k]===true&&next.coverage[k]!==true);
      const oldTime=Date.parse(prior.revision.providerUpdated),newTime=Date.parse(next.revision.providerUpdated);
      const newer=Number.isFinite(oldTime)&&Number.isFinite(newTime)&&newTime>oldTime;
      const optionalLoss=losses.every(k=>['references','inventory','originals'].includes(k));
      if(oldGraph.scope==='observed_graph'&&newGraph.scope!=='observed_graph'||
         oldGraph.admittedGraphComplete===true&&newGraph.admittedGraphComplete!==true||
         losses.length&&!(optionalLoss&&newer&&prior.coverage.dialogue===true&&next.coverage.dialogue===true&&
          prior.coverage.metadata===true&&next.coverage.metadata===true&&oldGraph.scope===newGraph.scope))
       stop('COVERAGE_DOWNGRADE');
     }
     const plan=await port.preparePublication(record,{expectedRevision:before.revision,check});
     if(plan.status!=='prepared')stop(plan.code||'STORAGE_UNSUPPORTED');
     return seal(intent,plan);
    },
    async stage(candidate){
     // Refuse a stage write that was not durably readable or was mutated.
     await io.stage(plain(candidate));const saved=await io.load();
     if(saved?.checksum!==candidate.checksum)bad();
     decode(intent,saved);return saved;
    },
    async commit(saved){
     const record=decode(intent,saved);stageForAck=saved;
     await check();
     if(saved.unchanged){
      const old=await port.read(id,saved.expectedRevision);
      if(old.state!=='verified'||A.textDigest(C.serialize(old.record))!==saved.sha256)stop('ARCHIVE_EVIDENCE_MISMATCH');
      return receipt('skipped',old.revision,saved.sha256);
     }
     // A crash after receipt (including a later committed generation) must
     // not cause a new acquisition or a predecessor rewrite.
     const prior=await port.verifyPublication(record,saved.expectedRevision);
     if(prior)return receipt('recovered',prior.revision,prior.sha256);
     const result=await port.publish(record,{expectedRevision:saved.expectedRevision,check});
     if(!['saved','skipped'].includes(result.status))stop(result.code||'STORAGE_READBACK');
     const proof=await port.verifyPublication(record,saved.expectedRevision);
     if(!proof||proof.revision!==result.revision||proof.sha256!==saved.sha256)stop('STORAGE_READBACK');
     return receipt('saved',proof.revision,proof.sha256);
    },
    acknowledge:result=>io.acknowledge(result,stageForAck.checksum),
    release:saved=>io.release(saved.checksum),cleanupFailed:io.cleanupFailed
   });
  }
  // Durable controller bridge: the existing manual-store transaction holds
  // intent + physical handle, then stage + checksum and finally receipt +
  // progress. A resumed stage never enters the provider callback.
  async function executeStoredDialogue(jobId,writer,capture,io={}){
   const store=root.ChatArchiveManualStore,job=await store.get(jobId);
   if(!job||job.dialogue_backend!=='vault-v3-fsa'||job.status==='completed'||job.typed_ack)bad();
   const intent=verifyIntent(job.typed_intent);
   if(intent.operationId!==jobId||intent.identity.providerId!==job.provider||intent.identity.workspaceId!==job.account)bad();
   const dir=await store.directory(jobId);if(!dir)fail('Accepted typed Vault handle unavailable.','V3_ROOT_CHANGED');
   const check=async()=>{
    await io.check?.();
    const current=await store.get(jobId),bound=await store.directory(jobId);
    if(current?.typed_intent?.checksum!==intent.checksum||current.dialogue_backend!==intent.backendId||!bound||!await dir.isSameEntry(bound))fail('Accepted typed job binding changed.','V3_ROOT_CHANGED');
    if(await store.cancelled(jobId))fail('Typed job paused; checkpoint retained.','CANCELLED');
   };
   const access={development:true,dir,writer,check};
   return executeDialogue(intent,access,{pending:job.typed_pending,load:()=>store.loadTyped(jobId),capture,
    stage:async saved=>{await store.stageTyped(jobId,saved);await io.afterStage?.();},
    acknowledge:(result,checksum)=>store.acknowledgeTyped(jobId,result,checksum,new Date().toISOString()),release:saved=>store.releaseTyped(jobId,saved.checksum)});
  }
  async function reconcileReadable(identity,access,readable,format,placement,options={}){
   const port=await bind(identity,access),output=await RF.bind(port,identity,access,readable,format,placement);
   // Serializes reconciliation, not physical writes; all mutation still goes
   // through common writer/Storage Port. No new provider or scheduler.
   if(!root.navigator?.locks)throw Error('Readable reconciliation admission unavailable.');
   return root.navigator.locks.request('cae-readable-reconcile:'+output.key,{mode:'exclusive',ifAvailable:true},async lock=>{
    if(!lock)return {state:'busy'};
    return R.reconcile(port,identity,output,format,{...options,check:async()=>{await access.check();await readable.check();await options.check?.();}});
   });
  }
  return Object.freeze({storage,bind,pinDialogue,executeDialogue,executeStoredDialogue,reconcileReadable});
 }
 root.CAEVaultV3Runtime=Object.freeze({create});
})(globalThis);
