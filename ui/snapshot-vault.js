/* Common UI for profile-bound manual Vault operations and read-only diagnostics.
 * Backend owns job authority. No provider endpoint or raw response handling. */
(function(root){'use strict';
 const $=id=>document.getElementById(id),active=new Set(['queued','running','waiting','paused']);
 function attach({descriptor,context,verify,status,route,selected,resources,onChange,onCatalog,onBindingChange,accepted,monitorState,libraryState,openSettings,onAccessReady}){
  const p=root.CAEProviderStorageProfiles?.[descriptor.id];if(!p||!root.ChatArchiveVault)return null;
  const V=root.CAEVaultAccess.providerWriter(descriptor.id),surface=document.body.dataset.surface;
  let dir=null,candidate=null,permission='unknown',accessError=null,jobKnown=false,repairing=false,scopeKey=null,job=null,downloadJob=null,downloadKnown=false,integrity=null,reviewed=null,generation=0,poll=null,lifecycleReview=null,fullReview=null;
  const txt=(id,t)=>{if($(id))$(id).textContent=t;},enable=(id,on)=>{if($(id))$(id).disabled=!on;},show=(id,on)=>$(id)?.classList.toggle('hidden',!on);
  const options=c=>({provider:descriptor.id,account:c.scope.accountId,tabId:c.tab.id});
  const displayedJob=()=>downloadJob?.active?downloadJob:active.has(job?.status)?job:downloadJob&&(!job||String(downloadJob.updatedAt||'')>String(job.updated_at||''))?downloadJob:job;
  const snapshot=()=>({dir,candidate,permission,job,jobKnown,manualJob:displayedJob(),manualKnown:jobKnown&&downloadKnown,accessError,repairing,trashJobs:trash.snapshot().jobs,trashKnown:trash.snapshot().known});
  const monitorActive=()=>monitorState?.()?.enabled;
  const pinned=()=>trash.snapshot().jobs.some(j=>j.active)||active.has(job?.status)||monitorActive()===true||libraryState?.()?.enabled===true||active.has(libraryState?.()?.job?.status);
  const repairNeeded=()=>!!dir&&(permission!=='granted'||root.CAEVaultAccess.needsBackgroundRepair(monitorState?.(),job,libraryState?.()));
  function assert(c){const now=context();if(!c?.scope||c.epoch!==now.epoch||c.scope.accountId!==now.scope?.accountId||c.tab.id!==now.tab?.id)throw Error('Workspace changed.');return c;}
  async function command(action,c,extra={},kind='manual'){
   assert(c);
   const payload={...options(c),...extra};
   const result=await root.CAEUIState.archiveCommand(kind,action,payload);
   assert(c);return result;
  }
  const exportCommand=(action,c,extra)=>command(action,c,extra,'export');
  const trashCommand=(action,c,extra)=>command(action,c,extra,'trash');
  const trash=root.CAEUITrashController.attach({provider:descriptor.id,legacyProvider:root.ChatArchiveProviders.legacy.id,writer:()=>V,profile:p.profile,surface,
   binding:()=>{const c=context();return c.scope?{account:c.scope.accountId,context:c.epoch,tabId:c.tab?.id,dir,permission}:null;},
   canWrite:()=>permission==='granted'&&!repairing,
   command:(action,b,extra)=>{const c=context();if(c.epoch!==b.context||c.scope?.accountId!==b.account||c.tab?.id!==b.tabId)throw Error('Workspace changed.');return trashCommand(action,c,extra);},
   notice:()=>{if(document.body.dataset.uiView==='trash')root.CAEUIState.paintNotice(document,{view:'trash',surface});},
   status,fail:e=>status(e.message),onChange:()=>onChange?.(),onJobsChanged:()=>onCatalog?.()});
  function controls(){const c=context(),bound=!!c.scope&&!!dir&&permission==='granted'&&!repairing,busy=active.has(job?.status);const repair=repairNeeded(),verified=!!c.scope,access=root.CAEUIState.paintVault(document,{dir,candidate,permission,verified,repair,backgroundGranted:monitorState?.()?.enabled===true&&monitorState()?.access?.worker==='granted'&&monitorState()?.access?.offscreen==='granted',surface});txt('folderStatus',access.folderLabel);txt('authorizeVault',access.authorizeLabel);txt('pickFolder',dir&&pinned()&&repair?'Reselect original Vault…':dir?'Change Vault…':'Choose Vault…');$('reconnect')?.classList.toggle('required-action',!verified);$('pickFolder')?.classList.toggle('required-action',!dir||repair);$('toolsReconnectVault')?.classList.toggle('required-action',!bound||repair);for(const id of ['quickVault'])enable(id,!!c.scope&&!!c.scope.currentId&&!busy&&!!dir&&!repairing);for(const id of ['outputFolder','snapshotSettings','snapshotFull','scanVaultIntegrity','reviewWriterClaims','exportWriterClaimsDiagnostics','exportWriterTransactions','downloadManualAudit','exportAccessDiagnostics','copyAccessDiagnostics','downloadLibraryDiagnostics','downloadLibraryCatalog'])enable(id,bound);enable('snapshotSettings',bound&&!busy);enable('snapshotFull',bound&&!busy);enable('reviewReconciliation',bound&&!busy);enable('reloadTrash',bound&&!busy);enable('reconcileWriterReceipts',bound&&!busy);enable('pickFolder',verified&&!repairing&&(!pinned()||repair));txt('vaultChangeHint',pinned()&&!repair?'Pause monitoring and finish or stop pending jobs before changing Vault. Existing files stay in their original location.':'');enable('vaultFolderInfo',!!dir);enable('disconnectVault',verified&&!!dir&&!repairing&&!pinned()&&jobKnown);const actions=$('vaultConnectionActions');if(actions&&actions.dataset.bound!==String(!!dir)){actions.dataset.bound=String(!!dir);actions.open=!dir;}enable('toolsReconnectVault',verified&&!repairing&&!!(dir||candidate));enable('authorizeVault',verified&&!repairing&&!!(dir||candidate));show('authorizeVault',!!candidate&&(!bound||repair));enable('openStableSettings',verified&&surface!=='options');if($('headerReconnect')&&repairing)$('headerReconnect').disabled=true;enable('downloadVaultIntegrity',!!integrity);enable('exportAccessDiagnostics',verified);enable('copyAccessDiagnostics',verified);enable('downloadManualAudit',verified);const shown=displayedJob(),usesManualQueue=(shown?.destination==='download'||shown?.typedVault===true),stop=usesManualQueue?shown.active:busy,retry=usesManualQueue?['waiting_for_tab','permission_required','authorization_required','storage_error','error','delivery_uncertain','download_failed','retry_wait','typed_paused'].includes(shown.status):['paused','waiting'].includes(job?.status);root.CAEUIState.paintManual(document,root.CAEUIState.status.manual(shown,{known:usesManualQueue?downloadKnown:jobKnown,format:usesManualQueue?'legacy':'snapshot'}));txt('manualHint',shown?.lastCode||'Accepted jobs continue after the interface closes.');show('cancel',stop);enable('cancel',stop);show('retryManual',retry);enable('retryManual',retry);trash.controls();onChange?.();}
  function reset(){generation++;lifecycleReview=fullReview=null;trash.reset();show('snapshotFullReview',false);$('trashCandidates')?.replaceChildren();enable('moveConfirmedChats',false);scopeKey=null;dir=candidate=null;permission='unknown';accessError=null;jobKnown=false;job=downloadJob=null;downloadKnown=false;integrity=null;reviewed=null;show('writerClaimsConfirm',false);controls();clearTimeout(poll);}
  async function refresh({readJob=true,reason='refresh'}={}){
   if(repairing)return;const c=context(),g=++generation;if(!c.scope){reset();return;}const a=c.scope.accountId,k=descriptor.id+'|'+a;
   if(scopeKey!==k){job=downloadJob=integrity=reviewed=null;jobKnown=downloadKnown=false;trash.reset();scopeKey=k;}
   let v;try{v=await root.CAEVaultAccess.refreshLookup(V,a,dir);}catch(e){v={dir:null,candidate:null,permission:{state:'error',errorName:e?.name||'Error'}};}
   assert(c);if(g!==generation)return;
   const oldDir=dir,changed=scopeKey===k&&oldDir!==v.dir&&(!!oldDir!==!!v.dir||oldDir&&v.dir&&await root.CAEVaultAccess.compareRoot(V,oldDir,v.dir)!=='same');
   assert(c);if(g!==generation)return;dir=v.dir;candidate=v.candidate;permission=v.permission.state||'unknown';accessError=v.permission.errorName||null;
   if(changed&&reason==='storage'){integrity=reviewed=null;trash.reset();onBindingChange?.();return permission;}

   root.ChatArchiveVaultDiagnostics?.appendFor(descriptor.id,a,'ui_vault_readback_'+surface,{panel:permission,panelErrorName:accessError,stage:reason}).catch(()=>{});
   const previous=job?.status;let next=job,known=jobKnown;let nextDownload=downloadJob,knownDownload=downloadKnown;if(readJob){const results=await Promise.allSettled([command('inspect',c),exportCommand('inspect',c)]);known=results[0].status==='fulfilled';if(known)next=results[0].value;knownDownload=results[1].status==='fulfilled';if(knownDownload)nextDownload=results[1].value;}
   assert(c);if(g!==generation)return;job=next;jobKnown=known;downloadJob=nextDownload;downloadKnown=knownDownload;await trash.read();assert(c);if(g!==generation)return;controls();if(active.has(previous)&&known&&!active.has(job?.status))onCatalog?.().catch(()=>{});
   clearTimeout(poll);if(active.has(job?.status)||downloadJob?.active||trash.snapshot().jobs.some(j=>j.active)||!known||!knownDownload)poll=setTimeout(()=>refresh().catch(()=>{}),8000);
   return permission;
  }
  async function assertVaultIdle(c){
   assert(c);const r=await chrome.runtime.sendMessage({type:'CAE_ARCHIVE_JOB',kind:'binding',action:'inspect',options:options(c)});assert(c);
   if(!r?.ok)throw Error(r?.error||'Vault binding status unavailable.');return root.CAEVaultAccess.requireIdle(r.result);
  }
  async function completeBinding(c,h,original,reuse=false,expected=null){
   await verify();assert(c);
   if(reuse)h=await root.CAEVaultAccess.boundGranted(V,c.scope.accountId,h);
   else if(original)await root.CAEVaultAccess.persist(V,c.scope.accountId,h,{check:()=>assert(c),original,locked:true});
   else await root.CAEVaultAccess.changeBinding(V,c.scope.accountId,expected,h,{check:()=>assert(c),assertIdle:()=>assertVaultIdle(c)});
   assert(c);dir=candidate=h;permission='granted';accessError=null;
   // The worker independently verifies and repairs durable job bindings. A
   // grant in this UI is not proof that the worker can access the directory.
   try{const result=await command('recover',c,{},'access');if(result&&Object.hasOwn(result,'job')){job=result.job;jobKnown=true;}await onAccessReady?.();return result;}finally{await root.CAEUIState.invalidateVault();}
  }
  async function change(pick){
   const c=context();if(!c.scope||repairing)throw Error('Verify Workspace first.');
   if(pick&&surface==='popup'){await openSettings?.();return;}
   // While state is unknown or any job is pinned, only an exact original
   // directory can be repaired. A remembered candidate has no write authority.
   const previous=dir,original=previous&&(pinned()||!jobKnown||monitorActive()==null||repairNeeded())?previous:null;
   if(pick&&pinned()&&!repairNeeded())throw Error('Pause monitoring and stop active jobs before changing the Vault.');
   let h=dir||candidate;const action=pick?'pick':root.CAEVaultAccess.reconnectAction({dir,candidate,permission});
   let started=false,completed=false,readbackConfirmed=false,result=null;
   const begin=()=>{
    assert(c);if(repairing||dir!==previous||pick&&(pinned()&&!repairNeeded()||!!original!==!!(previous&&(pinned()||!jobKnown||monitorActive()==null||repairNeeded()))))throw Error('Workspace or active jobs changed. Review Vault settings again.');
    repairing=true;started=true;generation++;controls();
    root.ChatArchiveVaultDiagnostics?.appendFor(descriptor.id,c.scope.accountId,'ui_vault_recovery',{panel:permission,stage:action}).catch(()=>{});
   };
   const observe=root.CAEUIVaultDialog.diagnostics({provider:descriptor.id,account:c.scope.accountId,surface});
   try{
    if(pick){
     h=await root.CAEUIVaultDialog.chooseDirectory({confirmChange:!!previous&&!original,folder:previous?.name,workspace:(descriptor.label||descriptor.id)+' · '+(c.scope.display||c.scope.accountId),beforePick:begin,observe});
     if(!h){assert(c);status(root.CAEUIStrings.t('vault_selection_cancelled'));return;}
    }else{begin();if(action==='grant')await root.CAEVaultAccess.grant(V,h);}
    assert(c);result=await completeBinding(c,h,pick?original:previous,action==='repair',previous);completed=true;
   }finally{if(started){repairing=false;readbackConfirmed=await refresh({reason:'grant_readback'}).catch(()=>null)==='granted';controls();}}
   if(completed){assert(c);status(!readbackConfirmed||permission!=='granted'?'Vault write access could not be verified here after reconnection. See Access Diagnostics.':result?.failures?.length||repairNeeded()?'Vault permission granted; background recovery incomplete. See Access Diagnostics.':'Vault access verified; accepted jobs may resume.');}
   if(c.epoch===context().epoch&&!original&&h!==previous)onBindingChange?.();
  }
  async function choose(){return change(true);}
  async function reconnect(){if(surface==='popup'&&!dir)return openSettings?.();return root.CAEVaultAccess.reconnectAction({dir,candidate,permission})==='pick'?choose():change(false);}
  async function submit(kind,idsOverride,{stay=false}={}){const c=context();if(!c.scope||repairing)throw Error('Verify Workspace and complete Vault connection first.');if(!dir||permission!=='granted'){route('settings');status('Choose or reconnect the Vault first.');return;}if(kind==='snapshot'&&fullReview!==c.epoch)throw Error('Review the full snapshot first.');if(kind==='snapshot'){fullReview=null;show('snapshotFullReview',false);}const chosenIds=kind==='selected'?[...(idsOverride||selected())]:undefined,chosenResources=kind==='resources'?structuredClone(resources?.()||[]):undefined,boundDir=dir;if(kind==='selected'&&!chosenIds.length||kind==='resources'&&!chosenResources.length)throw Error('Select verified items first.');
   if(kind==='current'||kind==='selected'){
    const M=root.CAEManualCommands,requestId='intent-'+crypto.randomUUID();
    const items=(kind==='current'?[c.scope.currentId]:chosenIds).map(id=>({id}));
    const result=await M.submit({...options(c),requestId,destination:'vault',mode:kind==='current'?'current':'all',items,branchNode:c.branchNode},{
     context:()=>{const now=context();return {provider:descriptor.id,epoch:now.epoch,account:now.scope?.accountId,
      tabId:now.tab?.id,currentId:now.scope?.currentId,dir,ready:!repairing&&permission==='granted'};},
     observe:()=>verify(),storage:M.boundStorage(root.CAEVaultAccess,root.ChatArchiveManualStore),
     dispatch:async o=>{
      // RETIRE IN C (R03). The worker makes its own persistent copy at admission.
      try{return await command('submit',c,{kind,bindingIntent:o.requestId,currentId:c.scope.currentId,
       ...(kind==='current'&&o.branchNode?{branchNode:o.branchNode}:{}),ids:kind==='selected'?o.items.map(x=>x.id):undefined});}
      finally{await root.ChatArchiveManualStore.clearPayload(o.requestId).catch(()=>{});}
     }
    });
    assert(c);job=result.job;
   }else{
    await verify();assert(c);const current=await V.restoreWorkspaceDirectory(c.scope.accountId);
    if(!current)throw Error('Connect the Vault to this Workspace first.');
    await V.verifySameDirectory(current,boundDir);assert(c);if(dir!==boundDir)throw Error('Vault binding changed.');
    job=await command('submit',c,{kind,currentId:c.scope.currentId,resourceItems:chosenResources});
   }
   controls();status('Manual Vault job accepted.');if(!stay){if(accepted)await accepted();else if(surface==='panel')route('monitor',false);}clearTimeout(poll);poll=setTimeout(()=>refresh().catch(()=>{}),2000);return job;}
  const download=(x,n)=>root.CAEUIDiagnosticExport.downloadJSON(descriptor.id,n,x);
  const button=(id,fn)=>$(id)?.addEventListener('click',()=>Promise.resolve().then(fn).catch(e=>status(String(e.message||e))));
  async function bound(fn){const c=context(),h=dir;if(!h||permission!=='granted'||!c.scope||repairing)throw Error('Verified Vault access required.');await verify();assert(c);const result=await fn(h,c.scope.accountId,c);await verify();assert(c);if(dir!==h)throw Error('Vault changed.');return result;}
  button('disconnectVault',async()=>{
   const c=context(),h=dir,observe=root.CAEUIVaultDialog.diagnostics({provider:descriptor.id,account:c.scope?.accountId,surface});
   const check=()=>{assert(c);if(!h||dir!==h||pinned()||!jobKnown)throw Error('Pause monitoring and finish pending operations first, or review the changed Vault.');};
   check();if(repairing)throw Error('Vault connection is in progress.');
   if(!await root.CAEUIVaultDialog.confirm({kind:'disconnect',folder:h.name,workspace:(descriptor.label||descriptor.id)+' · '+(c.scope.display||c.scope.accountId),observe,perform:()=>{check();if(repairing)throw Error('Vault connection is in progress.');return true;}}))return;
   check();repairing=true;generation++;controls();
   try{await root.CAEVaultAccess.disconnect(V,c.scope.accountId,h,{check,assertIdle:()=>assertVaultIdle(c)});assert(c);dir=null;permission='no_handle';await root.CAEUIState.invalidateVault();onBindingChange?.();status(root.CAEUIStrings.t('vault_disconnected'));}finally{repairing=false;await refresh().catch(()=>{});controls();}
  });
  button('vaultFolderInfo',()=>{if(dir)status('Selected folder: '+dir.name+'. Open it in your file manager; Chromium does not expose its absolute path or a native Open Folder action.');});
  button('headerReconnect',reconnect);button('pickFolder',choose);button('toolsReconnectVault',reconnect);button('authorizeVault',reconnect);button('quickVault',()=>submit('current'));button('snapshotSettings',()=>submit('configuration'));button('snapshotFull',()=>{fullReview=context().epoch;show('snapshotFullReview',true);});button('snapshotFullConfirm',()=>submit('snapshot'));button('snapshotFullCancel',()=>{fullReview=null;show('snapshotFullReview',false);});
  async function controlManual(action){
   const c=context(),cmd=root.CAEManualCommands.control(displayedJob(),action,{...options(c),snapshot:true});
   const result=await command(cmd.action,c,{jobId:cmd.jobId},cmd.kind);
   if(displayedJob()?.id!==cmd.jobId)return;
   if(cmd.kind==='export')downloadJob=result;else job=result;
   controls();if(action==='retry')await refresh();
  }
  button('cancel',()=>controlManual('cancel'));button('retryManual',()=>controlManual('retry'));
  button('exportWriterClaimsDiagnostics',async()=>download(await bound((h,a)=>V.writerDiagnostics(h,a)),'writer-claims'));button('exportWriterTransactions',async()=>{const report=await bound((h,a,c)=>root.CAEUIDiagnosticExport.writerTransactions(V,h,a,{check:()=>{assert(c);if(dir!==h)throw Error('Vault changed.');}}));const m=monitorState?.(),l=libraryState?.();report.monitoring={chat:m?{vaultRelation:m.vaultRelation||null,enabled:m.enabled,status:m.status,queue:m.queue||0,tracked:m.trackedChats??null,last_run:m.lastAttempt||null,next_attempt:m.retryAt||null}:{status:'unavailable'},library:l?{vaultRelation:l.vaultRelation||null,enabled:l.enabled,job_status:l.job?.status||null,job_finished_at:l.job?.finished_at||null}:{status:'unavailable'}};txt('writerTransactionsStatus',root.CAEUIState.receiptDiagnosticStatus(report));download(report,'writer-transactions');});root.CAEUIDiagnosticExport.bindArchiveJobDiagnostics($('downloadManualAudit'),{binding:()=>{const c=context();assert(c);return {...options(c),context:c};},check:b=>assert(b.context),fail:e=>status(String(e.message||e)),status});
  button('downloadLibraryDiagnostics',async()=>{const c=context(),read=root.CAEUIDiagnosticExport.diagnosticDeadline;
   await verify();assert(c);
   const results=await Promise.allSettled([read(()=>command('inspect',c),12000),read(async()=>{const r=await chrome.runtime.sendMessage({type:'CAE_ARCHIVE_JOB',kind:'library',action:'inspect',options:options(c)});if(!r?.ok||typeof r.result?.enabled!=='boolean')throw Error('Catalog diagnostics unavailable.');return r.result;},12000)]);
   await verify();assert(c);
   const j=results[0].status==='fulfilled'?results[0].value:null,l=results[1].status==='fulfilled'?results[1].value:null;
   const sourceStatus=(r,value)=>r.status==='fulfilled'?(value==null?'empty':'read'):'unavailable';
   download({schema:'cae.resource-job-diagnostics.v1',provider:descriptor.id,account_id:c.scope.accountId,producer:'workspace_snapshot_and_catalog',coverage:'latest_snapshot_resources_and_metadata_monitor',status:results[0].status==='fulfilled'?(j?.status||'no_jobs'):'unavailable',resourceTotal:j?.resourceTotal??null,resourceCursor:j?.resourceCursor??null,counts:j?.resourceCounts??null,snapshot_coverage:j?.coverage??null,outcomes:j?j.outcomes?.filter(o=>o.kind==='resource')??null:null,catalog_monitor:l,source_coverage:{snapshot:{status:sourceStatus(results[0],j),coverage:'latest_job_only'},catalog:{status:sourceStatus(results[1],l),coverage:'metadata_monitor_only'}},history_available:false,exported_at:new Date().toISOString()},'library-job-diagnostics');});button('downloadLibraryCatalog',async()=>download(await readCatalog(),'resource-catalog'));
  async function accessReport(){const c=context();if(!c.scope)throw Error('Verify Workspace first.');await verify();assert(c);const r=await root.ChatArchiveVaultDiagnostics.reportFor(descriptor.id,c.scope.accountId);assert(c);return r;}
  button('exportAccessDiagnostics',async()=>download(await accessReport(),'access-diagnostics'));
  button('copyAccessDiagnostics',async()=>{const text=JSON.stringify(await accessReport(),null,2);try{await navigator.clipboard.writeText(text);}catch{const el=$('accessDiagnosticsText');el.hidden=false;el.classList.remove('hidden');el.value=text;el.select();}});
  button('scanVaultIntegrity',async()=>{if(!root.ChatArchiveVaultIntegrity?.createForWriter)throw Error('Open the full Side Panel for integrity scan.');const c=context();integrity=await bound((h,a)=>root.ChatArchiveVaultIntegrity.createForWriter(V).scan(h,{accountId:a,full:$('integrityFull').checked,check:()=>assert(c),progress:t=>txt('integrityStatus',t)}));const counts=integrity.counts||{},findings=Object.values(integrity.issue_counts||{}).reduce((a,b)=>a+b,0);txt('integrityStatus',(integrity.complete?'Scan complete':'Scan incomplete')+(integrity.provisional?' (provisional)':'')+': '+(counts.chat_files??'unknown')+' chat files, '+(counts.indexed_chats??'unknown')+' indexed chats, '+(counts.missing??'unknown')+' missing, '+(counts.duplicate_chats??'unknown')+' duplicate IDs, '+findings+' findings, '+(counts.hash_verified??'unknown')+' hashes verified.');controls();});button('downloadVaultIntegrity',()=>{if(integrity)download(integrity,'vault-integrity');});
  button('reviewWriterClaims',async()=>{reviewed=await bound(async(h,a)=>({h,a,rows:await V.inspectWriterClaims(h,a)}));txt('writerClaimsStatus',reviewed.rows.length+' claim(s) in current Workspace.');$('writerClaimsConfirmed').checked=false;show('writerClaimsConfirm',!!reviewed.rows.length);enable('clearWriterClaims',false);});$('writerClaimsConfirmed')?.addEventListener('change',()=>enable('clearWriterClaims',!!reviewed?.rows.length&&$('writerClaimsConfirmed').checked));button('clearWriterClaims',async()=>{if(!reviewed||!$('writerClaimsConfirmed').checked)throw Error('Review and confirm claims.');const r=reviewed;await bound((h,a)=>{if(h!==r.h||a!==r.a)throw Error('Scope changed.');return V.clearWriterClaims(h,r.rows,true,a);});reviewed=null;show('writerClaimsConfirm',false);txt('writerClaimsStatus','Reviewed claims cleared.');});
  async function readCatalog(view='all'){return command('catalog',context(),{view});}
  function selectedFrom(id){return [...($(id)?.querySelectorAll('input:checked')||[])].map(x=>x.value);}
  function lifecycleRows(id,items){const el=$(id);if(!el)return;el.replaceChildren();for(const r of items){const label=document.createElement('label'),box=document.createElement('input'),text=document.createTextNode(' '+r.title);label.className='inline-option';box.type='checkbox';box.value=r.id;box.addEventListener('change',()=>{const n=selectedFrom(id).length;enable('moveConfirmedChats',n>0&&n<=10);});label.append(box,text);const row=document.createElement('div');row.className='row';row.append(label);el.append(row);}}
  async function reviewLifecycle(){const c=context();lifecycleReview=await command('review',c);lifecycleRows('trashCandidates',lifecycleReview.missing);enable('moveConfirmedChats',false);enable('downloadReconciliation',true);enable('refreshReviewedChats',lifecycleReview.recheckIds.length>0);txt('reconciliationStatus',lifecycleReview.liveCount+' live chats · '+lifecycleReview.missing.length+' missing (not evidence of deletion). Check up to 10 independently confirmed deleted chats.');await readLocalTrash();}
  if($('trashFallbackHint'))txt('trashFallbackHint','For previously deleted chats or deletions not observed by CAE, independently verify the deletion before selecting a missing chat. Local move only; no permanent deletion.');
  button('reviewReconciliation',reviewLifecycle);button('downloadReconciliation',()=>{if(lifecycleReview)download(lifecycleReview,'reconciliation');});button('refreshReviewedChats',()=>{if(!lifecycleReview)throw Error('Review provider inventory first.');return submit('selected',lifecycleReview.recheckIds);});
  function readLocalTrash(){return trash.read(true);}
  async function applyLifecycle(){if(!lifecycleReview)throw Error('Review first.');const c=context(),ids=selectedFrom('trashCandidates');const result=await command('trash',c,{reviewId:lifecycleReview.reviewId,ids,confirmed:true});lifecycleReview=null;status(result.results.length+' local operation(s) completed.');await reviewLifecycle();}
  button('moveConfirmedChats',applyLifecycle);button('reconcileWriterReceipts',async()=>{const r=await bound(async(h,a,c)=>{const reg=await V.registeredWorkspace(h,a);if(!reg)throw Error('Workspace not registered.');const lock=await V.acquireLock(true,{rootHandle:h,workspaceId:a});if(!lock)throw Error('Writer busy.');let release;try{release=await V.acquireVaultGuard(h,lock,{workspaceId:a,jobId:crypto.randomUUID(),operation:'manual_export',trigger:'manual'});await verify();assert(c);const store=await V.openStore(h,{requireGuard:true,guardToken:lock});await store.useWorkspace(reg.prefix,a,{account_id:a});return await root.CAEUIState.reviewReceiptBatches(()=>store.reconcileVerifiedReceipts(),{check:async()=>{await verify();assert(c);},notify:r=>txt('writerTransactionsStatus',root.CAEUIState.receiptReviewStatus(r))});}finally{try{await release?.();}finally{await lock();}}});txt('writerTransactionsStatus',root.CAEUIState.receiptReviewStatus(r));download(r,'receipt-reconciliation');});
  const trace=$('writerTraceEnabled');if(trace){chrome.storage.local.get(V.TRACE_SETTING).then(x=>{trace.checked=x[V.TRACE_SETTING]===true;}).catch(()=>{});trace.addEventListener('change',()=>chrome.storage.local.set({[V.TRACE_SETTING]:trace.checked}).catch(()=>{}));}
  for(const id of ['reviewWriterClaims','writerClaimsStatus','writerClaimsConfirm','exportWriterClaimsDiagnostics','exportAccessDiagnostics','copyAccessDiagnostics','downloadLibraryDiagnostics','downloadManualAudit','exportWriterTransactions','writerTraceEnabled'])if($(id))$(id).hidden=false;if(trace)trace.closest('label').hidden=false;
  if($('downloadManualAudit'))$('downloadManualAudit').title='Retained archive jobs and latest workspace snapshot, with explicit source coverage.';
  if($('downloadLibraryDiagnostics'))$('downloadLibraryDiagnostics').title='Latest snapshot resource outcomes and metadata monitor; not a full original-file audit.';
  if($('quickVault'))$('quickVault').title='Save the complete conversation and supported discovered resources to Vault; download filters do not apply.';
  if($('snapshotSettings'))$('snapshotSettings').title='Save configuration and available source metadata without downloading chat bodies.';
  window.addEventListener('focus',()=>refresh({reason:'focus'}).catch(()=>{}));
  document.addEventListener?.('visibilitychange',()=>{if(document.visibilityState==='visible')refresh({reason:'visible'}).catch(()=>{});});
  chrome.storage.onChanged?.addListener((changes,area)=>{const c=context();if(area==='local'&&c.scope&&(Object.hasOwn(changes,'cae.manual-status.v2.'+descriptor.id+'.'+c.scope.accountId)||Object.hasOwn(changes,'cae.workspace-snapshot.v1.'+descriptor.id+'.'+c.scope.accountId)||Object.hasOwn(changes,'cae.trash-jobs.v1')||Object.hasOwn(changes,root.CAEUIState.VAULT_CHANGED))&&!repairing){clearTimeout(poll);poll=setTimeout(()=>refresh({reason:'storage'}).catch(()=>{}),500);}});
  return {refresh,reset,submit,snapshot,controls,readCatalog,readLocalTrash,moveRestored:trash.moveRestored};
 }
 root.CAEUISnapshotVault={attach};
})(globalThis);
