/* Logical archive revision boundary. Production uses the existing guarded V2
 * writer. Physical layout, comparison of legacy bytes and serialization are
 * backend responsibilities. A prepared checkpoint is not a commit receipt. */
(function(root){'use strict';
 const SCHEMA='cae.archive-storage-port.v1',MAX=12*1024*1024;
 const fail=(message,code='INVALID_STORAGE_CONTRACT')=>Object.assign(Error(message),{code});
 const core=()=>root.CAECSDCore,hash=bytes=>root.ChatArchiveHash.hex(bytes);
 const encoded=s=>new TextEncoder().encode(s);
 function identity(provider,workspaceId,conversationId){if(!/^[a-z][a-z0-9_-]{0,63}$/.test(provider||'')||typeof workspaceId!=='string'||!workspaceId||typeof conversationId!=='string'||!conversationId)throw fail('Invalid archive identity.');return {providerId:provider,workspaceId,conversationId};}
 const same=(a,b)=>a?.providerId===b?.providerId&&a?.workspaceId===b?.workspaceId&&a?.conversationId===b?.conversationId;
 function recordIdentity(record){if(record?.schema!=='cae.archive-record.v1'||!core().isCore(record.core)||!same(record.identity,record.core.document.identity)||record.revision?.semanticSha256!==record.core.document.revision?.semanticSha256||record.revision?.providerUpdated!==record.core.document.revision?.providerUpdated)throw fail('Invalid archive record.');return record.identity;}
 function revision(r){return r?JSON.stringify([r.sha256,r.bytes,r.path,r.updated??null,r.local_restore_at??null,r.deleted_observed_at??null,r.purge_pending??null]):null;}
 function capture(chat,context){if(!chat||chat.id!==context.conversationId||chat.transient===true||chat.current?.readOnly===true)throw fail('Invalid normalized conversation.','INCOMPLETE_CONTENT');return core().archiveRecord(chat,context);}
 function checkpoint(record){recordIdentity(record);root.CAEStructuredDocument.validate(record.core.document,{legacy:false});const body=JSON.stringify(record.core.document),bytes=encoded(body);if(bytes.length>48*1024*1024)throw fail('Archive record exceeds safe size.','INCOMPLETE_CONTENT');return {blob:new Blob([body],{type:'application/json'}),sha256:hash(bytes),archive_checkpoint:'cae.archive-record.v1'};}
 async function decodeCheckpoint(id,staged){if(staged?.archive_checkpoint!=='cae.archive-record.v1'||!staged.blob||staged.blob.size>48*1024*1024)throw fail('Invalid archive checkpoint.','STAGED_CHECKSUM');const body=await staged.blob.text();if(hash(encoded(body))!==staged.sha256)throw fail('Staged chat checksum mismatch.','STAGED_CHECKSUM');const document=root.CAEStructuredDocument.parse(body,{legacy:false}),record={schema:'cae.archive-record.v1',identity:document.identity,revision:document.revision,core:{schema:core().SCHEMA,document}};if(!same(id,recordIdentity(record))||document.presentation.mode!=='archive')throw fail('Staged conversation identity mismatch.','STAGED_CHECKSUM');return record;}
 // Shared algorithm. A backend must compare its opaque revision precondition
 // at commit, inside its own guard/transaction; no physical atomicity assumed.
 async function archive(port,record,{expectedRevision,check=()=>{},...options}={}){
  const id=recordIdentity(record);port.assertIdentity(id);root.CAEStructuredDocument.validate(record.core.document,{legacy:false});await check();const before=await port.read(id);
  if(expectedRevision!==undefined&&before.revision!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
  if(before.lifecycleBlocked&&!options.allowLifecycle?.(before))return {status:'conflict',code:'LIFECYCLE_REVIEW'};
  const incoming=Date.parse(record.revision.providerUpdated),prior=Date.parse(before.providerUpdated);
  if(Number.isFinite(incoming)&&Number.isFinite(prior)&&incoming<prior)return {status:'skipped',code:'STALE_REVISION',reason:'Newer indexed Vault revision preserved.'};
  await check();return port.commit(record,{...options,expectedRevision:before.revision,check});
 }
 // Capture coverage policy works on logical evidence. A backend supplies
 // verified prior-revision/extension proof, not a particular serialization.
 const referencesComplete=c=>typeof c.resourceReferencesComplete==='boolean'?c.resourceReferencesComplete:c.completeness?.resources===true;
 function canAppendPartial(old,next){
  const split=s=>{const h=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(s);return h?{header:h[1],body:s.slice(h[0].length).trimEnd()}:null;};
  const a=split(old),b=split(next);if(!a||!b||!a.body||!['capture_complete','capture_conversation_complete','capture_resources_complete','capture_metadata_complete','capture_resource_references_complete','capture_resource_inventory_complete'].every(k=>new RegExp('^'+k+': true\\r?$','m').test(a.header)))return false;
  return b.body.startsWith(a.body+'\n\n## Prompt:\n');
 }
 const witnessDigest=value=>root.CAEStructuredDocument.digest(value);
 function dialogueMessages(doc){
  // Use stable source-message identity, not adapter-generated fragment indexes.
  // Native documents, tool links and empty resource-only occurrences are not dialogue.
  const rows=[];for(const m of doc.messages){if(!['user','assistant'].includes(m.role))continue;const text=m.children.filter(x=>x.type==='markdown').map(x=>x.text).join('\n\n');if(!text)continue;
   const last=rows.at(-1);if(last&&last[0]===m.sourceMessageId&&last[1]===m.role)last[2]+='\n\n'+text;else rows.push([m.sourceMessageId,m.role,text]);}return rows;
 }
 function optionalComponents(doc){return [...doc.messages.filter(m=>m.role==='thinking'),...doc.sections];}
 function evidenceFor(doc,m=doc.messages.length,s=doc.sections.length){return {schema:1,messages:m,sections:s,prefix:witnessDigest([doc.messages.slice(0,m),doc.sections.slice(0,s)]),dialogue:witnessDigest(dialogueMessages(doc)),optionalCount:optionalComponents(doc).length,optionalHash:witnessDigest(optionalComponents(doc)),semantic:doc.revision.semanticSha256};}
 function readWitness(header){const matches=[...header.matchAll(/^capture_preservation_v1: (.+)\r?$/gm)];if(matches.length!==1)return null;try{const v=JSON.parse(matches[0][1]);return v.schema===1&&['messages','sections'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)&&Number.isSafeInteger(v.optionalCount)&&v.optionalCount>=0&&['prefix','dialogue','semantic','optionalHash'].every(k=>/^[a-f0-9]{64}$/.test(v[k]||''))?v:null;}catch{return null;}}
 function witnessPreserves(prior,doc){return !!prior&&prior.messages<=doc.messages.length&&prior.sections<=doc.sections.length&&evidenceFor(doc,prior.messages,prior.sections).prefix===prior.prefix;}
 function decorateCoverage(c,md,record=null){return md.replace('\n---\n','\n'+['capture_complete: '+(typeof c.complete==='boolean'?c.complete:'null'),...['conversation','resources','metadata'].map(k=>'capture_'+k+'_complete: '+(typeof c.completeness?.[k]==='boolean'?c.completeness[k]:'null')),'capture_resource_references_complete: '+(typeof c.resourceReferencesComplete==='boolean'?c.resourceReferencesComplete:c.completeness?.resources===true?true:null),'capture_resource_inventory_complete: '+(typeof c.resourceInventoryComplete==='boolean'?c.resourceInventoryComplete:'null'),'capture_resource_originals_verified: null','excluded_categories: '+JSON.stringify(c.excludedCategories||[]),...(c.coverageContract===1&&record?['capture_preservation_v1: '+JSON.stringify(evidenceFor(record.core.document))]:[])].join('\n')+'\n---\n');}
 function outcomeCode(r){if(r?.code)return r.code;if(r?.status!=='skipped')return null;return ({'Archived version matches workspace index.':'VERIFIED_CURRENT','Unchanged.':'UNCHANGED','Unchanged snapshot.':'UNCHANGED','Older remote revision; newer archive preserved.':'STALE_REVISION','Newer indexed Vault revision preserved.':'STALE_REVISION'})[r.reason]||'SKIP_REASON_UNAVAILABLE';}
 async function snapshotMetadata(store,prefix,account,name,body,partialJob=null){
  const key=account+'|snapshot:'+name,prior=store.index.metadata[key];
  if(partialJob&&prior){
   // Reuse only exact, scoped, indexed bytes. The guarded writer checks the physical copy again.
   const bytes=encoded(body),sha256=hash(bytes),base=account+'|snapshot:',tail='/'+name;
   const latest=Object.entries(store.index.metadata).filter(([k,r])=>k===key||k.startsWith(base+'_Snapshots/')&&k.endsWith(tail)&&/^[A-Za-z0-9_-]+$/.test(k.slice((base+'_Snapshots/').length,-tail.length))).filter(([k,r])=>r?.path===prefix+'/'+k.slice(base.length)&&!r.pending).sort((a,b)=>String(b[1].saved_at||'').localeCompare(String(a[1].saved_at||'')));
   // Only suppress an identical latest observation. Never let an older A
   // override a newer B when the provider has actually returned to A.
   if(latest.length){const [k,r]=latest[0],ties=latest.filter(([,x])=>x.saved_at===r.saved_at);if(r.bytes===bytes.length&&r.sha256===sha256&&ties.every(([,x])=>x.sha256===sha256))return store.writeText(r.path,body,{kind:'metadata',key:k,protectLocal:true,recovery:true});}
   const path='_Snapshots/'+partialJob+'/'+name;return store.writeText(prefix+'/'+path,body,{kind:'metadata',key:base+path,protectLocal:true,recovery:true});
  }
  return store.writeText(prefix+'/'+name,body,{kind:'metadata',key,protectLocal:true,recovery:true});
 }
 async function archiveObserved(port,record,{observation:c,renderer,background=false,replaying=false,allowPartialAppend=false,check=()=>{},beforeCommit=async()=>{},beforeCandidate=async()=>{},...options}){
  const id=recordIdentity(record);port.assertIdentity(id);root.CAEStructuredDocument.validate(record.core.document,{legacy:false});
  if(c?.id!==id.conversationId||c.updated!==record.revision.providerUpdated)throw fail('Observation identity/revision mismatch.','STAGED_CHECKSUM');
  await check();const prior=await port.inspectObservation(record,{observation:c,renderer,allowPartialAppend});
  if(prior.lifecycleBlocked)return {status:'conflict',code:'LIFECYCLE_REVIEW'};
  // A verified replay of a partial first save is not a request to replace
  // it with another partial capture. Require the same sealed source evidence.
  if(replaying&&prior.integrity==='verified'&&prior.sameRevision&&prior.sameSemantic&&
    (c.completeness?.conversation!==true||c.archiveStateKnown!==true||c.projectMembershipKnown!==true))
    return {status:'recovered',sha256:prior.priorSha256,partial:true};
  if(prior.exists&&c.completeness?.conversation!==true)return {status:'conflict',code:'BRANCH_INCOMPLETE'};
  if(prior.exists&&(c.archiveStateKnown!==true||c.projectMembershipKnown!==true))return {status:'conflict',code:'PLACEMENT_UNVERIFIED'};
  const refs=referencesComplete(c),incomingTime=Date.parse(c.updated),priorTime=Date.parse(prior.providerUpdated),ordered=Number.isFinite(incomingTime)&&Number.isFinite(priorTime),newer=ordered&&incomingTime>priorTime;
  if(prior.exists&&ordered&&incomingTime<priorTime)return {status:background?'deferred':'skipped',code:'STALE_REVISION'};
  const evidence={priorReferencesComplete:prior.priorReferencesComplete??null,referencesComplete:refs,inventoryComplete:typeof c.resourceInventoryComplete==='boolean'?c.resourceInventoryComplete:null,resourcesComplete:c.completeness?.resources===true,observedResources:c.resources?.length||0};
  if(prior.integrity==='local_edit'&&(!refs||!prior.replaceLocal))return {status:'conflict',code:'LOCAL_EDIT'};
  let acceptedPartial=null,retainPrior=false;
  const verifiedDialogue=c.completeness?.conversation===true&&record.core.document.completeness?.conversation===true&&c.archiveStateKnown===true&&c.projectMembershipKnown===true;
  if(prior.integrity==='verified'&&prior.sameRevision&&(prior.exactProjection||prior.sameSemantic))return {status:'skipped',sha256:prior.priorSha256,code:'VERIFIED_CURRENT',partial:c.complete!==true};
  // Resource coverage is not proof of revision ordering. Never replace a verified
  // dialogue with an unordered sibling, even when its resource inventory is complete.
  if(prior.integrity==='verified'&&!newer&&!prior.sameDialogue&&!prior.priorContentPreserved){
   if(!/^[A-Za-z0-9_-]{8,120}$/.test(c.id))return {status:'conflict',code:'REVISION_ORDER_UNVERIFIED'};
   await beforeCandidate();await check();
   const candidate=await port.writeCandidate(record,{observation:c,renderer,expectedRevision:prior.revision,check});
   return {status:'conflict',code:'REVISION_ORDER_UNVERIFIED',resourceEvidence:{...evidence,orderUnverified:true},partial:c.complete!==true,...candidate};
  }
  const weakened=prior.priorInventoryComplete&&c.resourceInventoryComplete!==true||prior.priorReferencesComplete&&!refs||prior.priorResourcesComplete&&c.completeness?.resources!==true||prior.priorMetadataComplete&&c.completeness?.metadata!==true;
  if(prior.integrity==='verified'&&prior.sameRevision&&weakened&&prior.sameDialogue){
   if(prior.priorContentPreserved)return {status:'skipped',sha256:prior.priorSha256,code:'VERIFIED_CURRENT',partial:true,resourceEvidence:{...evidence,priorCoverageRetained:true}};
   if(!/^[A-Za-z0-9_-]{8,120}$/.test(c.id))return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence};
   await beforeCandidate();await check();const candidate=await port.writeCandidate(record,{observation:c,renderer,expectedRevision:prior.revision,check});
   return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence,...candidate};
  }
  if(prior.integrity==='verified'&&!refs&&(prior.priorReferencesComplete===true||prior.explicitIncompleteReferences&&(newer||prior.hasWitness))){
   // Positive transcript evidence is the core capability. Optional-resource
   // loss is independent: either prove all previous components retained, or
   // preserve the exact old revision before advancing a positively newer one.
   if((allowPartialAppend||c.coverageContract===1)&&prior.samePlacement&&verifiedDialogue&&c.completeness?.metadata===true&&newer&&prior.priorContentPreserved===true)acceptedPartial={...evidence,priorContentPreserved:true};
   else if(c.coverageContract===1&&prior.samePlacement&&verifiedDialogue&&c.completeness?.metadata===true&&newer&&prior.priorConversationComplete&&typeof port.preserveCoverage==='function')retainPrior=true;
   else if(prior.sameRevision&&prior.sameDialogue&&(prior.priorReferencesComplete===true||!prior.priorContentPreserved))return {status:'skipped',sha256:prior.priorSha256,code:'VERIFIED_CURRENT',partial:true,resourceEvidence:evidence};
   else if(prior.sameRevision&&prior.priorContentPreserved&&prior.hasWitness)acceptedPartial={...evidence,priorContentPreserved:true};
   else{if(!/^[A-Za-z0-9_-]{8,120}$/.test(c.id)||Date.parse(c.updated)<Date.parse(prior.providerUpdated))return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence};await beforeCandidate();await check();const candidate=await port.writeCandidate(record,{observation:c,renderer,expectedRevision:prior.revision,check});return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence,partial:true,...candidate};}
  }
  // Provider changes can hide already observed thinking or native sections even
  // while the reference list is complete. New verified dialogue may advance;
  // retain exact older evidence if preservation is not positively established.
  if(c.coverageContract===1&&prior.integrity==='verified'&&prior.optionalEvidenceUnproven&&!prior.priorContentPreserved&&!retainPrior){
   if(prior.samePlacement&&verifiedDialogue&&c.completeness?.metadata===true&&prior.priorConversationComplete&&typeof port.preserveCoverage==='function'&&(newer||prior.sameRevision&&prior.sameDialogue&&refs&&prior.explicitIncompleteReferences))retainPrior=true;
   else if(prior.sameRevision&&prior.sameDialogue)return {status:'skipped',sha256:prior.priorSha256,code:'VERIFIED_CURRENT',partial:c.complete!==true,resourceEvidence:evidence};
   else return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence};
  }
  if(background&&prior.exists&&prior.integrity!=='verified'&&!refs)return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence};
  if(background&&prior.exists&&Date.parse(prior.providerUpdated)>Date.parse(c.updated))return {status:'deferred',code:'STALE_REVISION'};
  if(background&&prior.integrity==='verified'&&prior.sameRevision&&!prior.hasWitness&&c.coverageContract!==1)return {status:'skipped',sha256:prior.priorSha256,code:'VERIFIED_CURRENT'};
  // A newer non-prefix revision can advance only after the verified predecessor
  // has been retained byte-for-byte. Same-dialogue enrichment follows the same rule.
  const coverageRetention=retainPrior;
  if(prior.integrity==='verified'&&!prior.priorContentPreserved&&(newer||prior.sameDialogue))retainPrior=true;
  await beforeCommit();await check();
  let retainedPath=null;
  if(retainPrior){
   retainedPath=await port.preserveCoverage(record,{expectedRevision:prior.revision,check});
   if(!retainedPath)return {status:'conflict',code:coverageRetention?'RESOURCE_DOWNGRADE':'PRIOR_REVISION_UNPRESERVED',resourceEvidence:evidence};
   if(coverageRetention)acceptedPartial={...evidence,priorContentPreserved:false,priorRevisionRetained:true,priorRevisionPath:retainedPath};
  }
  const orderProof=prior.integrity==='verified'?{sha256:prior.priorSha256,ordered:prior.sameDialogue||prior.priorContentPreserved||newer,contentPreserved:prior.priorContentPreserved||!!retainedPath}:null;
  const r=await archive(port,record,{...options,expectedRevision:prior.revision,renderer,observation:c,check,orderProof});
  return {...r,partial:c.complete!==true,...(retainedPath&&['saved','recovered'].includes(r.status)?{priorRevisionRetained:true,priorRevisionPath:retainedPath}:{}),...(acceptedPartial&&['saved','recovered'].includes(r.status)?{code:'RESOURCE_INCOMPLETE',resourceEvidence:acceptedPartial}:{})};
 }
 // Scope is supplied only by a caller holding the current workspace writer
 // guard. Existing writeText performs final index / physical-byte checks.
 function vaultV2({provider,account,prefix,writer,store}){
  const assertIdentity=id=>{if(!same(id,identity(provider,account,id?.conversationId)))throw fail('Archive storage scope mismatch.','WORKSPACE_CHANGED');};
  async function native(id){assertIdentity(id);return (await writer.readWorkspaceIndex(store.rootHandle,prefix,account)).chats[id.conversationId]||null;}
  async function read(id,{integrity=false}={}){const r=await native(id),state={revision:revision(r),providerUpdated:r?.updated??null,lifecycleBlocked:!!(r?.purge_pending||r?.deleted_observed_at||r?.local_restore_at),restoredAt:r?.local_restore_at??null,deleted:!!r?.deleted_observed_at,purgePending:!!r?.purge_pending,integrity:r?'unverified':'not_indexed'};
   if(integrity&&r){
    const coverage=Object.create(null),key=id.conversationId;
    const sampled=await writer.sampleChatIntegrity(store.rootHandle,prefix,{[key]:r},Object.create(null),coverage);
    const latest=await native(id);
    if(revision(latest)!==state.revision)return {...state,integrity:'unverified',revisionChanged:true};
    state.integrity=sampled[key]||'unverified';
    if(state.integrity==='verified'){
     const flags=coverage[key];
     state.sha256=r.sha256;
     state.coverage={dialogue:flags?.conversation??null,graph:null,resources:flags?.resources??null,references:flags?.references??null,
      inventory:flags?.inventory??null,originals:flags?.originals??null,metadata:flags?.metadata??null};
    }
   }
   return state;
  }

  // Only the backend knows how an inventory row maps to a physical chat.
  function pathFor(placement,item){
   return root.ChatArchivePaths.createLayout(placement.display,placement.projects,prefix,placement.containers).chatPath(item);
  }
  async function inspect(id,{item,placement,refresh}){
   assertIdentity(id);
   if(item.id!==id.conversationId)throw fail('Inventory item outside accepted scope.');
   const previous=await native(id),path=pathFor(placement,item);
   const decision=await store.decideChat(refresh?{...item,updated:null}:item,{key:account+'|'+item.id,path});
   if(decision.action==='skip'){
    const code=outcomeCode(decision);
    return {action:'skip',path,result:{...decision,code,sha256:previous?.sha256}};
   }
   return {action:'read',path,expectedRevision:revision(previous),exported:previous?.exported,
    priorSha256:previous?.sha256,restore:previous?.local_restore_at?{at:previous.local_restore_at,path:previous.path}:null};
  }
  function manualCoverage(record,text){
   const doc=record.core.document;
   // Avoid a header-only rewrite for legacy captures with no coverage facts.
   if(!Object.values(doc.capture.dimensions||{}).some(v=>typeof v==='boolean')&&
     !Object.values(doc.completeness||{}).some(v=>typeof v==='boolean')&&
     !doc.messages.some(m=>m.sourceFragments?.length))return text;
   const capture={...doc.capture,completeness:doc.completeness,excludedCategories:doc.excludedCategories,coverageContract:1};
   return decorateCoverage(capture,text,record);
  }
  function prepare(id,{record,info,out,placement,inspection,renderer,forceRefresh}){
   if(!same(id,recordIdentity(record))||out.id!==id.conversationId)throw fail('Invalid preparation scope.');
   const remoteChat={...out};
   if(writer.chatTimestamp(record.revision.providerUpdated)===writer.chatTimestamp(out.updated))remoteChat.providerReadAt=Date.now();
   const render=opts=>project(record,renderer,opts,md=>manualCoverage(record,md));
   let projected=render(info);
   if(forceRefresh){
    if(inspection.exported){
     const previous={...info,exportedAt:inspection.exported},candidate=render(previous);
     if(candidate.sha256===inspection.priorSha256){info=previous;projected=candidate;}
    }
    remoteChat.reconcile=true;
   }
   return {path:pathFor(placement,remoteChat),remoteChat,store:false,projection_info:info,projection_sha256:projected.sha256,
    expected_revision:inspection.expectedRevision,verified_restore_at:inspection.restore?.at||null,projection_version:1};
  }
  function project(record,renderer,info={},decorate=null){assertIdentity(recordIdentity(record));let text=core().projectArchive(record,renderer,'markdown',info).text;if(decorate)text=decorate(text);const bytes=encoded(text);if(bytes.length>MAX)throw fail('Conversation exceeds safe size.','INCOMPLETE_CONTENT');return {text,sha256:hash(bytes)};}
  function coverageProjection(c,md,record,previous){
   const preferred=decorateCoverage(c,md,record);
   if(!previous||Date.parse(previous.updated)!==Date.parse(c.updated)||hash(encoded(preferred))===previous.sha256)return preferred;
   // This is an exact-byte compatibility comparison, not overwrite authority.
   // Preserve an already indexed rendering of an unchanged observation.
   for(const coverageContract of new Set([c.coverageContract,0])){
    const legacy=coverageContract===c.coverageContract?preferred:decorateCoverage({...c,coverageContract},md,record);
    if(hash(encoded(legacy))===previous.sha256)return legacy;
    if(typeof c.complete!=='boolean'){
     const oldAggregate=legacy.replace(/(^---\r?\n[\s\S]*?\n)capture_complete: null(?=\r?\n)/,'$1capture_complete: false');
     if(hash(encoded(oldAggregate))===previous.sha256)return oldAggregate;
    }
   }return preferred;
  }
  function observedProjection(record,renderer,c,previous){return project(record,renderer,{},md=>coverageProjection(c,md,record,previous));}
  async function inspectObservation(record,{observation:c,renderer,allowPartialAppend=false}){
   const id=recordIdentity(record),previous=await native(id),r=await read(id),state={...r,exists:!!previous,integrity:previous?'missing':'not_indexed',priorSha256:previous?.sha256??null,priorInventoryComplete:null,priorResourcesComplete:null,priorMetadataComplete:null,priorReferencesComplete:null,explicitIncompleteReferences:false,priorContentPreserved:false,samePlacement:false,sameRevision:false,replaceLocal:false,priorConversationComplete:false,sameDialogue:false,sameSemantic:false,exactProjection:false,hasWitness:false,optionalEvidenceUnproven:false};
   if(!previous||state.lifecycleBlocked)return state;
   state.samePlacement=String(c.projectId||'')===String(previous.project_id||'')&&c.archived===previous.archived;state.sameRevision=writer.storage.sameChatRevision(c,previous);
   const loc=await writer.lookupFile(store.rootHandle,previous.path);if(!loc)return state;const f=await loc.handle.getFile();
   if(!Number.isFinite(previous.bytes)||f.size!==previous.bytes||!/^[0-9a-f]{64}$/i.test(previous.sha256||'')||await writer.digestStream(f)!==previous.sha256){state.integrity='local_edit';
    if(state.samePlacement&&Date.parse(c.updated)>=Date.parse(previous.updated)&&store.interruptedChatWrite){const next=observedProjection(record,renderer,c,previous);if(await store.interruptedChatWrite(c.id,previous.path,{bytes:encoded(next.text).byteLength,sha256:next.sha256}))state.integrity='interrupted_commit';}
    state.replaceLocal=await writer.readLocalEditPolicy(store.rootHandle,account)==='replace';return state;}
   state.integrity='verified';const header=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(await f.slice(0,16384).text())?.[1]||'',refs=/^capture_resource_references_complete: (true|false)\r?$/m.exec(header)?.[1];
   state.priorReferencesComplete=refs===undefined?/^capture_resources_complete: true\r?$/m.test(header):refs==='true';state.explicitIncompleteReferences=refs==='false';
   state.priorConversationComplete=/^capture_conversation_complete: true\r?$/m.test(header);
   state.priorInventoryComplete=/^capture_resource_inventory_complete: true\r?$/m.test(header);
   state.priorResourcesComplete=/^capture_resources_complete: true\r?$/m.test(header);
   state.priorMetadataComplete=/^capture_metadata_complete: true\r?$/m.test(header);
   const doc=record.core.document,witness=readWitness(header);state.hasWitness=!!witness;state.sameDialogue=!!witness&&witness.dialogue===witnessDigest(dialogueMessages(doc));state.sameSemantic=!!witness&&witness.semantic===doc.revision.semanticSha256;
   state.exactProjection=state.sameRevision&&observedProjection(record,renderer,c,previous).sha256===previous.sha256;
   state.priorContentPreserved=witnessPreserves(witness,doc);const opt=optionalComponents(doc);state.optionalEvidenceUnproven=!!witness&&witness.optionalCount>0&&(witness.optionalCount>opt.length||witnessDigest(opt.slice(0,witness.optionalCount))!==witness.optionalHash);
   if(allowPartialAppend&&!referencesComplete(c)&&state.samePlacement&&c.resourceInventoryComplete===true&&c.completeness?.conversation===true&&c.completeness?.metadata===true&&Date.parse(c.updated)>Date.parse(previous.updated)&&f.size<=MAX){const next=observedProjection(record,renderer,c,previous);state.priorContentPreserved=state.priorContentPreserved||canAppendPartial(await f.text(),next.text);}
   return state;
  }
  async function writeCandidate(record,{observation:c,renderer,expectedRevision,check}){
   const id=recordIdentity(record);if((await read(id)).revision!==expectedRevision)return {candidateSaved:false};
   const md=project(record,renderer,{},s=>decorateCoverage(c,s,record)).text,name='_Snapshots/PartialChats/'+id.conversationId+'/candidate.md',prior=store.index.metadata[account+'|snapshot:'+name];
   if(prior){const loc=await writer.lookupFile(store.rootHandle,prior.path);if(loc){const f=await loc.handle.getFile();if(f.size!==prior.bytes||await writer.digestStream(f)!==prior.sha256)return {candidateSaved:false};const h=await writer.readChatHeader(f);if(!h||h.conversation_id!==c.id||!Number.isFinite(Date.parse(h.updated))||Date.parse(h.updated)>Date.parse(c.updated))return {candidateSaved:false};const header=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(await f.slice(0,16384).text())?.[1]||'';if(readWitness(header)?.semantic===record.revision.semanticSha256)return {candidateSaved:true,candidatePath:prior.path};}}
   await check();const candidate=await snapshotMetadata(store,prefix,account,name,md),saved=['saved','skipped','recovered'].includes(candidate.status);return {candidateSaved:saved,candidatePath:saved?prefix+'/'+name:null};
  }
  async function preserveCoverage(record,{expectedRevision,check}){
   const id=recordIdentity(record),prior=await native(id);if(!prior||revision(prior)!==expectedRevision||!Number.isSafeInteger(prior.bytes)||prior.bytes>MAX||!/^[a-f0-9]{64}$/.test(prior.sha256||''))return null;
   const loc=await writer.lookupFile(store.rootHandle,prior.path);if(!loc)return null;const f=await loc.handle.getFile();if(f.size!==prior.bytes||await writer.digestStream(f)!==prior.sha256)return null;
   const header=await writer.readChatHeader(f);if(header?.conversation_id!==id.conversationId||Date.parse(header.updated)!==Date.parse(prior.updated))return null;
   const body=await f.text();if(encoded(body).length!==prior.bytes||hash(encoded(body))!==prior.sha256)return null;
   const folder=hash(encoded(id.conversationId)).slice(0,32),name='_Snapshots/PreservedCoverage/'+folder+'/'+prior.sha256+'.md';
   await check();const r=await snapshotMetadata(store,prefix,account,name,body);if(!['saved','skipped','recovered'].includes(r.status)||r.sha256!==prior.sha256)return null;
   const backup=await writer.lookupFile(store.rootHandle,r.path);if(!backup)return null;const saved=await backup.handle.getFile();if(saved.size!==prior.bytes||await writer.digestStream(saved)!==prior.sha256)return null;
   if((await read(id)).revision!==expectedRevision)return null;await check();return r.path;
  }
  async function observedPath(c){const spec=writer.storage.containerSpec('project',c.projectId,c.projectName||c.placementProjectName);if(c.projectId&&!spec)throw fail('Project identity unavailable.','INCOMPLETE_CONTENT');if(spec)await store.registerContainers([spec]);const folder=spec?store.containerRows.find(x=>x.id===spec.id&&x.type==='project').directory:'_Unassigned';return prefix+'/'+(c.archived===true?'Archived/Chats/':'')+folder+'/'+root.ChatArchivePaths.safe(c.title||'Untitled chat',100)+' ['+c.id+'].md';}
  async function commit(record,{expectedRevision,renderer,info,decorate,path,remoteChat,protectLocal=false,check=()=>{},projectionSha256,observation,orderProof=null}){
   const id=recordIdentity(record);assertIdentity(id);const current=await read(id);if(current.revision!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
   const previous=observation?await native(id):null;
   if(observation){path=await observedPath(observation);remoteChat={...observation,reconcile:true};decorate=md=>coverageProjection(observation,md,record,previous);}
   const p=project(record,renderer,info,decorate);if(projectionSha256&&p.sha256!==projectionSha256)throw fail('Staged projection checksum mismatch.','STAGED_CHECKSUM');await check();const result=await store.writeText(path,p.text,{kind:'chats',key:account+'|'+id.conversationId,remoteChat,recovery:true,protectLocal,orderProof});return observation&&result.status==='recovered'&&previous?.sha256===result.sha256&&previous?.path===result.path?{...result,status:'skipped',code:'VERIFIED_CURRENT'}:result;
  }
  async function commitPrepared(record,staged,{renderer,check=()=>{}}={}){
    const id=recordIdentity(record),previous=await native(id);
    if(previous?.local_restore_at&&staged.verified_restore_at!==previous.local_restore_at)
      return {status:'skipped',path:previous.path,code:'LIFECYCLE_REVIEW',reason:'Protected local restore changed since provider verification.'};
    if(staged.command&&(staged.projection_version!==1||!Object.hasOwn(staged,'expected_revision')||
      !/^[a-f0-9]{64}$/.test(staged.projection_sha256)||staged.remoteChat?.id!==id.conversationId))
      throw fail('Invalid projection plan.','STAGED_CHECKSUM');
    if(staged.projection_version===1&&staged.expected_revision!==revision(previous)){
     // An interrupted acknowledgement may reopen this exact projection.
     // It must never silently rebase a different command onto a later revision.
     if(!previous||previous.sha256!==staged.projection_sha256||previous.path!==staged.path)
      return {status:'conflict',code:'REVISION_CHANGED',path:previous?.path};
     if(!previous.deleted_observed_at&&!previous.purge_pending&&!previous.local_restore_at)
      return {status:'recovered',sha256:previous.sha256,path:previous.path};
    }
    if(staged.projection_version===1&&previous&&!previous.local_restore_at&&!previous.deleted_observed_at&&
       record.core.document.completeness.conversation===false&&previous.sha256!==staged.projection_sha256){
      return {status:'conflict',code:'BRANCH_INCOMPLETE',path:previous.path};
    }
    const result=await archive(api,record,{renderer,info:staged.projection_info,
      ...(staged.projection_version===1?{expectedRevision:staged.expected_revision,decorate:md=>manualCoverage(record,md)}:{}),projectionSha256:staged.projection_sha256,path:staged.path,remoteChat:staged.remoteChat,protectLocal:true,check,
      // Retain the existing explicit verified-restore compatibility policy.
      allowLifecycle:r=>!r.purgePending&&(!r.restoredAt||r.restoredAt===staged.verified_restore_at)});
    return {...result,path:result.path??previous?.path??staged.path};
  }
  // Historical V2 stages remain exact-byte recoverable, including an index
  // commit interrupted after file close. This route never re-fetches content.
  async function commitCheckpoint(id,staged,{renderer,check=()=>{}}={}){
   assertIdentity(id);if(!staged?.blob||staged.blob.size>(staged.archive_checkpoint?48*1024*1024:MAX))throw fail('Invalid staged conversation.');const body=await staged.blob.text();
   if(hash(encoded(body))!==staged.sha256)throw fail('Staged chat checksum mismatch.','STAGED_CHECKSUM');
   const previous=await native(id);
   if(previous?.local_restore_at&&staged.verified_restore_at!==previous.local_restore_at)return {status:'skipped',path:previous.path,code:'LIFECYCLE_REVIEW',reason:'Protected local restore changed since provider verification; retry with fresh provider evidence.'};
   if(staged.archive_checkpoint){
    if(staged.archive_checkpoint!=='cae.archive-record.v1')throw fail('Unsupported archive checkpoint.');
    const record=await decodeCheckpoint(id,staged);
    return commitPrepared(record,staged,{renderer,check});
   }
   const header=await writer.readChatHeader(staged.blob);if(header?.conversation_id!==id.conversationId)throw fail('Staged chat identity mismatch.');
   const incoming=writer.chatTimestamp(header.updated);
   if(previous&&Number.isFinite(previous.updated_ms)&&Number.isFinite(incoming)&&previous.updated_ms>incoming)return {status:'skipped',path:previous.path,code:'STALE_REVISION',reason:'Newer indexed Vault revision preserved.'};
   await check();return store.writeText(staged.path,body,{kind:'chats',key:account+'|'+id.conversationId,remoteChat:staged.remoteChat,recovery:true,protectLocal:true});
  }
  const api=Object.freeze({schema:SCHEMA,assertIdentity,read,inspect,prepare,project,commit,commitPrepared,commitCheckpoint,inspectObservation,writeCandidate,preserveCoverage});return api;
 }
 const dialogueBackend=Object.freeze({
  id:'vault.v2',
  async enumerate({providerId,workspaceId},{writer,dir,prefix,records}){
   if(writer?.storage?.providerId!==providerId||!dir||!prefix||!records)
    throw fail('Invalid dialogue list scope.','WORKSPACE_CHANGED');
   async function verify(){
    if((await writer.permissionState(dir)).state!=='granted')throw fail('Vault permission required.','VAULT_PERMISSION_REQUIRED');
    await writer.verifySameDirectory(dir,await writer.restoreWorkspaceDirectory(workspaceId));
    if((await writer.registeredWorkspace(dir,workspaceId))?.prefix!==prefix)throw fail('Changed workspace binding.','WORKSPACE_CHANGED');
   }
   await verify();
   const capture=Object.create(null),coverage=Object.create(null);
   const integrity=await writer.sampleChatIntegrity(dir,prefix,records,capture,coverage);
   // A single bounded sample and one fresh index read for the entire list.
   const current=(await writer.readWorkspaceIndex(dir,prefix,workspaceId)).chats;
   await verify();
   for(const id of Object.keys(integrity)){
    if(revision(records[id])!==revision(current[id])){
     integrity[id]='unverified';delete capture[id];delete coverage[id];
    }else if(coverage[id])coverage[id].graph=null;
   }
   return {providerId,workspaceId,integrity,capture,coverage};
  },
  open({identity:id,operationId},{writer,store,prefix}){
   if(writer?.storage?.providerId!==id.providerId||typeof store?.verifyDialogueScope!=='function')
    throw fail('Invalid guarded dialogue binding.','VAULT_GUARD_UNAVAILABLE');
   const port=vaultV2({provider:id.providerId,account:id.workspaceId,prefix,writer,store});
   return Object.freeze({...port,assertBound:()=>store.verifyDialogueScope(id,operationId,prefix,store.rootHandle)});
  }
 });
 root.CAEArchiveStoragePort=Object.freeze({SCHEMA,dialogueBackend,identity,capture,checkpoint,decodeCheckpoint,archive,archiveObserved,canAppendPartial,outcomeCode,snapshotMetadata,vaultV2});if(typeof module!=='undefined')module.exports=root.CAEArchiveStoragePort;
})(globalThis);
