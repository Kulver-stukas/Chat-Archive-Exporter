/* Workspace-bound handle holder / bounded Blob access probe.
 * The worker remains the only background writer. Keeping handles alive is an
 * experiment in permission lifetime, NOT a promise or a permission bypass.
 * No timers, permission requests, network calls or captured chat/file bodies.
 */
(() => {
  'use strict';
  const retained = new Map();
  const instance = (globalThis.crypto?.randomUUID?.() || String(Date.now()));
  let serial = Promise.resolve();
  const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{3,120}$/.test(id);
  const safeName = e => String(e?.name || 'Error').replace(/[^a-zA-Z0-9_]/g, '').slice(0,60) || 'Error';

  function writer(provider){
    if(provider==='chatgpt')return ChatArchiveVault; // existing storage identity
    const profile=globalThis.CAEProviderStorageProfiles?.[provider];if(!profile)throw new TypeError('Unknown Vault provider.');return profile.writer();
  }
  function validScope(provider,account){return validId(account)&&(writer(provider).storage?.validAccount?.(account)??true);}
// @historical-begin
  const key=(p,a)=>JSON.stringify([p,a]);
  async function check(accountId, refresh = false, provider='chatgpt') {
    if (!validScope(provider,accountId)) throw new TypeError('Invalid workspace ID.');
    const V=writer(provider),scope=key(provider,accountId);
    let entry = retained.get(scope);
    if (!entry || refresh) {
      // Hold the old handle until a replacement has been loaded successfully.
      let dir;
      try { dir = await V.restoreWorkspaceDirectory(accountId); }
      catch (error) {
        return {accountId, available:false, permission:'error', errorName:safeName(error),
          stage:'restore', retained:!!entry, holderInstance:instance, retainedCount:retained.size};
      }
      if (!dir) {
        retained.delete(scope);
        return {accountId, available:false, permission:'no_handle', retained:false,
          holderInstance:instance, retainedCount:retained.size};
      }
      if (!entry && retained.size >= 100) throw new Error('Too many retained Vault bindings.');
      entry = {dir, retainedAt:new Date().toISOString(), indexProbed:false};
      retained.set(scope, entry);
    }
    const result = await V.permissionState(entry.dir);
    const previous = entry.permission;
    entry.permission = result.state;
    const out = {accountId, available:result.state==='granted', permission:result.state,
      retained:true, retainedAt:entry.retainedAt, checkedAt:new Date().toISOString(),
      holderInstance:instance, retainedCount:retained.size, errorName:result.errorName || null};
    if (result.state === 'granted' && (!entry.indexProbed || refresh || previous !== 'granted')) {
      try {
        const within=(p)=>V.deadline?V.deadline(p,4000,'Offscreen index probe'):p;
        const reg = await within(V.registeredWorkspace(entry.dir,accountId));
        const item = reg ? await within(V.lookupFile(entry.dir,V.workspaceIndexPath(reg.prefix))) : null;
        entry.hasIndex = !!item;
        if (item) {
          const file = await within(item.handle.getFile());
          // A real, bounded Blob read. Do not retain Blob/index contents in RAM.
          await within(file.slice(0,32).arrayBuffer());
        }
        entry.indexProbed = true;
        entry.indexError = null;
      } catch (error) {
        entry.indexProbed = false;
        entry.indexError = safeName(error);
      }
    }
    out.hasIndex = entry.hasIndex ?? null;
    out.indexError = result.state==='granted' ? (entry.indexError || null) : null;
    if (out.indexError) out.available = false;
    return out;
  }
// @historical-end

  async function handle(msg) {
    const provider=msg.provider??'chatgpt';writer(provider);
    // A v3 holder only samples the enrolled handle. It cannot open a v2 index.
    if(msg.type==='CAE_VAULT_CONTEXT_CHECK'&&Object.hasOwn(msg,'monitorHandle')){
      if(!validScope(provider,msg.accountId))throw new TypeError('Invalid workspace ID.');
      const scope=JSON.stringify([provider,msg.accountId,msg.lane==='catalog'?'working-catalog-v3':'working-v3']);
      const store=globalThis.ChatArchiveManualStore,h=msg.monitorHandle;
      if(h===null){retained.delete(scope);return {permission:'released',retained:false,retainedCount:retained.size};}
      // A worker prompt is not a release command. Observe the existing
      // holder without granting access, creating a holder or rebinding it.
      const prior=retained.get(scope);
      if(msg.probeOnly===true){
        if(!prior||prior.handle!==h)return {permission:'no_handle',retained:false,holderInstance:instance};
        const observed=await writer(provider).permissionState(prior.dir);
        return {permission:observed.state,retained:true,holderInstance:instance,retainedCount:retained.size};
      }
      if(!store.validId(h)||(!prior&&retained.size>=100))throw Error('Invalid monitor handle.');
      const dir=await store.directory(h);
      if(dir?.kind!=='directory')return {permission:'no_handle',retained:false};
      const result=await writer(provider).permissionState(dir);
      if(result.state==='granted')retained.set(scope,{dir,handle:h});
      else retained.delete(scope);
      return {permission:result.state,retained:retained.has(scope),holderInstance:instance,retainedCount:retained.size};
    }
// @historical-begin
    if (msg.type === 'CAE_VAULT_CONTEXT_CHECK') return check(msg.accountId, !!msg.refresh,provider);
    if (msg.type === 'CAE_VAULT_CONTEXT_RELEASE') {
      if (!validScope(provider,msg.accountId)) throw new TypeError('Invalid workspace ID.');
      retained.delete(key(provider,msg.accountId));
      return {released:true, retainedCount:retained.size};
    }
    if (msg.type === 'CAE_VAULT_CONTEXT_RECONCILE') {
      if (!Array.isArray(msg.accountIds) || msg.accountIds.length>100 || !msg.accountIds.every(id=>validScope(provider,id)))
        throw new TypeError('Invalid enabled workspace list.');
      const ids = new Set(msg.accountIds);
      for (const scope of retained.keys()){const [p,a,kind]=JSON.parse(scope);if(!kind&&p===provider&&!ids.has(a))retained.delete(scope); }
      const results=[];
      for (const id of ids) results.push(await check(id,false,provider));
      return {results, holderInstance:instance, retainedCount:retained.size};
    }
// @historical-end
    throw new TypeError('Unknown Vault context message.');
  }
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.target !== 'cae-vault-context' || sender.id !== chrome.runtime.id || sender.tab ||
        !['CAE_VAULT_CONTEXT_CHECK','CAE_VAULT_CONTEXT_RELEASE','CAE_VAULT_CONTEXT_RECONCILE'].includes(msg.type)) return false;
    const run=serial.catch(()=>{}).then(()=>handle(msg));
    serial=run.catch(()=>{});
    run.then(result=>sendResponse({ok:true,result}),error=>sendResponse({ok:false,
      error:'Vault context operation failed.', errorName:safeName(error)}));
    return true;
  });
})();
