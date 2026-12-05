function startLegacyPanel() {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = {
    port: null, tab: null, scope: null, mode: 'current', directory: null, currentContextPending:false,
    chats: [], projects: [], selected: new Set(), selectedProjects:new Set(), collapsed: new Set(), requests: new Map(), nextId: 1,
    busy: false, cancel: false, warnings: [], sync: null, syncLoaded: false, syncAccountId: null,
    lastVerifiedWorkspace: null, chatVaultEvidence:null, chatVaultRead:null, chatVaultAt:0, chatVaultAttempt:null,
    connecting: null, listLoading: null, listAccountId: null, listLoadedAt: 0, listCacheLoading: null, listSource: null, listLoadAccount: null,
    nextAutoAttempt: 0, autoFailures: 0, reconnectTimer: null,
    vaultPermission: 'unknown', vaultCandidate:null, lastConnectionCode:null, lastControllerCode:null, lastControllerCommand:null,
    library: null, libraryStatusAccount:null, libraryAccountId: null, libraryLoadedAt: 0, libraryLoading: null,
    libraryJob: null, sharedActivity:null, libraryLoadError:null, librarySelected: new Set(), libraryCatalogRevision: -1, libraryRefresh: null, librarySubmitting: false,
  };

  const SURFACE=document.body.dataset.surface||'panel';
  const U=globalThis.CAEUIState;
  const E=globalThis.ChatArchiveExportSelection;
  const EXPORT_PREFS_KEY='cae.export.preferences.v1';
  const EXPORT_FIELDS=['questions','answers','thinking','uploadedFiles','generatedFiles'];
  const exportDefaults={questions:true,answers:true,thinking:true,uploadedFiles:true,generatedFiles:true,completeConversation:true};
  const cleanExportPrefs=raw=>E?.preferences?E.preferences(raw):Object.fromEntries(Object.keys(exportDefaults).map(k=>[k,raw?.[k]!==false]));
  let exportPrefs=cleanExportPrefs(),exportPrefsReady=false,exportPrefsPending=0,exportPrefsPromise=null,exportStoredRevision=-1;
  let messageSelection=null,messageSelectorOpen=false,messageSelectionLoading=false,messageLoadGeneration=0,messageLoadBinding=null;
  // Selection follows navigation only within the workspace in which the user opened it.
  const MESSAGE_FOLLOW_DELAY_MS=300, MESSAGE_LIVE_MS=15000;
  let messageLiveTimer=null,messageLiveRunning=false,messageLiveEpoch=0,messageLiveFailures=0,messageExportFrozen=false;
  let messageAutoAccount=null,messageAutoPending=false,messageAutoTimer=null,contextGeneration=0;
  let uiView=SURFACE==='options'?'settings':'export',prefs=U.preferences(),previousView='export';
  let uiWindowId=null,libraryCollapsed=new Set(),libraryVisible=[],uiIntent=null;
  const sourceTabId=Number(new URLSearchParams(location.search).get('tab'))||null;
  function route(view){
    if(!['export','activity','settings','tools','trash','migration','configuration'].includes(view))return;
    if(SURFACE==='popup'&&view==='activity'){openPanel('monitor');return;}
    if(SURFACE==='popup'&&['migration','configuration'].includes(view)){openPanel(view);return;}
    // Service views are local; the popup exposes only their operational subset.
    previousView=['tools','migration','trash','settings'].includes(uiView)?previousView:uiView;uiView=view;applyModeView(state.mode);
    if(view==='trash')readTrash(true).catch(fail);
    if(view==='migration'||view==='configuration')document.querySelector('main')?.scrollTo(0,0);
    if(view==='configuration'){if(configurationLive()&&state.directory)requestConfigurationReload();else configurationControls();}
    if(view==='tools'||view==='migration')refreshOnboarding(state.directory,state.scope?.accountId,true).catch(fail);
    if(view==='activity'||view==='tools'||view==='settings'||view==='migration'){
      refreshManual().catch(fail);refreshSync().catch(fail);refreshLibraryState(true).catch(fail);refreshSharedActivity(true).catch(()=>{});
    }
  }
  async function openOptions(view='settings'){
    // Only explicit "open in tab" and directory-picker actions use this page.
    // Reuse the existing settings tab instead of creating one for every click.
    const tab=state.tab?.id||sourceTabId;
    const base=chrome.runtime.getURL('options.html');
    const url=base+(tab?'?tab='+tab:'')+'#'+view;
    try{
      const existing=(await chrome.tabs.query({})).find(t=>(t.url||'').startsWith(base));
      if(existing?.id&&typeof chrome.tabs.update==='function'){
        await chrome.tabs.update(existing.id,{url,active:true});
        if(existing.windowId&&chrome.windows?.update)await chrome.windows.update(existing.windowId,{focused:true});
      }else await chrome.tabs.create({url});
    }catch(error){fail(error);}
  }
  function openPanel(name,refresh=false,extra={}){
    const windowId=state.tab?.windowId??uiWindowId;
    if(!Number.isInteger(windowId)){status('Activate a browser window and reopen the popup.');return;}
    // Call open in this click handler, before awaits: preserve the user gesture.
    const intent={mode:name,refresh,...extra,at:Date.now(),nonce:crypto.randomUUID()};
    const saved=chrome.storage.session.set({['cae.ui.intent.'+windowId]:intent});
    const opened=chrome.sidePanel.open({windowId});
    Promise.all([saved,opened]).then(()=>{if(SURFACE==='popup')window.close();}).catch(fail);
  }
  async function acceptedExport(){
    if(SURFACE==='popup'){route('export');status('Export accepted. Open Monitor in the side panel for progress.');return;}
    if(SURFACE!=='panel'){route('activity');return;}
    if($('keepPanelOpen').checked||!prefs.autoClosePanel){uiView='activity';applyModeView(state.mode);return;}
    if(typeof chrome.sidePanel?.close!=='function'){
      uiView='activity';applyModeView(state.mode);status('Accepted. This Chrome version cannot close the panel automatically.');return;
    }
    try{await chrome.sidePanel.close({windowId:uiWindowId??state.tab?.windowId});}
    catch(e){uiView='activity';applyModeView(state.mode);status('Accepted. You can close the panel; the job continues.');}
  }
  function vaultRepairNeeded(){
    const bad=['error','unsupported','denied','no_handle'];
    return bad.includes(state.vaultPermission)||state.vaultPermission==='prompt'||!!state.sync?.enabled&&bad.includes(state.sync?.access?.worker);
  }
  let onboarding=null, onboardingDir=null, onboardingAccount=null, onboardingAt=0;
  const offeredVaults=new Map();
  let retainedCheck=null,trashViewBinding=null;
  function onboardingCurrent(){return state.directory&&state.vaultPermission==='granted'&&providers.verified(state.scope)&&!state.currentContextPending&&
    onboardingDir===state.directory&&onboardingAccount===state.scope?.accountId?onboarding:null;}
  function onboardingUI(){return ChatArchiveVaultOnboarding.uiPolicy(onboardingCurrent());}
  function onboardingBlocked(){const o=onboardingCurrent();return !!state.directory&&(!o||o.session||!['new','v2','completed','fresh'].includes(o.state));}
  function migrationHeld(){return !!onboardingCurrent()?.session;}
  function onboardingOptions(){return {accountId:state.scope?.accountId,tabId:state.tab?.id,display:state.scope?.display,identity:state.scope?.archiveIdentity||null};}
  function renderOnboarding(){
    const o=onboardingCurrent(),box=$('vaultOnboarding');if(!box)return;
    const policy=onboardingUI(),show=policy.prompt;
    // applyModeView initially reveals every Tools card. Override it using
    // verified, current workspace evidence, including after permission loss.
    $('toolsMigration')?.classList.toggle('hidden',uiView!=='tools'||!policy.tools);
    const checkButton=$('checkRetained'),assistant=$('openMigrationAssistant');
    const completed=o?.state==='completed'&&!o.session&&policy.review;
    const same=retainedCheck&&integrityCurrent(retainedCheck);
    if(retainedCheck&&!same)retainedCheck=null;
    const changed=completed&&(o.indexChanged||o.lastChanged||retainedCheck?.changed);
    assistant?.classList.toggle('primary',!!(o?.session||policy.offer||changed));
    if(checkButton){
      checkButton.classList.toggle('hidden',!completed);
      checkButton.disabled=!!retainedCheck?.running;
      checkButton.textContent=o?.snapshot?'Compare retained v1 files':'Record current v1 baseline';
      $('retainedStatus').textContent=o?.indexChanged?'The retained workspace index changed. Review the v1 archive.':
        retainedCheck?.message||(o?.lastChanged?'The last file comparison found changes in the retained v1 archive.':completed?(o.snapshot?'Migration complete. A baseline is available for file comparison.':'Migration complete. Record a first comparison point for this older import.'):'Review or resume a verified legacy archive.');
    }
    if(trashViewBinding&&(!integrityCurrent(trashViewBinding)||state.vaultPermission!=='granted')){
      trashViewBinding=null;for(const id of ['trashJobs','trashMonitorJobs'])$(id)?.replaceChildren();trashRows=[];trashSelection.clear();trashExpanded.clear();trashSelectionScope=null;trashButtons();$('trashList')?.replaceChildren();
      if($('trashListStatus'))$('trashListStatus').textContent='Reconnect the current Vault to read Trash.';
      showTrashMarker(0);
    }
    box.classList.toggle('hidden',!show);
    $('vaultOnboardingNotice')?.classList.toggle('hidden',!show||uiView==='settings'||uiView==='tools'||uiView==='migration');
    $('postMigrationHint')?.classList.toggle('hidden',!(o?.state==='completed'&&!o.session&&policy.review));
    refreshLegacyButtons();
    if(!show)return;
    $('vaultOnboardingStatus').textContent=o.reason|| (o.session?'Migration prepared or pending. Local monitoring remains paused.':o.state==='mixed'?'Legacy v1 and v2 archives detected. Review the existing import before continuing.':'Legacy Vault v1 detected for this workspace.');
    const known=policy.review&&['legacy','mixed'].includes(o.state);
    const activeMigration=manualJob?.active&&manualJob.mode==='migration'&&manualJob.accountId===state.scope?.accountId;
    $('reviewDetectedLegacy').disabled=!!manualJob?.active&&!activeMigration||!policy.review&&!activeMigration&&!o.session;
    $('reviewDetectedLegacy').classList.toggle('hidden',!policy.review&&!activeMigration&&!o.session);
    $('reviewDetectedLegacy').textContent=activeMigration?'View migration progress':o.session?'Continue migration':'Review legacy archive';
    $('freshVault').disabled=!!manualJob?.active||!!o.session||!known;
    $('freshVault').classList.toggle('hidden',!known);
    if($('vaultOnboardingNotice'))$('vaultOnboardingNotice').textContent=o.session?'Vault migration pending — continue':'Vault needs review — open Settings';
    $('restoreMigrationMonitoring').classList.toggle('hidden',!(o.session&&['new','v2','completed','fresh'].includes(o.state)&&!manualJob?.active));
    if(o.session){$('syncEnabled').checked=false;$('syncSources').checked=false;$('libraryMonitor').checked=false;$('libraryMonitorOnStart').checked=false;}
  }
  async function refreshOnboarding(dir,account,force=false){
    if(!dir||!account||state.vaultPermission!=='granted')return;
    if(!force&&dir===onboardingDir&&account===onboardingAccount&&Date.now()-onboardingAt<10000)return;
    const result=await ChatArchiveVaultOnboarding.inspect(dir,account,{compareIndex:uiView==='tools'});
    if(state.directory!==dir||state.scope?.accountId!==account)return;
    const wasHeld=migrationHeld();
    onboarding=result;onboardingDir=dir;onboardingAccount=account;onboardingAt=Date.now();
    if(wasHeld&&!result.session)$('libraryMonitorOnStart').checked=prefs.monitorOnStart;
    renderOnboarding();updateSyncApply();refreshButtons();
    // Open the proposal once per physical Vault/workspace on a persistent
    // surface. A popup displays the notice without navigating away. Decide
    // later leaves the notice but does not reopen Settings on every poll.
    if(SURFACE!=='popup'&&onboardingUI().offer){
      const previous=offeredVaults.get(account);
      const same=previous&&(previous===dir||await ChatArchiveVault.deadline(dir.isSameEntry(previous),5000,'Vault identity').catch(()=>true));
      if(!same&&state.directory===dir&&state.scope?.accountId===account&&onboardingUI().offer){
        if(uiView==='settings'||uiView==='tools')offeredVaults.set(account,dir);
        else if(uiView==='export'&&!state.busy&&!manualJob?.active&&!selectorActive()){
          offeredVaults.set(account,dir);route('settings');
        }
      }
    }
  }
  function vaultBindingActive(){return !!(migrationHeld()||manualJob?.active||state.sync?.enabled||state.libraryJob?.enabled||state.libraryJob?.job?.active);}
  function canReselectVault(){return vaultBindingActive()?!!state.directory&&providers.verified(state.scope)&&!state.currentContextPending&&vaultRepairNeeded():!state.busy;}
  function uiRefresh(){
    const account=libraryAccount();const j=manualJob?.accountId===account?manualJob:null;
    const a=U.activity(j,state.libraryJob,state.sync);
    const saved=state.sharedActivity?.account_id===account?state.sharedActivity.manual:null;
    if(saved&&!j?.active&&(!j||!j.finishedAt||Date.parse(saved.finished_at)>Date.parse(j.finishedAt))){
      $('manualSummary').textContent=saved.summary;
      $('progress').classList.add('hidden');$('cancel').classList.add('hidden');$('retryManual').classList.add('hidden');
      $('manualHint').textContent='Recorded in the shared Vault; no job or download is resumed in this browser.';
      $('log').textContent=saved.summary;$('log').classList.remove('hidden');
    }else if(!j){$('manualSummary').textContent=manualJob?.active?'A local export is running in another workspace.':'No manual export recorded.';
      $('progress').classList.add('hidden');$('cancel').classList.add('hidden');$('retryManual').classList.add('hidden');$('log').textContent='';$('log').classList.add('hidden');
    }
    $('appIcon').src='icons/cae-'+a.icon+'-32.png';
    const unknown=a.code==='MAN'&&(!state.syncLoaded||!account||state.libraryStatusAccount!==account);
    $('appIcon').alt=unknown?'Monitoring status unavailable':a.label;
    const badge=$('activityBadge');badge.hidden=unknown;badge.textContent=a.code;badge.style.backgroundColor=a.color;badge.title=a.label;
    $('overallStatus').textContent=unknown?'Monitoring status unavailable':a.label;
    // A permission check in a newly opened UI document may return 'prompt'
    // even while the background/offscreen writer still has a valid grant.
    // Never describe that as Vault disconnection, or derive it from a canceled Save.
    const bg=state.sync?.enabled&&state.sync?.access?.worker==='granted'&&state.sync?.access?.offscreen==='granted';
    const permission={granted:'connected',prompt:bg?'background connected; confirm here':'confirmation required here',
      denied:'access denied',no_handle:'not connected',unsupported:'permission check unavailable',
      error:'permission check unavailable',unknown:'checking access'};
    const selected=state.directory||state.vaultCandidate,verified=providers.verified(state.scope)&&!state.currentContextPending;
    $('vaultBadge').textContent=selected?'Vault: '+selected.name+' - '+(!verified?'verify workspace first':state.directory?permission[state.vaultPermission]||'checking access':'connect to this workspace'):'Vault not selected';
    const setup=SURFACE==='popup'&&!state.directory;
    $('headerReconnect').classList.toggle('hidden',!setup&&(!selected||verified&&!!state.directory&&state.vaultPermission==='granted'&&!vaultRepairNeeded()));
    $('headerReconnect').textContent=setup?'Set up Vault':state.directory?'Reconnect Vault':'Connect Vault';
    $('headerReconnect').disabled=!setup&&!verified;
    $('reconnect').classList.toggle('required-action',!verified);
    $('toolsReconnectVault').classList.toggle('required-action',state.vaultPermission!=='granted');
    $('pickFolder').classList.toggle('required-action',!state.directory||vaultRepairNeeded());
    $('headerReconnect').title=setup?'Open Vault setup in Settings.':verified?'Connect or restore this selected Vault.':'Reconnect ChatGPT first; the workspace must be verified.';
    $('quickVault').disabled=onboardingBlocked()||state.busy||state.currentContextPending||!state.port||!state.scope?.observed||!state.scope.currentId||!state.directory;
    $('showWidget').disabled=!state.scope?.observed||!state.tab;
    $('showWidget').textContent='Show / hide widget on this tab';
    $('toolsReconnectVault').disabled=!selected||!verified;
    $('pickFolder').disabled=!canReselectVault();
    $('pickFolder').textContent=state.directory&&vaultBindingActive()&&vaultRepairNeeded()?'Reselect original Vault…':state.directory?'Change Vault…':'Choose Vault…';
    const summary=state.library?.summary;
    $('inventoryBrief').textContent=state.libraryJob?.job?.active?U.humanStatus(state.libraryJob.job)+': '+(state.libraryJob.job.detail||''):
      summary?`${summary.total||0} files in saved inventory. ${summary.selectable??0} originals requestable.`:(state.directory?'No saved inventory. Start inventory if no legacy catalog is available.':'No saved inventory. Choose a Vault before starting.');
    $('catalogStamp').textContent=state.library?.captured_at?'Saved catalog: '+new Date(state.library.captured_at).toLocaleString():'No saved catalog for this workspace.';
    $('panelCloseHint').textContent=$('keepPanelOpen').checked||!prefs.autoClosePanel?'Panel stays open for monitoring.':
      typeof chrome.sidePanel?.close==='function'?'Closes after export is accepted.':'Auto-close is unavailable in this Chrome version.';
    $('keepPanelOpen').title=$('panelCloseHint').textContent;
    refreshLegacyButtons();
  }
  async function savePreferences(){
    prefs=U.preferences({theme:$('themeSelect').value,autoClosePanel:$('autoClosePanel').checked,
      widgetEnabled:$('widgetEnabled').checked,monitorOnStart:migrationHeld()?prefs.monitorOnStart:$('libraryMonitorOnStart').checked});
    await chrome.storage.local.set({[U.KEY]:prefs});applyPreferences();
    // Visible existing tabs can obtain the optional UI without reloading the site.
    if(prefs.widgetEnabled&&state.tab?.id)chrome.runtime.sendMessage({type:'CAE_UI_SHOW_WIDGET',tabId:state.tab.id}).catch(fail);
  }
  function applyPreferences(){
    document.documentElement.dataset.theme=prefs.theme;
    $('themeSelect').value=prefs.theme;$('autoClosePanel').checked=prefs.autoClosePanel;
    $('widgetEnabled').checked=prefs.widgetEnabled;if(!pendingRestore())$('libraryMonitorOnStart').checked=!migrationHeld()&&prefs.monitorOnStart;
    uiRefresh();
  }
  function exportCategoriesSelected(){return EXPORT_FIELDS.some(k=>exportPrefs[k]);}
  function acceptExportPreferences(value){
    const revision=Number.isSafeInteger(value?._revision)&&value._revision>=0?value._revision:0;
    // Events and replies can cross in flight. Only the worker's monotonic
    // revision determines which complete settings snapshot is authoritative.
    if(revision<exportStoredRevision)return false;
    exportStoredRevision=revision;exportPrefs=cleanExportPrefs(value);exportPrefsReady=true;return true;
  }
  function setExportMenu(open,focus=false){
    $('exportContentMenu').classList.toggle('hidden',!open);
    $('exportMenuToggle').setAttribute('aria-expanded',String(open));
    if(open&&focus)$('exportAll').focus();
  }
  function selectorActive(){return SURFACE==='panel'&&!exportPrefs.completeConversation&&messageSelectorOpen;}
  function messageStatus(text='',loading=false){
    const node=$('messageSelectionStatus');node.textContent=text;node.classList.toggle('hidden',!text);
    $('messageLoadProgress').classList.toggle('hidden',!loading);
    $('messageRows').setAttribute('aria-busy',String(loading));
  }
  function selectorVisible(){return selectorActive()&&uiView==='export'&&state.mode==='current';}
  function clearMessageAutoTimer(){clearTimeout(messageAutoTimer);messageAutoTimer=null;}
  function stopLiveMessages(){
    clearTimeout(messageLiveTimer);messageLiveTimer=null;messageLiveEpoch++;
  }
  function liveMessageEligible(){
    return selectorVisible()&&document.visibilityState==='visible'&&!messageExportFrozen&&!state.busy&&
      !state.currentContextPending&&!state.connecting&&!messageSelectionLoading&&exportPrefsReady&&!exportPrefsPending&&
      !!state.port&&sameSelectionBinding(messageSelection);
  }
  function scheduleLiveMessages(delay=MESSAGE_LIVE_MS){
    if(!liveMessageEligible()){stopLiveMessages();return;}
    if(messageLiveTimer!==null||messageLiveRunning)return;
    messageLiveTimer=setTimeout(()=>{messageLiveTimer=null;refreshLiveMessages().catch(()=>{});},delay);
  }
  async function refreshLiveMessages(){
    if(!liveMessageEligible()||messageLiveRunning)return;
    const previous=messageSelection,binding=selectionBinding(),epoch=messageLiveEpoch;
    messageLiveRunning=true;refreshButtons();
    try{
      const chat=await call('CAE_GET_CHAT',{chat:previous.item,expectedAccountId:binding.accountId},null,45000);
      if(epoch!==messageLiveEpoch||!liveMessageEligible()||messageSelection!==previous||!sameSelectionBinding(binding)||chat?.id!==binding.conversationId)return;
      if(!Array.isArray(chat.messages)||!chat.messages.length)throw Error('No readable messages returned.');
      messageLiveFailures=0;
      if(E.selectorSignature(previous.chat)!==E.selectorSignature(chat)){
        const kept=E.reconcileRows(previous.chat,chat,previous.selected,previous.expanded);
        messageSelection={...previous,chat,selected:kept.selected,expanded:kept.expanded};
        messageStatus(kept.lost?kept.lost+' selected row(s) changed or disappeared; review the selection.':'');
        renderMessageSelection();
      }else if(previous.liveError){delete previous.liveError;messageStatus();}
    }catch(e){
      if(epoch===messageLiveEpoch&&liveMessageEligible()&&messageSelection===previous){
        messageLiveFailures=Math.min(3,messageLiveFailures+1);previous.liveError=true;
        messageStatus('Live refresh unavailable; existing selection retained. Use Refresh to retry.');
      }
    }finally{
      messageLiveRunning=false;
      refreshButtons();
      if(messageLiveFailures&&messageLiveTimer!==null){
        clearTimeout(messageLiveTimer);messageLiveTimer=null;
        scheduleLiveMessages(MESSAGE_LIVE_MS*2**messageLiveFailures);
      }else scheduleLiveMessages();
    }
  }
  function maybeAutoLoadMessages(){
    if(!messageAutoPending||!messageAutoAccount||state.currentContextPending||state.connecting||messageExportFrozen||document.visibilityState!=='visible')return;
    if(!state.scope?.observed){if(selectorActive())messageStatus(state.scope?'Workspace not verified. Click Refresh when connected.':'Open a ChatGPT conversation to continue.');return;}
    if(state.scope.accountId!==messageAutoAccount){
      clearMessageAutoTimer();messageAutoPending=false;messageAutoAccount=null;
      if(selectorActive())messageStatus('Workspace changed. Click Refresh to select messages here.');
      return;
    }
    const binding=selectionBinding();
    if(!binding){if(selectorActive())messageStatus('Open a ChatGPT conversation to continue.');return;}
    if(!selectorVisible()||state.busy||messageSelectionLoading||!exportPrefsReady||exportPrefsPending||!state.port)return;
    if(messageAutoTimer!==null)return;
    messageAutoTimer=setTimeout(()=>{
      messageAutoTimer=null;
      if(!messageAutoPending||!selectorVisible()||messageExportFrozen||document.visibilityState!=='visible'||state.busy||state.connecting||state.currentContextPending||!state.port||
        !exportPrefsReady||exportPrefsPending||!sameSelectionBinding(binding)||binding.accountId!==messageAutoAccount)return;
      messageAutoPending=false;
      loadMessageSelection(binding,{verified:true,autoFollow:true}).catch(fail);
    },MESSAGE_FOLLOW_DELAY_MS);
  }
  function setDownloadLabels(selectedFiles=null){
    const main=$('exportCurrent'),menu=$('exportMenuToggle');
    const withFiles=exportPrefs.uploadedFiles||exportPrefs.generatedFiles;
    // Do not claim an exact format before the conversation has been read. No
    // extra API request is made simply to populate a button label.
    const label=!exportPrefs.completeConversation?'Select messages':withFiles?'Download':'Download MD';
    const summary=$('exportContentSummary').textContent;
    main.textContent=label;
    main.title=selectorActive()?'Use Download selection below; Refresh reloads the current conversation.':
      !exportPrefs.completeConversation?'Open the message selector. '+summary:
      'Download the complete conversation. '+summary+'. '+(withFiles?'ZIP if original files are included; otherwise .md.':'Markdown (.md).');
    menu.title='Export content settings: '+summary+'. Saved for all tabs.';
    if(selectedFiles!==null){
      $('downloadMessages').textContent=selectedFiles>0?'Download selection as .zip':'Download selection as .md';
      $('downloadMessages').title=selectedFiles>0?`${selectedFiles} file reference(s) selected. ZIP includes Markdown, obtainable originals and a report.`:
        'Download the selected message content as Markdown (.md).';
    }
  }
  function applyExportPreferences(){
    $('currentSelect').checked=exportPrefs.completeConversation;
    const count=EXPORT_FIELDS.filter(k=>exportPrefs[k]).length;
    $('exportAll').checked=count===EXPORT_FIELDS.length;$('exportAll').indeterminate=count>0&&count<EXPORT_FIELDS.length;
    for(const node of document.querySelectorAll('[data-export-field]'))node.checked=exportPrefs[node.dataset.exportField];
    const labels={questions:'Question',answers:'Answers',thinking:'Thinking',uploadedFiles:'Uploaded files',generatedFiles:'Generated files'};
    $('exportContentSummary').textContent=(count===EXPORT_FIELDS.length?'All content':count?EXPORT_FIELDS.filter(k=>exportPrefs[k]).map(k=>labels[k]).join(', '):'No content selected')+
      (exportPrefs.completeConversation?' · Complete conversation':' · Choose messages in the side panel');
    $('messageSelector').classList.toggle('hidden',!selectorActive());
    if(exportPrefs.completeConversation){
      clearMessageAutoTimer();stopLiveMessages();messageAutoPending=false;
      if(messageSelectionLoading)invalidateMessageSelection('');
    }
    setDownloadLabels();
    if(messageSelection)renderMessageSelection();
    refreshButtons();
  }
  async function ensureExportPreferences(){
    if(exportPrefsReady)return exportPrefs;
    if(exportPrefsPromise)return exportPrefsPromise;
    const operation=syncCommand('CAE_EXPORT_PREFS_GET').then(value=>{
      acceptExportPreferences(value);applyExportPreferences();return exportPrefs;
    }).finally(()=>{if(exportPrefsPromise===operation)exportPrefsPromise=null;});
    exportPrefsPromise=operation;return operation;
  }
  async function patchExportPreferences(patch){
    exportPrefsPending++;
    exportPrefs=cleanExportPrefs({...exportPrefs,...patch});applyExportPreferences();
    try{
      // The worker serializes field patches from every extension page. A panel
      // never writes its stale copy over another tab's settings.
      const value=await syncCommand('CAE_EXPORT_PREFS_PATCH',{patch});
      // The acknowledgement is authoritative even when its storage event has
      // not arrived yet; a newer event received first takes precedence.
      acceptExportPreferences(value);
      applyExportPreferences();
      persistPortable({export:exportPrefs}).catch(e=>log('WARNING: Portable export settings: '+e.message));
    }catch(error){
      exportPrefsReady=false;await ensureExportPreferences().catch(()=>{});throw error;
    }finally{exportPrefsPending--;refreshButtons();}
  }
  function selectionBinding(){return providers.verified(state.scope)&&state.scope.currentId&&state.tab?.id?
    {accountId:state.scope.accountId,conversationId:state.scope.currentId,tabId:state.tab.id}:null;}
  function sameSelectionBinding(a,b=selectionBinding()){
    return !!a&&!!b&&a.accountId===b.accountId&&a.conversationId===b.conversationId&&a.tabId===b.tabId;
  }
  function invalidateMessageSelection(message='Conversation changed. Click Refresh to load messages.',follow=false){
    clearMessageAutoTimer();stopLiveMessages();messageLiveFailures=0;
    messageAutoPending=!!(follow&&messageAutoAccount&&selectorActive());
    messageLoadGeneration++;messageSelectionLoading=false;messageSelection=null;messageLoadBinding=null;
    $('messageRows').replaceChildren();$('messageSelectedCount').textContent='0 selected';
    messageStatus(!messageAutoPending&&message==='Checking active conversation…'?'Conversation changed. Click Refresh to load messages.':message,messageAutoPending&&selectorVisible());$('downloadMessages').disabled=true;setDownloadLabels(null);
    $('downloadMessages').textContent='Download selection';
  }
  function selectionRows(){return messageSelection&&E?E.rows(messageSelection.chat,{...exportPrefs,completeConversation:true}):[];}
  function chosenMessageIds(){
    if(!messageSelection)return [];
    return [...new Set(selectionRows().filter(row=>row.eligible&&messageSelection.selected.has(row.id)).flatMap(row=>row.messageIds))];
  }
  function refreshMessageSelectionCount(){
    const rows=selectionRows(),selected=rows.filter(row=>row.eligible&&messageSelection.selected.has(row.id)),eligible=rows.filter(row=>row.eligible);
    let files=0;
    if(selected.length&&E?.attachments){
      try{files=E.attachments(messageSelection.chat,{...exportPrefs,completeConversation:false,
        conversationId:messageSelection.conversationId,branchNode:messageSelection.chat.branchNode,messageIds:chosenMessageIds()}).length;}catch{}
    }
    $('messageSelectedCount').textContent=`${selected.length} / ${eligible.length} messages selected${files?' · '+files+' files':''}`;
    setDownloadLabels(files);
    $('downloadMessages').disabled=messageExportFrozen||state.busy||state.currentContextPending||messageSelectionLoading||!exportPrefsReady||!!exportPrefsPending||!sameSelectionBinding(messageSelection)||!selected.length;
  }
  function renderMessageSelection(){
    if(!messageSelection)return;
    const rendered=messageSelection;
    const list=$('messageRows'),scroll=list.scrollTop,pageScroll=document.scrollingElement?.scrollTop||0;
    const focused=document.activeElement,focusRow=focused?.closest?.('.message-row')?.dataset.rowId;
    const focusKind=focused?.classList?.contains('message-checkbox')?'input':'summary';
    list.replaceChildren();
    const rows=selectionRows();
    const messagesById=new Map(messageSelection.chat.messages.map(m=>[m.id,m]));
    for(const row of rows){
      const wrapper=document.createElement('div');wrapper.className='message-row';wrapper.dataset.eligible=String(row.eligible);wrapper.dataset.rowId=row.id;wrapper.dataset.role=row.role;
      const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.className='message-checkbox';
      checkbox.checked=row.eligible&&messageSelection.selected.has(row.id);checkbox.disabled=!row.eligible;
      checkbox.setAttribute('aria-label',`Select ${row.role==='question'?'question':'answer'}: ${String(row.preview||'Attachment').slice(0,160)}`);checkbox.title=row.eligible?'Include this message according to the export content settings.':'Excluded by content settings.';
      checkbox.addEventListener('change',()=>{if(messageSelection!==rendered)return;checkbox.checked?messageSelection.selected.add(row.id):messageSelection.selected.delete(row.id);refreshMessageSelectionCount();});
      const detail=document.createElement('details');detail.className='message-copy';detail.open=messageSelection.expanded.has(row.id);
      detail.addEventListener('toggle',()=>{if(messageSelection!==rendered)return;detail.open?messageSelection.expanded.add(row.id):messageSelection.expanded.delete(row.id);if(detail.open)fillPreview();});
      const summary=document.createElement('summary');
      summary.setAttribute('aria-label',`Preview ${row.role}: ${row.preview}`);summary.title='Expand or collapse the message preview.';
      const snippet=document.createElement('span');snippet.className='message-snippet';snippet.textContent=String(row.preview||'Attachment without text').slice(0,280);
      const meta=document.createElement('span');meta.className='message-meta';meta.textContent=[row.hasThinking?'Thinking available':'',row.attachmentCount?row.attachmentCount+' file references':'',!row.eligible?'Excluded by content settings':''].filter(Boolean).join(' · ');
      snippet.title=String(row.preview||'');
      summary.append(snippet);detail.append(summary);
      const preview=document.createElement('div');preview.className='message-preview';
      // Populate text only when expanded, in original message order.
      // Selection still contains the entire logical response (including Thinking).
      const fillPreview=()=>{
        if(preview.textContent)return;
        const messages=row.messageIds.map(id=>messagesById.get(id)).filter(Boolean);
        const names=[...new Set(messages.flatMap(m=>m.attachments||[]).map(a=>a.name||a.fileId||'Unnamed file'))];
        const text=E.previewText(messages);
        const hasBody=messages.some(m=>m.role===(row.role==='question'?'user':'assistant')&&E.textOf(m).trim());
        preview.textContent=[text,...(hasBody?names.map(name=>'File: '+name):[])].join('\n\n');
      };
      summary.addEventListener('click',()=>{if(!detail.open)fillPreview();});
      if(detail.open)fillPreview();
      detail.append(preview);if(meta.textContent)detail.append(meta);wrapper.append(checkbox,detail);list.append(wrapper);
    }
    if(!rows.length){const empty=document.createElement('p');empty.className='empty-state';empty.textContent='No selectable messages were returned.';list.append(empty);}
    list.scrollTop=scroll;if(document.scrollingElement)document.scrollingElement.scrollTop=pageScroll;
    if(focusRow){const row=[...list.children].find(node=>node.dataset?.rowId===focusRow);row?.querySelector(focusKind)?.focus({preventScroll:true});}
    refreshMessageSelectionCount();
  }
  async function loadMessageSelection(expected=null,{verified=false,autoFollow=false}={}){
    if(SURFACE!=='panel'||messageExportFrozen)return;
    stopLiveMessages();messageLiveFailures=0;clearMessageAutoTimer();messageAutoPending=false;
    const wanted=expected||selectionBinding();
    // An intent from another surface is only trusted after its exact binding
    // has been verified. Do not let a stale popup intent arm auto-follow.
    if(wanted?.accountId&&!state.currentContextPending&&sameSelectionBinding(wanted))messageAutoAccount=wanted.accountId;
    else if(!verified)messageAutoAccount=null;
    messageSelectorOpen=true;messageSelectionLoading=true;messageLoadBinding=wanted;
    const generation=++messageLoadGeneration;
    $('messageSelector').classList.remove('hidden');messageStatus('Loading messages…',true);refreshButtons();
    try{
      await ensureExportPreferences();
      if(generation!==messageLoadGeneration)return;
      if(exportPrefs.completeConversation){$('messageSelector').classList.add('hidden');return;}
      if(!E)throw Error('Selection helper is unavailable. Reload the extension.');
      if(!verified)await reconnect({force:true});
      if(generation!==messageLoadGeneration)return;
      const binding=selectionBinding();
      if(state.currentContextPending||!binding||wanted&&!sameSelectionBinding(wanted,binding))throw Error('The active chat changed. Click Refresh in the intended chat.');
      messageLoadBinding=binding;messageAutoAccount=binding.accountId;
      const item=state.chats.find(c=>c.id===binding.conversationId)||{id:binding.conversationId,title:state.tab?.title||'Current chat'};
      const chat=await call('CAE_GET_CHAT',{chat:item,expectedAccountId:binding.accountId});
      if(generation!==messageLoadGeneration)return;
      if(state.currentContextPending||!sameSelectionBinding(binding)||chat?.id!==binding.conversationId)throw Error('The active chat changed while messages were loading.');
      if(!Array.isArray(chat.messages)||!chat.messages.length)throw Error('No readable messages were returned. Reload messages to try again.');
      const previous=messageSelection;
      const rows=E.rows(chat,{...exportPrefs,completeConversation:true});
      const same=sameSelectionBinding(previous,binding);
      const kept=same?E.reconcileRows(previous.chat,chat,previous.selected,previous.expanded):
        {selected:new Set(autoFollow?[]:rows.map(r=>r.id)),expanded:new Set(),lost:0};
      messageSelection={...binding,chat,item,selected:kept.selected,expanded:kept.expanded};
      messageStatus(kept.lost?kept.lost+' selected row(s) changed or disappeared; review the selection.':'');
      renderMessageSelection();
    }catch(error){
      if(generation!==messageLoadGeneration)return;
      if(!sameSelectionBinding(messageSelection)||state.currentContextPending){messageSelection=null;$('messageRows').replaceChildren();$('messageSelectedCount').textContent='0 selected';}
      messageStatus(error?.message||String(error));fail(error);
    }finally{if(generation===messageLoadGeneration){messageSelectionLoading=false;messageLoadBinding=null;$('messageLoadProgress').classList.add('hidden');$('messageRows').setAttribute('aria-busy','false');refreshButtons();if(messageSelection)refreshMessageSelectionCount();}}
  }
  function selectMessageRows(action){
    if(!messageSelection||messageSelectionLoading)return;
    const rows=selectionRows().filter(r=>r.eligible);
    if(action==='none')messageSelection.selected.clear();
    else if(action==='invert')for(const row of rows)messageSelection.selected.has(row.id)?messageSelection.selected.delete(row.id):messageSelection.selected.add(row.id);
    else{
      messageSelection.selected.clear();
      for(const row of rows)if(action==='all'||(action==='files'?row.attachmentCount>0:row.role===action))messageSelection.selected.add(row.id);
    }
    renderMessageSelection();
  }
  async function downloadMessageSelection(){
    if($('downloadMessages').disabled||!messageSelection||messageExportFrozen)return;
    const bound=messageSelection,ids=chosenMessageIds();
    // Freeze selected IDs, categories and branch synchronously before any RPC.
    messageExportFrozen=true;stopLiveMessages();clearMessageAutoTimer();refreshButtons();
    try{
      const selection={...exportPrefs,completeConversation:false,conversationId:bound.conversationId,
        branchNode:bound.chat.branchNode,messageIds:ids,snapshot_sha256:E.selectionFingerprint(bound.chat,ids)};
      E.validate(bound.chat,selection);
      const fresh=await call('CAE_STATUS',{force:true},null,25000);
      const active=sourceTabId?await chrome.tabs.get(sourceTabId):(await chrome.tabs.query({active:true,currentWindow:true}))[0];
      if(messageSelection!==bound||state.currentContextPending||active?.id!==bound.tabId||!sameSelectionBinding(bound)||fresh.accountId!==bound.accountId||fresh.currentId!==bound.conversationId)
        throw Error('Conversation changed before export. Reload messages in the intended chat.');
      await exportChats([bound.item],{mode:'current',destination:'download',exportSelection:selection});
    }catch(error){fail(error);}
    finally{messageExportFrozen=false;refreshButtons();}
  }
  const providers=globalThis.ChatArchiveProviders;
  const LIST_MAX_AGE_MS = 2 * 60_000;
  const LIVE_LIST_EVENT_MIN_MS=15000;
  let listEventTimer=null;
  function refreshListForEvent(){
    if(listEventTimer)return;
    const account=state.scope?.accountId,context=contextGeneration;
    const delay=Math.max(0,LIVE_LIST_EVENT_MIN_MS-(Date.now()-state.listLoadedAt));
    listEventTimer=setTimeout(()=>{
      listEventTimer=null;
      if(account===state.scope?.accountId&&context===contextGeneration&&!state.currentContextPending&&document.visibilityState==='visible'&&uiView==='export'&&state.mode==='all'&&state.sync?.enabled)ensureListLoaded(true).catch(()=>{});
    },delay);
  }

  // A verified workspace is the identity of a background job, not the currently
  // focused browser tab. Session storage is scoped to this browser window so
  // a newly created side-panel can display background status on non-ChatGPT tabs.
  const workspaceSessionKey = windowId => `cae.panel.lastWorkspace.${windowId}`;
  function syncWorkspace() {
    if (state.scope) return state.scope.observed && state.scope.accountId
      ? {accountId: state.scope.accountId, display: state.scope.display} : null;
    return state.lastVerifiedWorkspace;
  }
  function canEditSync(accountId) {
    return !!(providers.verified(state.scope) && !state.currentContextPending &&
      (!accountId || state.scope.accountId === accountId));
  }
  function rememberVerifiedWorkspace(scope, tab) {
    if (!providers.verified(scope)) return;
    const remembered = {accountId: scope.accountId, display: scope.display || 'ChatGPT workspace'};
    state.lastVerifiedWorkspace = remembered;
    if (!Number.isInteger(tab?.windowId) || !chrome.storage?.session?.set) return;
    Promise.resolve(chrome.storage.session.set({[workspaceSessionKey(tab.windowId)]: remembered}))
      .catch(error => log('WARNING: Could not remember panel workspace: ' + error.message));
  }
  async function restoreVerifiedWorkspace() {
    if (!chrome.storage?.session?.get) return;
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    if (!Number.isInteger(tab?.windowId)) return;
    const key=workspaceSessionKey(tab.windowId);
    // Chrome supports callback and Promise styles. Callback style also works in
    // the test harness and older Chromium extension implementations.
    const saved=await new Promise(resolve=>{
      let settled=false;
      const complete=value=>{if(!settled){settled=true;resolve(value||{});}};
      try {
        const pending=chrome.storage.session.get(key,complete);
        if(pending?.then)pending.then(complete,()=>complete({}));
      }catch(_err){complete({});}
    });
    const value=saved[key];
    if (!value || typeof value.accountId!=='string' || !value.accountId || state.scope) return;
    state.lastVerifiedWorkspace={accountId:value.accountId,display:String(value.display||'ChatGPT workspace')};
    // Read-only restoration: no ChatGPT API request and no permission prompt.
    try {
      const bound=await ChatArchiveVault.restoreWorkspaceDirectory(value.accountId);
      if(bound)state.directory=bound; // Workspace binding wins over global last-selected folder.
    }catch(_err){}
    if(!state.scope)await refreshSync().catch(error=>log('WARNING: Workspace status unavailable: '+error.message));
  }
  // The active section contributes a separate notice so connection refreshes
  // do not erase it. Keep detailed diagnostic results next to their controls.
  const noticeIds=['messageSelectionStatus','chatArchiveHint','librarySummary','configurationReadStatus','configurationRefreshStatus','restoreHint','trashListStatus','accessState','catalogStamp'];
  const serviceViews=['settings','tools','trash'];
  function renderStatusNotice(){
    const target=$('sectionNotice');if(!target)return;
    const ids=uiView==='export'?(state.mode==='all'?['chatArchiveHint']:state.mode==='library'?['librarySummary']:selectorVisible()?['messageSelectionStatus']:[]):
      uiView==='configuration'?['configurationReadStatus','configurationRefreshStatus']:uiView==='settings'?['restoreHint']:uiView==='trash'?['trashListStatus']:uiView==='activity'?['accessState']:uiView==='tools'&&SURFACE!=='popup'?['catalogStamp']:[];
    const messages=ids.map(id=>$(id)).filter(n=>n&&!n.classList.contains('hidden')&&n.textContent.trim());
    const signature=JSON.stringify(messages.map(n=>n.textContent.trim()));
    if(target.dataset.signature!==signature){
      target.dataset.signature=signature;target.replaceChildren();
      for(const n of messages){const marker=document.createElement('span');marker.className='notice-dot'+(/unavailable|incomplete|failed|error|could not|reconnect|conflict/i.test(n.textContent)?' notice-error':'');marker.textContent=' ● ';target.append(marker,document.createTextNode(n.textContent.trim()));}
    }
    $('serviceBack').classList.toggle('hidden',SURFACE!=='popup'||!serviceViews.includes(uiView));
  }
  function status(message) { $('status').textContent = message; $('status').dataset.error='false';renderStatusNotice(); }
  function log(message) {
    $('log').classList.remove('hidden');
    $('log').textContent = ($('log').textContent + `[${new Date().toLocaleTimeString()}] ${message}\n`).slice(-120000);
    $('log').scrollTop = $('log').scrollHeight;
  }
  function fail(error) { status(error?.message || String(error)); $('status').dataset.error='true'; log('ERROR: ' + (error?.message || error)); }

  function markBusy(value) {
    state.busy=value;
    // Manual jobs can be retained for a later Retry delivery even when no work
    // is running. Chat-list metadata is read-only and must remain available.
    for(const id of ['snapshotSettings','syncApply','pickFolder'])$(id).disabled=value;
    // Navigation and filtering never own a job and remain usable during work.
    refreshButtons();updateSyncApply();
    if(!value)scheduleReconnect(150);
  }
  function refreshButtons(){
    if(messageSelection&&!sameSelectionBinding(messageSelection))invalidateMessageSelection('Checking active conversation…',true);
    document.body.classList.toggle('message-selector-active',selectorActive());
    // The top action opens the selector; once open, only its footer submits
    // a selective export. Keep the split menu active so categories can change.
    $('exportCurrent').disabled=selectorActive()||state.busy||state.currentContextPending||!state.port||!state.scope?.observed||!state.scope?.currentId||!exportPrefsReady||!!exportPrefsPending||messageSelectionLoading||!exportCategoriesSelected();
    $('quickVault').classList.toggle('hidden',selectorActive());
    setDownloadLabels();
    $('exportMenuToggle').disabled=!exportPrefsReady;
    $('currentSelect').disabled=!exportPrefsReady||!!exportPrefsPending;
    $('exportAll').disabled=!exportPrefsReady||!!exportPrefsPending;
    for(const node of document.querySelectorAll('[data-export-field]'))node.disabled=!exportPrefsReady||!!exportPrefsPending;
    $('reloadMessages').disabled=messageSelectionLoading||messageLiveRunning||messageExportFrozen||state.busy||state.currentContextPending||!state.scope?.observed||!state.scope?.currentId;
    for(const box of $('messageRows').querySelectorAll('.message-checkbox'))box.disabled=messageExportFrozen||box.closest('.message-row')?.dataset.eligible!=='true';
    for(const node of document.querySelectorAll('[data-message-selection]'))node.disabled=messageExportFrozen||!messageSelection||messageSelectionLoading||state.currentContextPending||(node.dataset.messageSelection==='files'&&!selectionRows().some(r=>r.eligible&&r.attachmentCount>0));
    if(messageSelection)refreshMessageSelectionCount();else $('downloadMessages').disabled=true;
    $('exportSelected').disabled=($('outputFolder').checked&&onboardingBlocked())||state.busy||!state.port||!state.scope?.observed||!(state.selected.size||state.selectedProjects.size);
    $('snapshotSettings').disabled=onboardingBlocked()||state.busy||!state.port||!state.scope?.observed||!state.directory;
    $('refreshLibrary').disabled=onboardingBlocked()||state.busy||state.librarySubmitting||!!state.libraryJob?.job?.active||!state.port||!state.scope?.observed||!state.directory;
    $('downloadLibraryCatalog').disabled=!state.library||state.libraryAccountId!==libraryAccount();
    $('selectedCount').textContent=`${state.selected.size} chats${state.selectedProjects.size?' + '+state.selectedProjects.size+' empty Projects':''} selected`;
    const hidden=state.chats.filter(c=>state.selected.has(c.id)&&!filteredChats().some(v=>v.id===c.id)).length;
    if(hidden)$('selectedCount').textContent+=` (${hidden} hidden by filters)`;
    $('exportSelected').textContent=$('outputFolder').checked?'Save selection to Vault':'Download selection ZIP';
    const title=state.chats.find(c=>c.id===state.scope?.currentId)?.title||state.tab?.title?.replace(/\s*[-|]\s*ChatGPT$/i,'');
    $('currentTitle').textContent=state.scope?.currentId?(title||'Current conversation'):'Open a ChatGPT conversation';
    $('currentTitle').title=state.scope?.currentId?(title||'Current conversation'):'';
    refreshLibraryControls();uiRefresh();renderOnboarding();configurationControls();maybeAutoLoadMessages();scheduleLiveMessages();
  }
  function applyModeView(name){
    document.body.dataset.uiView=uiView;document.body.dataset.mode=name;
    if(SURFACE==='panel'){
      const header=$('librarySection').querySelector('h2');
      if(!$('refreshLibrary').closest('#librarySection')){const row=document.createElement('div');row.className='row';header.replaceWith(row);row.append(header,$('refreshLibrary'));}
      if(name==='all'){$('allSection').querySelector('.action-bar').prepend($('folderSection'));$('allSection').querySelector('.action-bar').append($('panelBehavior'));}
      else if(name==='library')$('librarySection').querySelector('.action-bar').append($('panelBehavior'));
      else $('currentSection').append($('panelBehavior'));
    }
    for(const node of document.querySelectorAll('[data-view]'))node.classList.toggle('hidden',node.dataset.view!==uiView);
    for(const [id,value] of [['navExport','export'],['navActivity','activity'],['navSettings','settings']]){
      $(id).classList.toggle('selected',uiView===value);$(id).setAttribute('aria-current',uiView===value?'page':'false');
    }
    for(const [id,value] of [['modeCurrent','current'],['modeAll','all'],['modeLibrary','library']])$(id).classList.toggle('selected',uiView==='export'&&name===value);
    $('modeMonitor').classList.toggle('selected',uiView==='activity');
    $('modeConfiguration')?.classList.toggle('selected',uiView==='configuration');
    for(const [id,view] of [['openSettings','settings'],['openTools','tools'],['openTrash','trash']]){
      const el=$(id);el?.classList.toggle('selected',uiView===view);el?.setAttribute('aria-pressed',String(uiView===view));
    }
    if(uiView==='export'){
      $('currentSection').classList.toggle('hidden',SURFACE==='panel'&&name!=='current');
      $('allSection').classList.toggle('hidden',SURFACE!=='panel'||name!=='all');
      $('librarySection').classList.toggle('hidden',SURFACE!=='panel'||name!=='library');
      $('inventorySection').classList.toggle('hidden',SURFACE!=='panel'||name!=='library');
      $('folderSection').classList.toggle('hidden',SURFACE!=='panel'||name!=='all');
    }
    $('folderControls').classList.remove('hidden');renderOnboarding();renderStatusNotice();
    if(!selectorVisible()){clearMessageAutoTimer();stopLiveMessages();}else{maybeAutoLoadMessages();scheduleLiveMessages();}
  }
  function mode(name){
    if(!['current','all','library'].includes(name))return;
    if(SURFACE!=='panel'&&name!=='current'){openPanel(name);return;}
    state.mode=name;uiView='export';applyModeView(name);refreshButtons();
    if(name==='library'&&!state.libraryJob?.job?.active)status('Loading saved inventory from Vault…');
    if(name==='all')ensureListLoaded().catch(fail);
    if(name==='library')refreshLibraryState(true,true).catch(fail);
  }
  function call(type, data = {}, progress = null, timeoutMs = 150000) {
    if (!state.port) return Promise.reject(new Error('No ChatGPT connection. Use Reconnect.'));
    const id = state.nextId++;
    return new Promise((resolve, reject) => {
      const entry = { resolve, reject, progress, timer: setTimeout(() => {
        state.requests.delete(id); reject(new Error('Export request timed out.'));
      }, timeoutMs) };
      state.requests.set(id, entry);
      try { state.port.postMessage({ id, type, ...data }); }
      catch (error) { clearTimeout(entry.timer); state.requests.delete(id); reject(error); }
    });
  }
  function disconnect() {
    stopLiveMessages();
    const old=state.port;state.port=null;
    if (old) try { old.disconnect(); } catch (_err) {}
    for (const pending of state.requests.values()) { clearTimeout(pending.timer); pending.reject(new Error('ChatGPT tab was disconnected.')); }
    state.requests.clear();
  }
  async function connectActive(auto = false, force = false) {
    const context=contextGeneration;
    const tab=sourceTabId?await chrome.tabs.get(sourceTabId).catch(()=>null):(await chrome.tabs.query({active:true,currentWindow:true}))[0];
    if(context!==contextGeneration)return null;
    if (!tab || !providers.isLegacyUrl(tab.url)) {
      if (state.port) disconnect();
      state.tab = null;
      state.scope = null;state.currentContextPending=false;
      if(messageAutoPending)messageStatus('Open a ChatGPT conversation to continue.');
      $('scope').textContent = 'Open an active ChatGPT tab';
      refreshButtons();
      // Do not clear background status: it belongs to the last verified
      // workspace even while the current tab is an unrelated website.
      refreshSync().catch(error=>log('WARNING: Workspace status unavailable: '+error.message));
      if (!auto) throw new Error('Activate a ChatGPT tab in this window.');
      status('Waiting for an active ChatGPT tab.');
      return null;
    }
    // The same live port can be reused for ordinary tab-focus events. Refresh
    // CAE_STATUS when asked explicitly or after SPA URL changes.
    if (state.port && state.scope && state.tab?.id === tab.id && !force && !state.currentContextPending && state.tab.url === tab.url)
      return state.scope;
    // Focus can reveal a different active tab even before its navigation event.
    if(state.tab&&(state.tab.id!==tab.id||state.tab.url!==tab.url)){
      state.currentContextPending=true;
      // A newly received popup intent may already target this tab. Let its
      // own exact-binding check decide rather than cancelling it on connect.
      const requested=messageSelectionLoading&&messageLoadBinding?.tabId===tab.id;
      if(!requested&&(messageSelection||messageLoadBinding||messageAutoAccount&&selectorActive()))
        invalidateMessageSelection('Checking active conversation…',true);
      refreshButtons();
    }
    state.currentContextPending=true;
    disconnect();
    state.tab = tab;
    refreshButtons();
    try { state.port = chrome.tabs.connect(tab.id, { name: 'CAE_API' }); }
    catch (_err) { throw new Error('ChatGPT tab is not accepting connections yet.'); }
    const activePort = state.port;
    activePort.onMessage.addListener(msg => {
      if (!msg || !state.requests.has(msg.id)) return;
      const entry = state.requests.get(msg.id);
      if (msg.progress) {
        clearTimeout(entry.timer); entry.timer = setTimeout(() => { state.requests.delete(msg.id); entry.reject(new Error('Export request timed out.')); }, 150000);
        entry.progress?.(msg.progress); return;
      }
      clearTimeout(entry.timer);
      state.requests.delete(msg.id);
      if (msg.error) { const error = new Error(msg.error); error.code = msg.errorCode; error.httpStatus = msg.httpStatus; error.retryAfterMs=msg.retryAfterMs; entry.reject(error); }
      else entry.resolve(msg.result);
    });
    activePort.onDisconnect.addListener(() => {
      // A missing/unloaded content-script receiver is reported asynchronously
      // here, not necessarily by tabs.connect(). Reading lastError is required
      // to acknowledge this expected Port failure in Chrome/Edge.
      const reason = chrome.runtime.lastError?.message || '';
      if (state.port !== activePort) return;
      const failedTabId = state.tab?.id;
      disconnect();
      // Reconnect an already-open ChatGPT tab after an extension update by
      // asking the worker to restore the content-script bridge in-place.
      const missingReceiver = /receiving end|could not establish connection|context invalidated/i.test(reason);
      if (missingReceiver && failedTabId != null) {
        chrome.runtime.sendMessage({type:'CAE_ENSURE_TAB',tabId:failedTabId})
          .then(reply => {
            if (reply?.ok && reply?.result?.ok && !state.busy) {
              state.nextAutoAttempt = 0; state.autoFailures = 0;
              scheduleReconnect(150);
            }
          }).catch(()=>{});
      }
      if (!state.busy) {
        if (state.autoFailures < 5) {
          status(reason ? 'ChatGPT tab temporarily unavailable; reconnecting automatically.' : 'ChatGPT connection closed; reconnecting.');
          scheduleReconnect(1200);
        } else {
          status('ChatGPT tab did not accept a connection. Reload that tab; reconnection will resume automatically.');
        }
      }
    });
    const scope = await call('CAE_STATUS', {force:force===true}, null, 25000);
    if(state.port!==activePort||context!==contextGeneration)return null; // A tab change may invalidate an in-flight reply.
    if(!providers.verified(scope))throw Object.assign(Error('Workspace could not be verified.'),{code:'WORKSPACE_UNVERIFIED'});
    if (state.scope?.accountId && scope.accountId && state.scope.accountId !== scope.accountId) {
      state.chats = []; state.selected.clear();state.selectedProjects.clear(); state.listAccountId = null; state.listLoadedAt = 0; state.listSource = null;
      state.sync = null; state.syncLoaded = false; renderChats();
      state.library=null; state.libraryAccountId=null; state.libraryLoadedAt=0; state.libraryJob=null; state.librarySelected.clear(); state.libraryCatalogRevision=-1; renderLibrary();
      log('Workspace changed. Previous chat selection cleared.');
    }
    if(state.libraryAccountId && state.libraryAccountId!==scope.accountId){
      state.library=null;state.libraryAccountId=null;state.libraryJob=null;state.libraryStatusAccount=null;state.librarySelected.clear();state.libraryCatalogRevision=-1;
    }
    const previousAccount=state.lastVerifiedWorkspace?.accountId;
    if(previousAccount&&previousAccount!==scope.accountId){state.selected.clear();state.selectedProjects.clear();state.chats=[];state.projects=[];state.listAccountId=null;state.listLoadedAt=0;state.listSource=null;state.sync=null;state.syncLoaded=false;state.librarySelected.clear();}
    state.scope = scope;state.directory=null;state.chatVaultEvidence=null;state.chatVaultAt=0;state.sharedActivity=null;state.libraryLoadError=null;state.lastConnectionCode=null;
    chrome.runtime.sendMessage({type:'CAE_UI_BIND',tabId:tab.id,accountId:scope.accountId,display:scope.display,observed:scope.observed}).catch(()=>{});
    if(state.mode==='library')renderLibrary();
    rememberVerifiedWorkspace(scope,tab);
    // A workspace can have its own already-authorized Vault binding. It wins
    // over the globally last-chosen folder when returning to that workspace.
    try {
      const bound = await deadline(ChatArchiveVault.restoreWorkspaceDirectory(scope.accountId),'Workspace Vault lookup',8000);
      if(context!==contextGeneration||state.port!==activePort)return null;
      state.directory=bound||null;
      await refreshVaultStatus();
    } catch (error) { log('WARNING: Workspace Vault status: ' + error.message); }
    if(context!==contextGeneration||state.port!==activePort)return null;
    state.currentContextPending=false;
    $('scope').textContent = globalThis.CAEProviderUIProfiles?.chatgpt?.scopeLine(scope) || `${scope.display} · ${scope.accountId ? scope.accountId.slice(0, 8) : 'account not identified'}`;
    refreshButtons();
    if(manualJob?.active)showManual(manualJob);else status('Connected.');
    await refreshSync().catch(error => log('WARNING: Background status unavailable: ' + error.message));
    if (SURFACE==='panel'&&uiView==='export'&&state.mode === 'all'&&!manualJob?.active) ensureListLoaded().catch(error => log('WARNING: Could not load conversations: ' + error.message));
    refreshLibraryState(true,SURFACE==='panel'&&uiView==='export'&&state.mode==='library').catch(error => log('WARNING: Could not read saved Library state: ' + error.message));
    refreshManual().catch(()=>{});refreshSharedActivity(true).catch(()=>{});
    if (!scope.observed) log('WARNING: Active workspace ID was not confirmed by the session API. Do not bulk export until the workspace is verified.');
    return scope;
  }
  async function reconnect(options = {}) {
    if (state.connecting) return state.connecting;
    const auto = !!options.auto,context=contextGeneration;
    if (auto && Date.now() < state.nextAutoAttempt) return state.scope;
    const p = connectActive(auto, !!options.force).then(scope => {
      state.autoFailures = 0; state.nextAutoAttempt = 0;
      return scope;
    }).catch(error => {
      if(context!==contextGeneration)return null;
      state.lastConnectionCode=connectionCode(error);disconnect();state.scope=null;state.currentContextPending=true;state.syncLoaded=false;
      $('scope').textContent='Workspace not verified';$('syncStatus').textContent='Monitoring status unknown until workspace is verified.';refreshButtons();updateSyncApply();
      if (auto) {
        state.nextAutoAttempt = Date.now() + Math.min(30000, 1500 * 2 ** Math.min(++state.autoFailures, 4));
        status('ChatGPT connection pending ('+state.lastConnectionCode+'). Retrying when available.');
        if (state.autoFailures <= 5) scheduleReconnect(state.nextAutoAttempt - Date.now() + 50);
        return null;
      }
      throw error;
    }).finally(() => {
      if(state.connecting!==p)return;
      state.connecting=null;
      if(state.reverifyScope&&state.reconnectTimer===null)scheduleReconnect(150,true);
      maybeAutoLoadMessages();scheduleLiveMessages();
    });
    state.connecting = p;
    return p;
  }
  function scheduleReconnect(delay = 250,force = false) {
    state.reverifyScope=!!state.reverifyScope||force;
    if (state.busy && !manualJob?.active) return;
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = setTimeout(() => {
      state.reconnectTimer = null;
      if(state.connecting)return; // Its finally handler consumes a queued forced recheck.
      const reverify=state.reverifyScope;state.reverifyScope=false;
      reconnect({auto:true,force:reverify}).catch(() => {});
    }, delay);
  }

  function chatKind(c){return ChatArchivePaths.isProject(c.projectId)?'project':ChatArchivePaths.isGPT(c.gptId||c.projectId)?'gpt':'unassigned';}
  function chatArchiveStatus(c){
    const e=state.chatVaultEvidence;
    if(!e||e.dir!==state.directory||state.currentContextPending||e.context!==contextGeneration)return 'unknown';
    return CAEUIChatListCache.archiveStatus(c,e.value,state.scope?.accountId,!c.detailVerified&&!c.localOnly&&(state.listSource==='live_api'||state.listSource==='last ChatGPT list'));
  }
  function visibleWorkspaceChats(){
    const e=state.chatVaultEvidence;
    if(!e||e.dir!==state.directory||state.currentContextPending||e.context!==contextGeneration||e.value.account_id!==state.scope?.accountId||state.listAccountId!==state.scope?.accountId)return state.chats;
    const visible=state.chats.filter(c=>!e.value.records[c.id]?.deleted);
    if(state.listSource!=='live_api')return visible;
    const listed=new Set(state.chats.map(c=>c.id)),retained=[],verified=new Map((state.syncAccountId===state.scope?.accountId?state.sync?.verifiedMissing||[]:[]).filter(r=>Date.now()-r.at<15*60_000&&['active','archived'].includes(r.state)).map(r=>[r.id,r]));
    for(const [id,r] of Object.entries(e.value.records)){
      if(!r||r.deleted||listed.has(id))continue;
      const detail=verified.get(id);
      retained.push({id,title:r.title,projectId:r.project_id,project:r.project_id?state.projects.find(p=>p.id===r.project_id)?.name||r.path.slice(e.value.prefix.length+1).replace(/^Archived\/Chats\//,'').split('/')[0]:'',
        gptId:r.gpt_id,gptName:r.gpt_name,created:r.created,updated:r.updated,archived:detail?detail.state==='archived':r.archived,detailVerified:!!detail,localOnly:!detail,locallyRestored:!!r.local_restore_at,deleted:r.deleted===true});
    }
    return [...visible,...retained];
  }
  function providerState(c){return c.localOnly?(c.deleted?'deleted':'unavailable'):state.listSource!=='live_api'?'unknown':c.archived?'archived':'active';}
  function filteredChats(){
    const query=$('search').value.toLocaleLowerCase().trim(),container=$('chatContainer').value,archived=$('chatArchived').value;
    const remote=$('chatProviderState')?.value||'all';
    return visibleWorkspaceChats().filter(c=>(remote==='all'||providerState(c)===remote)&&(container==='all'||chatKind(c)===container)&&(archived==='all'||(archived==='archived'?chatArchiveStatus(c)==='current':['missing','outdated'].includes(chatArchiveStatus(c))))&&
      (!query||`${c.title} ${c.project||''} ${c.gptName||''}`.toLocaleLowerCase().includes(query)));
  }
  function refreshSelectionUi(){
    const ids=filteredChats().filter(c=>!c.localOnly).map(c=>c.id),v=U.selection(ids,state.selected);
    $('selectAll').checked=v.checked;$('selectAll').indeterminate=v.mixed;$('selectAll').disabled=!ids.length;
    refreshButtons();
  }
  function renderChats(){
    const all=new Map(),visibleIds=new Set(filteredChats().map(c=>c.id));
    const rows=visibleWorkspaceChats(),retained=rows.filter(c=>c.localOnly).length;
    const selectable=new Set(rows.filter(c=>!c.localOnly).map(c=>c.id));
    state.selected=new Set([...state.selected].filter(id=>selectable.has(id)));
    $('chatProviderState').title='Vault currency and ChatGPT archive status are independent.';
    $('chatArchiveHint').textContent=(retained?retained+' saved chat(s) awaiting provider verification. ':'')+(!state.listComplete&&state.listSource==='live_api'?'Provider inventory incomplete.':'');
    $('chatArchiveHint').classList.toggle('hidden',!rows.length||!$('chatArchiveHint').textContent.trim());
    for(const c of rows){
      const kind=c.archived?'provider_archive':chatKind(c),id=kind==='provider_archive'?'archived':kind==='project'?ChatArchivePaths.canonical(c.projectId):kind==='gpt'?ChatArchivePaths.gptId(c.gptId||c.projectId):'unassigned';
      const key=kind+':'+id;
      if(!all.has(key))all.set(key,{id:key,name:kind==='provider_archive'?'Archived (OpenAI)':kind==='project'?'Project - '+(c.project||id):kind==='gpt'?'GPT - '+ChatArchivePaths.gptLabel(id,c.gptName):'Without Project',entries:[]});
      all.get(key).entries.push(c);
    }
    for(const p of state.projects){
      const key='project:'+ChatArchivePaths.canonical(p.id);
      if(!all.has(key)&&ChatArchivePaths.isProject(p.id))all.set(key,{id:key,name:'Project - '+p.name,entries:[],emptyProjectId:p.id});
    }
    const selected=new Set([...state.selected,...[...state.selectedProjects].map(id=>'project:'+id)]),groups=[];
    if(!state.archiveCollapseInitialized){state.collapsed.add('provider_archive:archived');state.archiveCollapseInitialized=true;}
    for(const [key,g] of [...all.entries()].sort((a,b)=>(Number(a[0].startsWith('provider_archive:'))-Number(b[0].startsWith('provider_archive:')))||ChatArchiveSort.compareGroups(a,b))){
      const visible=g.entries.filter(c=>visibleIds.has(c.id)).sort(ChatArchiveSort.compareChats);
      if(g.entries.length&&!visible.length)continue;
      if(g.emptyProjectId&&(($('chatContainer').value!=='all'&&$('chatContainer').value!=='project')||($('search').value&&!g.name.toLowerCase().includes($('search').value.toLowerCase()))))continue;
      groups.push({id:key,name:g.name,selectableIds:g.emptyProjectId?['project:'+g.emptyProjectId]:g.entries.filter(c=>!c.localOnly).map(c=>c.id),
        hint:g.emptyProjectId?'No conversations. Selection exports this Project configuration and Sources.':null,
        countText:visible.length===g.entries.length?String(visible.length):`${visible.length}/${g.entries.length}`,
        items:visible.map(c=>{const a=chatArchiveStatus(c);return {id:c.id,title:c.title,
          note:[c.updated?'Updated '+(globalThis.CAEProviderView?.date(c.updated)||new Date(typeof c.updated==='number'?c.updated*1000:c.updated).toLocaleDateString()):'',c.deleted?'Deleted at provider; local copy retained':c.locallyRestored?'Restored locally; not listed by provider':c.localOnly?'Not listed; deletion unverified':c.detailVerified?'Available by provider detail; absent from list':c.archived?'ChatGPT archive'+(c.project?' · '+c.project:c.gptName?' · '+c.gptName:' · Without Project'):''].filter(Boolean).join(' · '),
          selectable:!c.localOnly,archived:a==='current',badge:a==='current'?'up to date':a==='outdated'?'update pending':a==='saved'?'saved':'',
          reason:a==='current'?'Current revision in the saved Vault index; not a live file-integrity audit.':a==='outdated'?'Saved revision differs from the last conversation list.':undefined};})});
    }
    for(const g of groups)if(g.id.startsWith('project:'))g.actionLabel='Configuration';
    CAEUITree.render($('groupList'),{groups,selected,collapsed:state.collapsed,onGroupAction:id=>openConfigurationProject(id.slice(8)),onToggle:id=>{state.collapsed.has(id)?state.collapsed.delete(id):state.collapsed.add(id);renderChats();},
      onSelect:(ids,on)=>{for(const id of ids){if(id.startsWith('project:')){on?state.selectedProjects.add(id.slice(8)):state.selectedProjects.delete(id.slice(8));}else{on?state.selected.add(id):state.selected.delete(id);}}renderChats();}});
    refreshSelectionUi();
  }
  function showCachedChatList(data,account,source){
    if(!data?.items?.length||state.scope?.accountId!==account||state.listLoadedAt>0)return false;
    // Selection is by stable chat ID, never by title; preserve existing choices.
    state.chats=data.items;state.projects=data.projects||[];state.listAccountId=account;
    state.listSource=source||'saved';state.selected=new Set([...state.selected].filter(id=>data.items.some(c=>c.id===id)));
    $('listSummary').textContent=`${data.items.length} saved chats (${state.listSource}); checking ChatGPT for updates…`;
    renderChats();return true;
  }
  async function refreshChatVault(force=false){
    const account=state.scope?.accountId,dir=state.directory,context=contextGeneration;
    if(!account||!dir||state.currentContextPending||!providers.verified(state.scope)){
      state.chatVaultEvidence=null;state.chatVaultAt=0;return null;
    }
    if(state.chatVaultRead?.context===context&&state.chatVaultRead.dir===dir&&state.chatVaultRead.account===account)return state.chatVaultRead.promise;
    if(!force&&state.chatVaultAttempt?.dir===dir&&state.chatVaultAttempt.context===context&&Date.now()-state.chatVaultAt<5000)return null;
    const valid=()=>state.scope?.accountId===account&&state.directory===dir&&contextGeneration===context&&!state.currentContextPending;
    const read={account,dir,context,promise:null};
    state.chatVaultAttempt={dir,context};state.chatVaultAt=Date.now();
    read.promise=(async()=>{
      try{
        const v=await syncCommand('CAE_UI_CHAT_CACHE',{accountId:account,display:state.scope?.display||''});
        if(!valid())return null;
        state.chatVaultEvidence=v?.vault?.account_id===account?{dir,context,value:v.vault}:null;
        state.chatVaultAt=Date.now();
        if(v?.items?.length&&showCachedChatList(v,account,v.source||'Vault')){
          const C=globalThis.CAEUIChatListCache;
          chrome.storage.local.set({[C.key(account)]:C.envelope(account,v.source,v.items,v.projects)}).catch(()=>{});
        }else if(state.listAccountId===account&&state.chats.length)renderChats();
        return v;
      }catch(e){if(valid()){state.chatVaultEvidence=null;if(state.chats.length)renderChats();log('WARNING: Vault chat index unavailable: '+e.message);}return null;}
      finally{if(state.chatVaultRead===read)state.chatVaultRead=null;}
    })();state.chatVaultRead=read;return read.promise;
  }
  async function hydrateCachedChats(account){
    const C=globalThis.CAEUIChatListCache;
    if(!C||!account||state.scope?.accountId!==account)return;
    if(!state.listLoadedAt)try{
      const key=C.key(account),saved=C.accept((await chrome.storage.local.get(key))[key],account);
      if(saved?.items?.length)showCachedChatList(saved,account,saved.source==='live_api'?'last ChatGPT list':saved.source);
    }catch(e){log('WARNING: Last chat-list cache unavailable: '+e.message);}
    await refreshChatVault(true);
  }
  async function loadList() {
    state.listComplete=false;
    // Refresh is independent of export jobs: the saved list stays interactive
    // while metadata is loaded in the background.
    const account=state.scope?.accountId;
    if(!account){status('Open an authenticated ChatGPT tab to load conversations.');return;}
    $('loadAll').disabled=true;
    try {
      status(state.chats.length?'Refreshing conversations; saved list remains available…':'Loading conversations…');
      const listPort=state.port,listScope=account;
      const data=await call('CAE_LIST',{},p=>status(p.detail));
      if(state.port!==listPort||state.scope?.accountId!==listScope||data.scope?.accountId!==listScope)
        throw Error('Workspace changed. Discarded the old chat list.');
      state.scope=data.scope;state.warnings=data.warnings||[];
      state.chats=data.items||[];state.projects=data.projects||[];
      state.listAccountId=listScope;state.listLoadedAt=Date.now();state.listSource='live_api';state.listComplete=data.inventory_complete===true;
      const current=new Set(visibleWorkspaceChats().filter(c=>!c.localOnly).map(c=>c.id));
      state.selected=new Set([...state.selected].filter(id=>current.has(id)));
      const projects=new Set(state.projects.map(p=>p.id));
      state.selectedProjects=new Set([...state.selectedProjects].filter(id=>projects.has(id)));
      $('scope').textContent=`${data.scope.display} · ${String(listScope).slice(0,8)}`;
      $('listSummary').textContent=`${state.chats.length} current chats in ${state.projects.length} projects. ${state.warnings.length?'Warnings: '+state.warnings.length:''}`;
      for(const w of state.warnings)log('WARNING: '+w);
      renderChats();status(`Updated list: ${state.chats.length} conversations.`);
      // This UI-only metadata cache never writes to Vault and cannot change
      // Chat Archive Exporter indexes or the underlying export semantics.
      const C=globalThis.CAEUIChatListCache;
      if(C){const cached=C.envelope(listScope,'live_api',state.chats,state.projects);
        chrome.storage.local.set({[C.key(listScope)]:cached}).catch(e=>log('WARNING: Could not cache chat list: '+e.message));}
    }catch(error){
      if(state.scope?.accountId!==account)return;
      if(state.chats.length){
        status('Showing saved chat list. Could not update from ChatGPT: '+error.message);
        $('listSummary').textContent=`${state.chats.length} saved chats · update unavailable`;
        log('WARNING: Live chat-list refresh failed; cached rows preserved: '+error.message);
      }else fail(error);
    }finally{$('loadAll').disabled=false;refreshButtons();}
  }
  function ensureListLoaded(force=false){
    // Do not gate metadata listing on manualJob.active: download_failed and
    // delivery_uncertain intentionally keep active=true while waiting for the
    // user's Retry/Stop decision. Blocking here prevents BOTH the saved Vault
    // preview and the live ChatGPT list in an otherwise healthy workspace.
    // The original export job remains untouched and still prevents a second
    // manual export from being submitted until the user resolves it.
    if(!state.scope?.observed||!state.scope.accountId)return Promise.resolve();
    const account=state.scope.accountId;
    if(state.listLoading&&state.listLoadAccount===account)return state.listLoading;
    if(!force&&state.listAccountId===account&&state.listLoadedAt&&Date.now()-state.listLoadedAt<LIST_MAX_AGE_MS)
      return refreshChatVault(true);
    // Start both at once: the cache renders as soon as available, rather
    // than waiting for all pages of the provider's listing API.
    const task=Promise.allSettled([hydrateCachedChats(account),loadList()]);
    const pending=task.finally(()=>{if(state.listLoading===pending){state.listLoading=null;state.listLoadAccount=null;}});
    state.listLoading=pending;state.listLoadAccount=account;return pending;
  }

  function libraryLocalState(f){
    const hadArchive=!!f.local_archive||['saved','already_archived'].includes(f.archive?.status);
    if(hadArchive&&(state.vaultPermission!=='granted'||state.libraryLoadError))return 'unknown';
    return f.local_archive?.state||(hadArchive?'unknown':'not_archived');
  }
  const libraryArchived=f=>libraryLocalState(f)==='present';
  function libraryEligible(f){return !f.local_trash&&!f.local_purged&&!!f.archive_eligibility?.selectable&&!['present','unknown','pending'].includes(libraryLocalState(f));}
  function libraryBadge(f){
    const local=libraryLocalState(f);
    if(local==='missing')return 'Missing';
    if(local==='size_mismatch')return 'Size mismatch';
    if(local==='hash_mismatch')return 'Hash mismatch';
    if(local==='unknown'||local==='unverified')return 'Unverified';
    if(local==='not_indexed')return 'Not indexed';
    if(local==='pending')return 'Pending';
    if(f.source_copy_verified)return state.vaultPermission==='granted'&&!state.libraryLoadError?'Saved Source':'Source unverified';
    if(libraryArchived(f))return 'Saved';
    return f.archive?.status==='failed'?'Failed':libraryEligible(f)?'Not saved':f.managed_by_project_sources?'Source':'';
  }
  function renderLibrary(){
    const catalog=state.libraryAccountId===libraryAccount()?state.library:null;
    if(!catalog){$('libraryGroups').replaceChildren();$('librarySummary').textContent=state.libraryLoadError?'Saved inventory unavailable: '+state.libraryLoadError:state.libraryRefresh?'Loading saved inventory…':'No saved inventory for this workspace.';$('libraryCount').textContent='No inventory loaded.';libraryVisible=[];refreshButtons();return;}
    const activeItems=catalog.items.filter(f=>!f.local_trash&&!f.local_purged),summary={...catalog.summary,total:activeItems.length,library_files:activeItems.filter(f=>!f.source_only).length,project_source_only:activeItems.filter(f=>f.source_only).length};
    $('librarySummary').textContent=`${summary.total||0} records (${summary.library_files||0} in Library, ${summary.project_source_only||0} Source-only) - ${catalog.status||'unknown'} - ${summary.project_source_excluded||0} verified Source copies excluded`;
    const needle=$('librarySearch').value.toLowerCase().trim(),context=$('libraryContextFilter').value,origin=$('libraryOrigin').value,media=$('libraryMedia').value,arch=$('libraryArchiveFilter').value;
    const filtered=(catalog.items||[]).filter(f=>{
      if(f.local_trash||f.local_purged)return false;
      const saved=libraryArchived(f);
      if(context!=='all'&&!(f.contexts||[]).includes(context)||origin!=='all'&&f.origin!==origin||media!=='all'&&f.media_class!==media)return false;
      if(arch==='saved'&&!saved||arch==='missing'&&!['missing','size_mismatch','hash_mismatch','not_indexed','unverified'].includes(libraryLocalState(f))||arch==='ready'&&!libraryEligible(f)||arch==='excluded'&&f.archive_eligibility?.selectable||arch==='failed'&&!['failed','download_failed','error'].includes(f.archive?.status))return false;
      return !needle||[f.name,f.mime_type,f.format_class,...(f.library_locations||[]).map(l=>l.folder_path),...(f.placements||[]).map(p=>p.project_name)].filter(Boolean).join(' ').toLowerCase().includes(needle);
    });
    libraryVisible=filtered;
    const ids=new Set((catalog.items||[]).filter(libraryEligible).map(f=>f.id));
    for(const id of state.librarySelected)if(!ids.has(id))state.librarySelected.delete(id);
    const groups=[];
    for(const [o,label] of [['uploaded','Uploaded'],['generated','Generated'],['unknown','Unknown origin']])for(const [m,mlabel] of [['image','Images'],['file','Other files']]){
      const all=activeItems.filter(f=>f.origin===o&&f.media_class===m),files=filtered.filter(f=>f.origin===o&&f.media_class===m);if(!files.length)continue;
      groups.push({id:o+'/'+m,name:label+' - '+mlabel,selectableIds:all.filter(libraryEligible).map(f=>f.id),countText:files.length===all.length?String(files.length):`${files.length}/${all.length}`,
        items:files.map(f=>({id:f.id,title:f.name||f.id,selectable:!!f.archive_eligibility?.selectable,archived:libraryArchived(f),disabled:!libraryEligible(f),
          reason:f.source_copy_verified?'Verified original in Project Sources Vault export':f.source_only?'Project Source reference only':f.managed_by_project_sources?'Project Source linked; no verified Vault copy':f.archive_eligibility?.reason||'Not selectable',badge:libraryBadge(f),
          note:[libraryLocalState(f)==='missing'?'Indexed local original missing'+(libraryEligible(f)?'; select to request again':'; another placement or availability restriction applies'):libraryLocalState(f)==='size_mismatch'?'Local size differs from index'+(libraryEligible(f)?'; select to request again':''):libraryLocalState(f)==='hash_mismatch'?'Local checksum differs from index':libraryLocalState(f)==='present'?'Local copy present (size checked)':null,f.format_class,f.origin_status==='inferred'?'inferred':f.origin==='unknown'?'origin unknown':null,
            f.source_copy_verified?'Project Source: verified copy in Vault; library download disabled':f.managed_by_project_sources?'Project Source linked; library original remains selectable until a Vault copy is verified':null,...(f.placements||[]).filter(p=>p.type==='project_source').map(p=>p.project_name),
            f.library_locations?.[0]?.folder_path,f.archive?.http_status?'HTTP '+f.archive.http_status:null].filter(Boolean).join(' - ')}))});
    }
    CAEUITree.render($('libraryGroups'),{groups,selected:state.librarySelected,collapsed:libraryCollapsed,disabled:!!state.libraryJob?.job?.active,kind:'library',
      onToggle:id=>{libraryCollapsed.has(id)?libraryCollapsed.delete(id):libraryCollapsed.add(id);renderLibrary();},
      onSelect:(ids,on)=>{for(const id of ids)on?state.librarySelected.add(id):state.librarySelected.delete(id);renderLibrary();}});
    $('libraryCount').textContent=`Showing ${filtered.length} of ${activeItems.length} files`;
    $('libraryWarnings').textContent=(catalog.warnings||[]).join('\n');$('libraryWarnings').classList.toggle('hidden',!catalog.warnings?.length);refreshButtons();
  }
  function libraryAccount(){return state.scope?.accountId||state.lastVerifiedWorkspace?.accountId||null;}
  let popupLibraryDraft=null,popupMonitoringApplying=false;
  function quickLibraryDirty(){return SURFACE==='popup'&&!!popupLibraryDraft&&popupLibraryDraft.account===state.scope?.accountId&&popupLibraryDraft?.dir===state.directory&&popupLibraryDraft?.enabled!==!!state.libraryJob?.enabled;}
  function refreshLibraryControls(){
    const j=state.libraryJob,active=!!j?.job?.active,verified=state.scope?.observed&&state.scope?.accountId===libraryAccount();
    $('libraryStop').disabled=!(active||j?.enabled);
    $('libraryResume').classList.toggle('hidden',!j?.job||!['waiting_for_tab','permission_required','error','retry_wait','cooldown'].includes(j.job.status));
    const pending=pendingRestore();
    $('libraryMonitorOnStart').disabled=onboardingBlocked();
    $('libraryMonitor').disabled=popupMonitoringApplying||onboardingBlocked()||!verified||!(pending?restored.saved.hasInventory:j?.baseline_at);
    if(popupLibraryDraft&&(popupLibraryDraft.account!==state.scope?.accountId||popupLibraryDraft.dir!==state.directory||migrationHeld()))popupLibraryDraft=null;
    if(!pending||migrationHeld())$('libraryMonitor').checked=quickLibraryDirty()?popupLibraryDraft.enabled:!migrationHeld()&&!!j?.enabled;
    if(SURFACE==='popup')updateSyncApply();
    $('libraryPickVault').disabled=!canReselectVault();
    $('libraryGrantVault').classList.toggle('hidden',!state.directory||state.vaultPermission==='granted'&&!vaultRepairNeeded());
    $('libraryVaultName').textContent=state.directory?`Vault: ${state.directory.name} (${state.vaultPermission})`:'Choose a Vault before starting.';
    $('libraryArchive').disabled=onboardingBlocked()||!verified||active||state.librarySubmitting||!j?.baseline_at||!state.librarySelected.size;
    $('librarySelectAll').disabled=active||!state.library;
    const eligibleIds=new Set(libraryVisible.filter(libraryEligible).map(f=>f.id));
    for(const box of $('libraryGroups').querySelectorAll('.library-file-checkbox'))box.disabled=active||!eligibleIds.has(box.dataset.fileId);
    const visibleIds=libraryVisible.filter(libraryEligible).map(f=>f.id),sel=U.selection(visibleIds,state.librarySelected);
    $('librarySelectAll').checked=sel.checked;$('librarySelectAll').indeterminate=sel.mixed;
    const hiddenCount=[...state.librarySelected].filter(id=>!visibleIds.includes(id)).length;
    $('librarySelectedCount').textContent=`${state.librarySelected.size} selected`+(hiddenCount?` (${hiddenCount} hidden by filters)`:'');
    const job=j?.job,saved=state.sharedActivity?.account_id===libraryAccount()?state.sharedActivity.library:null;
    $('refreshLibrary').textContent=state.libraryAccountId===libraryAccount()&&state.library?'Refresh inventory':'Start inventory';
    const useSaved=saved&&!job?.active&&(!job||!job.finished_at||Date.parse(saved.finished_at)>Date.parse(job.finished_at));
    $('libraryJobStatus').textContent=useSaved?saved.summary:job?`${job.status}: ${job.detail}`:state.library?'Saved inventory loaded.':'Idle. Start inventory is the only initial scan trigger.';
  }
  function applyLibraryState(j,account){
    if(libraryAccount()!==account)return;
    state.libraryStatusAccount=account;state.libraryJob=j;
    if(!j||j.catalog===null){state.library=null;state.libraryAccountId=null;state.librarySelected.clear();state.libraryCatalogRevision=-1;renderLibrary();}
    if(j?.catalog){
      state.library=j.catalog;state.libraryAccountId=account;state.libraryCatalogRevision=j.catalog_revision;
      const archived=new Set(j.catalog.items.filter(libraryArchived).map(x=>x.id));
      for(const id of archived)state.librarySelected.delete(id);renderLibrary();
    }
    refreshButtons();refreshLibraryControls();uiRefresh();
  }
  async function refreshLibraryState(includeCatalog=false,updateAPI=false){
    const account=libraryAccount();if(!account)return;
    if(state.libraryRefresh){await state.libraryRefresh;if(includeCatalog)return refreshLibraryState(true,updateAPI);return;}
    const context=contextGeneration,dir=state.directory,valid=()=>libraryAccount()===account&&contextGeneration===context;
    const operation=(async()=>{
      let j=await syncCommand('CAE_LIBRARY_JOB_STATUS',{accountId:account,withCatalog:includeCatalog});
      if(!valid())return;
      if(j&&!includeCatalog&&j.catalog_revision!==state.libraryCatalogRevision)j=await syncCommand('CAE_LIBRARY_JOB_STATUS',{accountId:account,withCatalog:true});
      if(!valid())return;
      applyLibraryState(j,account);
      // Only a live verified binding may load the disk snapshot; a cached
      // workspace name or an old account's directory cannot authorize it.
      if(!onboardingBlocked()&&includeCatalog&&dir&&dir===state.directory&&state.vaultPermission==='granted'&&providers.verified(state.scope,account)&&!state.currentContextPending&&!j?.job?.active&&Number.isInteger(state.tab?.id)){
        const options={accountId:account,display:state.scope.display,identity:state.scope.archiveIdentity||null,tabId:state.tab.id};
        try{
          j=await syncCommand('CAE_LIBRARY_JOB_LOAD_VAULT',{options});
          if(!valid()||dir!==state.directory)return;
          state.libraryLoadError=null;applyLibraryState(j,account);
          // Paint the existing catalog before starting the optional one-shot
          // metadata update. Never create the first baseline automatically.
          if(updateAPI&&j?.baseline_at&&j.catalog&&state.mode==='library'&&uiView==='export'){
            status('Saved inventory loaded from Vault. Checking for updates if due.');
            j=await syncCommand('CAE_LIBRARY_JOB_REFRESH_ONCE',{options});
            if(!valid()||dir!==state.directory)return;applyLibraryState(j,account);
            status(j?.job?.active?'Saved inventory displayed; checking API for updates.':'Saved inventory loaded from Vault.');
          }else if(updateAPI&&!j?.catalog)status('No saved inventory. Use Start inventory.');
        }catch(e){if(valid()&&dir===state.directory){state.libraryLoadError=e.message;renderLibrary();if(updateAPI)status(state.library?'Showing saved inventory; update unavailable.':'Could not read the saved inventory: '+e.message);}}
      }
      if(j?.job?.active||j?.enabled){
        const bound=await ChatArchiveLibraryStore.directory(account);
        if(bound&&valid()&&(!state.directory||!await ChatArchiveVault.deadline(bound.isSameEntry(state.directory),5000,'Library Vault identity').catch(()=>false))){
          state.directory=bound;await refreshVaultStatus();
        }
      }
      if(valid()){refreshButtons();refreshLibraryControls();}
    })().finally(()=>{if(state.libraryRefresh===operation){state.libraryRefresh=null;if(valid()&&!state.library)renderLibrary();}});
    state.libraryRefresh=operation;return operation;
  }
  let historyRefresh=null;
  async function refreshSharedActivity(force=false){
    const account=libraryAccount(),dir=state.directory,context=contextGeneration;
    if(!account||!dir||state.vaultPermission!=='granted'||!providers.verified(state.scope,account)||state.currentContextPending)return;
    if(historyRefresh){await historyRefresh; if(force&&contextGeneration===context&&state.directory===dir)return refreshSharedActivity(false);return;}
    const p=syncCommand('CAE_UI_WORKSPACE_HISTORY',{accountId:account,display:state.scope.display,force}).then(r=>{
      if(contextGeneration!==context||libraryAccount()!==account||state.directory!==dir)return;
      state.sharedActivity=r?.account_id===account?r:null;uiRefresh();refreshLibraryControls();
    }).finally(()=>{if(historyRefresh===p)historyRefresh=null;});historyRefresh=p;return p;
  }
  async function startLibrary(){
    if(state.librarySubmitting)return;
    const scope=state.scope?{...state.scope}:null,tabId=state.tab?.id,dir=state.directory,monitor=$('libraryMonitorOnStart').checked;
    state.librarySubmitting=true;refreshButtons();
    try{
      if(!scope?.observed||!scope.accountId||!tabId)throw Error('Connect the active ChatGPT workspace first.');
      if(!dir)throw Error('Choose a Vault first.');
      if(!(await ChatArchiveVault.hasPermission(dir,true)))throw Error('Vault write access is required.');
      if(state.scope?.accountId!==scope.accountId||state.tab?.id!==tabId)throw Error('Workspace changed before inventory acceptance.');
      await ChatArchiveLibraryStore.bind(scope.accountId,dir);
      await ChatArchiveVault.rememberWorkspaceDirectory(scope.accountId,dir);
      state.libraryJob=await syncCommand('CAE_LIBRARY_JOB_START',{options:{accountId:scope.accountId,display:scope.display,identity:scope.archiveIdentity||null,tabId,monitor}});
      status('Library inventory accepted. You may switch sections or close this interface.');
      await refreshLibraryState(true);
    }catch(e){fail(e);}finally{state.librarySubmitting=false;refreshButtons();}
  }
  async function archiveLibrarySelection(){
    if(state.librarySubmitting)return;
    try{
      if(!state.scope?.observed)throw Error('Reconnect the original workspace first.');
      state.librarySubmitting=true;refreshButtons();
      state.libraryJob=await syncCommand('CAE_LIBRARY_JOB_ARCHIVE',{options:{accountId:state.scope.accountId,
        tabId:state.tab?.id,ids:[...state.librarySelected]}});
      status('Selected originals queued. Existing archived copies will not be duplicated.');
      await acceptedExport();
      await refreshLibraryState(true);
    }catch(e){fail(e);}finally{state.librarySubmitting=false;refreshButtons();}
  }
  function downloadLibrary(){
    if(!state.library||state.libraryAccountId!==libraryAccount())return;
    const stamp=new Date().toISOString().replace(/[:.]/g,'-');
    const bytes=JSON.stringify(state.library,null,2)+'\n';
    downloadBlob(new Blob([bytes],{type:'application/json'}),`CAE-Library-Inventory-${stamp}.json`);
    status('Metadata catalog prepared. No original files were downloaded.');
  }
  let lifecyclePort=null, vaultStatusRun=null;
  let holderReadyKey='', holderReadyAt=0, holderReadyPending=null;
  function notifyPanelPermission(permission) {
    if(!state.scope?.accountId||!chrome.runtime.connect)return;
    try {
      if(!lifecyclePort){
        const port=chrome.runtime.connect({name:'cae-panel-lifecycle'});
        lifecyclePort=port;
        port.onDisconnect.addListener(()=>{
          const ignored=chrome.runtime.lastError?.message;
          if(lifecyclePort===port)lifecyclePort=null;
          // Reconnect only on a later genuine UI event; no keepalive loop.
        });
      }
      lifecyclePort.postMessage({type:'bind',accountId:state.scope.accountId,permission,
        errorName:state.vaultErrorName||null,userActivation:navigator.userActivation?.isActive===true});
    }catch(_){lifecyclePort=null;}
  }
  async function retainGrantedVault(force=false) {
    const accountId=state.scope?.accountId;
    if(!state.sync?.enabled||!accountId)return;
    if(holderReadyPending)return holderReadyPending;
    const key=accountId;
    if(!force&&holderReadyKey===key&&Date.now()-holderReadyAt<60000)return;
    const p=(async()=>{
      const result=await syncCommand('CAE_VAULT_READY',{accountId});
      if(state.scope?.accountId!==accountId)return;
      holderReadyKey=key;holderReadyAt=Date.now();
      if(result?.access){
        state.sync.access=result.access;
        const a=result.access;
        $('accessState').textContent=`Last access check: writer ${a.worker}; holder ${a.offscreen}`+
          (a.retained?' (handle retained)':' (not retained)');
      }
    })().finally(()=>{if(holderReadyPending===p)holderReadyPending=null;});
    holderReadyPending=p;return p;
  }
  async function refreshVaultStatus() {
    if(vaultStatusRun)return vaultStatusRun;
    const dir=state.directory,account=state.scope?.accountId;
    const operation=(async()=>{
      const button=$('authorizeVault'),picker=$('pickFolder');
      picker.disabled=!canReselectVault();
      if(!dir){
        picker.textContent='Choose Vault\u2026';
        $('folderStatus').textContent=state.vaultCandidate?'A saved Vault is available. Connect it to the verified workspace.':'No directory handle selected. Choose the existing Vault to reconnect it.';
        state.vaultPermission='no_handle';button.textContent='Connect Vault';button.classList.toggle('hidden',!state.vaultCandidate);button.disabled=!providers.verified(state.scope)||state.currentContextPending;
        notifyPanelPermission('no_handle');return;
      }
      picker.textContent='Change Vault\u2026';
      let permission;try{permission=await deadline(ChatArchiveVault.permissionState(dir),'Vault permission check',8000);}catch(e){permission={state:'error',errorName:connectionCode(e)};}
      // Ignore a stale async result from a different workspace/directory.
      if(dir!==state.directory||account!==state.scope?.accountId)return;
      const previous=state.vaultPermission;
      state.vaultPermission=permission.state;state.vaultErrorName=permission.errorName||null;
      const labels={
        granted:'write access available',
        prompt:'browser confirmation required to write; queued work is retained',
        denied:'write access denied by the browser',
        no_handle:'directory handle is missing',
        unsupported:'File System Access permission API unavailable',
        error:'permission check failed ('+(permission.errorName||'Error')+')'
      };
      $('folderStatus').textContent=`Vault: ${dir.name} \u00b7 ${labels[permission.state]||labels.error}`;
      $('folderStatus').title=dir.name;
      button.textContent=['error','unsupported'].includes(permission.state)||permission.state==='granted'&&vaultRepairNeeded()?'Reselect original Vault…':permission.state==='denied'?'Review Vault access…':'Restore Vault access…';
      const manualNeedsAccess=manualJob?.active&&manualJob.destination==='vault'&&manualJob.accountId===account;
      button.classList.toggle('hidden',permission.state==='granted'&&!vaultRepairNeeded());
      button.disabled=!providers.verified(state.scope)||state.currentContextPending;
      if(manualNeedsAccess&&providers.verified(state.scope)&&!state.currentContextPending)button.disabled=false;
      notifyPanelPermission(permission.state);
      if(permission.state==='granted'&&account)await refreshOnboarding(dir,account);
      if(permission.state==='granted'&&state.sync?.enabled&&!migrationHeld()){
        await retainGrantedVault(previous!=='granted').catch(error=>
          log('WARNING: Could not confirm Vault handle retention: '+error.message));
      }
    })().finally(()=>{
      if(vaultStatusRun===operation)vaultStatusRun=null;
      uiRefresh();renderOnboarding();readTrash().catch(()=>{});
      if(state.mode==='all'&&uiView==='export'&&state.chats.length){renderChats();if(!state.currentContextPending)refreshChatVault().catch(()=>{});}
      if(dir!==state.directory||account!==state.scope?.accountId)refreshVaultStatus().catch(()=>{});
    });
    vaultStatusRun=operation;return operation;
  }
  async function restoreFolder() {
    try { const restored=await deadline(ChatArchiveVault.restoreDirectory(),'Saved Vault lookup',8000);if(!state.vaultCandidate)state.vaultCandidate=restored; }
    catch (e) { log('Vault directory handle could not be restored: ' + (e.message || e)); }
    await refreshVaultStatus();
  }
  async function selectFolder() {
    const active=vaultBindingActive(),previous=state.directory,account=providers.verified(state.scope)&&!state.currentContextPending?state.scope.accountId:null,context=contextGeneration;
    if(active&&!canReselectVault())throw Error('Pause active jobs before changing the Vault. Reselection is available when access needs repair.');
    if(SURFACE==='popup'){openPanel('settings');return;}
    if(typeof window.showDirectoryPicker!=='function')throw Error('Directory picker unavailable. Open persistent Settings in a tab.');
    const dir=await window.showDirectoryPicker({id:'chat-archive-exporter-vault',mode:'readwrite'});
    const stillHere=()=>context===contextGeneration&&(!account||providers.verified(state.scope,account)&&!state.currentContextPending);
    if(!stillHere())throw Error('Workspace changed during the folder picker. No binding was changed.');
    if(active||vaultBindingActive()){
      if(!account||!previous)throw Error('Verify the original workspace before repairing an active Vault.');
      await ChatArchiveVault.verifySameDirectory(previous,dir);
      const release=await ChatArchiveVault.acquireLock(true);
      if(!release)throw Error('A local writer is still active. Retry Vault recovery after its current operation.');
      try{
        if(!stillHere())throw Error('Workspace changed during Vault recovery.');
        const bound=await ChatArchiveVault.restoreWorkspaceDirectory(account);
        if(bound)await ChatArchiveVault.verifySameDirectory(bound,dir);
        else if(state.sync?.enabled)throw Error('Original monitoring Vault binding is missing. Pause monitoring before changing folders.');
        const m=manualJob?.active&&manualJob.destination==='vault'&&manualJob.accountId===account?manualJob:null;
        if(manualJob?.active&&manualJob.destination==='vault'&&!m)throw Error('Activate the workspace of the pending manual job first.');
        const library=state.libraryJob?.account_id===account&&(state.libraryJob.enabled||state.libraryJob.job?.active);
        if(m)await ChatArchiveVault.verifySameDirectory(await ChatArchiveManualStore.directory(m.id),dir);
        if(library)await ChatArchiveVault.verifySameDirectory(await ChatArchiveLibraryStore.directory(account),dir);
        const p=await ChatArchiveVault.permissionState(dir);
        if(p.state!=='granted')throw Error('Fresh directory access could not be verified ('+(p.errorName||p.state)+'). Try the picker in persistent Settings.');
        if(!stillHere())throw Error('Workspace changed during Vault recovery.');
        await ChatArchiveVault.rememberWorkspaceDirectory(account,dir);
        await ChatArchiveVault.rememberDirectory(dir);
        if(library)await ChatArchiveLibraryStore.bind(account,dir);
        if(m){await ChatArchiveManualStore.bind(m.id,dir);manualDirectory=dir;manualBindingId=m.id;}
        if(!stillHere())throw Error('Workspace changed after recovery. Activate the original workspace.');
        state.directory=dir;state.vaultCandidate=dir;state.vaultPermission='granted';state.vaultErrorName=null;holderReadyKey='';holderReadyAt=0;
      }finally{release();}
      await refreshVaultStatus();
      if(state.sync?.enabled)await retainGrantedVault(true);
      await syncCommand('CAE_MANUAL_WAKE',{accountId:account}).catch(()=>{});
      if(state.libraryJob?.job?.status==='permission_required')await syncCommand('CAE_LIBRARY_JOB_RESUME',{accountId:account}).catch(()=>{});
      await refreshLibraryState(true,state.mode==='library'&&uiView==='export').catch(()=>{});refreshSharedActivity(true).catch(()=>{});
      refreshLibraryControls();status('Original Vault reselected. Settings, enrollment date and accepted jobs retained.');return;
    }
    restored=null;restoreChecked=null;state.vaultCandidate=dir;
    if(account&&stillHere()){
      await ChatArchiveVault.rememberWorkspaceDirectory(account,dir);
      if(stillHere())state.directory=dir;
    }else if(!providers.verified(state.scope))state.directory=null;
    try{await ChatArchiveVault.rememberDirectory(dir);}
    catch(e){log('WARNING: Vault folder could not be remembered: '+e.message);}
    await refreshVaultStatus();refreshLibraryControls();await discoverPreferences();
    await refreshLibraryState(true,state.mode==='library'&&uiView==='export').catch(()=>{});refreshSharedActivity(true).catch(()=>{});
    status(state.directory===dir?'Vault selected. Existing files and indexes will be reused.':'Vault selected. Verify ChatGPT and connect it to this workspace.');
  }
  async function grantVaultAccess() {
    if(['error','unsupported'].includes(state.vaultPermission)||state.vaultPermission==='granted'&&vaultRepairNeeded())return selectFolder();
    if(!providers.verified(state.scope)||state.currentContextPending)throw Error('Reconnect ChatGPT and verify the workspace before reconnecting its Vault.');
    const dir=state.directory||state.vaultCandidate,account=state.scope.accountId,context=contextGeneration;
    if (!dir) throw new Error('Choose a Vault directory first.');
    if (!(await ChatArchiveVault.hasPermission(dir, true)))
      throw new Error('Vault write permission was not granted.');
    if(context!==contextGeneration||!providers.verified(state.scope,account)||state.currentContextPending)throw Error('Workspace changed during Vault connection. Reconnect from the intended workspace.');
    await ChatArchiveVault.rememberWorkspaceDirectory(account,dir);
    await ChatArchiveVault.rememberDirectory(dir);
    if(context!==contextGeneration||!providers.verified(state.scope,account)||state.currentContextPending)throw Error('Workspace changed during Vault connection.');
    state.directory=dir;state.vaultCandidate=dir;
    await refreshVaultStatus();
    if(state.sync?.enabled)await retainGrantedVault();
    await syncCommand('CAE_MANUAL_WAKE',{accountId:state.scope?.accountId}).catch(()=>{});
    if(libraryAccount())await syncCommand('CAE_LIBRARY_JOB_RESUME',{accountId:libraryAccount()}).catch(()=>{});
    refreshLibraryControls();await discoverPreferences();
    await refreshLibraryState(true,state.mode==='library'&&uiView==='export').catch(()=>{});refreshSharedActivity(true).catch(()=>{});
    status('Vault write access granted; accepted jobs may resume.');
  }
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = name;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  // Manual tasks are accepted by the worker after their selection and folder
  // binding have been persisted. No chat/source execution remains in this UI.
  let manualJob = null, manualSubmitting = false, manualRefresh = null, manualBindingId = null, manualDirectory = null;
  async function restoreManualBinding(j) {
    if(!j?.active||j.destination!=='vault'||j.accountId!==state.scope?.accountId)return;
    const dir=manualBindingId===j.id&&manualDirectory?manualDirectory:await ChatArchiveManualStore.directory(j.id);
    if(!dir||manualJob?.id!==j.id||state.scope?.accountId!==j.accountId)return;
    manualBindingId=j.id;manualDirectory=dir;state.directory=dir;await refreshVaultStatus();
  }
  function showManual(j) {
    manualJob = j;configurationObserveJob(j);
    if (!j||j.accountId!==libraryAccount()) {if(!state.listLoading)markBusy(!!j?.active);uiRefresh();return;}
    if(j.active&&j.destination==='vault'&&j.accountId===state.scope?.accountId)restoreManualBinding(j).then(()=>refreshVaultStatus()).catch(e=>log('Could not restore manual Vault binding: '+e.message));
    const busy = !!j.active;
    if (state.busy !== busy && !state.listLoading) markBusy(busy);
    $('progress').classList.remove('hidden');
    const sourcePhase = j.phase === 'sources';
    $('progress').max = Math.max(1, sourcePhase ? j.totalSources : j.totalChats);
    $('progress').value = sourcePhase ? j.sourcesDone : j.chatsDone;
    if(j.migration){$('progress').max=Math.max(1,j.migration.total);$('progress').value=j.migration.done;}
    const word = j.destination === 'vault' ? 'saved' : 'prepared';
    const userCanceled=U.userCanceledDownload(j);
    const unsaved=j.destination==='download'&&j.status==='completed_not_saved';
    $('manualSummary').textContent=(`${unsaved?'Prepared, not saved':userCanceled?'Download canceled by user':j.status} - ${j.workspace} - ${unsaved?'Browser Save was canceled. No file saved; temporary data discarded.':userCanceled?'Browser Save was canceled. Prepared data retained; Retry is optional.':j.message || ''}` +
      ` Chats: ${j.counts.saved} ${word}, ${j.counts.skipped} skipped, ${j.counts.failed} failed.` +
      (j.counts.conflict ? ` ${j.counts.conflict} local conflicts preserved.` : '') +
      (j.sources ? ` Sources: ${j.sources.saved} ${word}, ${j.sources.skipped} skipped, ${j.sources.failed} failed.` : ''));
    if(j.migration)$('manualSummary').textContent=j.status+' - '+j.workspace+' - '+(j.message||'')+' Records: '+j.migration.done+'/'+j.migration.total+'. Originals copied: '+(j.migration.counts.copied_original||0)+'. '+(j.migration.reportPath?'Report: '+j.migration.reportPath:'Legacy files retained.');
    $('cancel').classList.toggle('hidden', !busy);
    $('cancel').disabled = !!j.cancelRequested;
    $('retryManual').classList.toggle('hidden', !['download_failed','delivery_uncertain','storage_error','error'].includes(j.status));
    $('manualHint').textContent = unsaved
      ? 'Selection processed; no browser file was saved. The job is closed and another export may start. Vault access was not changed.'
      : userCanceled
        ? 'You canceled the browser Save dialog. This does not affect Vault access. Use Retry delivery if you want the ZIP, or Stop export to discard the pending job.'
      : busy
        ? 'Accepted job runs independently. You may close this panel. A live ChatGPT tab in the original workspace is needed for pending downloads from ChatGPT.'
        : (j.destination === 'download' && j.status.startsWith('completed') ? 'Browser download completed.' : 'No manual job is running.');
    if (j.logs?.length) {
      $('log').classList.remove('hidden');
      $('log').textContent = j.logs.map(x=>`[${new Date(x.at).toLocaleTimeString()}] ${x.level}: ${x.message}`).join('\n');
      $('log').scrollTop = $('log').scrollHeight;
    }
    uiRefresh();
  }
  function refreshManual() {
    if (manualRefresh) return manualRefresh;
    const p = syncCommand('CAE_MANUAL_STATUS').then(j => { if (!manualSubmitting) showManual(j); }).finally(()=>{if(manualRefresh===p)manualRefresh=null;});
    manualRefresh=p;return p;
  }
  async function exportChats(items,options={}) {
    if(options.reviewBinding)maintenanceCheck(options.reviewBinding);
    if (state.busy || manualSubmitting){if(options.reviewBinding)throw Error('Finish the current export first.');return;}
    if (!items.length&&!state.selectedProjects.size) { status('No conversations or Projects selected.'); return; }
    if (!state.scope?.observed || !state.scope?.accountId) { status('Connect to a verified workspace first.'); return; }
    manualSubmitting=true;markBusy(true);
    const destination=options.destination||($('outputFolder').checked?'vault':'download'),exportMode=options.mode||state.mode;
    const boundScope={...state.scope},boundTab=state.tab?.id,boundDirectory=state.directory;
    const selectedProjects=exportMode==='all'&&!options.forceRefresh?[...state.selectedProjects]:[],projectSnapshot=state.projects.map(p=>({...p})),totalChats=visibleWorkspaceChats().filter(c=>!c.localOnly).length;
    const requestId=crypto.randomUUID();
    try {
      // Permission comes from this user action; never from a hidden controller.
      if (destination==='vault') {
        if (!boundDirectory) throw new Error('Choose a Vault first.');
        if (!(await ChatArchiveVault.hasPermission(boundDirectory,true))) throw new Error('Vault write permission required.');
        if(options.reviewBinding)maintenanceCheck(options.reviewBinding);
        await ChatArchiveManualStore.bind(requestId,boundDirectory);
        if(options.reviewBinding)maintenanceCheck(options.reviewBinding);
      }
      if(state.scope?.accountId!==boundScope.accountId||state.tab?.id!==boundTab||
        exportMode==='current'&&state.scope?.currentId!==items[0]?.id)throw Error('Workspace or conversation changed before acceptance. Start again in the intended workspace.');
      const j=await syncCommand('CAE_MANUAL_SUBMIT',{options:{requestId,
        accountId:boundScope.accountId,display:boundScope.display,identity:boundScope.archiveIdentity||null,tabId:boundTab,
        destination,mode:exportMode,items:items.map(x=>({...x})),projects:projectSnapshot,
        ...(options.exportSelection?{exportSelection:structuredClone(options.exportSelection)}:{}),
        ...(exportMode==='all'&&destination==='download'?{batchPreferences:{...exportPrefs,completeConversation:true}}:{}),
        selectedProjectIds:selectedProjects,forceRefresh:options.forceRefresh===true,
        ...(Number.isSafeInteger(options.selectionCount)?{selectionCount:options.selectionCount,listCount:totalChats}:{}),
        fullWorkspace:!options.forceRefresh&&exportMode==='all'&&state.listComplete===true&&totalChats>0&&items.length===totalChats}});
      showManual(j);
      // Reconciliation is a multi-step Tools workflow. Keep its reviewed
      // snapshot on screen; the accepted worker job runs independently.
      if(exportMode!=='configuration'&&!options.reviewBinding)await acceptedExport();
      return j;
    }catch(e){fail(e);markBusy(false);if(options.reviewBinding)throw e;}
    finally{manualSubmitting=false;refreshManual().catch(()=>{});}
  }


  async function snapshotSettings(){
    if(state.busy||manualSubmitting)return;
    if(!state.scope?.observed||!state.scope.accountId||!state.tab?.id)
      throw Error('Activate the confirmed ChatGPT workspace first.');
    if(!state.directory)throw Error('Choose the existing Vault first.');
    manualSubmitting=true;markBusy(true);
    const scope={...state.scope},tabId=state.tab.id,dir=state.directory;
    const requestId=crypto.randomUUID();
    try{
      if(!(await ChatArchiveVault.hasPermission(dir,true)))
        throw Error('Vault write permission is required.');
      await ChatArchiveManualStore.bind(requestId,dir);
      if(state.scope?.accountId!==scope.accountId||state.tab?.id!==tabId)throw Error('Workspace changed before snapshot acceptance.');
      const j=await syncCommand('CAE_MANUAL_SUBMIT',{options:{requestId,
        accountId:scope.accountId,display:scope.display,identity:scope.archiveIdentity||null,tabId,
        destination:'vault',mode:'configuration',items:[],projects:[],fullWorkspace:true}});
      showManual(j);status('Workspace snapshot accepted. See Activity for progress.');return j;
    }catch(e){fail(e);markBusy(false);}
    finally{manualSubmitting=false;refreshManual().catch(()=>{});}
  }

  // Configuration is an archive reader, not the extension Settings form.
  let configurationSnapshot=null,configurationBinding=null,configurationLoadToken=0,configurationLoading=false,
      configurationAttempt=null,configurationScope='account',configurationProjectId=null,configurationRefreshJob=null,
      configurationDownloadBusy=false,configurationReadQueued=null,configurationLastJob=null;
  function configurationLive(){return !state.currentContextPending&&providers.verified(state.scope);}
  function configurationCurrent(b){
    if(!b||b.context!==contextGeneration)return false;
    if(b.offline)return state.lastVerifiedWorkspace?.accountId===b.account&&(!configurationLive()||state.scope.accountId===b.account);
    return configurationLive()&&state.scope.accountId===b.account&&state.directory===b.dir;
  }
  function configurationReset(message){
    configurationLoadToken++;configurationLoading=false;configurationSnapshot=null;configurationBinding=null;
    configurationAttempt=null;configurationReadQueued=null;
    if(configurationRefreshJob?.account!==(configurationLive()?state.scope?.accountId:state.lastVerifiedWorkspace?.accountId))configurationRefreshJob=null;
    if(configurationLastJob?.account!==(configurationLive()?state.scope?.accountId:state.lastVerifiedWorkspace?.accountId))configurationLastJob=null;
    configurationProjectId=null;
    $('configurationContent')?.replaceChildren();$('configurationWarningText').textContent='';
    $('configurationWarnings').classList.add('hidden');
    $('configurationOwner').textContent='Saved workspace configuration · read only';
    $('configurationReadStatus').textContent=message||'Read archived settings from the connected Vault. No provider requests.';
    if(!configurationRefreshJob)$('configurationRefreshStatus').textContent='';
    $('configurationProject').replaceChildren(new Option('Choose a project',''));
    $('configurationSearch').value='';
  }
  function configurationControls(auto=false){
    if(!$('configurationSection'))return;
    if(configurationBinding&&!configurationCurrent(configurationBinding))configurationReset('Workspace or Vault changed. Reload the appropriate saved snapshot.');
    if(configurationRefreshJob&&configurationRefreshJob.account!==(configurationLive()?state.scope.accountId:state.lastVerifiedWorkspace?.accountId)){
      configurationRefreshJob=null;$('configurationRefreshStatus').textContent='';
    }
    const snap=configurationSnapshot,valid=!!snap&&snap.account===configurationBinding?.account&&configurationCurrent(configurationBinding),live=configurationLive(),remembered=state.lastVerifiedWorkspace;
    $('configurationOffline').classList.toggle('hidden',live||!remembered);
    if(remembered)$('configurationOffline').textContent='Read last verified workspace: '+remembered.display;
    const reading=configurationLoading,refreshing=!!configurationRefreshJob?.active;
    $('configurationReadProgress')?.classList.toggle('hidden',!reading);
    $('configurationProviderProgress')?.classList.toggle('hidden',!refreshing);
    $('configurationContent').setAttribute('aria-busy',String(reading));
    $('configurationOffline').disabled=configurationLoading;
    $('configurationReload').disabled=configurationLoading||!live||!state.directory;
    $('configurationRefresh').disabled=!live||!state.directory||onboardingBlocked()||state.busy||manualSubmitting||configurationLoading||!!configurationRefreshJob?.active;
    const project=valid&&globalThis.CAEConfigurationReader?.projectFor(snap,configurationProjectId);
    $('configurationDownload').disabled=!valid||configurationLoading||configurationDownloadBusy||(configurationScope==='account'?!snap.accountData&&!snap.accountDoc.original:
      configurationScope==='workspace'?!snap.workspaceAvailable&&!snap.projects.some(p=>p.doc):configurationScope==='schedules'?!snap.workspaceAvailable||!snap.schedulesDoc:!project?.doc);
    $('configurationDownloadAll').disabled=!valid||configurationLoading||configurationDownloadBusy||(!snap.workspaceAvailable&&!snap.accountData&&!snap.accountDoc.original&&!snap.projects.some(p=>p.doc||p.sourceText));
    if(uiView==='configuration'&&live&&state.directory&&!configurationLoading&&!valid&&
       (auto||!configurationAttempt||configurationAttempt.context!==contextGeneration||configurationAttempt.dir!==state.directory||configurationAttempt.account!==state.scope.accountId)){
      loadConfiguration(false).catch(fail);
    }
  }
  // Keep a single scoped follow-up read when an accepted refresh completes
  // during an older disk read. Never discard that notification or retarget it.
  function requestConfigurationReload(){
    if(uiView!=='configuration'||!configurationLive()||!state.directory)return;
    if(configurationBinding&&!configurationCurrent(configurationBinding))configurationReset('Workspace or Vault changed. Reload the appropriate saved snapshot.');
    if(configurationLoading){
      configurationReadQueued={account:state.scope.accountId,context:contextGeneration,dir:state.directory};
      return;
    }
    return loadConfiguration(false).catch(fail);
  }
  async function loadConfiguration(offline=false,projectId=null){
    if(configurationLoading)return;
    const scope=offline?state.lastVerifiedWorkspace:configurationLive()?state.scope:null;
    if(!scope?.accountId){
      $('configurationReadStatus').textContent='Verify a workspace, or explicitly open its last verified local archive.';
      return;
    }
    const token=++configurationLoadToken,context=contextGeneration,account=scope.accountId;
    configurationLoading=true;
    const desired=projectId||configurationProjectId;
    $('configurationReadStatus').textContent='Reading indexed configuration from the Vault…';
    $('configurationOwner').textContent=(offline?'Last verified workspace (offline): ':'ChatGPT · ')+(scope.display||account)+' · '+account.slice(0,8);
    // Immediately expose progress and disable conflicting actions, but do not
    // invoke the automatic load branch while acquiring a new binding.
    $('configurationReadProgress')?.classList.remove('hidden');
    $('configurationContent').setAttribute('aria-busy','true');
    for(const id of ['configurationReload','configurationRefresh','configurationOffline','configurationDownload','configurationDownloadAll'])$(id).disabled=true;
    try{
      const dir=offline?await ChatArchiveVault.restoreWorkspaceDirectory(account):state.directory;
      if(token!==configurationLoadToken||context!==contextGeneration)return;
      if(!dir)throw Error('No readable Vault binding for this workspace.');
      const b={account,dir,context,offline};
      // A failed read must never attach the previous binding's data to a new binding.
      if(configurationSnapshot&&(!configurationBinding||configurationBinding.account!==account||configurationBinding.dir!==dir||configurationBinding.context!==context||configurationBinding.offline!==offline)){
        configurationSnapshot=null;$('configurationContent').replaceChildren();
        $('configurationWarningText').textContent='';$('configurationWarnings').classList.add('hidden');
      }
      configurationBinding=b;configurationAttempt={account,dir,context};
      const check=()=>{if(token!==configurationLoadToken||!configurationCurrent(b))throw Error('Workspace changed during reading.');};
      check();
      const profile=globalThis.CAEConfigurationProfiles?.[providers.legacy.id];
      const snapshot=await globalThis.CAEConfigurationReader.load(dir,account,profile,{check});check();
      configurationSnapshot=snapshot;configurationProjectId=configurationProjectId||desired;
      $('configurationReadStatus').textContent='Saved snapshot loaded. No provider request or Vault write.';
      $('configurationWarningText').textContent=snapshot.warnings.join('\n');
      $('configurationWarnings').classList.toggle('hidden',!snapshot.warnings.length);
      renderConfiguration();
    }catch(e){
      if(token!==configurationLoadToken||context!==contextGeneration)return;
      // Preserve the last successfully read snapshot only when its original
      // scope is still valid. Never use a previous scope's content as fallback.
      if(!configurationSnapshot||!configurationCurrent(configurationBinding)){
        configurationSnapshot=null;$('configurationContent').replaceChildren();
      }
      $('configurationReadStatus').textContent='Saved configuration unavailable: '+e.message;
    }finally{
      if(token===configurationLoadToken){
        configurationLoading=false;
        const queued=configurationReadQueued;configurationReadQueued=null;
        configurationControls();
        if(queued&&uiView==='configuration'&&configurationLive()&&queued.account===state.scope.accountId&&
           queued.context===contextGeneration&&queued.dir===state.directory)requestConfigurationReload();
      }
    }
  }
  function configurationNode(tag,cls,value){
    const node=document.createElement(tag);if(cls)node.className=cls;if(value!=null)node.textContent=value;return node;
  }
  function configurationFields(target,fields){
    const C=globalThis.CAEConfigurationDocument;
    for(const f of fields){
      const row=configurationNode('div','configuration-field');
      row.append(configurationNode('div','configuration-label',f.label));
      if(f.verbatim&&typeof f.value==='string'&&f.state!=='unknown'&&f.state!=='empty'){
        const body=configurationNode('pre','configuration-text',f.value);
        const copy=configurationNode('button','small configuration-copy','Copy text');copy.type='button';
        copy.addEventListener('click',async()=>{
          if(!configurationCurrent(configurationBinding))return;
          try{await navigator.clipboard.writeText(f.value);copy.textContent='Copied';}
          catch{const selection=window.getSelection(),range=document.createRange();range.selectNodeContents(body);selection.removeAllRanges();selection.addRange(range);copy.textContent='Selected for copying';}
        });
        row.append(body,copy);
      }else if(Array.isArray(f.value)&&f.value.length){
        const list=configurationNode('ul','configuration-list');
        for(const x of f.value)list.append(configurationNode('li','',String(x)));
        row.append(list);
      }else row.append(configurationNode('div','configuration-value'+(['unknown','unavailable','empty'].includes(f.state)?' configuration-unavailable':''),C.labelValue(f)));
      if(f.note)row.append(configurationNode('p','hint',f.note));
      target.append(row);
    }
  }
  function renderConfiguration(){
    if(!$('configurationSection'))return;
    const snap=configurationSnapshot,valid=snap&&snap.account===configurationBinding?.account&&configurationCurrent(configurationBinding),target=$('configurationContent');
    for(const [id,value] of [['configurationAccount','account'],['configurationWorkspace','workspace'],['configurationProjects','projects'],['configurationSchedules','schedules']]){
      $(id).classList.toggle('selected',configurationScope===value);$(id).setAttribute('aria-pressed',String(configurationScope===value));
    }
    $('configurationProjectPicker').classList.toggle('hidden',configurationScope!=='projects');
    target.replaceChildren();
    if(!valid){configurationControls();return;}
    let model=configurationScope==='account'?snap.accountDoc:configurationScope==='schedules'?snap.schedulesDoc:snap.workspaceDoc;
    if(!model){target.textContent='No saved scheduled tasks snapshot available.';configurationControls();return;}
    if(configurationScope==='projects'){
      const input=$('configurationSearch').value.trim().toLocaleLowerCase(),picker=$('configurationProject');
      const matches=snap.projects.filter(p=>(p.name+' '+p.id).toLocaleLowerCase().includes(input));
      picker.replaceChildren(new Option('Choose a project',''));
      for(const p of matches)picker.append(new Option(p.name+' · '+p.id.slice(-8)+(p.doc?'':' (no saved document)'),p.id));
      if(!matches.some(p=>p.id===configurationProjectId))configurationProjectId=null;
      if(!configurationProjectId&&matches.length===1)configurationProjectId=matches[0].id;
      picker.value=configurationProjectId||'';
      const p=globalThis.CAEConfigurationReader.projectFor(snap,configurationProjectId);
      model=p?.display||null;
      if(!model){target.append(configurationNode('p','hint',matches.length?'Select a project to view its saved configuration.':'No matching saved projects.'));configurationControls();return;}
    }
    target.append(configurationNode('h3','configuration-title',model.title),configurationNode('p','hint','Snapshot captured: '+(model.captured||'unknown')+' · '+model.status));
    for(const s of model.sections){
      const group=configurationNode('section','configuration-group');
      group.append(configurationNode('h3','',s.title));
      if(s.note)group.append(configurationNode('p','hint',s.note));
      configurationFields(group,s.fields);
      for(const c of s.cards||[]){
        const details=configurationNode('details','configuration-item');
        details.append(configurationNode('summary','',c.title+(c.summary?' · '+c.summary:'')));configurationFields(details,c.fields);
        for(const g of c.groups||[]){const extra=configurationNode('details','configuration-item');extra.append(configurationNode('summary','',g.title));configurationFields(extra,g.fields);details.append(extra);}
        group.append(details);
      }
      target.append(group);
    }
    if(model.notes?.length){const notes=configurationNode('p','hint',model.notes.join('\n'));target.append(notes);}
    if(model.original){const original=configurationNode('details','configuration-group');original.append(configurationNode('summary','','Original archived snapshot'),configurationNode('pre','configuration-text',model.original));target.append(original);}
    configurationControls();
  }
  function openConfigurationProject(id){
    if(!ChatArchivePaths.isProject(id))return;
    if(configurationBinding&&!configurationCurrent(configurationBinding))configurationReset('Loading the current workspace.');
    configurationScope='projects';configurationProjectId=id;$('configurationSearch').value='';
    route('configuration');
    configurationProjectId=id;
    if(configurationSnapshot)renderConfiguration();
  }
  function configurationObserveJob(job){
    // The same configuration capture can be started from Settings or from
    // Configuration. Its terminal notification is independent of the view.
    if(!job||job.mode!=='configuration'||job.destination!=='vault'||!configurationLive()||
       job.accountId!==state.scope.accountId)return;
    const key=job.id+'|'+(job.finishedAt||job.status);
    if(job.active){
      if(configurationLastJob?.account===job.accountId&&configurationLastJob.id===job.id&&
         configurationLastJob.finishedAt&&(!job.updatedAt||job.updatedAt<=configurationLastJob.finishedAt))return;
      configurationRefreshJob={id:job.id,account:job.accountId,active:true};
      $('configurationRefreshStatus').textContent='Provider refresh: '+job.status+' · '+(job.message||'');
      configurationControls();return;
    }
    if(configurationLastJob?.account===job.accountId&&configurationLastJob.key===key)return;
    configurationLastJob={account:job.accountId,id:job.id,key,status:job.status,finishedAt:job.finishedAt||job.updatedAt||'9999'};
    configurationRefreshJob={id:job.id,account:job.accountId,active:false};
    $('configurationRefreshStatus').textContent='Latest refresh attempt: '+job.status+' · '+(job.message||'');
    if(uiView==='configuration'&&state.directory){requestConfigurationReload();configurationControls();}
    else configurationControls();
  }
  $('modeConfiguration')?.addEventListener('click',()=>SURFACE==='popup'?openPanel('configuration'):route('configuration'));
  $('openConfiguration')?.addEventListener('click',()=>SURFACE==='popup'?openPanel('configuration'):route('configuration'));
  for(const [id,value] of [['configurationAccount','account'],['configurationWorkspace','workspace'],['configurationProjects','projects'],['configurationSchedules','schedules']])
    $(id)?.addEventListener('click',()=>{configurationScope=value;renderConfiguration();});
  $('configurationSearch')?.addEventListener('input',renderConfiguration);
  $('configurationProject')?.addEventListener('change',()=>{configurationProjectId=$('configurationProject').value||null;renderConfiguration();});
  $('configurationReload')?.addEventListener('click',()=>requestConfigurationReload());
  $('configurationOffline')?.addEventListener('click',()=>loadConfiguration(true).catch(fail));
  $('configurationRefresh')?.addEventListener('click',async()=>{
    if($('configurationRefresh').disabled)return;
    const account=state.scope.accountId;
    $('configurationRefreshStatus').textContent='Requesting a new configuration snapshot…';
    $('configurationProviderProgress')?.classList.remove('hidden');
    try{
      const job=await snapshotSettings();
      if(!job)throw Error('Snapshot not accepted. Check Activity and Vault access.');
      if(state.scope?.accountId!==account)return;
      configurationObserveJob(job);
    }catch(e){$('configurationRefreshStatus').textContent='Latest refresh attempt: '+e.message;}
    finally{configurationControls();}
  });
  $('configurationDownload')?.addEventListener('click',()=>{
    try{
      if(configurationLoading||!configurationCurrent(configurationBinding)||!configurationSnapshot||configurationSnapshot.account!==configurationBinding.account)throw Error('Reload the saved snapshot for this workspace.');
      const d=globalThis.CAEConfigurationReader.single(configurationSnapshot,configurationScope,configurationProjectId);
      downloadBlob(new Blob([d.text],{type:'text/markdown;charset=utf-8'}),d.name);
      status('Configuration Markdown download started.');
    }catch(e){fail(e);}
  });
  $('configurationDownloadAll')?.addEventListener('click',async()=>{
    if(configurationDownloadBusy)return;
    const b=configurationBinding,snap=configurationSnapshot;
    if(configurationLoading||!snap||snap.account!==b?.account||!configurationCurrent(b)){fail(Error('Reload the saved configuration first.'));return;}
    configurationDownloadBusy=true;configurationControls();
    try{
      const zip=await ChatArchiveZip.makeZip(globalThis.CAEConfigurationReader.bundle(snap));
      if(!configurationCurrent(b)||configurationSnapshot!==snap)throw Error('Workspace changed during ZIP preparation.');
      downloadBlob(zip,'configuration-'+snap.account.slice(0,8)+'.zip');status('Configuration ZIP download started.');
    }catch(e){fail(e);}
    finally{configurationDownloadBusy=false;configurationControls();}
  });

  async function currentChat(destination='download') {
    if (state.busy || destination==='download'&&$('exportCurrent').disabled||destination==='vault'&&$('quickVault').disabled) return;
    if (!state.scope?.currentId) { status('Open a ChatGPT conversation first.'); return; }
    setExportMenu(false);
    if(destination==='download'&&!exportPrefs.completeConversation){
      const binding=selectionBinding();
      if(SURFACE!=='panel'){openPanel('current',false,{selectMessages:true,...binding});return;}
      if(messageSelection&&sameSelectionBinding(messageSelection)){
        messageSelectorOpen=true;applyExportPreferences();$('messageSelector').scrollIntoView({block:'nearest'});
      }else await loadMessageSelection(binding);
      return;
    }
    const item=state.chats.find(c=>c.id===state.scope.currentId)||{id:state.scope.currentId,title:'Current chat',project:'',projectId:''};
    const exportSelection=destination==='download'?{...exportPrefs,completeConversation:true,conversationId:item.id}:null;
    if(destination==='download'){
      const bound=selectionBinding();
      const fresh=await call('CAE_STATUS',{force:true},null,25000);
      const active=sourceTabId?await chrome.tabs.get(sourceTabId):(await chrome.tabs.query({active:true,currentWindow:true}))[0];
      if(!sameSelectionBinding(bound)||state.currentContextPending||active?.id!==bound.tabId||
        fresh.accountId!==bound.accountId||fresh.currentId!==bound.conversationId)
        throw Error('Conversation changed before export. Click Download MD in the intended chat.');
    }
    await exportChats([item],{mode:'current',destination,...(exportSelection?{exportSelection}:{})});
  }

  function connectionCode(error){
    const code=error?.code;if(code==='VAULT_BUSY')return code;
    if(['AUTH_REQUIRED','SESSION_TIMEOUT','NETWORK_ERROR','SESSION_INVALID_RESPONSE','WORKSPACE_UNVERIFIED','IDB_BLOCKED','TIMEOUT','BRIDGE_UNAVAILABLE'].includes(code))return code;
    const msg=String(error?.message||'');
    return /timed out|timeout/i.test(msg)?'TIMEOUT':/network|fetch/i.test(msg)?'NETWORK_ERROR':/channel closed|disconnected|receiving end|connection|no response/i.test(msg)?'CONNECTION_UNAVAILABLE':'UNAVAILABLE';
  }
  async function deadline(promise,label,ms){
    let timer;
    try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error(label+' timed out.'),{code:'TIMEOUT'})),ms);})]);}
    finally{clearTimeout(timer);}
  }
  async function syncCommand(type, extra={}) {
    try{
      const pending=chrome.runtime.sendMessage({type,...extra});
      // Read requests can expire; never automatically retry a mutating command.
      const readOnly=['CAE_MANUAL_STATUS','CAE_SYNC_STATUS','CAE_LIBRARY_JOB_STATUS','CAE_LIBRARY_JOB_LOAD_VAULT','CAE_UI_WORKSPACE_HISTORY','CAE_EXPORT_PREFS_GET','CAE_UI_CHAT_CACHE','CAE_VAULT_DIAGNOSTICS','CAE_TRASH_STATUS'].includes(type);
      const response=readOnly?await deadline(pending,type,12000):await pending;
      if(!response?.ok)throw Object.assign(new Error(response?.error||'No response to '+type+' from the background controller.'),{code:response?.code});
      return response.result;
    }catch(e){state.lastControllerCode=connectionCode(e);state.lastControllerCommand=type;throw e;}
  }
  var restored=null,restoreLoading=null,restoreChecked=null,applyingRestored=false;
  function pendingRestore(){return restored&&restored.account===state.scope?.accountId&&restored.dir===state.directory;}
  async function discoverPreferences(){
    if(onboardingBlocked()||!globalThis.CAEPortablePreferences||!providers.verified(state.scope)||state.currentContextPending||!state.directory||state.vaultPermission!=='granted'||!state.syncLoaded)return;
    const dir=state.directory,account=state.scope.accountId,display=state.scope.display;
    if(restoreLoading||restoreChecked?.dir===dir&&restoreChecked?.account===account||pendingRestore())return;
    if(state.sync?.startedAt||state.sync?.enabled||state.libraryJob?.enabled)return;
    const p=(async()=>{
      const saved=await deadline(CAEPortablePreferences.read(dir,account,display),'Saved preferences',10000);
      if(state.directory!==dir||!providers.verified(state.scope,account)||state.currentContextPending)return;
      const key='cae.preferences.confirmed.v2.'+account;
      const local=await chrome.storage.local.get(key);
      if(state.directory!==dir||!providers.verified(state.scope,account))return;
      restoreChecked={dir,account};
      if(local[key]||!saved.chat&&!saved.library&&!saved.export)return;
      restored={dir,account,saved};
      if(saved.chat){$('syncEnabled').checked=saved.chat.enabled;$('syncScope').value=saved.chat.scope;$('syncEnrollment').value=saved.chat.enrollment;$('syncSources').checked=saved.chat.sources;}
      if(saved.library){$('libraryMonitorOnStart').checked=saved.library.monitorOnStart||saved.library.enabled&&!saved.hasInventory;$('libraryMonitor').checked=saved.library.enabled&&saved.hasInventory;}
      $('restoreHint').textContent='Saved workspace settings restored. Confirm to activate monitoring in this browser. Stop other writers to the same Vault first.'+(saved.library?.enabled&&!saved.hasInventory?' Library monitoring requires a new baseline; the start-inventory monitoring choice is enabled.':'');
      $('restoreHint').classList.remove('hidden');updateSyncApply();refreshLibraryControls();
    })().catch(e=>log('WARNING: Saved preferences unavailable: '+e.message)).finally(()=>{if(restoreLoading===p)restoreLoading=null;});
    restoreLoading=p;return p;
  }
  async function persistPortable(patch){
    if(onboardingBlocked()||!globalThis.CAEPortablePreferences||!providers.verified(state.scope)||state.currentContextPending||!state.directory||state.vaultPermission!=='granted'||pendingRestore())return;
    const account=state.scope.accountId,dir=state.directory,display=state.scope.display;
    const saved=await CAEPortablePreferences.read(dir,account,display);
    if(!saved.chat&&!saved.hasInventory&&!state.sync?.startedAt)return;
    await CAEPortablePreferences.write(dir,account,display,patch);
  }
  function syncForm() {
    return {enabled:$('syncEnabled').checked,scope:$('syncScope').value,
      enrollment:$('syncEnrollment').value,sources:$('syncEnabled').checked&&$('syncSources').checked};
  }
  function syncSaved(c=state.sync) {
    return {enabled:!!c?.enabled,scope:c?.scope||'active',
      enrollment:c?.enrollment||'tracked',sources:!!c?.enabled&&!!c?.sources};
  }
  function isSyncDirty(c=state.sync) {
    if(!state.syncLoaded)return false;
    if(pendingRestore())return true;
    const desired=syncForm(), saved=syncSaved(c);
    if(desired.enabled!==saved.enabled)return true;
    if(!desired.enabled)return false;
    return desired.scope!==saved.scope||desired.enrollment!==saved.enrollment||desired.sources!==saved.sources;
  }
  function updateSyncApply() {
    const enabled=!!state.sync?.enabled;
    const editable=state.syncLoaded&&canEditSync(state.syncAccountId)&&!onboardingBlocked();
    const pending=pendingRestore();
    $('syncApply').textContent=pending?'Apply restored settings':SURFACE==='popup'?'Apply changes':enabled?'Apply changes':'Apply / enable';
    $('syncApply').classList.toggle('required-action',!!pending);
    $('syncApply').disabled=popupMonitoringApplying||applyingRestored||state.busy||!editable||!(isSyncDirty()||quickLibraryDirty())||(quickLibraryDirty()&&$('libraryMonitor').disabled);
    if(!pending)$('restoreHint').classList.add('hidden');
    $('syncPause').disabled=!editable||!enabled;
    for(const id of ['syncEnabled','syncScope','syncEnrollment'])
      $(id).disabled=popupMonitoringApplying||state.busy||!editable;
    // Project Sources are subordinate to chat/background monitoring, including
    // unsaved form changes and restored preferences.
    if(!$('syncEnabled').checked)$('syncSources').checked=false;
    $('syncSources').disabled=popupMonitoringApplying||state.busy||!editable||!$('syncEnabled').checked;
  }
  async function refreshSync(force=false) {
    const workspace=syncWorkspace();
    if(!workspace?.accountId){
      state.syncLoaded=false;
      $('syncStatus').textContent='Connect to a verified ChatGPT workspace first.';
      updateSyncApply();return;
    }
    const accountId=workspace.accountId;
    let c;try{c=await syncCommand('CAE_SYNC_STATUS',{accountId});}
    catch(e){if(syncWorkspace()?.accountId===accountId){state.syncLoaded=false;$('syncStatus').textContent='Monitoring status unavailable in this browser. Refresh connection status.';updateSyncApply();uiRefresh();}throw e;}
    if(syncWorkspace()?.accountId!==accountId)return; // Ignore replies from previous tabs/workspaces.
    const preserveEdits=!force&&!migrationHeld()&&state.syncAccountId===accountId&&isSyncDirty();
    state.sync=c;
    state.syncAccountId=accountId;
    state.syncLoaded=true;
    // Preserve unsaved changes even if focus moved off the select/checkbox.
    if(!preserveEdits&&!pendingRestore()){
      $('syncEnabled').checked=!!c.enabled;
      $('syncScope').value=c.scope||'active';
      $('syncEnrollment').value=c.enrollment||'tracked';
      $('syncSources').checked=!!c.enabled&&!!c.sources;
    }
    $('syncStatus').textContent=c.enabled
      ? `${c.status} · ${c.trackedChats||0} archived chats · ${c.queue||0} queued · ${(c.buffer?.pending||0)} buffered · ${(c.buffer?.conflicts||0)} conflicts\nVault: ${c.vaultName||'unknown'}${c.since?' · Since: '+new Date(c.since).toLocaleString():''}\n${c.message||''}`
      : (c.startedAt?'Paused. The original enrollment date is retained.':'Off in this browser. Enable in Settings; an existing verified Vault archive is sufficient.');
    if(c.enabled&&c.monitoring){const m=c.monitoring,fmt=t=>t?new Date(t).toLocaleString():'Not observed';
      $('syncStatus').textContent+='\nLast complete chat inventory: '+fmt(m.last_complete_chat_scan)+'\nNext inventory due: '+fmt(m.next_chat_scan)+' · '+m.inventory_status+'\nMissing candidates: '+m.missing_candidates+' · Checks 1/2/3: '+m.absence_counts.join('/');
      if(m.foreground)$('syncStatus').textContent+='\nLast visible workspace signal: '+fmt(m.foreground.last_signal)+'\nLast foreground probe: '+fmt(m.foreground.last_probe);}
    if(!canEditSync(accountId))
      $('syncStatus').textContent+='\nViewing '+workspace.display+' (status only). Activate its ChatGPT tab to change settings.';
    $('accessState').textContent=c.access
      ? `Last access check: writer ${c.access.worker}; holder ${c.access.offscreen}`+
        (c.access.retained?' (handle retained)':' (not retained)')
      : 'Permission checks run for enabled workspaces. No content is stored in the access log.';
    const sourceLines=(c.sourceOutcomes||[]).map(x=>'Source '+x.status+': '+x.name+(x.http_status?' (HTTP '+x.http_status+')':'')+(x.reason?' — '+x.reason:''));
    $('syncLog').textContent=[...(c.logs||[]).map(x=>`[${new Date(x.at).toLocaleTimeString()}] ${x.level}: ${x.message}`),...(sourceLines.length?['Recent Source outcomes:',...sourceLines]:[])].join('\n');
    $('syncLog').classList.toggle('hidden',!$('syncLog').textContent);
    updateSyncApply();uiRefresh();if(uiView==='export'&&state.mode==='all')renderChats();
    refreshVaultStatus().then(()=>discoverPreferences()).catch(()=>{});
  }
  async function applySync() {
    if(state.busy)throw new Error('Finish the current export first.');
    if(!providers.verified(state.scope)||state.currentContextPending)throw new Error('Connect to a verified workspace first.');
    if(!isSyncDirty())return;
    $('syncApply').disabled=true;
    const pending=pendingRestore()?restored:null;
    const binding={account:state.scope.accountId,dir:state.directory,tabId:state.tab?.id,display:state.scope.display};
    const libraryDesired=$('libraryMonitor').checked,monitorOnStart=$('libraryMonitorOnStart').checked;
    applyingRestored=!!pending;
    try{
      if(!$('syncEnabled').checked){await syncCommand('CAE_SYNC_PAUSE',{accountId:state.scope.accountId});}
      else{
        const dir=state.directory,scope={...state.scope},tabId=state.tab?.id,context=contextGeneration,settings=syncForm();
        if(!dir)throw new Error('Connect an existing Vault or choose a new one.');
        if(!(await ChatArchiveVault.hasPermission(dir,true)))throw new Error('Vault write permission is required.');
        if(context!==contextGeneration||!providers.verified(state.scope,scope.accountId)||state.tab?.id!==tabId||state.currentContextPending)throw Error('Workspace changed before enabling monitoring.');
        await ChatArchiveVault.rememberWorkspaceDirectory(scope.accountId,dir);
        await ChatArchiveVault.rememberDirectory(dir);
        if(context!==contextGeneration||!providers.verified(state.scope,scope.accountId)||state.currentContextPending)throw Error('Workspace changed before enabling monitoring.');
        await syncCommand('CAE_SYNC_ENABLE',{options:{accountId:scope.accountId,display:scope.display,
          tabId,scope:settings.scope,enrollment:settings.enrollment,sources:settings.sources}});
      }
      if(pending){
        if(!providers.verified(state.scope,binding.account)||state.directory!==binding.dir||state.currentContextPending)throw Error('Workspace changed during confirmation.');
        if(pending.saved.hasInventory){
          await ChatArchiveLibraryStore.bind(binding.account,binding.dir);
          await syncCommand('CAE_LIBRARY_JOB_RESTORE',{options:{accountId:binding.account,display:binding.display,tabId:binding.tabId,enabled:libraryDesired}});
        }
        if(pending.saved.export)await patchExportPreferences(pending.saved.export);
        prefs=U.preferences({...prefs,monitorOnStart});
        await chrome.storage.local.set({[U.KEY]:prefs,['cae.preferences.confirmed.v2.'+binding.account]:true});
        restored=null;
        await refreshLibraryState(true);
      }
      await refreshSync(true);
      await persistPortable({chat:syncSaved(),library:{enabled:!!state.libraryJob?.enabled,monitorOnStart:prefs.monitorOnStart},export:exportPrefs}).catch(e=>log('WARNING: Could not save portable settings: '+e.message));
    }finally{applyingRestored=false;updateSyncApply();}
  }
  let reviewedClaims=null,reviewedBinding=null;
  function resetClaimReview(){
    reviewedClaims=null;reviewedBinding=null;$('writerClaimsConfirmed').checked=false;
    $('writerClaimsConfirm').classList.add('hidden');$('clearWriterClaims').disabled=true;
  }
  function verifiedClaimDirectory(){
    if(!state.scope?.observed||state.currentContextPending||!state.directory||state.vaultPermission!=='granted')
      throw Error('Verify the Workspace and grant Vault access first.');
    return state.directory;
  }
  const traceSetting='cae.writer-diagnostics.enabled.v1';
  chrome.storage.local.get(traceSetting).then(x=>{$('writerTraceEnabled').checked=x[traceSetting]===true;}).catch(()=>{});
  $('writerTraceEnabled').addEventListener('change',async()=>{
    try{await chrome.storage.local.set({[traceSetting]:$('writerTraceEnabled').checked});status('Writer diagnostic preference saved.');}catch(e){fail(e);}
  });
  $('exportWriterClaimsDiagnostics').addEventListener('click',async()=>{
    try{const b=maintenanceBindingNow();const report=await deadline(ChatArchiveVault.writerDiagnostics(b.dir,b.account),'Writer Claims diagnostics',15000);maintenanceCheck(b);exportDiagnosticJson(report,'CAE-writer-claims');}catch(e){fail(e);}
  });
  $('reviewWriterClaims').addEventListener('click',async()=>{
    resetClaimReview();const button=$('reviewWriterClaims');button.disabled=true;
    try{
      const dir=verifiedClaimDirectory(),account=state.scope.accountId,context=contextGeneration;
      const rows=await deadline(ChatArchiveVault.inspectWriterClaims(dir,account),'Writer claim review',10000);
      if(state.directory!==dir||state.scope?.accountId!==account||context!==contextGeneration)throw Error('Workspace changed; review again.');
      reviewedClaims=rows;reviewedBinding={dir,account,context};
      $('writerClaimsStatus').textContent=rows.length?rows.length+' writer claim(s): '+ChatArchiveVault.writerClaimSummary(rows,account).map(r=>r.owner+' / '+r.workspace+' workspace / '+r.operation+' / '+(r.ageSeconds==null?'age unknown':r.ageSeconds+' s old')).join('; ')+'. Age does not prove a writer has stopped.':'No writer claims found for this workspace.';
      if(rows.length)$('writerClaimsConfirm').classList.remove('hidden');
    }catch(e){$('writerClaimsStatus').textContent=e.message;fail(e);}finally{button.disabled=false;}
  });
  $('writerClaimsConfirmed').addEventListener('change',()=>{$('clearWriterClaims').disabled=!reviewedClaims?.length||!$('writerClaimsConfirmed').checked;});
  $('clearWriterClaims').addEventListener('click',async()=>{
    const rows=reviewedClaims,binding=reviewedBinding,confirmed=$('writerClaimsConfirmed').checked;resetClaimReview();
    try{
      const dir=verifiedClaimDirectory();
      if(!binding||dir!==binding.dir||state.scope.accountId!==binding.account||contextGeneration!==binding.context)throw Error('Workspace changed; review again.');
      // Do not race a timeout against deletion; wait for the actual result.
      const count=await ChatArchiveVault.clearWriterClaims(dir,rows,confirmed,binding.account);
      $('writerClaimsStatus').textContent=count+' reviewed writer claim(s) removed. No archive indexes were deleted.';
      await syncCommand('CAE_SYNC_WAKE',{accountId:binding.account}).catch(()=>{});
      await syncCommand('CAE_MANUAL_WAKE',{accountId:binding.account}).catch(()=>{});
      await syncCommand('CAE_TRASH_WAKE',{accountId:binding.account}).catch(()=>{});
      status('Writer claims cleared. Monitoring and queued jobs can retry.');
    }catch(e){$('writerClaimsStatus').textContent=e.message;fail(e);}
  });
  let integrityReport=null,integrityBinding=null,integrityScan=null;
  function integrityCurrent(b){return b&&state.directory===b.dir&&state.scope?.accountId===b.account&&
    contextGeneration===b.context&&!state.currentContextPending&&providers.verified(state.scope);}
  function exportDiagnosticJson(value,base){
    downloadBlob(new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}),base+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json');
    status('Diagnostic download started. Verify the file in browser Downloads.');
  }
  // Bind the in-memory review to the same physical handle, account and
  // navigation generation. The writer also re-derives the plan under its
  // shared barrier before performing any mutation.
  let reconciliation=null,reconciliationBusy=false;
  // A new IndexedDB read can return a different handle for the SAME Vault.
  // Rebind a reviewed snapshot only after proving the physical directory and
  // account. Never change the exact handle of an acquired writer guard.
  function requireReviewedComparison(r){
    if(!r||r!==reconciliation)throw Error('Review provider inventory first.');
    if(state.currentContextPending||!providers.verified(state.scope,r.b.account)||state.scope?.accountId!==r.b.account)
      throw Error('Return to the reviewed Workspace, or review the current Workspace again.');
  }
  async function bindReconciliation(r){
    requireReviewedComparison(r);
    const b=maintenanceBindingNow();
    if(b.dir!==r.b.dir)await ChatArchiveVault.verifySameDirectory(r.b.dir,b.dir);
    maintenanceCheck(b);requireReviewedComparison(r);
    if(state.busy||manualSubmitting||manualJob?.active||onboardingBlocked()||maintenanceBusy)
      throw Error('Finish the active export, migration or maintenance operation first.');
    const reg=await ChatArchiveVault.registeredWorkspace(b.dir,b.account);
    maintenanceCheck(b);requireReviewedComparison(r);
    if(!reg||reg.prefix!==r.report.workspace_prefix)throw Error('Workspace registration changed. Review provider inventory again.');
    return b;
  }
  function reconciliationControls(){
    const r=reconciliation;
    $('reviewReconciliation').disabled=reconciliationBusy;
    $('refreshReviewedChats').disabled=reconciliationBusy||!r?.items.length;
    $('downloadReconciliation').disabled=!r;
    if($('moveConfirmedChats'))$('moveConfirmedChats').disabled=reconciliationBusy||!r?.report.inventory_complete||
      !r.candidates.some(x=>x.box.checked&&!x.resolved);
    for(const c of r?.candidates||[])c.box.disabled=reconciliationBusy||!!c.resolved;
  }
  function reconciliationError(line,error){
    line.textContent=error?.message||String(error);
    fail(error);
  }
  function inventoryIsFresh(account,started){
    if(state.listSource!=='live_api'||state.listLoadedAt<started||state.listAccountId!==account)
      throw Error('A fresh provider list is required. Review again when connected.');
  }
  $('reviewReconciliation')?.addEventListener('click',async()=>{
    if(reconciliationBusy)return;
    reconciliation=null;reconciliationBusy=true;
    $('trashCandidates')?.replaceChildren();
    $('trashStatus').textContent='';
    reconciliationControls();
    const line=$('reconciliationStatus');
    try{
      const b=maintenanceBindingNow();
      if(state.busy||manualSubmitting||manualJob?.active||onboardingBlocked()||maintenanceBusy)
        throw Error('Finish the current operation or migration first.');
      line.textContent='Reviewing provider inventory and saved chat index…';
      const before=Date.now();await ensureListLoaded(true);maintenanceCheck(b);
      inventoryIsFresh(b.account,before);
      await refreshChatVault(true);maintenanceCheck(b);
      const e=state.chatVaultEvidence;
      if(!e||e.context!==b.context||e.dir!==b.dir||e.value.account_id!==b.account)throw Error('The saved chat index could not be verified.');
      const ids=new Map(state.chats.map(c=>[c.id,c])),rows=[];
      for(const [id,r] of Object.entries(e.value.records)){
        if(!r){rows.push({id,state:'invalid_index'});continue;}
        const live=ids.get(id);
        rows.push({id,title:r.title,path:r.path,state:live?(live.archived?'archived':'active'):r.deleted?'deleted':'not_listed',vault:live?chatArchiveStatus(live):'retained'});
      }
      const items=state.chats.filter(c=>e.value.records[c.id]).map(c=>({...c}));
      const report={schema:'cae.reconciliation.v1',account_id:b.account,workspace_prefix:e.value.prefix,observed_at:new Date().toISOString(),
        inventory_complete:state.listComplete===true,warnings:state.warnings||[],rows,
        unsaved:state.chats.filter(c=>!Object.hasOwn(e.value.records,c.id)).map(c=>({id:c.id,title:c.title,archived:c.archived===true}))};
      reconciliation={b,items,report,candidates:[]};
      const target=$('trashCandidates');
      if(target&&report.inventory_complete){
        for(const row of rows.filter(x=>x.state==='not_listed')){
          const label=document.createElement('label'),box=document.createElement('input'),caption=document.createElement('span');
          label.className='inline-option';box.type='checkbox';caption.textContent='I verified deletion in ChatGPT: '+row.title+' ['+row.id.slice(0,8)+']';
          label.append(box,caption);target.append(label);
          reconciliation.candidates.push({id:row.id,record:{...e.value.records[row.id]},box,caption,resolved:false});
          box.addEventListener('change',reconciliationControls);
        }
      }
      const missing=rows.filter(r=>r.state==='not_listed').length;
      line.textContent=items.length+' indexed chats available for recheck; '+missing+' retained, not listed; '+report.unsaved.length+' unsaved provider chats. '+(report.inventory_complete?'Inventory complete.':'Inventory incomplete; absence cannot be evaluated.');
    }catch(e){reconciliationError(line,e);}
    finally{reconciliationBusy=false;reconciliationControls();}
  });
  $('refreshReviewedChats')?.addEventListener('click',async()=>{
    if(reconciliationBusy)return;
    const r=reconciliation,line=$('reconciliationStatus');
    reconciliationBusy=true;reconciliationControls();
    try{
      const b=await bindReconciliation(r);
      if(!r.items.length)throw Error('No indexed chats are available for recheck.');
      line.textContent='Accepting a recheck of '+r.items.length+' saved chats…';
      const job=await exportChats(r.items,{destination:'vault',mode:'all',forceRefresh:true,selectionCount:r.items.length,reviewBinding:b});
      if(!job)throw Error('Recheck was not accepted. Check the current export status and retry.');
      r.report.recheck_job_id=job.id;
      line.textContent='Recheck accepted for '+r.items.length+' saved chats. See Monitor for progress. Export comparison remains available.';
    }catch(e){reconciliationError(line,e);}
    finally{reconciliationBusy=false;reconciliationControls();}
  });
  $('moveConfirmedChats')?.addEventListener('click',async()=>{
    if(reconciliationBusy)return;
    const r=reconciliation,line=$('trashStatus'),V=ChatArchiveVault,results=[];
    let selected=[],error=null;
    reconciliationBusy=true;reconciliationControls();
    try{
      const b=await bindReconciliation(r);
      if(!r.report.inventory_complete)throw Error('Review a complete provider inventory before moving any chat.');
      selected=r.candidates.filter(x=>x.box.checked&&!x.resolved);
      if(!selected.length)throw Error('Confirm the deleted chats first.');
      line.textContent='Rechecking provider inventory before moving '+selected.length+' confirmed chat(s)…';
      const before=Date.now();await ensureListLoaded(true);maintenanceCheck(b);
      inventoryIsFresh(b.account,before);
      if(!state.listComplete)throw Error('Fresh complete provider inventory required. Nothing moved.');
      for(const row of selected){
        maintenanceCheck(b);requireReviewedComparison(r);
        const resolveRow=(message)=>{row.resolved=true;row.box.checked=false;row.caption.textContent+=' — '+message;};
        if(state.chats.some(c=>c.id===row.id)){results.push({id:row.id,state:'listed_again'});resolveRow('Listed again; retained');continue;}
        line.textContent='Checking and moving chat '+(results.length+1)+' of '+selected.length+'…';
        const response=await call('CAE_CONVERSATION_LIFECYCLE',{chatId:row.id,expectedAccountId:b.account});
        maintenanceCheck(b);
        if(response?.id!==row.id)throw Error('Provider did not verify the requested conversation ID. Nothing further moved.');
        if(!['deleted','unavailable'].includes(response.state)){
          results.push({id:row.id,state:'provider_available',observation:response});resolveRow('Still available; retained');continue;
        }
        const at=new Date().toISOString(),unlock=await V.acquireLock(true);
        if(!unlock)throw Error('Vault busy; retry after writers release.');
        let release;
        try{
          maintenanceCheck(b);release=await V.acquireVaultGuard(b.dir,unlock,{workspaceId:b.account,operation:'manual_export'});
          maintenanceCheck(b);const reg=await V.registeredWorkspace(b.dir,b.account);
          if(reg?.prefix!==r.report.workspace_prefix)throw Error('Vault registration changed; review again.');
          const store=await V.openStore(b.dir,{requireGuard:true});
          await store.useWorkspace(reg.prefix,b.account);maintenanceCheck(b);
          const outcome=await store.trashChat(row.id,row.record,{at,evidence:response.state==='deleted'?'provider_flag':'user_confirmed'});
          results.push({id:row.id,observation:response,outcome});
          if(['saved','recovered'].includes(outcome?.status))resolveRow('Moved to Trash');
          else row.caption.textContent+=' — '+(outcome?.reason||'Not moved; review the comparison');
        }finally{try{await release?.();}finally{await unlock();}}
      }
    }catch(e){error=e;fail(e);}
    finally{
      if(r){
        const moved=results.filter(x=>['saved','recovered'].includes(x.outcome?.status)).length;
        if(selected.length||results.length){
          r.report.trash_attempts=(r.report.trash_attempts||[]).concat({at:new Date().toISOString(),selected_ids:selected.map(x=>x.id),results,error:error?.message||null});
          r.report.trash_results=results;
        }
        line.textContent=(selected.length?moved+' of '+selected.length+' confirmed chat(s) moved to Trash. ':'')+
          (error?error.message+' Unprocessed selections retained.':results.some(x=>!['saved','recovered'].includes(x.outcome?.status))?'Review remaining or retained records.':'All selected records processed.');
      }else if(error)line.textContent=error.message;
      // Do not discard failed or unprocessed confirmations. A subsequent
      // attempt must verify current provider state and the original index.
      try{await refreshChatVault(true);renderChats();}catch(e){log('WARNING: Vault status refresh: '+e.message);}
      reconciliationBusy=false;reconciliationControls();
    }
  });
  $('downloadReconciliation')?.addEventListener('click',()=>{
    try{
      // This is the explicitly reviewed, dated report, not a fresh disk
      // read or write. Do not require the old FileSystemHandle object.
      requireReviewedComparison(reconciliation);
      exportDiagnosticJson(reconciliation.report,'CAE-reconciliation');
    }catch(e){reconciliationError($('reconciliationStatus'),e);}
  });
  $('downloadLibraryDiagnostics')?.addEventListener('click',async()=>{
    try{
      const b=maintenanceBindingNow();await refreshLibraryState(true);maintenanceCheck(b);
      const j=state.libraryJob;
      if(!j)throw Error('No Library job state is available.');
      exportDiagnosticJson({schema:'cae.library-diagnostics.v1',account_id:b.account,job:j.job||null,report:j.report||null,
        baseline_at:j.baseline_at||null,enabled:!!j.enabled},'CAE-library-job');
    }catch(e){fail(e);}
  });
  let retirementReview=null,retirementBinding=null,retirementBusy=false;
  $('reviewLegacyRetirement')?.addEventListener('click',async()=>{
    if(retirementBusy)return;
    retirementBusy=true;retirementReview=null;retirementBinding=null;
    const button=$('reviewLegacyRetirement'),line=$('legacyRetirementStatus');
    button.disabled=true;$('downloadLegacyRetirement').disabled=true;$('legacyRetirementProgress').classList.remove('hidden');
    try{
      const b=maintenanceBindingNow();
      if(state.busy||manualSubmitting||manualJob?.active||onboardingBlocked()||maintenanceBusy)throw Error('Finish the current operation before reviewing legacy copies.');
      line.textContent='Reviewing legacy files and their v2 counterparts…';
      const report=await globalThis.CAELegacyRetirement.review(b.dir,b.account,{check:()=>maintenanceCheck(b),progress:m=>line.textContent=m});
      maintenanceCheck(b);retirementReview=report;retirementBinding=b;
      const c=report.counts;
      line.textContent=c.files+' legacy files; '+c.identical_files+' verified identical copies ('+(c.identical_bytes/1048576).toFixed(1)+' MiB); '+c.retained_files+' retained; '+c.missing_indexed+' indexed paths missing. No files removed. Export the review for exact paths and blockers.';
      $('downloadLegacyRetirement').disabled=false;
    }catch(e){line.textContent=e.message;fail(e);}
    finally{retirementBusy=false;button.disabled=false;$('legacyRetirementProgress').classList.add('hidden');}
  });
  $('downloadLegacyRetirement')?.addEventListener('click',()=>{
    try{if(!retirementReview||!integrityCurrent(retirementBinding))throw Error('Workspace or Vault changed; review again.');
      exportDiagnosticJson(retirementReview,'CAE-legacy-retirement-review');}
    catch(e){fail(e);}
  });
  let maintenancePlan=null,maintenanceBinding=null,maintenanceReport=null,maintenanceBusy=false,maintenanceClaimReview=null;
  function resetMaintenanceReview(){
    maintenancePlan=null;maintenanceBinding=null;maintenanceReport=null;
    for(const id of ['downloadMaintenancePlan','downloadMaintenanceReport','applyMaintenance','maintenanceConfirmed'])
      if($(id))$(id).disabled=true;
    if($('maintenanceConfirmed'))$('maintenanceConfirmed').checked=false;
  }
  function maintenanceCurrent(){
    return maintenancePlan&&integrityCurrent(maintenanceBinding)&&!maintenanceBusy&&
      (maintenancePlan.counts.repairs||maintenancePlan.counts.finalizations||maintenancePlan.counts.compact);
  }
  function maintenanceBindingNow(){
    const dir=verifiedClaimDirectory(),b={dir,account:state.scope.accountId,context:contextGeneration};
    if(!integrityCurrent(b))throw Error('Verify the current Workspace first.');
    return b;
  }
  function maintenanceCheck(b){
    if(!integrityCurrent(b))throw Error('Workspace or Vault changed. Review again.');
  }
  function maintenanceActions(busy){
    maintenanceBusy=busy;
    $('reviewMaintenance').disabled=busy;
    $('reviewMaintenanceClaims').disabled=busy;
    $('applyMaintenance').disabled=!maintenanceCurrent()||!$('maintenanceConfirmed').checked;
    $('clearMaintenanceClaims').disabled=busy||!maintenanceClaimReview||!$('maintenanceClaimsConfirmed').checked;
  }
  $('reviewMaintenance')?.addEventListener('click',async()=>{
    if(maintenanceBusy)return;
    resetMaintenanceReview();maintenanceActions(true);
    const line=$('maintenanceStatus');
    try{
      const b=maintenanceBindingNow();line.textContent='Reviewing v2 files and SHA-256 evidence…';
      const plan=await ChatArchiveVaultMaintenance.build(b.dir,b.account,{
        check:()=>maintenanceCheck(b),progress:m=>{line.textContent=m;}});
      maintenanceCheck(b);maintenancePlan=plan;maintenanceBinding=b;
      const c=plan.counts;
      line.textContent=c.files+' archive files; '+c.receipts+' transaction receipts ('+c.packed_receipts+' packed); '+
        c.repairs+' control replacements, '+c.finalizations+' interrupted repairs to finalize, '+c.compact+
        ' redundant receipts to pack, '+c.unresolved+' unresolved findings. No files modified. '+
        (c.unresolved?'Export the plan to review unresolved evidence. ':'')+
        (c.repairs?'Repair and verify before reviewing compaction.':'');
      $('downloadMaintenancePlan').disabled=false;
      $('maintenanceConfirmed').disabled=!(c.repairs||c.finalizations||c.compact);
    }catch(e){line.textContent=e.message;fail(e);}finally{maintenanceActions(false);}
  });
  $('maintenanceConfirmed')?.addEventListener('change',()=>maintenanceActions(false));
  $('downloadMaintenancePlan')?.addEventListener('click',()=>{
    if(maintenancePlan&&integrityCurrent(maintenanceBinding))
      exportDiagnosticJson(ChatArchiveVaultMaintenance.summary(maintenancePlan),'CAE-vault-maintenance-plan');
    else{resetMaintenanceReview();status('Workspace changed; review again.');}
  });
  $('applyMaintenance')?.addEventListener('click',async()=>{
    if(!maintenanceCurrent()||!$('maintenanceConfirmed').checked)return;
    const plan=maintenancePlan,b=maintenanceBinding,line=$('maintenanceStatus');
    maintenanceActions(true);$('maintenanceConfirmed').disabled=true;
    try{
      maintenanceCheck(b);line.textContent='Acquiring exclusive Vault maintenance barrier…';
      const result=await ChatArchiveVaultMaintenance.run(b.dir,b.account,plan,{
        check:()=>maintenanceCheck(b),progress:m=>{line.textContent=m;}});
      resetMaintenanceReview();maintenanceReport=result;maintenanceBinding=b;
      $('downloadMaintenanceReport').disabled=false;
      line.textContent=(result.complete?'Maintenance verified.':'Maintenance incomplete; review remaining evidence.')+
        ' '+result.repairs.length+' controls repaired, '+result.finalized.length+' interrupted receipts finalized, '+
        result.packs.reduce((n,x)=>n+x.removed,0)+' redundant receipts packed. '+(result.error||'')+
        ' Report: '+result.report;
      await syncCommand('CAE_SYNC_WAKE',{accountId:b.account}).catch(()=>{});
      await syncCommand('CAE_MANUAL_WAKE',{accountId:b.account}).catch(()=>{});
      // No preference changes: previously enabled monitors remain enabled.
    }catch(e){line.textContent=e.message;resetMaintenanceReview();fail(e);}
    finally{maintenanceActions(false);}
  });
  $('downloadMaintenanceReport')?.addEventListener('click',()=>{
    if(maintenanceReport&&integrityCurrent(maintenanceBinding))exportDiagnosticJson(maintenanceReport,'CAE-vault-maintenance-report');
    else status('Workspace changed; review again.');
  });
  $('reviewMaintenanceClaims')?.addEventListener('click',async()=>{
    if(maintenanceBusy)return;
    maintenanceClaimReview=null;$('maintenanceClaimsConfirmed').checked=false;$('maintenanceClaimsConfirmed').disabled=true;
    maintenanceActions(true);const line=$('maintenanceClaimsStatus');
    try{
      const b=maintenanceBindingNow(),rows=await ChatArchiveVault.inspectMaintenanceClaims(b.dir);
      maintenanceCheck(b);
      if(rows.length){maintenanceClaimReview={b,rows};$('maintenanceClaimsConfirmed').disabled=false;}
      line.textContent=rows.length?rows.length+' maintenance lock(s). Age does not prove a process has stopped.':'No maintenance locks found.';
    }catch(e){line.textContent=e.message;fail(e);}finally{maintenanceActions(false);}
  });
  $('maintenanceClaimsConfirmed')?.addEventListener('change',()=>maintenanceActions(false));
  $('clearMaintenanceClaims')?.addEventListener('click',async()=>{
    if(maintenanceBusy||!maintenanceClaimReview||!$('maintenanceClaimsConfirmed').checked)return;
    const {b,rows}=maintenanceClaimReview,line=$('maintenanceClaimsStatus');
    maintenanceClaimReview=null;$('maintenanceClaimsConfirmed').checked=false;$('maintenanceClaimsConfirmed').disabled=true;
    maintenanceActions(true);
    try{
      maintenanceCheck(b);const count=await ChatArchiveVault.clearMaintenanceClaims(b.dir,rows,true);
      line.textContent=count+' reviewed lock(s) cleared. Review maintenance again before any repair.';
      resetMaintenanceReview();
      await syncCommand('CAE_SYNC_WAKE',{accountId:b.account}).catch(()=>{});
      await syncCommand('CAE_MANUAL_WAKE',{accountId:b.account}).catch(()=>{});
    }catch(e){line.textContent=e.message;fail(e);}finally{maintenanceActions(false);}
  });
  $('scanVaultIntegrity')?.addEventListener('click',async()=>{
    if(integrityScan)return;
    const button=$('scanVaultIntegrity'),cancel=$('cancelVaultIntegrity'),download=$('downloadVaultIntegrity'),line=$('integrityStatus');
    integrityReport=null;integrityBinding=null;download.disabled=true;button.disabled=true;cancel.classList.remove('hidden');
    const token={cancelled:false};integrityScan=token;
    try{
      const dir=verifiedClaimDirectory(),account=state.scope.accountId,context=contextGeneration,b={dir,account,context};
      if(!integrityCurrent(b))throw Error('Verify the current Workspace first.');
      const check=()=>{if(token.cancelled)throw Error('Integrity scan cancelled. No files modified.');if(!integrityCurrent(b))throw Error('Workspace changed; scan again.');};
      const full=$('integrityFull').checked;
      line.textContent=full?'Scanning and hashing indexed files…':'Scanning file names and sizes…';
      const report=await ChatArchiveVaultIntegrity.scan(dir,{accountId:account,display:state.scope.display,
        preferredPrefix:ChatArchivePaths.createLayout(state.scope.display).prefix,full,check,progress:message=>{line.textContent=message;}});
      check();integrityReport=report;integrityBinding=b;
      const c=report.counts,flags=Object.values(report.issue_counts).reduce((n,x)=>n+x,0);
      line.textContent=(report.complete?'Scan finished':'Incomplete scan')+(report.provisional?' (provisional: writers, changed indexes or incomplete evidence)':'')+
        ': '+c.chat_files+' chat files; '+c.indexed_chats+' indexed chats; '+c.missing+' missing indexed files; '+c.misplaced_chats+' misplaced chats; '+c.duplicate_chats+' duplicate chat IDs; '+c.split_projects+' split projects; '+flags+' findings. '+(full?c.hash_verified+' hashes verified.':'Hashes not checked.');
      download.disabled=false;
    }catch(e){line.textContent=String(e.message||e);if(!token.cancelled)fail(e);}
    finally{integrityScan=null;button.disabled=false;cancel.classList.add('hidden');}
  });
  $('cancelVaultIntegrity')?.addEventListener('click',()=>{if(integrityScan)integrityScan.cancelled=true;});
  $('downloadVaultIntegrity')?.addEventListener('click',()=>{
    if(!integrityReport||!integrityCurrent(integrityBinding)){integrityReport=null;integrityBinding=null;$('downloadVaultIntegrity').disabled=true;status('Workspace changed; scan again.');return;}
    exportDiagnosticJson(integrityReport,'CAE-vault-integrity');
  });
  $('downloadManualAudit')?.addEventListener('click',async()=>{
    const button=$('downloadManualAudit');button.disabled=true;
    try{
      const scope=state.scope,account=scope?.accountId,context=contextGeneration;
      if(!providers.verified(scope)||state.currentContextPending)throw Error('Verify the current Workspace first.');
      const jobs=(await ChatArchiveManualStore.list()).filter(j=>j.account===account).sort((x,y)=>String(y.created_at).localeCompare(String(x.created_at))).map(j=>({
        operation_id:j.id,mode:j.mode,destination:j.destination,status:j.status,created_at:j.created_at,finished_at:j.finished_at||null,
        workspace_prefix:j.prefix,total_chats:j.total_chats??j.items?.length??0,chats_done:j.chat_index,counts:j.counts,
        selected_ids:j.audit?.selected_ids||j.items?.map(x=>x.id)||[],audit:j.audit||null,
        detail_available:!!j.audit,delivery:j.delivery_outcome||null
      }));
      if(context!==contextGeneration||state.scope?.accountId!==account||state.currentContextPending||!providers.verified(state.scope))throw Error('Workspace changed; export diagnostics again.');
      exportDiagnosticJson({schema:'cae.manual-job-diagnostics.v1',account_id:account,extension_version:chrome.runtime.getManifest().version,
        retained_jobs:jobs.length,exported_at:new Date().toISOString(),jobs},'CAE-manual-job-diagnostics');
    }catch(e){fail(e);}finally{button.disabled=false;}
  });
  $('reconcileWriterReceipts')?.addEventListener('click',async()=>{
    const button=$('reconcileWriterReceipts');button.disabled=true;let unlock,release;
    try{
      const dir=verifiedClaimDirectory(),account=state.scope.accountId,b={dir,account,context:contextGeneration};
      maintenanceCheck(b);unlock=await ChatArchiveVault.acquireLock(true);if(!unlock)throw Error('Writer busy; review receipts later.');
      release=await ChatArchiveVault.acquireVaultGuard(dir,unlock,{workspaceId:account,operation:'manual_export',trigger:'recovery'});maintenanceCheck(b);
      const reg=await ChatArchiveVault.registeredWorkspace(dir,account);if(!reg)throw Error('Registered Workspace required.');
      const v=await ChatArchiveVault.openStore(dir,{requireGuard:true});await v.useWorkspace(reg.prefix,account);maintenanceCheck(b);
      const result=await v.reconcileVerifiedReceipts();maintenanceCheck(b);
      status('Reconciled '+result.reconciled.length+' of '+result.unresolved_before+' unresolved receipts; uncertain records retained. No payload removed.');
    }catch(e){fail(e);}finally{try{await release?.();}catch(e){fail(e);}finally{await unlock?.();button.disabled=false;}}
  });
  $('exportWriterTransactions')?.addEventListener('click',async()=>{
    const button=$('exportWriterTransactions'),line=$('writerTransactionsStatus');button.disabled=true;
    try{
      const dir=verifiedClaimDirectory(),account=state.scope.accountId,context=contextGeneration,b={dir,account,context};
      const check=()=>{if(!integrityCurrent(b))throw Error('Workspace changed; export again.');};
      check();line.textContent='Reading transaction receipts…';
      const report=await ChatArchiveVault.inspectTransactions(dir,account,{check});check();
      const rows=await ChatArchiveVault.inspectWriterClaims(dir);check();
      report.writer_claims=ChatArchiveVault.writerClaimSummary(rows,account);
      if(ChatArchiveVault.writerDiagnostics){try{report.writer_diagnostics=await ChatArchiveVault.writerDiagnostics(dir,account);}catch{report.writer_diagnostics={status:'unavailable'};}check();}
      report.extension_version=chrome.runtime.getManifest().version;
      const [sync,library]=await Promise.allSettled([syncCommand('CAE_SYNC_STATUS',{accountId:account}),syncCommand('CAE_LIBRARY_JOB_STATUS',{accountId:account,withCatalog:false})]);check();
      const c=sync.status==='fulfilled'?sync.value:null,l=library.status==='fulfilled'?library.value:null;
      report.monitoring={chat:c?{enabled:c.enabled,scope:c.scope||null,status:c.status,queue:c.queue||0,tracked:c.trackedChats||0,last_run:c.lastRun||null,next_attempt:c.nextAttempt||null,...c.monitoring}:{status:'unavailable'},
        library:l?{enabled:l.enabled,last_poll_at:l.last_poll_at,next_poll_at:l.next_poll_at,job_status:l.job?.status||null,job_phase:l.job?.phase||null,job_started_at:l.job?.started_at||null,job_finished_at:l.job?.finished_at||null,nodes:l.job?.nodes||0,images:l.job?.images||0,checked:l.job?.checked||0,total_details:l.job?.total_details||0,lifecycle_events:(l.events||[]).filter(x=>/^Resource lifecycle |^Recovered interrupted resource move:/.test(x.text||'')).slice(-40)}:{status:library.status==='fulfilled'?'not_configured':'unavailable'}};
      line.textContent=(report.complete?'Read complete':'Incomplete report')+': '+report.counts.committed+' committed, '+report.counts.aborted+' aborted, '+report.counts.unresolved+' unresolved, '+report.counts.invalid+' invalid. '+(rows.length?'Writer active or claim remains; pause and rescan.':'No writer claims observed.');
      exportDiagnosticJson(report,'CAE-writer-transactions');
    }catch(e){line.textContent=e.message||String(e);fail(e);}finally{button.disabled=false;}
  });
  const MF=globalThis.CAEMigrationFlow;
  let legacyPlan=null,legacyBinding=null,legacyReview=null,legacyPreparing=false,legacyPrepared=false,
      legacyProgressId=null,legacyIntent=null,legacyReviewLive=true;
  function migrationJob(){
    const j=manualJob,o=onboardingCurrent();
    if(!j||j.mode!=='migration'||j.accountId!==state.scope?.accountId)return null;
    return j.active||j.id===legacyProgressId||j.id===o?.jobId&&['completed','completed_with_warnings'].includes(j.status)?j:null;
  }
  function legacyStage(){
    const o=onboardingCurrent(),bound=!!legacyPlan&&integrityCurrent(legacyBinding)&&state.tab?.id===legacyBinding.tabId;
    return MF.stage({verified:!!o,reviewAllowed:!!onboardingUI().review,
      otherJob:!!manualJob?.active&&!migrationJob(),submitting:manualSubmitting,reviewing:!!legacyReview,
      preparing:legacyPreparing,plan:legacyPlan,bound,confirmed:!!$('legacyImportConfirmed')?.checked,
      prepared:legacyPrepared,sessionReady:!!o?.session&&o.phase==='review',job:migrationJob()});
  }
  function legacyReady(){return legacyStage()==='ready'&&!manualSubmitting;}
  function setLegacyVisible(id,visible){$(id)?.classList.toggle('hidden',!visible);}
  function resetLegacyPlan(){
    legacyPlan=null;legacyBinding=null;legacyPrepared=false;legacyReviewLive=true;
    $('legacyImportConfirmed').checked=false;$('migrationPrepareStatus').textContent='';
    $('migrationTechnical').textContent='';$('legacyImportStatus').textContent='Review the existing archive. No archive files will be written or removed.';
  }
  function refreshLegacyButtons(){
    if(!$('migrationWizard'))return;
    const o=onboardingCurrent(),bound=!!legacyPlan&&integrityCurrent(legacyBinding)&&state.tab?.id===legacyBinding.tabId,stage=legacyStage(),j=migrationJob();
    const previousStage=$('migrationWizard').dataset.stage;
    $('migrationWizard').dataset.stage=stage;
    if(j?.active)legacyProgressId=j.id;
    const review=!['importing','complete'].includes(stage);
    const confirmation=['confirm','preparing','ready','submitting'].includes(stage);
    const job=['importing','complete','interrupted'].includes(stage)&&!!j;
    $('migrationStepTitle').textContent=({
      waiting:'1 of 3 · Verify Workspace and Vault',review:'1 of 3 · Review legacy archive',reviewing:'1 of 3 · Reviewing legacy archive',
      blocked:'1 of 3 · Review needs attention',confirm:'2 of 3 · Confirm and pause writers',preparing:'2 of 3 · Pausing local writers',
      ready:'3 of 3 · Import reviewed records',submitting:'3 of 3 · Accepting import',importing:'3 of 3 · Import in progress',
      complete:'Migration finished',interrupted:'Import stopped · review again'
    })[stage];
    $('migrationContext').textContent=o?((state.scope?.display||'Verified Workspace')+' · Vault: '+state.directory.name):'Verify the current Workspace and reconnect its Vault first.';
    setLegacyVisible('migrationReviewStep',review);
    setLegacyVisible('reviewLegacyImport',['review','reviewing','blocked','interrupted','waiting'].includes(stage));
    $('reviewLegacyImport').disabled=!o||!onboardingUI().review||stage==='reviewing'||stage==='waiting'||!!manualJob?.active||manualSubmitting||legacyPreparing;
    $('reviewLegacyImport').textContent=stage==='reviewing'?'Reviewing…':stage==='blocked'||stage==='interrupted'?'Review again':'Review legacy archive';
    setLegacyVisible('cancelLegacyReview',stage==='reviewing');
    setLegacyVisible('migrationConfirmStep',confirmation);
    $('legacyImportConfirmed').disabled=!bound||stage!=='confirm';
    $('legacyConfirmLabel').classList.toggle('awaiting',stage==='confirm');
    setLegacyVisible('migrationImportStep',['ready','submitting'].includes(stage));
    $('startLegacyImport').disabled=!legacyReady();
    $('startLegacyImport').textContent=stage==='submitting'?'Accepting import…':'Import reviewed records';
    setLegacyVisible('migrationDetails',bound&&!job);
    $('downloadLegacyPlan').disabled=!bound;
    $('migrationReviewAgain').disabled=!!legacyReview||legacyPreparing||manualSubmitting||!!manualJob?.active;
    setLegacyVisible('migrationJobStep',job);
    if(stage==='waiting'&&!legacyReview&&!legacyPreparing){
      $('legacyImportStatus').textContent=manualJob?.active?'Finish the active export first.':o&&!onboardingUI().review?'No verified legacy archive for this Workspace.':'Reconnect the original Vault and verify the Workspace.';
    }else if(stage==='review'&&!legacyReview&&!legacyPreparing){
      if(legacyPlan&&!bound)$('legacyImportStatus').textContent='Workspace or Vault changed. Review again.';
      else if(previousStage==='waiting')$('legacyImportStatus').textContent='Review the existing archive. No archive files will be written or removed.';
    }
    if(job){
      const m=j.migration||{},complete=stage==='complete',restored=!!o&&!o.session&&['completed','fresh'].includes(o.state);
      $('migrationJobStatus').textContent=(j.message||j.status)+
        ' Records: '+(m.done||0)+'/'+(m.total||0)+'. Originals copied: '+(m.counts?.copied_original||0)+'.'+
        (m.reportPath?' Report: '+m.reportPath:'');
      $('migrationProgress').max=Math.max(1,m.total||0);$('migrationProgress').value=m.done||0;
      $('migrationJobHint').textContent=complete?(!restored?'Import finished. Checking previous monitoring settings; restore them if they remain paused.':
        j.status==='completed_with_warnings'?'Import finished with warnings. All v1 files remain. Review the report; create a Library inventory if no verified catalog was imported.':'Import finished. Previous monitoring settings restored; all v1 files remain.'):
        stage==='interrupted'?'All v1 files remain. Review again to resume the migration safely.':
        'You may close this panel. Pending chat refreshes need a ChatGPT tab in the same Workspace.';
      setLegacyVisible('migrationStop',!!j.active);$('migrationStop').disabled=!!j.cancelRequested;
      setLegacyVisible('migrationRetry',!!j.active&&['storage_error','error'].includes(j.status));
      setLegacyVisible('migrationRestore',complete&&!!o?.session);
      $('migrationRestore').disabled=!!j.active||legacyPreparing;
      setLegacyVisible('migrationDone',complete&&restored);
    }
    maybeStartLegacyIntent();
  }
  function maybeStartLegacyIntent(){
    if(!legacyIntent||uiView!=='migration')return;
    if(Date.now()-legacyIntent.at>5*60_000){legacyIntent=null;return;}
    const o=onboardingCurrent();if(!o)return;
    const intent=legacyIntent;legacyIntent=null;
    if(intent.account!==state.scope?.accountId){$('legacyImportStatus').textContent='Workspace changed. Review this Workspace explicitly.';return;}
    const job=migrationJob();
    if(intent.review&&onboardingUI().review&&!job&&!manualJob?.active&&!legacyReview&&!legacyPreparing&&!(legacyPlan&&integrityCurrent(legacyBinding)))
      Promise.resolve().then(()=>startLegacyReview()).catch(fail);
  }
  function openMigrationAssistant(autoReview=false){
    if(SURFACE==='popup'){
      openPanel('migration',false,{migrationReview:autoReview,accountId:state.scope?.accountId});return;
    }
    const active=migrationJob();
    if(!active?.active&&(!active||!onboardingCurrent()?.session))legacyProgressId=null;
    route('migration');
    if(autoReview&&!migrationJob()&&!legacyReview&&!legacyPreparing&&!(legacyPlan&&integrityCurrent(legacyBinding))){
      legacyIntent={account:state.scope?.accountId,at:Date.now(),review:true};maybeStartLegacyIntent();
    }
  }
  async function importIdle(account){
    const [manual,sync,library]=await Promise.all([syncCommand('CAE_MANUAL_STATUS'),syncCommand('CAE_SYNC_STATUS',{accountId:account}),syncCommand('CAE_LIBRARY_JOB_STATUS',{accountId:account,withCatalog:false})]);
    if(manual?.active||sync?.enabled||library?.enabled||library?.job?.active)throw Error('Local writers have not paused yet. Retry preparation after the active job stops.');
  }
  function describeLegacyPlan(plan,live){
    const c=plan.counts;
    $('legacyImportStatus').textContent=MF.summary(plan,live);
    $('migrationTechnical').textContent='Target: '+plan.target_prefix+'. '+c.reuse_originals+' verified originals; '+c.refresh_chats+' chats to refresh; '+c.copy_chats+' historical chats to copy; '+c.already_v2+' already in v2; '+c.retained+' retained records; '+c.unindexed+' unindexed files. '+plan.issues.length+' findings. Library catalog: '+(plan.library?.status||'not_found')+'. '+(plan.writer_claims?.length||0)+' writer claims observed. No legacy deletion.';
  }
  async function startLegacyReview(){
    if(legacyReview||legacyPreparing||!onboardingUI().review||manualJob?.active||manualSubmitting)return;
    const token={cancelled:false},line=$('legacyImportStatus');
    legacyProgressId=null;resetLegacyPlan();legacyReview=token;refreshLegacyButtons();
    try{
      const dir=verifiedClaimDirectory(),account=state.scope.accountId,b={dir,account,context:contextGeneration,tabId:state.tab?.id};
      const check=()=>{if(token.cancelled)throw Error('Review cancelled. No archive files modified.');if(!integrityCurrent(b)||state.tab?.id!==b.tabId)throw Error('Workspace changed; review again.');};
      check();const started=Date.now();line.textContent='Refreshing the current Workspace chat list…';
      await ensureListLoaded(true);check();
      const live=state.listAccountId===account&&state.listSource==='live_api'&&state.listLoadedAt>=started;
      b.options={accountId:account,display:state.scope.display,identity:structuredClone(state.scope.archiveIdentity||null),
        liveChats:live?structuredClone(state.chats):[],projects:live?structuredClone(state.projects):[]};
      line.textContent='Verifying legacy index records and local checksums…';
      const plan=await ChatArchiveVaultImport.plan(dir,{...b.options,check,progress:s=>{line.textContent=s;}});
      check();legacyPlan=plan;legacyBinding=b;legacyReviewLive=live;describeLegacyPlan(plan,live);
    }catch(e){line.textContent=e.message;if(!token.cancelled)fail(e);}
    finally{legacyReview=null;refreshLegacyButtons();}
  }
  $('reviewLegacyImport')?.addEventListener('click',()=>startLegacyReview());
  $('migrationReviewAgain')?.addEventListener('click',()=>startLegacyReview());
  $('cancelLegacyReview')?.addEventListener('click',()=>{if(legacyReview)legacyReview.cancelled=true;});
  $('migrationBack')?.addEventListener('click',()=>route('settings'));
  $('checkRetained')?.addEventListener('click',async()=>{
    const o=onboardingCurrent();
    if(o?.state!=='completed'||o.session||retainedCheck?.running)return;
    const b={dir:state.directory,account:state.scope.accountId,context:contextGeneration,running:true,message:'Reading retained v1 files…'};
    retainedCheck=b;renderOnboarding();
    const check=()=>{if(retainedCheck!==b||!integrityCurrent(b)||state.vaultPermission!=='granted')throw Error('Vault binding changed.');};
    try{
      const current=await ChatArchiveLegacyV1.retainedSnapshot(b.dir,b.account,{check,progress:message=>{check();b.message=message;renderOnboarding();}});
      check();
      const baseline=await ChatArchiveVaultOnboarding.recordSnapshot(b.dir,b.account,o.prefix,current,o.snapshot?.digest);
      check();b.changed=baseline.digest!==current.digest;
      b.message=b.changed?'Retained v1 content changed. Open the assistant to review.':o.snapshot?'Retained v1 content matches the recorded baseline.':'First baseline recorded. Earlier v1 changes cannot be determined.';
      await refreshOnboarding(b.dir,b.account,true);
    }catch(e){b.message='Comparison incomplete. '+e.message;}
    finally{b.running=false;renderOnboarding();}
  });
  let trashReadAt=0,trashReading=false,trashReadQueued=false,trashRestoring=false,trashSeenKey=null;
  let trashRows=[],trashSelection=new Set(),trashExpanded=new Set(),trashSelectionScope=null;
  const trashToken=([id,row])=>JSON.stringify([row.kind||'chat',id,row.path,row.sha256,row.deleted_observed_at]);
  function trashButtons(){
    const total=trashRows.length,n=trashRows.filter(r=>trashSelection.has(trashToken(r))).length;
    $('trashSelectAll').checked=total>0&&n===total;$('trashSelectAll').indeterminate=n>0&&n<total;
    $('trashSelectAll').disabled=trashRestoring||trashReading||!total;
    $('trashSelectedCount').textContent=n+' selected';
    for(const id of ['restoreTrashSelected','deleteTrashSelected'])$(id).disabled=trashRestoring||trashReading||!n;
    for(const node of $('trashList').querySelectorAll('input[type=checkbox]')){node.disabled=trashRestoring||trashReading;node.checked=trashSelection.has(node.value);}
  }
  function showTrashMarker(count){
    const button=$('openTrash');if(!button)return;
    button.classList.toggle('has-new',count>0);$('trashNewMark')?.classList.toggle('hidden',!count);
    button.title=count?'Trash · '+count+' new item(s)':'Trash';button.setAttribute('aria-label',button.title);
  }
  function confirmTrashPurge(selected){
    const dialog=$('trashConfirm');if(!dialog||dialog.open)return Promise.resolve(false);
    const files=selected.filter(([,r])=>r.kind==='file').length;
    $('trashConfirmCount').textContent=selected.length+' selected item(s): '+(selected.length-files)+' conversation(s), '+files+' file(s).';
    dialog.returnValue='cancel';
    return new Promise(resolve=>{
      dialog.addEventListener('close',()=>resolve(dialog.returnValue==='delete'),{once:true});
      dialog.showModal();dialog.querySelector('[value=cancel]').focus();
    });
  }
  async function actOnTrash(purge){
    const b=trashViewBinding,selected=trashRows.filter(r=>trashSelection.has(trashToken(r)));
    if(trashRestoring||trashReading||!selected.length||!integrityCurrent(b))return;
    if(purge&&!await confirmTrashPurge(selected))return;
    // Modal is asynchronous; revalidate the exact original selection and scope.
    if(trashRestoring||trashReading||!integrityCurrent(b)||trashViewBinding?.account!==b.account||trashViewBinding?.context!==b.context||trashViewBinding?.dir!==b.dir||selected.some(r=>!trashRows.some(x=>trashToken(x)===trashToken(r))||!trashSelection.has(trashToken(r))))return;
    trashRestoring=true;trashButtons();
    const requestId=crypto.randomUUID();
    try{
      maintenanceCheck(b);
      if(state.vaultPermission!=='granted'||onboardingBlocked()||maintenanceBusy)throw Error('Reconnect the reviewed Vault and finish maintenance.');
      await ChatArchiveManualStore.bind(requestId,b.dir);maintenanceCheck(b);
      const items=selected.map(([id,row])=>({id,kind:row.kind==='file'?'file':'chat',path:row.path,sha256:row.sha256,bytes:row.bytes,deleted_at:row.deleted_observed_at}));
      const job=await syncCommand('CAE_TRASH_SUBMIT',{options:{requestId,accountId:b.account,prefix:b.prefix,action:purge?'purge':'restore',confirmed:purge,items}});
      if(integrityCurrent(b)){for(const r of selected)trashSelection.delete(trashToken(r));status('Trash job accepted: '+items.length+' item(s). It will run when the Writer is free.');await refreshTrashJobs();}
    }catch(e){fail(e);}
    finally{trashRestoring=false;trashButtons();}
  }
  let trashJobsRead=null;
  async function refreshTrashJobs(){
    const b=trashViewBinding;if(!integrityCurrent(b))return;
    if(trashJobsRead)return trashJobsRead;
    const p=(async()=>{try{
      const rows=await syncCommand('CAE_TRASH_STATUS',{accountId:b.account});if(trashViewBinding!==b||!integrityCurrent(b)||!Array.isArray(rows))return;
      const jobs=rows.filter(j=>j.prefix===b.prefix&&j.epoch===b.epoch),recent=jobs.filter(j=>j.active).concat(jobs.filter(j=>!j.active).slice(-1));
      for(const id of ['trashJobs','trashMonitorJobs']){
        const target=$(id);if(!target)continue;target.replaceChildren();
        for(const j of recent){const el=document.createElement('div'),label=document.createElement('p');label.className='hint';label.textContent=(j.action==='purge'?'Delete':'Restore')+' · '+j.status+' · '+j.done+'/'+j.total+' · '+j.message;el.append(label);
          if(j.active){const cancel=document.createElement('button');cancel.textContent='Cancel remaining';cancel.className='small';cancel.addEventListener('click',async()=>{if(!integrityCurrent(b))return;try{await syncCommand('CAE_TRASH_CANCEL',{accountId:b.account,jobId:j.id});await refreshTrashJobs();}catch(e){fail(e);}});el.append(cancel);}
          if(j.failed){const info=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('ul');summary.textContent=j.failed+' item(s) not completed';for(const r of j.results.filter(r=>r.status==='failed')){const li=document.createElement('li');li.textContent=r.reason;body.append(li);}info.append(summary,body);el.append(info);}
          target.append(el);
        }
      }
    }catch{/* The saved Trash list remains available during controller restart. */}})().finally(()=>{if(trashJobsRead===p)trashJobsRead=null;});trashJobsRead=p;return p;
  }
  async function readTrash(force=false){
    const list=$('trashList'),line=$('trashListStatus');if(!line)return;
    const b={dir:state.directory,account:state.scope?.accountId,context:contextGeneration};
    if(!b.dir||!b.account||state.vaultPermission!=='granted'||!integrityCurrent(b)){
      trashViewBinding=null;for(const id of ['trashJobs','trashMonitorJobs'])$(id)?.replaceChildren();trashSeenKey=null;trashRows=[];trashSelection.clear();trashExpanded.clear();trashSelectionScope=null;showTrashMarker(0);list.replaceChildren();trashButtons();line.textContent='Reconnect the current Vault to read Trash.';return;
    }
    if(trashRestoring){trashReadQueued=true;return;}
    if(trashReading){trashReadQueued=trashReadQueued||force||trashViewBinding?.dir!==b.dir||trashViewBinding?.account!==b.account||trashViewBinding?.context!==b.context;return;}
    if(!force&&trashViewBinding?.dir===b.dir&&trashViewBinding?.account===b.account&&trashViewBinding?.context===b.context&&Date.now()-trashReadAt<8000)return;
    trashReading=true;trashViewBinding=b;trashReadAt=Date.now();trashButtons();
    if(uiView==='trash')line.textContent='Reading the current Vault…';
    const current=()=>trashViewBinding===b&&integrityCurrent(b)&&state.vaultPermission==='granted';
    try{
      const v=ChatArchiveVault,reg=await v.registeredWorkspace(b.dir,b.account);
      const ledger=reg&&await v.readJson(b.dir,v.workspaceIndexPath(reg.prefix));
      if(!current())return;
      if(!reg||!ledger){trashRows=[];trashSelection.clear();trashExpanded.clear();showTrashMarker(0);list.replaceChildren();line.textContent='This workspace has no saved chat index.';return;}
      b.prefix=reg.prefix;
      const manifest=await v.readJson(b.dir,globalThis.CAEVaultLayout.workspaceManifest(reg.prefix));if(!current())return;
      b.epoch=JSON.stringify([manifest?.created_at,ledger.created_at]);
      const evidence=CAEUIChatListCache.vaultEvidence(ledger,b.account,reg.prefix);
      if(!evidence)throw Error('The workspace chat index could not be verified.');
      const resources=await v.readIndex(b.dir,reg.prefix,b.account);
      const rows=Object.entries(evidence.records).filter(([,r])=>r?.deleted);
      const chatCount=rows.length;
      for(const [id,r] of Object.entries(resources.sources||{})){
        if(!id.startsWith(b.account+'|')||!r?.deleted_at||!Number.isFinite(Date.parse(r.deleted_at))||!v.validPath(r.original_path)||!r.original_path.startsWith(reg.prefix+'/')||r.path!==reg.prefix+'/Deleted/Files/'+r.original_path.slice(reg.prefix.length+1)||!Number.isSafeInteger(r.bytes)||r.bytes<0||!/^[a-f0-9]{64}$/i.test(r.sha256||''))continue;
        rows.push([id,{...r,kind:'file',title:r.name||r.stored_filename||r.file_id,deleted_observed_at:r.deleted_at}]);
      }
      rows.sort((a,b)=>String(b[1].deleted_observed_at).localeCompare(String(a[1].deleted_observed_at)));
      if(!current())return;
      const key='cae.ui.trash-seen.v2.'+b.account+'.'+ChatArchiveHash.hex(new TextEncoder().encode(reg.prefix+'|'+(ledger.created_at||''))).slice(0,24);
      const markers=rows.map(([id,r])=>id+'|'+r.deleted_observed_at),saved=(await chrome.storage.local.get(key))[key];
      if(!current())return;
      trashSeenKey=key;
      const seen=new Set(Array.isArray(saved)?saved:[]),newCount=markers.filter(id=>!seen.has(id)).length;
      list.replaceChildren();
      if(trashSelectionScope!==key){trashSelection.clear();trashExpanded.clear();trashSelectionScope=key;}
      trashRows=rows;const available=new Set(rows.map(trashToken));
      trashSelection=new Set([...trashSelection].filter(t=>available.has(t)));trashExpanded=new Set([...trashExpanded].filter(t=>available.has(t)));
      trashButtons();
      if(uiView==='trash'&&SURFACE!=='popup'){
        for(const [id,row] of rows){
          const token=trashToken([id,row]),entry=document.createElement('li'),check=document.createElement('input'),details=document.createElement('details'),name=document.createElement('summary'),info=document.createElement('p');
          check.type='checkbox';check.value=token;check.checked=trashSelection.has(token);check.setAttribute('aria-label','Select '+(row.title||id));
          check.addEventListener('change',()=>{check.checked?trashSelection.add(token):trashSelection.delete(token);trashButtons();});
          name.textContent=(row.kind==='file'?'File · ':'Chat · ')+(row.title||'Untitled chat');name.title=name.textContent;info.className='hint';
          info.textContent=(row.deletion_evidence==='presumed_deleted'?'Presumed deleted':row.deletion_evidence==='provider_flag'?'Provider-confirmed deletion':'Previously confirmed locally')+' · '+new Date(row.deleted_observed_at).toLocaleString()+' · '+(row.original_path||row.path)+(row.purge_pending?' · Interrupted purge; retry Delete selected.':'');
          details.open=trashExpanded.has(token);details.addEventListener('toggle',()=>{details.open?trashExpanded.add(token):trashExpanded.delete(token);});details.append(name,info);
          if(!seen.has(id+'|'+row.deleted_observed_at))entry.classList.add('trash-new');entry.append(check,details);list.append(entry);
        }
        // Acknowledge only a successfully rendered full Trash view, and only
        // the exact rows read. Later arrivals remain new.
        if(current()&&uiView==='trash'){await chrome.storage.local.set({[key]:markers});if(current())showTrashMarker(0);}
      }else showTrashMarker(newCount);
      if(current())refreshTrashJobs().catch(()=>{});
      if(current())line.textContent=chatCount+' chat(s), '+(rows.length-chatCount)+' file(s) in Trash.'+(newCount?' '+newCount+' new.':'')+(Object.values(evidence.records).some(r=>!r)?' Some index records could not be verified.':'');
    }catch(e){if(current()){trashRows=[];trashSelection.clear();list.replaceChildren();showTrashMarker(0);line.textContent=e.message;}}
    finally{trashReading=false;trashButtons();if(trashReadQueued){trashReadQueued=false;readTrash(true).catch(()=>{});}}
  }
  $('trashSelectAll').addEventListener('change',()=>{trashSelection=new Set($('trashSelectAll').checked?trashRows.map(trashToken):[]);trashButtons();});
  $('restoreTrashSelected').addEventListener('click',()=>actOnTrash(false).catch(fail));
  $('deleteTrashSelected').addEventListener('click',()=>actOnTrash(true).catch(fail));
  $('reloadTrash')?.addEventListener('click',()=>readTrash(true).catch(fail));
  globalThis.chrome?.storage?.onChanged?.addListener((changes,area)=>{if(area==='local'&&changes['cae.trash-jobs.v1']){refreshTrashJobs().catch(()=>{});refreshChatVault(true).catch(()=>{});refreshLibraryState(true).catch(()=>{});readTrash(true).catch(()=>{});}});
  $('openMigrationAssistant')?.addEventListener('click',()=>openMigrationAssistant(false));
  $('legacyImportConfirmed')?.addEventListener('change',async()=>{
    if(!$('legacyImportConfirmed').checked){legacyPrepared=false;refreshLegacyButtons();return;}
    if(legacyPreparing||!legacyPlan||!MF.eligible(legacyPlan)||!integrityCurrent(legacyBinding)||manualJob?.active||manualSubmitting){
      $('legacyImportConfirmed').checked=false;refreshLegacyButtons();return;
    }
    const plan=legacyPlan,b=legacyBinding,line=$('migrationPrepareStatus');
    const check=()=>{if(!integrityCurrent(b)||state.tab?.id!==b.tabId)throw Error('Workspace changed; review again.');};
    legacyPrepared=false;legacyPreparing=true;refreshLegacyButtons();
    try{
      check();line.textContent='Pausing local chat, Source and Library operations; saving previous settings…';
      await syncCommand('CAE_ONBOARDING_BEGIN',{options:onboardingOptions()});
      check();restored=null;restoreChecked=null;
      await refreshOnboarding(b.dir,b.account,true);await refreshSync(true);await refreshLibraryState(true);
      check();await importIdle(b.account);check();
      if((await ChatArchiveVault.inspectMaintenanceClaims(b.dir)).length)
        throw Error('Vault maintenance is active or a maintenance lock remains. Finish maintenance before confirming.');
      check();line.textContent='Local operations paused. Rechecking the exact reviewed records…';
      const current=await ChatArchiveVaultImport.plan(b.dir,{...b.options,check,progress:s=>{line.textContent=s;}});
      check();await importIdle(b.account);check();
      const changed=MF.fingerprint(current)!==MF.fingerprint(plan);
      legacyPlan=current;describeLegacyPlan(current,legacyReviewLive);
      if(changed||!current.execution_enabled){
        $('legacyImportConfirmed').checked=false;
        line.textContent=changed?'The archive changed after review. Read the updated summary and confirm again. Local monitoring remains paused.':'A writer or unresolved condition still blocks import. Local monitoring remains paused; stop other writers and confirm again.';
      }else{
        legacyPrepared=true;
        line.textContent='Local monitoring and Library jobs paused. Previous settings retained. Reviewed records verified again.';
      }
    }catch(e){$('legacyImportConfirmed').checked=false;line.textContent=e.message+' Review or confirm again when ready.';fail(e);}
    finally{legacyPreparing=false;refreshLegacyButtons();}
  });
  $('downloadLegacyPlan')?.addEventListener('click',()=>{if(legacyPlan&&integrityCurrent(legacyBinding))exportDiagnosticJson(legacyPlan,'CAE-legacy-import-plan');else status('Workspace changed; review the archive again.');});
  $('startLegacyImport')?.addEventListener('click',async()=>{
    if(!legacyReady())return;
    const plan=legacyPlan,b=legacyBinding,tabId=state.tab?.id,scope={...state.scope},requestId=crypto.randomUUID();
    manualSubmitting=true;markBusy(true);refreshLegacyButtons();
    try{
      if(!(await ChatArchiveVault.hasPermission(b.dir,true)))throw Error('Vault write permission required.');
      await importIdle(b.account);
      if((await ChatArchiveVault.inspectMaintenanceClaims(b.dir)).length)throw Error('Vault maintenance is active or a maintenance lock remains. Confirm again after maintenance.');
      if(!integrityCurrent(b)||state.tab?.id!==tabId||b.tabId!==tabId||!$('legacyImportConfirmed').checked||!legacyPrepared)
        throw Error('Workspace or confirmation changed. Review again.');
      await ChatArchiveManualStore.bind(requestId,b.dir);
      const j=await syncCommand('CAE_MANUAL_SUBMIT',{options:{requestId,accountId:b.account,display:scope.display,identity:scope.archiveIdentity||null,
        tabId,mode:'migration',destination:'vault',items:[],projects:plan.projects,confirmLegacy:true,migrationPlan:plan}});
      resetLegacyPlan();legacyProgressId=j.id;showManual(j);
    }catch(e){legacyPrepared=false;$('legacyImportConfirmed').checked=false;$('migrationPrepareStatus').textContent=e.message;fail(e);markBusy(false);}
    finally{manualSubmitting=false;refreshLegacyButtons();refreshManual().catch(()=>{});}
  });
  $('migrationStop')?.addEventListener('click',()=>{if(migrationJob()?.active)$('cancel').click();});
  $('migrationRetry')?.addEventListener('click',()=>{if(migrationJob()?.active)$('retryManual').click();});
  $('migrationRestore')?.addEventListener('click',()=>$('restoreMigrationMonitoring').click());
  $('migrationDone')?.addEventListener('click',()=>{legacyProgressId=null;route('export');});
  let diagnosticsText=null;
  async function collectAccessDiagnostics(){
    const local={schema:'cae.connection-diagnostics.v1',extensionVersion:chrome.runtime.getManifest?.().version||'unknown',
      exportedAt:new Date().toISOString(),surface:SURFACE,online:navigator.onLine!==false,
      workspaceVerified:providers.verified(state.scope)&&!state.currentContextPending,bridgeConnected:!!state.port,
      vaultSelected:!!(state.directory||state.vaultCandidate),vaultBound:!!state.directory,
      vaultPermission:state.vaultPermission,vaultErrorName:state.vaultErrorName||null,monitoringKnown:state.syncLoaded,
      monitoringEnabled:state.syncLoaded?!!state.sync?.enabled:null,connectionCode:state.lastConnectionCode,
      controllerCode:state.lastControllerCode,controllerCommand:state.lastControllerCommand,workerAvailable:false};
    try{local.workerReport=await syncCommand('CAE_VAULT_DIAGNOSTICS',{accountId:state.scope?.accountId});local.workerAvailable=true;}
    catch(e){local.controllerCode=connectionCode(e);local.controllerCommand='CAE_VAULT_DIAGNOSTICS';}
    if(state.directory&&state.vaultPermission==='granted'&&typeof ChatArchiveVault.inspectWriterClaims==='function'){
      try{local.writerClaims=ChatArchiveVault.writerClaimSummary(await deadline(ChatArchiveVault.inspectWriterClaims(state.directory),'Writer claim diagnostics',5000),state.scope?.accountId);}
      catch(e){local.writerClaimsError=connectionCode(e);}
    }
    diagnosticsText=JSON.stringify(local,null,2)+'\n';return diagnosticsText;
  }
  function showDiagnosticsText(text){
    const area=$('accessDiagnosticsText');area.value=text;area.classList.remove('hidden');area.focus();area.select();
  }
  $('exportAccessDiagnostics').addEventListener('click',async()=>{
    const button=$('exportAccessDiagnostics');button.disabled=true;
    try{
      const json=await collectAccessDiagnostics();
      const id=await chrome.downloads.download({url:'data:application/json;charset=utf-8,'+encodeURIComponent(json),
        filename:'CAE-access-diagnostics-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json',saveAs:false,conflictAction:'uniquify'});
      status('Diagnostic download accepted; verifying completion…');
      const until=Date.now()+15000;
      while(Date.now()<until){
        const rows=await deadline(chrome.downloads.search({id}),'Diagnostic download status',3000);
        const item=rows?.[0];
        if(item?.state==='complete'){status('Access diagnostics saved.');return;}
        if(item?.state==='interrupted'){showDiagnosticsText(json);status('Diagnostic download interrupted ('+(item.error||'unknown')+'). Copy the report instead.');return;}
        await new Promise(resolve=>setTimeout(resolve,500));
      }
      status('Diagnostic download not yet confirmed. Check browser Downloads or copy the report.');
    }catch(error){if(diagnosticsText)showDiagnosticsText(diagnosticsText);fail(error);}finally{button.disabled=false;}
  });
  $('copyAccessDiagnostics').addEventListener('click',async()=>{
    const button=$('copyAccessDiagnostics');button.disabled=true;
    try{
      const json=diagnosticsText||await collectAccessDiagnostics();
      try{await navigator.clipboard.writeText(json);status('Access diagnostics copied.');}
      catch{showDiagnosticsText(json);status('Select and copy the diagnostic JSON (Ctrl+C).');}
    }catch(e){fail(e);}finally{button.disabled=false;}
  });
  async function applyMonitoring(){
    if(SURFACE!=='popup')return applySync();
    if(popupMonitoringApplying)return;
    const account=state.scope?.accountId,dir=state.directory,desired=$('libraryMonitor').checked;
    const libraryDirty=quickLibraryDirty(),pending=!!pendingRestore();
    if(!canEditSync(account)||onboardingBlocked()||!state.syncLoaded||!dir)throw Error('Verify the current workspace and Vault first.');
    if(libraryDirty&&$('libraryMonitor').disabled)throw Error('Library monitoring is not available for this workspace.');
    popupMonitoringApplying=true;updateSyncApply();$('libraryMonitor').disabled=true;
    try{
      if(isSyncDirty())await applySync();
      if(libraryDirty&&!pending){
        if(!canEditSync(account)||state.directory!==dir)throw Error('Workspace changed during monitoring update.');
        await syncCommand('CAE_LIBRARY_JOB_MONITOR',{accountId:account,enabled:desired});
        popupLibraryDraft=null;await refreshLibraryState();
        await persistPortable({library:{enabled:!!state.libraryJob?.enabled,monitorOnStart:prefs.monitorOnStart}}).catch(e=>log('WARNING: Monitoring setting saved locally; portable settings: '+e.message));
      }
      popupLibraryDraft=null;status('Monitoring settings applied.');
    }finally{popupMonitoringApplying=false;refreshLibraryControls();updateSyncApply();}
  }
  $('syncApply').addEventListener('click',()=>applyMonitoring().catch(e=>{fail(e);refreshSync(true).catch(()=>{});refreshLibraryState().catch(()=>{});}));
  $('syncPause').addEventListener('click',async()=>{
    if(!canEditSync(state.syncAccountId))return;
    try{await syncCommand('CAE_SYNC_PAUSE',{accountId:state.scope.accountId});await refreshSync(true);}catch(e){fail(e);}
  });
  for(const id of ['syncEnabled','syncScope','syncEnrollment','syncSources'])
    $(id).addEventListener('change',updateSyncApply);
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&trashSeenKey&&changes[trashSeenKey]&&!(uiView==='trash'&&SURFACE!=='popup'))readTrash(true).catch(()=>{});});
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes['cae.background.v2']){refreshSync().catch(()=>{});const a=state.scope?.accountId,change=changes['cae.background.v2'];
      if(change.oldValue?.workspaces?.[a]?.trash_revision!==change.newValue?.workspaces?.[a]?.trash_revision)readTrash(true).catch(()=>{});
      if(state.mode==='all'&&uiView==='export'){
        const before=change.oldValue?.workspaces?.[a]?.last_complete_chat_scan,after=change.newValue?.workspaces?.[a]?.last_complete_chat_scan;
        const oldRevision=change.oldValue?.workspaces?.[a]?.inventory_revision,newRevision=change.newValue?.workspaces?.[a]?.inventory_revision;
        const event=change.newValue?.workspaces?.[a]?.foreground_event_at!==change.oldValue?.workspaces?.[a]?.foreground_event_at;
        if(document.visibilityState==='visible'&&(after&&after!==before||newRevision&&newRevision!==oldRevision||event))refreshListForEvent();
        refreshChatVault().catch(()=>{});
      }}
  });
  // Permission revalidation is passive and never opens a dialog on tab focus.
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible'){
      refreshVaultStatus().catch(()=>{});
      scheduleReconnect();
      if (state.scope){refreshSync().catch(()=>{});refreshSharedActivity().catch(()=>{});if(state.mode==='library'&&uiView==='export')refreshLibraryState(true,true).catch(()=>{});}
      maybeAutoLoadMessages();scheduleLiveMessages(0);
    }else{stopLiveMessages();clearMessageAutoTimer();}
  });
  window.addEventListener('focus',()=>{refreshVaultStatus().catch(()=>{});if(!providers.verified(state.scope)&&state.autoFailures>5){state.autoFailures=0;state.nextAutoAttempt=0;}scheduleReconnect();});
  // Remote profile writes do not emit chrome.storage.onChanged in this
  // browser. Visible panels re-read shared metadata, not the provider API.
  if(SURFACE!=='popup')setInterval(()=>{
    if(document.visibilityState!=='visible'||state.currentContextPending||!providers.verified(state.scope)||state.vaultPermission!=='granted')return;
    refreshSharedActivity().catch(()=>{});
    if(uiView==='export'&&state.mode==='library')refreshLibraryState(true,false).catch(()=>{});
    if(uiView==='export'&&state.mode==='all'){if(state.sync?.enabled)ensureListLoaded().catch(()=>{});else refreshChatVault(true).catch(()=>{});}
    readTrash().catch(()=>{});
  },30000);
  window.addEventListener('online',()=>{state.autoFailures=0;state.nextAutoAttempt=0;scheduleReconnect(300,true);ensureExportPreferences().catch(()=>{});});
  chrome.tabs.onActivated?.addListener(info=>{
    const ownWindow=state.tab?.windowId??uiWindowId;
    if(sourceTabId||Number.isInteger(info?.windowId)&&Number.isInteger(ownWindow)&&info.windowId!==ownWindow)return;
    if(info?.tabId===state.tab?.id&&!state.currentContextPending)return;
    contextGeneration++;state.currentContextPending=true;
    const bound=messageSelection||messageLoadBinding;
    if(Number.isInteger(info?.tabId)&&(bound?info.tabId!==bound.tabId:messageAutoAccount&&selectorActive()))invalidateMessageSelection('Checking active conversation…',true);
    else clearMessageAutoTimer();
    refreshButtons();state.nextAutoAttempt=0;state.autoFailures=0;scheduleReconnect(250,true);
  });
  chrome.tabs.onUpdated?.addListener((tabId,change,tab)=>{
    const ownWindow=state.tab?.windowId??uiWindowId;
    if(sourceTabId&&tabId!==sourceTabId||Number.isInteger(tab?.windowId)&&Number.isInteger(ownWindow)&&tab.windowId!==ownWindow)return;
    const bound=messageSelection||messageLoadBinding;
    if (tab?.active&&(change.url||change.status==='complete')) {
      // The URL change already caused a recheck. Do not interrupt a verified
      // selector read on a redundant document-load completion event.
      if(!change.url&&bound&&tabId===state.tab?.id&&state.port&&!state.currentContextPending)return;
      contextGeneration++;state.currentContextPending=true;clearMessageAutoTimer();
      if(change.url&&(bound||messageAutoAccount&&selectorActive()))invalidateMessageSelection('Checking active conversation…',true);
      refreshButtons();
      state.nextAutoAttempt=0;state.autoFailures=0;scheduleReconnect(350,true);
    }
  });
  chrome.windows?.onFocusChanged?.addListener(windowId=>{
    if(windowId!==chrome.windows.WINDOW_ID_NONE) scheduleReconnect(350);
  });


  async function setPanelModeFromSession(){
    const w=await chrome.windows.getCurrent?.().catch(()=>null);uiWindowId=w?.id??state.tab?.windowId;
    if(SURFACE!=='panel')return;
    const key='cae.ui.intent.'+uiWindowId;
    const result=await chrome.storage.session.get([key,'caeInitialMode']);
    const i=result[key];
    if(i)consumeIntent(i);else if(result.caeInitialMode==='all')mode('all');
  }
  function consumeIntent(intent){
    if(!intent||uiIntent===intent.nonce)return;uiIntent=intent.nonce;
    if(intent.mode==='migration'){
      if(Date.now()-Number(intent.at)>5*60_000)return;
      legacyIntent={account:intent.accountId,at:Number(intent.at),review:intent.migrationReview===true};
      route('migration');maybeStartLegacyIntent();
    }else if(intent.mode==='configuration')route('configuration');else if(intent.mode==='settings')route('settings');else if(intent.mode==='tools')route('tools');else if(intent.mode==='trash')route('trash');else if(intent.mode==='monitor')route('activity');else if(['all','current','library'].includes(intent.mode)){mode(intent.mode);if(intent.mode==='all'&&intent.refresh)ensureListLoaded(true).catch(fail);}
    if(intent.mode==='current'&&intent.selectMessages===true){
      // A stale intent must never select messages from whichever tab happened
      // to become active later. Scope and conversation are checked after load.
      if(Date.now()-Number(intent.at)>5*60_000)return;
      loadMessageSelection({accountId:intent.accountId,conversationId:intent.conversationId,tabId:intent.tabId}).catch(fail);
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (SURFACE==='panel' && area === 'session' && changes.caeInitialMode && ['current', 'all'].includes(changes.caeInitialMode.newValue)) {
      mode(changes.caeInitialMode.newValue);
    }
  });
  $('modeCurrent').addEventListener('click', () => mode('current'));
  $('modeAll').addEventListener('click', () => mode('all'));
  $('modeLibrary').addEventListener('click', () => mode('library'));
  $('refreshLibrary').addEventListener('click', startLibrary);
  $('libraryPickVault').addEventListener('click',()=>selectFolder().catch(fail));
  $('libraryGrantVault').addEventListener('click',()=>grantVaultAccess().catch(fail));
  $('libraryStop').addEventListener('click',async()=>{
    try{await syncCommand('CAE_LIBRARY_JOB_STOP',{accountId:libraryAccount()});await refreshLibraryState(true);}catch(e){fail(e);}
  });
  $('libraryResume').addEventListener('click',async()=>{
    try{await syncCommand('CAE_LIBRARY_JOB_RESUME',{accountId:libraryAccount()});await refreshLibraryState(true);}catch(e){fail(e);}
  });
  $('libraryMonitor').addEventListener('change',async()=>{
    if(pendingRestore()){updateSyncApply();return;}
    if(SURFACE==='popup'){popupLibraryDraft={account:state.scope?.accountId,dir:state.directory,enabled:$('libraryMonitor').checked};updateSyncApply();return;}
    try{await syncCommand('CAE_LIBRARY_JOB_MONITOR',{accountId:libraryAccount(),enabled:$('libraryMonitor').checked});await refreshLibraryState();await persistPortable({library:{enabled:!!state.libraryJob?.enabled,monitorOnStart:prefs.monitorOnStart}}).catch(e=>log('WARNING: Monitoring setting saved locally; portable settings: '+e.message));}catch(e){fail(e);refreshLibraryControls();}
  });
  $('libraryArchive').addEventListener('click',archiveLibrarySelection);
  $('libraryClear').addEventListener('click',()=>{state.librarySelected.clear();$('librarySelectAll').checked=false;renderLibrary();});
  $('librarySelectAll').addEventListener('change',()=>{
    for(const f of libraryVisible.filter(libraryEligible))$('librarySelectAll').checked?state.librarySelected.add(f.id):state.librarySelected.delete(f.id);
    renderLibrary();
  });
  let libraryStatusTimer=null;
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes['cae.library-status.v2']?.newValue?.account_id===libraryAccount()){
      clearTimeout(libraryStatusTimer);libraryStatusTimer=setTimeout(()=>{refreshLibraryState().catch(fail);refreshSharedActivity(true).catch(()=>{});readTrash().catch(()=>{});},200);
    }
  });
  $('downloadLibraryCatalog').addEventListener('click', downloadLibrary);
  $('librarySearch').addEventListener('input', renderLibrary);
  $('libraryContextFilter').addEventListener('change', renderLibrary);
  $('pickFolder').addEventListener('click', () => selectFolder().catch(fail));
  $('authorizeVault').addEventListener('click', () => grantVaultAccess().catch(fail));
  for(const id of ['outputDownload','outputFolder'])$(id).addEventListener('change',refreshButtons);
  $('reconnect').addEventListener('click', () => reconnect({force:true}).catch(fail));
  $('loadAll').addEventListener('click',()=>{if(SURFACE!=='panel')openPanel('all',true);else{mode('all');ensureListLoaded(true);}});
  $('exportCurrent').addEventListener('click', () => currentChat().catch(fail));
  $('exportSelected').addEventListener('click', () => {
    const items=visibleWorkspaceChats().filter(c=>!c.localOnly&&state.selected.has(c.id));
    if(items.length!==state.selected.size){status('Selection contains chats missing from the current list. Refresh Chats and review the selection before exporting.');return;}
    exportChats(items,{selectionCount:state.selected.size});
  });
  $('snapshotSettings').addEventListener('click',()=>snapshotSettings().catch(fail));
  $('search').addEventListener('input', renderChats);
  $('selectAll').addEventListener('change', e => {
    for (const item of filteredChats().filter(c=>!c.localOnly)) e.target.checked ? state.selected.add(item.id) : state.selected.delete(item.id);
    renderChats();
  });
  $('clearSelection').addEventListener('click', () => { state.selected.clear();state.selectedProjects.clear(); renderChats(); });
  $('cancel').addEventListener('click', async () => {
    if(!manualJob?.active)return;
    try { showManual(await syncCommand('CAE_MANUAL_CANCEL',{jobId:manualJob.id})); } catch(e){fail(e);}
  });
  $('retryManual').addEventListener('click', async()=>{
    if(!manualJob?.active)return;
    try{showManual(await syncCommand('CAE_MANUAL_RETRY',{jobId:manualJob.id}));}catch(e){fail(e);}
  });
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes['cae.background.v2']&&uiView==='configuration'&&configurationLive()){
      const account=state.scope.accountId,change=changes['cae.background.v2'];
      const before=change.oldValue?.workspaces?.[account]?.configuration_revision||0,after=change.newValue?.workspaces?.[account]?.configuration_revision||0;
      if(after!==before&&after>0)requestConfigurationReload();
    }
    if(area==='local'&&changes['cae.manual-status.v2']){configurationObserveJob(changes['cae.manual-status.v2'].newValue);refreshManual().catch(()=>{});refreshSharedActivity(true).catch(()=>{});if(state.mode==='all'&&uiView==='export')refreshChatVault().catch(()=>{});const j=changes['cae.manual-status.v2'].newValue;if(j&&!j.active&&j.accountId===state.scope?.accountId&&j.destination==='vault')readTrash(true).catch(()=>{});if(j?.mode==='migration'&&!j.active&&j.accountId===state.scope?.accountId)refreshVaultStatus().then(()=>refreshOnboarding(state.directory,state.scope?.accountId,true)).then(()=>refreshLibraryState(true)).catch(()=>{});}
  });
  refreshManual().catch(e=>log('Manual export controller unavailable: '+e.message));
  setPanelModeFromSession().catch(()=>{});
  restoreFolder().catch(fail);
  updateSyncApply();
  restoreVerifiedWorkspace().catch(error=>log('WARNING: Workspace view was not restored: '+error.message))
    .finally(()=>reconnect({auto:true}).catch(fail));

  for(const [id,view] of [['navExport','export'],['navActivity','activity'],['navSettings','settings'],['openTools','tools'],['openSettings','settings'],['openTrash','trash']])$(id).addEventListener('click',()=>route(uiView===view&&['tools','settings','trash'].includes(view)?'export':view));
  // Popup uses one service back control and a common bottom action. The
  // full side panel keeps its existing independent Library controls.
  if(SURFACE==='popup'){
    $('syncSection').querySelector('h2').textContent='Monitoring';
    $('syncApply').before($('libraryMonitor').closest('label'));
    $('librarySettings').classList.add('popup-monitor-moved');
    for(const [id,view] of [['fullSettings','settings'],['fullTools','tools'],['fullTrash','trash']]){
      const button=$(id),section=document.createElement('section');section.dataset.view=view;section.className='popup-service-footer hidden';
      section.append(button);document.querySelector('main').append(section);
      button.textContent='Open full '+(view==='trash'?'Trash':view)+' in side panel ↗';button.className='wide primary';
    }
    $('serviceBack').addEventListener('click',()=>route('export'));
  }
  const manifest=chrome.runtime.getManifest?.()||{};
  for(const n of document.querySelectorAll('.version'))n.textContent='v'+(manifest.version_name||manifest.version||'unknown')+(manifest.version_name?' ('+manifest.version+')':'');
  if(typeof MutationObserver==='function'){
    const observer=new MutationObserver(renderStatusNotice);
    for(const id of noticeIds){const n=$(id);if(n)observer.observe(n,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['class']});}
  }
  renderStatusNotice();
  for(const id of ['settingsBack','trashBack'])$(id)?.addEventListener('click',()=>route('export'));
  for(const [id,view] of [['fullSettings','settings'],['fullTools','tools'],['fullTrash','trash'],['openPanelConfiguration','configuration'],['openPanelMonitor','monitor']])$(id)?.addEventListener('click',()=>openPanel(view));
  $('toolsBack').addEventListener('click',()=>{
    if(SURFACE==='options'){
      chrome.tabs.getCurrent?.().then(t=>t?.id?chrome.tabs.remove(t.id):window.close()).catch(()=>window.close());
    }else route(previousView);
  });
  $('quickVault').addEventListener('click',()=>currentChat('vault').catch(fail));
  $('currentSelect').addEventListener('change',()=>patchExportPreferences({completeConversation:$('currentSelect').checked}).catch(fail));
  $('exportMenuToggle').addEventListener('click',()=>setExportMenu($('exportContentMenu').classList.contains('hidden')));
  $('exportMenuToggle').addEventListener('keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();setExportMenu(true,true);}});
  $('exportAll').addEventListener('change',()=>patchExportPreferences(Object.fromEntries(EXPORT_FIELDS.map(k=>[k,$('exportAll').checked]))).catch(fail));
  for(const node of document.querySelectorAll('[data-export-field]'))node.addEventListener('change',()=>patchExportPreferences({[node.dataset.exportField]:node.checked}).catch(fail));
  document.addEventListener('click',event=>{if(!event.target.closest('.export-split'))setExportMenu(false);});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('exportContentMenu').classList.contains('hidden')){setExportMenu(false);$('exportMenuToggle').focus();}});
  for(const node of document.querySelectorAll('[data-message-selection]'))node.addEventListener('click',()=>selectMessageRows(node.dataset.messageSelection));
  $('reloadMessages').addEventListener('click',()=>loadMessageSelection().catch(fail));
  $('downloadMessages').addEventListener('click',()=>downloadMessageSelection().catch(fail));
  $('openChats').addEventListener('click',()=>openPanel('all'));$('openFiles').addEventListener('click',()=>openPanel('library'));
  $('openMonitor').addEventListener('click',()=>openPanel('monitor'));$('modeMonitor').addEventListener('click',()=>route('activity'));
  $('openStableSettings').addEventListener('click',()=>openOptions('settings'));
  for(const id of ['headerReconnect','toolsReconnectVault'])$(id).addEventListener('click',()=>{
    if(id==='headerReconnect'&&SURFACE==='popup'&&!state.directory){openPanel('settings');return;}
    grantVaultAccess().catch(fail);
  });
  $('vaultOnboardingNotice')?.addEventListener('click',()=>migrationHeld()?openMigrationAssistant(false):SURFACE==='popup'?openPanel('settings'):route('settings'));
  $('deferMigration')?.addEventListener('click',()=>route('export'));
  $('reviewDetectedLegacy')?.addEventListener('click',()=>openMigrationAssistant(!migrationJob()?.active));
  $('freshVault')?.addEventListener('click',async()=>{
    if(SURFACE==='popup'){openPanel('settings');return;}
    if(!confirm('Start a new v2 archive without importing the existing v1 records? All v1 files will be retained. Stop other Vault writers first.'))return;
    try{await syncCommand('CAE_ONBOARDING_FRESH',{options:{...onboardingOptions(),confirm:true}});await refreshOnboarding(state.directory,state.scope?.accountId,true);await refreshSync(true);await refreshLibraryState(true);}
    catch(e){fail(e);}
  });
  $('restoreMigrationMonitoring')?.addEventListener('click',async()=>{
    try{await syncCommand('CAE_ONBOARDING_CANCEL',{options:onboardingOptions()});await refreshOnboarding(state.directory,state.scope?.accountId,true);await refreshSync(true);await refreshLibraryState(true);}
    catch(e){fail(e);}
  });
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&Object.keys(changes).some(k=>k===ChatArchiveVaultOnboarding.key(state.scope?.accountId))){
      onboardingAt=0;refreshOnboarding(state.directory,state.scope?.accountId,true).then(()=>Promise.all([refreshSync(true),refreshLibraryState(true)])).catch(()=>{});
    }
  });
  for(const id of ['themeSelect','autoClosePanel','widgetEnabled','libraryMonitorOnStart'])$(id).addEventListener('change',()=>{if(id==='libraryMonitorOnStart'&&pendingRestore()){updateSyncApply();return;}savePreferences().then(()=>id==='libraryMonitorOnStart'?persistPortable({library:{enabled:!!state.libraryJob?.enabled,monitorOnStart:prefs.monitorOnStart}}):null).catch(fail);});
  for(const id of ['chatContainer','chatArchived','chatProviderState'])$(id)?.addEventListener('change',renderChats);
  for(const id of ['libraryOrigin','libraryMedia','libraryArchiveFilter'])$(id).addEventListener('change',renderLibrary);
  $('keepPanelOpen').addEventListener('change',uiRefresh);
  $('refreshStatus').addEventListener('click',()=>Promise.all([refreshManual(),refreshSync(),refreshVaultStatus(),refreshLibraryState(true),refreshSharedActivity(true)]).then(()=>status('Cached job and Vault status refreshed. No inventory scan.')).catch(fail));
  $('showWidget').addEventListener('click',()=>syncCommand('CAE_UI_TOGGLE_WIDGET',{tabId:state.tab?.id})
    .then(r=>status(r?.shown?'Widget shown. Click again to hide it.':'Widget hidden.'))
    .catch(fail));
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes[U.KEY]){prefs=U.preferences(changes[U.KEY].newValue);applyPreferences();}
    if(area==='local'&&changes[EXPORT_PREFS_KEY]){
      const value=changes[EXPORT_PREFS_KEY].newValue;
      if(value===undefined)exportStoredRevision=-1;
      if(acceptExportPreferences(value))applyExportPreferences();
    }
    if(area==='session'&&SURFACE==='panel'&&changes['cae.ui.intent.'+uiWindowId])consumeIntent(changes['cae.ui.intent.'+uiWindowId].newValue);
  });
  chrome.storage.local.get(U.KEY).then(r=>{prefs=U.preferences(r[U.KEY]);applyPreferences();}).catch(()=>{});
  ensureExportPreferences().catch(error=>fail(Error('Export settings unavailable: '+(error?.message||error))));
  if(['settings','tools','trash','activity','migration','configuration'].includes(location.hash.slice(1))&&SURFACE!=='panel')uiView=location.hash.slice(1);
  globalThis.CAEProviderTools?.attach({descriptor:providers.legacy,status,
    context:()=>({verified:providers.verified(state.scope)&&!state.currentContextPending,connected:!!state.port,vaultBound:!!state.directory,permission:state.vaultPermission,connectionCode:state.lastConnectionCode,monitoring:state.syncLoaded?!!state.sync?.enabled:null,accountId:state.scope?.accountId,tabId:state.tab?.id,epoch:contextGeneration}),
    read:async b=>{if(!b.connected)throw Error('Provider disconnected.');const result=await call('CAE_PROVIDER_DIAGNOSTICS',{expectedAccountId:b.accountId},null,30000);if(contextGeneration!==b.epoch||state.tab?.id!==b.tabId||!providers.verified(state.scope,b.accountId)||state.currentContextPending)throw Error('Workspace changed.');return result;}});
  applyModeView(state.mode);
}
if(globalThis.CAEProviderShell)globalThis.CAEProviderShell.start(startLegacyPanel).catch(e=>{const n=document.getElementById("status");if(n)n.textContent=String(e.message||e);});else startLegacyPanel();
