/* Installed command host. Only v3 schedulers and filtered manual jobs have
 * lifecycle authority. Retired alarm names are cleanup targets only. */
(function(root){'use strict';
 function create({registry,background,manual,workingCatalog,store}){
  const legacy=registry.legacy.id;
  const retired=['cae-background-v1','cae-manual-exports-v1','cae-library-maintenance-v1',
   'cae-library-maintenance-v2','cae-workspace-snapshot-v1','cae-resource-catalog-v1',
   'cae-service-journal-v1','cae-trash-jobs-v1'];
  const live=[manual,workingCatalog];
  manual.selectWorkingQueues();
  if(live.some(x=>retired.includes(x.ALARM)))throw Error('Overlapping archive alarms.');
  const lanes=[background,...live.map(e=>({startup:()=>e.startup?.(),alarm:n=>n===e.ALARM?e.tick?.():undefined,
   downloadChanged:e.downloadChanged?d=>e.downloadChanged(d):undefined}))];
  for(const name of retired)lanes.push({startup:()=>chrome.alarms.clear(name)});
  const parked=()=>{throw Object.assign(Error('Earlier Vault tasks are preserved. No automatic replay.'),{code:'LEGACY_REVIEW'});};
  const life=root.CAEArchiveJobRuntime.host(lanes);
  function scope(o,kind){const p=registry.get(o?.provider);if(!p)throw Error('Invalid archive job scope.');if(kind==='export'){if(!root.ChatArchiveProviderContracts.validAccountKey(o.account)||!p.operations.includes('observeConversation'))throw Error('Invalid archive job scope.');return p;}const s=p.id===legacy?root.ChatArchiveStorageProfile:root.CAEProviderStorageProfiles?.[o?.provider]?.profile;if(!s?.validAccount(o.account))throw Error('Invalid archive job scope.');return p;}
  async function manualAction(kind,action,o,p){
    if(action==='submit'){
     if(kind==='export'&&o.destination!=='download')throw Error('Export intent must target browser delivery.');
     return manual.submit({...o,provider:p.id,accountId:o.account});
    }
    if(action==='list')return manual.list(o.account,p.id,o.jobId);
    if(action==='inspect')return manual.inspect(o.account,p.id,o.jobId);
    if(action==='resume')return manual.resume(o.account,p.id);
    if(['cancel','retry','dismiss'].includes(action)){
     const job=await store.get(o.jobId);
     if(!job||job.account!==o.account||(job.provider||legacy)!==p.id||kind==='export'&&job.destination!=='download'&&!(job.destination==='vault'&&job.dialogue_backend==='vault-v3-fsa'))throw Error('Manual job scope mismatch.');
     return manual[action](o.jobId,p.id,o.account,o.expected);
    }
    throw Error('Manual operation unavailable.');
  }
  function command(kind,action,o){
   // Apply calls dispatch directly for each lane. Independent controls serialize
   // with Apply but never wait on their own in-flight transaction.
   if(kind==='monitor'&&['enable','pause','unpause','recoverCheckpoint'].includes(action)||
      kind==='library'&&action==='monitor')return monitoring.queue(o,()=>dispatch(kind,action,o));
   return dispatch(kind,action,o);
  }
  async function dispatch(kind,action,o){const p=scope(o,kind),old=p.id===legacy;
    if(kind==='recovery'&&action==='inspect'){
     await identify(o.tabId,p.id,o.account);
     return manual.parkedSummary(o.account,p.id);
    }
    if(['journal','binding','access','trash'].includes(kind))return parked();
    if(kind==='manual'&&(!old||action==='submit'&&o.destination!=='download'))return parked();
    if(kind==='library'&&!workingCatalog)return parked();
    if(kind==='library'&&!['preview','inspect','stop','monitor'].includes(action))return parked();
    if(kind==='library'&&['inspect','stop'].includes(action))o={...o,catalogV3:true};
   if(kind==='monitoring'){if(action==='edit')return monitoring.edit(o);if(action==='inspect')return monitoring.inspect(o);if(action==='apply')return monitoring.apply(o);throw Error('Monitoring operation unavailable.');}
   if(kind==='diagnostics'&&action==='inspect'){await identify(o.tabId,p.id,o.account);return root.CAEArchiveJobDiagnostics.inspect({provider:p.id,account:o.account,store,snapshot:null,legacyProvider:legacy,version:chrome.runtime.getManifest().version});}
   // Scheduler resume only wakes accepted work. User unpause must
   // reactivate the exact saved policy and cannot consume Settings drafts.
   if(kind==='monitor'&&action==='unpause'){
    const current=await command('monitor','inspect',o);
    if(current?.enabled)return current;
    if(current?.vaultRelation?.state!=='current'||current.migrationHeld)
     throw Object.assign(Error('Reconnect the original Vault before resuming.'),{code:'VAULT_STALE'});
    const checkpoint=old?current.startedAt:current.since;
    if(checkpoint==null||!current.enrollment||(!old&&current.status!=='paused'))
     throw Error('No paused monitoring policy. Use Settings.');
    const result=await dispatch('monitor','enable',{provider:p.id,account:o.account,tabId:o.tabId,
     display:o.display,scope:current.scope||'workspace',enrollment:current.enrollment,
     sources:old&&current.pausedSources===true,requireBoundVault:true,resumeOnly:true,checkpoint});
    if(!result?.enabled)throw Error('Monitoring did not resume. Check Settings.');
    return result;
   }
   if(kind==='monitor'){if(action==='scanNow')await identify(o.tabId,p.id,o.account);const unified=background.port?.(p.id)?.unified;const arg=old&&(!unified||action==='inspect')?(['enable','recoverCheckpoint'].includes(action)?{...o,accountId:o.account}:o.account):o;const result=await background.command(p.id,action,arg);if((!old||unified)&&['enable','scanNow'].includes(action))background.alarm(background.port(p.id).alarm).catch(console.warn);return result;}
   if(kind==='export'||kind==='manual'){
    return manualAction(kind,action,o,p);
   }
   if(kind==='library'){
    if(workingCatalog){
     if(action==='preview')return workingCatalog.preview(o);
     if(o.catalogV3===true){
      if(action==='inspect')return workingCatalog.inspect(o);
      if(action==='stop'){
       await monitoring.queue(o,()=>workingCatalog.change(o,{enabled:false}));
       return workingCatalog.inspect(o);
      }
      throw Error('Unsupported v3 catalog operation.');
     }
     if(action==='monitor'){
      if(o.enabled!==false)throw Error('Enable the v3 catalog in Settings.');
      return workingCatalog.change(o,{enabled:false});
     }

    }
   }
   return parked();
  }
  const monitoringKey=o=>'cae.monitoring-unit.v1.'+JSON.stringify([o.provider,o.account]);
  const monitoring=root.CAEArchiveJobRuntime.monitoringApply({
   read:async o=>(await chrome.storage.local.get(monitoringKey(o)))[monitoringKey(o)]||null,
   write:(o,row)=>chrome.storage.local.set({[monitoringKey(o)]:row}),
   async inspect(o){const old=o.provider===legacy,port=background.port(o.provider);if(!port)throw Error('Chat monitoring unavailable.');
    return {chat:old?await port.inspect(o.account):await port.inspectCached(o.account),library:await workingCatalog.inspect(o)};},
   async validate(o,d){const p=scope(o),f=p.capabilityDeclaration.features;
    if(workingCatalog&&d.library.enabled&&o.catalogV3!==true)throw Error('Review v3 catalog settings first.');
    if(o.optionsDraft)await identify(o.tabId,o.provider,o.account);
    if(d.chat.sources&&background.port(o.provider)?.unified)throw Error('Project Sources monitoring is unavailable in this build.');
    if(d.chat.enabled)root.CAECapabilities.assertOptions(p.capabilityDeclaration,'monitor.chats',{scope:d.chat.scope,enrollment:d.chat.enrollment});
    if(d.chat.sources&&f['monitor.project_sources']?.support!=='implemented'||d.library.enabled&&f['monitor.resources.metadata']?.support!=='implemented')throw Object.assign(Error('Monitoring capability unavailable.'),{code:'CAPABILITY_MODE_UNAVAILABLE'});},
   async pin(o,lane){await identify(o.tabId,o.provider,o.account);
    const port=background.port(o.provider);
    if((lane==='chat'||workingCatalog)&&port?.unified)return port.pin(o);
    throw Error('Verified monitor binding required.');},
   rules:{
    lock:(p,a,fn)=>root.navigator.locks.request(root.ChatArchiveSyncPolicy.restrictionKey(p,a),{mode:"exclusive"},fn),
    async read(p,a){const k=root.ChatArchiveSyncPolicy.restrictionKey(p,a);return (await chrome.storage.local.get(k))[k];},
    write:(p,a,row)=>chrome.storage.local.set({[root.ChatArchiveSyncPolicy.restrictionKey(p,a)]:row}),
    reduce:(p,row,edit)=>root.ChatArchiveSyncPolicy.editRule(p,row,edit)
   },
   change:(o,l,d)=>l==='chat'?dispatch('monitor',d.enabled?'enable':'pause',{...o,scope:d.scope,enrollment:d.enrollment,sources:d.sources,requireBoundVault:true}):workingCatalog?workingCatalog.change(o,d):dispatch('library','monitor',{...o,enabled:d.enabled})
  });
  async function identify(tabId,provider,account){
   const tab=await chrome.tabs.get(tabId),p=registry.resolve(tab?.url);
   if(!p||tab.discarded||p.id!==provider)throw Error('Provider tab unavailable.');
   const found=await root.ChatArchiveJobTransport.forProvider(p.id).verifyTab({tabId,accountId:account,timeout:8000,ensure:false,forceStatus:true});
   try{
    const fresh=await chrome.tabs.get(tabId),b=registry.bind(fresh?.url,found.scope);
    if(fresh?.discarded||!b.ok||b.identity.providerId!==p.id||account!==undefined&&b.identity.accountId!==account)throw Error('Workspace not verified.');
    const verified={provider:p.id,account:b.identity.accountId,tabId};scope(verified);return verified;
   }finally{found.rpc.close();}
  }
  function compatibility(m,{context,sender,activeTab}){
   const type=m.type,o=m.options||{};if(typeof type!=='string'||!type.startsWith('CAE_'))return null;
   const sync={CAE_SYNC_ENABLE:'enable',CAE_SYNC_RECOVER_CHECKPOINT:'recoverCheckpoint',CAE_SYNC_PAUSE:'pause',CAE_SYNC_STATUS:'inspect',CAE_SYNC_WAKE:'resume'}[type];
   if(sync&&context==='ui')return ()=>command('monitor',sync,{...o,provider:legacy,account:m.accountId??o.accountId});
   const b={CAE_BACKGROUND_ENABLE:'enable',CAE_BACKGROUND_PAUSE:'pause',CAE_BACKGROUND_STATUS:'inspect',CAE_BACKGROUND_CHECK:'scanNow'}[type];
   if(b&&background.port(o.provider)?.capabilities.monitoring==='polling_beta')return ()=>command('monitor',b,o);
   if(type==='CAE_LIBRARY_JOB_STATUS'&&context==='ui')
    return ()=>command('library','inspect',{provider:legacy,account:m.accountId??o.accountId});
   const a={CAE_MANUAL_QUICK:'quick',CAE_MANUAL_SUBMIT:'submit',CAE_MANUAL_STATUS:'inspect',CAE_MANUAL_CANCEL:'cancel',CAE_MANUAL_RETRY:'retry',CAE_MANUAL_WAKE:'resume'}[type];
   if(a==='quick')return async()=>manual.quick(context==='chat'?sender.tab.id:await activeTab());
   if(a&&context==='ui')return async()=>{
    const account=m.accountId??o.accountId??(['cancel','retry'].includes(a)?(await store.get(m.jobId))?.account:undefined);
    // Pre-.74 status messages omitted the workspace. Keep this read-only fallback.
    const options={...o,provider:legacy,account,jobId:m.jobId??o.jobId};
    if(account===undefined&&['inspect','submit'].includes(a))return manualAction('manual',a,options,{id:legacy});
    return command('manual',a,options);
   };
   return null;
  }
  return Object.freeze({command,compatibility,workingOnly:true,...life,resume:()=>manual.wakeWaiting()});
 }
 root.CAEArchiveJobs={create};
})(globalThis);
