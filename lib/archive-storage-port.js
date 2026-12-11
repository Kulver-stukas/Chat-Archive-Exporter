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
 function decorateCoverage(c,md){return md.replace('\n---\n','\n'+['capture_complete: '+(c.complete===true),...['conversation','resources','metadata'].map(k=>'capture_'+k+'_complete: '+(typeof c.completeness?.[k]==='boolean'?c.completeness[k]:'null')),'capture_resource_references_complete: '+referencesComplete(c),'capture_resource_inventory_complete: '+(typeof c.resourceInventoryComplete==='boolean'?c.resourceInventoryComplete:'null'),'capture_resource_originals_verified: null','excluded_categories: '+JSON.stringify(c.excludedCategories||[])].join('\n')+'\n---\n');}
 function outcomeCode(r){if(r?.code)return r.code;if(r?.status!=='skipped')return null;return ({'Archived version matches workspace index.':'VERIFIED_CURRENT','Unchanged.':'UNCHANGED','Unchanged snapshot.':'UNCHANGED','Older remote revision; newer archive preserved.':'STALE_REVISION','Newer indexed Vault revision preserved.':'STALE_REVISION'})[r.reason]||'SKIP_REASON_UNAVAILABLE';}
 function snapshotMetadata(store,prefix,account,name,body,partialJob=null){const key=account+'|snapshot:'+name,prior=store.index.metadata[key];if(partialJob&&prior){const path='_Snapshots/'+partialJob+'/'+name;return store.writeText(prefix+'/'+path,body,{kind:'metadata',key:account+'|snapshot:'+path,protectLocal:true,recovery:true});}return store.writeText(prefix+'/'+name,body,{kind:'metadata',key,protectLocal:true,recovery:true});}
 async function archiveObserved(port,record,{observation:c,renderer,background=false,allowPartialAppend=false,check=()=>{},beforeCommit=async()=>{},beforeCandidate=async()=>{},...options}){
  const id=recordIdentity(record);port.assertIdentity(id);root.CAEStructuredDocument.validate(record.core.document,{legacy:false});
  if(c?.id!==id.conversationId||c.updated!==record.revision.providerUpdated)throw fail('Observation identity/revision mismatch.','STAGED_CHECKSUM');
  await check();const prior=await port.inspectObservation(record,{observation:c,renderer,allowPartialAppend});
  if(prior.lifecycleBlocked)return {status:'conflict',code:'LIFECYCLE_REVIEW'};
  if(prior.exists&&c.completeness?.conversation!==true)return {status:'conflict',code:'BRANCH_INCOMPLETE'};
  if(prior.exists&&(c.archiveStateKnown!==true||c.projectMembershipKnown!==true))return {status:'conflict',code:'PLACEMENT_UNVERIFIED'};
  const refs=referencesComplete(c),newer=Date.parse(c.updated)>Date.parse(prior.providerUpdated);
  const evidence={priorReferencesComplete:prior.priorReferencesComplete??null,referencesComplete:refs,inventoryComplete:typeof c.resourceInventoryComplete==='boolean'?c.resourceInventoryComplete:null,resourcesComplete:c.completeness?.resources===true,observedResources:c.resources?.length||0};
  if(prior.integrity==='local_edit'&&(!refs||!prior.replaceLocal))return {status:'conflict',code:'LOCAL_EDIT'};
  let acceptedPartial=null;
  if(prior.integrity==='verified'&&(prior.priorReferencesComplete===true||prior.explicitIncompleteReferences&&newer)&&!refs){
   if(allowPartialAppend&&prior.samePlacement&&c.resourceInventoryComplete===true&&c.completeness?.conversation===true&&c.completeness?.metadata===true&&newer&&prior.priorContentPreserved===true)acceptedPartial={...evidence,priorContentPreserved:true};
   else{if(!/^[A-Za-z0-9_-]{8,120}$/.test(c.id)||Date.parse(c.updated)<Date.parse(prior.providerUpdated))return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence};await beforeCandidate();await check();const candidate=await port.writeCandidate(record,{observation:c,renderer,expectedRevision:prior.revision,check});return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence,partial:true,...candidate};}
  }
  if(background&&prior.exists&&prior.integrity!=='verified'&&!refs)return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence};
  if(background&&prior.exists&&Date.parse(prior.providerUpdated)>Date.parse(c.updated))return {status:'deferred',code:'STALE_REVISION'};
  if(background&&prior.integrity==='verified'&&prior.sameRevision)return {status:'skipped',code:'VERIFIED_CURRENT'};
  await beforeCommit();await check();const r=await archive(port,record,{...options,expectedRevision:prior.revision,renderer,observation:c,check});
  return {...r,partial:c.complete!==true,...(acceptedPartial&&['saved','recovered'].includes(r.status)?{code:'RESOURCE_INCOMPLETE',resourceEvidence:acceptedPartial}:{})};
 }
 // Scope is supplied only by a caller holding the current workspace writer
 // guard. Existing writeText performs final index / physical-byte checks.
 function vaultV2({provider,account,prefix,writer,store}){
  const assertIdentity=id=>{if(!same(id,identity(provider,account,id?.conversationId)))throw fail('Archive storage scope mismatch.','WORKSPACE_CHANGED');};
  async function native(id){assertIdentity(id);return (await writer.readWorkspaceIndex(store.rootHandle,prefix,account)).chats[id.conversationId]||null;}
  async function read(id,{integrity=false}={}){const r=await native(id),state={revision:revision(r),providerUpdated:r?.updated??null,lifecycleBlocked:!!(r?.purge_pending||r?.deleted_observed_at||r?.local_restore_at),restoredAt:r?.local_restore_at??null,deleted:!!r?.deleted_observed_at,purgePending:!!r?.purge_pending,integrity:r?'unverified':'not_indexed'};
   if(integrity&&r){const sampled=await writer.sampleChatIntegrity(store.rootHandle,prefix,{[id.conversationId]:r});const latest=await native(id);if(revision(latest)!==state.revision)return {...state,integrity:'unverified',revisionChanged:true};state.integrity=sampled[id.conversationId]||'unverified';}return state;}

  function project(record,renderer,info={},decorate=null){assertIdentity(recordIdentity(record));let text=core().projectArchive(record,renderer,'markdown',info).text;if(decorate)text=decorate(text);const bytes=encoded(text);if(bytes.length>MAX)throw fail('Conversation exceeds safe size.','INCOMPLETE_CONTENT');return {text,sha256:hash(bytes)};}
  async function inspectObservation(record,{observation:c,renderer,allowPartialAppend=false}){
   const id=recordIdentity(record),previous=await native(id),r=await read(id),state={...r,exists:!!previous,integrity:previous?'missing':'not_indexed',priorReferencesComplete:null,explicitIncompleteReferences:false,priorContentPreserved:false,samePlacement:false,sameRevision:false,replaceLocal:false};
   if(!previous||state.lifecycleBlocked)return state;
   state.samePlacement=String(c.projectId||'')===String(previous.project_id||'')&&c.archived===previous.archived;state.sameRevision=writer.storage.sameChatRevision(c,previous);
   const loc=await writer.lookupFile(store.rootHandle,previous.path);if(!loc)return state;const f=await loc.handle.getFile();
   if(!Number.isFinite(previous.bytes)||f.size!==previous.bytes||!/^[0-9a-f]{64}$/i.test(previous.sha256||'')||await writer.digestStream(f)!==previous.sha256){state.integrity='local_edit';
    if(state.samePlacement&&Date.parse(c.updated)>=Date.parse(previous.updated)&&store.interruptedChatWrite){const next=project(record,renderer,{},md=>decorateCoverage(c,md));if(await store.interruptedChatWrite(c.id,previous.path,{bytes:encoded(next.text).byteLength,sha256:next.sha256}))state.integrity='interrupted_commit';}
    state.replaceLocal=await writer.readLocalEditPolicy(store.rootHandle,account)==='replace';return state;}
   state.integrity='verified';const header=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(await f.slice(0,16384).text())?.[1]||'',refs=/^capture_resource_references_complete: (true|false)\r?$/m.exec(header)?.[1];
   state.priorReferencesComplete=refs===undefined?/^capture_resources_complete: true\r?$/m.test(header):refs==='true';state.explicitIncompleteReferences=refs==='false';
   if(allowPartialAppend&&!referencesComplete(c)&&state.samePlacement&&c.resourceInventoryComplete===true&&c.completeness?.conversation===true&&c.completeness?.metadata===true&&Date.parse(c.updated)>Date.parse(previous.updated)&&f.size<=MAX){const next=project(record,renderer,{},md=>decorateCoverage(c,md));state.priorContentPreserved=canAppendPartial(await f.text(),next.text);}
   return state;
  }
  async function writeCandidate(record,{observation:c,renderer,expectedRevision,check}){
   const id=recordIdentity(record);if((await read(id)).revision!==expectedRevision)return {candidateSaved:false};
   const md=project(record,renderer,{},s=>decorateCoverage(c,s)).text,name='_Snapshots/PartialChats/'+id.conversationId+'/candidate.md',prior=store.index.metadata[account+'|snapshot:'+name];
   if(prior){const loc=await writer.lookupFile(store.rootHandle,prior.path);if(loc){const f=await loc.handle.getFile();if(f.size!==prior.bytes||await writer.digestStream(f)!==prior.sha256)return {candidateSaved:false};const h=await writer.readChatHeader(f);if(!h||h.conversation_id!==c.id||!Number.isFinite(Date.parse(h.updated))||Date.parse(h.updated)>Date.parse(c.updated))return {candidateSaved:false};}}
   await check();const candidate=await snapshotMetadata(store,prefix,account,name,md),saved=['saved','skipped','recovered'].includes(candidate.status);return {candidateSaved:saved,candidatePath:saved?prefix+'/'+name:null};
  }
  async function observedPath(c){const spec=writer.storage.containerSpec('project',c.projectId,c.projectName||c.placementProjectName);if(c.projectId&&!spec)throw fail('Project identity unavailable.','INCOMPLETE_CONTENT');if(spec)await store.registerContainers([spec]);const folder=spec?store.containerRows.find(x=>x.id===spec.id&&x.type==='project').directory:'_Unassigned';return prefix+'/'+(c.archived===true?'Archived/Chats/':'')+folder+'/'+root.ChatArchivePaths.safe(c.title||'Untitled chat',100)+' ['+c.id+'].md';}
  async function commit(record,{expectedRevision,renderer,info,decorate,path,remoteChat,protectLocal=false,check=()=>{},projectionSha256,observation}){
   const id=recordIdentity(record);assertIdentity(id);const current=await read(id);if(current.revision!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
   const previous=observation?await native(id):null;
   if(observation){path=await observedPath(observation);remoteChat={...observation,reconcile:true};decorate=md=>decorateCoverage(observation,md);}
   const p=project(record,renderer,info,decorate);if(projectionSha256&&p.sha256!==projectionSha256)throw fail('Staged projection checksum mismatch.','STAGED_CHECKSUM');await check();const result=await store.writeText(path,p.text,{kind:'chats',key:account+'|'+id.conversationId,remoteChat,recovery:true,protectLocal});return observation&&result.status==='recovered'&&previous?.sha256===result.sha256&&previous?.path===result.path?{...result,status:'skipped',code:'VERIFIED_CURRENT'}:result;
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
    const result=await archive(api,record,{renderer,info:staged.projection_info,projectionSha256:staged.projection_sha256,path:staged.path,remoteChat:staged.remoteChat,protectLocal:true,check,
      // Retain the existing explicit verified-restore compatibility policy.
      allowLifecycle:r=>!r.purgePending&&(!r.restoredAt||r.restoredAt===staged.verified_restore_at)});
    return {...result,path:result.path??previous?.path??staged.path};
   }
   const header=await writer.readChatHeader(staged.blob);if(header?.conversation_id!==id.conversationId)throw fail('Staged chat identity mismatch.');
   const incoming=writer.chatTimestamp(header.updated);
   if(previous&&Number.isFinite(previous.updated_ms)&&Number.isFinite(incoming)&&previous.updated_ms>incoming)return {status:'skipped',path:previous.path,code:'STALE_REVISION',reason:'Newer indexed Vault revision preserved.'};
   await check();return store.writeText(staged.path,body,{kind:'chats',key:account+'|'+id.conversationId,remoteChat:staged.remoteChat,recovery:true,protectLocal:true});
  }
  const api=Object.freeze({schema:SCHEMA,assertIdentity,read,project,commit,commitCheckpoint,inspectObservation,writeCandidate});return api;
 }
 root.CAEArchiveStoragePort=Object.freeze({SCHEMA,identity,capture,checkpoint,decodeCheckpoint,archive,archiveObserved,canAppendPartial,outcomeCode,snapshotMetadata,vaultV2});if(typeof module!=='undefined')module.exports=root.CAEArchiveStoragePort;
})(globalThis);
