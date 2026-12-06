/* Common directory access. No provider endpoints, UI elements or job policy.
 * A remembered root is a candidate, never an implicit workspace binding. */
(function(root){'use strict';
 const fail=(message,code)=>Object.assign(Error(message),{code});
 async function lookup(writer,account,{candidate=true}={}){
  const dir=await writer.restoreWorkspaceDirectory(account);
  const selected=dir|| (candidate?await writer.restoreDirectory():null);
  return {dir:dir||null,candidate:selected||null,permission:dir?await writer.permissionState(dir):{state:'no_handle'}};
 }
 // Call directly from a user gesture. Do not await a network/permission query
 // before invoking requestPermission, and never call this from a passive probe.
 async function grant(writer,dir){
  if(!dir)throw fail('Choose a Vault first.','VAULT_PERMISSION_REQUIRED');
  const ok=typeof dir.requestPermission==='function'?(await dir.requestPermission({mode:'readwrite'}))==='granted':await writer.hasPermission(dir,true);
  if(!ok)throw fail('Vault write permission was not granted.','VAULT_PERMISSION_REQUIRED');
  return true;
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
 async function refreshPinned(writer,store,id,dir){
  const old=await store.directory(id);if(!old||!dir)throw fail('Original Vault binding unavailable.','VAULT_STALE');
  try{await writer.verifySameDirectory(old,dir);}catch(e){throw fail(e.message,'VAULT_STALE');}
  const p=await writer.permissionState(dir);if(p.state!=='granted')throw fail('Original Vault permission required.','VAULT_PERMISSION_REQUIRED');
  await store.bind(id,dir);
 }
 const permissionFailure=code=>['VAULT_PERMISSION_REQUIRED','VAULT_STALE','VAULT_ACCESS_REQUIRED'].includes(code);
 root.CAEVaultAccess=Object.freeze({lookup,grant,persist,refreshPinned,permissionFailure});
 if(typeof module!=='undefined'&&module.exports)module.exports=root.CAEVaultAccess;
})(globalThis);
