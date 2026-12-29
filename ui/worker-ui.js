/* UI routing and cached-state observer only. Frozen archive engines are never modified. */
(function(root){
  'use strict';
  const U=root.CAEUIState,S=U.status,providers=root.ChatArchiveProviders;
  const workingOnly=root.CAEArchiveJobHost?.workingOnly===true;
  const bindings=new Map(),verification=new Map();let iconTimer=null,iconBusy=false,iconAgain=false;
  // Same strict message boundary as the main worker, using the registry.
  function contextOf(sender){
    if(sender?.id!==chrome.runtime.id)return '';
    const url=String(sender.url||'').split(/[?#]/)[0];
    if(['panel.html','popup.html','options.html'].some(p=>url===chrome.runtime.getURL(p)))return 'ui';
    if(Number.isInteger(sender.tab?.id)&&sender.frameId===0){const p=providers.resolve(url),t=providers.resolve(sender.tab.url||'');if(p&&p.id===t?.id)return p.id===providers.legacy.id?'chat':p.capabilities.pollingMonitoring?'polling':'';}
    return '';
  }
  async function bounded(stage,work,ms=6000){
    let timer;
    try{return await Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error(stage+' timed out.')),ms);
    })]);}
    catch(e){throw Object.assign(Error(stage+' unavailable.'),{code:e?.code||(/timed out/i.test(e?.message||'')?'TIMEOUT':'UNAVAILABLE')});}
    finally{clearTimeout(timer);}
  }
  const badgeScopeKey=tabId=>'cae.ui.badge-scope.'+tabId;
  const bindingLifetime=5*60_000;
  function rememberBinding(tabId,b){
    bindings.set(tabId,b);
    // Session evidence is only for painting the toolbar after a worker restart.
    // Widget requests continue to verify the provider through ensureBound.
    const key=badgeScopeKey(tabId);
    chrome.storage.session?.set({[key]:{accountId:b.accountId,providerId:b.providerId||providers.legacy.id,url:b.url,at:b.at}}).catch(()=>{});
    scheduleIcon();
  }
  async function focusedBadgeAccount(){
    const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
    if(!Number.isInteger(tab?.id)||!providers.isLegacyUrl(tab.url))return null;
    const key=badgeScopeKey(tab.id);
    const b=bindings.get(tab.id)||(await chrome.storage.session?.get?.(key))?.[key];
    return b?.url===tab.url&&Date.now()-b.at<bindingLifetime?b.accountId:null;
  }
  function forgetBinding(tabId){
    bindings.delete(tabId);verification.delete(tabId);
    chrome.storage.session?.remove?.(badgeScopeKey(tabId)).catch(()=>{});
    scheduleIcon();
  }
  async function bindTab(tabId){
    const tab=await chrome.tabs.get(tabId),p=providers.resolve(tab?.url);if(!p||tab.discarded)throw Error('Open an authenticated provider tab.');
    const bridge=await bounded('Provider bridge',()=>root.ChatArchiveTabBootstrap.ensure(tabId),8000);
    if(bridge?.ok===false)throw Object.assign(Error('Provider bridge unavailable.'),{code:'BRIDGE_UNAVAILABLE'});
    const rpc=root.ChatArchiveSyncRPC.connect(tabId,25000);
    try{
      const s=await rpc.call('CAE_STATUS',{force:true});
      if(!providers.bind(tab.url,s).ok)throw Object.assign(Error('Workspace could not be verified.'),{code:'WORKSPACE_UNVERIFIED'});
      const current=await chrome.tabs.get(tabId);if(current.url!==tab.url)throw Error('Tab changed during verification.');
      const b={providerId:p.id,accountId:s.accountId,currentId:s.currentId||null,display:String(s.display||'Workspace').slice(0,150),url:tab.url,at:Date.now()};
      rememberBinding(tabId,b);return b;
    }finally{rpc.close();}
  }
  async function ensureBound(sender){
    const tabId=sender.tab?.id;
    if(!Number.isInteger(tabId))throw Error('A verified provider tab is required.');
    const b=bindings.get(tabId);
    if(b?.url===sender.tab.url&&Date.now()-b.at<bindingLifetime)return b;
    // MV3 workers lose Map state when suspended. Recheck account identity on
    // demand rather than requiring Popup/Side Panel to wake and rebind it.
    if(!verification.has(tabId)){
      const pending=bindTab(tabId).finally(()=>verification.delete(tabId));
      verification.set(tabId,pending);
    }
    return verification.get(tabId);
  }
