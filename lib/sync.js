/* Opt-in background controller. Durable jobs contain IDs/metadata only.
 * Disk access is serialized with manual export through a cross-context Web Lock.
 * An alarm is a recovery trigger, not a permanently running loop. */
(function(root){
  'use strict';
  const P=ChatArchiveSyncPolicy,V=ChatArchiveVault,S=ChatArchiveSyncSpool,I=P.INTERVALS;
  const compatibility=()=>root.CAEDialogueStorage.legacyCompatibility;
  const STORAGE='cae.background.v2', ALARM='cae-background-v2';
  const providerId=()=>providers.legacy.id;
  const providers=root.ChatArchiveProviders, isChatUrl=providers.isLegacyUrl;
  const has=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  let data=null,loading=null;
  const runtime=root.CAEArchiveJobRuntime,saving=runtime.serial(),policyChange=runtime.serial();
  const armed=new Map(),arming=new Map(),recovering=new Map(),localChecks=new WeakMap();
  let activeWorkspace=null;
  async function load(){
    if(data)return data;
    if(!loading)loading=chrome.storage.local.get(STORAGE).then(x=>{
      const d=x[STORAGE];
      if(d&&d.schema!=='cae.background.v2')throw new Error('Unsupported background settings; no synchronization was started.');
      data=d||{schema:'cae.background.v2',workspaces:{},cooldown_until:0};
      data.workspaces ||= {};
      for(const c of Object.values(data.workspaces))if(c&&!c.enabled)c.sources=false;
      return data;
    }).finally(()=>{loading=null;});
    return loading;
  }
  function persist(){
    const snapshot=JSON.parse(JSON.stringify(data));
    if(JSON.stringify(snapshot).length>4*1024*1024)throw new Error('Background state safety limit exceeded. Pause sync and inspect the Vault.');
    return saving(async()=>{await chrome.storage.local.set({[STORAGE]:snapshot});for(const [account,c]of Object.entries(snapshot.workspaces))if(c?.account_id===account)await root.CAECommonActivity?.record(providerId(),account,'chat_monitoring',c,'legacy').catch(()=>{});});
  }
  function note(c,message,level='info',code=null){
    c.logs ||= [];c.logs.push({at:new Date().toISOString(),level,message:String(message).slice(0,700),...(code?{code}:{})});c.logs=c.logs.slice(-100);
    c.message=String(message).slice(0,700);
  }
  const configPath=c=>V.storage.resourcePath(c.prefix,'sync');
  function diskConfig(c){return {schema:'cae.background-config.v1',account_id:c.account_id,
    enabled:c.enabled,scope:c.scope,enrollment:c.enrollment,sources:!!c.enabled&&!!c.sources,started_at:c.started_at,new_since:c.new_since,
    vault_name:c.vault_name,prefix:c.prefix,updated_at:new Date().toISOString()};}
  async function saveConfig(c,dir,unlock){
    const next=diskConfig(c);let prior=null;
    try{prior=await V.readJson(dir,configPath(c));}catch(e){if(e?.name!=='SyntaxError')throw e;}
    if(prior?.account_id&&prior.account_id!==c.account_id)throw Error('Monitoring configuration belongs to another workspace.');
    if(P.sameDiskConfig(prior,next))return false;
    await V.writeFile(dir,configPath(c),JSON.stringify(next,null,2)+'\n',{requireGuard:true,accountId:c.account_id,guardToken:unlock});return true;
  }
  const timer=runtime.wakeTimer(()=>tick());
  const alarms=runtime.periodic({name:ALARM,minutes:I.alarmMinutes,needed:async()=>{await load();return Object.values(data.workspaces).some(c=>c.enabled||c.pause_receipt_pending);},onIdle:timer.cancel});
  function wake(delay=5000){timer.wake(delay);}
  function validAccount(id){return typeof id==='string'&&/^[a-zA-Z0-9_-]{3,120}$/.test(id);}
  const accessChecks=new Map(),accessFailures=new Map();
  const accessWaitStates=new Set(['permission_required','permission_denied','vault_missing','vault_error','vault_unsupported']);
  const safeError=e=>String(e?.name||'Error').replace(/[^a-zA-Z0-9_]/g,'').slice(0,60)||'Error';
  async function inspectAccess(c,event,options={}) {
    // Serialize probes with explicit rebinds. No handle is sent through runtime
    // messaging; each context restores its own same-origin IndexedDB reference.
    const id=c.account_id,previous=accessChecks.get(id);
    if(previous&&!options.refresh)return previous;
    const cached=accessFailures.get(id);
    if(!options.refresh&&cached&&cached.retryAt>Date.now())return {...cached.result,inactive:!c.enabled};
    if(options.refresh)accessFailures.delete(id);
    const operation=(previous||Promise.resolve()).catch(()=>{}).then(async()=>{
      if(!c.enabled)return {dir:null,worker:{state:'no_handle'},inactive:true};
      let dir=null,worker;
      try {dir=!options.refresh&&cached?.result?.dir?cached.result.dir:await V.restoreWorkspaceDirectory(c.account_id);worker=await V.permissionState(dir);}
      catch(e){worker={state:'error',errorName:safeError(e)};}
      let offscreen={permission:'unsupported',retained:false};
      if(root.ChatArchiveVaultContext?.check){
        try {offscreen=await root.ChatArchiveVaultContext.check(c.account_id,{refresh:!!options.refresh});}
        catch(e){offscreen={permission:'error',retained:false,contextError:safeError(e)};}
      }
      c.access={checkedAt:new Date().toISOString(),worker:worker.state,offscreen:offscreen.permission,
        retained:!!offscreen.retained,holderInstance:offscreen.holderInstance||null,
        errorName:worker.errorName||offscreen.errorName||null,workerErrorName:worker.errorName||null,offscreenErrorName:offscreen.errorName||null,indexError:offscreen.indexError||null,
        contextError:offscreen.contextError||null};
      if(root.ChatArchiveVaultDiagnostics){
        const D=root.ChatArchiveVaultDiagnostics;
        await D.append(c.account_id,event,{worker:worker.state,offscreen:offscreen.permission,
          panel:options.panelState,userActivation:options.userActivation,retained:!!offscreen.retained,
          retainedCount:offscreen.retainedCount,holderInstance:offscreen.holderInstance,
          errorName:c.access.errorName,workerErrorName:c.access.workerErrorName,offscreenErrorName:c.access.offscreenErrorName,panelErrorName:options.panelErrorName,indexError:c.access.indexError,contextError:c.access.contextError,
          contexts:await D.contexts()}).catch(()=>{});
      }
      // Pausing can race with an IndexedDB/IPC wait. Do not leave paused bindings
      // pinned merely because an earlier probe finished after the Pause command.
      if(!c.enabled)await root.ChatArchiveVaultContext?.release?.(c.account_id).catch(()=>{});
      const result={dir,worker,offscreen,inactive:!c.enabled};
      if(worker.state==='error'||offscreen.permission==='error'){
        const attempts=Math.min(5,(cached?.attempts||0)+1);
        accessFailures.set(id,{result,attempts,retryAt:Date.now()+Math.min(900000,60000*2**(attempts-1))});
      }else accessFailures.delete(id);
      return result;
    });
    accessChecks.set(c.account_id,operation);
    try {return await operation;} finally {if(accessChecks.get(c.account_id)===operation)accessChecks.delete(c.account_id);}
  }
  function blockForAccess(c,access) {
    const state=access.worker.state;
    const table={
      prompt:['permission_required','Vault write permission is not active. With a verified local mirror, chat updates can be captured into IndexedDB until access returns.'],
      denied:['permission_denied','Vault write access is denied. No automatic permission requests; queued jobs are retained.'],
      no_handle:['vault_missing','The saved workspace Vault handle is missing. Select the existing Vault again; indexes have not been deleted.'],
      unsupported:['vault_unsupported','File System Access permission checks are unavailable in this context.'],
      error:['vault_error','Vault permission check failed ('+(access.worker.errorName||'Error')+'). This is not reported as a revoked permission.']
    };
    const [status,message]=table[state]||['vault_error','Vault file operation failed although the permission check returned granted.'];
    c.status=status;c.message=message;
    if(access.offscreen?.permission==='granted'&&state!=='granted')
      c.message+=' Offscreen has a grant but the writer does not; no writes were attempted.';
    c.blocked_until=Date.now()+60000;
  }
  async function probeAccess(account,event='diagnostic',options={}) {
    await load();const c=data.workspaces[account];
    if(!c?.enabled)return {enabled:false};
    const a=await inspectAccess(c,event,options);
    return {enabled:c.enabled,...c.access,available:a.worker.state==='granted'};
  }
  async function accessReady(account,expectedDir=null) {
    await load();const c=data.workspaces[account];if(!c?.enabled)return P.publicState(c);
    if(expectedDir)await root.CAEVaultAccess.boundGranted(V,account,expectedDir);
    const a=await inspectAccess(c,'panel_access_ready',{refresh:true,panelState:'granted'});
    if(a.inactive)return P.publicState(c);
    if(expectedDir)await V.verifySameDirectory(expectedDir,a.dir);
    if(!c.enabled)return P.publicState(c);
    if(a.worker.state!=='granted'){blockForAccess(c,a);await persist();return P.publicState(c);}
    // A permission repair must not cancel an HTTP cooldown/auth failure or reset
    // the eligibility cutoff. Only access-related waiting is cleared here.
    if(accessWaitStates.has(c.status)){
      c.blocked_until=0;c.status='queued';c.message='Vault access available; retained jobs may resume.';
      await persist();wake(500);
    }
    return P.publicState(c);
  }
  async function confirmedScope(tabId,expected){
    const t=await chrome.tabs.get(tabId);
    if(!isChatUrl(t.url)||t.discarded)throw new Error('A live ChatGPT tab for this workspace is required.');
    const rpc=root.ChatArchiveJobTransport.legacy().connect(tabId);
    try{const s=await rpc.call('status',{force:true});
      if(!providers.verified(s,expected)){const e=Error('Active ChatGPT workspace does not match this Vault.');e.code='WORKSPACE_CHANGED';throw e;}
      return s;
    }finally{rpc.close();}
  }
  // A metadata-only first export (for example an empty Project) is a valid
  // explicit Vault seed. A random folder or an unindexed JSON is not.
  async function verifiedConfigurationSeed(vault,dir,prefix,account){
    const path=prefix+'/_workspace_configuration.json';
    const record=vault.index.metadata[account+'|'+path];
    if(!record||record.path!==path||!/^[0-9a-f]{64}$/i.test(record.sha256||''))return false;
    const found=await V.lookupFile(dir,path);if(!found)return false;
    const file=await found.handle.getFile();
    if(file.size!==record.bytes||(await V.digestStream(file))!==record.sha256)return false;
    let obj;try{obj=JSON.parse(await file.text());}catch{return false;}
    return obj?.schema==='cae.workspace-configuration.v1'&&obj.active_scope?.account_id===account;
  }
  const noSeed=()=>Error('No verified archive seed found. First export at least one chat or the current workspace configuration to this Vault, or reconnect the existing Vault.');
  async function verifySeed(vault,ledger,dir,prefix,account){
    if(await compatibility().verifiedSeed(V,dir,prefix,ledger.chats))return true;
    return verifiedConfigurationSeed(vault,dir,prefix,account);
  }
  // A policy change is a local control-plane operation. It must not depend on
  // obtaining a physical writer claim. Revalidate the seed under the guard
  // before applying it to disk or using it for background capture.
  function enable(options){return policyChange(()=>applyEnable(options));}
  async function applyEnable(options){
    await load();
    const account=options.accountId;
    if(!validAccount(account))throw Error('Confirm the workspace before enabling background updates.');
    if(!['active','workspace'].includes(options.scope)||!['tracked','tracked_and_new','all'].includes(options.enrollment))
      throw Error('Invalid background policy.');
    const binding=await V.restoreWorkspaceDirectory(account),dir=binding||(!options.requireBoundVault&&await V.restoreDirectory());
    if(!dir||!(await V.hasPermission(dir,false)))throw Error('Choose a Vault and grant write access before enabling sync.');
    await confirmedScope(options.tabId,account);
    const old=data.workspaces[account],parked=await V.restorePausedDirectory?.(account);let buffer=await S.stats(account);
    if(old&&!parked)throw Object.assign(Error('Verify the original checkpoint Vault before enabling monitoring.'),{code:'VAULT_BUFFER_PINNED'});
    if(old&&(buffer.pending>0||buffer.conflicts>0||old.pause_receipt_pending||old.enabled||old.queue?.length)){
      try{await V.verifySameDirectory(parked,dir);}catch{throw Object.assign(Error('Retained captures belong to the original Vault. Reconnect that folder to resolve them before enabling monitoring here.'),{code:'VAULT_BUFFER_PINNED'});}
    }
    if(old?.migration_hold)throw Error('Monitoring is paused for migration.');
    await root.ChatArchiveVaultOnboarding?.assertAllowed(dir,account);
    const reg=await V.registeredWorkspace(dir,account);if(!reg)throw noSeed();
    const prefix=reg.prefix,ledger=await V.readWorkspaceIndex(dir,prefix,account),index=await V.readIndex(dir,prefix,account);
    if(!await verifySeed({index},ledger,dir,prefix,account))throw noSeed();
    const disk=await V.readJson(dir,V.storage.resourcePath(prefix,'sync'));
    if(disk&&(disk.schema!=='cae.background-config.v1'||disk.account_id!==account))
      throw Error('Existing background settings belong to another workspace or use an unknown schema.');
    const same=!!parked&&typeof dir.isSameEntry==='function'&&await dir.isSameEntry(parked);
    if(old?.enabled&&(!same||old.prefix!==prefix))throw Error('Pause background sync before assigning a different Vault.');
    const now=new Date().toISOString(),prior=old&&same&&old.prefix===prefix?old:null;
    if(options.resumeOnly&&(!prior||prior.enabled||prior.migration_hold||prior.started_at!==options.checkpoint||
       prior.scope!==options.scope||prior.enrollment!==options.enrollment||!!prior.paused_sources!==options.sources))
      throw Object.assign(Error('Paused policy changed. Refresh Monitor.'),{code:'POLICY_CHANGED'});
    const samePolicy=prior&&prior.scope===options.scope&&prior.enrollment===options.enrollment;
    if(prior&&(!samePolicy||!!prior.sources!==Boolean(options.sources)||!prior.enabled)){
      // Stop new admission before local reconciliation. No waiting for a
      // running provider transfer or replacing its writer. Its spool remains
      // pinned and will be reconciled on the next authorized cycle.
      prior.enabled=false;prior.sources=false;prior.activation_pending=false;prior.pause_receipt_pending=true;prior.status='disabled';await persist();
      await drainPausedBuffer(prior);buffer=await S.stats(account);
    }
    const cfg={...(samePolicy?prior:{}),account_id:account,display:String(options.display||''),prefix,vault_name:dir.name||'Vault',enabled:true,
      scope:options.scope,enrollment:options.enrollment,sources:Boolean(options.sources),
      started_at:prior?.started_at||disk?.started_at||now,
      new_since:options.enrollment==='tracked_and_new'?(prior?.new_since||disk?.new_since||now):(prior?.new_since||disk?.new_since||null),
      status:'queued',message:'Monitoring enabled; waiting to verify the archive under the writer guard.',tab_id:options.tabId,
      activation_pending:true,pause_receipt_pending:false,queue:samePolicy?(prior.queue||[]):[],catalog:samePolicy?(prior.catalog||[]):[],next_chat_scan:0,next_project_scan:0,next_config_scan:0,blocked_until:Math.max(prior?.blocked_until||0,0),
      pending:samePolicy?(prior.pending||{}):{},hint_checked:samePolicy?(prior.hint_checked||{}):{},missing:prior?.missing||{},source_outcomes:prior?.source_outcomes||{},logs:prior?.logs||[],
      totals:prior?.totals||{},tracked_chats:Object.keys(ledger.chats).length,buffer,local_drain:prior?.local_drain||null};
    await V.rememberPausedDirectory?.(account,dir);
    await V.rememberWorkspaceDirectory(account,dir);
    // Do not let an in-flight run of the superseded policy commit afterwards.
    if(old)old.enabled=false;
    data.workspaces[account]=cfg;await persist();
    await alarms();await armTab(options.tabId);wake(500);
    return P.publicState(cfg);
  }
  // A migration pause is local and reversible, not a new monitoring policy.
  async function suspendMigration(account,id){
    await load();
    const hold=async()=>{
      const c=data.workspaces[account];if(!c)return;
      if(c.migration_hold&&c.migration_hold.id!==id)throw Error('Another migration owns monitoring.');
      if(c.migration_hold&&!c.enabled&&!c.sources)return;
      if(!c.migration_hold)c.migration_hold={id,enabled:!!c.enabled,sources:!!c.sources,status:c.status,message:c.message};
      c.enabled=false;c.sources=false;c.status='disabled';c.message='Paused for Vault migration.';await persist();
    };
    await hold();
    for(const [tab,b] of armed)if(b.account===account){armed.delete(tab);chrome.tabs.sendMessage(tab,{type:'CAE_SYNC_WATCH',enabled:false}).catch(()=>{});}
    const end=Date.now()+30000;
    while(activeWorkspace===account){if(Date.now()>end)throw Error('Current background operation is still draining. Retry preparation.');await sleep(100);}
    const release=await V.acquireLock();await release();
    await hold();await alarms();
  }
  async function restoreMigration(account,id){
    await load();const c=data.workspaces[account];if(!c?.migration_hold)return;
    const h=c.migration_hold;if(h.id!==id)throw Error('Migration monitoring checkpoint mismatch.');
    c.enabled=h.enabled;c.sources=h.enabled&&h.sources;c.status=h.status||'idle';c.message=h.message||'Monitoring restored after migration.';
    delete c.migration_hold;await persist();await alarms();
    if(c.enabled){await armTab(c.tab_id).catch(()=>{});wake(500);}
  }
  function pause(account){return policyChange(()=>applyPause(account));}
  async function applyPause(account){
    await load();const c=data.workspaces[account];if(!c)return P.publicState(null);
    if(c.migration_hold)throw Error('Monitoring is paused for migration.');
    accessFailures.delete(account);
    if(c.enabled)c.paused_sources=!!c.sources;
    c.enabled=false;c.sources=false;c.activation_pending=false;c.writer_retry_at=null;c.pause_receipt_pending=true;c.status='disabled';c.message='Paused by the user.';await persist();
    for(const [id,b]of armed)if(b.account===account){chrome.tabs.sendMessage(id,{type:'CAE_SYNC_WATCH',enabled:false}).catch(()=>{});armed.delete(id);}
    await drainPausedBuffer(c);
    await alarms();
    if(root.ChatArchiveVaultContext?.reconcile)
      await root.ChatArchiveVaultContext.reconcile(Object.values(data.workspaces).filter(x=>x.enabled).map(x=>x.account_id)).catch(()=>{});
    c.access={...c.access,checkedAt:new Date().toISOString(),retained:false,offscreen:'unknown'};
    if(root.ChatArchiveVaultDiagnostics)
      await root.ChatArchiveVaultDiagnostics.append(account,'paused',{retained:false,contexts:await root.ChatArchiveVaultDiagnostics.contexts()}).catch(()=>{});
    await persist();
    // A disabled policy is effective immediately; persist the portable pause
    // receipt when the writer becomes available, without blocking the UI.
    await flushPauseReceipt(c);await alarms();
    return P.publicState(c);
  }
  async function flushPauseReceipt(c){
    if(c.enabled||!c.pause_receipt_pending||data.workspaces[c.account_id]!==c)return;
    let release,shared;
    try{
      const dir=await V.restoreWorkspaceDirectory(c.account_id);
      if(!dir||!await V.hasPermission(dir,false))return;
      const parked=await V.restorePausedDirectory?.(c.account_id);if(!parked)return;try{await V.verifySameDirectory(parked,dir);}catch{return;}
      release=await V.acquireLock(true,{rootHandle:dir,workspaceId:c.account_id});if(!release)return;
      shared=await V.acquireVaultGuard(dir,release,{workspaceId:c.account_id,operation:'pause_monitoring'});
      if(data.workspaces[c.account_id]!==c||c.enabled)return;
      await V.verifySameDirectory(dir,await V.restoreWorkspaceDirectory(c.account_id));
      await saveConfig(c,dir,release);c.pause_receipt_pending=false;await persist();
    }catch(e){if(e.code!=='VAULT_BUSY')note(c,'Pause receipt pending: '+e.message,'warning');}
    finally{try{await shared?.();}finally{await release?.();}}
  }
  async function inspect(account){
    await load();const c=data.workspaces[account],view=P.publicState(c);
    let vaultRelation;try{vaultRelation=root.CAEVaultAccess?await root.CAEVaultAccess.rootRelation(V,account,c?await V.restorePausedDirectory?.(account):null,!!c):undefined;}catch{vaultRelation={state:'unknown',rootName:null,reason:'pin_read_failed'};}
    return {...view,pausedSources:!c?.enabled&&c?.paused_sources===true,vaultRelation,activeWriter:activeWorkspace===account,migrationHeld:!!c?.migration_hold,pauseReceiptPending:!!c?.pause_receipt_pending};
  }
  // Legacy checkpoints may predate the physical pin. No automatic rebinding.
  // The reviewed current directory must contain the exact independent portable
  // checkpoint and a verified archive seed. A copied directory cannot be
  // distinguished by bytes alone; explicit operator confirmation is required.
  function recoverCheckpoint({accountId:account,tabId,confirmed}={}){return policyChange(async()=>{
    await load();const c=data.workspaces[account];
    if(confirmed!==true||!validAccount(account)||!c||c.enabled||c.migration_hold||activeWorkspace===account)throw Error('Pause monitoring and confirm the original physical Vault.');
    await confirmedScope(tabId,account);
    const dir=await root.CAEVaultAccess.boundGranted(V,account);
    if(await V.restorePausedDirectory(account))throw Error('A checkpoint pin already exists; reconnect its original Vault.');
    // Read-only preflight: an unrelated folder must not receive guard
    // directories. Repeat the complete evidence check under the writer guard.
    async function verifyOriginal(){
      const reg=await V.registeredWorkspace(dir,account);
      if(!reg||reg.prefix!==c.prefix||!Number.isFinite(Date.parse(c.started_at)))throw Error('Original checkpoint registration not verified.');
      const disk=await V.readJson(dir,configPath(c));
      if(disk?.schema!=='cae.background-config.v1'||disk.account_id!==account||disk.prefix!==c.prefix||disk.started_at!==c.started_at||
         disk.scope!==c.scope||disk.enrollment!==c.enrollment||(disk.new_since??null)!==(c.new_since??null))throw Error('Original portable monitoring checkpoint does not match. No binding changed.');
      const ledger=await V.readWorkspaceIndex(dir,c.prefix,account),index=await V.readIndex(dir,c.prefix,account);
      if(!await verifySeed({index},ledger,dir,c.prefix,account))throw noSeed();
      const mirror=await S.readMirror(account,c.prefix);
      if(mirror?.disk_index_created_at&&mirror.disk_index_created_at!==index.created_at)throw Error('Retained archive mirror belongs to a different index generation.');
    }
    await verifyOriginal();
    const lock=await V.acquireLock(true,{rootHandle:dir,workspaceId:account});if(!lock)throw Error('Writer busy; retry.');
    let release;
    try{
      release=await V.acquireVaultGuard(dir,lock,{workspaceId:account,operation:'checkpoint_recovery',trigger:'manual'});
      await confirmedScope(tabId,account);await root.CAEVaultAccess.boundGranted(V,account,dir);
      if(c!==data.workspaces[account]||c.enabled||await V.restorePausedDirectory(account))throw Error('Checkpoint changed.');
      await verifyOriginal();
      await confirmedScope(tabId,account);await root.CAEVaultAccess.boundGranted(V,account,dir);
      await V.rememberPausedDirectory(account,dir,{preserve:true});
    }finally{try{await release?.();}finally{await lock();}}
    await flushPauseReceipt(c);await alarms();return inspect(account);
  });}
  async function scanNow(account){return policyChange(async()=>{await load();const c=data.workspaces[account];if(!c?.enabled||c.migration_hold)throw Error('Enable chat monitoring first.');const now=Date.now();if(activeWorkspace===account||Math.max(c.blocked_until||0,data.cooldown_until||0)>now||now-Math.max(P.timestamp(c.last_complete_chat_scan)||0,c.manual_scan_requested_at||0)<I.eventScanMinMs)throw Object.assign(Error('Inventory check is not yet eligible. Retry after the current check or cooldown.'),{code:'API_COOLDOWN'});c.manual_scan_requested_at=now;c.next_chat_scan=0;await persist();wake(500);return inspect(account);});}
  function hasEnabledWorkspaces(){return !!data && Object.values(data.workspaces).some(c=>c.enabled);}
  async function resume(account){
    await load();const c=data.workspaces[account];if(!c?.enabled)return P.publicState(c);
    const a=await inspectAccess(c,'resume',{refresh:true});
    if(a.inactive)return P.publicState(c);
    if(a.worker.state!=='granted'){
      blockForAccess(c,a);await persist();throw new Error(c.message);
    }
    if(accessWaitStates.has(c.status)){
      c.blocked_until=0;c.status='queued';c.message='Vault access restored; resuming queued work.';
    }
    await persist();wake(500);return P.publicState(c);
  }
  async function armTab(tabId){
    await load();if(!Object.values(data.workspaces).some(c=>c.enabled))return false;
    if(arming.has(tabId))return arming.get(tabId);
    const operation=(async()=>{
      let tab;try{tab=await chrome.tabs.get(tabId);}catch{return false;}
      if(!tab.active||!isChatUrl(tab.url)||tab.discarded)return false;
      try{const w=await chrome.windows.get(tab.windowId);if(!w.focused)return false;}catch{}
      if(data.cooldown_until>Date.now())return false;
      const existing=armed.get(tabId);
      if(existing&&Date.now()-existing.verifiedAt<10000)return true;
      const rpc=root.ChatArchiveJobTransport.legacy().connect(tabId);
      try{
        const scope=await rpc.call('status',{force:true});
        const c=data.workspaces[scope.accountId];
        if(!c?.enabled||!scope.observed){armed.delete(tabId);await chrome.tabs.sendMessage(tabId,{type:'CAE_SYNC_WATCH',enabled:false}).catch(()=>{});return false;}
        armed.set(tabId,{account:scope.accountId,verifiedAt:Date.now()});c.tab_id=tabId;
        // A newly active tab may recover a prior lost-tab state. It never clears
        // a server cooldown or changes the configured workspace/Vault binding.
        if(['waiting_for_tab','workspace_changed'].includes(c.status))c.blocked_until=0;
        await persist();
        if(!c.enabled){armed.delete(tabId);await chrome.tabs.sendMessage(tabId,{type:'CAE_SYNC_WATCH',enabled:false}).catch(()=>{});return false;}
        await chrome.tabs.sendMessage(tabId,{type:'CAE_SYNC_WATCH',enabled:true}).catch(()=>{});
        if(c.queue?.some(t=>!t.notBefore||t.notBefore<=Date.now()))wake(500);
        return true;
      }catch{return false;}finally{rpc.close();}
    })().finally(()=>arming.delete(tabId));arming.set(tabId,operation);return operation;
  }
  // A Manifest V3 service worker can be discarded at any time. The armed map
  // is deliberately ephemeral, so restore a previously verified tab binding
  // from durable, workspace-scoped state when the next watch event wakes us.
  // One authenticated scope check per cold binding; never infer the account
  // solely from the page's message payload or a tab ID.
  async function recoverBinding(tabId){
    const bound=armed.get(tabId);if(bound)return bound;
    if(recovering.has(tabId))return recovering.get(tabId);
    const operation=(async()=>{
      await load();
      const now=Date.now();
      const matches=Object.values(data.workspaces).filter(c=>c.enabled &&
        (c.tab_id===tabId || Object.values(c.pending||{}).some(x=>x.tabId===tabId&&x.expires>now)));
      if(matches.length!==1)return null;
      const c=matches[0];
      // Tab reuse, a different workspace, or a discarded tab must never
      // inherit the previous tab's authorization or Vault binding.
      try{await confirmedScope(tabId,c.account_id);}catch{return null;}
      const result={account:c.account_id,verifiedAt:Date.now()};
      armed.set(tabId,result);
      return result;
    })().finally(()=>recovering.delete(tabId));
    recovering.set(tabId,operation);return operation;
  }
  async function signal(tabId,msg){
    await load();const binding=armed.get(tabId)||await recoverBinding(tabId);
    if(!binding)return {accepted:false,reason:'unbound'};
    const c=data.workspaces[binding.account];if(!c?.enabled)return {accepted:false,reason:'disabled'};
    if(msg.kind==='workspace'){
      // This event is only a hint. All network requests still verify scope.
      const now=Date.now();let tab;
      try{tab=await chrome.tabs.get(tabId);if(!tab.active||tab.discarded||!isChatUrl(tab.url))return {accepted:false,reason:'not_foreground'};
        const w=await chrome.windows.get(tab.windowId);if(!w.focused)return {accepted:false,reason:'not_foreground'};}catch{return {accepted:false,reason:'not_foreground'};}
      const reason=['route','sidebar','visible','heartbeat'].includes(msg.reason)?msg.reason:'heartbeat';
      c.foreground_at=now;
      if(ChatArchivePaths.isProject(msg.projectId))c.foreground_project=ChatArchivePaths.canonical(msg.projectId);else delete c.foreground_project;
      if(reason!=='heartbeat'){
        c.foreground_event_at=now;if(reason!=='route')c.foreground_dirty=true;
        if(reason==='route'&&now-(c.foreground_probe_at||0)>=I.activeMinMs)c.foreground_probe_at=0;
        c.foreground_history=[...(c.foreground_history||[]),{at:new Date(now).toISOString(),kind:reason}].slice(-40);
      }
      if(!c.foreground_probe_at||now-c.foreground_probe_at>=I.foregroundMs||reason!=='heartbeat')wake(I.activeDebounceMs);
      await persist();return {accepted:true};
    }
    if(!/^[a-f0-9-]{36}$/i.test(msg.conversationId||''))return {accepted:false,reason:'invalid_id'};
    const id=msg.conversationId;
    c.pending ||= {};
    const prev=c.pending[id];
    const sampledAt=Number(msg.sampledAt)||Date.now();
    if(prev?.sampledAt&&sampledAt<prev.sampledAt)return {accepted:true,stale:true};
    c.pending[id]={tabId,projectId:ChatArchivePaths.canonical(msg.projectId||''),streaming:Boolean(msg.streaming),
      signature:String(msg.signature||'').slice(0,200),sampledAt,lastSignal:Date.now(),fallbackAttempts:0,
      lastFallback:0,expires:Date.now()+2*3600_000};
    // Retain only a bounded set of active / still-finishing chats.
    const keys=Object.keys(c.pending);if(keys.length>12)delete c.pending[keys[0]];
    if(!msg.streaming&&(prev?.signature!==msg.signature||prev?.streaming||!prev)){
      const earliest=Math.max(Date.now()+I.activeDebounceMs,(c.hint_checked?.[id]||0)+I.activeMinMs);
      P.enqueue(c,{id:'hint:'+id,kind:'hint',conversationId:id,projectId:c.pending[id].projectId,
        tabId,notBefore:earliest,followUp:!msg.initial});
      c.status='queued';c.message='Active conversation change detected; checking metadata.';
      wake(I.activeDebounceMs+100);
    }
    await persist();
    return {accepted:true,queued:c.queue.some(t=>t.id==='hint:'+id)};
  }
  function layoutFor(c,known){return compatibility().layout(c,known);}
  function scheduleDue(c,ledger,known,writable=true,periods={}){
    const now=Date.now();
    for(const [id,x]of Object.entries(c.pending||{})){
      if(x.expires<now){delete c.pending[id];continue;}
      // A same-tab route change or a frozen tab can prevent a completion hint.
      // Fall back to a bounded metadata check, never treating an update as proof
      // that an old untracked chat is eligible. Server streaming guards still apply.
      const delay=Math.min(15*60_000,2*60_000*2**Math.min(x.fallbackAttempts||0,4));
      if(x.streaming&&now-(x.lastSignal||0)>60000&&now-(x.lastFallback||x.lastSignal||0)>=delay){
        P.enqueue(c,{id:'pending:'+id,kind:'hint',conversationId:id,projectId:x.projectId,tabId:x.tabId,checkPending:true});
        x.lastFallback=now;x.fallbackAttempts=(x.fallbackAttempts||0)+1;
      }
    }
    root.ChatArchiveBackgroundInventory.schedule(c,ledger,known,writable,now,{...P,INTERVALS:{...I,...periods}});
  }
  function revisionDecision(c,item,record,action,extra={}){
    const fields=V.storage.revisionDifferences?.(item,record)||[];
    c.revision_decisions=[...(c.revision_decisions||[]),{at:new Date().toISOString(),id:item.id,action,fields,...extra}].slice(-40);
  }
  function candidate(c,item,ledger,layout,dir,checkPending=false,forceDetail=false,offline=false){
    if(!item?.id||!P.eligible(c,has(ledger.chats,item.id),item.created))return;
    if(!has(ledger.chats,item.id)&&/^(new chat|untitled chat)$/i.test(String(item.title||'').trim()))
      return; // Wait for the server-generated or user-provided stable title.
    if(c.scope==='active'&&!has(c.pending,item.id)&&!(forceDetail&&has(ledger.chats,item.id))){
      if(has(ledger.chats,item.id)&&!P.sameRevision(item,ledger.chats[item.id]))revisionDecision(c,item,ledger.chats[item.id],'outside_scope');
      return;
    }
    // No filesystem preflight is possible without the Vault. A verified mirror
    // can suppress unchanged body requests, but cannot verify a missing file.
    if(offline&&!forceDetail&&P.sameRevision(item,ledger.chats[item.id]))return; // Capture-contract backfill waits for guarded Vault access.
    item=root.ChatArchiveBackgroundInventory.enrich(c,item,ledger,P);
    const prior=ledger.chats[item.id],required=providers.get(V.storage.providerId)?.dialogueCaptureRevision,seen=localChecks.get(c)?.[item.id];
    if(!offline&&!forceDetail&&required&&prior?.capture_contract_revision===required&&P.sameRevision(item,prior)&&seen?.integrity==='verified'&&seen.key===V.chatCheckKey(prior)&&Date.now()-seen.at>=0&&Date.now()-seen.at<(Date.now()-P.timestamp(item.updated)<86400000?900000:21600000))return;
    // Queue preflight even for matching revisions, so missing local files can
    // be repaired. The preflight is local and must not fetch the chat body.
    P.enqueue(c,{id:'chat:'+item.id,kind:'chat',item,checkPending,forceDetail,notBefore:0});
  }
  function rememberSource(c,job,out){
    c.source_outcomes ||= {};
    const reason=String(out?.reason||'').replace(/https?:\/\/\S+/g,'[URL omitted]').replace(/Bearer\s+\S+/gi,'[auth omitted]').slice(0,400);
    delete c.source_outcomes[job.key];c.source_outcomes[job.key]={status:out?.status||'unknown',name:job.name,
      file_id:job.fileId||null,project_id:job.projectId||null,reason,at:new Date().toISOString(),
      error_code:out?.error_code||null,http_status:out?.http_status||null};
    const keys=Object.keys(c.source_outcomes);if(keys.length>500)delete c.source_outcomes[keys[0]];
  }
  async function projectResult(c,snapshot,vault,known,layout){
    const project=ChatArchiveMeta.normalizeProject(snapshot);
    if (project.workspace_id && project.workspace_id !== c.account_id) throw new Error('Project belongs to another workspace.');
    c.container_registry=await vault.registerContainers(V.storage.containerSpecs([project]));
    layout=layoutFor(c,known);
    const plans=ChatArchiveSources.plan([project],layout);
    const outcomes=[];
    const present=new Set(plans.filter(x=>x.fileId).map(x=>`${c.account_id}|${x.key}`));
    const identities=new Set(plans.map(x=>x.sourceIdentity).filter(Boolean));
    for(const job of plans){
      if(!c.enabled)throw Object.assign(Error('Sync paused.'),{code:'CANCELLED'});
      const key=`${c.account_id}|${job.key}`,old=vault.index.sources[key];
      // Pending Source indexes are not completed archives. They need a
      // verified local recovery pass, not silent exclusion as already saved.
      const eligible=job.fileId&&(old?.pending || P.eligible(c,!!old,job.attachedAt));
      let result={project_id:project.id,file_id:job.fileId,name:job.name,status:'not_tracked',reason:'Excluded by background enrollment policy.'};
      if(old){result={...result,status:old.pending?'pending_recovery':old.deleted_at?'deleted':'skipped',local_path:old.path,sha256:old.sha256,downloaded_bytes:old.bytes};}
      if(c.sources&&eligible){
        const decision=await vault.decideSource(job,c.account_id);
        result={...result,status:decision.status||'queued',reason:decision.reason||null,local_path:decision.path||null};
        if(decision.action==='download'){
          const repair=!!decision.replacingMissing;
          const added=P.enqueue(c,{id:'source:'+job.key,kind:'source',job,repair,notBefore:0});
          rememberSource(c,job,{status:'queued',reason:repair?'Indexed original missing; retrieval scheduled.':'Provider original retrieval scheduled.'});
          if(repair&&added)note(c,'Missing Source queued: '+job.name);
        }else rememberSource(c,job,{status:decision.status||'skipped',reason:decision.reason||null});
      }
      outcomes.push(result);
    }
    for(const [key,old] of Object.entries(vault.index.sources)){
      if(!key.startsWith(c.account_id+'|')||old.project_id!==project.id||present.has(key))continue;
      const jobKey=key.slice(c.account_id.length+1);
      if(c.source_outcomes?.[jobKey]?.status==='awaiting_inventory')
        rememberSource(c,{key:jobKey,projectId:old.project_id,fileId:old.file_id,name:old.name},
          {status:'unavailable',reason:'Original not identified in this Project inventory; local index retained.'});
    }
    ChatArchiveMeta.applyDownloads(project,{results:outcomes});
    const now=new Date().toISOString(),dir=layout.projectPath(project.id,project.name);
    for(const [name,text] of [['_project.md',ChatArchiveMeta.renderProject(project,now)],['_sources.md',ChatArchiveMeta.renderSources(project,now)]]){
      if(!c.enabled)throw Object.assign(Error('Sync paused.'),{code:'CANCELLED'});
      const path=dir+'/'+name;
      const result=await writeConfiguration(c,vault,path,text);
      if(result.status==='conflict')note(c,`Metadata conflict: ${name}`,'warning');
    }
    // Absence is actionable ONLY in a complete successful inventory of an
    // accessible project, with two observations separated by at least one hour.
    const connectorInventoryStable=(snapshot.connectors||[]).every(s=>!s.is_connector_syncable||s.last_sync_status==='completed');
    if(c.sources&&snapshot.connector_scopes_complete===true&&connectorInventoryStable){
      for(const [key,rec]of Object.entries(vault.index.sources)){
        if(!c.enabled)throw Object.assign(Error('Sync paused.'),{code:'CANCELLED'});
        if(!key.startsWith(c.account_id+'|')||rec.project_id!==project.id||rec.deleted_at)continue;
        if(present.has(key)||(rec.source_identity&&identities.has(rec.source_identity))){delete c.missing[key];continue;}
        // Legacy records lack stable connector identity: rotating file IDs could
        // otherwise look like removal. A same-name replacement is conservative.
        if(!rec.source_identity&&plans.some(x=>x.name===rec.name)){delete c.missing[key];continue;}
        const m=c.missing[key];
        if(!m)c.missing[key]={first:Date.now(),last:Date.now()};
        else if(Date.now()-m.first>=3600_000){
          const result={status:'retained pending complete Library and Project reference inventory'};delete c.missing[key];
          note(c,`Removed source ${rec.name}: ${result.status}.`,result.status==='conflict'?'warning':'info');
        }
      }
    }
  }
  // Notify a visible Configuration reader only after a real metadata commit.
  // The counter travels with the existing durable background status; no new
  // polling or storage permission, and no provider content in the notification.
  async function writeConfiguration(c,vault,path,text){
    const r=await root.CAEConfigurationWriter.write(vault,path,text,c.account_id);
    if(r.status==='saved'||r.status==='recovered')c.configuration_revision=(Number.isSafeInteger(c.configuration_revision)?c.configuration_revision:0)+1;
    return r;
  }
  async function process(c,task,ctx){
    const {rpc,vault,ledger,known,dir,offline=false,mirror=null,operationId}=ctx;let layout=ctx.layout;
    const page=async query=>{
      const result=await rpc.call('backgroundPage',{query,expectedAccountId:c.account_id});
      if(!c.enabled)throw Object.assign(Error('Sync paused.'),{code:'CANCELLED'});
      return result;
    };
    const inventory=await root.ChatArchiveBackgroundInventory.process(c,task,{page,ledger,known,offline,P,
      readMetadata:path=>V.readJson(dir,path),writeMetadata:(path,text)=>writeConfiguration(c,vault,path,text),
      writeOverview:()=>root.CAEConfigurationWriter.overview(vault,c.account_id,()=>{if(!c.enabled)throw Object.assign(Error('Sync paused.'),{code:'CANCELLED'});}),
      hasMetadata:path=>has(vault.index.metadata,c.account_id+'|'+path),projectResult:snapshot=>projectResult(c,snapshot,vault,known,layout),
      candidate:(item,checkPending,forceDetail,off)=>candidate(c,item,ledger,layout,dir,checkPending,forceDetail,off),note,wake});
    if(inventory!==null)return inventory;
    switch(task.kind){
      case 'life_check':{
        if(offline)return 'Lifecycle change deferred until Vault access is restored.';
        const id=task.conversationId,m=c.life_missing?.[id],rec=ledger.chats[id];
        if(!m||m.scan!==task.scan||!rec||rec.path!==m.path||rec.sha256!==m.sha256||rec.local_restore_at||rec.deleted_observed_at)return 'Old lifecycle evidence ignored.';
        const out=await rpc.call('conversationLifecycle',{chatId:id,expectedAccountId:c.account_id});
        if(!c.enabled)throw Object.assign(Error('Sync paused.'),{code:'CANCELLED'});
        if(out?.id!==id)throw Error('Unverified conversation lifecycle response.');
        if(out.state==='active'||out.state==='archived'){
          delete c.life_missing[id];
          c.life_available ||= {};delete c.life_available[id];c.life_available[id]={state:out.state,at:Date.now()};
          const keys=Object.keys(c.life_available);if(keys.length>500)delete c.life_available[keys[0]];
          if((out.state==='archived')!==!!rec.archived||out.state==='archived'&&!rec.path.startsWith(c.prefix+'/Archived/Chats/'))
            candidate(c,{id,title:rec.title,projectId:rec.project_id,gptId:rec.gpt_id,gptName:rec.gpt_name,archived:out.state==='archived',updated:rec.updated},ledger,layout,dir,false,true,false);
          return 'Missing conversation remains available; retained.';
        }
        if(c.life_available)delete c.life_available[id];
        if(out.state==='unavailable'&&out.http_status===403){delete c.life_missing[id];return 'Conversation access denied; retained without deletion inference.';}
        const checked=Date.now(),decision=P.absenceObservation(c,m,out,checked);
        if(decision.advanced){
          c.foreground_history=[...(c.foreground_history||[]),{at:new Date(checked).toISOString(),kind:'absence_detail',count:m.direct_count,http_status:out.http_status}].slice(-40);
        }
        if(decision.retry){
          P.enqueue(c,{id:'life-check:'+id+':'+m.direct_count,kind:'life_check',conversationId:id,scan:m.scan,notBefore:checked+I.absenceRetryMs});
          wake(I.absenceRetryMs+100);
        }
        const observations=decision.count;
        if(!decision.move)return 'Conversation absence observation '+observations+'/3; retained.';
        // A fresh targeted move must also establish continued access to the
        // former Project. A lost project or contradictory list entry vetoes it.
        if(out.state!=='deleted'&&m.count<3&&ChatArchivePaths.isProject(rec.project_id)){
          const result=await page({kind:'project_chats',projectId:rec.project_id,cursor:'0',projectName:known.find(p=>p.id===rec.project_id)?.name||''});
          if(result.inventory_valid!==true||result.items.some(item=>item.id===id)){
            delete c.life_missing[id];return 'Project access or absence no longer verified; retained.';
          }
        }
        const moved=await vault.trashChat(id,rec,{at:new Date().toISOString(),evidence:out.state==='deleted'?'provider_flag':'presumed_deleted',observations});
        if(['saved','recovered'].includes(moved.status)){delete c.life_missing[id];c.trash_revision=(c.trash_revision||0)+1;}
        return 'Conversation Trash '+moved.status+': '+rec.title;
      }
      case 'chat':{
        const item=task.item;
        if(!await P.captureAllowed('chatgpt',c.account_id,item))return 'Conversation outside background filter.';
        if(!P.eligible(c,has(ledger.chats,item.id),item.created))return 'Chat excluded by enrollment policy.';
        if(c.pending[item.id]?.streaming&&(!task.checkPending||Date.now()-(c.pending[item.id].lastSignal||0)<60000)){const e=Error('Response still running.');e.code='STILL_STREAMING';throw e;}
        if(offline){
          const cached=await S.metadata(c.account_id,item.id);
          if(cached?.state==='conflict')return 'Buffered conflict retained; chat not re-fetched.';
          if(cached&&!task.forceDetail){
            const updated=P.timestamp(item.updated);
            if(updated!==null&&cached.listed_updated_ms!==null&&updated<=cached.listed_updated_ms)
              return 'Chat already captured in the offline buffer.';
          }
          if(!task.forceDetail&&P.sameRevision(item,ledger.chats[item.id]))
            return 'Unchanged chat omitted from offline capture.';
        }
        if(!offline){c.container_registry=await vault.registerContainers(V.storage.containerSpecs([],[],[item]));layout=layoutFor(c,known);}
        const pre=offline?{action:'fetch'}:await compatibility().inspect(vault,c.account_id,item,layout);
        if(!offline&&(pre.action==='fetch'||task.forceDetail))revisionDecision(c,item,ledger.chats[item.id],pre.action,{forceDetail:!!task.forceDetail});
        if(pre.action==='skip'&&!(task.forceDetail&&pre.status==='skipped')){
          if(pre.status==='conflict')note(c,'Chat identity conflict: '+item.title,'warning');
          return 'Chat '+pre.status+': '+item.title;
        }
        const chat=await rpc.call('chat',{chat:item,expectedAccountId:c.account_id,background:true});const providerReadAt=Date.now();
        if(!c.enabled)throw Object.assign(Error('Sync paused.'),{code:'CANCELLED'});
        if(task.checkPending&&c.pending[item.id])c.pending[item.id].streaming=false;
        // Admission is based on LIST creation date; do not broaden it using
        // the detail's update time or local file timestamps.
        const {output,projectId,project,gptId,gptName}=root.ChatArchiveBackgroundInventory.chatProjection(c,item,chat,ledger,known);
        if(!offline){c.container_registry=await vault.registerContainers(V.storage.containerSpecs([],[],[output]));layout=layoutFor(c,known);}
        const record=root.CAEArchiveStoragePort.capture({...chat,archived:output.archived,projectId,gptId,gptName},{conversationId:item.id,providerId:V.storage.providerId,workspace:c.display,workspaceId:c.account_id});
        const info={workspace:c.display,project,gptId,gptName,exportedAt:record.core.document.exportedAt};
        if(offline){
          const projection=await compatibility().project({writer:V,dir,prefix:c.prefix,document:record.core,renderer:ChatArchiveNormalize,
           info,output,layout,previous:ledger.chats[item.id],forceDetail:task.forceDetail,offline:true});
          if(projection.unchanged)return 'Chat unchanged after event verification: '+item.title;
          const staged=await S.stage(c.account_id,c.prefix,{item,text:projection.text,path:projection.path,projectId,
            vaultId:mirror?.disk_index_created_at||null});
          c.buffer=await S.stats(c.account_id);
          if(staged.status==='captured')c.totals.chats_captured=(c.totals.chats_captured||0)+1;
          for(const w of chat.warnings||[])note(c,item.title+': '+w,'warning');
          return 'Chat '+staged.status+' in local buffer: '+item.title;
        }
        const result=await compatibility().publish({store:vault,writer:V,prefix:c.prefix,account:c.account_id,operationId,record,renderer:ChatArchiveNormalize,info,
          output:{...output,providerReadAt:chat.id===item.id&&V.chatTimestamp(chat.updated)===V.chatTimestamp(item.updated)?providerReadAt:null},
          placement:{display:c.display,projects:[...(c.catalog||[]),...known],containers:c.container_registry||[]},
          check:()=>{if(!c.enabled||data.workspaces[c.account_id]!==c)throw Object.assign(Error('Sync paused.'),{code:'CANCELLED'});}});
        for(const w of chat.warnings||[])note(c,item.title+': '+w,'warning');
        if(result.status==='conflict'){
          const code=result.code||'CONFLICT';
          revisionDecision(c,item,ledger.chats[item.id],'local_conflict',{code});
          note(c,'Chat conflict: '+item.title+'; '+(result.reason||'Existing local file preserved.'),'warning',code);
        }
        if(result.code==='LOCAL_EDIT_REPLACED')note(c,'Chat local edit replaced: '+item.title,'info',result.code);
        c.totals.chats_saved=(c.totals.chats_saved||0)+(result.status==='saved'?1:0);
        return 'Chat '+result.status+': '+item.title;
      }
      case 'source':{
        const job=task.job,key=c.account_id+'|'+job.key;
        if(!c.sources||!P.eligible(c,has(vault.index.sources,key),job.attachedAt)){
          rememberSource(c,job,{status:'not_tracked',reason:'Excluded by background enrollment policy.'});return 'Source excluded by enrollment policy.';
        }
        rememberSource(c,job,{status:'running'});
        const started=Date.now();
        const r=await ChatArchiveVaultTransfer.run([job],{
          vault,expectedAccountId:c.account_id,
          transport:{start:d=>rpc.call('sourceStart',{...d,background:true}),read:()=>rpc.call('sourceRead'),close:()=>rpc.call('sourceClose')},
          limits:{maxFileBytes:I.maxSourceBytes,maxTotalBytes:I.maxSourceBytes,delayMs:0},
          cancelled:()=>!c.enabled||Date.now()-started>210000,
          progress:()=>{}
        });
        const out=r.results[0];
        rememberSource(c,job,out);
        if(out.status==='saved'||out.status==='skipped'&&out.sha256){if(c.source_presence_cooldown)delete c.source_presence_cooldown[key];}
        if(['failed','cancelled'].includes(out.status)){
          const e=Error(out.reason||'Source transfer failed.');e.code=out.error_code;e.httpStatus=out.http_status;e.retryAfterMs=out.retry_after_ms;throw e;
        }

        c.totals.sources_saved=(c.totals.sources_saved||0)+(out.status==='saved'?1:0);
        return 'Source '+out.status+': '+job.name;
      }
      default:throw new Error('Unknown background task.');
    }
  }
  async function drainBuffered(c,vault,ledger,{check=async()=>{},allow=()=>c.enabled,complete=()=>{}}={}){
    // Never require an authenticated ChatGPT tab to flush captured files.
    // The on-disk index and file hashes decide whether a staged update can be
    // committed. A local edit or an unexpected file is retained as a conflict.
    let handled=0;
    const records=await S.pending(c.account_id,2);
    for(const rec of records){
      if(!allow())break;await check();
      const inspected=await compatibility().inspectBuffer(V,vault,c.prefix,rec,ledger.chats[rec.conversation_id]);
      if(!allow())break;await check();
      if(inspected.status==='invalid'){
        await S.finish(c.account_id,rec,'conflict','Buffered Markdown validation failed.');
        note(c,'Unverifiable buffered chat retained for manual inspection.','warning');continue;
      }
      // A paused workspace can be rebound to a different local Vault. A
      // complete capture from the previous Vault must not silently migrate.
      if(inspected.status==='wrong_vault'){
        await S.finish(c.account_id,rec,'conflict','Buffered capture belongs to another Vault.');
        note(c,'Buffered capture belongs to an earlier Vault; it was not written.','warning');continue;
      }
      if(inspected.status==='stale'){
        await S.finish(c.account_id,rec);note(c,'Superseded buffered chat safely discarded.');handled++;complete();continue;
      }
      // The capture was admitted under the workspace policy at capture time;
      // changing that policy does not discard an already captured full response.
      const item=inspected.item;
      c.container_registry=await vault.registerContainers(V.storage.containerSpecs([],[],[item]));
      const layout=layoutFor(c,await vault.knownProjects(c.prefix,c.account_id));
      if(!allow())break;await check();
      const result=await compatibility().publishBuffer(vault,c.account_id,rec,layout,item);
      if(result.status==='conflict'){
        await S.finish(c.account_id,rec,'conflict',result.reason||'Local file changed.');
        note(c,'Buffered chat conflict: existing local file preserved.','warning');
      }else{
        await S.finish(c.account_id,rec);
        if(result.status==='saved'||result.status==='recovered')c.totals.chats_saved=(c.totals.chats_saved||0)+1;
        c.totals.buffer_committed=(c.totals.buffer_committed||0)+1;
        note(c,'Buffered chat '+result.status+' in Vault.');handled++;complete();
      }
    }
    c.buffer=await S.stats(c.account_id);
    return handled;
  }
  // Shared stop/reconfigure drain. Only the existing capture spool may
  // supply bytes; do not re-enter provider reads or ordinary scheduling.
  async function drainPausedBuffer(c){
    const result=await runtime.localDrain({run:async({check,complete})=>{
      c.buffer=await S.stats(c.account_id);if(!c.buffer.pending)return c.buffer.conflicts?'retained':'none';
      const stable=()=>!c.enabled&&data.workspaces[c.account_id]===c;
      const verify=async()=>{check();if(!stable())throw Object.assign(Error('Monitoring policy changed.'),{code:'POLICY_CHANGED'});if(activeWorkspace===c.account_id)throw Object.assign(Error('Writer still running.'),{code:'VAULT_BUSY'});};
      await verify();const dir=await V.restoreWorkspaceDirectory(c.account_id),parked=await V.restorePausedDirectory?.(c.account_id);
      if(!dir||!parked||!await V.hasPermission(dir,false))throw Object.assign(Error('Original Vault unavailable.'),{code:'VAULT_PERMISSION_REQUIRED'});
      await V.verifySameDirectory(parked,dir);
      const lock=await V.acquireLock(true,{rootHandle:dir,workspaceId:c.account_id});if(!lock)throw Object.assign(Error('Writer busy.'),{code:'VAULT_BUSY'});
      let shared;
      try{
        const bound=async()=>{await verify();await V.verifySameDirectory(dir,await V.restoreWorkspaceDirectory(c.account_id));await V.verifySameDirectory(dir,await V.restorePausedDirectory?.(c.account_id));};
        await bound();shared=await V.acquireVaultGuard(dir,lock,{workspaceId:c.account_id,operation:'background_stop_drain'});await bound();
        const reg=await V.registeredWorkspace(dir,c.account_id);
        if(reg?.prefix!==c.prefix)throw Object.assign(Error('Original workspace registration changed.'),{code:'VAULT_STALE'});
        await bound();const vault=await V.openStore(dir,{requireGuard:true,guardToken:lock}),ledger=await vault.useWorkspace(c.prefix,c.account_id);
        await drainBuffered(c,vault,ledger,{check:bound,allow:stable,complete});c.buffer=await S.stats(c.account_id);
        return c.buffer.pending||c.buffer.conflicts?'retained':'complete';
      }finally{try{await shared?.();}finally{await lock();}}
    }});
    c.local_drain=result;
    // A refused publication must not turn Pause into an activation or hide
    // the original buffer. A later authorized cycle may replay it.
    try{c.buffer=await S.stats(c.account_id);}catch{}
    await persist();
  }
  const OFFLINE_KINDS=new Set(['projects','chats','project_chats','hint','chat']);
  // Only read-only inventory tasks may run against the detached snapshot.
  const READ_ONLY_INVENTORY=new Set(['config_identity','config_gpts','config_plugins','config_schedules','foreground_probe','life_projects','hint','chats','project_chats']);
  const taskPriority=t=>t.kind==='hint'?0:t.kind==='life_check'?1:t.kind==='foreground_probe'?2:t.life?3:t.kind==='chat'?4:t.kind==='source'&&t.repair?4:t.kind==='source'?6:5;
  async function runWorkspace(c){
    if(!c.enabled)return;
    const now=Date.now();
    let processed=0,lastTask=null,schedulerCode=null;
    const invalid=(c.queue||[]).filter(x=>['project_chats','project','connectors'].includes(x.kind)&&!ChatArchivePaths.isProject(x.projectId));
    if(invalid.length){
      c.queue=c.queue.filter(x=>!invalid.includes(x));
      note(c,`Removed ${invalid.length} invalid Project API jobs left by legacy GPT classification; regular chat enumeration remains active.`,'warning');
    }
    if(Array.isArray(c.catalog))c.catalog=c.catalog.filter(x=>ChatArchivePaths.isProject(x?.id));
    // Local drain must run even during a ChatGPT API cooldown, after tab loss,
    // or while a previously full buffer waits to be written to the Vault.
    // Only the later NETWORK phase honors blocked_until and cooldown_until.
    const apiBlocked=c.blocked_until>now&&!accessWaitStates.has(c.status)&&
      !['buffering','buffered_waiting_for_vault','buffer_conflict'].includes(c.status);
    const access=await inspectAccess(c,'background_preflight');
    if(access.inactive||!c.enabled)return;
    const parked=await V.restorePausedDirectory?.(c.account_id);
    if(!parked){c.status='workspace_changed';c.message='Original checkpoint Vault requires explicit verification. Pause monitoring to review it.';await persist();return;}
    if(parked&&access.dir){try{await V.verifySameDirectory(parked,access.dir);}catch{c.status='workspace_changed';c.message='Retained capture Vault binding changed; reconnect the original folder.';await persist();return;}}
    const writable=access.worker.state==='granted';
    if(c.activation_pending&&!writable){blockForAccess(c,access);await persist();return;}
    let dir=writable?access.dir:null,unlock=null,shared=null,rpc=null,vault=null,ledger=null,known=null,mirror=null,inventoryOnly=false;
    const operationId=writable?root.crypto.randomUUID():null;
    try{
      if(writable){
        unlock=await V.acquireLock(true,{rootHandle:dir,workspaceId:c.account_id});
        if(!unlock){schedulerCode='VAULT_BUSY';c.writerIssue='busy';c.writer_retry_at=Date.now()+I.alarmMinutes*60000;c.status='manual_export';c.message='Waiting for another Vault writer.';return;}
        shared=await V.acquireVaultGuard(dir,unlock,{workspaceId:c.account_id,jobId:operationId,operation:'background_update',trigger:c.foreground_at&&Date.now()-c.foreground_at<I.foregroundFreshMs?'foreground':'alarm',queued:c.queue?.length||0});
        if(!c.enabled||data.workspaces[c.account_id]!==c)return;
        c.writerIssue=null;c.writer_retry_at=null;vault=await V.openStore(dir,{requireGuard:true,guardToken:unlock});
        ledger=await vault.useWorkspace(c.prefix,c.account_id);
        known=await vault.knownProjects(c.prefix,c.account_id);c.container_registry=vault.containerRows;
        if(c.activation_pending){
          if(!await verifySeed(vault,ledger,dir,c.prefix,c.account_id)){
            c.status='needs_seed';c.message=noSeed().message;c.enabled=false;c.sources=false;c.activation_pending=false;return;
          }
          if(!c.enabled||data.workspaces[c.account_id]!==c)return;
          await S.seed(c.account_id,c.prefix,ledger,known,vault.index);
          if(!c.enabled||data.workspaces[c.account_id]!==c)return;
          await saveConfig(c,dir,unlock);c.activation_pending=false;c.pause_receipt_pending=false;await persist();
        }
        if(!Object.keys(ledger.chats).length &&
           !(await verifiedConfigurationSeed(vault,dir,c.prefix,c.account_id))){
          c.enabled=false;c.sources=false;c.status='needs_seed';
          note(c,'No verified chat or configuration seed remains in this Vault.','warning');return;
        }
        // Any previously missed manual export is now visible in the disk
        // ledger. Drain first; then make its new state available offline.
        const recovered=await drainBuffered(c,vault,ledger);
        if(recovered)note(c,'Buffered updates reconciled with the on-disk index.');
        try{mirror=await S.seed(c.account_id,c.prefix,ledger,known,vault.index);}
        catch(error){
          // Lack of local mirror is a degraded offline capability, never a
          // reason to disable healthy, already-authorized Vault writes.
          note(c,'Could not refresh offline mirror: '+(error.message||String(error)),'warning');
        }
        if(c.status==='buffer_full')c.blocked_until=0;
        c.tracked_chats=Object.keys(ledger.chats).length;
        if(c._last_vault_permission!=='granted'){
          // Connector snapshots captured before an access interruption are not
          // valid post-recovery inventories. Reset incomplete inventories and
          // any removal observations; do not quarantine from stale evidence.
          c.queue=c.queue.filter(t=>!['projects','connectors','source','personalization'].includes(t.kind));
          c.missing={};c.life_missing={};c.life_available={};root.ChatArchiveBackgroundInventory.abortLife(c,'interrupted');
          c.queue=c.queue.filter(t=>!t.life&&t.kind!=='life_check');c.next_chat_scan=0;
          c.next_project_scan=0;
          c._last_vault_permission='granted';
        }
      }else{
        mirror=await S.readMirror(c.account_id,c.prefix);
        if(!mirror||(!Object.keys(mirror.chats||{}).length&&!mirror.disk_index_created_at)){
          blockForAccess(c,access);
          c.message+=' No verified local workspace mirror is available: grant access once to initialize it.';
          c.buffer=await S.stats(c.account_id);
          return;
        }
        ledger={schema:V.storage.workspaceSchema,account_id:c.account_id,chats:mirror.chats};
        known=mirror.known||[];c.tracked_chats=Object.keys(ledger.chats).length;
        c._last_vault_permission=access.worker.state;
        if(!apiBlocked)c.blocked_until=0;
        if(!apiBlocked)c.status='buffering';
        c.message=apiBlocked?'API backoff is active; existing captures remain buffered.':
          'Vault is '+access.worker.state+'; capturing eligible chats in IndexedDB.';
      }
      if(writable){
        const missing=await P.checkTrackedSources(c,vault.index.sources,async r=>{
          if(!V.validPath(r.path)||!r.path.startsWith(c.prefix+'/'))return 'unknown';
          const loc=await V.lookupFile(dir,r.path);if(!loc)return 'missing';
          const file=await loc.handle.getFile();return Number.isSafeInteger(r.bytes)&&file.size!==r.bytes?'size_mismatch':'present';
        });
        for(const x of missing){
          const job={key:x.key.slice(c.account_id.length+1),fileId:x.record.file_id,projectId:x.record.project_id,name:x.record.name};
          rememberSource(c,job,{status:'awaiting_inventory',reason:x.state+'; early project inventory requested.'});
          note(c,'Local Source '+x.state+': '+x.record.name+'; checking Project inventory.');
        }
      }
      const layout=layoutFor(c,known);
      if(writable&&c.life_scheduler_revision!==1){
        root.ChatArchiveBackgroundInventory.abortLife(c,'interrupted');c.life_missing={};c.life_available={};
        c.queue=c.queue.filter(t=>!t.life&&t.kind!=='life_check');c.next_chat_scan=0;c.life_scheduler_revision=1;
      }
      if(writable){const binding=c.prefix+'|'+(vault.index.created_at||ledger.created_at||'');
        if(c.life_binding!==binding){c.life_binding=binding;delete c.integrityChecks;c.life_missing={};c.life_available={};root.ChatArchiveBackgroundInventory.abortLife(c,'interrupted');c.queue=c.queue.filter(t=>!t.life&&t.kind!=='life_check');c.next_chat_scan=0;}}
      delete c.integrityChecks;
      if(writable){const rows=Object.values(ledger.chats).filter(r=>r&&!r.deleted_observed_at&&!r.local_restore_at&&!r.purge_pending),required=providers.get(V.storage.providerId)?.dialogueCaptureRevision;const current=rows.filter(r=>r.capture_contract_revision===required).length;c.captureProgress={indexed:rows.length,contractCurrent:current,contractPending:rows.length-current,at:Date.now()};}
      if(writable){localChecks.set(c,await V.readChatChecks(dir,c.prefix,c.account_id,ledger.chats));}else localChecks.delete(c);
      const prefs=await runtime.savedOptions(providerId(),c.account_id);
      c.source_interval_ms=(prefs?.sourceHours||6)*3600000;
      scheduleDue(c,ledger,known,writable,await P.cadence('chatgpt',c.account_id));await persist();
      const due=()=>c.queue.filter(t=>(t.notBefore||0)<=Date.now() && (writable||!t.life&&OFFLINE_KINDS.has(t.kind)));
      if(!due().length){
        c.buffer=await S.stats(c.account_id);
        if(apiBlocked || data.cooldown_until>Date.now())return;
        if(!writable){c.status=c.buffer.pending?'buffered_waiting_for_vault':
          (access.worker.state==='denied'?'permission_denied':access.worker.state==='no_handle'?'vault_missing':'permission_required');
          c.message=c.buffer.pending?c.buffer.pending+' chat updates captured locally; waiting for Vault write permission.':
            'Vault is unavailable. Conversation discovery remains enabled using the verified local mirror.';
        }else {c.status=c.buffer.conflicts?'buffer_conflict':'idle';
          c.message=c.buffer.conflicts?'Local buffered conflicts require review.':'Waiting for changes or the next metadata check.';}
        return;
      }
      // A recovered Vault grant is sufficient to flush the queue, even if the
      // user has closed every ChatGPT tab. API tasks need a verified live tab.
      if((apiBlocked&&c.blocked_until>Date.now())||data.cooldown_until>Date.now()){
        if(data.cooldown_until>Date.now())c.status='cooldown';
        c.message='API requests are deferred; captured updates remain stored locally.';
        return;
      }
      let tab;try{tab=await chrome.tabs.get(c.tab_id);}catch{}
      if(!tab||tab.discarded||!isChatUrl(tab.url)){
        c.status='waiting_for_tab';c.message='Open a ChatGPT tab in this workspace. Captured updates are retained.';
        c.blocked_until=Date.now()+60000;return;
      }
      // Inventory pages only produce durable scheduler work, never archive bytes.
      // Release both locks before provider access; a later write tick opens the
      // current verified index afresh. The guarded path processes one task.
      if(writable&&READ_ONLY_INVENTORY.has(due().sort((a,b)=>taskPriority(a)-taskPriority(b))[0]?.kind)){
        await shared();shared=null;await unlock();unlock=null;inventoryOnly=true;vault=null;
      }
      rpc=root.ChatArchiveJobTransport.legacy().connect(tab.id);
      const scope=await rpc.call('status',{force:true});
      if(!providers.verified(scope,c.account_id)){
        c.status='workspace_changed';c.message='Workspace mismatch; no archive requests were made.';
        c.blocked_until=Date.now()+60000;return;
      }
      c.status=writable?'running':'buffering';c.last_run=new Date().toISOString();await persist();
      const start=Date.now();
      while(c.enabled&&processed<(shared?1:I.maxTasks)&&Date.now()-start<I.maxTickMs){
        const task=due().sort((a,b)=>taskPriority(a)-taskPriority(b))[0];if(!task||inventoryOnly&&!READ_ONLY_INVENTORY.has(task.kind))break;
        if(processed&&await root.ChatArchiveTrashJobs?.ready())break;
        const token=task.id,revision=task._revision;lastTask={kind:task.kind,status:'started'};
        try{
          if(shared)await V.writerStage?.('task_begin',{task:task.kind},unlock);
          const message=await process(c,task,{rpc,vault,ledger,known,layout,dir,offline:!writable,mirror,operationId});
          c.queue=c.queue.filter(t=>t.id!==token||t._revision!==revision);
          if(shared)await V.writerStage?.('task_complete',{task:task.kind},unlock);lastTask.status='complete';note(c,message);c.tracked_chats=Object.keys(ledger.chats).length;
        }catch(error){
          if(shared)await V.writerStage?.('task_failed',{task:task.kind,error},unlock);
          lastTask={kind:task.kind,status:'deferred',code:String(error.code||error.name||'Error').replace(/[^A-Za-z0-9_]/g,'').slice(0,60),http_status:Number.isInteger(error.httpStatus)?error.httpStatus:null};
          if(['NotAllowedError','SecurityError'].includes(error.name)){
            const newAccess=await inspectAccess(c,'write_permission_error');
            blockForAccess(c,newAccess);
            task.notBefore=Date.now()+60000;
            await persist();break;
          }
          if(error.code==='SPOOL_FULL'||error.code==='SPOOL_CONFLICT'||error.name==='QuotaExceededError'){
            c.status=error.code==='SPOOL_CONFLICT'?'buffer_conflict':'buffer_full';
            task.notBefore=Date.now()+5*60_000;
            c.blocked_until=task.notBefore;
            note(c,'Offline buffer cannot accept this chat: '+(error.message||error.name)+'. No captured items were removed.','warning');
            await persist();break;
          }
          task.attempts=(task.attempts||0)+1;
          if(task.kind==='source')rememberSource(c,task.job,{status:task.attempts>=5?'failed':'retry_wait',reason:error.message,error_code:error.code,http_status:error.httpStatus});
          if(error.code==='STILL_STREAMING'){
            task.notBefore=Date.now()+60000;
            if(task.attempts>120){c.queue=c.queue.filter(t=>t.id!==token);note(c,'Pending chat exceeded the two-hour retry bound.','warning');}
            c.message='Waiting for a pending response.';
          }else if(error.code==='CANCELLED'&&!c.enabled)break;
          else if(error.code==='UNSUPPORTED_FILENAME'){
            // A deterministic browser filename refusal cannot be repaired by
            // replaying the same request; record it as a per-Source failure.
            c.queue=c.queue.filter(t=>t.id!==token);
            c.totals.failed=(c.totals.failed||0)+1;
            if(task.kind==='source'&&task.job?.key)
              rememberSource(c,task.job,{status:'failed',error_code:'UNSUPPORTED_FILENAME',reason:error.message});
            note(c,'Source filename rejected by Chrome/Edge after safe alias; task retained in diagnostics, not retried.','warning');
          }else if(error.code==='API_COOLDOWN'||[429,502,503,504].includes(error.httpStatus)){
            const deadline=Date.now()+P.retryDelay(error,task.attempts);
            data.cooldown_until=deadline;c.blocked_until=deadline;task.notBefore=deadline;c.status='cooldown';
            note(c,'Server cooldown; queued jobs retained until '+new Date(deadline).toISOString()+'.','warning');
            await persist();break;
          }else if(/timed?\s*out|timeout|receiving end does not exist/i.test(error.message||'')){
            task.notBefore=Date.now()+Math.min(15*60_000,P.backoff(task.attempts));
            c.status='waiting_for_tab';c.blocked_until=task.notBefore;
            note(c,'Background API unavailable after tab suspension; task retained for a later verified tab activation.','warning');
            await persist();break;
          }else if(['foreground_probe','life_check'].includes(task.kind)&&error.httpStatus===403){
            if(task.kind==='life_check')delete c.life_missing[task.conversationId];
            c.queue=c.queue.filter(t=>t.id!==token);note(c,'Foreground inventory access denied; no absence inferred.','warning');
          }else if(task.life&&error.httpStatus===403){
            root.ChatArchiveBackgroundInventory.abortLife(c,'partial','http_403');note(c,'Lifecycle inventory access denied; no absence inferred.','warning');
          }else if(error.code==='AUTH_REQUIRED'||[401,403].includes(error.httpStatus)){
            c.status='authorization_required';c.blocked_until=Date.now()+5*60_000;task.notBefore=c.blocked_until;
            note(c,'Authorization rejected the request; queue retained.','warning');await persist();break;
          }else{
            task.notBefore=Date.now()+P.backoff(task.attempts);
            note(c,(error.message||String(error))+'; task '+task.kind+' deferred.','warning');
            if(task.attempts>=5){c.queue=c.queue.filter(t=>t.id!==token);if(task.life)root.ChatArchiveBackgroundInventory.abortLife(c,'failed',lastTask.code);c.totals.failed=(c.totals.failed||0)+1;
              note(c,'Retry limit reached. The next scheduled inventory may rediscover this item.','warning');}
          }
        }
        await persist();processed++;
        if(c.enabled&&!shared&&processed<I.maxTasks&&due().length)await sleep(I.requestGapMs);
      }
      c.buffer=await S.stats(c.account_id);
      if(c.status==='running')c.status=c.buffer.conflicts?'buffer_conflict':'idle';
      if(c.status==='buffering'){
        c.status=c.buffer.pending?'buffered_waiting_for_vault':
          (access.worker.state==='denied'?'permission_denied':access.worker.state==='no_handle'?'vault_missing':'permission_required');
        c.message=c.buffer.pending?c.buffer.pending+' complete chat updates safely captured locally; waiting for Vault.':
          'Waiting for changes. Vault grant is unavailable; local mirror is active.';
      }
      if(writable&&shared&&!c.migration_hold&&data.workspaces[c.account_id]===c)await saveConfig(c,dir,unlock);
    }catch(e){
      schedulerCode=String(e.code||e.name||'Error').replace(/[^A-Za-z0-9_]/g,'').slice(0,60);
      c.writer_retry_at=e.code==='VAULT_BUSY'&&!e.claimReview?Date.now()+I.alarmMinutes*60000:null;
      c.writerIssue=e.code==='VAULT_BUSY'?(e.claimReview?'review':'busy'):['VAULT_GUARD_UNAVAILABLE','VAULT_GUARD_RELEASE'].includes(e.code)?'review':null;
      if(e.code==='VAULT_ONBOARDING'){c.status='migration_required';c.message=e.message;c.blocked_until=Date.now()+60000;}
      else if(['VAULT_BUSY','VAULT_STALE'].includes(e.code)){c.status='manual_export';c.message=e.message;c.blocked_until=Date.now()+60000;}
      else if(['NotAllowedError','SecurityError'].includes(e.name))blockForAccess(c,await inspectAccess(c,'vault_operation_error'));
      else if(/timed?\s*out|timeout|receiving end does not exist/i.test(e.message||'')){
        c.status='waiting_for_tab';c.blocked_until=Date.now()+60000;
        note(c,'ChatGPT tab became unresponsive while backgrounded; waiting for reconnection.','warning');
      }else{c.status='error';c.blocked_until=Date.now()+P.backoff(1);note(c,e.message||String(e),'warning');}
    }finally{
      localChecks.delete(c);rpc?.close();try{await shared?.();}catch(e){c.writerIssue='review';c.status='vault_error';note(c,e.message,'warning');}finally{if(unlock)await unlock();}
      c.scheduler_history=[...(c.scheduler_history||[]),{at:new Date().toISOString(),duration_ms:Date.now()-now,status:c.status,
        processed,queued:c.queue?.length||0,permission:access.worker.state,last_task:lastTask,error_code:schedulerCode,next_chat_scan:c.next_chat_scan||null,
        writer_retry_at:c.enabled&&c.writerIssue==='busy'?c.writer_retry_at||null:null,blocked_until:c.blocked_until>Date.now()?c.blocked_until:null,cooldown_until:data.cooldown_until>Date.now()?data.cooldown_until:null}].slice(-120);await persist();
      if(writable&&c.enabled&&!c.writerIssue&&c.buffer?.pending>0)wake(5000);
      if(writable&&c.enabled&&!c.writerIssue&&['idle','running','queued'].includes(c.status)&&c.blocked_until<=Date.now()&&data.cooldown_until<=Date.now()&&c.queue?.some(t=>(t.notBefore||0)<=Date.now()))wake(I.requestGapMs);
      // Keep a foreground queue responsive without replacing the recovery alarm
      // or hammering an inaccessible provider / contended writer.
      if(writable&&c.enabled&&c.foreground_at>0&&Date.now()-c.foreground_at<I.foregroundFreshMs&&
        !c.writerIssue&&['idle','running','queued'].includes(c.status)&&c.blocked_until<=Date.now()&&data.cooldown_until<=Date.now()){
        const next=(c.queue||[]).filter(t=>t.life||['hint','life_check','foreground_probe','chat'].includes(t.kind)).map(t=>t.notBefore||0);
        if(next.length)wake(Math.max(I.requestGapMs,Math.min(...next)-Date.now()+100));
      }
    }
  }
  const monitoring=runtime.monitorController({
    async load(){
      await load();
      if(await root.ChatArchiveTrashJobs?.ready()){root.ChatArchiveTrashJobs.wake();wake(2000);return [];}
      if(root.ChatArchiveManualJobs?.isRunning?.()){wake(2000);return [];}
      for(const c of Object.values(data.workspaces))if(c.pause_receipt_pending&&!c.enabled)await flushPauseReceipt(c);
      return Object.values(data.workspaces);
    },
    eligible:c=>c.enabled,
    async run(c){activeWorkspace=c.account_id;try{await runWorkspace(c);}finally{activeWorkspace=null;}},
    async settle(repeat){await alarms();if(repeat)wake(500);}
  });
  const tick=monitoring.tick;
  let starting=null;
  function startup(){
    if(starting)return starting;
    const work=(async()=>{
      await load();await alarms();
      const enabled=Object.values(data.workspaces).filter(c=>c.enabled);
      if(root.ChatArchiveVaultContext?.reconcile)
        await root.ChatArchiveVaultContext.reconcile(enabled.map(c=>c.account_id)).catch(()=>{});
      if(!enabled.length)return;
      // Rehydrate EVERY enabled workspace, not just the visible ChatGPT tab.
      for(const c of enabled){
        const a=await inspectAccess(c,'worker_start');
        if(!a.inactive&&a.worker.state!=='granted')blockForAccess(c,a);
      }
      await persist();
      const tabs=await chrome.tabs.query({active:true,lastFocusedWindow:true});
      for(const tab of tabs)if(isChatUrl(tab.url))await armTab(tab.id);
    })().finally(()=>{if(starting===work)starting=null;});
    starting=work;return work;
  }
  async function deferNetwork(until){
    await load();data.cooldown_until=Math.max(data.cooldown_until||0,until||0);await persist();
  }
  root.ChatArchiveSync={deferNetwork,isRunning:monitoring.isRunning,ALARM,STORAGE,enable,pause,inspect,armTab,signal,tick,startup,alarms,wake,
    resume,scanNow,recoverCheckpoint,hasEnabledWorkspaces,probeAccess,accessReady,suspendMigration,restoreMigration,
    // Dependency-free policy tests plus controller integration use the same entrypoints.
    _state:()=>data};
})(globalThis);
