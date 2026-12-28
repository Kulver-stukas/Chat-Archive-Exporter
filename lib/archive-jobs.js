/* Archive command and lifecycle host. Compatibility wires terminate here;
 * providers supply verified reads, never queue ownership or UI routing. */
(function(root){'use strict';
 function create({workingOnly=false,workingCatalog,registry,background,manual,snapshot,library,catalog,trash,store,journal,onboarding,provideWriter}){
  const legacy=registry.legacy.id;
  // Choose lifecycle owners before any worker event can dispatch. Clearing
  // old alarms is housekeeping only. Already queued events cannot run a
  // retired controller, even if clearing fails. Never clear the shared
  // manual alarm here: typed jobs and browser deliveries still own it.
  const prior=[library,snapshot,catalog,trash,journal].filter(Boolean);
  const retired=new Set(['cae-background-v1','cae-manual-exports-v1','cae-library-maintenance-v1',
   ...prior.map(x=>x.ALARM).filter(Boolean)]);
  const live=[manual,workingCatalog,...(workingOnly?[]:prior)].filter(Boolean);
  if(workingOnly){
   manual.selectWorkingQueues();
   for(const x of live)if(retired.has(x.ALARM))throw Error('Overlapping archive alarms.');
  }
  const lanes=[background,...live.map(e=>({startup:()=>e.startup?.(),alarm:n=>n===e.ALARM?e.tick?.():undefined,
   downloadChanged:e.downloadChanged?d=>e.downloadChanged(d):undefined}))];
  if(workingOnly)for(const name of retired)lanes.push({startup:()=>chrome.alarms.clear(name)});
  const parked=()=>{throw Object.assign(Error('Earlier Vault tasks are preserved. No automatic replay.'),{code:'LEGACY_REVIEW'});};
  const life=root.CAEArchiveJobRuntime.host(lanes);
  function scope(o,kind){const p=registry.get(o?.provider);if(!p)throw Error('Invalid archive job scope.');if(kind==='export'){if(!root.ChatArchiveProviderContracts.validAccountKey(o.account)||!p.operations.includes('observeConversation'))throw Error('Invalid archive job scope.');return p;}const s=p.id===legacy?root.ChatArchiveStorageProfile:root.CAEProviderStorageProfiles?.[o?.provider]?.profile;if(!s?.validAccount(o.account))throw Error('Invalid archive job scope.');return p;}
  async function manualAction(kind,action,o,p){
    if(action==='submit'){
     if(kind==='export'&&o.destination!=='download')throw Error('Export intent must target browser delivery.');
     return manual.submit({...o,provider:p.id,accountId:o.account});
    }
    if(action==='inspect')return manual.inspect(o.account,p.id);
    if(action==='resume')return manual.resume(o.account,p.id);
    if(['cancel','retry'].includes(action)){
     const job=await store.get(o.jobId);
     if(!job||job.account!==o.account||(job.provider||legacy)!==p.id||kind==='export'&&job.destination!=='download'&&!(job.destination==='vault'&&job.dialogue_backend==='vault-v3-fsa'))throw Error('Manual job scope mismatch.');
     return manual[action](o.jobId,p.id,o.account);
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
   if(workingOnly){
    if(kind==='recovery'&&action==='inspect'){
     await identify(o.tabId,p.id,o.account);
     return manual.parkedSummary(o.account,p.id);
    }
    if(['journal','binding','access','trash'].includes(kind))return parked();
    if(kind==='manual'&&(!old||action==='submit'&&o.destination!=='download'))return parked();
    if(kind==='library'&&!workingCatalog)return parked();
    if(kind==='library'&&!['preview','inspect','stop','monitor'].includes(action))return parked();
    if(kind==='library'&&['inspect','stop'].includes(action))o={...o,catalogV3:true};
   }
   if(kind==='monitoring'){if(action==='edit')return monitoring.edit(o);if(action==='inspect')return monitoring.inspect(o);if(action==='apply')return monitoring.apply(o);throw Error('Monitoring operation unavailable.');}
   if(kind==='journal'&&journal){
    if(!['inspect','pause','enable','run'].includes(action))throw Error('Unknown journal operation.');
    if(action==='enable'&&o.confirmed!==true)throw Error('Confirm automatic journal maintenance first.');
    const bound=await identify(o.tabId,p.id,o.account),V=writerFor(p.id,o.account);
    if(action==='pause'){await V.setJournalPolicy(null,bound.account,false);await journal.startup();return {enabled:false};}
    const dir=await A().boundGranted(V,bound.account);
    if(action==='enable'){await V.setJournalPolicy(dir,bound.account,true,o.confirmed===true);await journal.request(p.id,bound.account);}
    else if(action==='run'){const state=await V.journalStatus(dir,bound.account);if(!state.enabled)throw Error('Enable automatic journal maintenance first.');await journal.request(p.id,bound.account);}
    return {...await V.journalStatus(dir,bound.account),schedule:await journal.inspect(p.id,bound.account)};
   }
   if(kind==='diagnostics'&&action==='inspect'){await identify(o.tabId,p.id,o.account);return root.CAEArchiveJobDiagnostics.inspect({provider:p.id,account:o.account,store,snapshot,legacyProvider:legacy,version:chrome.runtime.getManifest().version});}
   if(kind==='binding'&&action==='inspect'){
    await identify(o.tabId,p.id,o.account);
    const [m,j,l,t]=await Promise.all([background.command(p.id,'inspect',old?o.account:o),old?manual.inspect(o.account):snapshot.inspect(o),old?library.inspect(o.account,false):catalog?.supports(p.id)?catalog.inspect(o):null,trash.inspect(o.account,p.id)]);
    return root.CAEVaultAccess.bindingStatus({monitor:m,manual:j,library:l,trash:t,manualFormat:old?'legacy':'snapshot'});
   }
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
   if(kind==='manual'&&!old){
    if(!['submit','inspect','cancel','resume','catalog','review','trash','restore'].includes(action))throw Error('Snapshot operation unavailable.');
    return snapshot[action](o);
   }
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
     if(action==='stop')await monitoring.queue(o,()=>workingCatalog.change(o,{enabled:false}));
     if(old&&['hydrate','refreshOnce','start','restore','submitArchive'].includes(action)){
      const prior=await library[action]({...o,monitor:false,enableAfter:false,enabled:false,accountId:o.account});
      return {...prior,...await workingCatalog.inspect(o)};
     }
     if(action==='inspect'){
      const prior=old?await library.inspect(o.account,o.withCatalog!==false):catalog?.supports(p.id)?await catalog.inspect(o):null;
      const current=await workingCatalog.inspect(o);
      return {...prior,...current};
     }
    }
    if(!workingCatalog&&action==='start'&&!old){
     const prefs=await root.CAEArchiveJobRuntime.savedOptions(p.id,o.account);
     if(prefs)o={...o,enableAfter:prefs.monitorOnStart};
    }
    if(action==='monitor'){
     if(typeof o.enabled!=='boolean')throw Error('Explicit file monitoring policy required.');
     if(p.capabilityDeclaration?.features?.['monitor.resources.metadata']?.support!=='implemented')throw Error('File metadata monitoring not implemented.');
     // Disabling a saved policy cannot depend on a live provider session.
     const verified=o.enabled?await identify(o.tabId,p.id,o.account):null;
     if(old){const before=await library.inspect(o.account,false);if(o.enabled!==true)return before?library.monitor(o.account,false):{enabled:false,baseline_at:null,job:null};
      const V=writerFor(p.id,o.account),current=await A().boundGranted(V,o.account),previous=await root.ChatArchiveLibraryStore.directory(o.account);let same=false;if(previous)try{await V.verifySameDirectory(previous,current);same=true;}catch(e){if(before?.enabled||before?.job?.active||before?.bindingPinned)throw e;}
      if(!same||!before?.baseline_at||before.job?.active&&before.job.kind==='manual'){
       if(before?.job?.active)return library.monitor(o.account,true);
       return library.start({...o,accountId:verified.account,monitor:true,enableAfter:true,requireBoundVault:true});
      }
      return library.monitor(o.account,true);
     }
     if(catalog?.supports(p.id)){const before=await catalog.inspect(o);if(o.enabled===true&&!before.enabled&&!before.job?.active)return catalog.start({...o,enableAfter:true,activation:true});return catalog.monitor(o);}
     throw Error('File metadata monitoring unavailable.');
    }
    if(old){if(action==='inspect')return library.inspect(o.account,o.withCatalog!==false);if(['stop','resume'].includes(action))return library[action](o.account);if(['start','restore','hydrate','refreshOnce','submitArchive'].includes(action))return library[action]({...o,accountId:o.account});}
    else if(catalog?.supports(p.id)&&['start','inspect','configure','monitor','stop','resume'].includes(action))return catalog[action](o);
   }
   if(kind==='trash'&&trash){
    if(action==='wake')return trash.startup();
    if(action==='review')return trash.review(p.id,o.account);
    if(action==='reviewRestored')return trash.reviewRestored(p.id,o.account);
    if(action==='reviewLocal')return trash.reviewLocal(p.id,o.account,o.id);
    if(action==='inspect')return trash.inspect(o.account,p.id);
    if(action==='submit')return trash.submitFor(o);
    if(action==='cancel')return trash.cancel(o.account,o.jobId,p.id);
   }
   if(kind==='access'&&action==='recover')return recoverVault(o);
   if(kind==='access'&&action==='ready'&&old){
    await onboarding?.recover(o.account).catch(()=>{});
    const result=await background.command(p.id,'accessReady',o.account);
    await manual.resume(o.account);
    await trash?.startup().catch(()=>{});
    return result;
   }
   if(kind==='access'&&action==='ready'&&!old){const m=await background.command(p.id,'accessReady',o),j=await snapshot.accessReady(o),l=await catalog?.accessReady(o);return {monitor:m,job:j,library:l};}
   throw Error('Archive operation unavailable.');
  }
  // Explicit UI recovery for an existing verified binding. The legacy wires
  // remain unchanged for passive status checks and compatibility callers.
  let recoverySerial;
  function writerFor(provider,account){
   scope({provider,account});
   const writer=provideWriter?provideWriter(provider,account):
    provider===legacy?root.ChatArchiveVault:root.CAEProviderStorageProfiles?.[provider]?.writer();
   if(writer?.storage?.providerId&&writer.storage.providerId!==provider)throw Error('Writer provider mismatch.');
   return writer;
  }
  const A=()=>root.CAEVaultAccess;
  const monitoringKey=o=>'cae.monitoring-unit.v1.'+JSON.stringify([o.provider,o.account]);
  const monitoring=root.CAEArchiveJobRuntime.monitoringApply({
   read:async o=>(await chrome.storage.local.get(monitoringKey(o)))[monitoringKey(o)]||null,
   write:(o,row)=>chrome.storage.local.set({[monitoringKey(o)]:row}),
   async inspect(o){const old=o.provider===legacy,port=background.port(o.provider);if(!port)throw Error('Chat monitoring unavailable.');
    return {chat:old?await port.inspect(o.account):await port.inspectCached(o.account),library:workingCatalog?await workingCatalog.inspect(o):old?await library.inspect(o.account,false):catalog?.supports(o.provider)?await catalog.inspect(o):null};},
   async validate(o,d){const p=scope(o),f=p.capabilityDeclaration.features;
    if(workingCatalog&&d.library.enabled&&o.catalogV3!==true)throw Error('Review v3 catalog settings first.');
    if(o.optionsDraft)await identify(o.tabId,o.provider,o.account);
    if(d.chat.sources&&background.port(o.provider)?.unified)throw Error('Project Sources monitoring is unavailable in this build.');
    if(d.chat.enabled)root.CAECapabilities.assertOptions(p.capabilityDeclaration,'monitor.chats',{scope:d.chat.scope,enrollment:d.chat.enrollment});
    if(d.chat.sources&&f['monitor.project_sources']?.support!=='implemented'||d.library.enabled&&f['monitor.resources.metadata']?.support!=='implemented')throw Object.assign(Error('Monitoring capability unavailable.'),{code:'CAPABILITY_MODE_UNAVAILABLE'});},
   async pin(o,lane){await identify(o.tabId,o.provider,o.account);
    const port=background.port(o.provider);
    if((lane==='chat'||workingCatalog)&&port?.unified)return port.pin(o);
    const V=writerFor(o.provider,o.account),dir=await A().boundGranted(V,o.account);return V.physicalRootIdentity(dir);},
   rules:{
    lock:(p,a,fn)=>root.navigator.locks.request(root.ChatArchiveSyncPolicy.restrictionKey(p,a),{mode:"exclusive"},fn),
    async read(p,a){const k=root.ChatArchiveSyncPolicy.restrictionKey(p,a);return (await chrome.storage.local.get(k))[k];},
    write:(p,a,row)=>chrome.storage.local.set({[root.ChatArchiveSyncPolicy.restrictionKey(p,a)]:row}),
    reduce:(p,row,edit)=>root.ChatArchiveSyncPolicy.editRule(p,row,edit)
   },
   change:(o,l,d)=>l==='chat'?dispatch('monitor',d.enabled?'enable':'pause',{...o,scope:d.scope,enrollment:d.enrollment,sources:d.sources,requireBoundVault:true}):workingCatalog?workingCatalog.change(o,d):dispatch('library','monitor',{...o,enabled:d.enabled})
  });
  const report=async(o,stage)=>root.ChatArchiveVaultDiagnostics?.appendFor(o.provider,o.account,'vault_recovery',{stage}).catch(()=>{});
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
  async function repairScope(o,expectedDir){
   const V=writerFor(o.provider,o.account),old=o.provider===legacy,options={...o,expectedDir},result={monitor:null,job:null,library:null,failures:[]};
   async function lane(name,fn){
    try{
     await A().boundGranted(V,o.account,expectedDir);
     result[name]=await fn();
     if(name==='monitor'&&result.monitor?.enabled&&result.monitor.access?.worker!=='granted')throw Error('Worker grant unverified.');
    }catch(e){result.failures.push(name);await report(o,name+'_recovery_incomplete');}
   }
   await lane('monitor',async()=>{
    const port=background.port(o.provider);
    const state=old?await port.inspect(o.account):await port.inspectCached(o.account);
    if(port.unified)return null;
    if(!state?.enabled)return state;
    return old?port.accessReady(o.account,expectedDir):port.accessReady(options);
   });
   await lane('job',async()=>{
    if(!old){
     const j=await snapshot.cachedInspect(o.provider,o.account);
     return ['queued','running','waiting','paused'].includes(j?.status)?snapshot.accessReady(options):j;
    }
    const j=await manual.inspect(o.account);
    // This recovery path holds a v2 grant. A queued v3 job uses its own
    // accepted entry and marker, even when the browser reports prompt.
    if(j?.typedVault)return j;
    if(j?.active&&j.destination==='vault'&&j.status==='permission_required'&&!j.cancelRequested){
     if(manual.isRunning())throw Error('Manual writer busy.');
     const dir=await A().boundGranted(V,o.account,expectedDir);
     await A().refreshPinned(V,store,j.id,dir);
     // Wake the existing scheduler; preserve selection, cursor and deadlines.
     manual.wake();
    }
    return manual.inspect(o.account);
   });
   await lane('library',async()=>{
    if(old)return library.accessReady(o.account,expectedDir);
    if(!catalog?.supports?.(o.provider))return null;
    const l=await catalog.inspect(options);
    return l?.enabled||['queued','running','waiting','paused'].includes(l?.job?.status)?catalog.accessReady(options):l;
   });
   await report(o,result.failures.length?'scope_recovery_incomplete':'scope_recovery_verified');
   return result;
  }
  function recoverVault(o){return (recoverySerial ||= root.CAEArchiveJobRuntime.serial())(async()=>{
   const p=scope(o);
   if(!Number.isInteger(o.tabId))throw Error('Verified provider tab required.');
   const source=await identify(o.tabId,p.id,o.account),V=writerFor(source.provider,source.account);
   let dir;
   try{dir=await A().boundGranted(V,source.account);}
   catch(e){await report(source,e.code==='VAULT_STALE'?'source_no_binding':'source_permission_unverified');throw e;}
   try{
    const result=await repairScope(source,dir);
    const hosts=registry.list().flatMap(d=>d.hostPatterns);
    const tabs=await chrome.tabs.query({url:hosts}).catch(()=>[]);
    const peers=tabs.filter(t=>Number.isInteger(t.id)&&t.id!==source.tabId&&!t.discarded&&registry.resolve(t.url))
     .map(t=>({tabId:t.id,provider:registry.resolve(t.url).id,active:t.active}))
     .sort((a,b)=>Number(a.provider===source.provider)-Number(b.provider===source.provider)||Number(b.active)-Number(a.active));
    result.related=await A().recoverRelated({source,sourceDir:dir,peers,identify:t=>identify(t.tabId,t.provider,undefined),writerFor,recover:repairScope,record:report});
    return result;
   }finally{await root.CAEUIState?.invalidateVault?.();}
  });}
  // Preserve accepted older UI requests while command controllers migrate.
  function compatibility(m,{context,sender,activeTab}){
   const type=m.type,o=m.options||{};if(typeof type!=='string'||!type.startsWith('CAE_'))return null;
   if(type==='CAE_VAULT_READY'&&context==='ui')return ()=>command('access','ready',{provider:legacy,account:m.accountId});
   if(type==='CAE_VAULT_ACCESS_READY'&&o.recoverLinked===true)return context==='ui'?()=>command('access','recover',o):null;
   const t={CAE_TRASH_SUBMIT:'submit',CAE_TRASH_STATUS:'inspect',CAE_TRASH_CANCEL:'cancel',CAE_TRASH_WAKE:'wake'}[type];
   if(t&&context==='ui')return ()=>command('trash',t,{...o,provider:legacy,account:m.accountId??o.accountId,jobId:m.jobId??o.jobId});
   if(type==='CAE_VAULT_ACCESS_READY'&&background.port(o.provider)?.capabilities.monitoring==='polling_beta')return ()=>command('access','ready',o);
   const sync={CAE_SYNC_ENABLE:'enable',CAE_SYNC_RECOVER_CHECKPOINT:'recoverCheckpoint',CAE_SYNC_PAUSE:'pause',CAE_SYNC_STATUS:'inspect',CAE_SYNC_WAKE:'resume'}[type];
   if(sync&&context==='ui')return ()=>command('monitor',sync,{...o,provider:legacy,account:m.accountId??o.accountId});
   const b={CAE_BACKGROUND_ENABLE:'enable',CAE_BACKGROUND_PAUSE:'pause',CAE_BACKGROUND_STATUS:'inspect',CAE_BACKGROUND_CHECK:'scanNow'}[type];
   if(b&&background.port(o.provider)?.capabilities.monitoring==='polling_beta')return ()=>command('monitor',b,o);
   const s={CAE_SNAPSHOT_SUBMIT:'submit',CAE_SNAPSHOT_STATUS:'inspect',CAE_SNAPSHOT_CANCEL:'cancel',CAE_SNAPSHOT_RESUME:'resume',CAE_SNAPSHOT_CATALOG:'catalog',CAE_SNAPSHOT_REVIEW:'review',CAE_SNAPSHOT_TRASH:'trash',CAE_SNAPSHOT_RESTORE:'restore'}[type];if(s&&context==='ui'&&o.provider!==legacy)return ()=>command('manual',s,o);
   const l={CAE_LIBRARY_JOB_START:'start',CAE_LIBRARY_JOB_RESTORE:'restore',CAE_LIBRARY_JOB_LOAD_VAULT:'hydrate',CAE_LIBRARY_JOB_REFRESH_ONCE:'refreshOnce',CAE_LIBRARY_JOB_STATUS:'inspect',CAE_LIBRARY_JOB_STOP:'stop',CAE_LIBRARY_JOB_MONITOR:'monitor',CAE_LIBRARY_JOB_RESUME:'resume',CAE_LIBRARY_JOB_ARCHIVE:'submitArchive'}[type];
   if(l&&context==='ui')return ()=>command('library',l,{...o,provider:legacy,account:m.accountId??o.accountId,
    ...(l==='inspect'?{withCatalog:m.withCatalog!==false}:{}),...(l==='monitor'?{enabled:m.enabled===true}:{})});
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
  return Object.freeze({command,compatibility,workingOnly,recoverVault:workingOnly?parked:recoverVault,...life,
   resume:scope=>workingOnly?manual.wakeWaiting():manual.resume(scope)});
 }
 root.CAEArchiveJobs={create};if(typeof module!=='undefined')module.exports={create};
})(globalThis);