// @historical-begin
  const historyRetries=new Map();
  async function workspaceHistory(accountId,display,force=false){
    if(workingOnly)return null;
    const A=root.ChatArchiveWorkspaceActivity;if(!A||!root.ChatArchiveLibraryStore.validId(accountId))return null;
    // Backfill terminal local receipts from older versions as well as retries
    // after contention. Active jobs/queues are never published or imported.
    if(!historyRetries.has(accountId)||Date.now()-historyRetries.get(accountId)>30000){
      historyRetries.set(accountId,Date.now());
      await root.ChatArchiveManualJobs.shareLatest?.(accountId).catch(()=>{});
      await root.ChatArchiveLibraryJobs.shareLatest?.(accountId).catch(()=>{});
    }
    const r=await A.read(accountId,display,force);
    return r?{account_id:accountId,manual:r.manual?{finished_at:r.manual.finished_at,summary:A.summary(r.manual)}:null,
      library:r.library?{finished_at:r.library.finished_at,summary:A.summary(r.library)}:null}:null;
  }
  // RETIRE IN C (R11). No inventory or scan command on a badge read.
// @historical-end
  async function pollingState(b){
    if(root.CAEBackgroundHost?.cached)return bounded('Monitoring status',()=>root.CAEBackgroundHost.cached(b.providerId,b.accountId));
    const p=root.CAEBackgroundHost?.port(b.providerId);if(!p?.inspectCached)throw Error('Monitoring status unavailable.');
    return bounded('Monitoring status',()=>p.inspectCached(b.accountId));
  }
  async function readStatus(b,{history=false}={}){
    const identity={provider:b.providerId||providers.legacy.id,workspace:b.accountId};
    if(workingOnly){
      // Both projections read the same scoped services. No fallback to
      // workspace history, the previous chat index or the snapshot queue.
      const {provider,workspace:account}=identity;
      const data=await Promise.allSettled([
        bounded('Manual job status',()=>root.ChatArchiveManualJobs.inspect(account,provider)),
        bounded('Library status',()=>root.CAEArchiveJobHost.command('library','inspect',
          {provider,account,catalogV3:true,withCatalog:false})),
        bounded('Monitoring status',()=>root.CAEBackgroundHost.cached(provider,account))
      ]);
      const [job,catalog,monitor]=data.map(r=>r.status==='fulfilled'?r.value:null);
      const flags={identity,manualKnown:data[0].status==='fulfilled',libraryKnown:data[1].status==='fulfilled',
        monitorKnown:data[2].status==='fulfilled',trashKnown:true,trash:[]};
      return provider===providers.legacy.id
        ?S.fromLegacy(job?.accountId===account?job:null,catalog,monitor,flags)
        :S.fromPolling(job,monitor,{...flags,librarySupported:true,library:catalog,trashSupported:false});
    }
// @historical-begin
    const poll=identity.provider!==providers.legacy.id,librarySupported=workingOnly?!!root.CAEWorkingCatalog:!!root.CAECatalogJobs?.supports(identity.provider);
    const fileStatus=()=>root.CAEWorkingCatalog&&root.CAEArchiveJobHost?
      root.CAEArchiveJobHost.command('library','inspect',{provider:identity.provider,account:b.accountId,withCatalog:false,catalogV3:workingOnly}):
      poll?root.CAECatalogJobs.inspect({provider:identity.provider,account:b.accountId}):root.ChatArchiveLibraryJobs.inspect(b.accountId,false);
    const trashStatus=()=>workingOnly?[]:root.ChatArchiveTrashJobs?.inspect(b.accountId,identity.provider)??Promise.reject(Error('Trash status unavailable.'));
    const settled=await Promise.allSettled(poll?[
      bounded('Manual job status',async()=>{const [d,s]=await Promise.all([root.ChatArchiveManualJobs.inspect(b.accountId,identity.provider),workingOnly?null:root.CAEWorkspaceSnapshot.cachedInspect(identity.provider,b.accountId)]);return d?.active?d:['queued','running','waiting','paused'].includes(s?.status)?s:d&&(!s||String(d.updatedAt||'')>String(s.updated_at||''))?d:s;}),pollingState(b),librarySupported?bounded('Library status',fileStatus):Promise.resolve(null),bounded('Trash status',trashStatus)
    ]:[bounded('Manual job status',()=>root.ChatArchiveManualJobs.inspect(b.accountId)),
      bounded('Library status',fileStatus),
      bounded('Monitoring status',()=>root.CAEBackgroundHost?.cached?root.CAEBackgroundHost.cached(identity.provider,b.accountId):root.ChatArchiveSync.inspect(b.accountId)),
      history?bounded('Saved workspace activity',()=>workspaceHistory(b.accountId,b.display)):Promise.resolve(null),bounded('Trash status',trashStatus)]);
    const values=settled.map(r=>r.status==='fulfilled'?r.value:null),known=settled.map(r=>r.status==='fulfilled');
    if(poll)return S.fromPolling(values[0],values[1],{identity,manualKnown:known[0],monitorKnown:known[1],librarySupported,library:values[2],libraryKnown:known[2],trashSupported:!!root.ChatArchiveTrashJobs,trash:values[3],trashKnown:known[3]});
    const [manual,library,sync,receipts]=values;
    return S.withReceipts(S.fromLegacy(manual?.accountId===b.accountId?manual:null,library,sync,{identity,manualKnown:known[0],libraryKnown:known[1],monitorKnown:known[2],trash:values[4],trashKnown:known[4]}),receipts);
// @historical-end
  }
  async function chatDirectory(b,V){
    const id=b.providerId||providers.legacy.id;
    if(workingOnly||root.CAEBackgroundHost?.port?.(id)?.unified)
      return (await root.ChatArchiveManualStore.workingFolders(id,b.accountId))?.dir;
// @historical-begin
    return V.restoreWorkspaceDirectory(b.accountId);
// @historical-end
  }
  async function widgetState(sender){
    let b;
    try{b=await ensureBound(sender);}catch(e){return {verified:false,label:'Reconnecting',busy:false,monitoringSummary:'Workspace verification temporarily unavailable. Retrying automatically.',connectionCode:['AUTH_REQUIRED','SESSION_TIMEOUT','NETWORK_ERROR','SESSION_INVALID_RESPONSE','WORKSPACE_UNVERIFIED','BRIDGE_UNAVAILABLE'].includes(e?.code)?e.code:'CONNECTION_UNAVAILABLE',reconnecting:true};}
    if(b.url!==sender.tab.url)return {verified:false,label:'Workspace changed',busy:false};
    const model=await readStatus(b,{history:true}),sync=model.monitor;
    const poll=model.identity.provider!==providers.legacy.id,V=poll?root.CAEProviderStorageProfiles?.[b.providerId]?.writer():root.ChatArchiveVault;
    let vault='Not connected',vaultPermission='no_handle',vaultError=null;
    try{
      if(sync.enabled&&sync.access?.checkedAt&&sync.access.worker==='error'){
        vaultPermission='error';vault=String(sync.vaultName||'Vault')+' - Permission check failed';vaultError=sync.access.workerErrorName||sync.access.errorName||'PermissionError';
      }else{
        const dir=await bounded('Vault handle lookup',()=>chatDirectory(b,V));
        if(dir){const p=await bounded('Vault permission check',()=>V.permissionState(dir));vaultPermission=p.state;
          const bgGranted=sync.enabled&&sync.access?.worker==='granted'&&sync.access?.offscreen==='granted';
          const label={granted:'Connected',prompt:bgGranted?'Background connected (confirm here)':'Confirmation required',denied:'Access denied',error:'Permission check failed',unsupported:'Permission check unsupported'};
          vault=String(dir.name||'Vault')+' - '+(label[p.state]||'Access unknown');if(p.state==='error')vaultError=p.errorName||'PermissionError';}
      }
    }catch(e){vault='Access status unavailable';vaultPermission='unknown';vaultError=e.code||'UNAVAILABLE';}
    if(bindings.get(sender.tab.id)!==b)return {verified:false,label:'Workspace changed',busy:false};
    const a=S.withVaultAccess(model,vaultPermission).activity;
    const warning=vaultError?'Vault access check: '+vaultError:!model.monitorKnown||!model.manual.known?'One or more controller statuses unavailable.':'';
    return {verified:true,scope_stale:false,canExport:poll?!!b.currentId:/\/c\/[0-9a-f-]{36}/i.test(sender.tab.url||''),workspace:b.display,label:a.label,badge:a.code==='?'?null:a.code,symbol:a.symbol,badgeColor:a.color,icon:a.icon,busy:a.busy,monitoring:a.monitoring,vault,vaultPermission,task:S.task(model),warning,
      monitoringSummary:S.monitoringSummary(model),manualSummary:S.manualSummary(model.manual),librarySummary:S.librarySummary(model.library),syncSummary:S.monitorSummary(sync),syncVault:sync.vaultName||'',syncSince:sync.since||null,syncMessage:[sync.message,sync.details?.resourceConflicts>0?'Resource conflicts awaiting recheck: '+sync.details.resourceConflicts+(sync.details.resourceActionRequired!=null?' · '+sync.details.resourceActionRequired+' without verified partial capture':''):'',sync.counts?.activeCaptureConflicts>0?'Unresolved capture conflicts: '+sync.counts.activeCaptureConflicts:''].filter(Boolean).join(' · '),trashSummary:S.trashSummary(model.trash),
      logs:{manual:S.logLines(model.manual.logs,12),inventory:S.logLines(model.library.logs,12),monitoring:S.logLines(sync.logs,16),trash:S.logLines(model.trash.logs,8)}};
  }
