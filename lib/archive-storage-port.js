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
 // Scope is supplied only by a caller holding the current workspace writer
 // guard. Existing writeText performs final index / physical-byte checks.
 function vaultV2({provider,account,prefix,writer,store}){
  const assertIdentity=id=>{if(!same(id,identity(provider,account,id?.conversationId)))throw fail('Archive storage scope mismatch.','WORKSPACE_CHANGED');};
  async function native(id){assertIdentity(id);return (await writer.readWorkspaceIndex(store.rootHandle,prefix,account)).chats[id.conversationId]||null;}
  async function read(id,{integrity=false}={}){const r=await native(id),state={revision:revision(r),providerUpdated:r?.updated??null,lifecycleBlocked:!!(r?.purge_pending||r?.deleted_observed_at||r?.local_restore_at),restoredAt:r?.local_restore_at??null,deleted:!!r?.deleted_observed_at,purgePending:!!r?.purge_pending,integrity:r?'unverified':'not_indexed'};
   if(integrity&&r){const sampled=await writer.sampleChatIntegrity(store.rootHandle,prefix,{[id.conversationId]:r});const latest=await native(id);if(revision(latest)!==state.revision)return {...state,integrity:'unverified',revisionChanged:true};state.integrity=sampled[id.conversationId]||'unverified';}return state;}

  function project(record,renderer,info={},decorate=null){assertIdentity(recordIdentity(record));let text=core().projectArchive(record,renderer,'markdown',info).text;if(decorate)text=decorate(text);const bytes=encoded(text);if(bytes.length>MAX)throw fail('Conversation exceeds safe size.','INCOMPLETE_CONTENT');return {text,sha256:hash(bytes)};}
  async function commit(record,{expectedRevision,renderer,info,decorate,path,remoteChat,protectLocal=false,check=()=>{},projectionSha256}){
   const id=recordIdentity(record);assertIdentity(id);const current=await read(id);if(current.revision!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
   const p=project(record,renderer,info,decorate);if(projectionSha256&&p.sha256!==projectionSha256)throw fail('Staged projection checksum mismatch.','STAGED_CHECKSUM');await check();return store.writeText(path,p.text,{kind:'chats',key:account+'|'+id.conversationId,remoteChat,recovery:true,protectLocal});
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
    const document=root.CAEStructuredDocument.parse(body,{legacy:false}),record={schema:'cae.archive-record.v1',identity:document.identity,revision:document.revision,core:{schema:core().SCHEMA,document}};
    if(!same(id,recordIdentity(record))||document.presentation.mode!=='archive')throw fail('Staged conversation identity mismatch.','STAGED_CHECKSUM');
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
  const api=Object.freeze({schema:SCHEMA,assertIdentity,read,project,commit,commitCheckpoint});return api;
 }
 root.CAEArchiveStoragePort=Object.freeze({SCHEMA,identity,capture,archive,vaultV2});if(typeof module!=='undefined')module.exports=root.CAEArchiveStoragePort;
})(globalThis);
