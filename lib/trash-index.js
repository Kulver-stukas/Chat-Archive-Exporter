/* Shared read-only projection of a provider-scoped Vault v2 Trash.
 * No mutation or provider API. Worker admission repeats this projection. */
(function(root){'use strict';
 const validDate=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
 const evidence=x=>({kind:x.kind,id:x.id,path:x.path,bytes:x.bytes,sha256:x.sha256,deleted_at:x.deleted_at});
 const token=x=>JSON.stringify(evidence(x));
 const restoredEvidence=x=>({kind:'chat',id:x.id,path:x.path,bytes:x.bytes,sha256:x.sha256,restored_at:x.restored_at});
 const marker=x=>x.id+'|'+x.deleted_at;
 function project(V,profile,account,prefix,ledger,resources){
  if(!profile?.validAccount(account)||!profile.validPrefix(prefix)||ledger?.schema!==profile.workspaceSchema||ledger.account_id!==account||!ledger.chats||typeof ledger.chats!=='object'||Array.isArray(ledger.chats))throw Error('The workspace chat index could not be verified.');
  if(!resources?.sources||typeof resources.sources!=='object'||Array.isArray(resources.sources))throw Error('The workspace resource index could not be verified.');
  const items=[],restored=[],local=[];let invalid=0;
  const valid=r=>!!r&&V.validPath(r.path)&&Number.isSafeInteger(r.bytes)&&r.bytes>=0&&/^[a-f0-9]{64}$/i.test(r.sha256||'');
  for(const [id,r]of Object.entries(ledger.chats)){
   if(!r?.deleted_observed_at&&!(typeof r?.path==='string'&&r.path.startsWith(prefix+'/Deleted/'))){
    if(r&&!r.purge_pending&&/^[A-Za-z0-9_-]{3,150}$/.test(id)&&r.conversation_id===id&&valid(r)&&r.bytes>0&&(!r.local_restore_at||validDate(r.local_restore_at))&&r.path.startsWith(prefix+'/')&&(!V.logicalChatPath||V.logicalChatPath(prefix,r.path))){
     const row={...restoredEvidence({id,path:r.path,bytes:r.bytes,sha256:r.sha256,restored_at:r.local_restore_at||null}),title:String(r.title||id).slice(0,1000)};
     local.push(row);if(row.restored_at)restored.push(row);
    }
    continue;
   }
   if(!/^[A-Za-z0-9_-]{3,150}$/.test(id)||r.conversation_id!==id||!valid(r)||r.bytes===0||!r.path.startsWith(prefix+'/Deleted/Chats/')||!validDate(r.deleted_observed_at)||!['provider_flag','user_confirmed','presumed_deleted'].includes(r.deletion_evidence)){invalid++;continue;}
   const original=prefix+'/'+r.path.slice((prefix+'/Deleted/Chats/').length);
   if(!V.validPath(original)||r.original_path&&r.original_path!==original||typeof V.logicalChatPath==='function'&&!V.logicalChatPath(prefix,r.path)){invalid++;continue;}
   items.push({...evidence({kind:'chat',id,path:r.path,bytes:r.bytes,sha256:r.sha256,deleted_at:r.deleted_observed_at}),title:String(r.title||id).slice(0,1000),original_path:original,deletion_evidence:r.deletion_evidence,purge_pending:!!r.purge_pending});
  }
  for(const [id,r]of Object.entries(resources.sources)){
   if(!r?.deleted_at&&!(typeof r?.path==='string'&&r.path.startsWith(prefix+'/Deleted/')))continue;
   if(!id.startsWith(account+'|')||id.length>1000||!valid(r)||r.pending||!validDate(r.deleted_at)||!V.validPath(r.original_path)||!r.original_path.startsWith(prefix+'/')||r.path!==prefix+'/Deleted/Files/'+r.original_path.slice(prefix.length+1)){invalid++;continue;}
   items.push({...evidence({kind:'file',id,path:r.path,bytes:r.bytes,sha256:r.sha256,deleted_at:r.deleted_at}),title:String(r.name||r.stored_filename||r.file_id||id).slice(0,1000),original_path:r.original_path,deletion_evidence:r.deletion_evidence||null,purge_pending:!!r.purge_pending,...(profile.localResourceTrash===false?{action_unavailable:'Local file Restore/Purge is not yet verified for this storage profile.'}:{})});
  }
  items.sort((a,b)=>b.deleted_at.localeCompare(a.deleted_at)||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));
  restored.sort((a,b)=>b.restored_at.localeCompare(a.restored_at)||a.id.localeCompare(b.id));return {items,restored,local,invalid};
 }
 function epoch(manifest,ledger){if(typeof manifest?.created_at!=='string'||!manifest.created_at||typeof ledger?.created_at!=='string'||!ledger.created_at)throw Error('Workspace epoch could not be verified.');return JSON.stringify([manifest.created_at,ledger.created_at]);}
 async function read(V,profile,dir,account){
  const reg=await V.registeredWorkspace(dir,account);if(!reg)return {prefix:null,epoch:null,ledgerCreatedAt:null,items:[],restored:[],local:[],invalid:0};
  const ledger=await V.readJson(dir,V.workspaceIndexPath(reg.prefix));
  const manifest=await V.readJson(dir,root.CAEVaultLayout.workspaceManifest(reg.prefix));
  const resources=await V.readIndex(dir,reg.prefix,account);
  return {prefix:reg.prefix,epoch:epoch(manifest,ledger),ledgerCreatedAt:ledger.created_at,...project(V,profile,account,reg.prefix,ledger,resources)};
 }
 const api=Object.freeze({project,read,evidence,restoredEvidence,token,marker,epoch});
 root.CAELocalTrashIndex=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