// @historical-begin
  async function vaultChatList(accountId,display){
    if(workingOnly)throw Error('Earlier Vault cache unavailable.');
    const C=root.CAEUIChatListCache;
    if(!C||!root.ChatArchiveLibraryStore.validId(accountId))throw Error('Invalid workspace.');
    const cfg=root.ChatArchiveSync._state?.()?.workspaces?.[accountId]||null;
    let prefix=cfg?.prefix||root.ChatArchivePaths.createLayout(display).prefix;
    let ledger=null,mirror=null,integrity=null,capture=Object.create(null),coverage=Object.create(null),checkedAt=Object.create(null),integritySource=Object.create(null);
    // No permission prompt, migration or write. If this UI context cannot read
    // the user's Vault, try the already verified background mirror instead.
    try{
      const dir=await root.ChatArchiveVault.restoreWorkspaceDirectory(accountId);
      if(dir&&(await root.ChatArchiveVault.permissionState(dir))?.state==='granted'){
        prefix=await root.ChatArchiveVault.resolveWorkspacePrefix(dir,prefix,accountId);
        ledger=await root.ChatArchiveVault.readJson(dir,root.ChatArchiveVault.workspaceIndexPath(prefix));
        if(ledger?.account_id===accountId&&ledger.schema===root.ChatArchiveVault.WORKSPACE_SCHEMA){
          const observed=await root.CAEDialogueStorage.enumerate({
            providerId:providers.legacy.id,workspaceId:accountId,access:{writer:root.ChatArchiveVault,dir,prefix,records:ledger.chats}
          });
          ({integrity,capture,coverage,checkedAt,integritySource}=observed);
          // Use the same post-sample index generation as the verified rows.
          ledger={...ledger,chats:observed.records};
        }
        const bound=await root.ChatArchiveVault.restoreWorkspaceDirectory(accountId);
        if(!bound||typeof dir.isSameEntry!=='function'||!await root.ChatArchiveVault.deadline(dir.isSameEntry(bound),3000,'Chat index binding verification'))ledger=null;
      }
    }catch(_e){ledger=null;}
    try{mirror=await root.ChatArchiveSyncSpool.readMirror(accountId,prefix);}catch(_e){}
    const result=C.fromIndex(ledger,mirror,accountId,prefix);if(result?.vault){result.vault.integrity=ledger&&integrity||{};result.vault.captureComplete=ledger?capture:{};result.vault.captureCoverage=ledger?coverage:{};result.vault.checkedAt=ledger?checkedAt:{};result.vault.integritySource=ledger?integritySource:{};}return result;
  }
