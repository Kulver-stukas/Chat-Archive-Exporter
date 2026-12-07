/* Common UI for profile-bound manual Vault operations and read-only diagnostics.
 * Backend owns job authority. No provider endpoint or raw response handling. */
(function(root){'use strict';
 const $=id=>document.getElementById(id),active=new Set(['queued','running','waiting','paused']);
 function attach({descriptor,context,verify,status,route,selected,resources,onChange,onCatalog,onBindingChange,accepted,monitorState,libraryState,openSettings,onAccessReady}){
  const p=root.CAEProviderStorageProfiles?.[descriptor.id];if(!p||!root.ChatArchiveVault)return null;
  const V=p.writer(),surface=document.body.dataset.surface;
  let dir=null,candidate=null,permission='unknown',accessError=null,jobKnown=false,repairing=false,scopeKey=null,job=null,integrity=null,reviewed=null,generation=0,poll=null,lifecycleReview=null,fullReview=null;
  const txt=(id,t)=>{if($(id))$(id).textContent=t;},enable=(id,on)=>{if($(id))$(id).disabled=!on;},show=(id,on)=>$(id)?.classList.toggle('hidden',!on);
  const options=c=>({provider:descriptor.id,account:c.scope.accountId,tabId:c.tab.id});
  const snapshot=()=>({dir,candidate,permission,job,jobKnown,accessError,repairing,trashJobs:trash.snapshot().jobs,trashKnown:trash.snapshot().known});
  const monitorActive=()=>monitorState?.()?.enabled;
  const pinned=()=>trash.snapshot().jobs.some(j=>j.active)||active.has(job?.status)||monitorActive()===true||libraryState?.()?.enabled===true||active.has(libraryState?.()?.job?.status);
  const repairNeeded=()=>!!dir&&(permission!=='granted'||root.CAEVaultAccess.permissionFailure(monitorState?.()?.lastCode)||root.CAEVaultAccess.permissionFailure(job?.lastCode)||root.CAEVaultAccess.permissionFailure(libraryState?.()?.job?.lastCode)||monitorActive()===true&&!!monitorState()?.access&&monitorState().access.worker!=='granted');
  function assert(c){const now=context();if(!c?.scope||c.epoch!==now.epoch||c.scope.accountId!==now.scope?.accountId||c.tab.id!==now.tab?.id)throw Error('Workspace changed.');return c;}
  async function command(type,c,extra={}){assert(c);const r=await chrome.runtime.sendMessage({type,options:{...options(c),...extra}});assert(c);if(!r?.ok)throw Error(r?.error||'Vault operation unavailable.');return r.result;}
  async function trashCommand(action,c,extra={}){assert(c);const r=await chrome.runtime.sendMessage({type:'CAE_ARCHIVE_JOB',kind:'trash',action,options:{...options(c),...extra}});assert(c);if(!r?.ok)throw Error(r?.error||'Trash operation unavailable.');return r.result;}
  const trash=root.CAEUITrashController.attach({provider:descriptor.id,legacyProvider:root.ChatArchiveProviders.legacy.id,writer:()=>V,profile:p.profile,surface,
   binding:()=>{const c=context();return c.scope?{account:c.scope.accountId,context:c.epoch,tabId:c.tab?.id,dir,permission}:null;},
   canWrite:()=>permission==='granted'&&!repairing,
   command:(action,b,extra)=>{const c=context();if(c.epoch!==b.context||c.scope?.accountId!==b.account||c.tab?.id!==b.tabId)throw Error('Workspace changed.');return trashCommand(action,c,extra);},
   notice:()=>{if(document.body.dataset.uiView==='trash')root.CAEUIState.paintNotice(document,{view:'trash',surface});},
   status,fail:e=>status(e.message),onChange:()=>onChange?.(),onJobsChanged:()=>onCatalog?.()});
  function controls(){const c=context(),bound=!!c.scope&&!!dir&&permission==='granted'&&!repairing,busy=active.has(job?.status);const repair=repairNeeded(),verified=!!c.scope,access=root.CAEUIState.paintVault(document,{dir,candidate,permission,verified,repair,backgroundGranted:monitorState?.()?.enabled===true&&monitorState()?.access?.worker==='granted'&&monitorState()?.access?.offscreen==='granted',surface});txt('folderStatus',access.folderLabel);txt('authorizeVault',access.authorizeLabel);txt('pickFolder',dir&&pinned()&&repair?'Reselect original Vault…':dir?'Change Vault…':'Choose Vault…');$('reconnect')?.classList.toggle('required-action',!verified);$('pickFolder')?.classList.toggle('required-action',!dir||repair);$('toolsReconnectVault')?.classList.toggle('required-action',!bound||repair);for(const id of ['quickVault'])enable(id,!!c.scope&&!!c.scope.currentId&&!busy&&!!dir&&!repairing);for(const id of ['outputFolder','snapshotSettings','snapshotFull','scanVaultIntegrity','reviewWriterClaims','exportWriterClaimsDiagnostics','exportWriterTransactions','downloadManualAudit','exportAccessDiagnostics','copyAccessDiagnostics','downloadLibraryDiagnostics','downloadLibraryCatalog'])enable(id,bound);enable('snapshotSettings',bound&&!busy);enable('snapshotFull',bound&&!busy);enable('reviewReconciliation',bound&&!busy);enable('reloadTrash',bound&&!busy);enable('reconcileWriterReceipts',bound&&!busy);enable('pickFolder',verified&&!repairing&&(!pinned()||repair));enable('toolsReconnectVault',verified&&!repairing&&!!(dir||candidate));enable('authorizeVault',verified&&!repairing&&!!(dir||candidate));show('authorizeVault',!!candidate&&(!bound||repair));enable('openStableSettings',verified);if($('headerReconnect')&&repairing)$('headerReconnect').disabled=true;enable('downloadVaultIntegrity',!!integrity);enable('exportAccessDiagnostics',verified);enable('copyAccessDiagnostics',verified);root.CAEUIState.paintManual(document,root.CAEUIState.status.manual(job,{known:jobKnown,format:'snapshot'}));txt('manualHint',job?.lastCode||'Accepted jobs continue after the interface closes.');show('cancel',busy);enable('cancel',busy);show('retryManual',job?.status==='paused'||job?.status==='waiting');enable('retryManual',job?.status==='paused'||job?.status==='waiting');trash.controls();onChange?.();}
  function reset(){generation++;lifecycleReview=fullReview=null;trash.reset();show('snapshotFullReview',false);$('trashCandidates')?.replaceChildren();enable('moveConfirmedChats',false);scopeKey=null;dir=candidate=null;permission='unknown';accessError=null;jobKnown=false;job=null;integrity=null;reviewed=null;show('writerClaimsConfirm',false);controls();clearTimeout(poll);}
  async function refresh({readJob=true}={}){
   if(repairing)return;const c=context(),g=++generation;if(!c.scope){reset();return;}const a=c.scope.accountId,k=descriptor.id+'|'+a;
   if(scopeKey!==k){job=integrity=reviewed=null;jobKnown=false;trash.reset();scopeKey=k;}
   let v;try{v=await root.CAEVaultAccess.lookup(V,a);}catch(e){v={dir:null,candidate:null,permission:{state:'error',errorName:e?.name||'Error'}};}
   assert(c);if(g!==generation)return;dir=v.dir;candidate=v.candidate;permission=v.permission.state||'unknown';accessError=v.permission.errorName||null;
   root.ChatArchiveVaultDiagnostics?.appendFor(descriptor.id,a,'panel_snapshot_access',{panel:permission,panelErrorName:accessError}).catch(()=>{});
   const previous=job?.status;let next=job,known=jobKnown;if(readJob){try{next=await command('CAE_SNAPSHOT_STATUS',c);known=true;}catch{known=false;}}
   assert(c);if(g!==generation)return;job=next;jobKnown=known;await trash.read();assert(c);if(g!==generation)return;controls();if(active.has(previous)&&known&&!active.has(job?.status))onCatalog?.().catch(()=>{});
   clearTimeout(poll);if(active.has(job?.status)||trash.snapshot().jobs.some(j=>j.active)||!known)poll=setTimeout(()=>refresh().catch(()=>{}),8000);
  }
  async function completeBinding(c,h,original){
   await verify();assert(c);
   // Recheck active pins immediately before changing an existing binding.
   // Unknown controller state is conservative, never permission to switch roots.
   const previous=await V.restoreWorkspaceDirectory(c.scope.accountId);assert(c);
   if(!original){
    const [m,j,t]=await Promise.all([command('CAE_BACKGROUND_STATUS',c),command('CAE_SNAPSHOT_STATUS',c),trashCommand('inspect',c)]);if(!Array.isArray(t))throw Error('Trash job status unavailable.');assert(c);
    let l=null;if(libraryState&&descriptor.capabilities.libraryInventory){const r=await chrome.runtime.sendMessage({type:'CAE_ARCHIVE_JOB',kind:'library',action:'inspect',options:options(c)});assert(c);if(!r?.ok||typeof r.result?.enabled!=='boolean')throw Error('Library job status unavailable.');l=r.result;}
    if(m?.enabled!==false||active.has(j?.status)||l?.enabled||active.has(l?.job?.status)||t.some(j=>j.active)){
     if(!previous)throw Error('Original Vault binding unavailable. Pause monitoring or stop the active job before selecting a different root.');
     original=previous;
    }
   }
   await root.CAEVaultAccess.persist(V,c.scope.accountId,h,{check:()=>assert(c),original,locked:true});
   assert(c);dir=candidate=h;permission='granted';accessError=null;
   // The worker independently verifies and repairs durable job bindings. A
   // grant in this UI is not proof that the worker can access the directory.
   try{const result=await command('CAE_VAULT_ACCESS_READY',c);if(result&&Object.hasOwn(result,'job')){job=result.job;jobKnown=true;}await onAccessReady?.();}finally{await root.CAEUIState.invalidateVault();}
  }
  async function change(pick){
   const c=context();if(!c.scope||repairing)throw Error('Verify Workspace first.');
   if(pick&&surface==='popup'){await openSettings?.();return;}
   // While state is unknown or any job is pinned, only an exact original
   // directory can be repaired. A remembered candidate has no write authority.
   const previous=dir,original=previous&&(pinned()||!jobKnown||monitorActive()==null||repairNeeded())?previous:null;
   if(pick&&pinned()&&!repairNeeded())throw Error('Pause monitoring and stop active jobs before changing the Vault.');
   let h=dir||candidate;repairing=true;generation++;controls();
   try{
    if(pick){if(typeof showDirectoryPicker!=='function')throw Error('Folder picker unavailable. Open persistent Settings.');h=await showDirectoryPicker({mode:'readwrite',id:'chat-archive-exporter-vault'});}
    else await root.CAEVaultAccess.grant(V,h);
    assert(c);await completeBinding(c,h,pick?original:previous);
    status('Vault write access granted; accepted jobs may resume.');
   }finally{repairing=false;await refresh().catch(()=>{});controls();}
   if(c.epoch===context().epoch&&!original&&h!==previous)onBindingChange?.();
  }
  async function choose(){return change(true);}
  async function reconnect(){if(surface==='popup'&&!dir)return openSettings?.();if(!dir&&!candidate||['error','unsupported'].includes(permission)||repairNeeded()&&permission==='granted')return choose();return change(false);}
  async function submit(kind,idsOverride,{stay=false}={}){const c=context();if(!c.scope||repairing)throw Error('Verify Workspace and complete Vault connection first.');if(!dir||permission!=='granted'){route('settings');status('Choose or reconnect the Vault first.');return;}if(kind==='snapshot'&&fullReview!==c.epoch)throw Error('Review the full snapshot first.');if(kind==='snapshot'){fullReview=null;show('snapshotFullReview',false);}await verify();assert(c);const current=await V.restoreWorkspaceDirectory(c.scope.accountId);if(!current)throw Error('Connect the Vault to this Workspace first.');await V.verifySameDirectory(current,dir);assert(c);job=await command('CAE_SNAPSHOT_SUBMIT',c,{kind,currentId:c.scope.currentId,ids:kind==='selected'?(idsOverride||[...selected()]):undefined,resourceItems:kind==='resources'?resources?.():undefined});controls();status('Manual Vault job accepted.');if(!stay){if(accepted)await accepted();else if(surface==='panel')route('monitor',false);}clearTimeout(poll);poll=setTimeout(()=>refresh().catch(()=>{}),2000);return job;}
  const download=(x,n)=>root.CAEUIDiagnosticExport.downloadJSON(descriptor.id,n,x);
  const button=(id,fn)=>$(id)?.addEventListener('click',()=>Promise.resolve().then(fn).catch(e=>status(String(e.message||e))));
  async function bound(fn){const c=context(),h=dir;if(!h||permission!=='granted'||!c.scope||repairing)throw Error('Verified Vault access required.');await verify();assert(c);const result=await fn(h,c.scope.accountId,c);await verify();assert(c);if(dir!==h)throw Error('Vault changed.');return result;}
  button('headerReconnect',reconnect);button('pickFolder',choose);button('toolsReconnectVault',reconnect);button('authorizeVault',reconnect);button('quickVault',()=>submit('current'));button('snapshotSettings',()=>submit('configuration'));button('snapshotFull',()=>{fullReview=context().epoch;show('snapshotFullReview',true);});button('snapshotFullConfirm',()=>submit('snapshot'));button('snapshotFullCancel',()=>{fullReview=null;show('snapshotFullReview',false);});button('cancel',async()=>{job=await command('CAE_SNAPSHOT_CANCEL',context(),{jobId:job.id});controls();});button('retryManual',async()=>{job=await command('CAE_SNAPSHOT_RESUME',context(),{jobId:job.id});controls();await refresh();});
  button('exportWriterClaimsDiagnostics',async()=>download(await bound((h,a)=>V.writerDiagnostics(h,a)),'writer-claims'));button('exportWriterTransactions',async()=>{const report=await bound((h,a,c)=>root.CAEUIDiagnosticExport.writerTransactions(V,h,a,{check:()=>{assert(c);if(dir!==h)throw Error('Vault changed.');}}));const m=monitorState?.(),l=libraryState?.();report.monitoring={chat:m?{enabled:m.enabled,status:m.status,queue:m.queue||0,tracked:m.trackedChats??null,last_run:m.lastAttempt||null,next_attempt:m.retryAt||null}:{status:'unavailable'},library:l?{enabled:l.enabled,job_status:l.job?.status||null,job_finished_at:l.job?.finished_at||null}:{status:'unavailable'}};download(report,'writer-transactions');});button('downloadManualAudit',async()=>download(await command('CAE_SNAPSHOT_STATUS',context())||{schema:'cae.workspace-snapshot-report.v1',provider:descriptor.id,status:'no_jobs',counts:{}},'manual-job-diagnostics'));
  button('downloadLibraryDiagnostics',async()=>{const j=await command('CAE_SNAPSHOT_STATUS',context());download({schema:'cae.resource-job-diagnostics.v1',provider:descriptor.id,status:j?.status||'no_jobs',resourceTotal:j?.resourceTotal||0,resourceCursor:j?.resourceCursor||0,counts:j?.resourceCounts||{},coverage:j?.coverage||null,outcomes:(j?.outcomes||[]).filter(o=>o.kind==='resource')},'library-job-diagnostics');});button('downloadLibraryCatalog',async()=>download(await readCatalog(),'resource-catalog'));
  async function accessReport(){const c=context();if(!c.scope)throw Error('Verify Workspace first.');await verify();assert(c);const r=await root.ChatArchiveVaultDiagnostics.reportFor(descriptor.id,c.scope.accountId);assert(c);return r;}
  button('exportAccessDiagnostics',async()=>download(await accessReport(),'access-diagnostics'));
  button('copyAccessDiagnostics',async()=>{const text=JSON.stringify(await accessReport(),null,2);try{await navigator.clipboard.writeText(text);}catch{const el=$('accessDiagnosticsText');el.hidden=false;el.classList.remove('hidden');el.value=text;el.select();}});
  button('scanVaultIntegrity',async()=>{if(!root.ChatArchiveVaultIntegrity?.createForWriter)throw Error('Open the full Side Panel for integrity scan.');const c=context();integrity=await bound((h,a)=>root.ChatArchiveVaultIntegrity.createForWriter(V).scan(h,{accountId:a,full:$('integrityFull').checked,check:()=>assert(c),progress:t=>txt('integrityStatus',t)}));txt('integrityStatus',integrity.complete?'Scan complete'+(integrity.provisional?' (provisional)':''):'Scan incomplete');controls();});button('downloadVaultIntegrity',()=>{if(integrity)download(integrity,'vault-integrity');});
  button('reviewWriterClaims',async()=>{reviewed=await bound(async(h,a)=>({h,a,rows:await V.inspectWriterClaims(h,a)}));txt('writerClaimsStatus',reviewed.rows.length+' claim(s) in current Workspace.');$('writerClaimsConfirmed').checked=false;show('writerClaimsConfirm',!!reviewed.rows.length);enable('clearWriterClaims',false);});$('writerClaimsConfirmed')?.addEventListener('change',()=>enable('clearWriterClaims',!!reviewed?.rows.length&&$('writerClaimsConfirmed').checked));button('clearWriterClaims',async()=>{if(!reviewed||!$('writerClaimsConfirmed').checked)throw Error('Review and confirm claims.');const r=reviewed;await bound((h,a)=>{if(h!==r.h||a!==r.a)throw Error('Scope changed.');return V.clearWriterClaims(h,r.rows,true,a);});reviewed=null;show('writerClaimsConfirm',false);txt('writerClaimsStatus','Reviewed claims cleared.');});
  async function readCatalog(view='all'){return command('CAE_SNAPSHOT_CATALOG',context(),{view});}
  function selectedFrom(id){return [...($(id)?.querySelectorAll('input:checked')||[])].map(x=>x.value);}
  function lifecycleRows(id,items){const el=$(id);if(!el)return;el.replaceChildren();for(const r of items){const label=document.createElement('label'),box=document.createElement('input'),text=document.createTextNode(' '+r.title);label.className='inline-option';box.type='checkbox';box.value=r.id;box.addEventListener('change',()=>{const n=selectedFrom(id).length;enable('moveConfirmedChats',n>0&&n<=10);});label.append(box,text);const row=document.createElement('div');row.className='row';row.append(label);el.append(row);}}
  async function reviewLifecycle(){const c=context();lifecycleReview=await command('CAE_SNAPSHOT_REVIEW',c);lifecycleRows('trashCandidates',lifecycleReview.missing);enable('moveConfirmedChats',false);enable('downloadReconciliation',true);enable('refreshReviewedChats',lifecycleReview.recheckIds.length>0);txt('reconciliationStatus',lifecycleReview.liveCount+' live chats · '+lifecycleReview.missing.length+' missing (not evidence of deletion). Check up to 10 independently confirmed deleted chats.');await readLocalTrash();}
  if($('trashFallbackHint'))txt('trashFallbackHint','For previously deleted chats or deletions not observed by CAE, independently verify the deletion before selecting a missing chat. Local move only; no permanent deletion.');
  button('reviewReconciliation',reviewLifecycle);button('downloadReconciliation',()=>{if(lifecycleReview)download(lifecycleReview,'reconciliation');});button('refreshReviewedChats',()=>{if(!lifecycleReview)throw Error('Review provider inventory first.');return submit('selected',lifecycleReview.recheckIds);});
  function readLocalTrash(){return trash.read(true);}
  async function applyLifecycle(){if(!lifecycleReview)throw Error('Review first.');const c=context(),ids=selectedFrom('trashCandidates');const result=await command('CAE_SNAPSHOT_TRASH',c,{reviewId:lifecycleReview.reviewId,ids,confirmed:true});lifecycleReview=null;status(result.results.length+' local operation(s) completed.');await reviewLifecycle();}
  button('moveConfirmedChats',applyLifecycle);button('reconcileWriterReceipts',async()=>{const r=await bound(async(h,a,c)=>{const reg=await V.registeredWorkspace(h,a);if(!reg)throw Error('Workspace not registered.');const lock=await V.acquireLock(true);if(!lock)throw Error('Writer busy.');let release;try{release=await V.acquireVaultGuard(h,lock,{workspaceId:a,jobId:crypto.randomUUID(),operation:'manual_export',trigger:'manual'});await verify();assert(c);const store=await V.openStore(h,{requireGuard:true});await store.useWorkspace(reg.prefix,a,{account_id:a});return await store.reconcileVerifiedReceipts();}finally{try{await release?.();}finally{await lock();}}});txt('writerTransactionsStatus','Verified receipts reviewed.');download(r,'receipt-reconciliation');});
  const trace=$('writerTraceEnabled');if(trace){chrome.storage.local.get(V.TRACE_SETTING).then(x=>{trace.checked=x[V.TRACE_SETTING]===true;}).catch(()=>{});trace.addEventListener('change',()=>chrome.storage.local.set({[V.TRACE_SETTING]:trace.checked}).catch(()=>{}));}
  for(const id of ['reviewWriterClaims','writerClaimsStatus','writerClaimsConfirm','exportWriterClaimsDiagnostics','exportAccessDiagnostics','copyAccessDiagnostics','downloadLibraryDiagnostics','downloadManualAudit','exportWriterTransactions','writerTraceEnabled'])if($(id))$(id).hidden=false;if(trace)trace.closest('label').hidden=false;
  if($('quickVault'))$('quickVault').title='Save the complete conversation and supported discovered resources to Vault; download filters do not apply.';
  if($('snapshotSettings'))$('snapshotSettings').title='Save configuration and available source metadata without downloading chat bodies.';
  window.addEventListener('focus',()=>refresh().catch(()=>{}));
  chrome.storage.onChanged?.addListener((changes,area)=>{const c=context();if(area==='local'&&c.scope&&(Object.hasOwn(changes,'cae.workspace-snapshot.v1.'+descriptor.id+'.'+c.scope.accountId)||Object.hasOwn(changes,'cae.trash-jobs.v1')||Object.hasOwn(changes,root.CAEUIState.VAULT_CHANGED))&&!repairing){clearTimeout(poll);poll=setTimeout(()=>refresh().catch(()=>{}),500);}});
  return {refresh,reset,submit,snapshot,controls,readCatalog,readLocalTrash,moveRestored:trash.moveRestored};
 }
 root.CAEUISnapshotVault={attach};
})(globalThis);
