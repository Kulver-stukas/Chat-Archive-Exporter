/* Vault v2 dialogue backend and historical Markdown spool compatibility.
 * Layout, YAML, preservation witnesses, physical bytes and index evidence
 * stay here. Other storage implementations need not know these details. */
(function(root){'use strict';
 const A=root.CAEArchiveStoragePort,MAX=12*1024*1024;
 const {SCHEMA,identity,sameIdentity:same,recordIdentity,referencesComplete,decodeCheckpoint,archive,semanticEvidence,validSemanticEvidence,compareRevisions,comparisonBlocks,outcomeCode}=A;
 const fail=(message,code='INVALID_STORAGE_CONTRACT')=>Object.assign(Error(message),{code});
 const core=()=>root.CAECSDCore,hash=bytes=>root.ChatArchiveHash.hex(bytes),encoded=s=>new TextEncoder().encode(s);
 const witnessDigest=value=>root.CAEStructuredDocument.digest(value);
 const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
 function revision(r){return r?JSON.stringify([r.sha256,r.bytes,r.path,r.updated??null,r.local_restore_at??null,r.deleted_observed_at??null,r.purge_pending??null]):null;}
 function canAppendPartial(old,next){
  const split=s=>{const h=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(s);return h?{header:h[1],body:s.slice(h[0].length).trimEnd()}:null;};
  const a=split(old),b=split(next);if(!a||!b||!a.body||!['capture_complete','capture_conversation_complete','capture_resources_complete','capture_metadata_complete','capture_resource_references_complete','capture_resource_inventory_complete'].every(k=>new RegExp('^'+k+': true\\r?$','m').test(a.header)))return false;
  return b.body.startsWith(a.body+'\n\n## Prompt:\n');
 }
 function dialogueMessages(doc){
  // Use stable source-message identity, not adapter-generated fragment indexes.
  // Native documents, tool links and empty resource-only occurrences are not dialogue.
  const rows=[];for(const m of doc.messages){if(!['user','assistant'].includes(m.role))continue;const text=m.children.filter(x=>x.type==='markdown').map(x=>x.text).join('\n\n');if(!text)continue;
   const last=rows.at(-1);if(last&&last[0]===m.sourceMessageId&&last[1]===m.role)last[2]+='\n\n'+text;else rows.push([m.sourceMessageId,m.role,text]);}return rows;
 }
 function optionalComponents(doc){return [...doc.messages.filter(m=>m.role==='thinking'),...doc.sections];}
 function evidenceFor(doc,version=2){return {schema:1,messages:doc.messages.length,sections:doc.sections.length,prefix:witnessDigest([doc.messages,doc.sections]),dialogue:witnessDigest(dialogueMessages(doc)),optionalCount:optionalComponents(doc).length,optionalHash:witnessDigest(optionalComponents(doc)),semantic:doc.revision.semanticSha256,...(version===2?{comparison:semanticEvidence(doc)}:{})};}
 function readWitness(header){const matches=[...header.matchAll(/^capture_preservation_v1: (.+)\r?$/gm)];if(matches.length!==1)return null;try{const v=JSON.parse(matches[0][1]);return v.schema===1&&['messages','sections'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)&&Number.isSafeInteger(v.optionalCount)&&v.optionalCount>=0&&['prefix','dialogue','semantic','optionalHash'].every(k=>/^[a-f0-9]{64}$/.test(v[k]||''))&&(!Object.hasOwn(v,'comparison')||validSemanticEvidence(v.comparison)&&v.comparison.semantic===v.semantic)?v:null;}catch{return null;}}
 function witnessPreserves(prior,doc){return !!prior&&prior.messages<=doc.messages.length&&prior.sections<=doc.sections.length&&witnessDigest([doc.messages.slice(0,prior.messages),doc.sections.slice(0,prior.sections)])===prior.prefix;}
 function decorateCoverage(c,md,record=null,witnessVersion=2){return md.replace('\n---\n','\n'+['capture_complete: '+(typeof c.complete==='boolean'?c.complete:'null'),...['conversation','resources','metadata'].map(k=>'capture_'+k+'_complete: '+(typeof c.completeness?.[k]==='boolean'?c.completeness[k]:'null')),'capture_resource_references_complete: '+(typeof c.resourceReferencesComplete==='boolean'?c.resourceReferencesComplete:c.completeness?.resources===true?true:null),'capture_resource_inventory_complete: '+(typeof c.resourceInventoryComplete==='boolean'?c.resourceInventoryComplete:'null'),'capture_resource_originals_verified: null','excluded_categories: '+JSON.stringify(c.excludedCategories||[]),...(c.coverageContract===1&&record?['capture_preservation_v1: '+JSON.stringify(evidenceFor(record.core.document,witnessVersion))]:[])].join('\n')+'\n---\n');}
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
     state.sha256=r.sha256;state.retainedScope='projection';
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
  function manualCoverage(record,text,witnessVersion=2){
   const doc=record.core.document;
   // Avoid a header-only rewrite for legacy captures with no coverage facts.
   if(!Object.values(doc.capture.dimensions||{}).some(v=>typeof v==='boolean')&&
     !Object.values(doc.completeness||{}).some(v=>typeof v==='boolean')&&
     !doc.messages.some(m=>m.sourceFragments?.length)&&(witnessVersion===1||doc.capture.normalizerVersion==null))return text;
   const capture={...doc.capture,completeness:doc.completeness,excludedCategories:doc.excludedCategories,coverageContract:1};
   return decorateCoverage(capture,text,record,witnessVersion);
  }
  function prepare(id,{record,info,out,placement,inspection,renderer,forceRefresh}){
   if(!same(id,recordIdentity(record))||out.id!==id.conversationId)throw fail('Invalid preparation scope.');
   const remoteChat={...out};
   if(writer.chatTimestamp(record.revision.providerUpdated)===writer.chatTimestamp(out.updated))remoteChat.providerReadAt=Date.now();
   let witnessVersion=2;
   const render=(opts,version=witnessVersion)=>project(record,renderer,opts,md=>manualCoverage(record,md,version));
   let projected=render(info);
   if(inspection.exported){
     const previous={...info,exportedAt:inspection.exported};
     for(const version of [2,1]){const candidate=render(previous,version);if(candidate.sha256===inspection.priorSha256){info=previous;projected=candidate;witnessVersion=version;break;}}
   }
   if(forceRefresh)remoteChat.reconcile=true;
   return {path:pathFor(placement,remoteChat),remoteChat,store:false,projection_info:info,projection_sha256:projected.sha256,
    expected_revision:inspection.expectedRevision,verified_restore_at:inspection.restore?.at||null,projection_version:2,projection_witness:witnessVersion};
  }
  function project(record,renderer,info={},decorate=null){assertIdentity(recordIdentity(record));let text=core().projectArchive(record,renderer,'markdown',info).text;if(decorate)text=decorate(text);const bytes=encoded(text);if(bytes.length>MAX)throw fail('Conversation exceeds safe size.','INCOMPLETE_CONTENT');return {text,sha256:hash(bytes)};}
  function coverageProjection(c,md,record,previous){
   const preferred=decorateCoverage(c,md,record);
   if(!previous||Date.parse(previous.updated)!==Date.parse(c.updated)||hash(encoded(preferred))===previous.sha256)return preferred;
   // This is an exact-byte compatibility comparison, not overwrite authority.
   // Preserve an already indexed rendering of an unchanged observation.
   for(const coverageContract of new Set([c.coverageContract,0]))for(const version of [2,1]){
    const legacy=decorateCoverage({...c,coverageContract},md,record,version);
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
   const boundHeader=await writer.readChatHeader(f);
   if(boundHeader?.conversation_id!==id.conversationId||Date.parse(boundHeader.updated)!==Date.parse(previous.updated)||revision(await native(id))!==revision(previous))throw fail('Dialogue evidence changed or does not match the index.','VAULT_STALE');
   state.integrity='verified';const header=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(await f.slice(0,16384).text())?.[1]||'',refs=/^capture_resource_references_complete: (true|false)\r?$/m.exec(header)?.[1];
   state.priorReferencesComplete=refs===undefined?/^capture_resources_complete: true\r?$/m.test(header):refs==='true';state.explicitIncompleteReferences=refs==='false';
   state.priorConversationComplete=/^capture_conversation_complete: true\r?$/m.test(header);
   state.priorInventoryComplete=/^capture_resource_inventory_complete: true\r?$/m.test(header);
   state.priorResourcesComplete=/^capture_resources_complete: true\r?$/m.test(header);
   state.priorMetadataComplete=/^capture_metadata_complete: true\r?$/m.test(header);
   const doc=record.core.document,witness=readWitness(header);state.hasWitness=!!witness;state.sameDialogue=!!witness&&witness.dialogue===witnessDigest(dialogueMessages(doc));state.sameSemantic=!!witness&&witness.semantic===doc.revision.semanticSha256;state.comparison=compareRevisions(witness?.comparison,semanticEvidence(doc));state.comparisonUnrecorded=!!witness&&!witness.comparison&&doc.capture.normalizerVersion!=null&&state.sameRevision&&!state.sameSemantic;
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
  async function verifiedWitness(id,previous){
   if(!previous||!Number.isSafeInteger(previous.bytes)||previous.bytes<0||previous.bytes>MAX||!hex(previous.sha256))return null;
   const loc=await writer.lookupFile(store.rootHandle,previous.path);if(!loc)return null;
   const f=await loc.handle.getFile();if(f.size!==previous.bytes||await writer.digestStream(f)!==previous.sha256)return null;
   const h=await writer.readChatHeader(f);if(h?.conversation_id!==id.conversationId||Date.parse(h.updated)!==Date.parse(previous.updated))return null;
   if(revision(await native(id))!==revision(previous))throw fail('Changed dialogue index during comparison.','VAULT_STALE');
   return readWitness(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(await f.slice(0,16384).text())?.[1]||'');
  }
  async function commitPrepared(record,staged,{renderer,check=()=>{}}={}){
    const id=recordIdentity(record),previous=await native(id);
    if(previous?.local_restore_at&&staged.verified_restore_at!==previous.local_restore_at)
      return {status:'skipped',path:previous.path,code:'LIFECYCLE_REVIEW',reason:'Protected local restore changed since provider verification.'};
    const planned=[1,2].includes(staged.projection_version);
    if(staged.command&&(!planned||staged.projection_version===2&&![1,2].includes(staged.projection_witness)||!Object.hasOwn(staged,'expected_revision')||
      !/^[a-f0-9]{64}$/.test(staged.projection_sha256)||staged.remoteChat?.id!==id.conversationId))
      throw fail('Invalid projection plan.','STAGED_CHECKSUM');
    if(planned&&staged.expected_revision!==revision(previous)){
     // An interrupted acknowledgement may reopen this exact projection.
     // It must never silently rebase a different command onto a later revision.
     if(!previous||previous.sha256!==staged.projection_sha256||previous.path!==staged.path)
      return {status:'conflict',code:'REVISION_CHANGED',path:previous?.path};
     if(!previous.deleted_observed_at&&!previous.purge_pending&&!previous.local_restore_at)
      return {status:'recovered',sha256:previous.sha256,path:previous.path};
    }
    if(planned&&previous&&!previous.local_restore_at&&!previous.deleted_observed_at&&
       record.core.document.completeness.conversation===false&&previous.sha256!==staged.projection_sha256){
      return {status:'conflict',code:'BRANCH_INCOMPLETE',path:previous.path};
    }
    if(staged.projection_version===2&&previous&&!previous.local_restore_at&&!previous.deleted_observed_at&&!previous.purge_pending){
     const witness=await verifiedWitness(id,previous),doc=record.core.document;
     const comparison=compareRevisions(witness?.comparison,semanticEvidence(doc));
     const samePlacement=previous.path.slice(0,previous.path.lastIndexOf('/'))===staged.path.slice(0,staged.path.lastIndexOf('/'));
     const sameRevision=writer.storage.sameChatRevision(staged.remoteChat,previous)&&Date.parse(record.revision.providerUpdated)===Date.parse(previous.updated);
     if(comparison.relation==='equivalent'&&samePlacement&&sameRevision)return {status:'skipped',code:'VERIFIED_CURRENT',sha256:previous.sha256,path:previous.path,comparison};
     if(comparisonBlocks(comparison)||witness&&!witness.comparison&&doc.capture.normalizerVersion!=null&&sameRevision&&witness.semantic!==doc.revision.semanticSha256)return {status:'conflict',code:'REVISION_COMPARISON_UNVERIFIED',path:previous.path,comparison};
    }
    const result=await archive(api,record,{renderer,info:staged.projection_info,
      ...(planned?{expectedRevision:staged.expected_revision,decorate:md=>manualCoverage(record,md,staged.projection_version===1?1:staged.projection_witness)}:{}),projectionSha256:staged.projection_sha256,path:staged.path,remoteChat:staged.remoteChat,protectLocal:true,check,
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
 // Compatibility for the existing Markdown-based background spool. This
 // stays attached to the historical backend; new backends do not implement it.
 const legacyCompatibility=Object.freeze({
  layout(c,known){
   const P=root.ChatArchivePaths,list=[...(c.catalog||[]),...known],base=P.createLayout(c.display,list,c.prefix,c.container_registry||[]),dirs=new Map(known.map(p=>[p.id,p.path]));
   const projectPath=(id,name)=>dirs.get(P.canonical(id))||base.projectPath(id,name);
   return {...base,projectPath,chatPath(item){
    const parent=P.isGPT(item.gptId)?base.gptPath(item.gptId,item.gptName):projectPath(item.projectId,item.project);
    const placed=item.archived===true?c.prefix+'/Archived/Chats/'+parent.slice(c.prefix.length+1):parent;
    return placed+'/'+P.safe(item.title||'Untitled chat',100)+' ['+P.safe(item.id,80)+'].md';
   }};
  },
  async verifiedSeed(writer,dir,prefix,records){
   for(const rec of Object.values(records)){if(!rec?.path?.startsWith(prefix+'/'))continue;const f=await writer.lookupFile(dir,rec.path);if(f&&await writer.matchesChatFile(f.handle,rec))return true;}return false;
  },
  inspect(store,account,item,layout){return store.decideChat(item,{key:account+'|'+item.id,path:layout.chatPath(item)});},
  async project({writer,dir,prefix,document,renderer,info,output,layout,previous,forceDetail,offline}){
   const path=layout.chatPath(output);
   if(forceDetail&&previous?.exported){
    const comparison=renderer.renderDocument(document,{...info,exportedAt:previous.exported});
    const sha=hash(encoded(writer.lifecycleText(prefix,path,comparison,previous)));
    if(sha===previous.sha256){
     if(offline)return {unchanged:true,integrity:'unverified'};
     const local=await writer.lookupFile(dir,previous.path);
     if(local&&previous.path.slice(0,previous.path.lastIndexOf('/'))===path.slice(0,path.lastIndexOf('/'))&&await writer.matchesChatFile(local.handle,previous))return {unchanged:true,integrity:'verified'};
    }
   }
   return {path,text:renderer.renderDocument(document,info)};
  },
  publish(store,account,item,projection,remoteChat){return store.writeText(projection.path,projection.text,{kind:'chats',key:account+'|'+item.id,remoteChat});},
  async inspectBuffer(writer,store,prefix,record,previous){
   const r=record;
   if(!r.text||!r.path?.startsWith(prefix+'/')||!writer.validPath(r.path)||hash(encoded(r.text))!==r.sha256)return {status:'invalid'};
   if(r.vault_id&&r.vault_id!==store.index.created_at)return {status:'wrong_vault'};
   if(previous&&Number.isFinite(previous.updated_ms)&&Number.isFinite(r.content_updated_ms)&&r.content_updated_ms<previous.updated_ms)return {status:'stale'};
   const h=await writer.readChatHeader(new Blob([r.text]));
   if(!h||h.conversation_id!==r.conversation_id)return {status:'invalid'};
   return {status:'ready',item:{id:r.conversation_id,title:h.title,projectId:r.project_id,project:h.project,gptId:h.container_id,gptName:h.gpt}};
  },
  publishBuffer(store,account,record,layout,item){return store.writeText(layout.chatPath(item),record.text,{kind:'chats',key:account+'|'+record.conversation_id,remoteChat:{id:record.conversation_id,updated:record.listed_updated_ms,projectId:record.project_id},recovery:true,protectLocal:true});}
 });
 const dialogueBackend=Object.freeze({
  id:'vault.v2',legacyCompatibility,
  async readArchived({providerId,workspaceId,conversationId},{writer,dir}){
   if(writer?.storage?.providerId!==providerId||!dir)throw fail('Invalid archived dialogue scope.','WORKSPACE_CHANGED');
   const r=await writer.readArchivedChat(dir,workspaceId,conversationId);
   return {...r,extension:'.md',description:'Exact indexed Vault Markdown; referenced originals not included.',warning:'Local archive ZIP: saved Markdown only; referenced originals not included.'};
  },
  async checkLocal({providerId,workspaceId},{writer,dir,records,ids,check,systemic}){
   if(writer?.storage?.providerId!==providerId)throw fail('Invalid dialogue check scope.','WORKSPACE_CHANGED');
   const reg=await writer.registeredWorkspace(dir,workspaceId),result=new Map();if(!reg||!ids.length)return result;
   const verify=async()=>{await writer.verifySameDirectory(dir,await writer.restoreWorkspaceDirectory(workspaceId));check();if((await writer.registeredWorkspace(dir,workspaceId))?.prefix!==reg.prefix)throw fail('Changed workspace binding.','WORKSPACE_CHANGED');};
   await verify();const current=(await writer.readWorkspaceIndex(dir,reg.prefix,workspaceId)).chats;
   for(const id of ids){check();const r=records[id],latest=current[id];if(!r||!latest||revision(r)!==revision(latest)||latest.deleted_observed_at||latest.local_restore_at||latest.purge_pending||typeof r.path!=='string'||!r.path.startsWith(reg.prefix+'/')||!Number.isSafeInteger(r.bytes)||r.bytes<0||r.bytes>MAX||!hex(r.sha256))continue;
    try{const f=await writer.lookupFile(dir,r.path);result.set(id,!f?'missing':await writer.matchesChatFile(f.handle,r)?'verified':await writer.readLocalEditPolicy(dir,workspaceId)==='replace'?'replace':'modified');}catch(e){if(systemic(e))throw e;result.set(id,'unverified');}
   }
   const after=(await writer.readWorkspaceIndex(dir,reg.prefix,workspaceId)).chats;await verify();
   for(const id of result.keys())if(revision(current[id])!==revision(after[id]))result.set(id,'unverified');return result;
  },
  async enumerate({providerId,workspaceId},{writer,dir,prefix,records}){
   if(writer?.storage?.providerId!==providerId||!dir||!prefix)
    throw fail('Invalid dialogue list scope.','WORKSPACE_CHANGED');
   async function verify(){
    if((await writer.permissionState(dir)).state!=='granted')throw fail('Vault permission required.','VAULT_PERMISSION_REQUIRED');
    await writer.verifySameDirectory(dir,await writer.restoreWorkspaceDirectory(workspaceId));
    if((await writer.registeredWorkspace(dir,workspaceId))?.prefix!==prefix)throw fail('Changed workspace binding.','WORKSPACE_CHANGED');
   }
   await verify();
   records??=(await writer.readWorkspaceIndex(dir,prefix,workspaceId)).chats;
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
   const rows=Object.fromEntries(Object.entries(current).map(([id,r])=>[id,{title:r.title,projectId:r.project_id,archived:r.archived,updated:r.updated,created:r.created,deleted:!!r.deleted_observed_at,localRestore:!!r.local_restore_at,integrity:integrity[id]||'unverified',captureComplete:capture[id]??null,captureCoverage:coverage[id]??null}]));
   return {providerId,workspaceId,integrity,capture,coverage,rows,retainedScope:'projection'};
  },
  open({identity:id,operationId},{writer,store,prefix}){
   if(writer?.storage?.providerId!==id.providerId||typeof store?.verifyDialogueScope!=='function')
    throw fail('Invalid guarded dialogue binding.','VAULT_GUARD_UNAVAILABLE');
   const port=vaultV2({provider:id.providerId,account:id.workspaceId,prefix,writer,store});
   return Object.freeze({...port,assertBound:()=>store.verifyDialogueScope(id,operationId,prefix,store.rootHandle)});
  }
 });
 root.CAEVaultV2Dialogue=Object.freeze({backend:dialogueBackend,open:vaultV2,canAppendPartial,snapshotMetadata});
})(globalThis);
