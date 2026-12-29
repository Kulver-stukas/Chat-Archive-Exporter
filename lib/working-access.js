/* Browser-only v3 directory admission. Retain the physical identity key
 * and lock namespace. No selected-directory, workspace index or file writer. */
(function(root){
 'use strict';
 const defaultStorage=root.ChatArchiveStorageProfile;
 const writers=new Map();
 function create(storage){
  const localAccountKey=account=>storage===defaultStorage?account:JSON.stringify([storage.providerId,account]);
  const assertAllowed=()=>{throw Error('Only a verified v3 artifact root is supported.');};
  const DB_NAME = 'cae-vault-handles';
  const DB_STORE = 'settings';
  function validPath(path) {
    if (typeof path !== 'string' || path.length > 2000 || path.includes('\\')) return false;
    const parts = path.split('/');
    return ((parts.length>=3&&parts[0]===storage.folderName)||(parts.length>=2&&parts[0]==='.cae')) && parts.every(p =>
      p && p !== '.' && p !== '..' && p.length <= 255 &&
      !/[\\/:*?"<>|\x00-\x1f]/.test(p) && !/[. ]$/.test(p) &&
      !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p));
  }
  function ensurePath(path) {
    if (!validPath(path)) throw new Error('Unsafe Vault path.');
    return path.split('/');
  }
  const isMissing = e => e?.name === 'NotFoundError';
  async function parentDirectory(rootHandle, path, create = false) {
    const parts = ensurePath(path);
    let dir = rootHandle;
    for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create });
    return { dir, filename: parts.at(-1) };
  }
  function deadline(promise,ms,label='Browser operation') {
    let timer;
    return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Object.assign(Error(label+' timed out.'),{name:'TimeoutError',code:'TIMEOUT'})),ms);
    })]).finally(()=>clearTimeout(timer));
  }
  function openDB() {
    if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable.'));
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE); };
      let abandoned=false;
      const timer=setTimeout(()=>{abandoned=true;reject(Object.assign(Error('Vault IndexedDB open timed out.'),{name:'TimeoutError',code:'TIMEOUT'}));},5000);
      req.onblocked=()=>{clearTimeout(timer);abandoned=true;reject(Object.assign(new Error('Vault directory database is blocked. Close obsolete extension pages and retry.'),{name:'BlockedError',code:'IDB_BLOCKED'}));};
      req.onsuccess = () => {clearTimeout(timer);if(abandoned){req.result.close();return;}req.result.onversionchange=()=>req.result.close();resolve(req.result);};
      req.onerror = () => {clearTimeout(timer);reject(req.error || new Error('Could not open Vault directory settings.'));};
    });
  }
  async function transact(mode, work) {
    const db = await openDB();
    try {
      const pending=new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, mode);
        let value;
        const req = work(tx.objectStore(DB_STORE));
        req.onsuccess = () => { value = req.result; };
        req.onerror = () => reject(req.error || new Error('Vault directory settings read/write failed.'));
        tx.oncomplete = () => resolve(value);
        tx.onerror = () => reject(tx.error || new Error('Vault directory settings transaction failed.'));
        tx.onabort = () => reject(tx.error || new Error('Vault directory settings transaction aborted.'));
      });
      return await (mode==='readonly'?deadline(pending,5000,'Vault IndexedDB read'):pending);
    } finally { db.close(); }
  }
  const ROOT_IDS='cae.vault-root-identities.v1';
  async function rootIdentity(dir){
    if(!dir||typeof dir.isSameEntry!=='function'||typeof indexedDB==='undefined'||!root.navigator?.locks)return null;
    try{return await root.navigator.locks.request('cae-vault-root-identities',{mode:'exclusive'},async()=>{
      const saved=await transact('readonly',s=>s.get(ROOT_IDS)),rows=saved===undefined||saved===null?[]:saved;
      if(!Array.isArray(rows)||rows.length>256||rows.some(r=>!r||!validUUID(r.key)||typeof r.handle?.isSameEntry!=='function')||new Set(rows.map(r=>r.key)).size!==rows.length)return null;
      let key=null;const until=Date.now()+5000;
      for(const row of rows){const remaining=until-Date.now();if(remaining<=0)return null;const same=await deadline(dir.isSameEntry(row.handle),remaining,'Vault root identity');if(typeof same!=='boolean')return null;if(same){if(key!==null)return null;key=row.key;}}
      if(key)return key;
      if(rows.length>=256)return null;
      key=root.crypto.randomUUID();if(!validUUID(key))return null;
      await transact('readwrite',s=>s.put([...rows,{key,handle:dir}],ROOT_IDS));
      return key;
    });}catch{return null;} // conservative global exclusive fallback
  }
  const Coordinator=root.CAEWriterCoordinator||(typeof require==='function'?require('./writer-coordinator.js'):null);
  if(!Coordinator)throw Error('Common Writer Coordinator unavailable.');
  const coordinator=Coordinator.create({storage,registrationClaimDir:defaultStorage.claimDir,parentDirectory,isMissing,deadline,assertAllowed,localAccountKey,rootIdentity});
  const {acquireLock, acquireVaultGuard, acquireMaintenanceGuard, inspectMaintenanceClaims, clearMaintenanceClaims, inspectWriterClaims, writerClaimSummary, writerDiagnostics, writerStage, TRACE_SETTING, clearWriterClaims, INSTALL_KEY, CLAIM_DIR, guardError, validUUID, traceWord, traceEvent, checkSharedGuard, withRegistrationGuard}=coordinator;
  async function withArtifactGuard(rootHandle,account,verify,fn,artifactRoot){
    if(typeof verify!=='function'||typeof fn!=='function'||!storage.validAccount(account))
      throw guardError('VAULT_GUARD_UNAVAILABLE','Verified artifact root and workspace required.');
    await verify();
    const unlock=await acquireLock(true,{rootHandle,maintenance:true});
    if(!unlock)throw guardError('VAULT_BUSY','A local Vault writer is still active.');
    let release;
    try{
      await verify();
      release=await acquireMaintenanceGuard(rootHandle,unlock,{workspaceId:account,artifactRoot,verify});
      const guard=coordinator.currentGuard(unlock);
      const check=async()=>{await verify();await checkSharedGuard(rootHandle,guard,account);};
      await check();return await fn(check);
    }finally{try{await release?.();}finally{await unlock();}}
  }
  async function verifySameDirectory(previous,replacement){
    if(!previous||!replacement||typeof replacement.isSameEntry!=='function')throw Error('Cannot verify the original Vault. Stop active jobs before changing folders.');
    if(!(await deadline(replacement.isSameEntry(previous),5000,'Vault identity check')))
      throw Error('Choose exactly the original Vault folder. Active jobs and monitoring were not changed.');
    return true;
  }
  // Keep permission state distinct from filesystem/IndexedDB errors. Never
  // request permission here: callers can use this from a passive/background check.
  const permissionPending=new WeakMap();
  async function permissionState(handle) {
    if (!handle) return {state: 'no_handle'};
    if (typeof handle.queryPermission !== 'function') return {state: 'unsupported'};
    try {
      let entry=permissionPending.get(handle);
      if(!entry){
        // A deadline does not cancel the underlying browser request. Keep the
        // same result until the raw query settles instead of spawning more.
        const raw=Promise.resolve().then(()=>handle.queryPermission({mode:'readwrite'}));
        entry={bounded:deadline(raw,4000,'Vault queryPermission')};
        permissionPending.set(handle,entry);
        const clear=()=>{if(permissionPending.get(handle)===entry)permissionPending.delete(handle);};
        raw.then(clear,clear);
      }
      const state=await entry.bounded;
      return ['granted', 'prompt', 'denied'].includes(state)
        ? {state} : {state: 'error', errorName: 'InvalidPermissionState'};
    } catch (error) {
      return {state: 'error', errorName: String(error?.name || 'Error').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 60) || 'Error'};
    }
  }
  async function hasPermission(handle, ask = false) {
    const result = await permissionState(handle);
    if (result.state === 'granted') return true;
    if (!ask) return false;
    if (result.state === 'error' || result.state === 'unsupported') {
      const error = new Error('Vault permission check failed: ' + (result.errorName || result.state));
      error.name = result.errorName || 'NotSupportedError';
      throw error;
    }
    if (!handle || typeof handle.requestPermission !== 'function') return false;
    // Only explicit UI actions pass ask=true. No synthetic clicks or automatic
    // permission prompts from focus changes, timers, worker or offscreen.
    return (await handle.requestPermission({mode: 'readwrite'})) === 'granted';
  }

  return Object.freeze({storage,validPath,parentDirectory,deadline,permissionState,hasPermission,verifySameDirectory,
   physicalRootIdentity:rootIdentity,withArtifactGuard,acquireLock,inspectMaintenanceClaims,
   clearMaintenanceClaims,INSTALL_KEY,TRACE_SETTING,registeredWriter});
 }
 function registeredWriter(profile){
  if(!profile || (profile!==defaultStorage && root.CAEProviderStorageProfiles?.[profile.providerId]?.profile!==profile))
   throw Error('Unregistered provider.');
  if(!writers.has(profile))writers.set(profile,create(profile));
  return writers.get(profile);
 }
 root.ChatArchiveVault=registeredWriter(defaultStorage);
})(globalThis);
