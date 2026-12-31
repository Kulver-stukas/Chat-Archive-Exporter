/* Single browser backend. Bind every operation to its verified v3 root. */
(function(root){'use strict';
 const F=root.CAEVaultV3FSA,R=root.CAEReadableVault,RF=root.CAEReadableVaultFSA,S=root.CAEArchiveStoragePort;
 const known=new Set(['cae.local.trash','cae.inventory.resources','cae.inventory.original','cae.inventory.member','cae.configuration','cae.conversation','cae.conversation.message','cae.conversation.visible_predecessor','cae.conversation.path_context',
  'cae.storage.binary','cae.storage.placement','cae.attachment.blob','cae.attachment.placement',R.TYPE,R.SNAPSHOT,RF.TYPE]);
 const supports=(type,version)=>version===1&&known.has(type);
 function create({fault}={}){
  const storage=S.createArtifactStorage({backends:[F.backend({supports,fault,projectHead:S.headSummary,validSummary:S.validHeadSummary,projectGeneration:(record,head)=>S.generationSummary(record,head,supports),validGeneration:S.validGenerationSummary})],active:'vault-v3-fsa'});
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
  function monitorSelection(item){
   if(!item||typeof item.title!=='string'||item.title.length>1000||typeof item.projectId!=='string'||item.projectId.length>512||typeof item.archived!=='boolean'||item.projectMembershipKnown!==true||!Number.isFinite(Date.parse(item.updated)))bad();
   // A second, independent observation must reproduce the first detail
   // exactly. Include this expectation in the durable intent and replay.
   const proof=item.detailProof;
   if(proof!==undefined&&(!proof||Object.keys(proof).sort().join(',')!=='digest,updated'||
      !hex(proof.digest)||typeof proof.updated!=='string'||!(Date.parse(proof.updated)>Date.parse(item.updated))))bad();
   return {scope:'selected_path',observation:{...(proof?{detailProof:plain(proof)}:{}),title:item.title,projectId:item.projectId,archived:item.archived,updated:new Date(Date.parse(item.updated)).toISOString(),projectMembershipKnown:true}};
  }
  function intentFields(operationId,identity,selection){
   A.identity(identity);
   if(identity.kind!=='cae.conversation'||typeof operationId!=='string'||!/^[a-zA-Z0-9_-]{1,120}$/.test(operationId)||!selection)bad();
   if(selection.archive!==undefined&&(!hex(selection.archive)||selection.observation||selection.uploads||selection.scope!=='selected_path'))bad();
   if(selection.observation){if(identity.namespace!==null||A.canonical(selection)!==A.canonical(monitorSelection(selection.observation)))bad();}
   else if(selection.activeAtCapture===true){
    // Chats supplies IDs, not preview leaves. The first staged archive fixes
    // the exact provider path for all subsequent attempts at this item.
    const {uploads,archive,...path}=selection;
    if(identity.namespace!==null||A.canonical(path)!==A.canonical({scope:'selected_path',activeAtCapture:true}))bad();
    if(uploads!==undefined){
     if(!uploads||Object.keys(uploads).sort().join(',')!=='files,revision,token'||!hex(uploads.token)||!hex(uploads.revision)||
       !Array.isArray(uploads.files)||!uploads.files.length||uploads.files.length>10||
       uploads.files.some(f=>!f||Object.keys(f).sort().join(',')!=='key,size'||!hex(f.key)||
        !Number.isSafeInteger(f.size)||f.size<0||f.size>16*1024*1024)||
       new Set(uploads.files.map(f=>f.key)).size!==uploads.files.length)bad();
    }
   }
   else if(Object.keys(selection).sort().join(',')!==(selection.archive?'archive,leaf,scope':'leaf,scope')||!['selected_path','observed_graph'].includes(selection.scope)||typeof selection.leaf!=='string'||!selection.leaf||selection.leaf.length>512||/[\x00-\x1f\x7f]/.test(selection.leaf))bad();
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
  async function pinBatch(jobId,identities,access,uploads,archive){
   if(!Array.isArray(identities)||identities.length<1||identities.length>30||
      new Set(identities.map(i=>i.artifactId)).size!==identities.length)bad();
   if(uploads!==undefined&&(!Array.isArray(uploads)||uploads.length!==identities.length||uploads.some(x=>!x)))bad();
   if(archive!==undefined&&(uploads||!Array.isArray(archive)||archive.length!==identities.length||!archive.every(hex)))bad();
   const selection=n=>({...(archive?{archive:archive[n]}:{}),scope:'selected_path',activeAtCapture:true,...(uploads?{uploads:uploads[n]}:{})});
   const first=await pinDialogue(jobId+'-0',identities[0],selection(0),access);
   if(first.rootId!==access.rootId)fail('Original Working Vault required.','V3_ROOT_CHANGED');
   const intents=identities.map((id,n)=>{
    if(id.providerId!==first.identity.providerId||id.workspaceId!==first.identity.workspaceId)bad();
    const item={...intentFields(jobId+'-'+n,id,selection(n)),rootId:first.rootId,physicalRootId:first.physicalRootId};
    return {...item,checksum:A.digest(item)};
   });
   if(uploads){
    const all=uploads.flatMap(x=>x.files);
    if(all.length>10||all.reduce((sum,f)=>sum+f.size,0)>64*1024*1024)bad();
   }
   return {intents,checksum:A.digest(intents)};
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
   if(g.scope!==intent.selection.scope||g.activeEvidence!=='provider'||context&&context.data.purpose!=='archive')fail('Captured dialogue selection changed.','SELECTION_CHANGED');
   if(intent.selection.archive&&(!context||d.coverage.dialogue!==true||d.coverage.metadata===false))
    fail('Complete archive path required.','SELECTION_CHANGED');
   if(intent.selection.observation){
    const item=intent.selection.observation,m=d.metadata,chat=O.project(d,{expectedIdentity:intent.identity});
    const mismatch=context?.data.purpose!=='archive'?'PURPOSE':
     d.coverage.dialogue!==true?'DIALOGUE_COVERAGE':d.coverage.metadata===false?'METADATA_COVERAGE':
     chat.messages.at(-1)?.role!=='assistant'?'LAST_ROLE':m.projectMembershipKnown!==true?'PROJECT_UNKNOWN':
     m.archiveStateKnown!==true?'ARCHIVE_UNKNOWN':m.title!==item.title?'TITLE':
     String(m.projectId||'')!==item.projectId?'PROJECT':m.archived!==item.archived?'ARCHIVED':
     null;
    if(!mismatch){
     const actual=Date.parse(d.revision.providerUpdated),listed=Date.parse(item.updated);
     const proof=item.detailProof,digest=d.revision.semanticSha256;
     if(proof?actual===Date.parse(proof.updated)&&digest===proof.digest:actual===listed)return;
     const err=Object.assign(Error('Inventory and detail require confirmation.'),{
      code:'SELECTION_CHANGED',selectionReason:'UPDATED',
      deltaMs:Number.isFinite(actual)?actual-listed:null
     });
     if(actual>listed&&(!proof||actual>=Date.parse(proof.updated)))
      err.detailProof={updated:new Date(actual).toISOString(),digest};
     throw err;
    }
    if(mismatch)throw Object.assign(Error('Settled inventory and captured dialogue differ.'),{code:'SELECTION_CHANGED',selectionReason:mismatch});
   }else if(intent.selection.activeAtCapture){
    if(!g.active||d.coverage.dialogue!==true||d.coverage.metadata===false)
     fail('Complete provider path required.','SELECTION_CHANGED');
   }else if(g.active!==intent.selection.leaf)fail('Captured dialogue selection changed.','SELECTION_CHANGED');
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
   if(intent.selection.uploads&&(!saved.unchanged||saved.expectedRevision!==intent.selection.uploads.revision))bad();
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
   const id=intent.identity,stop=(code)=>fail('Typed dialogue publication requires review. '+code,code);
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
     if(intent.selection.uploads){
      // Original-only work can verify an accepted generation, never replace it.
      const revision=intent.selection.uploads.revision,base=await port.read(id,revision);
      if(base.state!=='verified'||base.revision!==revision)stop('ARCHIVE_EVIDENCE_MISMATCH');
      assertSelection(base.record,intent);
      return seal(intent,{record:base.record,unchanged:true,expectedRevision:revision});
     }
     const before=await port.read(id);if(before.state==='corrupt')stop('ARCHIVE_EVIDENCE_MISMATCH');
     let record;
     try{
      const observation=await io.capture(plain(intent.selection));await check();
      record=C.encode(observation);assertSelection(record,intent);
     }catch(e){
      if(intent.selection.observation&&['SELECTION_CHANGED','OBSERVATION_STALE','STILL_STREAMING'].includes(e.code)){
       e.unstagedOperation=intent.operationId;
       e.selectionReason=e.selectionReason||(e.code==='SELECTION_CHANGED'?'PATH_EVIDENCE':e.code);
      }
      throw e;
     }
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
      // A newer archive path may succeed a migration graph only in this
      // immutable generation backend. Preserve the graph by its exact receipt.
      const successor=oldGraph.scope==='observed_graph'&&newGraph.scope==='selected_path'&&
       prior.coverage.dialogue===true&&next.coverage.dialogue===true&&newer&&
       next.coverage.metadata!==false&&next.metadata.archiveStateKnown===true&&next.metadata.projectMembershipKnown===true&&next.extensions.some(x=>x.type==='cae.conversation.path_context'&&x.data.purpose==='archive')&&
       !prior.extensions.some(x=>x.type===A.LOCAL_REVISION)&&optionalLoss;
      if(successor){
       if(!await port.verifyPublication(before.record,null))
        stop('ARCHIVE_EVIDENCE_MISMATCH');
      }else if(oldGraph.scope==='observed_graph'&&newGraph.scope!=='observed_graph'||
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
    async acknowledge(result){
     if(intent.selection.archive){
      const {stats,filtered}=await io.archiveOriginals(port,intent,result.revision,check);
      await check();
      return io.acknowledge({...result,originals:stats,filtered},stageForAck.checksum);
     }
     if(io.reviewOriginals&&intent.selection.scope==='selected_path'){
      const originals=intent.selection.uploads?await io.deliverOriginals(port,intent,check):
       await io.reviewOriginals(port,id,result.revision,check);
      await check();
      return io.acknowledge({...result,originals},stageForAck.checksum);
     }
     return io.acknowledge(result,stageForAck.checksum,stageForAck.expectedRevision);
    },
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
   if(job.typed_batch?!store.validTypedBatch(job):intent.operationId!==jobId||intent.selection.activeAtCapture)bad();
   if(intent.identity.providerId!==job.provider||intent.identity.workspaceId!==job.account)bad();
   const accepted=await store.directory(jobId);
   if(!accepted)fail('Accepted typed Vault handle unavailable.','V3_ROOT_CHANGED');
   // A new clone may carry a grant while the queued clone still says prompt.
   // Never replace the persisted pin or redirect work by account/name alone.
   let dir=accepted;
   if(await accepted.queryPermission({mode:'readwrite'})==='prompt' && store.workingFolders){
    const saved=await store.workingFolders(job.provider,job.account);
    if(saved?.rootId===intent.rootId && saved.dir?.kind==='directory' &&
       await saved.dir.queryPermission({mode:'readwrite'})==='granted' &&
       await saved.dir.isSameEntry(accepted))dir=saved.dir;
   }
   await F.permission(dir,'readwrite');
   const check=async()=>{
    await io.check?.();
    const current=await store.get(jobId),bound=await store.directory(jobId);
    if(current?.typed_intent?.checksum!==intent.checksum||current.dialogue_backend!==intent.backendId||!bound||!await dir.isSameEntry(bound))fail('Accepted typed job binding changed.','V3_ROOT_CHANGED');
    if(await store.cancelled(jobId))fail('Typed job paused; checkpoint retained.','CANCELLED');
   };
   const access={development:true,dir,writer,check};
   return executeDialogue(intent,access,{pending:job.typed_pending,load:()=>store.loadTyped(jobId),capture,
    archiveOriginals:(port,pin,revision,guard)=>root.CAEWorkingVault.archiveOriginals(port,pin,revision,guard,io.readOriginal,store,jobId),
    deliverOriginals:(port,pin,guard)=>root.CAEWorkingVault.deliverOriginals(port,pin,guard,io.readOriginal,store,jobId),
    reviewOriginals:(...args)=>root.CAEWorkingVault.reviewOriginals(...args),
    stage:async saved=>{await store.stageTyped(jobId,saved);await io.afterStage?.();},
    acknowledge:(result,checksum)=>store.acknowledgeTyped(jobId,result,checksum,new Date().toISOString()),release:checksum=>store.releaseTyped(jobId,checksum)});
  }
  // Trusted local dry-run: accepted work pins the whole target lineage,
  // including a pre-stage intent and a published-but-unacknowledged stage.
  // A second local IDB inventory detects changes during the Vault review;
  // remote installations' checkpoint state is explicitly not qualified.
  async function checkpointSource(identity,access){
   const opened=await F.opened(identity,access),physicalRootId=await physical(access);
   const store=root.ChatArchiveManualStore;
   async function snapshot(){
    if(typeof store?.retentionCheckpoints!=='function')fail('Local checkpoint inventory unavailable.','STAGED_CHECKSUM');
    const pins=[],evidence=[];
    for(const row of await store.retentionCheckpoints()){
     const intent=verifyIntent(row.intent),i=intent.identity;
     if(intent.rootId!==opened.rootId&&intent.physicalRootId!==physicalRootId)continue;
     if(intent.rootId!==opened.rootId||intent.physicalRootId!==physicalRootId)fail('Checkpoint root identity mismatch.','V3_ROOT_CHANGED');
     if(!['providerId','workspaceId','namespace'].every(k=>i[k]===identity[k]))continue;
     if(row.stage){
      if(!(row.blob instanceof Blob)||row.blob.size>32*1024*1024)bad();
      const d=decode(intent,{...row.stage,text:await row.blob.text()}).artifact;
      if([...d.elements,...d.relations,...d.extensions].some(x=>!(x.version===1&&A.localType(x.type)&&d.extensions.includes(x))&&!supports(x.type,x.version)))fail('Opaque staged semantics preclude retention review.','STORAGE_UNSUPPORTED');
      for(const rel of d.relations)if(rel.target.kind==='artifact'){
       const t=rel.target;pins.push({identity:t.identity,revision:t.revisionId,elementId:t.elementId,reference:true});
      }
     }else if(row.blob||row.ack)bad();
     if(row.ack){
      const r=row.ack.receipt;
      if(row.ack.checksum!==row.stage.checksum||r?.schema!=='cae.typed-dialogue-receipt.v1'||r.integrity!=='verified'||r.intent!==intent.checksum||r.operationId!==intent.operationId||r.rootId!==intent.rootId||r.physicalRootId!==intent.physicalRootId||r.backendId!==intent.backendId||!A.sameIdentity(r.identity,i)||!hex(r.revision)||r.sha256!==row.stage.sha256)bad();
      pins.push({identity:i,revision:r.revision,sha256:r.sha256});
     }
     if(row.stage?.expectedRevision)pins.push({identity:i,revision:row.stage.expectedRevision});
     pins.push({identity:i,revision:null});
     evidence.push(A.digest([intent.checksum,row.stage?.checksum??null,row.ack??null]));
    }
    return {pins:[...new Map(pins.map(p=>[A.digest(p),p])).values()],digest:A.digest(evidence.sort())};
   }
   return {opened,physicalRootId,snapshot:async()=>{
    if(await physical(access)!==physicalRootId)fail('Checkpoint root changed.','V3_ROOT_CHANGED');
    await opened.assertBound();return snapshot();
   }};
  }
  async function reviewRetention(identity,access,profile,options={}){
   const {opened,physicalRootId,snapshot}=await checkpointSource(identity,access);
   const initial=await snapshot(),port=await bind(identity,{...access,rootId:opened.rootId});
   const reviewed=await port.reviewRetention(profile,{maxRecords:options.maxRecords,maxBytes:options.maxBytes,pins:initial.pins});
   const terminal=await snapshot();
   if(await physical(access)!==physicalRootId)fail('Retention review root changed.','V3_ROOT_CHANGED');
   await opened.assertBound();
   if(initial.digest!==terminal.digest){
    return {...reviewed,state:'blocked',jobPinEvidence:'changed',gaps:[...reviewed.gaps,{code:'LOCAL_CHECKPOINTS_CHANGED',identity:null,revision:null}],
     counts:{...reviewed.counts,retained:reviewed.entries.length,candidates:0},entries:reviewed.entries.map(r=>({...r,disposition:'retain',reasons:[...new Set([...r.reasons,'review_blocked'])].sort()}))};
   }
   return {...reviewed,jobPinEvidence:'local_checkpoint_readback',localCheckpointDigest:initial.digest};
  }
  // The coordinator supplies the explicit installation roster. No expiry
  // or implicit quorum: an offline participant leaves the review blocked.
  function roster(run,participants){
   if(!uuid(run)||!Array.isArray(participants)||!participants.length||participants.length>32||
      participants.some(x=>!uuid(x))||new Set(participants).size!==participants.length)bad();
   return A.digest([run,[...participants].sort()]);
  }
  async function offerPins(identity,access,run,participants,owner){
   const challenge=roster(run,participants);
   if(!participants.includes(owner))bad();
   const {opened,snapshot}=await checkpointSource(identity,access);
   const before=await snapshot(),scope=A.digest([identity.providerId,identity.workspaceId,identity.namespace]);
   const data={schema:'cae.peer-pins.v1',root:opened.rootId,scope,run,challenge,owner,checkpoint:before.digest,pins:before.pins};
   if(data.pins.length>1000)bad();
   const checksum=A.digest(data);
   await opened.writePins(run,owner,{data,checksum});
   if((await snapshot()).digest!==before.digest)fail('Local checkpoints changed.','LOCAL_CHECKPOINTS_CHANGED');
   return {owner,checksum,run};
  }
  async function reviewPeers(identity,access,run,profile,participants,offers){
   const challenge=roster(run,participants),scope=A.digest([identity.providerId,identity.workspaceId,identity.namespace]);
   if(!Array.isArray(offers)||offers.length!==participants.length)bad();
   const {opened,snapshot}=await checkpointSource(identity,access);
   const readAll=async()=>{
    const result=await opened.readPins(run),pins=[];
    if(result.length!==participants.length)bad();
    for(const owner of participants){
     const entry=result.find(x=>x.owner===owner),offer=offers.find(x=>x.owner===owner);
     const d=entry?.value?.data;
     if(!d||d.schema!=='cae.peer-pins.v1'||d.owner!==owner||d.challenge!==challenge||d.run!==run||
        d.root!==opened.rootId||d.scope!==scope||!hex(d.checkpoint)||!Array.isArray(d.pins)||d.pins.length>1000||
        offer?.run!==run||offer.checksum!==entry.value.checksum||A.digest(d)!==offer.checksum)bad();
     pins.push(...d.pins);
    }
    const local=await snapshot();
    return {pins:pins.concat(local.pins),digest:A.digest([result,local.digest])};
   };
   const before=await readAll(),port=await bind(identity,{...access,rootId:opened.rootId});
   const result=await port.reviewInventory(run,profile,before.pins);
   if((await readAll()).digest!==before.digest)fail('Checkpoint set changed.','LOCAL_CHECKPOINTS_CHANGED');
   return {...result,peerPins:'declared_roster_snapshot',participants:participants.length,checkpointDigest:before.digest};
  }
  // Background access uses its own persisted root pin and one durable slot
  // on the existing monitor handle, independent of the manual scheduler.
  async function pinMonitorBinding(identity,access){
   const opened=await F.opened(identity,access),physicalRootId=await physical(access);await opened.assertBound();
   return {backendId:'vault-v3-fsa',providerId:identity.providerId,workspaceId:identity.workspaceId,namespace:identity.namespace,rootId:opened.rootId,physicalRootId};
  }
  async function monitorAccess(o,dir,writer,check){
   const p=o.typed_binding,store=root.ChatArchiveManualStore;
   if(o.dialogue_backend!=='vault-v3-fsa'||!p||p.backendId!==o.dialogue_backend||p.providerId!==o.provider||p.workspaceId!==o.account||p.namespace!==null||!uuid(p.rootId)||!uuid(p.physicalRootId))fail('Missing accepted typed monitor binding.','V3_ROOT_CHANGED');
   const validate=async()=>{await check();const h=await store.directory(o.handle);
    if(o.unified){
     const active=await store.workingFolders(o.provider,o.account);
     if(!active?.dir||active.rootId!==p.rootId||!await dir.isSameEntry(active.dir))fail('Reconnect the original Vault v3.','V3_ROOT_CHANGED');
     if(!await writer.hasPermission(dir,false))fail('Vault v3 permission required.','VAULT_PERMISSION_REQUIRED');
    }
    if(!h||!await dir.isSameEntry(h)||await physical({dir,writer})!==p.physicalRootId)fail('Pinned monitor directory changed.','V3_ROOT_CHANGED');};
   await validate();return {development:true,dir,writer,rootId:p.rootId,check:validate};
  }
  const monitorIdentity=(o,id='scope')=>({providerId:o.provider,workspaceId:o.account,namespace:null,kind:'cae.conversation',artifactId:id});
  function monitoringRecord(row){
   const m=row.summary;
   return {updated:m?.updated||null,title:m?.title||null,project_id:m?.projectId||'',archived:m?.archived??null,bytes:row.bytes,sha256:row.sha256,typed_revision:row.revision,
    capture_contract_revision:m?.captureContract||null,index_evidence:row.state==='materialized'?'derived':'unverified'};
  }
  async function monitorIndex(o,dir,writer,check=()=>{},options={}){
   const access=await monitorAccess(o,dir,writer,check),port=await bind(monitorIdentity(o),access);
   const index=await port.headIndex('cae.conversation',{verifyInventory:options.verifyInventory!==false});
   if(index.state!=='ready')throw Object.assign(Error('Derived index reconstruction in progress.'),{code:'V3_INDEX_BUILDING',progress:index.progress});
   const records=Object.create(null);
   for(const row of index.rows)records[row.identity.artifactId]=monitoringRecord(row);
   return records;
  }
  async function monitorRecord(o,dir,writer,id,check=()=>{}){
   const access=await monitorAccess(o,dir,writer,check),identity=monitorIdentity(o,id),p=await bind(identity,access),current=await p.read(identity);
   if(current.state!=='verified')return Object.create(null);
   const summary=S.headSummary(current.record),text=C.serialize(current.record),r=monitoringRecord({summary,state:summary?'materialized':'unverified',revision:current.revision,bytes:new TextEncoder().encode(text).length,sha256:A.textDigest(text)});
   return Object.assign(Object.create(null),{[id]:r});
  }
  async function monitorLocal(o,dir,writer,records,ids,check=()=>{}){
   const access=await monitorAccess(o,dir,writer,check),port=await bind(monitorIdentity(o),access);
   if(!ids.length)return new Map();
   const result=await port.reconcileHeads('cae.conversation',ids.map(id=>monitorIdentity(o,id)));
   return new Map(result.map(x=>{const id=x.identity.artifactId,r=records[id];
    return [id,x.state==='deferred'?'unverified':x.state==='unverified'?'evidence_mismatch':x.state==='changed'||x.revision!==r?.typed_revision||x.sha256!==r?.sha256?'index_changed':'verified'];}));
  }
  async function executeMonitorCapture(o,dir,writer,item,capture,io={}){
   const store=root.ChatArchiveManualStore,access=await monitorAccess(o,dir,writer,io.check||(()=>{})),selection=monitorSelection(item);
   const identity={providerId:o.provider,workspaceId:o.account,namespace:null,kind:'cae.conversation',artifactId:item.id};A.identity(identity);
   const checkpoint=o.captureCheckpoint;if(!checkpoint||!uuid(checkpoint.operationId)||A.canonical(checkpoint.item)!==A.canonical(item)||typeof checkpoint.accepted!=='boolean'||typeof io.accepted!=='function')bad();
   let row=await store.loadMonitorTyped(o.handle);
   if(!row){if(checkpoint.accepted)bad();if(io.localOnly)return {status:'retained',code:'CAPTURE_NOT_STAGED'};const intent=await pinDialogue(checkpoint.operationId,identity,selection,access);await store.acceptMonitorTyped(o.handle,intent);row=await store.loadMonitorTyped(o.handle);}
   const intent=verifyIntent(row?.intent);
   if(intent.operationId!==checkpoint.operationId||!A.sameIdentity(identity,intent.identity)||A.canonical(selection)!==A.canonical(intent.selection)||intent.rootId!==access.rootId||intent.physicalRootId!==o.typed_binding.physicalRootId)bad();
   if(io.localOnly&&checkpoint.archive&&!row.ack)return {status:'retained',code:'ORIGINALS_PENDING'};
   if(io.localOnly){if(!row.stage)return {status:'retained',code:'CAPTURE_NOT_STAGED'};if(!checkpoint.accepted)bad();}
   if(!checkpoint.accepted)await io.accepted(intent.operationId);
   // On replay, even an acknowledged slot is reread against the actual
   // receipt. Release belongs to the monitor queue, not to this command.
   const result=await executeDialogue(intent,access,{pending:row.stage?.checksum||null,load:async()=>{const current=await store.loadMonitorTyped(o.handle);return current?.stage||null;},capture,
    stage:saved=>store.stageMonitorTyped(o.handle,saved),acknowledge:async(r,sum,previous)=>{
     if(checkpoint.archive&&!row.ack){
      const port=await bind(identity,access),W=root.CAEWorkingVault;
      const pin={...intent,selection:{...selection,archive:checkpoint.archive}};
      const {stats,filtered}=await W.archiveOriginals(port,pin,r.revision,access.check,
       (file,guard)=>W.monitorOriginal(o,identity,file,guard),store.monitorOriginals(o.handle),intent.operationId,previous);
      await access.check();
      r={...r,originals:stats,filtered};
     }
     return store.acknowledgeMonitorTyped(o.handle,r,sum);
    },release:async()=>{}});
   const saved=await store.loadMonitorTyped(o.handle);if(!saved?.ack||saved.intent.checksum!==intent.checksum||saved.ack.receipt.revision!==result.revision)bad();
   return {...result,...(saved.ack.originals?{originals:saved.ack.originals,filtered:saved.ack.filtered,
     partial:!!(saved.ack.originals.missing||saved.ack.originals.unchecked),
     code:saved.ack.originals.missing||saved.ack.originals.unchecked?'ORIGINALS_PENDING':result.code}:{}),monitorAck:{operationId:intent.operationId,checksum:saved.ack.checksum},status:saved.ack.status};
  }
  async function drainMonitorCapture(o,dir,writer,item,check){
   return executeMonitorCapture(o,dir,writer,item,async()=>{bad();},{check,localOnly:true,accepted:async()=>{bad();}});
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
  return Object.freeze({storage,bind,pinDialogue,pinBatch,executeDialogue,executeStoredDialogue,reviewRetention,offerPins,reviewPeers,pinMonitorBinding,monitorAccess,monitorIndex,monitorRecord,monitorLocal,executeMonitorCapture,drainMonitorCapture,reconcileReadable});
 }
 root.CAEVaultV3Runtime=Object.freeze({create});
})(globalThis);
