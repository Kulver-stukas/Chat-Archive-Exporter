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
  const providers=globalThis.ChatArchiveProviders,legacyDescriptor=providers.legacy;
  const form=U.monitoringForm(document,legacyDescriptor.id,updateSyncApply);
  const legacyVault=globalThis.CAEVaultAccess.providerWriter(legacyDescriptor.id);
  const E=globalThis.ChatArchiveExportSelection;
  const selections=U.createSelectionController(chrome.storage.session,message=>log('WARNING: '+message));
  const selectionIdentity=()=>providers.identity(state.scope);
  const selectionReady=()=>!!state.port&&!state.currentContextPending&&selections.matches(selectionIdentity());
  function assignSelections(s){state.selected=s.chats;state.selectedProjects=s.projects;state.librarySelected=s.resources;}
  function saveSelection(kind){const set={chats:state.selected,projects:state.selectedProjects,resources:state.librarySelected}[kind];return selectionReady()&&selections.save(kind,set);}
  // RETIRE IN C (R11). Indexed local evidence remains scoped to this view.
  const localArchiveAvailable=c=>!!state.directory&&state.vaultPermission==='granted'&&state.chatVaultEvidence?.dir===state.directory&&state.chatVaultEvidence?.context===contextGeneration&&state.chatVaultEvidence?.value?.account_id===state.scope?.accountId&&!!state.chatVaultEvidence?.value?.records?.[c.id]&&!state.chatVaultEvidence.value.records[c.id].deleted&&!state.chatVaultEvidence.value.records[c.id].purge_pending&&!['missing','modified'].includes(chatIntegrity(c));
  const chatDelivery=c=>U.chatDelivery(c,{vault:$('outputFolder').checked,format:CAEArchiveViews.documentFormat(),localAvailable:localArchiveAvailable(c)});
  const eligibleChatIds=()=>state.listAccountId===state.scope?.accountId?visibleWorkspaceChats().filter(c=>chatDelivery(c)).map(c=>c.id):[];
  const eligibleProjectIds=()=>$('outputFolder').checked&&state.listAccountId===state.scope?.accountId?state.projects.filter(p=>ChatArchivePaths.isProject(p.id)).map(p=>ChatArchivePaths.canonical(p.id)):[];
  const eligibleResourceIds=()=>state.libraryAccountId===state.scope?.accountId?(state.library?.items||[]).filter(libraryEligible).map(f=>f.id):[];
  const EXPORT_PREFS_KEY='cae.export.preferences.v1';
  const EXPORT_FIELDS=['questions','answers','thinking','uploadedFiles','generatedFiles'];
  const exportDefaults={questions:true,answers:true,thinking:true,uploadedFiles:true,generatedFiles:true,completeConversation:true};
  const cleanExportPrefs=raw=>E?.preferences?E.preferences(raw):Object.fromEntries(Object.keys(exportDefaults).map(k=>[k,raw?.[k]!==false]));
  let exportPrefs=cleanExportPrefs(),exportPrefsReady=false,exportPrefsPending=0,exportPrefsPromise=null,exportStoredRevision=-1;
  let messageSelection=null,messageSelectorOpen=false,messageSelectionLoading=false,messageLoadGeneration=0,messageLoadBinding=null;
  // Selection follows navigation only within the workspace in which the user opened it.
  const MESSAGE_FOLLOW_DELAY_MS=300, MESSAGE_LIVE_MS=15000;
  let messageLiveRunning=false,messageExportFrozen=false;
  let messageAutoAccount=null,messageAutoPending=false,messageAutoTimer=null,contextGeneration=0;
  let uiView=SURFACE==='options'?'settings':'export',prefs=U.preferences(),previousView='export';
  let uiWindowId=null,libraryCollapsed=new Set(),libraryVisible=[],uiIntent=null;
  const sourceTabId=SURFACE==='options'?Number(new URLSearchParams(location.search).get('tab'))||null:null;
  function route(view,remember=true){
    if(!['export','activity','settings','tools','trash','migration','configuration'].includes(view))return;
    if(SURFACE==='popup'&&view==='activity'){openPanel('monitor');return;}
    if(SURFACE==='popup'&&['migration','configuration'].includes(view)){openPanel(view);return;}
    // Service views are local; the popup exposes only their operational subset.
    previousView=['tools','migration','trash','settings'].includes(uiView)?previousView:uiView;uiView=view;applyModeView(state.mode);
    if(remember&&SURFACE==='panel'&&['activity','configuration'].includes(view))globalThis.CAEUINavigation?.remember('chatgpt',view).catch(()=>{});
    if(view==='settings')refreshLocalEditPolicy?.();
    if(view==='trash')readTrash(true).catch(fail);
    if(view==='migration'||view==='configuration')document.querySelector('main')?.scrollTo(0,0);
    if(view==='configuration'){if(configurationLive()&&state.directory)requestConfigurationReload();else configurationControls();}
    if(view==='tools'||view==='migration')refreshOnboarding(state.directory,state.scope?.accountId,true).catch(fail);
    if(view==='activity'||view==='tools'||view==='settings'||view==='migration'){
      refreshManual().catch(fail);refreshSync().catch(fail);refreshLibraryState(true).catch(fail);refreshSharedActivity(true).catch(()=>{});
    }
  }
  async function openOptions(){
    try{
      if(SURFACE==='options'||!providers.verified(state.scope)||state.currentContextPending||!state.tab?.id)throw Error('Verify the active workspace first.');
      const r=await chrome.runtime.sendMessage({type:'CAE_UI_OPEN_SETTINGS_TAB',tabId:state.tab.id,providerId:legacyDescriptor.id});
      if(!r?.ok)throw Error(r?.error||'Settings could not be opened.');
    }catch(error){fail(error);}
  }
  function openPanel(name,refresh=false,extra={}){
    const windowId=state.tab?.windowId??uiWindowId;
    if(!Number.isInteger(windowId)){status('Activate a browser window and reopen the popup.');return;}
    // Call open in this click handler, before awaits: preserve the user gesture.
    const intent=globalThis.CAEUINavigation?CAEUINavigation.intent('chatgpt',windowId,name,{refresh,...extra}):{mode:name,refresh,...extra,at:Date.now(),nonce:crypto.randomUUID()};
    const saved=chrome.storage.session.set({['cae.ui.intent.'+windowId]:intent});
    const opened=chrome.sidePanel.open({windowId});
    Promise.all([saved,opened]).then(()=>{if(SURFACE==='popup')window.close();}).catch(fail);
  }
  async function acceptedExport(){
    const result=await U.acceptedExport({surface:SURFACE,keepOpen:$('keepPanelOpen').checked,autoClose:prefs.autoClosePanel,close:typeof chrome.sidePanel?.close==='function'?o=>chrome.sidePanel.close(o):null,windowId:uiWindowId??state.tab?.windowId});
    if(result==='retained')status('Export accepted. Open Monitor for progress.');
    else if(result==='close_unavailable'||result==='close_failed')status('Export accepted. The job continues; close the panel manually if desired.');
  }
  function vaultRepairNeeded(){
    const bad=['error','unsupported','denied','no_handle','prompt'];
    const a=state.scope?.accountId;
    return bad.includes(state.vaultPermission)||!!state.sync?.enabled&&(bad.includes(state.sync?.access?.worker)||['permission_required','permission_denied','vault_missing','vault_error','vault_unsupported'].includes(state.sync?.status))||
      manualJob?.active&&!manualJob.typedVault&&manualJob.accountId===a&&manualJob.destination==='vault'&&manualJob.status==='permission_required'||state.libraryJob?.account_id===a&&!U.status.historical(state.libraryJob)&&state.libraryJob?.job?.status==='permission_required';
  }
  let onboarding=null, onboardingDir=null, onboardingAccount=null, onboardingAt=0;
  const offeredVaults=new Map();
  let retainedCheck=null,trashController=null;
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
    trashController?.invalidateIfChanged();trashController?.controls();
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
  function vaultBindingActive(){return !!(migrationHeld()||(manualJob?.active&&manualJob.destination!=='download')||state.sync?.enabled||state.libraryJob?.enabled||state.libraryJob?.job?.active);}
  function canReselectVault(){return vaultBindingActive()?!!state.directory&&providers.verified(state.scope)&&!state.currentContextPending&&vaultRepairNeeded():!state.busy;}
  function uiRefresh(){
    const account=libraryAccount();const j=manualJob?.accountId===account?manualJob:null;
    const a=U.status.fromLegacy(j,state.libraryJob,state.sync,{libraryKnown:state.libraryStatusAccount===account,monitorKnown:state.syncLoaded===true}).activity;
    const saved=state.sharedActivity?.account_id===account?state.sharedActivity.manual:null;
    if(saved&&!j?.active&&(!j||!j.finishedAt||Date.parse(saved.finished_at)>Date.parse(j.finishedAt))){
      $('manualSummary').textContent=saved.summary;
      $('progress').classList.add('hidden');$('cancel').classList.add('hidden');$('retryManual').classList.add('hidden');
      $('manualHint').textContent='Recorded in the shared Vault; no job or download is resumed in this browser.';
      $('log').textContent=saved.summary;$('log').classList.remove('hidden');
    }else if(!j){$('manualSummary').textContent=manualJob?.active?'A local export is running in another workspace.':'No manual export recorded.';
      $('progress').classList.add('hidden');$('cancel').classList.add('hidden');$('retryManual').classList.add('hidden');$('log').textContent='';$('log').classList.add('hidden');
    }
    const unknown=!account||a.code==='?';
    U.paintActivity(document,a,unknown);
    const bg=state.sync?.enabled&&state.sync?.access?.worker==='granted'&&state.sync?.access?.offscreen==='granted';
    const selected=state.directory||state.vaultCandidate,verified=providers.verified(state.scope)&&!state.currentContextPending;
    U.paintVault(document,{dir:state.directory,candidate:state.vaultCandidate,permission:state.vaultPermission,verified,repair:vaultRepairNeeded(),backgroundGranted:bg,surface:SURFACE});
    $('reconnect').classList.toggle('required-action',!verified);
    $('toolsReconnectVault').classList.toggle('required-action',state.vaultPermission!=='granted');
    $('pickFolder').classList.toggle('required-action',!state.directory||vaultRepairNeeded());
    manualVaultControls();
    $('showWidget').disabled=!state.scope?.observed||!state.tab;
    $('showWidget').textContent='Show / hide widget on this tab';
    $('toolsReconnectVault').disabled=!selected||!verified;
    $('openStableSettings').disabled=!verified||SURFACE==='options';
    $('pickFolder').disabled=!canReselectVault();
    if($('vaultChangeHint'))$('vaultChangeHint').textContent=U.vaultBindingHint({active:vaultBindingActive(),repair:vaultRepairNeeded(),chatEnabled:state.sync?.enabled,fileEnabled:state.libraryJob?.enabled});
    if($('vaultFolderInfo'))$('vaultFolderInfo').disabled=!state.directory;
    if($('disconnectVault'))$('disconnectVault').disabled=!state.directory||!providers.verified(state.scope)||state.currentContextPending||vaultBindingActive()||state.busy;
    const actions=$('vaultConnectionActions');if(actions&&actions.dataset.bound!==String(!!state.directory)){actions.dataset.bound=String(!!state.directory);actions.open=!state.directory;}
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
      widgetEnabled:$('widgetEnabled').checked,monitorOnStart:prefs.monitorOnStart});
    await chrome.storage.local.set({[U.KEY]:prefs});applyPreferences();
    // Visible existing tabs can obtain the optional UI without reloading the site.
    if(prefs.widgetEnabled&&state.tab?.id)chrome.runtime.sendMessage({type:'CAE_UI_SHOW_WIDGET',tabId:state.tab.id}).catch(fail);
  }
  function applyPreferences(){
    document.documentElement.dataset.theme=prefs.theme;
    $('themeSelect').value=prefs.theme;$('autoClosePanel').checked=prefs.autoClosePanel;
    $('widgetEnabled').checked=prefs.widgetEnabled;if(!pendingRestore()&&!form.dirty())$('libraryMonitorOnStart').checked=!migrationHeld()&&(form.appliedStart()??prefs.monitorOnStart);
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
  const messageReview=E.createCurrentSelectionState(chrome.storage.session,legacyDescriptor.id,message=>log('WARNING: '+message));
  function persistCurrentSelection(v=messageSelection){if(v?.chat&&v.selected&&v.selectedFiles)return messageReview.save(v,v.chat,v.selected,v.selectedFiles,v.excluded||E.emptyOverrides());}
  function messageStatus(text='',loading=false){
    const node=$('messageSelectionStatus');node.textContent=text;node.classList.toggle('hidden',!text);
    $('messageLoadProgress').classList.toggle('hidden',!loading);
    $('messageRows').setAttribute('aria-busy',String(loading));
  }
  function selectorVisible(){return selectorActive()&&uiView==='export'&&state.mode==='current';}
  function clearMessageAutoTimer(){clearTimeout(messageAutoTimer);messageAutoTimer=null;}
  function stopLiveMessages(){currentMessages.stop();}
  function liveMessageEligible(){
    return selectorVisible()&&document.visibilityState==='visible'&&!messageExportFrozen&&!state.busy&&
      !state.currentContextPending&&!state.connecting&&!messageSelectionLoading&&exportPrefsReady&&!exportPrefsPending&&
      !!state.port&&(sameSelectionBinding(messageSelection)||!messageSelection&&!!selectionBinding());
  }
  const currentMessages=globalThis.CAECurrentConversation.create({
    runtime:chrome.runtime,
    context:()=>liveMessageEligible()?{...selectionBinding(),providerId:'chatgpt',epoch:contextGeneration}:null,
    read:b=>call('CAE_GET_CURRENT_CHAT',{chat:messageSelection?.item||{id:b.conversationId},expectedAccountId:b.accountId},null,45000),
    apply:async(chat,b)=>{
      const previous=messageSelection;
      if(!sameSelectionBinding(b)||chat?.id!==b.conversationId)return;
      if(!Array.isArray(chat.messages)||!chat.messages.length&&chat.current?.status!=='pending')throw Error('No readable messages returned.');
      if(globalThis.CAECurrentConversation.regresses(previous?.chat,chat))return;
      if(!previous||E.selectorSignature(previous.chat)!==E.selectorSignature(chat)||previous.chat?.current?.status!==chat.current?.status){
        const kept=previous?messageReview.reconcile(b,previous.chat,chat,previous.selected,previous.selectedFiles,previous.expanded,previous.excluded):await messageReview.restore(b,chat,{all:false});
        if(!sameSelectionBinding(b)||messageSelection!==previous)return;
        messageSelection={...(previous||{...b,item:{id:b.conversationId}}),chat,selected:kept.selected,selectedFiles:kept.files,expanded:kept.expanded,excluded:kept.excluded};
        persistCurrentSelection();
        messageReview.mark(b,kept.lost);messageStatus(messageReview.notice(b)||(chat.current?.status==='pending'?'Waiting for the response…':chat.current?.status==='streaming'?'Response in progress…':''));
        renderMessageSelection();
      }else{previous.chat=chat;if(previous.liveError){delete previous.liveError;messageStatus(messageReview.notice(b));}}
    },
    onError:()=>{if(messageSelection){messageSelection.liveError=true;messageStatus('Live refresh unavailable; existing selection retained. Use Refresh to retry.');}},
    onBusy:running=>{messageLiveRunning=running;refreshButtons();}
  });
  function scheduleLiveMessages(delay=MESSAGE_LIVE_MS){currentMessages.schedule(delay);}
  function refreshLiveMessages(){return currentMessages.refresh();}
  window.addEventListener('pagehide',()=>currentMessages.dispose(),{once:true});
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
  function setDownloadLabels(selectedFiles=null){CAEArchiveViews.downloadLabels(exportPrefs,selectorActive(),selectedFiles);}
  function applyExportPreferences(){
    CAEArchiveViews.preferences(exportPrefs);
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
    clearMessageAutoTimer();stopLiveMessages();
    // Navigation alone does not invalidate a verified stored choice. Restore compares branch evidence.
    messageAutoPending=!!(follow&&messageAutoAccount&&selectorActive());
    messageLoadGeneration++;messageSelectionLoading=false;messageSelection=null;messageLoadBinding=null;
    $('messageRows').replaceChildren();$('messageSelectedCount').textContent='0 selected';
    messageStatus(!messageAutoPending&&message==='Checking active conversation…'?'Conversation changed. Click Refresh to load messages.':message,messageAutoPending&&selectorVisible());$('downloadMessages').disabled=true;setDownloadLabels(null);
    $('downloadMessages').textContent='Download selection';
  }
  function selectionRows(){return messageSelection&&E?E.choices(messageSelection.chat,exportPrefs):[];}
  function chosenMessageIds(){
    if(!messageSelection)return [];
    return E.choiceProjection(messageSelection.chat,exportPrefs,messageSelection.selected,messageSelection.selectedFiles).ids;
  }
  function refreshMessageSelectionCount(){
    const count=E.choiceProjection(messageSelection.chat,exportPrefs,messageSelection.selected,messageSelection.selectedFiles),selected={length:count.chosen};
    $('messageSelectedCount').textContent=count.label;setDownloadLabels(count.files);
    $('downloadMessages').disabled=messageExportFrozen||state.busy||state.currentContextPending||messageSelectionLoading||!exportPrefsReady||!!exportPrefsPending||!sameSelectionBinding(messageSelection)||!selected.length||messageReview.pending(messageSelection)||['pending','streaming'].includes(messageSelection.chat.current?.status);
  }
  function renderMessageSelection(){
    if(!messageSelection)return;
    const rendered=messageSelection;
    globalThis.CAEUIMessageList.render({list:$('messageRows'),rows:selectionRows(),chat:rendered.chat,
      expanded:rendered.expanded,isSelected:row=>rendered.selected.has(row.id),isCurrent:()=>messageSelection===rendered,
      onSelect:(row,checked)=>{E.toggleChoice(rendered.selected,rendered.excluded.text,row.id,checked);if(messageReview.acknowledge(rendered))messageStatus();persistCurrentSelection(rendered);refreshMessageSelectionCount();},isFileSelected:f=>rendered.selectedFiles.has(f.id),onFileSelect:(f,checked)=>{E.toggleChoice(rendered.selectedFiles,rendered.excluded.files,f.id,checked);if(messageReview.acknowledge(rendered))messageStatus();persistCurrentSelection(rendered);refreshMessageSelectionCount();}});
    refreshMessageSelectionCount();
  }
  async function loadMessageSelection(expected=null,{verified=false,autoFollow=false}={}){
    if(SURFACE!=='panel'||messageExportFrozen)return;
    stopLiveMessages();clearMessageAutoTimer();messageAutoPending=false;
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
      const chat=await call('CAE_GET_CURRENT_CHAT',{chat:item,expectedAccountId:binding.accountId});
      if(generation!==messageLoadGeneration)return;
      if(state.currentContextPending||!sameSelectionBinding(binding)||chat?.id!==binding.conversationId)throw Error('The active chat changed while messages were loading.');
      if(!Array.isArray(chat.messages)||!chat.messages.length&&chat.current?.status!=='pending')throw Error('No readable messages were returned. Reload messages to try again.');
      const previous=messageSelection;
      if(sameSelectionBinding(previous,binding)&&globalThis.CAECurrentConversation.regresses(previous.chat,chat))return;
      const rows=E.rows(chat,{...exportPrefs,completeConversation:true});
      const same=sameSelectionBinding(previous,binding);
      const kept=same?messageReview.reconcile(binding,previous.chat,chat,previous.selected,previous.selectedFiles,previous.expanded,previous.excluded):
        await messageReview.restore(binding,chat,{all:!autoFollow});
      if(generation!==messageLoadGeneration||!sameSelectionBinding(binding)||state.currentContextPending)return;
      messageSelection={...binding,chat,item,selected:kept.selected,selectedFiles:kept.files,expanded:kept.expanded,excluded:kept.excluded};
      messageReview.mark(binding,kept.lost);persistCurrentSelection();messageStatus(messageReview.notice(binding));
      renderMessageSelection();
    }catch(error){
      if(generation!==messageLoadGeneration)return;
      if(!sameSelectionBinding(messageSelection)||state.currentContextPending){messageSelection=null;$('messageRows').replaceChildren();$('messageSelectedCount').textContent='0 selected';}
      messageStatus(error?.message||String(error));fail(error);
    }finally{if(generation===messageLoadGeneration){messageSelectionLoading=false;messageLoadBinding=null;$('messageLoadProgress').classList.add('hidden');$('messageRows').setAttribute('aria-busy','false');refreshButtons();if(messageSelection)refreshMessageSelectionCount();if(['pending','streaming'].includes(messageSelection?.chat.current?.status))scheduleLiveMessages(3000);}}
  }
  function selectMessageRows(action){
    if(!messageSelection||messageSelectionLoading)return;
    E.changeChoices(messageSelection.chat,exportPrefs,messageSelection.selected,messageSelection.selectedFiles,action,messageSelection.excluded);if(messageReview.acknowledge(messageSelection))messageStatus();persistCurrentSelection();
    renderMessageSelection();
  }
  async function downloadMessageSelection(){
    if($('downloadMessages').disabled||!messageSelection||messageExportFrozen||messageReview.pending(messageSelection))return;
    const bound=messageSelection,ids=chosenMessageIds();
    // Freeze selected IDs, categories and branch synchronously before any RPC.
    messageExportFrozen=true;stopLiveMessages();clearMessageAutoTimer();refreshButtons();
    try{
      const selection=E.choiceProjection(bound.chat,exportPrefs,bound.selected,bound.selectedFiles).intent;if(!selection)throw Error('No verified content selected.');
      E.validate(bound.chat,selection);
      await exportChats([bound.item],{mode:'current',destination:'download',exportSelection:selection,reviewed:bound});
    }catch(error){fail(error);}
    finally{messageExportFrozen=false;refreshButtons();}
  }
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

  // A verified workspace is the identity of a background job. Session state
  // is scoped to this browser window; unsupported tabs never start this
  // controller (provider-shell owns neutral mode).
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
      const bound=await legacyVault.restoreWorkspaceDirectory(value.accountId);
      if(bound)state.directory=bound; // Workspace binding wins over global last-selected folder.
    }catch(_err){}
    if(!state.scope)await refreshSync().catch(error=>log('WARNING: Workspace status unavailable: '+error.message));
  }
  // The active section contributes a separate notice so connection refreshes
  // do not erase it. Keep detailed diagnostic results next to their controls.
  const noticeIds=U.noticeIds;
  function renderStatusNotice(){U.paintNotice(document,{view:uiView,mode:state.mode,surface:SURFACE,selector:selectorVisible()});}
  function status(message,owner='') { const current=uiView==='export'?'export/'+state.mode:uiView;if(owner&&owner!==current)return;$('status').textContent=message;$('status').dataset.owner=owner;$('status').dataset.error='false';renderStatusNotice(); }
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
    for(const id of ['snapshotSettings','snapshotFull','syncApply','pickFolder'])$(id).disabled=value;
    // Navigation and filtering never own a job and remain usable during work.
    refreshButtons();updateSyncApply();
    if(!value)scheduleReconnect(150);
  }
  let historyUI=null;
  function manualVaultControls(){
    const ready=!!historyUI?.ready?.();
    $('quickVault').disabled=!ready||state.busy||state.currentContextPending||!state.port||!state.scope?.currentId||!exportPrefsReady||!!exportPrefsPending;
    $('quickVault').title=ready?'Save the complete path and eligible user uploads. File choices apply.':'Connect Vault v3 in Settings first.';
    $('outputFolder').disabled=!ready;
  }
  function refreshButtons(){
    manualVaultControls();
    historyUI?.sync();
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
    const chatCoverage=U.selectionCoverage(state.selected,eligibleChatIds(),filteredChats().map(c=>c.id)),projectCoverage=U.selectionCoverage(state.selectedProjects,eligibleProjectIds());
    const unresolved=chatCoverage.unresolved.length+projectCoverage.unresolved.length;
    const verifiedCount=state.selected.size+state.selectedProjects.size-unresolved;
    $('exportSelected').disabled=($('outputFolder').checked&&(!historyUI?.ready?.()||!!state.selectedProjects.size))||state.busy||!selectionReady()||!verifiedCount;
    $('clearSelection').disabled=!selectionReady()||state.busy||!(state.selected.size||state.selectedProjects.size);
    $('snapshotSettings').disabled=onboardingBlocked()||state.busy||!state.port||!state.scope?.observed||!state.directory;$('snapshotFull').disabled=$('snapshotSettings').disabled;
    $('refreshLibrary').disabled=onboardingBlocked()||state.busy||state.librarySubmitting||!!state.libraryJob?.job?.active||!state.port||!state.scope?.observed||!state.directory;
    $('downloadLibraryCatalog').disabled=!state.library||state.libraryAccountId!==libraryAccount();
    $('selectedCount').textContent=`${state.selected.size} chats${state.selectedProjects.size?' + '+state.selectedProjects.size+' empty Projects':''} selected`;
    const hidden=chatCoverage.hidden.length;
    if(hidden)$('selectedCount').textContent+=` (${hidden} hidden by filters)`;
    if(unresolved)$('selectedCount').textContent+=` (${unresolved} not currently verified; excluded from this export)`;
    $('exportSelected').textContent=unresolved?($('outputFolder').checked?'Save verified selection to Vault v3':'Download verified selection ZIP'):($('outputFolder').checked?'Save selection to Vault v3':'Download selection ZIP');
    const title=(sameSelectionBinding(messageSelection)?messageSelection?.chat?.title:null)||state.chats.find(c=>c.id===state.scope?.currentId)?.title||state.tab?.title?.replace(/\s*[-|]\s*ChatGPT$/i,'');
    $('currentTitle').textContent=state.scope?.currentId?(title||'Current conversation'):'Open a ChatGPT conversation';
    $('currentTitle').title=state.scope?.currentId?(title||'Current conversation'):'';
    refreshLibraryControls();uiRefresh();renderOnboarding();configurationControls();maybeAutoLoadMessages();scheduleLiveMessages();
  }
  function applyModeView(name){
    CAEArchiveViews.mainView(SURFACE,uiView,name);
    $('folderControls').classList.remove('hidden');renderOnboarding();renderStatusNotice();
    if(!selectorVisible()){clearMessageAutoTimer();stopLiveMessages();}else{maybeAutoLoadMessages();scheduleLiveMessages(0);}
  }
  function mode(name,remember=true){
    if(!['current','all','library'].includes(name))return;
    if(SURFACE!=='panel'&&name!=='current'){openPanel(name);return;}
    state.mode=name;uiView='export';applyModeView(name);refreshButtons();
    if(remember&&SURFACE==='panel')globalThis.CAEUINavigation?.remember('chatgpt',name).catch(()=>{});
    if(name==='library'&&!state.libraryJob?.job?.active)status('Loading saved inventory from Vault…','export/library');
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
      await CAEArchiveViews.bindDestinationTab(null);
      state.scope = null;state.currentContextPending=false;assignSelections(selections.suspend());if(state.chats.length)renderChats();if(state.library)renderLibrary();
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
    assignSelections(selections.suspend());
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
        U.ensureTab(failedTabId)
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
      log('Workspace changed. Restoring only the verified workspace selection.');
    }
    if(state.libraryAccountId && state.libraryAccountId!==scope.accountId){
      state.library=null;state.libraryAccountId=null;state.libraryJob=null;state.libraryStatusAccount=null;state.librarySelected.clear();state.libraryCatalogRevision=-1;
    }
    const previousAccount=state.lastVerifiedWorkspace?.accountId;
    if(previousAccount&&previousAccount!==scope.accountId){state.selected.clear();state.selectedProjects.clear();state.chats=[];state.projects=[];state.listAccountId=null;state.listLoadedAt=0;state.listSource=null;state.sync=null;state.syncLoaded=false;state.librarySelected.clear();}
    const restoredSelection=await selections.bind(providers.identity(scope));
    if(!restoredSelection||context!==contextGeneration||state.port!==activePort)return null;
    await CAEArchiveViews.bindDestinationTab(tab.id);
    if(context!==contextGeneration||state.port!==activePort)return null;
    assignSelections(restoredSelection);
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
    if(state.chats.length||state.selected.size||state.selectedProjects.size)renderChats();
    if(state.library)renderLibrary();
    $('scope').textContent = globalThis.CAEProviderUIProfiles?.chatgpt?.scopeLine(scope) || `${scope.display} · ${scope.accountId ? scope.accountId.slice(0, 8) : 'account not identified'}`;
    refreshButtons();
    if(manualJob?.active)showManual(manualJob);else status('Provider session connected.');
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
      state.lastConnectionCode=connectionCode(error);disconnect();assignSelections(selections.suspend());state.scope=null;state.currentContextPending=true;state.syncLoaded=false;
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
    return CAEUIChatListCache.archiveStatus(c,e.value,state.scope?.accountId,!c.detailVerified&&!c.localOnly&&state.listSource==='live_api');
  }
  function visibleWorkspaceChats(){
    const e=state.chatVaultEvidence;
    if(!e||e.dir!==state.directory||state.currentContextPending||e.context!==contextGeneration||e.value.account_id!==state.scope?.accountId||state.listAccountId!==state.scope?.accountId)return state.chats;
    const visible=state.chats.filter(c=>!e.value.records[c.id]?.deleted).map(c=>({...c,providerVerified:state.listSource==='live_api',locallyRestored:!!e.value.records[c.id]?.local_restore_at}));
    if(state.listSource!=='live_api')return visible;
    const listed=new Set(state.chats.map(c=>c.id)),retained=[],verified=new Map((state.syncAccountId===state.scope?.accountId?state.sync?.verifiedMissing||[]:[]).filter(r=>Date.now()-r.at<15*60_000&&['active','archived'].includes(r.state)).map(r=>[r.id,r]));
    for(const [id,r] of Object.entries(e.value.records)){
      if(!r||r.deleted||listed.has(id))continue;
      const detail=verified.get(id);
      retained.push({id,title:r.title,projectId:r.project_id,project:r.project_id?state.projects.find(p=>p.id===r.project_id)?.name||r.path.slice(e.value.prefix.length+1).replace(/^Archived\/Chats\//,'').split('/')[0]:'',
        gptId:r.gpt_id,gptName:r.gpt_name,created:r.created,updated:r.updated,archived:detail?detail.state==='archived':r.archived,detailVerified:!!detail,providerVerified:!!detail,localOnly:!detail,canMoveLocal:!detail&&!r.local_restore_at,locallyRestored:!!r.local_restore_at,deleted:r.deleted===true});
    }
    return [...visible,...retained];
  }
  function providerState(c){return c.localOnly?(c.deleted?'deleted':'unavailable'):state.listSource!=='live_api'?'unknown':c.archived?'archived':'active';}
  function chatIntegrity(c){const e=state.chatVaultEvidence;return e&&e.dir===state.directory&&e.context===contextGeneration&&e.value?.account_id===state.scope?.accountId&&e.value.records?.[c.id]?(e.value.integrity?.[c.id]||'unverified'):null;}
  function chatProjection(c){const p=CAEProviderUIProfiles.chatgpt.chatView(c,{currency:chatArchiveStatus(c),remote:providerState(c)}),delivery=chatDelivery(c);return {...p,requiredCaptureContract:providers.get(state.scope?.providerId||'chatgpt')?.dialogueCaptureRevision,captureContractRevision:state.chatVaultEvidence?.value?.records?.[c.id]?.captureContractRevision??null,indexed:!!chatIntegrity(c),integrity:chatIntegrity(c),integrityCheckedAt:state.chatVaultEvidence?.value?.checkedAt?.[c.id]??null,integritySource:state.chatVaultEvidence?.value?.integritySource?.[c.id]??null,captureComplete:chatIntegrity(c)==='verified'?state.chatVaultEvidence?.value?.captureComplete?.[c.id]??null:null,captureCoverage:chatIntegrity(c)==='verified'?state.chatVaultEvidence?.value?.captureCoverage?.[c.id]??null:null,selectable:!!delivery,localExport:U.canDownloadSavedMarkdown(c,localArchiveAvailable(c)),note:[p.note,U.localArchiveNote(c,{vault:$('outputFolder').checked,format:CAEArchiveViews.documentFormat(),localAvailable:localArchiveAvailable(c)})].filter(Boolean).join(' · ')};}
  function filteredChats(){return CAEArchiveViews.chatFilter(visibleWorkspaceChats(),chatProjection,CAEArchiveViews.chatFilters());}
  function refreshSelectionUi(){
    const ids=filteredChats().filter(c=>chatDelivery(c)).map(c=>c.id),v=U.selection(ids,state.selected);
    $('selectAll').checked=v.checked;$('selectAll').indeterminate=v.mixed;$('selectAll').disabled=!selectionReady()||state.busy||!ids.length;
    refreshButtons();
  }
  function renderChats(){
    const rows=visibleWorkspaceChats(),retained=rows.filter(c=>c.localOnly).length;
    const renderedContext=contextGeneration;
    $('chatProviderState').title='Vault currency and provider archive status are independent.';
    $('chatArchiveHint').textContent=(retained?retained+' saved chat(s) awaiting provider verification. ':'')+(!state.listComplete&&state.listSource==='live_api'?'Provider inventory incomplete. ':'')+'Current dialogue contract; graph coverage and unverified originals are reported separately.';
    $('chatArchiveHint').classList.toggle('hidden',!rows.length||!$('chatArchiveHint').textContent.trim());
    const projects=state.projects.filter(p=>ChatArchivePaths.isProject(p.id)).map(p=>({...p,id:ChatArchivePaths.canonical(p.id)}));
    CAEArchiveViews.chatList({provider:"chatgpt",selection:()=>state.selected,account:state.listAccountId===state.scope?.accountId?state.listAccountId:null,redraw:renderChats,current:()=>renderedContext===contextGeneration&&state.listAccountId===state.scope?.accountId,rows,projects,project:chatProjection,archiveLabel:'Archived (OpenAI)',emptyProjects:false,selected:new Set([...state.selected,...[...state.selectedProjects].map(id=>'project:'+id)]),collapsed:state.collapsed,collapseInitialized:state.archiveCollapseInitialized,disabled:!selectionReady()||state.busy,onProject:openConfigurationProject,onMoveRestored:(id,unlisted)=>trashController?.moveRestored(id,unlisted),onLocalExport:id=>{if(renderedContext!==contextGeneration||!selectionReady()||state.busy||manualSubmitting)return;const c=visibleWorkspaceChats().find(x=>x.id===id);if(!U.canDownloadSavedMarkdown(c,c&&localArchiveAvailable(c)))return;exportChats([{...c,localArchive:true}],{mode:'all',destination:'download',documentFormat:'markdown',selectionCount:1,selectedProjects:[],selectionOmitted:true}).catch(fail);},onToggle:id=>{state.collapsed.has(id)?state.collapsed.delete(id):state.collapsed.add(id);renderChats();},onSelect:(ids,on)=>{if(renderedContext!==contextGeneration||!selectionReady()||state.busy)return;let chats=false,projects=false;for(const id of ids){if(id.startsWith('project:')){on?state.selectedProjects.add(id.slice(8)):state.selectedProjects.delete(id.slice(8));projects=true;}else{on?state.selected.add(id):state.selected.delete(id);chats=true;}}if(chats)saveSelection('chats');if(projects)saveSelection('projects');renderChats();}});
    state.archiveCollapseInitialized=true;refreshSelectionUi();
  }
  function showCachedChatList(data,account,source){
    if(!Array.isArray(data?.items)||state.scope?.accountId!==account||state.listLoadedAt>0)return false;
    // Selection is by stable chat ID, never by title; preserve existing choices.
    state.chats=data.items;state.projects=data.projects||[];state.listAccountId=account;
    state.listSource=source||'saved';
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
        if((v?.items?.length||v?.vault&&Array.isArray(v.items))&&showCachedChatList(v,account,v.source||'Vault')){
          const C=globalThis.CAEUIChatListCache;
          chrome.storage.local.set({[C.key(account)]:C.envelope(account,v.source,v.items,v.projects)}).catch(()=>{});
        }else if(state.listAccountId===account&&state.chats.length)renderChats();
        return v;
      }catch(e){if(valid()){state.chatVaultEvidence=null;if(state.chats.length)renderChats();log('WARNING: Vault chat index unavailable: '+e.message);}return null;}
      finally{if(state.chatVaultRead===read)state.chatVaultRead=null;}
    })();state.chatVaultRead=read;return read.promise;
  }
  async function refreshChatAfterCommit(){
    const account=state.scope?.accountId,dir=state.directory,context=contextGeneration;
    if(!account||!dir)return;
    await state.chatVaultRead?.promise?.catch(()=>{});
    if(state.scope?.accountId!==account||state.directory!==dir||contextGeneration!==context)return;
    await refreshChatVault(true);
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
      status(state.chats.length?'Refreshing conversations; saved list remains available…':'Loading conversations…','export/all');
      const listPort=state.port,listScope=account;
      const data=await call('CAE_LIST',{},p=>status(p.detail,'export/all'));
      if(state.port!==listPort||state.scope?.accountId!==listScope||data.scope?.accountId!==listScope)
        throw Error('Workspace changed. Discarded the old chat list.');
      state.scope=data.scope;state.warnings=data.warnings||[];
      state.chats=data.items||[];state.projects=data.projects||[];
      state.listAccountId=listScope;state.listLoadedAt=Date.now();state.listSource='live_api';state.listComplete=data.inventory_complete===true;
      // A refreshed inventory can be incomplete; absence is not deselection.
      $('scope').textContent=globalThis.CAEProviderUIProfiles?.chatgpt?.scopeLine(data.scope)||`${data.scope.display} · ${String(listScope).slice(0,8)}`;
      $('listSummary').textContent=`${state.chats.length} current chats in ${state.projects.length} projects. ${state.warnings.length?'Warnings: '+state.warnings.length:''}`;
      for(const w of state.warnings)log('WARNING: '+w);
      renderChats();status(`Updated list: ${state.chats.length} conversations.`,'export/all');
      // This UI-only metadata cache never writes to Vault and cannot change
      // Chat Archive Exporter indexes or the underlying export semantics.
      const C=globalThis.CAEUIChatListCache;
      if(C){const cached=C.envelope(listScope,'live_api',state.chats,state.projects);
        chrome.storage.local.set({[C.key(listScope)]:cached}).catch(e=>log('WARNING: Could not cache chat list: '+e.message));}
    }catch(error){
      if(state.scope?.accountId!==account)return;
      if(state.chats.length){
        status('Showing saved chat list. Could not update from ChatGPT: '+error.message,'export/all');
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
    return CAEStorageStatus.fileKey({local:libraryLocalState(f),eligible:libraryEligible(f),failed:f.archive?.status==='failed',sourceVerified:f.source_copy_verified,sourceUnverified:state.vaultPermission!=='granted'||!!state.libraryLoadError,source:f.managed_by_project_sources});
  }
  function renderLibrary(){
    const catalog=state.libraryAccountId===libraryAccount()?state.library:null;
    if(!catalog){$('libraryGroups').replaceChildren();$('librarySummary').textContent=state.libraryLoadError?'Saved inventory unavailable: '+state.libraryLoadError:state.libraryRefresh?'Loading saved inventory…':'No saved inventory for this workspace.';$('libraryCount').textContent='No inventory loaded.';libraryVisible=[];refreshButtons();return;}
    const activeItems=catalog.items.filter(f=>!f.local_trash&&!f.local_purged),summary={...catalog.summary,total:activeItems.length,library_files:activeItems.filter(f=>!f.source_only).length,project_source_only:activeItems.filter(f=>f.source_only).length};
    $('librarySummary').textContent=`${summary.total||0} records (${summary.library_files||0} in Library, ${summary.project_source_only||0} Source-only) - ${catalog.status||'unknown'} - ${summary.project_source_excluded||0} verified Source copies excluded`;
    const project=f=>CAEProviderUIProfiles.chatgpt.fileView(f,{local:libraryLocalState(f),eligible:libraryEligible(f),statusKey:libraryBadge(f)});
    const renderedContext=contextGeneration;
    libraryVisible=CAEArchiveViews.fileList({rows:catalog.items,project,selected:state.librarySelected,collapsed:libraryCollapsed,disabled:!selectionReady()||!!state.libraryJob?.job?.active,warnings:catalog.warnings,
      onToggle:id=>{libraryCollapsed.has(id)?libraryCollapsed.delete(id):libraryCollapsed.add(id);renderLibrary();},onSelect:(ids,on)=>{if(renderedContext!==contextGeneration||!selectionReady()||state.libraryJob?.job?.active)return;for(const id of ids)on?state.librarySelected.add(id):state.librarySelected.delete(id);saveSelection('resources');renderLibrary();}});
    refreshButtons();
  }
  function libraryAccount(){return state.scope?.accountId||state.lastVerifiedWorkspace?.accountId||null;}
  let popupLibraryDraft=null,popupMonitoringApplying=false;
  function quickLibraryDirty(){return !!popupLibraryDraft&&popupLibraryDraft.account===state.scope?.accountId&&popupLibraryDraft?.dir===state.directory&&popupLibraryDraft?.enabled!==!!(state.libraryJob?.enabled||state.libraryJob?.enableAfter);}
  function refreshLibraryControls(){
    const raw=state.libraryJob,j=U.status.historical(raw)&&!raw?.enabled&&!raw?.job?.active?null:raw,active=!!j?.job?.active,verified=state.scope?.observed&&state.scope?.accountId===libraryAccount();
    $('libraryStop').disabled=!(active||j?.enabled);
    $('libraryResume').classList.toggle('hidden',!j?.job||!['waiting_for_tab','permission_required','error','retry_wait','cooldown'].includes(j.job.status));
    const pending=pendingRestore();
    U.paintFileMonitorSettings(document,U.monitorSettingsPolicy(legacyDescriptor),{known:!!verified,bound:!!historyUI?.ready?.(),busy:popupMonitoringApplying||state.librarySubmitting,enabled:j?.enabled||j?.enableAfter,blocked:onboardingBlocked()});
    if(popupLibraryDraft&&(popupLibraryDraft.account!==state.scope?.accountId||popupLibraryDraft.dir!==state.directory||migrationHeld()))popupLibraryDraft=null;
    if(!pending||migrationHeld())$('libraryMonitor').checked=quickLibraryDirty()?popupLibraryDraft.enabled:!migrationHeld()&&!!(j?.enabled||j?.enableAfter);
    updateSyncApply();
    $('libraryPickVault').disabled=!canReselectVault();
    $('libraryGrantVault').classList.toggle('hidden',!state.directory||state.vaultPermission==='granted'&&!vaultRepairNeeded());
    $('libraryVaultName').textContent=state.directory?`Vault: ${state.directory.name} (${state.vaultPermission})`:'Choose a Vault before starting.';
    const coverage=U.selectionCoverage(state.librarySelected,eligibleResourceIds(),libraryVisible.filter(libraryEligible).map(f=>f.id));
    $('libraryArchive').disabled=onboardingBlocked()||!selectionReady()||!verified||active||state.librarySubmitting||!j?.baseline_at||state.librarySelected.size===coverage.unresolved.length;
    $('libraryClear').disabled=!selectionReady()||active||state.librarySubmitting||!state.librarySelected.size;
    $('librarySelectAll').disabled=!selectionReady()||active||!state.library;
    const eligibleIds=new Set(libraryVisible.filter(libraryEligible).map(f=>f.id));
    for(const box of $('libraryGroups').querySelectorAll('.library-file-checkbox'))box.disabled=!selectionReady()||active||!eligibleIds.has(box.dataset.fileId);
    const visibleIds=libraryVisible.filter(libraryEligible).map(f=>f.id),sel=U.selection(visibleIds,state.librarySelected);
    $('librarySelectAll').checked=sel.checked;$('librarySelectAll').indeterminate=sel.mixed;
    const hiddenCount=coverage.hidden.length;
    $('librarySelectedCount').textContent=`${state.librarySelected.size} selected`+(hiddenCount?` (${hiddenCount} hidden by filters)`:'')+(coverage.unresolved.length?` (${coverage.unresolved.length} not currently verified or eligible; excluded from this export)`:'');
    const job=j?.job,saved=state.sharedActivity?.account_id===libraryAccount()?state.sharedActivity.library:null;
    $('refreshLibrary').textContent=state.libraryAccountId===libraryAccount()&&state.library?'Refresh inventory':'Start inventory';
    const useSaved=saved&&!j?.enabled&&!job?.active&&(!job||!job.finished_at||Date.parse(saved.finished_at)>Date.parse(job.finished_at));
    $('libraryJobStatus').textContent=U.status.historical(raw)&&!j?U.status.librarySummary(U.status.library(raw)):useSaved?saved.summary:job||j?.enabled?U.status.librarySummary(U.status.library(j)):state.library?'Saved inventory loaded.':'No inventory yet. Enable file monitoring or start an inventory.';
  }
  function applyLibraryState(j,account){
    if(libraryAccount()!==account)return;
    state.libraryStatusAccount=account;state.libraryJob=j;
    if(U.status.historical(j))j=null;
    if(!j||j.catalog===null){state.library=null;state.libraryAccountId=null;state.libraryCatalogRevision=-1;renderLibrary();}
    if(j?.catalog){
      state.library=j.catalog;state.libraryAccountId=account;state.libraryCatalogRevision=j.catalog_revision;
      const archived=new Set(j.catalog.items.filter(libraryArchived).map(x=>x.id));
      // Preserve the previous behavior for positively verified saved originals,
      // but never remove choices because an inventory was absent or incomplete.
      let removed=false;if(selectionReady())for(const id of archived)removed=state.librarySelected.delete(id)||removed;
      if(removed)saveSelection('resources');renderLibrary();
    }
    refreshButtons();refreshLibraryControls();uiRefresh();
  }
  async function refreshLibraryState(includeCatalog=false,updateAPI=false){
    const account=libraryAccount();if(!account)return;
    if(state.libraryRefresh){await state.libraryRefresh;if(includeCatalog)return refreshLibraryState(true,updateAPI);return;}
    const context=contextGeneration,dir=state.directory,valid=()=>libraryAccount()===account&&contextGeneration===context&&state.directory===dir;
    const operation=(async()=>{
      let j=await archiveCommand('library','inspect',{accountId:account,withCatalog:includeCatalog});
      if(!valid())return;
      if(j&&!includeCatalog&&j.catalog_revision!==state.libraryCatalogRevision)j=await archiveCommand('library','inspect',{accountId:account,withCatalog:true});
      if(!valid())return;
      applyLibraryState(j,account);
      // Only a live verified binding may load the disk snapshot; a cached
      // workspace name or an old account's directory cannot authorize it.
      if(!onboardingBlocked()&&includeCatalog&&dir&&dir===state.directory&&state.vaultPermission==='granted'&&providers.verified(state.scope,account)&&!state.currentContextPending&&!j?.job?.active&&Number.isInteger(state.tab?.id)){
        const options={accountId:account,display:state.scope.display,identity:state.scope.archiveIdentity||null,tabId:state.tab.id};
        try{
          j=await archiveCommand('library','hydrate',{options});
          if(!valid()||dir!==state.directory)return;
          state.libraryLoadError=null;applyLibraryState(j,account);
          // Paint the existing catalog before starting the optional one-shot
          // metadata update. Never create the first baseline automatically.
          if(updateAPI&&j?.baseline_at&&j.catalog&&state.mode==='library'&&uiView==='export'){
            status('Saved inventory loaded from Vault. Checking for updates if due.','export/library');
            j=await archiveCommand('library','refreshOnce',{options});
            if(!valid()||dir!==state.directory)return;applyLibraryState(j,account);
            status(j?.job?.active?'Saved inventory displayed; checking API for updates.':'Saved inventory loaded from Vault.','export/library');
          }else if(updateAPI&&!j?.catalog)status('No saved inventory. Use Start inventory.','export/library');
        }catch(e){if(valid()&&dir===state.directory){state.libraryLoadError=e.message;renderLibrary();if(updateAPI)status(state.library?'Showing saved inventory; update unavailable.':'Could not read the saved inventory: '+e.message,'export/library');}}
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
    const scope=state.scope?{...state.scope}:null,tabId=state.tab?.id,dir=state.directory,monitor=form.appliedStart()??prefs.monitorOnStart;
    state.librarySubmitting=true;refreshButtons();
    try{
      if(!scope?.observed||!scope.accountId||!tabId)throw Error('Connect the active ChatGPT workspace first.');
      if(!dir)throw Error('Choose a Vault first.');
      await globalThis.CAEVaultAccess.verifyBound(legacyDescriptor.id,scope.accountId,dir);
      if(state.scope?.accountId!==scope.accountId||state.tab?.id!==tabId)throw Error('Workspace changed before inventory acceptance.');
      state.libraryJob=await archiveCommand('library','start',{options:{accountId:scope.accountId,display:scope.display,identity:scope.archiveIdentity||null,tabId,monitor,requireBoundVault:true}});
      status('Library inventory accepted. You may switch sections or close this interface.');
      await refreshLibraryState(true);
    }catch(e){fail(e);}finally{state.librarySubmitting=false;refreshButtons();}
  }
  async function archiveLibrarySelection(){
    if(state.librarySubmitting)return;
    try{
      if(!selectionReady())throw Error('Reconnect the original workspace first.');
      const ids=U.verifiedSelection(state.librarySelected,eligibleResourceIds()),account=state.scope.accountId,tabId=state.tab?.id,dir=state.directory,g=contextGeneration;
      if(!ids.length||!dir)throw Error('Select eligible resources and connect the Vault first.');
      state.librarySubmitting=true;refreshButtons();
      await globalThis.CAEVaultAccess.verifyBound(legacyDescriptor.id,account,dir);
      if(g!==contextGeneration||!selectionReady()||state.scope.accountId!==account||state.directory!==dir)throw Error('Workspace or Vault changed.');
      state.libraryJob=await archiveCommand('library','submitArchive',{options:{accountId:account,tabId,ids}});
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
      const result=await archiveCommand('access','ready',{accountId});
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
  function refreshLocalEditPolicy(){if(!CAEArchiveViews.localEditPolicyControl)return;refreshLocalEditPolicy.control ||= CAEArchiveViews.localEditPolicyControl(()=>ChatArchiveVault,()=>({dir:state.directory,account:state.scope?.accountId,ready:!state.currentContextPending&&providers.verified(state.scope)&&state.vaultPermission==='granted'}),status);refreshLocalEditPolicy.control();}
  async function refreshVaultStatus(readback='') {
    // A handoff/focus event arriving during a probe must not be swallowed by
    // that older probe. Re-read the verified workspace binding afterwards.
    if(vaultStatusRun){if(!readback)return vaultStatusRun;await vaultStatusRun.catch(()=>{});return refreshVaultStatus(readback);}
    let dir=state.directory,observed=null,bindingChanged=false;const account=state.scope?.accountId,context=contextGeneration;
    const current=()=>dir===state.directory&&account===state.scope?.accountId&&context===contextGeneration;
    const operation=(async()=>{
      if(readback&&providers.verified(state.scope,account)&&!state.currentContextPending&&!state.busy&&!manualSubmitting&&!state.librarySubmitting&&(!vaultRecoveryRunning||readback==='grant_readback')){
        try{
          const v=await globalThis.CAEVaultAccess.refreshLookup(legacyVault,account,dir);
          if(!current()||state.currentContextPending||state.busy||manualSubmitting||state.librarySubmitting||vaultRecoveryRunning&&readback!=='grant_readback')return;
          bindingChanged=v.dir!==dir&&(!!v.dir!==!!dir||v.dir&&dir&&await globalThis.CAEVaultAccess.compareRoot(legacyVault,dir,v.dir)!=='same');
          if(!current())return;
          if(bindingChanged){state.chatVaultEvidence=null;state.chatVaultAt=0;restored=null;restoreChecked=null;holderReadyKey='';holderReadyAt=0;state.sharedActivity=null;
            state.sync=null;state.syncLoaded=false;state.libraryJob=null;state.library=null;state.libraryAccountId=null;state.libraryCatalogRevision=-1;
            renderLibrary();U.paintMonitor(document,U.status.monitor(null));}

          dir=state.directory=v.dir;state.vaultCandidate=v.candidate;observed=v.permission;
        }catch(e){if(!current())return;observed={state:'error',errorName:connectionCode(e)};log('WARNING: Vault binding readback: '+e.message);}
      }
      if(!current())return;
      const previous=state.vaultPermission;
      const report=(permission,errorName)=>globalThis.ChatArchiveVaultDiagnostics?.appendFor('chatgpt',account,'ui_vault_readback_'+SURFACE,{panel:permission,panelErrorName:errorName,stage:readback||'refresh'}).catch(()=>{});
      const button=$('authorizeVault'),picker=$('pickFolder');
      picker.disabled=!canReselectVault();
      if(!dir){
        picker.textContent='Choose Vault\u2026';
        $('folderStatus').textContent=state.vaultCandidate?'A saved Vault is available. Connect it to the verified workspace.':'No directory handle selected. Choose the existing Vault to reconnect it.';
        state.vaultPermission='no_handle';button.textContent='Connect Vault';button.classList.toggle('hidden',!state.vaultCandidate);button.disabled=!providers.verified(state.scope)||state.currentContextPending;
        notifyPanelPermission('no_handle');report(observed?.state==='error'?'error':'no_handle',observed?.errorName);return;
      }
      picker.textContent='Change Vault\u2026';
      let permission=observed;try{if(!permission)permission=await deadline(ChatArchiveVault.permissionState(dir),'Vault permission check',8000);}catch(e){permission={state:'error',errorName:connectionCode(e)};}
      // Ignore a stale async result from a different workspace/directory.
      if(!current())return;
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
      button.textContent=U.vaultPresentation({dir,candidate:state.vaultCandidate,permission:permission.state,verified:providers.verified(state.scope),repair:vaultRepairNeeded(),surface:SURFACE}).authorizeLabel;
      picker.textContent=vaultBindingActive()&&vaultRepairNeeded()?'Reselect original Vault…':'Change Vault…';
      const manualNeedsAccess=manualJob?.active&&!manualJob.typedVault&&manualJob.destination==='vault'&&manualJob.accountId===account;
      button.classList.toggle('hidden',permission.state==='granted'&&!vaultRepairNeeded());
      button.disabled=!providers.verified(state.scope)||state.currentContextPending;
      if(manualNeedsAccess&&providers.verified(state.scope)&&!state.currentContextPending)button.disabled=false;
      notifyPanelPermission(permission.state);report(permission.state,permission.errorName);
      if(permission.state==='granted'&&account)await refreshOnboarding(dir,account);
      if(permission.state==='granted'&&state.sync?.enabled&&!migrationHeld()){
        await retainGrantedVault(previous!=='granted').catch(error=>
          log('WARNING: Could not confirm Vault handle retention: '+error.message));
      }
    })().finally(()=>{
      if(vaultStatusRun===operation)vaultStatusRun=null;
      uiRefresh();renderOnboarding();if(uiView==='settings')refreshLocalEditPolicy();readTrash().catch(()=>{});
      if(state.mode==='all'&&uiView==='export'&&state.chats.length){renderChats();if(!state.currentContextPending)refreshChatVault().catch(()=>{});}
      if(!current())refreshVaultStatus().catch(()=>{});else if(bindingChanged)Promise.allSettled([refreshSync(true),refreshLibraryState(true),refreshSharedActivity(true)]);
    });
    vaultStatusRun=operation;return operation;
  }
  async function restoreFolder() {
    try { const restored=await deadline(legacyVault.restoreDirectory(),'Saved Vault lookup',8000);if(!state.vaultCandidate)state.vaultCandidate=restored; }
    catch (e) { log('Vault directory handle could not be restored: ' + (e.message || e)); }
    await refreshVaultStatus();
  }
  $('disconnectVault')?.addEventListener('click',()=>disconnectVault().catch(fail));
  async function assertVaultIdle(account){
    const stateOfBinding=await syncCommand('CAE_ARCHIVE_JOB',{kind:'binding',action:'inspect',options:{provider:legacyDescriptor.id,account,tabId:state.tab?.id}});
    return globalThis.CAEVaultAccess.requireIdle(stateOfBinding);
  }
  async function disconnectVault(){
    const dir=state.directory,account=state.scope?.accountId,context=contextGeneration;
    const check=()=>{if(!dir||!account||state.directory!==dir||context!==contextGeneration||!providers.verified(state.scope,account)||state.currentContextPending||vaultBindingActive()||state.busy||manualSubmitting||state.librarySubmitting)throw Error('Pause monitoring and finish pending operations before disconnecting.');};
    check();const observe=CAEUIVaultDialog.diagnostics({provider:legacyDescriptor.id,account,surface:SURFACE});if(!await CAEUIVaultDialog.confirm({kind:'disconnect',folder:dir.name,workspace:legacyDescriptor.displayName+' · '+(state.scope.display||account),observe,perform:()=>{check();return true;}}))return;
    await globalThis.CAEVaultAccess.disconnect(legacyVault,account,dir,{check,assertIdle:()=>assertVaultIdle(account)});
    if(context!==contextGeneration||state.scope?.accountId!==account)return;
    state.directory=null;state.sharedActivity=null;state.library=null;state.libraryAccountId=null;state.libraryCatalogRevision=-1;state.chatVaultEvidence=null;state.chatVaultAt=0;state.vaultPermission='no_handle';holderReadyKey='';holderReadyAt=0;restored=null;restoreChecked=null;
    await refreshVaultStatus();await Promise.allSettled([refreshSync(true),refreshLibraryState(true)]);await U.invalidateVault();status(CAEUIStrings.t('vault_disconnected'));
  }
  $('vaultFolderInfo')?.addEventListener('click',()=>{if(state.directory)status('Selected folder: '+state.directory.name+'. Open it in your file manager; Chromium does not expose its absolute path or a native Open Folder action.');});
  async function selectFolder() {
    const active=vaultBindingActive(),previous=state.directory,account=providers.verified(state.scope)&&!state.currentContextPending?state.scope.accountId:null,context=contextGeneration;
    if(active&&!canReselectVault())throw Error('Pause active jobs before changing the Vault. Reselection is available when access needs repair.');
    if(SURFACE==='popup'){openPanel('settings');return;}
    const stillHere=()=>context===contextGeneration&&(!account||providers.verified(state.scope,account)&&!state.currentContextPending);
    const beforePick=()=>{
      if(!stillHere()||state.directory!==previous||vaultBindingActive()!==active||active&&!canReselectVault()||state.busy||manualSubmitting||state.librarySubmitting)throw Error('Workspace or active jobs changed. Review Vault settings again.');
    };
    const observe=CAEUIVaultDialog.diagnostics({provider:legacyDescriptor.id,account,surface:SURFACE});
    const dir=await CAEUIVaultDialog.chooseDirectory({confirmChange:!!previous&&!active,folder:previous?.name,workspace:legacyDescriptor.displayName+' · '+(state.scope?.display||account||''),beforePick,observe});
    if(!dir){if(stillHere())status(CAEUIStrings.t('vault_selection_cancelled'));return;}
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
        const m=manualJob?.active&&!manualJob.typedVault&&manualJob.destination==='vault'&&manualJob.accountId===account?manualJob:null;
        if(manualJob?.active&&!manualJob.typedVault&&manualJob.destination==='vault'&&!m)throw Error('Activate the workspace of the pending manual job first.');
        const library=state.libraryJob?.account_id===account&&(state.libraryJob.enabled||state.libraryJob.job?.active);
        if(m)await ChatArchiveVault.verifySameDirectory(await ChatArchiveManualStore.directory(m.id),dir);
        if(library)await ChatArchiveVault.verifySameDirectory(await ChatArchiveLibraryStore.directory(account),dir);
        const p=await ChatArchiveVault.permissionState(dir);
        if(p.state!=='granted')throw Error('Fresh directory access could not be verified ('+(p.errorName||p.state)+'). Try the picker in persistent Settings.');
        if(!stillHere())throw Error('Workspace changed during Vault recovery.');
        await ChatArchiveVault.rememberWorkspaceDirectory(account,dir);
        await ChatArchiveVault.rememberDirectory(dir);
        if(library)await ChatArchiveLibraryStore.bind(account,dir);
        if(m)await ChatArchiveManualStore.bind(m.id,dir);
        if(!stillHere())throw Error('Workspace changed after recovery. Activate the original workspace.');
        state.directory=dir;state.vaultCandidate=dir;state.vaultPermission='granted';state.vaultErrorName=null;holderReadyKey='';holderReadyAt=0;
      }finally{release();}
      await refreshVaultStatus();
      const recovery=await recoverLinkedAccess(account,context);
      await refreshLibraryState(true,state.mode==='library'&&uiView==='export').catch(()=>{});refreshSharedActivity(true).catch(()=>{});
      refreshLibraryControls();await U.invalidateVault();status(recovery?.failures?.length?'Original Vault reselected; background recovery incomplete. See Access Diagnostics.':'Original Vault reselected. Settings, enrollment date and accepted jobs retained.');return;
    }
    if(account){
      const check=()=>{if(!stillHere()||state.directory!==previous||vaultBindingActive()||state.busy||manualSubmitting||state.librarySubmitting)throw Error('Workspace or active jobs changed during selection.');};
      await globalThis.CAEVaultAccess.changeBinding(legacyVault,account,previous,dir,{check,assertIdle:()=>assertVaultIdle(account)});
      if(!stillHere())return;state.directory=dir;state.syncLoaded=false;updateSyncApply();state.sharedActivity=null;state.chatVaultEvidence=null;state.chatVaultAt=0;state.library=null;state.libraryAccountId=null;state.libraryCatalogRevision=-1;
    }else{await ChatArchiveVault.rememberDirectory(dir);if(!providers.verified(state.scope))state.directory=null;}
    restored=null;restoreChecked=null;state.vaultCandidate=dir;
    await refreshVaultStatus();await refreshSync(true).catch(()=>{});refreshLibraryControls();await discoverPreferences();
    await refreshLibraryState(true,state.mode==='library'&&uiView==='export').catch(()=>{});refreshSharedActivity(true).catch(()=>{});
    let recovery=null;if(account&&stillHere()&&state.directory===dir)recovery=await recoverLinkedAccess(account,context);
    await U.invalidateVault();status(recovery?.failures?.length?'Vault selected; background recovery incomplete. See Access Diagnostics.':state.directory===dir?'Vault selected. Existing files and indexes will be reused.':'Vault selected. Verify ChatGPT and connect it to this workspace.');
  }
  let vaultRecoveryRunning=false;
  async function recoverLinkedAccess(account,context){
    if(context!==contextGeneration||!providers.verified(state.scope,account)||state.currentContextPending)throw Error('Workspace changed during Vault recovery.');
    return archiveCommand('access','recover',{accountId:account,tabId:state.tab?.id});
  }
  async function grantVaultAccess() {
    if(vaultRecoveryRunning)return;
    if(!providers.verified(state.scope)||state.currentContextPending)throw Error('Reconnect ChatGPT and verify the workspace before reconnecting its Vault.');
    const A=globalThis.CAEVaultAccess,previous=state.directory,dir=previous||state.vaultCandidate,account=state.scope.accountId,context=contextGeneration;
    const action=A.reconnectAction({dir:previous,candidate:state.vaultCandidate,permission:state.vaultPermission});
    const check=()=>{if(context!==contextGeneration||!providers.verified(state.scope,account)||state.currentContextPending)throw Error('Workspace changed during Vault connection.');};
    globalThis.ChatArchiveVaultDiagnostics?.appendFor('chatgpt',account,'ui_vault_recovery',{panel:state.vaultPermission,stage:action}).catch(()=>{});
    if(action==='pick')return selectFolder();
    if(!previous&&vaultBindingActive())throw Error('Original Vault binding missing. Resolve the existing jobs before connecting a different root.');
    vaultRecoveryRunning=true;
    try{
      let h=dir;
      if(action==='grant'){
        await A.grant(ChatArchiveVault,dir);check();
        await A.persist(ChatArchiveVault,account,dir,{check,original:previous||null});
      }else h=await A.boundGranted(ChatArchiveVault,account,previous);
      check();state.directory=h;state.vaultCandidate=h;
      holderReadyKey='';holderReadyAt=0;
      const result=await recoverLinkedAccess(account,context);check();
      await Promise.allSettled([refreshSync(),refreshManual(),refreshLibraryState(true,state.mode==='library'&&uiView==='export')]);check();
      await refreshVaultStatus('grant_readback');check();refreshLibraryControls();await discoverPreferences();refreshSharedActivity(true).catch(()=>{});
      await U.invalidateVault();status(state.vaultPermission!=='granted'?'Vault write access could not be verified here after reconnection. See Access Diagnostics.':result?.failures?.length||vaultRepairNeeded()?'Vault permission granted; background recovery incomplete. See Access Diagnostics.':'Vault access verified; accepted jobs may resume.');
    }finally{vaultRecoveryRunning=false;refreshVaultStatus().catch(()=>{});}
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
  let manualJob = null, manualSubmitting = false, manualRefresh = null;
  function showManual(j) {
    manualJob = j;configurationObserveJob(j);
    if (!j||j.accountId!==libraryAccount()) {if(!state.listLoading)markBusy(!!j?.active);uiRefresh();return;}
    if(j.active&&!j.typedVault&&j.destination==='vault'&&j.accountId===state.scope?.accountId)refreshVaultStatus('manual_binding_readback').catch(e=>log('Could not read current Vault binding: '+e.message));
    const busy = !!j.active;
    if (state.busy !== busy && !state.listLoading) markBusy(busy);
    $('progress').classList.remove('hidden');
    const sourcePhase = j.phase === 'sources';
    $('progress').max = Math.max(1, sourcePhase ? j.totalSources : j.totalChats);
    $('progress').value = sourcePhase ? j.sourcesDone : j.chatsDone;
    if(j.migration){$('progress').max=Math.max(1,j.migration.total);$('progress').value=j.migration.done;}
    const userCanceled=U.userCanceledDownload(j);
    const unsaved=j.destination==='download'&&j.status==='completed_not_saved';
    U.paintManual(document,U.status.manual(j));
    $('cancel').classList.toggle('hidden', !busy);
    $('cancel').disabled = !!j.cancelRequested;
    const retryAccess=j.typedVault&&['permission_required','waiting_for_tab','authorization_required'].includes(j.status);
    $('retryManual').classList.toggle('hidden', !retryAccess&&!['download_failed','delivery_uncertain','storage_error','error','typed_paused'].includes(j.status));
    $('manualHint').textContent = j.typedVault&&j.status==='permission_required'
      ? 'Reconnect the original Vault v3 in Settings, then retry. The accepted folder stays pinned.'
      : unsaved
      ? 'Selection processed; no browser file was saved. The job is closed and another export may start. Vault access was not changed.'
      : userCanceled
        ? 'You canceled the browser Save dialog. This does not affect Vault access. Use Retry delivery if you want the ZIP, or Stop export to discard the pending job.'
      : busy
        ? 'Accepted job runs independently. You may close this panel. A live ChatGPT tab in the original workspace is needed for pending downloads from ChatGPT.'
        : (j.destination === 'download' && j.status.startsWith('completed') ? 'Browser download completed.' : 'No manual job is running.');
    uiRefresh();
  }
  function refreshManual() {
    if (manualRefresh) return manualRefresh;
    const p = archiveCommand('manual','inspect').then(j => { if (!manualSubmitting) showManual(j); }).finally(()=>{if(manualRefresh===p)manualRefresh=null;});
    manualRefresh=p;return p;
  }
  async function exportChats(items,options={}) {
    if(options.reviewBinding)maintenanceCheck(options.reviewBinding);
    if (state.busy || manualSubmitting){if(options.reviewBinding)throw Error('Finish the current export first.');return;}
    if (!items.length&&!(options.selectedProjects??[...state.selectedProjects]).length) { status('No verified conversations or Projects selected.'); return; }
    if (!state.scope?.observed || !state.scope?.accountId) { status('Connect to a verified workspace first.'); return; }
    manualSubmitting=true;markBusy(true);
    const destination=options.destination||($('outputFolder').checked?'vault':'download'),exportMode=options.mode||state.mode,documentFormat=options.documentFormat||globalThis.CAEArchiveViews?.documentFormat?.()||'markdown';
    const boundScope={...state.scope},boundTab=state.tab?.id,boundContext=contextGeneration;
    const isSelection=exportMode==='all'&&Number.isSafeInteger(options.selectionCount)&&!options.forceRefresh;
    const selectedProjects=exportMode==='all'&&!options.forceRefresh?(options.selectedProjects??[...state.selectedProjects]):[],projectSnapshot=state.projects.map(p=>({...p})),totalChats=visibleWorkspaceChats().filter(c=>!c.localOnly&&(!c.locallyRestored||c.providerVerified)).length;
    const requestId=crypto.randomUUID();
    try {
      const M=globalThis.CAEManualCommands;
      const {job:j}=await M.submit({requestId,provider:legacyDescriptor.id,account:boundScope.accountId,
        accountId:boundScope.accountId,display:boundScope.display,identity:boundScope.archiveIdentity||null,tabId:boundTab,
        destination,mode:exportMode,requireBoundVault:destination==='vault',...(options.branchNode?{branchNode:options.branchNode}:{}),...(destination==='download'&&documentFormat!=='markdown'?{documentFormat}:{}),items:items.map(x=>({...x})),projects:projectSnapshot,
        ...(options.exportSelection?{exportSelection:structuredClone(options.exportSelection)}:{}),
        ...(exportMode==='all'&&destination==='download'?{batchPreferences:{...exportPrefs,completeConversation:true}}:{}),
        selectedProjectIds:selectedProjects,forceRefresh:options.forceRefresh===true,
        ...(Number.isSafeInteger(options.selectionCount)?{selectionCount:options.selectionCount,listCount:totalChats}:{}),
        fullWorkspace:!options.forceRefresh&&exportMode==='all'&&(options.explicitFullSnapshot===true||!options.selectionOmitted&&state.listComplete===true&&totalChats>0&&items.length===totalChats)},{
        context:()=>{
          if(options.reviewBinding)maintenanceCheck(options.reviewBinding);
          return {provider:legacyDescriptor.id,account:state.scope?.accountId,tabId:state.tab?.id,epoch:contextGeneration,
            currentId:state.scope?.currentId,dir:state.directory,ready:boundContext===contextGeneration&&
             (!isSelection||selectionReady())&&(exportMode!=='current'||!state.currentContextPending)&&
             (!options.reviewed||options.reviewed===messageSelection&&sameSelectionBinding(options.reviewed))};
        },
        grant:dir=>ChatArchiveVault.hasPermission(dir,true),
        observe:async o=>{
          if(o.mode!=='current')return boundScope; // Worker verifies each remote read.
          const fresh=await call('CAE_STATUS',{force:true},null,25000);
          const active=sourceTabId?await chrome.tabs.get(sourceTabId):(await chrome.tabs.query({active:true,currentWindow:true}))[0];
          return active?.id===boundTab?fresh:null;
        },
        validateSelection:intent=>E.validate(options.reviewed.chat,intent),
        storage:M.boundStorage(globalThis.CAEVaultAccess,ChatArchiveManualStore),
        dispatch:o=>archiveCommand('manual','submit',{options:o})
      });
      if(boundContext!==contextGeneration||state.scope?.accountId!==boundScope.accountId||state.tab?.id!==boundTab)return j;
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
      const j=await archiveCommand('manual','submit',{options:{requestId,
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
      const profile=globalThis.CAEConfigurationProfiles?.[legacyDescriptor.id];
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
  function renderConfiguration(){
    if(!$('configurationSection'))return;
    const snap=configurationSnapshot,valid=snap&&snap.account===configurationBinding?.account&&configurationCurrent(configurationBinding);
    const result=CAEArchiveViews.configuration({snapshot:snap,mode:configurationScope,projectId:configurationProjectId,valid,isCurrent:()=>configurationCurrent(configurationBinding),projectFor:globalThis.CAEConfigurationReader.projectFor});
    configurationProjectId=result.projectId;configurationControls();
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
    if(destination==='vault'){if(await historyUI.save('current'))await acceptedExport();return;}
    const item=state.chats.find(c=>c.id===state.scope.currentId)||{id:state.scope.currentId,title:'Current chat',project:'',projectId:''};
    const exportSelection=destination==='download'?{...exportPrefs,completeConversation:true,conversationId:item.id}:null;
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
  function archiveCommand(kind,action,request={}){
    const o=request.options||request;
    const account=o.accountId??o.account??state.scope?.accountId;
    if(!account&&kind==='manual'&&action==='inspect')return Promise.resolve(null);
    return U.archiveCommand(kind,action,{...o,provider:legacyDescriptor.id,account}).catch(e=>{state.lastControllerCode=connectionCode(e);state.lastControllerCommand='CAE_ARCHIVE_JOB';throw e;});
  }
  async function syncCommand(type, extra={}) {
    try{
      const pending=chrome.runtime.sendMessage({type,...extra});
      // Read requests can expire; never automatically retry a mutating command.
      const readOnly=['CAE_UI_WORKSPACE_HISTORY','CAE_EXPORT_PREFS_GET','CAE_UI_CHAT_CACHE','CAE_VAULT_DIAGNOSTICS'].includes(type)||type==='CAE_ARCHIVE_JOB'&&['manual','monitor','library','trash','binding'].includes(extra.kind)&&['hydrate','inspect','review','reviewRestored','reviewLocal'].includes(extra.action);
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
    if($('syncEnabled').checked&&state.sync?.enabled&&!enrollmentView().configurable)return syncSaved();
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
  function monitorPolicy(){return {...U.monitorSettingsPolicy(legacyDescriptor),projectSources:false};}
  function enrollmentView(c=state.sync){return U.monitorEnrollment(state.syncLoaded?c:null,monitorPolicy(),{bound:!!historyUI?.ready?.()});}
  function updateSyncApply() {
    const enabled=!!state.sync?.enabled;
    const editable=state.syncLoaded&&canEditSync(state.syncAccountId)&&!onboardingBlocked();
    const pending=pendingRestore(),enrollment=enrollmentView();
    globalThis.CAEArchiveViews?.backgroundSettings?.('chatgpt',state.scope?.accountId,editable&&!state.busy&&!popupMonitoringApplying);
    U.paintMonitorSettings(document,monitorPolicy(),{editable,busy:popupMonitoringApplying||state.busy,enrollmentView:enrollment});
    $('syncApply').textContent=pending?'Apply restored settings':!enabled&&$('syncEnabled').checked?'Save and enable':'Apply changes';
    $('syncApply').classList.toggle('required-action',!!pending);
    $('syncApply').disabled=popupMonitoringApplying||applyingRestored||state.busy||!editable||(!pending&&state.libraryStatusAccount!==state.scope?.accountId)||($('syncEnabled').checked&&!enabled&&!enrollment.configurable)||!(isSyncDirty()||quickLibraryDirty()||form.dirty())||(quickLibraryDirty()&&$('libraryMonitor').disabled);
    form.controls(popupMonitoringApplying||applyingRestored||state.busy,isSyncDirty()||quickLibraryDirty(),editable&&state.libraryStatusAccount===state.scope?.accountId,state.sync,state.libraryJob,!!pending);
    if(!pending)$('restoreHint').classList.add('hidden');
    $('syncPause').disabled=!editable||(!enabled&&(!historyUI?.ready?.()||!state.sync?.startedAt||!enrollment.configurable||enrollment.kind!=='current'));$('syncPause').textContent=enabled?'Pause':'Resume';
    if($('pollingCheckNow'))$('pollingCheckNow').disabled=!editable||!enabled||state.sync?.activeWriter===true||state.sync?.lastScan>Date.now()-60000||state.sync?.nextAttempt>Date.now()||(Date.now()-(Date.parse(state.sync?.monitoring?.last_complete_chat_scan||'')||0)<60000);
    if($('pollingDiagnostics'))$('pollingDiagnostics').disabled=!state.scope||!canEditSync(state.scope.accountId);
    $('syncSources').checked=false;$('syncSources').disabled=true;
    if(state.sync?.unified&&state.sync.originals){
     const x=state.sync.originals;
     $('effectiveMonitoring').textContent+=' · Last v3 capture: '+x.verified+' verified, '+x.filtered+' filtered, '+(x.missing+x.unchecked)+' unresolved';
    }
  }
  async function refreshSync(force=false) {
    const workspace=syncWorkspace();
    if(!workspace?.accountId){
      form.reset();state.syncLoaded=false;
      $('syncStatus').textContent='Connect to a verified ChatGPT workspace first.';
      updateSyncApply();return;
    }
    const accountId=workspace.accountId,dir=state.directory,context=contextGeneration;
    let c;try{c=await archiveCommand('monitor','inspect',{accountId});
      if(!pendingRestore()&&contextGeneration===context&&syncWorkspace()?.accountId===accountId)
        await form.load(accountId,prefs.monitorOnStart,()=>contextGeneration===context&&state.directory===dir&&!pendingRestore(),!force&&(isSyncDirty()||quickLibraryDirty()));
    }
    catch(e){if(syncWorkspace()?.accountId===accountId){state.syncLoaded=false;$('syncStatus').textContent='Monitoring status unavailable in this browser. Refresh connection status.';updateSyncApply();uiRefresh();}throw e;}
    if(syncWorkspace()?.accountId!==accountId||state.directory!==dir||contextGeneration!==context)return; // Ignore replies from previous tabs/workspaces or roots.
    const preserveEdits=!force&&!migrationHeld()&&state.syncAccountId===accountId&&isSyncDirty();
    state.sync=c;
    state.syncAccountId=accountId;
    state.syncLoaded=true;
    // Preserve unsaved changes even if focus moved off the select/checkbox.
    if(!preserveEdits&&!pendingRestore()){
      $('syncEnabled').checked=!!c.enabled;
      const enrollment=enrollmentView(c);
      $('syncScope').value=enrollment.scope||'active';
      U.paintMonitorEnrollment(document,enrollment,{reset:true});
      $('syncSources').checked=!!c.enabled&&!!c.sources;
    }
    U.paintMonitor(document,U.status.monitor(c),!canEditSync(accountId)?'Viewing '+workspace.display+' (status only). Activate its provider tab to change settings.':'');
    updateSyncApply();uiRefresh();if(uiView==='export'&&state.mode==='all')renderChats();
    refreshVaultStatus().then(()=>discoverPreferences()).catch(()=>{});
  }
  async function verifyMonitoringBinding(dir,account,current){
    if(!dir)throw Error('Connect an existing Vault or choose a new one.');
    if(!current())throw Error('Workspace changed before applying monitoring.');
    await globalThis.CAEVaultAccess.verifyBound(legacyDescriptor.id,account,dir);
    if(!current())throw Error('Workspace changed before applying monitoring.');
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
      if(!$('syncEnabled').checked){await archiveCommand('monitor','pause',{accountId:state.scope.accountId});}
      else{
        const dir=state.directory,scope={...state.scope},tabId=state.tab?.id,context=contextGeneration,settings=syncForm();
        await verifyMonitoringBinding(dir,scope.accountId,()=>context===contextGeneration&&providers.verified(state.scope,scope.accountId)&&state.tab?.id===tabId&&!state.currentContextPending&&state.directory===dir);
        await archiveCommand('monitor','enable',{options:{accountId:scope.accountId,display:scope.display,
          tabId,scope:settings.scope,enrollment:settings.enrollment,sources:settings.sources,requireBoundVault:true}});
      }
      if(pending){
        if(!providers.verified(state.scope,binding.account)||state.directory!==binding.dir||state.currentContextPending)throw Error('Workspace changed during confirmation.');
        if(pending.saved.hasInventory){
          await ChatArchiveLibraryStore.bind(binding.account,binding.dir);
          await archiveCommand('library','restore',{options:{accountId:binding.account,display:binding.display,tabId:binding.tabId,enabled:libraryDesired}});
        }
        if(pending.saved.export)await patchExportPreferences(pending.saved.export);
        prefs=U.preferences({...prefs,monitorOnStart});
        await chrome.storage.local.set({[U.KEY]:prefs,['cae.preferences.confirmed.v2.'+binding.account]:true});
        restored=null;
        await refreshLibraryState(true);
      }
      await refreshSync(true);
      await persistPortable({chat:syncSaved(),library:{enabled:!!state.libraryJob?.enabled,monitorOnStart:form.appliedStart()??prefs.monitorOnStart},export:exportPrefs}).catch(e=>log('WARNING: Could not save portable settings: '+e.message));
    }finally{applyingRestored=false;updateSyncApply();}
  }
  const maintenanceCommand=(action,b,options={})=>globalThis.CAEVaultAccess.maintenance(action,{
    writer:ChatArchiveVault,provider:'chatgpt',binding:b,check:()=>maintenanceCheck(b),...options});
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
      const rows=await deadline(maintenanceCommand('reviewWriter',{dir,account,context}),'Writer claim review',10000);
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
      const count=await maintenanceCommand('clearWriter',binding,{review:rows,confirmed});
      $('writerClaimsStatus').textContent=count+' reviewed writer claim(s) removed. No archive indexes were deleted.';
      await archiveCommand('monitor','resume',{accountId:binding.account}).catch(()=>{});
      await archiveCommand('manual','resume',{accountId:binding.account}).catch(()=>{});
      await archiveCommand('trash','wake',{accountId:binding.account}).catch(()=>{});
      status('Writer claims cleared. Monitoring and queued jobs can retry.');
    }catch(e){$('writerClaimsStatus').textContent=e.message;fail(e);}
  });
  let integrityReport=null,integrityBinding=null,integrityScan=null;
  function integrityCurrent(b){return b&&state.directory===b.dir&&state.scope?.accountId===b.account&&
    contextGeneration===b.context&&!state.currentContextPending&&providers.verified(state.scope);}
  function exportDiagnosticJson(value,base){
    globalThis.CAEUIDiagnosticExport.downloadJSON('chatgpt',base,value);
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
  async function reviewReconciliation(){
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
  }
  $('reviewReconciliation')?.addEventListener('click',reviewReconciliation);
  async function refreshReviewedChats(){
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
  }
  $('refreshReviewedChats')?.addEventListener('click',refreshReviewedChats);
  $('moveConfirmedChats')?.addEventListener('click',async()=>{
    if(reconciliationBusy)return;
    const r=reconciliation,line=$('trashStatus'),results=[];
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
        {
          const outcome=await maintenanceCommand('move',b,{confirmed:row.box.checked,
            check:()=>{maintenanceCheck(b);requireReviewedComparison(r);if(!row.box.checked)throw Error('Selection changed.');},
            move:{complete:state.listComplete,prefix:r.report.workspace_prefix,id:row.id,record:row.record,response}});
          results.push({id:row.id,observation:response,outcome});
          if(['saved','recovered'].includes(outcome?.status))resolveRow('Moved to Trash');
          else row.caption.textContent+=' — '+(outcome?.reason||'Not moved; review the comparison');
        }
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
      exportDiagnosticJson({schema:'cae.library-diagnostics.v1',producer:'legacy_library_jobs',coverage:'native_library_job_and_report',account_id:b.account,job:j.job||null,report:j.report||null,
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
      const plan=await maintenanceCommand('plan',b,{progress:m=>{line.textContent=m;}});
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
      const result=await maintenanceCommand('repair',b,{review:plan,confirmed:$('maintenanceConfirmed').checked,progress:m=>{line.textContent=m;}});
      resetMaintenanceReview();maintenanceReport=result;maintenanceBinding=b;
      $('downloadMaintenanceReport').disabled=false;
      line.textContent=(result.complete?'Maintenance verified.':'Maintenance incomplete; review remaining evidence.')+
        ' '+result.repairs.length+' controls repaired, '+result.finalized.length+' interrupted receipts finalized, '+
        result.packs.reduce((n,x)=>n+x.removed,0)+' redundant receipts packed. '+(result.error||'')+
        ' Report: '+result.report;
      await archiveCommand('monitor','resume',{accountId:b.account}).catch(()=>{});
      await archiveCommand('manual','resume',{accountId:b.account}).catch(()=>{});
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
      const b=maintenanceBindingNow(),rows=await maintenanceCommand('reviewLocks',b);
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
      maintenanceCheck(b);const count=await maintenanceCommand('clearLocks',b,{review:rows,confirmed:true});
      line.textContent=count+' reviewed lock(s) cleared. Review maintenance again before any repair.';
      resetMaintenanceReview();
      await archiveCommand('monitor','resume',{accountId:b.account}).catch(()=>{});
      await archiveCommand('manual','resume',{accountId:b.account}).catch(()=>{});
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
  if($('downloadManualAudit'))$('downloadManualAudit').title='Retained archive job diagnostics, scoped to the verified provider and Workspace.';
  if($('downloadLibraryDiagnostics'))$('downloadLibraryDiagnostics').title='Legacy Library controller: native job and download report.';
  globalThis.CAEUIDiagnosticExport.bindArchiveJobDiagnostics($('downloadManualAudit'),{
    binding:()=>{const scope=state.scope;if(!providers.verified(scope)||state.currentContextPending)throw Error('Verify the current Workspace first.');return {provider:legacyDescriptor.id,account:scope.accountId,tabId:state.tab?.id??state.tabId,epoch:contextGeneration};},
    check:b=>{if(b.epoch!==contextGeneration||state.scope?.accountId!==b.account||(state.tab?.id??state.tabId)!==b.tabId||state.currentContextPending||!providers.verified(state.scope))throw Error('Workspace changed; export diagnostics again.');},fail,status});
  $('reconcileWriterReceipts')?.addEventListener('click',async()=>{
    const button=$('reconcileWriterReceipts');button.disabled=true;
    try{
      const b=maintenanceBindingNow();
      const result=await maintenanceCommand('receipts',b,{notify:r=>status(U.receiptReviewStatus(r))});
      maintenanceCheck(b);status(U.receiptReviewStatus(result));
    }catch(e){fail(e);}finally{button.disabled=false;}
  });
  $('exportWriterTransactions')?.addEventListener('click',async()=>{
    const button=$('exportWriterTransactions'),line=$('writerTransactionsStatus');button.disabled=true;
    try{
      const dir=verifiedClaimDirectory(),account=state.scope.accountId,context=contextGeneration,b={dir,account,context};
      const check=()=>{if(!integrityCurrent(b))throw Error('Workspace changed; export again.');};
      check();line.textContent='Reading transaction receipts…';
      const report=await globalThis.CAEUIDiagnosticExport.writerTransactions(ChatArchiveVault,dir,account,{check});check();
      const rows=report.writer_claims;

      const [sync,library]=await Promise.allSettled([archiveCommand('monitor','inspect',{accountId:account}),archiveCommand('library','inspect',{accountId:account,withCatalog:false})]);check();
      const c=sync.status==='fulfilled'?sync.value:null,l=library.status==='fulfilled'?library.value:null;
      report.monitoring={chat:c?{enabled:c.enabled,scope:c.scope||null,status:c.status,queue:c.queue||0,tracked:c.trackedChats||0,last_run:c.lastRun||null,next_attempt:c.nextAttempt||null,...c.monitoring}:{status:'unavailable'},
        library:l?{enabled:l.enabled,last_poll_at:l.last_poll_at,next_poll_at:l.next_poll_at,job_status:l.job?.status||null,job_phase:l.job?.phase||null,job_started_at:l.job?.started_at||null,job_finished_at:l.job?.finished_at||null,nodes:l.job?.nodes||0,images:l.job?.images||0,checked:l.job?.checked||0,total_details:l.job?.total_details||0,lifecycle_events:(l.events||[]).filter(x=>/^Resource lifecycle |^Recovered interrupted resource move:/.test(x.text||'')).slice(-40)}:{status:library.status==='fulfilled'?'not_configured':'unavailable'}};
      line.textContent=(U.receiptDiagnosticStatus(report)|| (report.complete?'Read complete':'Incomplete report'))+': '+report.counts.committed+' committed, '+report.counts.aborted+' aborted, '+report.counts.unresolved+' unresolved, '+report.counts.invalid+' invalid. '+(rows.length?'Writer active or claim remains; pause and rescan.':'No writer claims observed.');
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
    const [manual,sync,library]=await Promise.all([archiveCommand('manual','inspect'),archiveCommand('monitor','inspect',{accountId:account}),archiveCommand('library','inspect',{accountId:account,withCatalog:false})]);
    if(typeof sync?.enabled!=='boolean'||manual?.active||sync.enabled||sync.pendingWrites||library?.enabled||library?.job?.active||library?.bindingPinned)throw Error('Local writers have not paused yet. Retry preparation after the active job stops.');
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
  // Common Trash UI. The legacy shell supplies only its verified binding,
  // onboarding/maintenance gate and the existing chat/Library refresh hooks.
  trashController=globalThis.CAEUITrashController.attach({provider:legacyDescriptor.id,legacyProvider:legacyDescriptor.id,writer:()=>ChatArchiveVault,profile:globalThis.ChatArchiveStorageProfile,surface:SURFACE,
    binding:()=>providers.verified(state.scope)&&!state.currentContextPending?{account:state.scope.accountId,context:contextGeneration,tabId:state.tab?.id,dir:state.directory,permission:state.vaultPermission}:null,
    canWrite:b=>integrityCurrent(b)&&state.vaultPermission==='granted'&&!onboardingBlocked()&&!maintenanceBusy,
    beforeMutation:async b=>maintenanceCheck(b),
    command:(action,b,extra)=>syncCommand('CAE_ARCHIVE_JOB',{kind:'trash',action,options:{provider:legacyDescriptor.id,account:b.account,tabId:b.tabId,...extra}}),
    notice:()=>renderStatusNotice(),status,fail});
  function readTrash(force=false){return trashController?.read(force)||Promise.resolve();}
  globalThis.chrome?.storage?.onChanged?.addListener((changes,area)=>{
    if(area==='local'&&globalThis.CAEUIDiagnosticExport?.trashCommitted(changes,'chatgpt',state.scope?.accountId)){
      refreshChatAfterCommit().catch(()=>{});readTrash(true).catch(()=>{});
      if(changes['cae.trash-jobs.v1'])refreshLibraryState(true).catch(()=>{});
    }
  });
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
      const j=await archiveCommand('manual','submit',{options:{requestId,accountId:b.account,display:scope.display,identity:scope.archiveIdentity||null,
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
    if(popupMonitoringApplying)return;
    // Portable settings restoration has separate seed/confirmation semantics.
    if(pendingRestore())return applySync();
    const account=state.scope?.accountId,dir=state.directory,tabId=state.tab?.id,g=contextGeneration;
    if(!canEditSync(account)||onboardingBlocked()||!state.syncLoaded||state.libraryStatusAccount!==account)throw Error('Verify the current workspace and monitoring status first.');
    const desired={chat:syncForm(),library:{enabled:$('libraryMonitor').checked}};
    if(!isSyncDirty()&&!quickLibraryDirty()&&!form.dirty())return;
    if(quickLibraryDirty()&&$('libraryMonitor').disabled)throw Error('Library monitoring is not available for this workspace.');
    const current=()=>g===contextGeneration&&canEditSync(account)&&state.directory===dir&&state.tab?.id===tabId;
    popupMonitoringApplying=true;updateSyncApply();$('libraryMonitor').disabled=true;
    try{
      if(desired.chat.enabled&&isSyncDirty()&&!historyUI?.ready?.())throw Error('Connect Vault v3 first.');
      if(desired.library.enabled&&quickLibraryDirty()&&!historyUI?.ready?.())throw Error('Connect Vault v3 first.');
      if(!current())throw Error('Workspace changed before applying monitoring.');
      const v3Root=historyUI?.rootId?.();
      const result=await form.apply({provider:legacyDescriptor.id,account,tabId,v3Root,display:state.scope.display,identity:state.scope.archiveIdentity||null,desired,
        enabledBase:{chat:!!state.sync?.enabled,library:!!(state.libraryJob?.enabled||state.libraryJob?.enableAfter)}},()=>current()&&historyUI?.rootId?.()===v3Root,state.libraryJob);
      if(!current())return;
      if(!result){status('Cancelled. No monitoring changes applied.');return;}
      if(result?.schema!=='cae.monitoring-unit.v1')throw Error('Invalid monitoring acknowledgement.');
      await refreshSync(true);await refreshLibraryState();
      if(!current())return;
      const chat=result.lanes.chat,library=result.lanes.library;
      if(chat.state!=='effective'){$('syncEnabled').checked=desired.chat.enabled;$('syncScope').value=desired.chat.scope;$('syncEnrollment').value=desired.chat.enrollment;$('syncSources').checked=desired.chat.sources;}
      if(['effective','pending'].includes(library.state))popupLibraryDraft=null;
      else popupLibraryDraft={account,dir,enabled:desired.library.enabled};
      await persistPortable({chat:syncSaved(),library:{enabled:!!state.libraryJob?.enabled,monitorOnStart:form.appliedStart()??prefs.monitorOnStart},export:exportPrefs}).catch(e=>log('WARNING: Monitoring setting saved locally; portable settings: '+e.message));
      status(U.monitoringResult(result));
    }finally{popupMonitoringApplying=false;refreshLibraryControls();updateSyncApply();}
  }
  $('discardMonitoring').addEventListener('click',()=>{
    if(popupMonitoringApplying||pendingRestore()||!canEditSync(state.syncAccountId))return;
    form.discard();popupLibraryDraft=null;
    const chat=syncSaved();
    $('syncEnabled').checked=chat.enabled;$('syncScope').value=chat.scope;
    U.paintMonitorEnrollment(document,enrollmentView(),{reset:true});
    $('syncSources').checked=chat.sources;
    refreshLibraryControls();
  });
  $('syncApply').addEventListener('click',()=>applyMonitoring().catch(e=>{fail(e);refreshSync().catch(()=>{});refreshLibraryState().catch(()=>{});}));
  $('pollingDiagnostics')?.addEventListener('click',async()=>{
    const a=state.scope?.accountId,g=contextGeneration;if(!a||!canEditSync(a))return;
    try{let raw=null,code=null;try{raw=await archiveCommand('monitor','inspect',{accountId:a});}catch(e){code=connectionCode(e);}
      if(g!==contextGeneration||!canEditSync(a))throw Error('Workspace changed; export diagnostics again.');
      exportDiagnosticJson(U.monitorDiagnosticReport({provider:legacyDescriptor.id,version:chrome.runtime.getManifest().version,format:'legacy',raw,vaultPermission:state.vaultPermission,commandError:code}),'CAE-background-monitor-'+legacyDescriptor.id);
    }catch(e){fail(e);}
  });
  document.addEventListener('click',async e=>{
    if(e.target?.id!=='recoverCheckpoint'||e.target.disabled)return;
    const accountId=state.scope?.accountId,tabId=state.tab?.id,dir=state.directory,generation=contextGeneration;
    try{
      const result=await CAEUIVaultDialog.confirm({kind:'recover_checkpoint',folder:dir?.name,workspace:state.scope?.display,perform:async()=>{
        if(generation!==contextGeneration||state.directory!==dir||state.scope?.accountId!==accountId||state.currentContextPending)throw Error('Workspace changed.');
        return archiveCommand('monitor','recoverCheckpoint',{options:{accountId,tabId,confirmed:true}});
      }});
      if(result){await refreshSync(true);await refreshVaultStatus();}
    }catch(err){fail(err);}
  });
  $('syncPause').addEventListener('click',async()=>{
    if(!canEditSync(state.syncAccountId))return;
    const accountId=state.scope.accountId,tabId=state.tab?.id,context=contextGeneration;
    $('syncPause').disabled=true;
    try{
      await archiveCommand('monitor',state.sync?.enabled?'pause':'unpause',{accountId,tabId,display:state.scope.display});
      if(context===contextGeneration)await refreshSync(true);
    }catch(e){if(context===contextGeneration)fail(e);}
    finally{if(context===contextGeneration)updateSyncApply();}
  });
  $('pollingCheckNow')?.addEventListener('click',async()=>{if(!canEditSync(state.syncAccountId)||!state.sync?.enabled)return;try{await syncCommand('CAE_ARCHIVE_JOB',{kind:'monitor',action:'scanNow',options:{provider:legacyDescriptor.id,account:state.scope.accountId,tabId:state.tab?.id}});await refreshSync();status('Inventory check requested.');}catch(e){fail(e);}});
  for(const id of ['syncEnabled','syncScope','syncEnrollment','syncSources'])
    $(id).addEventListener('change',updateSyncApply);
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&state.scope?.accountId&&changes['cae.background-monitor.v1.working-v3.'+JSON.stringify([legacyDescriptor.id,state.scope.accountId])]){
      if(!popupMonitoringApplying)refreshSync().catch(()=>{});
    }
    if(area==='local'&&changes['cae.background.v2']){refreshSync().catch(()=>{});const a=state.scope?.accountId,change=changes['cae.background.v2'];
      // Confirmed Trash revisions are handled by the shared commit observer.
      if(state.mode==='all'&&uiView==='export'){
        const before=change.oldValue?.workspaces?.[a]?.last_complete_chat_scan,after=change.newValue?.workspaces?.[a]?.last_complete_chat_scan;
        const oldRevision=change.oldValue?.workspaces?.[a]?.inventory_revision,newRevision=change.newValue?.workspaces?.[a]?.inventory_revision;
        const event=change.newValue?.workspaces?.[a]?.foreground_event_at!==change.oldValue?.workspaces?.[a]?.foreground_event_at;
        if(document.visibilityState==='visible'&&(after&&after!==before||newRevision&&newRevision!==oldRevision||event))refreshListForEvent();
        refreshChatVault().catch(()=>{});
      }}
  });
  let vaultInvalidationTimer=null;
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes[U.VAULT_CHANGED]&&providers.verified(state.scope)&&!state.currentContextPending){
      clearTimeout(vaultInvalidationTimer);vaultInvalidationTimer=setTimeout(()=>{refreshVaultStatus('storage').then(()=>Promise.allSettled([refreshSync(),refreshLibraryState(true),refreshSharedActivity(true)])).catch(()=>{});},500);
    }
  });
  // Permission revalidation is passive and never opens a dialog on tab focus.
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible'){
      refreshVaultStatus('visible').catch(()=>{});
      scheduleReconnect();
      if (state.scope){refreshSync().catch(()=>{});refreshSharedActivity().catch(()=>{});if(state.mode==='library'&&uiView==='export')refreshLibraryState(true,true).catch(()=>{});}
      maybeAutoLoadMessages();scheduleLiveMessages(0);
    }else{stopLiveMessages();clearMessageAutoTimer();}
  });
  window.addEventListener('focus',()=>{refreshVaultStatus('focus').catch(()=>{});if(!providers.verified(state.scope)&&state.autoFailures>5){state.autoFailures=0;state.nextAutoAttempt=0;}scheduleReconnect();});
  // Remote profile writes do not emit chrome.storage.onChanged in this
  // browser. Visible panels re-read shared metadata, not the provider API.
  if(SURFACE!=='popup')setInterval(()=>{
    if(document.visibilityState!=='visible'||state.currentContextPending||!providers.verified(state.scope)||state.vaultPermission!=='granted')return;
    refreshSharedActivity().catch(()=>{});
    if(uiView==='export'&&state.mode==='library')refreshLibraryState(true,false).catch(()=>{});
    if(uiView==='export'&&state.mode==='all'){refreshChatVault(true).catch(()=>{});if(state.sync?.enabled)ensureListLoaded().catch(()=>{});}
    readTrash().catch(()=>{});
  },30000);
  window.addEventListener('online',()=>{state.autoFailures=0;state.nextAutoAttempt=0;scheduleReconnect(300,true);ensureExportPreferences().catch(()=>{});});
  chrome.tabs.onActivated?.addListener(info=>{
    const ownWindow=state.tab?.windowId??uiWindowId;
    if(sourceTabId||Number.isInteger(info?.windowId)&&Number.isInteger(ownWindow)&&info.windowId!==ownWindow)return;
    if(info?.tabId===state.tab?.id&&!state.currentContextPending)return;
    contextGeneration++;state.currentContextPending=true;
    CAEArchiveViews.bindDestinationTab(info?.tabId).catch(()=>{});
    const bound=messageSelection||messageLoadBinding;
    if(Number.isInteger(info?.tabId)&&(bound?info.tabId!==bound.tabId:messageAutoAccount&&selectorActive()))invalidateMessageSelection('Checking active conversation…',true);
    else clearMessageAutoTimer();
    refreshButtons();state.nextAutoAttempt=0;state.autoFailures=0;scheduleReconnect(250,true);
  });
  chrome.tabs.onUpdated?.addListener((tabId,change,tab)=>{
    const ownWindow=state.tab?.windowId??uiWindowId;
    if(sourceTabId&&tabId!==sourceTabId||Number.isInteger(tab?.windowId)&&Number.isInteger(ownWindow)&&tab.windowId!==ownWindow)return;
    const bound=messageSelection||messageLoadBinding;
    if ((sourceTabId?tabId===sourceTabId:tab?.active)&&(change.url||change.status==='complete')) {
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
    if(globalThis.CAEUINavigation){const m=await CAEUINavigation.restore('chatgpt');if(m==='monitor'||m==='configuration')route(m==='monitor'?'activity':m,false);else mode(m,false);if(i)await consumeIntent(i);}
    else if(i)consumeIntent(i);else if(result.caeInitialMode==='all')mode('all');
  }
  async function consumeIntent(intent){
    if(!intent||uiIntent===intent.nonce)return;uiIntent=intent.nonce;
    if(globalThis.CAEUINavigation&&!await CAEUINavigation.consume(intent,'chatgpt',uiWindowId))return;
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
    if (!globalThis.CAEUINavigation && SURFACE==='panel' && area === 'session' && changes.caeInitialMode && ['current', 'all'].includes(changes.caeInitialMode.newValue)) {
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
    try{await archiveCommand('library','stop',{accountId:libraryAccount()});await refreshLibraryState(true);}catch(e){fail(e);}
  });
  $('libraryResume').addEventListener('click',async()=>{
    try{await archiveCommand('library','resume',{accountId:libraryAccount()});await refreshLibraryState(true);}catch(e){fail(e);}
  });
  $('libraryMonitor').addEventListener('change',async()=>{
    if(pendingRestore()){updateSyncApply();return;}
    popupLibraryDraft={account:state.scope?.accountId,dir:state.directory,enabled:$('libraryMonitor').checked};updateSyncApply();
  });
  $('libraryArchive').addEventListener('click',archiveLibrarySelection);
  $('libraryClear').addEventListener('click',()=>{if(!selectionReady()||state.librarySubmitting)return;state.librarySelected.clear();saveSelection('resources');$('librarySelectAll').checked=false;renderLibrary();});
  $('librarySelectAll').addEventListener('change',()=>{
    if(!selectionReady()||state.librarySubmitting)return;
    for(const f of libraryVisible.filter(libraryEligible))$('librarySelectAll').checked?state.librarySelected.add(f.id):state.librarySelected.delete(f.id);
    saveSelection('resources');renderLibrary();
  });
  let libraryStatusTimer=null;
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes['cae.v3.catalog.monitor.'+JSON.stringify(['chatgpt',libraryAccount()])]){
      clearTimeout(libraryStatusTimer);libraryStatusTimer=setTimeout(()=>refreshLibraryState().catch(fail),300);
    }
    if(area==='local'&&changes['cae.library-status.v2']?.newValue?.account_id===libraryAccount()){
      clearTimeout(libraryStatusTimer);libraryStatusTimer=setTimeout(()=>{refreshLibraryState().catch(fail);refreshSharedActivity(true).catch(()=>{});readTrash().catch(()=>{});},200);
    }
  });
  $('downloadLibraryCatalog').addEventListener('click', downloadLibrary);
  $('librarySearch').addEventListener('input', renderLibrary);
  $('libraryContextFilter').addEventListener('change', renderLibrary);
  $('pickFolder').addEventListener('click', () => selectFolder().catch(fail));
  $('authorizeVault').addEventListener('click', () => grantVaultAccess().catch(fail));
  CAEArchiveViews.bindDestination?.(()=>{if(state.mode==='all')renderChats();else refreshButtons();});
  $('reconnect').addEventListener('click', () => reconnect({force:true}).catch(fail));
  $('loadAll').addEventListener('click',()=>{if(SURFACE!=='panel')openPanel('all',true);else{mode('all');ensureListLoaded(true);}});
  $('exportCurrent').addEventListener('click', () => currentChat().catch(fail));
  $('exportSelected').addEventListener('click', () => {
    if(!selectionReady()||state.busy)return;
    const ids=new Set(U.verifiedSelection(state.selected,eligibleChatIds())),selectedProjects=U.verifiedSelection(state.selectedProjects,eligibleProjectIds());
    const rows=visibleWorkspaceChats();
    const items=globalThis.CAEManualCommands.batch(rows,rows.filter(c=>ids.has(c.id)).map(c=>c.id),chatDelivery);
    const selectionOmitted=state.selected.size+state.selectedProjects.size-items.length-selectedProjects.length;
    if(!items.length&&!selectedProjects.length){status('No verified items selected.');return;}
    if($('outputFolder').checked){
      if(!historyUI?.ready?.()||state.selectedProjects.size){status('Connect Vault v3 and select provider chats only.');return;}
      historyUI.save('all').then(id=>id&&acceptedExport()).catch(fail);return;
    }
    exportChats(items,{destination:'download',selectionCount:items.length,selectedProjects,selectionOmitted});
  });
  $('snapshotSettings').addEventListener('click',()=>snapshotSettings().catch(fail));
  let fullSnapshotBinding=null;
  function hideFullSnapshot(){fullSnapshotBinding=null;$('snapshotFullReview').classList.add('hidden');}
  $('snapshotFull').addEventListener('click',()=>{if($('snapshotFull').disabled)return;fullSnapshotBinding={account:state.scope.accountId,tab:state.tab?.id,dir:state.directory,context:contextGeneration};$('snapshotFullReview').classList.remove('hidden');});
  $('snapshotFullCancel').addEventListener('click',hideFullSnapshot);
  $('snapshotFullConfirm').addEventListener('click',async()=>{const b=fullSnapshotBinding;hideFullSnapshot();try{const check=()=>{if(!b||state.scope?.accountId!==b.account||state.tab?.id!==b.tab||state.directory!==b.dir||contextGeneration!==b.context||state.busy||manualSubmitting)throw Error('Workspace or Vault changed. Reopen the snapshot review.');};check();const before=state.listLoadedAt;await loadList();check();if(state.listSource!=='live_api'||state.listLoadedAt===before||state.listAccountId!==b.account)throw Error('Fresh chat inventory unavailable.');const rows=visibleWorkspaceChats().filter(c=>!c.localOnly&&(!c.locallyRestored||c.providerVerified));if(!rows.length){await snapshotSettings();return;}await exportChats(rows,{mode:'all',destination:'vault',explicitFullSnapshot:true});}catch(e){fail(e);}});
  $('search').addEventListener('input', renderChats);
  $('selectAll').addEventListener('change', e => {
    if(!selectionReady()||state.busy)return;
    for (const item of filteredChats().filter(c=>chatDelivery(c))) e.target.checked ? state.selected.add(item.id) : state.selected.delete(item.id);
    saveSelection('chats');renderChats();
  });
  $('clearSelection').addEventListener('click', () => { if(!selectionReady()||state.busy)return;state.selected.clear();state.selectedProjects.clear();saveSelection('chats');saveSelection('projects');renderChats(); });
  async function controlManual(action){
    if(!manualJob?.active)return;
    const accountId=state.scope?.accountId,epoch=contextGeneration;
    try{
      const cmd=globalThis.CAEManualCommands.control(manualJob,action,{account:accountId,provider:legacyDescriptor.id});
      const job=await archiveCommand(cmd.kind,cmd.action,{jobId:cmd.jobId,accountId});
      if(epoch===contextGeneration&&accountId===state.scope?.accountId&&manualJob?.id===cmd.jobId)showManual(job);
    }catch(e){fail(e);}
  }
  $('cancel').addEventListener('click',()=>controlManual('cancel'));
  $('retryManual').addEventListener('click',()=>controlManual('retry'));
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes['cae.background.v2']&&uiView==='configuration'&&configurationLive()){
      const account=state.scope.accountId,change=changes['cae.background.v2'];
      const before=change.oldValue?.workspaces?.[account]?.configuration_revision||0,after=change.newValue?.workspaces?.[account]?.configuration_revision||0;
      if(after!==before&&after>0)requestConfigurationReload();
    }
    if(area==='local'&&changes['cae.manual-status.v2']){configurationObserveJob(changes['cae.manual-status.v2'].newValue);refreshManual().catch(()=>{});refreshSharedActivity(true).catch(()=>{});const j=changes['cae.manual-status.v2'].newValue;if(state.mode==='all'&&uiView==='export'){if(j&&!j.active&&j.accountId===state.scope?.accountId&&j.destination==='vault')refreshChatAfterCommit().catch(()=>{});else refreshChatVault().catch(()=>{});}if(j&&!j.active&&j.accountId===state.scope?.accountId&&j.destination==='vault')readTrash(true).catch(()=>{});if(j?.mode==='migration'&&!j.active&&j.accountId===state.scope?.accountId)refreshVaultStatus().then(()=>refreshOnboarding(state.directory,state.scope?.accountId,true)).then(()=>refreshLibraryState(true)).catch(()=>{});}
  });
  refreshManual().catch(e=>log('Manual export controller unavailable: '+e.message));
  setPanelModeFromSession().catch(()=>{});
  restoreFolder().catch(fail);
  updateSyncApply();
  (SURFACE==='options'?Promise.resolve():restoreVerifiedWorkspace()).catch(error=>log('WARNING: Workspace view was not restored: '+error.message))
    .finally(()=>reconnect({auto:true}).catch(fail));

  for(const [id,view] of [['navExport','export'],['navActivity','activity'],['navSettings','settings'],['openTools','tools'],['openSettings','settings'],['openTrash','trash']])$(id).addEventListener('click',()=>route(uiView===view&&['tools','settings','trash'].includes(view)?'export':view));
  CAEArchiveViews.prepareServiceUI(SURFACE);
  CAEArchiveViews.bindDocumentFormat?.(()=>{setDownloadLabels();if(messageSelection)refreshMessageSelectionCount();if(state.mode==='all')renderChats();});
  $('serviceBack').addEventListener('click',()=>{if(SURFACE==='options'&&uiView==='tools')$('toolsBack').click();else route(SURFACE==='popup'?'export':previousView);});
  if(typeof MutationObserver==='function'){
    const observer=new MutationObserver(renderStatusNotice);
    for(const id of noticeIds){const n=$(id);if(n)observer.observe(n,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['class']});}
  }
  renderStatusNotice();
  for(const id of ['settingsBack','trashBack'])$(id)?.addEventListener('click',()=>route('export'));
  for(const [id,view] of [['fullSettings','settings'],['fullTools','tools'],['fullTrash','trash'],['openPanelConfiguration','configuration'],['openPanelMonitor','monitor']])$(id)?.addEventListener('click',()=>openPanel(view));
  $('toolsBack').addEventListener('click',()=>{
    if(SURFACE==='options'){
      globalThis.CAEUINavigation.closeOptions();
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
  $('openStableSettings').addEventListener('click',()=>openOptions());
  for(const id of ['headerReconnect','toolsReconnectVault'])$(id).addEventListener('click',()=>{
    if(id==='headerReconnect'&&!state.directory){if(SURFACE==='popup'){openPanel('settings');return;}if(!state.vaultCandidate){route('settings');return;}}
    grantVaultAccess().catch(fail);
  });
  $('vaultOnboardingNotice')?.addEventListener('click',()=>migrationHeld()?openMigrationAssistant(false):SURFACE==='popup'?openPanel('settings'):route('settings'));
  $('deferMigration')?.addEventListener('click',()=>route('export'));
  $('reviewDetectedLegacy')?.addEventListener('click',()=>openMigrationAssistant(!migrationJob()?.active));
  $('freshVault')?.addEventListener('click',async()=>{
    if(SURFACE==='popup'){openPanel('settings');return;}
    const before=contextGeneration,previous=state.directory;
    if(!await CAEUIVaultDialog.ask('New v2 archive','Start a new v2 archive without importing the existing v1 records? All v1 files will be retained. Stop other Vault writers first.'))return;
    if(before!==contextGeneration||previous!==state.directory)return;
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
  for(const id of ['themeSelect','autoClosePanel','widgetEnabled'])$(id).addEventListener('change',()=>savePreferences().catch(fail));
  for(const id of ['chatContainer','chatArchived','chatProviderState'])$(id)?.addEventListener('change',renderChats);
  for(const id of ['libraryOrigin','libraryMedia','libraryArchiveFilter'])$(id).addEventListener('change',renderLibrary);
  $('keepPanelOpen').addEventListener('change',uiRefresh);
  $('refreshStatus').addEventListener('click',()=>Promise.all([refreshManual(),refreshSync(),refreshVaultStatus('manual_refresh'),refreshLibraryState(true),refreshSharedActivity(true)]).then(()=>status('Cached job and Vault status refreshed. No inventory scan.')).catch(fail));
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
  async function readCurrentCSD(){
    const bound=selectionBinding(),generation=contextGeneration;
    if(!bound||!state.port||state.currentContextPending||state.busy)throw Error('Open a verified current conversation first.');
    const verify=async()=>{
      const active=sourceTabId?await chrome.tabs.get(sourceTabId):(await chrome.tabs.query({active:true,currentWindow:true}))[0];
      if(contextGeneration!==generation||!sameSelectionBinding(bound)||state.currentContextPending||active?.id!==bound.tabId||providers.resolve(active.url)?.id!==legacyDescriptor.id)throw Error('Current conversation or workspace changed.');
      const fresh=await call('CAE_STATUS',{force:true},null,25000);
      if(contextGeneration!==generation||!sameSelectionBinding(bound)||state.currentContextPending||fresh.accountId!==bound.accountId||fresh.currentId!==bound.conversationId||!providers.verified(fresh,bound.accountId))throw Error('Current conversation or workspace changed.');
    };
    const item=state.chats.find(c=>c.id===bound.conversationId)||{id:bound.conversationId,title:state.tab?.title||'Current chat'};
    const chat=await globalThis.CAEConversationPackage.readVerified({id:bound.conversationId,verify,read:async()=>(await globalThis.CAEConversationObservation.readProjection({providerId:providers.resolve(state.tab?.url)?.id,workspaceId:bound.accountId,conversationId:item.id,purpose:'download',read:()=>call('CAE_OBSERVE_CONVERSATION',{chat:item,expectedAccountId:bound.accountId,scope:'selected_path',purpose:'download',requireCurrent:true})})).chat});
    return {chat,workspace:state.scope.display,workspaceId:bound.accountId,verify};
  }
  historyUI=globalThis.CAEProviderTools?.attach({descriptor:legacyDescriptor,status,onVaultReady:()=>{refreshButtons();refreshLibraryControls();},readCurrent:readCurrentCSD,
    selectedChats:()=>{if(!selectionReady()||state.busy||state.selectedProjects.size)throw Error('Select available chats only.');return U.verifiedSelection(state.selected,eligibleChatIds());},
    capabilityServices:{reconciliation:{review:reviewReconciliation,refresh:refreshReviewedChats}},
    context:()=>({currentId:state.scope?.currentId,branchNode:messageSelection&&sameSelectionBinding(messageSelection)?messageSelection.chat?.branchNode:null,verified:providers.verified(state.scope)&&!state.currentContextPending,connected:!!state.port,vaultBound:!!state.directory,permission:state.vaultPermission,connectionCode:state.lastConnectionCode,monitoring:state.syncLoaded?!!state.sync?.enabled:null,accountId:state.scope?.accountId,tabId:state.tab?.id,epoch:contextGeneration}),
    read:async b=>{if(!b.connected)throw Error('Provider disconnected.');const result=await call('CAE_PROVIDER_DIAGNOSTICS',{expectedAccountId:b.accountId},null,30000);if(contextGeneration!==b.epoch||state.tab?.id!==b.tabId||!providers.verified(state.scope,b.accountId)||state.currentContextPending)throw Error('Workspace changed.');return result;}});
  applyModeView(state.mode);
}
if(globalThis.CAEProviderShell)globalThis.CAEProviderShell.start(startLegacyPanel).catch(e=>{const n=document.getElementById("status");if(n)n.textContent=String(e.message||e);});else startLegacyPanel();