// @historical-end
  async function ensureWidget(tabId){
    const t=await chrome.tabs.get(tabId);if(!(providers.isLegacyUrl(t?.url)||providers.resolve(t?.url)?.capabilities.pollingMonitoring)||t.discarded)throw Error('Activate a supported provider tab first.');
    await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},files:['lib/content-runtime.js','ui/widget.js'],world:'ISOLATED'});
    return t;
  }
  async function openExtensionSettings(tabId,section){
    const base=chrome.runtime.getURL('options.html');const target=base+'?tab='+tabId+'#'+section;
    const existing=(await chrome.tabs.query({})).find(t=>(t.url||'').startsWith(base));
    if(existing?.id){await chrome.tabs.update(existing.id,{url:target,active:true});
      if(existing.windowId&&chrome.windows?.update)await chrome.windows.update(existing.windowId,{focused:true});
      return {opened:true,reused:true};
    }
    await chrome.tabs.create({url:target});return {opened:true,reused:false};
  }
  function openWidgetPanel(sender,mode){
    // The sender supplies the trusted tab. Never await an identity read before open.
    const windowId=sender.tab.windowId,providerId=providers.resolve(sender.tab.url).id;
    const saving=chrome.storage.session.set({['cae.ui.intent.'+windowId]:{mode,providerId,windowId,at:Date.now(),nonce:crypto.randomUUID()}});
    const opening=chrome.sidePanel.open({windowId});
    return Promise.all([saving,opening]).then(()=>({opened:true}));
  }
  async function icon(){
    if(iconBusy){iconAgain=true;return;}iconBusy=true;
    try{
      const [focused]=await chrome.tabs.query({active:true,lastFocusedWindow:true});const d=providers.resolve(focused?.url);
      let status,caption='All workspaces';
      if(d?.capabilities.pollingMonitoring){
        caption=d.displayName+' · Current workspace';
        try{let b=bindings.get(focused.id);if(!b||b.url!==focused.url||Date.now()-b.at>=bindingLifetime){b=(await ensureBound({tab:focused}));}if(b.providerId!==d.id)throw Error('Provider changed.');const model=await readStatus(b);let permission='unknown';try{const V=root.CAEProviderStorageProfiles?.[b.providerId]?.writer();if(V){const dir=await bounded('Vault handle lookup',()=>chatDirectory(b,V));permission=dir?(await bounded('Vault permission check',()=>V.permissionState(dir))).state:'no_handle';}}catch{}status=S.withVaultAccess(model,permission).activity;}catch{status=U.pollingActivity(null,null);}
      }else if(workingOnly){
        const provider=providers.legacy.id,account=await focusedBadgeAccount();
        caption=account?'Current workspace':'All workspaces';
        const [manual,states]=await Promise.all([root.ChatArchiveManualJobs.inspect(account||undefined,provider),chrome.storage.local.get(null)]);
        const chats=new Map(),files=new Map();
        for(const [key,row] of Object.entries(states)){
          if(row?.provider!==provider||!row.account||account&&account!==row.account)continue;
          const scope=JSON.stringify([provider,row.account]);
          if(key==='cae.background-monitor.v1.working-v3.'+scope&&row.unified&&row.dialogue_backend==='vault-v3-fsa')chats.set(row.account,row);
          if(key==='cae.v3.catalog.monitor.'+scope&&row.schema===1)files.set(row.account,{...row,catalogV3:true});
        }
        const scopes=new Set([account||manual?.accountId,...chats.keys(),...files.keys()]);
        status=U.indicator([...scopes].map(a=>U.activity(a===manual?.accountId?manual:null,files.get(a),chats.get(a))));
// @historical-begin
      }else{
      const [m,records,local,account]=await Promise.all([root.ChatArchiveManualJobs.inspect(),root.ChatArchiveLibraryStore.list(),chrome.storage.local.get('cae.background.v2'),focusedBadgeAccount()]);caption=account?'Current workspace':'All workspaces';
      const sync=local['cae.background.v2']?.workspaces||{};
      if(root.CAEBackgroundHost?.port?.(providers.legacy.id)?.unified){
       const states=await chrome.storage.local.get(null);
       for(const [k,v] of Object.entries(states))if(k.startsWith('cae.background-monitor.v1.working-v3.')&&v?.provider===providers.legacy.id&&v.unified)
        sync[v.account]=v;
      }
      status=account
        ?U.activity(m?.accountId===account?m:null,records.find(c=>c.account_id===account),sync[account])
        :U.indicator([U.activity(m,null,null),...records.map(c=>U.activity(null,c,null)),...Object.values(sync).map(c=>U.activity(null,null,c))]);
// @historical-end
      }
      {const [current]=await chrome.tabs.query({active:true,lastFocusedWindow:true});if(current?.id!==focused?.id||current?.url!==focused?.url){iconAgain=true;return;}}
      if(chrome.action?.setIcon)await chrome.action.setIcon({path:{16:'icons/cae-'+status.icon+'-16.png',32:'icons/cae-'+status.icon+'-32.png'}});
      if(chrome.action?.setBadgeBackgroundColor)await chrome.action.setBadgeBackgroundColor({color:status.color});
      if(chrome.action?.setBadgeTextColor)await chrome.action.setBadgeTextColor({color:'#ffffff'});
      if(chrome.action?.setBadgeText)await chrome.action.setBadgeText({text:status.code});
      if(chrome.action?.setTitle)await chrome.action.setTitle({title:'Chat Archive Exporter - '+caption+' · '+status.label});
    }catch(e){console.warn('CAE status icon:',e?.message||e);}finally{iconBusy=false;if(iconAgain){iconAgain=false;scheduleIcon();}}
  }
  function scheduleIcon(){clearTimeout(iconTimer);iconTimer=setTimeout(icon,180);}
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&Object.keys(changes).some(k=>
// @historical-begin
!workingOnly&&(['cae.library-status.v2','cae.background.v2'].includes(k)||k.startsWith('cae.catalog-job.v1.')||k.startsWith('cae.workspace-snapshot.v1.'))||
// @historical-end
['cae.manual-status.v2','cae.ui.vault-access.v1'].includes(k)||k.startsWith('cae.v3.catalog.monitor.')||k.startsWith('cae.manual-status.v2.')||k.startsWith('cae.background-monitor.v1.')))scheduleIcon();
    if(area==='local'&&changes[U.KEY]?.newValue?.widgetEnabled){
      chrome.tabs.query({url:providers.list().filter(p=>p.id===providers.legacy.id||p.capabilities.pollingMonitoring).flatMap(p=>p.hostPatterns)}).then(async tabs=>{
        for(const tab of tabs)if(tab.id&&!tab.discarded)await ensureWidget(tab.id).catch(()=>{});
      }).catch(()=>{});
    }
  });
  chrome.tabs.onActivated?.addListener(scheduleIcon);
  chrome.windows?.onFocusChanged?.addListener(scheduleIcon);
  chrome.tabs.onRemoved?.addListener(forgetBinding);
  chrome.tabs.onUpdated?.addListener((id,change)=>{if(change.url||change.status==='loading')forgetBinding(id);});
  chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
    if(!message?.type?.startsWith('CAE_UI_')||sender.id!==chrome.runtime.id)return false;
    const context=contextOf(sender);
    if(!context||message.target)return false;
    const fromPage=context==='chat'||context==='polling';
    let work;
    try{
      if(message.type==='CAE_UI_BIND'&&!fromPage){
        work=chrome.tabs.get(message.tabId).then(t=>{
          if(providers.resolve(t.url)?.capabilities.pollingMonitoring)return bindTab(t.id).then(()=>({ok:true}));
          if(providers.isLegacyUrl(t.url)&&message.observed&&(workingOnly?root.ChatArchiveStorageProfile.validAccount(message.accountId):
// @historical-begin
root.ChatArchiveLibraryStore.validId(message.accountId)||
// @historical-end
false))
            rememberBinding(t.id,{accountId:message.accountId,display:String(message.display||'Workspace').slice(0,150),url:t.url,at:Date.now()});
          return {ok:true};
        });
      }else if(message.type==='CAE_UI_WIDGET_EVENT'&&fromPage){
        if(message.action==='dismiss')return false; // Tab-local. No preference or policy write.
        if(message.action!=='open'||!['all','library','monitor','settings'].includes(message.mode))return false;
        work=openWidgetPanel(sender,message.mode);
      }else if(message.type==='CAE_UI_WIDGET_BIND'&&fromPage){work=widgetState(sender);}
      else if(message.type==='CAE_UI_WIDGET_STATUS'&&fromPage){work=widgetState(sender);}
// @historical-begin
      else if(message.type==='CAE_UI_CHAT_CACHE'&&!fromPage){work=vaultChatList(message.accountId,message.display);}
      else if(message.type==='CAE_UI_WORKSPACE_HISTORY'&&!fromPage){work=workspaceHistory(message.accountId,message.display,message.force===true);}
// @historical-end
      else if(['CAE_UI_SHOW_WIDGET','CAE_UI_TOGGLE_WIDGET'].includes(message.type)&&!fromPage){
        work=ensureWidget(message.tabId).then(()=>chrome.tabs.sendMessage(message.tabId,
          {type:message.type==='CAE_UI_TOGGLE_WIDGET'?'CAE_UI_WIDGET_TOGGLE':'CAE_UI_WIDGET_SHOW'},{frameId:0}));
      }else if(message.type==='CAE_UI_OPEN_SETTINGS'&&fromPage){
        const section=['settings','activity','tools'].includes(message.section)?message.section:'settings';
        work=openExtensionSettings(sender.tab.id,section);
      }else if(message.type==='CAE_UI_OPEN_PANEL'&&fromPage){
        work=openWidgetPanel(sender,['all','library','monitor','settings'].includes(message.mode)?message.mode:'all');
      }else return false;
      Promise.resolve(work).then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e?.message||e)}));
    }catch(e){sendResponse({ok:false,error:String(e?.message||e)});}
    return true;
  });
  scheduleIcon();
})(globalThis);
