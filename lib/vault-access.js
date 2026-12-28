/* Common directory access. No provider endpoints, UI elements or job policy.
 * A remembered root is a candidate, never an implicit workspace binding. */
(function(root){'use strict';
 const fail=(message,code)=>Object.assign(Error(message),{code});
 async function lookup(writer,account,{candidate=true}={}){
  const dir=await writer.restoreWorkspaceDirectory(account);
  const selected=dir|| (candidate?await writer.restoreDirectory():null);
  return {dir:dir||null,candidate:selected||null,permission:dir?await writer.permissionState(dir):{state:'no_handle'}};
 }
 // Re-read the durable workspace binding in each UI context after a handoff.
 // Retain the current object only if it is the exact same entry AND a fresh
 // permission probe agrees. Never promote a candidate or request permission.
 async function refreshLookup(writer,account,current,options){
  const v=await lookup(writer,account,options);
  if(!v.dir||!current||current===v.dir)return v;
  if(await compareRoot(writer,current,v.dir)==='same'){
   const old=await writer.permissionState(current);
   if(old.state===v.permission.state&&(old.errorName||null)===(v.permission.errorName||null))return {...v,dir:current,candidate:current};
  }
  return v;
 }
 // Call directly from a user gesture. Do not await a network/permission query
 // before invoking requestPermission, and never call this from a passive probe.
 async function grant(writer,dir){
  if(!dir)throw fail('Choose a Vault first.','VAULT_PERMISSION_REQUIRED');
  const ok=typeof dir.requestPermission==='function'?(await dir.requestPermission({mode:'readwrite'}))==='granted':await writer.hasPermission(dir,true);
  if(!ok)throw fail('Vault write permission was not granted.','VAULT_PERMISSION_REQUIRED');
  return true;
 }
 // v3 shares browser permission and identity rules with ordinary Vault access.
 // Scope the lookup to one verified record. No last-used or v2 candidate.
 function workingAccess(store,provider){
  const permission=dir=>dir.queryPermission({mode:'readwrite'});
  const adapter={
   permissionState:async dir=>({state:await permission(dir)}),
   hasPermission:async()=>false
  };
  const sameDir=async(a,b)=>!!a&&!!b&&(a===b||await compareRoot(adapter,b,a)==='same');
  async function inspect(account,current){
   if(!account||!provider)throw fail('Verify the workspace first.','VAULT_STALE');
   const saved=await store.workingFolders(provider,account);
   const writer={...adapter,restoreWorkspaceDirectory:async()=>saved?.rootId?saved.dir:null};
   const v=await refreshLookup(writer,account,current,{candidate:false});
   return {...v,rootId:saved?.rootId};
  }
  async function verify(account,expected){
   const v=await inspect(account);
   if(!expected?.rootId||expected.rootId!==v.rootId||!await sameDir(expected.dir,v.dir))
    throw fail('Saved v3 binding changed. Review the folder again.','VAULT_STALE');
   if(v.permission.state!=='granted'||(expected.dir!==v.dir&&await permission(expected.dir)!=='granted'))
    throw fail('Reconnect the saved v3 folder.','VAULT_PERMISSION_REQUIRED');
  }
  return Object.freeze({inspect,permission,verify,sameDir,grant:dir=>grant(adapter,dir)});
 }
 async function persist(writer,account,dir,{check=()=>{},original=null,locked=false}={}){
  check();if(!dir)throw fail('Choose a Vault first.','VAULT_PERMISSION_REQUIRED');
  if(original)await writer.verifySameDirectory(original,dir);
  const p=await writer.permissionState(dir);if(p.state!=='granted')throw fail('Vault write access could not be verified.','VAULT_PERMISSION_REQUIRED');
  const release=locked?await writer.acquireLock(true):null;
  if(locked&&!release)throw fail('A local writer is still active. Retry after its current operation.','VAULT_BUSY');
  try{
   if(original){const bound=await writer.restoreWorkspaceDirectory(account);if(!bound)throw fail('Original Vault binding unavailable.','VAULT_STALE');await writer.verifySameDirectory(bound,dir);}
   check();await writer.rememberWorkspaceDirectory(account,dir);await writer.rememberDirectory(dir);check();
  }finally{await release?.();}
 }
 async function bindingAdmission(fn){
  if(!root.navigator?.locks)throw fail('Vault binding admission lock unavailable.','VAULT_BUSY');
  return root.navigator.locks.request('cae-vault-binding-admission',{mode:'exclusive',ifAvailable:true},async lock=>{
   if(!lock)throw fail('Another Vault connection or job acceptance is in progress. Retry.','VAULT_BUSY');return fn();
  });
 }
 // Status normalization is shared by the two service implementations. A paused
 // discovery queue or retained capture is not an active writer. Pinned jobs and
 // unknown status still fail closed. The writer/admission locks are mandatory.
 function bindingStatus({monitor,manual,library,trash,manualFormat='legacy'}={}){
  const blockers=[];if(typeof monitor?.enabled!=='boolean'||!Array.isArray(trash))blockers.push('STATUS_UNVERIFIED');
  if(monitor?.enabled===true)blockers.push('CHAT_MONITOR_ENABLED');
  if(monitor?.activeWriter===true)blockers.push('CHAT_WRITER_DRAINING');
  if(monitor?.migrationHeld)blockers.push('MIGRATION_ACTIVE');
  const active=j=>!!j&&(j.active===true||j.active!==false&&['queued','running','waiting','paused','retry_wait','storage_error','permission_required','authorization_required'].includes(j.status));
  if(active(manual)&&(manualFormat==='snapshot'||manual.destination!=='download'))blockers.push('VAULT_JOB_PINNED');
  if(library?.enabled===true)blockers.push('FILE_MONITOR_ENABLED');
  if(library?.bindingPinned||active(library?.job))blockers.push('FILE_JOB_PINNED');
  if(trash?.some?.(j=>j.active))blockers.push('TRASH_JOB_PINNED');
  const pending=monitor?.buffer?.pending??null,conflicts=monitor?.buffer?.conflicts??null,queued=Array.isArray(monitor?.queue)?monitor.queue.length:monitor?.queue??null;
  return {schema:'cae.vault-binding-status.v1',allowed:!blockers.length,blockers,retained:{queued,pending,conflicts,pauseReceipt:monitor?.pauseReceiptPending===true},retainOriginal:monitor?.pendingWrites===true||pending>0||conflicts>0||monitor?.pauseReceiptPending===true};
 }
 function requireIdle(state){if(!state||state.schema!=='cae.vault-binding-status.v1'||!state.allowed)throw fail('Vault connection blocked: '+(state?.blockers?.join(', ')||'STATUS_UNVERIFIED')+'. Pause or finish the listed operations.','VAULT_BINDING_PINNED');return state;}
 async function changeBinding(writer,account,expected,next,{check=()=>{},assertIdle,admit=bindingAdmission}={}){
  check();if(typeof assertIdle!=='function'||!expected&&!next)throw fail('A verified idle Workspace is required.','VAULT_STALE');
  return admit(async()=>{
   const release=await writer.acquireLock(true);if(!release)throw fail('A local Vault writer is still active. Retry.','VAULT_BUSY');
   try{
    const idle=await assertIdle();check();
    const bound=await writer.restoreWorkspaceDirectory(account);
    if(expected)await writer.verifySameDirectory(expected,bound);else if(bound)throw fail('Vault binding changed during selection.','VAULT_STALE');
    if(next&&(await writer.permissionState(next)).state!=='granted')throw fail('Vault write access could not be verified.','VAULT_PERMISSION_REQUIRED');
    check();
    // Retained checkpoints have their own durable pin. A binding change must
    // never create one from the live candidate (especially legacy unpinned work).
    check();await writer.rememberWorkspaceDirectory(account,next);
    if(next)await writer.rememberDirectory(next).catch(()=>{}); // remembered candidate is not binding authority
   }finally{await release();}
  });
 }
 async function disconnect(writer,account,dir,options={}){if(!dir)throw fail('No Vault bound.','VAULT_STALE');return changeBinding(writer,account,dir,null,options);}
 async function refreshPinned(writer,store,id,dir){
  const old=await store.directory(id);if(!old||!dir)throw fail('Original Vault binding unavailable.','VAULT_STALE');
  try{await writer.verifySameDirectory(old,dir);}catch(e){throw fail(e.message,'VAULT_STALE');}
  const p=await writer.permissionState(dir);if(p.state!=='granted')throw fail('Original Vault permission required.','VAULT_PERMISSION_REQUIRED');
  await store.bind(id,dir);
 }
 // A stale job status must not turn a granted handle into a mandatory picker.
 function reconnectAction({dir=null,candidate=null,permission='unknown'}={}){
  if(!dir&&!candidate||permission==='unsupported')return 'pick';
  return dir&&permission==='granted'?'repair':'grant';
 }
 async function boundGranted(writer,account,expected=null){
  const dir=await writer.restoreWorkspaceDirectory(account);
  if(!dir)throw fail('Original Vault binding unavailable.','VAULT_STALE');
  if(expected)try{await writer.verifySameDirectory(expected,dir);}catch{throw fail('Original Vault directory could not be verified.','VAULT_STALE');}
  if((await writer.permissionState(dir)).state!=='granted')throw fail('Confirm Vault write access in this context.','VAULT_PERMISSION_REQUIRED');
  return dir;
 }
 async function compareRoot(writer,source,dir){
  if(!source||!dir||typeof dir.isSameEntry!=='function')return 'unknown';
  try{
   const p=dir.isSameEntry(source),same=await (writer.deadline?writer.deadline(p,5000,'Vault identity check'):p);
   return same===true?'same':same===false?'different':'unknown';
  }catch{return 'unknown';}
 }
 // Read-only relationship of a persisted checkpoint to the live workspace binding.
 // Folder labels are diagnostic only. Never request access or mutate a pin.
 async function rootRelation(writer,account,pinned,hasCheckpoint=true){
  if(!hasCheckpoint)return {state:'none',rootName:null};
  try{
   const bound=await writer.restoreWorkspaceDirectory(account);
   const rootName=pinned?.name||null;
   if(!bound)return {state:'unbound',rootName};
   if(!pinned)return {state:'unknown',rootName,reason:'checkpoint_pin_missing'};
   const match=await compareRoot(writer,pinned,bound);
   return {state:match==='same'?'current':match==='different'?'parked':'unknown',rootName,...(match==='unknown'?{reason:'comparison_unverified'}:{})};
  }catch{return {state:'unknown',rootName:null,reason:'binding_read_failed'};}
 }
 // Only verified existing bindings are candidates. Never copy a handle into a
 // new workspace, request permission, or use a directory name as identity.
 async function recoverRelated({source,sourceDir,peers,identify,writerFor,recover,record=async()=>{},limit=6}){
  const key=o=>JSON.stringify([o.provider,o.account]),seen=new Set([key(source)]),results=[];
  const report=async(o,stage)=>{try{await record(o,stage);}catch{}};
  const until=Date.now()+20000;
  for(const peer of peers.slice(0,Math.max(0,Math.min(6,limit)))){
   if(Date.now()>until){await report(source,'peer_admission_budget');break;}
   let target;
   try{target=await identify(peer);}catch{await report(source,'peer_scope_unverified');continue;}
   if(!target||seen.has(key(target)))continue;
   seen.add(key(target));
   const V=writerFor(target.provider,target.account);
   if(!V)continue;
   try{await boundGranted(writerFor(source.provider,source.account),source.account,sourceDir);}
   catch{await report(source,'source_binding_changed');break;}
   let stage='peer_binding_error';
   try{
    const dir=await V.restoreWorkspaceDirectory(target.account);
    if(!dir)stage='peer_no_binding';
    else{
     const same=await compareRoot(V,sourceDir,dir);
     stage=same==='different'?'peer_different_root':'peer_entry_unverified';
     if(same==='same'){
      const permission=(await V.permissionState(dir)).state;
      stage=permission==='prompt'?'peer_permission_required':permission==='denied'?'peer_permission_denied':'peer_permission_unverified';
      if(permission==='granted'){
       stage='peer_recovery_failed';
       const r=await recover(target,sourceDir);
       stage=r?.failures?.length?'peer_recovery_incomplete':'peer_recovery_verified';
      }
     }
    }
   }catch{}
   results.push({provider:target.provider,stage});
   await report(target,stage);
  }
  return results;
 }
 // A paused monitor retains its last failure for diagnostics. Only a
 // running policy, a pending activation or an unfinished job needs repair.
 function needsBackgroundRepair(monitor,job,library){
  const pending=j=>j?.active===true||['queued','running','waiting','paused','permission_required'].includes(j?.status);
  const live=monitor?.enabled===true&&!monitor.unified;
  return !!(live&&(permissionFailure(monitor.lastCode)||monitor.access&&monitor.access.worker!=='granted')||
   pending(job)&&permissionFailure(job.lastCode)||
   (library?.enabled||library?.enableAfter||pending(library?.job))&&permissionFailure(library?.job?.lastCode));
 }
 const permissionFailure=code=>['VAULT_PERMISSION_REQUIRED','VAULT_STALE','VAULT_ACCESS_REQUIRED'].includes(code);
 function providerWriter(provider,account){
  const job=root.CAEProviderJobProfiles?.[provider];
  if(!job||job.descriptor.id!==provider||account!==undefined&&!job.storage().validAccount(account))throw Error('Provider storage unavailable.');
  return job.writer();
 }
 async function verifyBound(provider,account,dir,write=true){
  const writer=providerWriter(provider,account);
  if(!dir||!root.CAEProviderJobProfiles[provider].storage().validAccount(account)||!await writer.hasPermission(dir,write))throw Error('Reconnect the original Vault with the required access.');
  const current=await writer.restoreWorkspaceDirectory(account);
  if(!current)throw Error('Workspace Vault binding unavailable.');
  await writer.verifySameDirectory(current,dir);
 }
 // RETIRE IN C (R08). The v2 commands keep their existing disk barriers.
 // A review belongs to one view, epoch and durable binding. Consume before I/O.
 const issued=new WeakMap();
 async function maintenance(action,{writer:V,provider,binding,check,review,confirmed,progress,notify,move}){
  const {dir,account,context}=binding||{};
  if(!dir||context==null||typeof check!=='function'||!provider||V?.storage?.providerId!==provider||!V.storage.validAccount(account))
   throw Error('Verified maintenance scope required.');
  const validate=async()=>{
   await check();
   await V.verifySameDirectory(dir,await V.restoreWorkspaceDirectory(account));
   await check();
  };
  const inspect=async(next,read)=>{
   await validate();
   const value=await read();
   await validate();
   issued.set(value,{next,V,dir,account,context});
   return value;
  };
  async function apply(write){
   const r=issued.get(review);
   issued.delete(review);
   if(confirmed!==true||r?.next!==action||r.V!==V||r.dir!==dir||r.account!==account||r.context!==context)
    throw Error('Review and confirm again in the same Workspace.');
   await validate();
   return write();
  }
  async function guarded(run,prefix){
   await validate();
   const lock=await V.acquireLock(true,{rootHandle:dir,workspaceId:account});
   if(!lock)throw Error('Writer busy. Retry later.');
   let release;
   try{
    await validate();
    release=await V.acquireVaultGuard(dir,lock,{workspaceId:account,operation:'manual_export',trigger:'recovery'});
    await validate();
    const reg=await V.registeredWorkspace(dir,account);
    if(!reg?.prefix||prefix!==undefined&&reg.prefix!==prefix)throw Error('Verify Vault registration again.');
    const store=await V.openStore(dir,{requireGuard:true,guardToken:lock});
    await store.useWorkspace(reg.prefix,account,provider==='claude'?{account_id:account}:undefined);
    await validate();
    return await run(store);
   }finally{try{await release?.();}finally{await lock();}}
  }
  switch(action){
   case 'reviewWriter':return inspect('clearWriter',()=>V.inspectWriterClaims(dir,account));
   case 'clearWriter':return apply(()=>V.clearWriterClaims(dir,review,true,account,validate));
   case 'reviewLocks':return inspect('clearLocks',()=>V.inspectMaintenanceClaims(dir));
   case 'clearLocks':return apply(()=>V.clearMaintenanceClaims(dir,review,true,validate));
   case 'plan':return inspect('repair',()=>root.ChatArchiveVaultMaintenance.build(dir,account,{check,progress}));
   case 'repair':return apply(()=>root.ChatArchiveVaultMaintenance.run(dir,account,review,{check:validate,progress}));
   case 'receipts':return guarded(store=>root.CAEUIState.reviewReceiptBatches(
    ()=>store.reconcileVerifiedReceipts(),{check:validate,notify}));
   case 'move':{
    const {complete,prefix,id,record,response}=move||{};
    if(confirmed!==true||complete!==true||!prefix||!record||!id||response?.id!==id||
       !['deleted','unavailable'].includes(response.state))throw Error('Review the exact missing chat again.');
    const evidence=response.state==='deleted'?'provider_flag':'user_confirmed';
    return guarded(store=>store.trashChat(id,record,{at:new Date().toISOString(),evidence}),prefix);
   }
   default:throw Error('Unknown maintenance command.');
  }
 }
 root.CAEVaultAccess=Object.freeze({workingAccess,maintenance,providerWriter,verifyBound,lookup,refreshLookup,grant,persist,bindingAdmission,bindingStatus,requireIdle,changeBinding,disconnect,refreshPinned,needsBackgroundRepair,permissionFailure,reconnectAction,boundGranted,compareRoot,rootRelation,recoverRelated});
 if(typeof module!=='undefined'&&module.exports)module.exports=root.CAEVaultAccess;
})(globalThis);
