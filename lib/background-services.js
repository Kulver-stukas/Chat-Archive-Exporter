/* Worker-side composition of background services. Provider profiles expose
 * evidence/transport; only this common runtime constructs controllers and
 * owns alarm/storage/directory services. No provider URL or endpoint here. */
(function(root){'use strict';
 const R=()=>root.ChatArchiveProviders;
 function createPollingPort(profile){
  const id=profile.id,storage=()=>profile.workingVault?
   {profile:root.CAEProviderJobProfiles[id].storage(),writer:()=>root.CAEProviderJobProfiles[id].writer()}:root.CAEProviderStorageProfiles[id],S=()=>root.ChatArchiveManualStore;
  const transport=()=>root.ChatArchiveJobTransport.forProvider(id),capture=()=>root.CAEWorkingMonitor||root.CAEWorkspaceSnapshot;
  let controller;
  const timer=root.CAEArchiveJobRuntime.wakeTimer(()=>controller.tick());
  function wake(at){if(!Number.isFinite(at)||at-Date.now()>30000)timer.cancel();else timer.wake(Math.max(0,at-Date.now()));}
  const fail=(message,code)=>Object.assign(Error(message),{code});
  const capabilities=Object.freeze({...(profile.unified?{unified:true}:{}),monitoring:'polling_beta',scope:'observed_workspace',...(profile.workingVault?{workingVault:true}:{}),enrollments:['tracked','tracked_and_new','all'],...profile.observations});
 async function verify(o){const {rpc}=await transport().verifyTab({tabId:o.tabId,accountId:o.account});rpc.close();}
 const io={validAccount:a=>storage().profile.validAccount(a),get:k=>chrome.storage.local.get(k),set:o=>chrome.storage.local.set(o),getAlarm:n=>chrome.alarms.get(n),createAlarm:(n,when)=>chrome.alarms.create(n,{when}),clearAlarm:n=>chrome.alarms.clear(n),wake,verify,
  async bind(o,old){const V=storage().writer(),dir=await V.restoreWorkspaceDirectory(o.account);if(!dir||!await V.hasPermission(dir,false))throw fail('Connect the original Vault first.','VAULT_PERMISSION_REQUIRED');
   if(old?.handle){const pinned=await S().directory(old.handle),match=await root.CAEVaultAccess.compareRoot(V,pinned,dir);if(match==='same'){await S().bind(old.handle,dir);return old.handle;}if(o.resumeOnly||old.enabled||match==='unknown')throw fail('Original monitor Vault identity cannot be replaced.','VAULT_STALE');}const handle=crypto.randomUUID();await S().bind(handle,dir);return handle;},
  // Trusted development-only admission, never selected by an options wire.
  async bindTyped(o,dir,old){const V=storage().writer(),rt=root.CAEVaultV3Runtime.create();
   const check=async()=>{if(!dir||!await V.hasPermission(dir,false))throw fail('Original test Vault unavailable.','VAULT_PERMISSION_REQUIRED');};
   const identity={providerId:id,workspaceId:o.account,namespace:null,kind:'cae.conversation',artifactId:'scope'};
   const pin=await rt.pinMonitorBinding(identity,{development:true,dir,writer:V,check});
   if(o.v3Root&&pin.rootId!==o.v3Root)throw fail('Vault v3 marker changed.','V3_ROOT_CHANGED');
   if(old){
    const reject=field=>{throw fail('Original monitor binding differs ('+field+').','V3_ROOT_CHANGED');};
    if(old.dialogue_backend!==pin.backendId)reject('backend');
    const prior=old.typed_binding;
    if(!prior||Object.keys(prior).length!==Object.keys(pin).length)reject('shape');
    for(const field of Object.keys(pin))if(prior[field]!==pin[field])reject(field);
    const previous=await S().directory(old.handle);
    if(!previous||!await dir.isSameEntry(previous))reject('directory');
    await check();
    await S().bind(old.handle,dir);
    return {handle:old.handle,pin};
   }
   const handle=crypto.randomUUID();await S().bind(handle,dir);return {handle,pin};},
  async rootRelation(s){const V=storage().writer(),dir=await S().directory(s.handle);if(s.dialogue_backend==='vault-v3-fsa'){try{const rt=root.CAEVaultV3Runtime.create(),access=await rt.monitorAccess(s,dir,V,()=>{});await rt.bind({providerId:id,workspaceId:s.account,namespace:null,kind:'cae.conversation',artifactId:'scope'},access);return {state:'current',rootName:dir.name||null};}catch{return {state:'unknown',rootName:null};}}return root.CAEVaultAccess.rootRelation(V,s.account,dir);},
  async probeAccess(s,dir,refresh){const V=storage().writer();let worker,offscreen={permission:'unsupported',retained:false};
   try{worker=await V.permissionState(dir);}catch(e){worker={state:'error',errorName:e?.name||'Error'};}
   try{if(s.dialogue_backend==='vault-v3-fsa'&&root.ChatArchiveVaultContext?.working){
     offscreen=await root.ChatArchiveVaultContext.working(id,s.account,s.handle,worker.state!=='granted');
    }else if(s.dialogue_backend!=='vault-v3-fsa'&&root.ChatArchiveVaultContext?.checkFor)offscreen=await root.ChatArchiveVaultContext.checkFor(id,s.account,{refresh});}catch(e){offscreen={permission:'error',errorName:e?.name||'Error',retained:false};}
   const access={checkedAt:new Date().toISOString(),worker:worker.state,offscreen:offscreen.permission,retained:!!offscreen.retained,workerErrorName:worker.errorName||null,offscreenErrorName:offscreen.errorName||null,indexError:offscreen.indexError||null,holderInstance:offscreen.holderInstance||null};
   await root.ChatArchiveVaultDiagnostics?.appendFor(id,s.account,refresh?'background_access_ready':'background_access',{...access,retainedCount:offscreen.retainedCount}).catch(()=>{});return access;},
  async refreshBinding(o,s){const V=storage().writer();if(s.dialogue_backend==='vault-v3-fsa'){
    if(o.expectedDir)await io.bindTyped(o,o.expectedDir,s);
    const dir=await S().directory(s.handle);await root.CAEVaultV3Runtime.create().monitorAccess(s,dir,V,()=>{});return;}const dir=o.expectedDir?await root.CAEVaultAccess.boundGranted(V,o.account,o.expectedDir):await V.restoreWorkspaceDirectory(o.account);await root.CAEVaultAccess.refreshPinned(V,S(),s.handle,dir);},
  release:h=>S().clearPayload(h),discardEmpty:(s,op)=>S().discardEmptyMonitor(s.handle,op),releaseCapture:(s,ack)=>S().releaseMonitorTyped(s.handle,ack.operationId,ack.checksum),drainCapture:(s,dir,item,check)=>capture().monitorDrain(s,dir,item,check),directory:s=>S().directory(s.handle),index:(s,dir,check,opts)=>capture().monitorIndex(s,dir,check,opts),indexRecord:(s,dir,id,check)=>capture().monitorRecord(s,dir,id,check),
  checkLocal:(s,dir,records,ids,check)=>capture().monitorLocal(s,dir,records,ids,check),
  ...(profile.deletionScope&&!profile.workingVault?{enqueueTrash:(s,dir,event,record)=>root.ChatArchiveTrashJobs.enqueueObservedMove({provider:id,account:s.account,dir,id:event.id,record,at:event.at})}:{}),
  async inventory(s){const {result,tabId,scope}=await transport().readBound({tabId:s.tabId,accountId:s.account,timeout:120000,recover:true},'list');if(profile.workingVault){
    const normalize=root.CAEProviderJobProfiles[id].monitorItem;
    const policy=root.ChatArchiveSyncPolicy;
    const key=policy.restrictionKey(id,s.account),rule=(await chrome.storage.local.get(key))[key];
    const items=result.items.map(x=>normalize?normalize(x):x).filter(x=>{
     if(s.scope==='active'&&x.id!==scope?.currentId&&
      !(s.activeIds||[]).some(a=>a.id===x.id&&a.at>=Date.now()-86400000)&&
      !s.pending.some(a=>a.id===x.id))return false;
     const decision=policy.restriction(rule,{id:x.id,created:x.created});
     if(decision==='invalid')throw fail('Invalid exclusion policy.','INVALID_POLICY');
     return decision==='eligible';
    });
    if(s.scope==='active'&&scope?.currentId)s.activeIds=[...(s.activeIds||[]).filter(a=>a.id!==scope.currentId&&a.at>=Date.now()-86400000),
     {id:scope.currentId,at:Date.now()}].slice(-64);
    return {...result,items,tabId};
   }
   return {...result,tabId};},
  async capture(s,dir,item,check,accepted){
   if(s.dialogue_backend==='vault-v3-fsa')return capture().monitorCapture(s,dir,item,check,accepted);const {rpc,tabId}=await transport().findVerified({tabId:s.tabId,accountId:s.account,includeBackground:true,timeout:30000,retryable:e=>e.code==='API_COOLDOWN'||[401,429].includes(e.httpStatus)});rpc.close();check();s.tabId=tabId;return capture().monitorCapture(s,dir,item,check);}
 };
  controller=root.CAEBackgroundMonitor.create({id,io,capabilities});

  // Only the trusted browser request observer calls these ports. No UI or
  // content-message route accepts lifecycle evidence. The organization from
  // the URL is a comparison, never the authority for account identity.
  async function prepareDeletion(tabId,event){
   if(!profile.deletionScope||!await controller.hasEnabled()||!await controller.canObserveActivity(tabId))return null;
   const tab=await chrome.tabs.get(tabId);if(!tab||tab.discarded||R().resolve(tab.url)?.id!==id)return null;
   const rpc=transport().connect(tabId,30000);try{
    const scope=await rpc.call('status',{force:true}),after=await chrome.tabs.get(tabId);
    if(after?.discarded||R().resolve(after?.url)?.id!==id||!R().bind(after.url,scope).ok||!profile.deletionScope(scope,event))return null;
    const state=await controller.inspectCached(scope.accountId);return state.enabled?{account:scope.accountId}:null;
   }catch(e){await controller.activityAccessFailure(tabId,e);return null;}finally{rpc.close();}
  }
  async function completeDeletion(tabId,event,prepared,at){
   if(!profile.deletionScope||!storage().profile.validAccount(prepared?.account))return false;
   const {rpc,scope}=await transport().verifyTab({tabId,accountId:prepared.account});rpc.close();
   if(!profile.deletionScope(scope,event))return false;
   return controller.noteDeletion({provider:id,account:prepared.account,tabId},{id:event.id,at});
  }
  const observeAccess=()=>controller.enabledAccounts().then(accounts=>Promise.allSettled(accounts.map(a=>controller.probeAccess(a)))).catch(()=>{});
  const reconcile=async()=>{if(root.ChatArchiveVaultContext?.reconcileFor)await root.ChatArchiveVaultContext.reconcileFor(id,await controller.enabledCompatibilityAccounts()).catch(()=>{});};
  if(profile.unified){
   const legacy=id===R().legacy.id;
   const activity=root.CAEBackgroundActivity.create({id,monitor:controller,getTab:tabId=>chrome.tabs.get(tabId),
    focused:async tab=>(await chrome.windows.get(tab.windowId)).focused===true,
    watch:(tabId,enabled)=>chrome.tabs.sendMessage(tabId,{type:legacy?'CAE_SYNC_WATCH':'CAE_ACTIVITY_WATCH',enabled},{frameId:0}),
    async identify(tabId){const rpc=transport().connect(tabId,30000);try{return await rpc.call('status',{force:true});}finally{rpc.close();}}
   });
   async function target(o){
    const saved=await S().workingFolders(id,o.account),V=storage().writer();
    if(!saved?.dir||!await V.hasPermission(saved.dir,false))throw fail('Connect Vault v3 first.','VAULT_PERMISSION_REQUIRED');
    if(o.v3Root&&o.v3Root!==saved.rootId)throw fail('Vault v3 changed.','VAULT_STALE');
    return saved;
   }
   async function start(o){
    if(o.sources||!['workspace','active'].includes(o.scope)||!o.resumeOnly&&!o.v3Root)
     throw fail('Review Vault v3 settings. Project Sources are separate.','POLICY_CHANGED');
    const saved=await target(o);
    await controller.enableTyped({...o,unified:true,development:true,v3Root:saved.rootId},saved.dir);
    const result=await controller.accessReady({...o,expectedDir:saved.dir});
    await activity.armTab(o.tabId).catch(()=>{});
    return result;
   }
   // Only the v3 alarm is routed by the host. Park old subscriptions without
   // deleting their queue, spool, folder handles or enrollment evidence.
   async function startup(){
    if(root.CAEArchiveJobHost?.workingOnly){
     // Do not rewrite older profile data or load migration handles. Old alarms
     // have no registered port, including during a failed or late clear.
     const r=await Promise.allSettled([controller.startup(),chrome.alarms.clear(legacy?'cae-background-v2':'cae-provider-monitor-v1-'+id)]);
     const failed=r.find(x=>x.status==='rejected');if(failed)throw failed.reason;
     return;
    }
    const key=legacy?'cae.background.v2':root.CAEBackgroundMonitor.KEY;
    const data=await chrome.storage.local.get(legacy?key:null),changes={};
    if(legacy){
     const d=data[key];
     if(d?.schema==='cae.background.v2')for(const row of Object.values(d.workspaces||{})){
      if(row?.enabled){row.enabled=false;row.pausedSources=!!row.sources;row.sources=false;row.status='paused';row.retiredBy='L-88';changes[key]=d;}
     }
    }else for(const [k,v] of Object.entries(data)){
     if(v?.schema==='cae.background-monitor.v1'&&v.provider===id&&v.enabled&&k===key+root.CAEBackgroundContract.identity(id,v.account))
      changes[k]={...v,enabled:false,status:'paused',retiredBy:'L-88'};
    }
    if(Object.keys(changes).length)await chrome.storage.local.set(changes);
    await chrome.alarms.clear(legacy?'cae-background-v2':'cae-provider-monitor-v1-'+id);
    await controller.startup();
   }
   const inspect=o=>typeof o==='string'?controller.inspectCached(o):controller.inspect(o);
   return Object.freeze({...controller,unified:true,startup,observeAccess,inspect,enable:start,
    pin:async o=>{const s=await target(o);return s.rootId;},
    decodeLegacy:profile.decodeLegacy,armTab:activity.armTab,hint:activity.hint,
    resume:()=>controller.startup(),
    async pause(o){
     const account=typeof o==='string'?o:o.account,result=await controller.pause({provider:id,account});
     await activity.stopAccount(account);
     await root.ChatArchiveVaultContext?.working?.(id,account,null).catch(()=>{});
     return result;
    },
    // Compatibility access notifications about a v2 grant have no v3 authority.
    accessReady:o=>o?.expectedDir&&o.provider===id?controller.accessReady(o):controller.inspectCached(o?.account||o)
   });
  }
  if(profile.workingVault)return Object.freeze({...controller,observeAccess,
   async enableTyped(o,dir){
    await controller.enableTyped(o,dir);
    return controller.accessReady({...o,expectedDir:dir});
   },
   async pause(o){
    const result=await controller.pause(o);
    await root.ChatArchiveVaultContext?.working?.(id,o.account,null).catch(()=>{});
    return result;
   }});
  if(!profile.activity)return Object.freeze({...controller,observeAccess,startup:async()=>{await controller.startup();await reconcile();},enable:async o=>{const result=await controller.enable(o);await reconcile();return result;},pause:async o=>{const result=await controller.pause(o);await reconcile();return result;}});
  const activity=root.CAEBackgroundActivity.create({id,monitor:controller,getTab:tabId=>chrome.tabs.get(tabId),
   focused:async tab=>{try{return (await chrome.windows.get(tab.windowId)).focused===true;}catch{return false;}},
   watch:(tabId,enabled)=>chrome.tabs.sendMessage(tabId,{type:'CAE_ACTIVITY_WATCH',enabled},{frameId:0}),
   async identify(tabId){const rpc=transport().connect(tabId,30000);try{return await rpc.call('status',{force:true});}finally{rpc.close();}}
  });
  return Object.freeze({...controller,observeAccess,armTab:activity.armTab,hint:activity.hint,prepareDeletion,completeDeletion,startup:async()=>{await controller.startup();await reconcile();},
   enable:async o=>{const result=await controller.enable(o);await activity.armTab(o.tabId);await reconcile();return result;},
   pause:async o=>{const result=await controller.pause(o);await activity.stopAccount(o.account);await reconcile();return result;}});
 }
 // RETIRE IN C (R05). Keep the accepted ChatGPT engine and its
 // scheduling behavior intact until it passes common-controller parity tests.
 function createLegacyPort(profile){
  const engine=()=>root.ChatArchiveSync;
 const port={id:profile.id,get alarm(){return engine().ALARM;},capabilities:Object.freeze({monitoring:'existing',...profile.observations}),
  startup:()=>engine().startup(),tick:()=>engine().tick(),armTab:id=>engine().armTab(id),
  decodeLegacy:profile.decodeLegacy,
  hint:async(id,e)=>{if(e.evidence!=='hint'||e.action!=='activity'||!['workspace','conversation'].includes(e.entity))return {accepted:false,reason:'unsupported_hint'};
   return engine().signal(id,e.entity==='workspace'?{kind:'workspace',reason:e.reason,projectId:e.projectId}:{conversationId:e.id,projectId:e.projectId,streaming:e.streaming,initial:e.initial,signature:e.signature||'',sampledAt:e.at});},
  enable:o=>engine().enable(o),recoverCheckpoint:o=>engine().recoverCheckpoint(o),pause:a=>engine().pause(a),
  async inspect(a){
   const state=await engine().inspect(a);
   let alarmArmed=null;
   try{if(root.chrome?.alarms?.get)alarmArmed=!!await root.chrome.alarms.get(engine().ALARM);}catch{}
   return {...state,alarmArmed};
  },resume:a=>engine().resume(a),scanNow:a=>engine().scanNow(a),accessReady:(a,expected)=>engine().accessReady(a,expected),probeAccess:(...a)=>engine().probeAccess(...a),
  observeAccess:event=>{for(const c of Object.values(engine()._state()?.workspaces||{}).filter(c=>c.enabled))engine().probeAccess(c.account_id,event).catch(()=>{});}};
  return Object.freeze(port);
 }
 function createPorts({unified=false}={}){
  const registry=R(),profiles=root.CAEProviderBackgroundProfiles||{};
  return registry.list().flatMap(d=>{const p=profiles[d.id];if(!p||p.id!==d.id)return [];
    if(unified&&root.CAEProviderJobProfiles?.[d.id])return [createPollingPort({...p,workingVault:true,unified:true,deletionScope:null})];
    if(d.id===registry.legacy.id&&typeof p.decodeLegacy==='function')return [createLegacyPort(p)];
    if(p.inventory===true)return [createPollingPort(p)];return [];});
 }
 function createWorkingPorts(){
  return Object.values(root.CAEProviderBackgroundProfiles||{}).filter(p=>root.CAEProviderJobProfiles?.[p.id])
   .map(profile=>createPollingPort({...profile,workingVault:true}));
 }
 root.CAEBackgroundServices=Object.freeze({createPorts,createWorkingPorts,createPollingPort,createLegacyPort});
})(globalThis);
