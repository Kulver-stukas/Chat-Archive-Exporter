/* Pure version-independent Storage/Writer vocabulary. Value validation is
 * not permission, physical root verification, lock admission or a receipt. */
(function(root){'use strict';
 const SCHEMA='cae.storage-writer.v1';
 const scopes=Object.freeze(['workspace','registry','maintenance']);
 const operations=Object.freeze(['archive','catalog','configuration','preferences','activity','lifecycle','repair','registration','maintenance','migration']);
 const records=Object.freeze(['conversation','resource','container','catalog','configuration','preferences','activity','registry','transaction']);
 const statuses=Object.freeze(['admitted','committed','unchanged','recovered','waiting','action_required','rejected','conflict','cancelled','unknown']);
 const reasons=Object.freeze(['none','local_contention','writer_contention','writer_busy_unscoped','claim_review','permission_required','binding_changed','precondition_failed','resource_limit','invalid_packet','integrity_review','guard_unavailable','guard_release','cancelled','unknown']);
 const id=(v,max=200)=>typeof v==='string'&&v.length>0&&v.length<=max&&/^[A-Za-z0-9:_-]+$/.test(v);
 const fail=message=>Object.assign(Error(message),{code:'INVALID_STORAGE_CONTRACT'});
 // rootKey must be issued by a trusted Storage implementation after
 // verifying physical identity, not calculated from a folder name or label.
 function scope(v){
  if(!v||!scopes.includes(v.kind)||!id(v.rootKey))throw fail('Verified root key required.');
  if(v.kind==='workspace'){
   if(typeof v.provider!=='string'||!/^[a-z][a-z0-9_-]{0,63}$/.test(v.provider)||!id(v.workspaceId))throw fail('Provider-qualified workspace required.');
   return Object.freeze({kind:v.kind,rootKey:v.rootKey,provider:v.provider,workspaceId:v.workspaceId});
  }
  if(v.provider!=null||v.workspaceId!=null)throw fail('Root scopes cannot carry workspace identity.');
  return Object.freeze({kind:v.kind,rootKey:v.rootKey});
 }
 const scopeKey=v=>{const s=scope(v);return JSON.stringify([s.kind,s.rootKey,s.provider??null,s.workspaceId??null]);};
 function intent(v){
  if(!v||!operations.includes(v.operation)||!id(v.operationId)||!Array.isArray(v.records)||v.records.length<1||v.records.length>10000)throw fail('Invalid mutation intent.');
  const s=scope(v.scope);
  if(s.kind==='registry'&&v.operation!=='registration'||s.kind==='maintenance'&&!['maintenance','migration','repair'].includes(v.operation)||s.kind==='workspace'&&['registration','maintenance','migration'].includes(v.operation))throw fail('Operation does not match scope.');
  const seen=new Set(),items=v.records.map(r=>{
   if(!r||!records.includes(r.kind)||!id(r.id,400)||!['create','update','remove'].includes(r.action)||!Object.hasOwn(r,'expectedRevision')||r.expectedRevision!==null&&!id(r.expectedRevision,400))throw fail('Invalid record intent or precondition.');
   if(r.action==='create'&&r.expectedRevision!==null||r.action!=='create'&&r.expectedRevision===null)throw fail('Explicit expected revision required.');
   if((s.kind==='registry')!==(r.kind==='registry')&&s.kind!=='maintenance')throw fail('Record is outside intended scope.');
   const key=JSON.stringify([r.kind,r.id]);if(seen.has(key))throw fail('Duplicate record intent.');seen.add(key);
   return Object.freeze({kind:r.kind,id:r.id,action:r.action,expectedRevision:r.expectedRevision});
  });
  return Object.freeze({schema:SCHEMA,scope:s,operation:v.operation,operationId:v.operationId,records:Object.freeze(items)});
 }
 function outcome(v){
  if(!v||!statuses.includes(v.status)||!reasons.includes(v.reason)||!id(v.operationId)||typeof v.pendingWrite!=='boolean'||typeof v.requiresAction!=='boolean'||v.retryAt!=null&&(!Number.isSafeInteger(v.retryAt)||v.retryAt<0))throw fail('Invalid writer outcome.');
  const s=scope(v.scope),commit=v.commit??null;
  if(['committed','recovered','unchanged'].includes(v.status)){
   if(!commit||!id(commit.transactionId)||!id(commit.revision,400)||commit.verified!==true||v.pendingWrite||v.requiresAction||v.reason!=='none')throw fail('Verified committed revision required.');
  }else if(commit!==null)throw fail('Noncommitted outcome cannot establish a commit.');
  if(v.status==='action_required'&&!v.requiresAction||['waiting','admitted','cancelled','unknown'].includes(v.status)&&v.requiresAction)throw fail('Inconsistent action state.');
  if(v.retryAt!=null&&v.status!=='waiting')throw fail('Retry deadline only valid for waiting.');
  if(v.reason==='writer_contention'&&(s.kind!=='workspace'||v.status!=='waiting'||!v.pendingWrite))throw fail('Scoped pending write required for writer contention.');
  return Object.freeze({schema:SCHEMA,scope:s,operationId:v.operationId,status:v.status,reason:v.reason,pendingWrite:v.pendingWrite,requiresAction:v.requiresAction,retryAt:v.retryAt??null,commit:commit?Object.freeze({transactionId:commit.transactionId,revision:commit.revision,verified:true}):null});
 }
 // Transitional observation only: VAULT_BUSY may refer to a global Web Lock.
 // Do not infer exact contention, owner death, committed state or an ATT/STOP.
 function legacyFailure(e){
  const codes={LIMIT:['RESOURCE_LIMIT','resource_limit'],RESOURCE_LIMIT:['RESOURCE_LIMIT','resource_limit'],VAULT_SCHEMA:['VAULT_SCHEMA','invalid_packet'],VAULT_BUSY:['VAULT_BUSY',e?.claimReview===true?'claim_review':'writer_busy_unscoped'],WAIT_PERMISSION:['WAIT_PERMISSION','permission_required'],VAULT_PERMISSION_REQUIRED:['VAULT_PERMISSION_REQUIRED','permission_required'],VAULT_STALE:['VAULT_STALE','precondition_failed'],VAULT_PATH:['VAULT_PATH','binding_changed'],VAULT_CONFLICT:['VAULT_CONFLICT','integrity_review'],VAULT_JOURNAL:['VAULT_JOURNAL','integrity_review'],VAULT_DISK_VERIFY:['VAULT_DISK_VERIFY','integrity_review'],VAULT_GUARD_UNAVAILABLE:['VAULT_GUARD_UNAVAILABLE','guard_unavailable'],VAULT_GUARD_RELEASE:['VAULT_GUARD_RELEASE','guard_release'],CANCELLED:['CANCELLED','cancelled']};
  const x=typeof e?.code==='string'&&Object.hasOwn(codes,e.code)?codes[e.code]:null;
  return x?Object.freeze({schema:SCHEMA,kind:'legacy_failure_observation',code:x[0],reason:x[1],exactContentionScope:null,commit:null,requiresAction:null}):null;
 }
 const api=Object.freeze({SCHEMA,scopes,operations,records,statuses,reasons,scope,scopeKey,intent,outcome,legacyFailure});
 root.CAEStorageWriterContract=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
