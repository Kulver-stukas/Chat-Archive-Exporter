/* UI routing and cached-state observer only. Frozen archive engines are never modified. */
(function(root){
  'use strict';
  const U=root.CAEUIState,providers=root.ChatArchiveProviders;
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
  const safeLine=v=>String(v??'').replace(/https?:\/\/\S+/gi,'[URL]').replace(/\bBearer\s+\S+/gi,'[credential]')
    .replace(/\b(?:sig|token|access_token)=[^&\s]+/gi,'[signature]').replace(/[\u0000-\u0008\u000b-\u001f]/g,' ').slice(0,360);
  const formatLogs=(entries,n=12)=>Array.isArray(entries)?entries.slice(-n).map(x=>{
    const time=x?.at?new Date(x.at).toLocaleTimeString():'';
    return (time?'['+time+'] ':'')+(x?.level?x.level+': ':'')+safeLine(x?.message??x?.text??'');
  }).filter(Boolean):[];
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
  const historyRetries=new Map();
  async function workspaceHistory(accountId,display,force=false){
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
  function preferSaved(local,receipt,finished){return !!receipt&&!local?.active&&(!local||!finished||Date.parse(receipt.finished_at)>Date.parse(finished));}
  async function widgetState(sender){
    let b;
    try {b=await ensureBound(sender);}catch(e){return {verified:false,label:'Reconnecting',busy:false,
      monitoringSummary:'Workspace verification temporarily unavailable. Retrying automatically.',
      connectionCode:['AUTH_REQUIRED','SESSION_TIMEOUT','NETWORK_ERROR','SESSION_INVALID_RESPONSE','WORKSPACE_UNVERIFIED','BRIDGE_UNAVAILABLE'].includes(e?.code)?e.code:'CONNECTION_UNAVAILABLE',reconnecting:true};}
    if(b.url!==sender.tab.url)return {verified:false,label:'Workspace changed',busy:false};
    if(b.providerId&&b.providerId!==providers.legacy.id)return pollingWidget(b);
    const results=await Promise.allSettled([
      bounded('Manual job status',()=>root.ChatArchiveManualJobs.inspect()),
      bounded('Library status',()=>root.ChatArchiveLibraryJobs.inspect(b.accountId,false)),
      bounded('Monitoring status',()=>root.ChatArchiveSync.inspect(b.accountId)),
      bounded('Saved workspace activity',()=>workspaceHistory(b.accountId,b.display)).catch(()=>null)]);
    const [manual,library,sync,history]=results.map(r=>r.status==='fulfilled'?r.value:null);
    const known=results.map(r=>r.status==='fulfilled');
    const m=manual?.accountId===b.accountId?manual:null;
    const a=U.activity(m,library,sync);
    const unknown=a.code==='MAN'&&(!known[1]||!known[2]);
    const task=U.running(m)?{kind:'Chat export',done:m.chatsDone||0,total:m.totalChats||0}:U.running(library?.job)?
      {kind:library.job.kind==='archive'?'File archive':'Library inventory',done:library.job.files_done||library.job.checked||0,total:library.job.total_files||library.job.total_details||0}:null;
    let vault='Not connected',vaultPermission='no_handle';
    let vaultError=null;
    try{
      // Reuse the writer's failure observation instead of querying another handle on every widget poll.
      if(sync?.enabled&&sync.access?.checkedAt&&sync.access.worker==='error'){
        vaultPermission='error';vault=String(sync.vaultName||'Vault')+' - Permission check failed';vaultError=sync.access.workerErrorName||sync.access.errorName||'PermissionError';
      }else{
      const dir=await bounded('Vault handle lookup',()=>root.ChatArchiveVault.restoreWorkspaceDirectory(b.accountId));
      if(dir){
        const p=await bounded('Vault permission check',()=>root.ChatArchiveVault.permissionState(dir));vaultPermission=p.state;
        const bgGranted=sync?.enabled&&sync?.access?.worker==='granted'&&sync?.access?.offscreen==='granted';
        const label={granted:'Connected',prompt:bgGranted?'Background connected (confirm here)':'Confirmation required',denied:'Access denied',error:'Permission check failed',unsupported:'Permission check unsupported'};
        vault=String(dir.name||'Vault')+' - '+(label[p.state]||'Access unknown');
        if(p.state==='error')vaultError=p.errorName||'PermissionError';
      }
      }
    }catch(e){vault='Access status unavailable';vaultPermission='unknown';vaultError=e.code||'UNAVAILABLE';}
    const warning=vaultError?'Vault access check: '+vaultError:!known.slice(0,3).every(Boolean)?'One or more controller statuses unavailable.':'';
    const savedManual=preferSaved(m,history?.manual,m?.finishedAt||m?.updatedAt);
    const savedLibrary=preferSaved(library?.job,history?.library,library?.job?.finished_at);
    const manualSummary=savedManual?history.manual.summary:!known[0]?'Unknown':m?`${U.humanStatus(m)} - ${safeLine(m.message||'')}. Chats: ${m.chatsDone||0}/${m.totalChats||0} processed; ${m.counts?.saved||0} ${m.destination==='vault'?'saved':'prepared'}, ${m.counts?.skipped||0} skipped, ${m.counts?.failed||0} failed.`:'No manual export recorded.';
    const librarySummary=savedLibrary?history.library.summary:!known[1]?'Unknown':library?.job?`${U.humanStatus(library.job)}: ${safeLine(library.job.detail||'')}`:'No Library task recorded.';
    const syncSummary=!known[2]?'Unknown':sync?.enabled?`${safeLine(sync.status||'idle')} · ${sync.trackedChats||0} indexed chats · ${sync.queue||0} queued · ${sync.buffer?.pending||0} buffered · ${sync.buffer?.conflicts||0} conflicts`:'Off';
    return {verified:true,scope_stale:false,canExport:/\/c\/[0-9a-f-]{36}/i.test(sender.tab.url||''),
      workspace:b.display,label:unknown?'Monitoring status unavailable':a.label,badge:unknown?null:a.code,symbol:a.symbol,badgeColor:a.color,icon:a.icon,busy:a.busy,monitoring:known[1]&&known[2]?a.monitoring:null,vault,vaultPermission,task,warning,
      monitoringSummary:!known[1]||!known[2]?'Monitoring status partially unavailable':a.monitoring?'Monitoring enabled; waiting for changes':'Monitoring disabled',
      manualSummary,librarySummary,syncSummary,
      syncVault:sync?.vaultName||'',syncSince:sync?.since||null,syncMessage:safeLine(sync?.message||''),
      logs:{manual:savedManual?[history.manual.summary]:formatLogs(m?.logs,12),inventory:savedLibrary?[history.library.summary]:formatLogs(library?.events,12),monitoring:formatLogs(sync?.logs,16)}};
  }
  async function pollingState(b){
    const p=root.CAEBackgroundHost?.port(b.providerId);if(!p?.inspectCached)throw Error('Monitoring status unavailable.');
    return bounded('Monitoring status',()=>p.inspectCached(b.accountId));
  }
  async function pollingWidget(b){
    const [sync,manual]=await Promise.all([pollingState(b).catch(()=>null),bounded('Manual job status',()=>root.CAEWorkspaceSnapshot.cachedInspect(b.providerId,b.accountId)).catch(()=>null)]);
    const a=U.pollingActivity(manual,sync),V=root.CAEProviderStorageProfiles?.[b.providerId]?.writer();let vault='Not connected',vaultPermission='no_handle',warning='';
    try{const dir=await bounded('Vault handle lookup',()=>V.restoreWorkspaceDirectory(b.accountId));if(dir){const v=await bounded('Vault permission check',()=>V.permissionState(dir));vaultPermission=v.state;vault=String(dir.name||'Vault')+' - '+({granted:'Connected',prompt:'Confirmation required',denied:'Access denied',error:'Permission check failed',unsupported:'Permission check unsupported'}[v.state]||'Access unknown');if(v.state==='error')warning='Vault access check: '+(v.errorName||'PermissionError');}}catch{vault='Access status unavailable';vaultPermission='unknown';warning='Vault access check: UNAVAILABLE';}
    return {verified:true,workspace:b.display,canExport:!!b.currentId,label:a.label,badge:a.code,symbol:a.symbol,badgeColor:a.color,icon:a.icon,busy:a.busy,monitoring:sync?.enabled??null,vault,vaultPermission,warning,
      task:U.running(manual)?{kind:'Manual export',done:manual.cursor||0,total:manual.total||0}:null,
      monitoringSummary:sync?.enabled?'Polling Beta · '+(sync.alarmArmed?'scheduler armed':'scheduler not verified'):sync?'Monitoring disabled':'Monitoring status unavailable',
      manualSummary:manual?U.humanStatus(manual)+' · '+(manual.counts?.saved||0)+' saved':'No manual job recorded.',librarySummary:'Independent Library monitoring not available.',
      syncSummary:sync?.enabled?(sync.status+' · '+(sync.queue||0)+' queued · '+(sync.counts?.saved||0)+' saved'):sync?'Off':'Unknown',syncMessage:sync?.lastCode||'',
      logs:{manual:[],inventory:[],monitoring:(sync?.events||[]).slice(-12).map(e=>new Date(e.at).toLocaleTimeString()+' '+e.entity+' '+e.action)}};
  }
  async function vaultChatList(accountId,display){
    const C=root.CAEUIChatListCache;
    if(!C||!root.ChatArchiveLibraryStore.validId(accountId))throw Error('Invalid workspace.');
    const cfg=root.ChatArchiveSync._state?.()?.workspaces?.[accountId]||null;
    let prefix=cfg?.prefix||root.ChatArchivePaths.createLayout(display).prefix;
    let ledger=null,mirror=null;
    // No permission prompt, migration or write. If this UI context cannot read
    // the user's Vault, try the already verified background mirror instead.
    try{
      const dir=await root.ChatArchiveVault.restoreWorkspaceDirectory(accountId);
      if(dir&&(await root.ChatArchiveVault.permissionState(dir))?.state==='granted'){
        prefix=await root.ChatArchiveVault.resolveWorkspacePrefix(dir,prefix,accountId);
        ledger=await root.ChatArchiveVault.readJson(dir,root.ChatArchiveVault.workspaceIndexPath(prefix));
        const bound=await root.ChatArchiveVault.restoreWorkspaceDirectory(accountId);
        if(!bound||typeof dir.isSameEntry!=='function'||!await root.ChatArchiveVault.deadline(dir.isSameEntry(bound),3000,'Chat index binding verification'))ledger=null;
      }
    }catch(_e){ledger=null;}
    try{mirror=await root.ChatArchiveSyncSpool.readMirror(accountId,prefix);}catch(_e){}
    return C.fromIndex(ledger,mirror,accountId,prefix);
  }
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
  async function icon(){
    if(iconBusy){iconAgain=true;return;}iconBusy=true;
    try{
      const [focused]=await chrome.tabs.query({active:true,lastFocusedWindow:true});const d=providers.resolve(focused?.url);
      let status,caption='All workspaces';
      if(d?.capabilities.pollingMonitoring){
        caption=d.displayName+' · Current workspace';
        try{let b=bindings.get(focused.id);if(!b||b.url!==focused.url||Date.now()-b.at>=bindingLifetime){b=(await ensureBound({tab:focused}));}if(b.providerId!==d.id)throw Error('Provider changed.');const [sync,manual]=await Promise.all([pollingState(b),root.CAEWorkspaceSnapshot.cachedInspect(b.providerId,b.accountId).catch(()=>null)]);status=U.pollingActivity(manual,sync);}catch{status=U.pollingActivity(null,null);}
      }else{
      const [m,records,local,account]=await Promise.all([root.ChatArchiveManualJobs.inspect(),root.ChatArchiveLibraryStore.list(),chrome.storage.local.get('cae.background.v2'),focusedBadgeAccount()]);caption=account?'Current workspace':'All workspaces';
      const sync=local['cae.background.v2']?.workspaces||{};
      status=account
        ?U.activity(m?.accountId===account?m:null,records.find(c=>c.account_id===account),sync[account])
        :U.indicator([U.activity(m,null,null),...records.map(c=>U.activity(null,c,null)),...Object.values(sync).map(c=>U.activity(null,null,c))]);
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
    if(area==='local'&&Object.keys(changes).some(k=>['cae.manual-status.v2','cae.library-status.v2','cae.background.v2','cae.ui.vault-access.v1'].includes(k)||k.startsWith('cae.background-monitor.v1.')||k.startsWith('cae.workspace-snapshot.v1.')))scheduleIcon();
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
          if(providers.isLegacyUrl(t.url)&&message.observed&&root.ChatArchiveLibraryStore.validId(message.accountId))
            rememberBinding(t.id,{accountId:message.accountId,display:String(message.display||'Workspace').slice(0,150),url:t.url,at:Date.now()});
          return {ok:true};
        });
      }else if(message.type==='CAE_UI_WIDGET_BIND'&&fromPage){work=widgetState(sender);}
      else if(message.type==='CAE_UI_WIDGET_STATUS'&&fromPage){work=widgetState(sender);}
      else if(message.type==='CAE_UI_CHAT_CACHE'&&!fromPage){work=vaultChatList(message.accountId,message.display);}
      else if(message.type==='CAE_UI_WORKSPACE_HISTORY'&&!fromPage){work=workspaceHistory(message.accountId,message.display,message.force===true);}
      else if(['CAE_UI_SHOW_WIDGET','CAE_UI_TOGGLE_WIDGET'].includes(message.type)&&!fromPage){
        work=ensureWidget(message.tabId).then(()=>chrome.tabs.sendMessage(message.tabId,
          {type:message.type==='CAE_UI_TOGGLE_WIDGET'?'CAE_UI_WIDGET_TOGGLE':'CAE_UI_WIDGET_SHOW'},{frameId:0}));
      }else if(message.type==='CAE_UI_OPEN_SETTINGS'&&fromPage){
        const section=['settings','activity','tools'].includes(message.section)?message.section:'settings';
        work=openExtensionSettings(sender.tab.id,section);
      }else if(message.type==='CAE_UI_OPEN_PANEL'&&fromPage){
        const mode=['all','library','monitor','settings'].includes(message.mode)?message.mode:'all',windowId=sender.tab.windowId;
        // Opening remains directly tied to the user's click; no async provider call.
        const providerId=providers.resolve(sender.tab.url)?.id;const saving=chrome.storage.session.set({['cae.ui.intent.'+windowId]:{mode,providerId,windowId,at:Date.now(),nonce:crypto.randomUUID()}});
        const opening=chrome.sidePanel.open({windowId});
        work=Promise.all([saving,opening]).then(()=>({opened:true}));
      }else return false;
      Promise.resolve(work).then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e?.message||e)}));
    }catch(e){sendResponse({ok:false,error:String(e?.message||e)});}
    return true;
  });
  scheduleIcon();
})(globalThis);
