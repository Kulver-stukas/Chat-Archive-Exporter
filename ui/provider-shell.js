/* Dispatch the existing CAE shell to a capability-limited provider controller.
 * Do not enter legacy ChatGPT jobs, preferences or Vault code for another provider. */
(function(root){'use strict';
 const $=id=>document.getElementById(id),R=root.ChatArchiveProviders;
 const surfaceType=document.body?.dataset?.surface;
 const pinnedTab=surfaceType==='options'?Number(new URLSearchParams(location.search).get('tab')):0;
 function activeTab(){if(surfaceType==='options')return pinnedTab>0?chrome.tabs.get(pinnedTab):Promise.resolve(null);return chrome.tabs.query({active:true,currentWindow:true}).then(t=>t[0]);}
 function logo(d){const n=$('providerLogo');if(!n)return;n.hidden=!d;if(d){n.src=d.logo||'icons/provider-chatgpt.svg';n.alt=d.displayName;n.title=d.displayName;}}
 function profile(id){return root.CAEPageController.profile(id);}
 function trialRoute(value){
  const p=root.CAEVisibleAdapters?.match(value);if(!p)return null;
  const manifest=chrome.runtime.getManifest(),origin=p.origin+'/*';
  return [...manifest.host_permissions||[],...manifest.optional_host_permissions||[]].includes(origin)?p:null;
 }
 function startTrial(tab,profile){
  const {name:provider,selectors,roles,bodies}=profile;
  const main=document.createElement('main'),make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;main.append(n);return n;};
  document.body.replaceChildren(main);
  main.style.cssText='padding:16px;overflow:auto;height:auto;max-height:560px;min-width:300px';
  make('h2',provider+' · Current chat');
  make('p','Experimental visible transcript. Only loaded messages are included. Account, branches, completeness and original files are unverified. No Vault writes.');
  const read=make('button','Read visible messages'),line=make('p','Scroll through the conversation first.'),format=make('select','');
  format.setAttribute('aria-label','Export format');
  for(const f of ['Markdown','Offline HTML','JSON'])format.append(new Option(f,f));
  const save=make('button','Download snapshot'),list=make('section','');save.disabled=true;
  let snapshot=null;
  const same=async()=>{const t=await activeTab();if(tab.id!==t?.id||tab.url!==t.url)throw Error('Conversation changed. Reopen the exporter.');};
  read.onclick=async()=>{
   read.disabled=save.disabled=true;snapshot=null;list.replaceChildren();
   try{
    if(!chrome.runtime.getManifest().host_permissions?.includes(profile.origin+'/*')&&!await chrome.permissions.request({origins:[new URL(tab.url).origin+'/*']}))throw Error('Site access not granted.');
    await same();
    const [frame]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:root.CAEVisibleAdapters.readVisible,args:[{name:provider,selectors,roles,bodies},tab.url]});
    await same();
    if(!frame?.result?.messages?.length)throw Error('No messages captured. Check that the conversation is visible.');
    snapshot={provider,scope:'visible_dom_only',complete:false,captured:new Date().toISOString(),...frame.result};
    line.textContent=snapshot.messages.length+' visible messages · attachments omitted.'+
     (snapshot.messages[0].role==='assistant'?' History may start earlier. The first visible message is an assistant reply.':' Review roles and boundaries before downloading.');
    for(const m of snapshot.messages){
     const row=document.createElement('details'),title=document.createElement('summary'),text=document.createElement('pre');
     title.textContent=m.role+' · '+m.text.slice(0,52);text.textContent=m.text;text.style.whiteSpace='pre-wrap';row.append(title,text);list.append(row);
    }
    save.disabled=false;
   }catch(e){line.textContent=e.message;}finally{read.disabled=false;}
  };
  save.onclick=async()=>{
   try{
    await same();const data=snapshot;if(!data)return;
    const type=format.value,ext=type==='JSON'?'json':type==='Markdown'?'md':'html';
    const text='# '+provider+' · visible transcript\n\n'+data.captured+' · Incomplete coverage. Images listed by label only.\n\n'+data.messages.map(m=>'## '+m.role+'\n\n'+m.text+m.images.map(x=>'\n[Image: '+x+']').join('')).join('\n\n');
    const safe=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const content=ext==='json'?JSON.stringify(data,null,2):ext==='html'?'<!doctype html><meta charset="utf-8"><title>'+provider+'</title><pre style="white-space:pre-wrap;max-width:80ch;margin:auto">'+safe+'</pre>':text;
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type:'application/octet-stream'}));a.download=provider+'-visible-'+Date.now()+'.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
   }catch(e){line.textContent=e.message;}
  };
 }
 async function start(legacy){
  const tab=await activeTab().catch(()=>null),d=R.resolve(tab?.url);logo(d);
  const trial=trialRoute(tab?.url);
  if(trial&&surfaceType!=='options'){
   chrome.tabs.onActivated?.addListener(info=>{if(info.windowId===tab.windowId&&info.tabId!==tab.id)location.reload();});
   chrome.tabs.onUpdated?.addListener((id,c)=>{if(id===tab.id&&(c.status==='loading'||c.url&&c.url!==tab.url))location.reload();});
   return startTrial(tab,trial);
  }
  watchBoundary(d?.id||null,tab?.windowId);
  if(!d){await startNeutral();return;}
  if(d.id===R.legacy.id){legacy();return;}
  const p=profile(d.id);if(!p){$('scope').textContent='N/A';$('status').textContent='Provider UI unavailable.';document.querySelector('main').inert=true;return;}await startProviderPanel(tab,d,p);
 }
 function watchBoundary(id,windowId){
  let sequence=0;
  const check=async()=>{
   const seq=++sequence,tab=await activeTab().catch(()=>null),d=R.resolve(tab?.url);
   if(seq!==sequence)return;
   if(trialRoute(tab?.url)&&surfaceType!=='options'){location.reload();return;}
   if((d?.id||null)!==id){
    document.body.inert=true;
    await root.CAEUIState.flushSelections();
    const fresh=R.resolve((await activeTab().catch(()=>null))?.url);
    if(seq!==sequence)return;
    if((fresh?.id||null)!==id){location.reload();return;}
   }
   document.body.inert=false;logo(d);
  };
  const own=w=>!Number.isInteger(windowId)||windowId===w;
  chrome.tabs.onActivated?.addListener(info=>{if(surfaceType!=='options'&&own(info.windowId))check();});
  chrome.tabs.onUpdated?.addListener((tabId,ch,t)=>{if((surfaceType==='options'?tabId===pinnedTab:t?.active&&own(t.windowId))&&(ch.url||ch.status==='complete'))check();});
  chrome.tabs.onRemoved?.addListener((tabId,info)=>{if(surfaceType==='options'?tabId===pinnedTab:own(info?.windowId))check();});
  window.addEventListener('focus',check);
 }
 async function startNeutral(){
  // No provider is implicitly selected. No provider controller, cached
  // workspace restoration, Vault lookup, RPC, or monitoring job is started.
  const U=root.CAEUIState,A=root.CAEArchiveViews;
  document.body.dataset.providerContext='none';
  $('scope').textContent='No supported provider workspace';
// @historical-begin
  $('vaultBadge').textContent='Vault: no workspace selected';
// @historical-end
  $('status').textContent=surfaceType==='options'&&pinnedTab>0?'The source provider tab is unavailable. Open Settings again from a supported provider tab.':'Activate a supported provider tab to use workspace actions.';
  $('currentTitle').textContent='No active conversation';
  $('overallStatus').textContent='Workspace actions unavailable';
  $('activityBadge').hidden=true;
  $('openSettings').title='Browser-wide interface settings';$('openSettings').setAttribute('aria-label','Browser-wide interface settings');
  A.prepareServiceUI(surfaceType);
  const globalFields={themeSelect:'theme',autoClosePanel:'autoClosePanel',widgetEnabled:'widgetEnabled'};
  const allowed=new Set(['openSettings','serviceBack',...Object.keys(globalFields)]);
  for(const n of document.querySelectorAll('button,input,select,textarea')){
   n.disabled=!allowed.has(n.id);if(n.disabled)n.title='Activate a supported provider tab first.';
  }
  for(const n of document.querySelectorAll('a[href],summary')){if(n.getAttribute?.('href')==='readable.html'){n.inert=false;n.removeAttribute('aria-disabled');continue}n.inert=true;n.setAttribute('aria-disabled','true');}
  function view(settings){
   document.body.dataset.uiView=settings?'settings':'export';document.body.dataset.mode='current';
   for(const n of document.querySelectorAll('[data-view]'))n.classList.add('hidden');
   for(const id of settings?['uiSettings']:['currentSection',...(surfaceType==='popup'?['browseSection']:[])])$(id)?.classList.remove('hidden');
   $('openSettings').classList.toggle('selected',settings);$('openSettings').setAttribute('aria-pressed',String(settings));
   $('serviceBack').classList.toggle('hidden',!settings);
   $('uiSettings').querySelector('h2').textContent='Interface · all providers';
  }
  function paint(raw){
   const prefs=U.preferences(raw);document.documentElement.dataset.theme=prefs.theme;
   $('themeSelect').value=prefs.theme;$('autoClosePanel').checked=prefs.autoClosePanel;$('widgetEnabled').checked=prefs.widgetEnabled;
  }
  let writes=Promise.resolve();
  for(const [id,key] of Object.entries(globalFields))$(id).addEventListener('change',()=>{
   const value=id==='themeSelect'?$(id).value:$(id).checked;
   // Merge only the explicit browser-wide field; never overwrite an
   // unrelated workspace/monitoring preference from an inactive tab.
   writes=writes.catch(()=>{}).then(async()=>{
    const raw=(await chrome.storage.local.get(U.KEY))[U.KEY]||{};
    const candidate=U.preferences({...raw,[key]:value});
    await chrome.storage.local.set({[U.KEY]:{...raw,[key]:candidate[key]}});
    paint({...raw,[key]:candidate[key]});
   }).catch(()=>{$('status').textContent='Interface setting could not be saved.';});
  });
  chrome.storage.onChanged?.addListener((changes,area)=>{if(area==='local'&&changes[U.KEY])paint(changes[U.KEY].newValue);});
  $('openSettings').addEventListener('click',()=>view(document.body.dataset.uiView!=='settings'));
  $('serviceBack').addEventListener('click',()=>view(false));
  view(surfaceType==='options');
  paint((await chrome.storage.local.get(U.KEY).catch(()=>({})))[U.KEY]);
 }
 async function startProviderPanel(initial,d,p){
  const A=root.CAEArchiveViews,V=root.CAEProviderView,E=root.ChatArchiveExportSelection,M=root.ChatArchiveMarkdown.createRenderer(p.markdownProfile),surface=document.body.dataset.surface;
  let tab=initial,scope=null,chat=null,inventory=null,files=null,config=null,mode='current',catalogAvailable=false,inventorySource=null,filesSource=null,configSource=null,configModel=null,configProjectId=null,selected=new Set(),selectedMessages=new Set(),selectedMessageFiles=new Set(),selectionExclusions=E.emptyOverrides(),selectedResources=new Set(),archivedChats={},expanded=new Set(),collapsed=new Set(),fileCollapsed=new Set(),working=false,epoch=0,connectionCode=null,liveReading=false,currentMessages=null;
  const nav=root.CAEUINavigation;let mainMode='current',historyUI=null,vault=null,monitor=null,catalogMonitor=null,selectorOpen=false,selectionLoading=false,inventoryLoading=null,filesLoading=null,configLoading=null,savedRead=null,archiveCollapseInitialized=false,uiPrefs=root.CAEUIState.preferences();
  const renderStatusNotice=()=>root.CAEUIState.paintNotice(document,{view:document.body.dataset.uiView,mode,surface,selector:selectorOpen});
  const status=(t,owner='')=>{const view=document.body.dataset.uiView,current=view==='export'?'export/'+mode:view;if(owner&&owner!==current)return;$('status').textContent=t;$('status').dataset.owner=owner;$('status').dataset.error='false';renderStatusNotice();},show=(id,on)=>$(id)?.classList.toggle('hidden',!on),txt=(id,t)=>{if($(id))$(id).textContent=t;},enable=(id,on)=>{if($(id))$(id).disabled=!on;};
  const button=(id,f)=>$(id)?.addEventListener('click',()=>{Promise.resolve().then(f).catch(e=>status(String(e.message||e)));});
  const selections=root.CAEUIState.createSelectionController(chrome.storage.session,status);
  const selectionIdentity=()=>R.identityFor(d.id,scope);
  const selectionReady=()=>!!scope&&selections.matches(selectionIdentity());
  function suspendSelections(){const s=selections.suspend();selected=s.chats;selectedResources=s.resources;}
  function saveSelection(kind){return selectionReady()&&selections.save(kind,kind==='chats'?selected:selectedResources);}
  // RETIRE IN C (R11). Replace the snapshot catalog with scoped lookup.
  const localArchiveAvailable=c=>{
// @historical-begin
   if(document.body.dataset.vaultGeneration!=='3')return !!vault?.snapshot().dir&&vault.snapshot().permission==='granted'&&catalogAvailable&&!!archivedChats[c.id]&&!archivedChats[c.id].deleted&&!archivedChats[c.id].purgePending&&!['missing','modified'].includes(archivedChats[c.id].integrity);
// @historical-end
   return false;
  };
  const chatDelivery=c=>root.CAEUIState.chatDelivery(c,{vault:$('outputFolder').checked,format:A.documentFormat(),localAvailable:localArchiveAvailable(c)});
  const chatIds=()=>rows().filter(c=>chatDelivery(c)).map(c=>c.id);
  const fileIds=()=> (files?.items||[]).filter(f=>p.fileView(f).eligible).map(f=>f.id);
  function selectedChats(){if(!selectionReady()||working)throw Error('Verify the active workspace first.');return root.CAEUIState.verifiedSelection(selected,chatIds());}
  function selectedFiles(){if(!selectionReady()||working)throw Error('Verify the active workspace first.');const ids=new Set(root.CAEUIState.verifiedSelection(selectedResources,fileIds()));return (files?.items||[]).filter(f=>ids.has(f.id));}
  const prefKey='cae.export.preferences.v1';let prefs=E.preferences((await chrome.storage.local.get(prefKey).catch(()=>({})))[prefKey]);
  function currentControls(){historyUI?.sync();
   const ready=!!historyUI?.ready?.();
   enable('quickVault',ready&&!!scope?.currentId&&!working&&!selectionLoading);
   enable('outputFolder',ready);
   $('quickVault').title=ready?'Save the complete path and eligible user uploads. File choices apply.':'Connect Vault v3 in Settings first.';
   const active=surface==='panel'&&!prefs.completeConversation&&selectorOpen,hasCategories=Object.keys(E.DEFAULTS).some(k=>k!=='completeConversation'&&prefs[k]);document.body.classList.toggle('message-selector-active',active);show('messageSelector',active);show('quickVault',!active);A.downloadLabels(prefs,active,null,{zip:true});enable('exportCurrent',!!scope?.currentId&&!active&&!working&&!selectionLoading&&hasCategories);enable('reloadMessages',!!scope?.currentId&&!selectionLoading&&!liveReading&&!working);for(const n of document.querySelectorAll('[data-message-selection]'))n.disabled=!chat||selectionLoading||working||(n.dataset.messageSelection==='files'&&!E.rows(chat,prefs).some(r=>r.eligible&&r.attachmentCount));if(chat)updateMessageCount();else enable('downloadMessages',false);currentMessages?.schedule();}
  function applyPrefs(){A.preferences(prefs);if(prefs.completeConversation)selectorOpen=false;currentControls();if(chat&&selectorOpen)renderMessages();}
  async function patchPrefs(patch){const r=await chrome.runtime.sendMessage({type:'CAE_EXPORT_PREFS_PATCH',patch});if(!r?.ok)throw Error(r?.error||'Settings unavailable.');prefs=E.preferences(r.result);applyPrefs();}
  function resetData(){messageViewGeneration++;currentMessages?.stop();working=false;scope=chat=inventory=files=config=configModel=null;historyUI?.sync();inventorySource=filesSource=configSource=null;inventoryLoading=filesLoading=configLoading=savedRead=null;configProjectId=null;selectorOpen=false;selectionLoading=false;vault?.reset();monitor?.reset();catalogMonitor?.reset();suspendSelections();selectedMessages=new Set();selectedMessageFiles=new Set();selectionExclusions=E.emptyOverrides();archivedChats={};catalogAvailable=false;expanded.clear();
// @historical-begin
$('configurationProject')?.replaceChildren(new Option('Choose a project',''));$('configurationSearch').value='';txt('configurationReadStatus','Read archived settings from the connected Vault.');txt('configurationOwner','Saved workspace configuration · read only');txt('configurationWarningText','');show('configurationWarnings',false);
// @historical-end
txt('listSummary','Not loaded');txt('selectedCount','0 chats selected');txt('librarySelectedCount','0 selected');enable('selectAll',false);enable('clearSelection',false);enable('librarySelectAll',false);enable('libraryClear',false);enable('libraryArchive',false);txt('librarySummary','No saved inventory for this workspace.');txt('libraryCount','No inventory loaded.');txt('currentTitle','N/A');txt('scope',d.displayName+' - N/A');enable('exportCurrent',false);enable('exportSelected',false);enable('downloadMessages',false);for(const id of ['configurationDownload','configurationDownloadAll','configurationRefresh'])enable(id,false);show('supportReportText',false);if($('supportReportText'))$('supportReportText').value='';show('messageSelector',false);for(const id of ['groupList','libraryGroups','configurationContent','messageRows'])$(id)?.replaceChildren();}
  function route(next,remember=true){if(nav?.isMain(next)){mainMode=next;if(remember&&surface==='panel')nav.remember(d.id,next).catch(()=>{});}mode=next;const primary=['current','all','library','configuration'].includes(next),view=next==='monitor'?'activity':['settings','tools','trash','configuration'].includes(next)?next:'export';A.mainView(surface,view,nav?.isMain(next)&&next!=='configuration'&&next!=='monitor'?next:'current');if(!primary){for(const section of document.querySelectorAll('main > section'))section.classList.add('hidden');const vis={current:['currentSection',...(surface==='popup'?['browseSection']:['panelBehavior'])],all:['allSection','folderSection','panelBehavior'],library:['librarySection','inventorySection','panelBehavior'],configuration:['configurationSection'],monitor:['manualActivity','syncActivity','libraryActivity','trashMonitor','monitorActions'],settings:['vaultSettings','syncSection','librarySettings','uiSettings'],tools:['toolsHeading','toolsMode','toolsConnection','toolsInventory','toolsSupport','toolsDiagnostics',
// @historical-begin
'toolsIntegrity','toolsJournal','toolsReconciliation','toolsTransactions',
// @historical-end
'quickToolsHeading'],trash:['trashSection']};for(const id of vis[next]||[])show(id,true);if(surface==='popup')show('serviceFooter-'+next,true);}renderStatusNotice();if(next==='monitor'){if(vault)vault.controls();else{txt('manualSummary','Manual download only');txt('manualHint','N/A — durable jobs not enabled for this provider.');}if(monitor)monitor.refresh();else txt('syncStatus','N/A');if(catalogMonitor)catalogMonitor.refresh();else txt('libraryJobStatus',root.CAEUIState.status.librarySummary(root.CAEUIState.status.fromPolling(null,null).library));}
// @historical-begin
if(next==='trash'){txt('trashListStatus',vault?'Reading local Trash…':'N/A — Vault operations not enabled for this provider.');if(vault&&scope){if(!vault.snapshot().dir||vault.snapshot().permission==='granted')vault.readLocalTrash().catch(e=>txt('trashListStatus',e.message));else vault.refresh().catch(e=>txt('trashListStatus',e.message));}}
// @historical-end
if(next==='settings'){
// @historical-begin
refreshLocalEditPolicy();
// @historical-end
monitor?.refresh();catalogMonitor?.refresh();if(vault)vault.controls();
// @historical-begin
else txt('folderStatus','N/A — Vault operations not enabled for this provider.');
// @historical-end
}if(next==='current')currentControls();if(next==='all'&&scope&&(remember||!inventory))loadInventory().catch(e=>status(e.message));
// @historical-begin
if(next==='library'&&scope&&(remember||!files))loadFiles().catch(e=>status(e.message));if(next==='configuration'&&scope&&!config)loadConfig().catch(e=>status(e.message));
// @historical-end
currentMessages?.schedule(next==='current'?0:15000);if(next==='current'&&surface==='panel'&&scope?.currentId&&!prefs.completeConversation&&!selectorOpen)loadMessages().catch(e=>status(e.message));}

// @historical-begin
  function disableEarlierWrites(){for(const id of ['quickVault','outputFolder','libraryArchive','librarySelectAll','libraryClear','libraryOrigin','libraryMedia','libraryContextFilter','libraryArchiveFilter','pickFolder','authorizeVault','syncEnabled','syncScope','syncEnrollment','syncSources','syncApply','libraryMonitor','libraryMonitorOnStart','libraryStop','syncPause','snapshotSettings','toolsReconnectVault','downloadLibraryCatalog','restoreTrashSelected','deleteTrashSelected','reloadTrash','configurationDownload','configurationDownloadAll','configurationReload','configurationRefresh','openStableSettings'])enable(id,false);for(const id of ['refreshLibrary','showWidget'])enable(id,false);for(const id of ['vaultBadge'])txt(id,'Vault: N/A (Beta)');for(const id of ['reviewWriterClaims','writerClaimsStatus','writerClaimsConfirm','exportWriterClaimsDiagnostics','exportAccessDiagnostics','copyAccessDiagnostics','accessDiagnosticsText','downloadLibraryDiagnostics','downloadManualAudit','exportWriterTransactions','downloadLibraryCatalog','catalogStamp'])if($(id))$(id).hidden=true;if($('writerTraceEnabled'))$('writerTraceEnabled').closest('label').hidden=true;enable('chatProviderState',!!p.archiveFilter);}
// @historical-end
  function disableWrites(){
// @historical-begin
    if(document.body.dataset.vaultGeneration!=='3')return disableEarlierWrites();
// @historical-end

   for(const id of ['quickVault','outputFolder','syncEnabled','syncScope','syncEnrollment','syncSources','syncApply',
    'libraryMonitor','libraryMonitorOnStart','libraryStop','syncPause','openStableSettings','showWidget'])enable(id,false);
   enable('chatProviderState',!!p.archiveFilter);
  }
  async function binding(){const now=await activeTab();if(!now||now.id!==tab.id||R.resolve(now.url)?.id!==d.id)throw Error('Active provider changed.');const s=await root.CAEPageController.tab(tab.id).session();if(!R.bind(now.url,s,scope?{providerId:d.id,accountId:scope.accountId}:undefined).ok)throw Error('Provider workspace changed or not verified.');return s;}
  async function request(type,fields={}){if(!scope)throw Error('Workspace is not verified.');const e=epoch,account=scope.accountId,tabId=tab.id,now=await activeTab();if(now?.id!==tabId||R.resolve(now.url)?.id!==d.id)throw Error('Active provider changed.');const result=await root.CAEPageController.tab(tabId)[type]({...fields,expectedAccountId:account});if(e!==epoch||scope?.accountId!==account)throw Error('Workspace changed.');await binding();if(e!==epoch||scope?.accountId!==account)throw Error('Workspace changed.');return result;}
  async function connect(){const e=++epoch;resetData();const now=await activeTab().catch(()=>null);if(!now||R.resolve(now.url)?.id!==d.id){await A.bindDestinationTab(null);if(e!==epoch)return;tab=now||null;connectionCode='TAB_UNAVAILABLE';logo(null);status('Open an active supported session.');return;}tab=now;logo(d);status('Verifying session…');try{let s;try{s=await root.CAEPageController.tab(tab.id).session();}catch{const q=await root.CAEUIState.ensureTab(tab.id);if(!q?.ok||!q.result?.ok)throw Object.assign(Error('Provider bridge unavailable. Reload the provider tab.'),{code:'BRIDGE_UNAVAILABLE'});s=await root.CAEPageController.tab(tab.id).session();}if(e!==epoch)return;const verified=R.bind(now.url,s);if(!verified.ok)throw Error('Workspace not verified.');const selection=await selections.bind(verified.identity);if(e!==epoch||!selection)return;await A.bindDestinationTab(now.id);if(e!==epoch)return;const active=await activeTab().catch(()=>null);if(e!==epoch||active?.id!==now.id||active?.url!==now.url){if(e===epoch)connect().catch(()=>{});return;}scope=s;selected=selection.chats;selectedResources=selection.resources;connectionCode=null;chrome.runtime.sendMessage({type:'CAE_UI_BIND',tabId:tab.id,accountId:s.accountId,display:s.display,observed:s.observed}).catch(()=>{});txt('scope',p.scopeLine(s));txt('currentTitle',s.currentId?s.title||'N/A':'N/A');currentControls();status('Provider session connected.');route(mode,false);if(mode==='current'&&!prefs.completeConversation&&surface==='panel')loadMessages().catch(e=>status(e.message));enable('refreshLibrary',true);enable('openStableSettings',surface!=='options');enable('showWidget',!!d.capabilities.pollingMonitoring);vault?.refresh().catch(e=>status(e.message));if(!['monitor','settings'].includes(mode)){monitor?.refresh();catalogMonitor?.refresh();}}catch(e2){if(e===epoch){resetData();connectionCode=e2.code||(Number.isInteger(e2.httpStatus)?'HTTP_'+e2.httpStatus:'WORKSPACE_UNVERIFIED');status(e2.message);}}}
  function node(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
  function valid(e,a=scope?.accountId){return e===epoch&&!!scope&&scope.accountId===a;}
// @historical-begin
  function savedView(view){

if(savedRead?.view===view)return savedRead.task;const e=epoch,a=scope?.accountId;const task=Promise.resolve().then(()=>vault?.readCatalog(view)).then(r=>valid(e,a)?r:null).catch(()=>null);const entry={view,task};savedRead=entry;task.finally(()=>{if(savedRead===entry)savedRead=null;});return task;

  }
// @historical-end

// @historical-begin
  function refreshLocalEditPolicy(){if(!A.localEditPolicyControl)return;refreshLocalEditPolicy.control ||= A.localEditPolicyControl(()=>root.CAEVaultAccess.providerWriter(d.id),()=>({dir:vault?.snapshot().dir,account:scope?.accountId,ready:!!scope&&vault?.snapshot().permission==='granted'}),status);refreshLocalEditPolicy.control();}
// @historical-end

// @historical-begin
  function useEvidence(saved){if(saved?.registered!==true){catalogAvailable=false;for(const [id,r]of Object.entries(archivedChats))archivedChats[id]={...r,integrity:'unverified',captureComplete:null,captureCoverage:null};return;}catalogAvailable=true;archivedChats=saved.chats||{};}
  function chatCurrency(c){const a=archivedChats[c.id];if(!catalogAvailable)return 'unknown';if(!a)return inventorySource==='live_api'?'missing':'unknown';if(a.deleted)return 'unknown';if(c.localOnly||inventorySource!=='live_api')return 'saved';const timestamp=Date.parse(a.updated),revision=Date.parse(c.updated);if(!Number.isFinite(timestamp)||!Number.isFinite(revision))return 'unknown';return timestamp===revision&&a.title===c.title&&String(a.projectId||'')===String(c.projectId||'')&&a.archived===c.archived?'current':'outdated';}
// @historical-end
  async function verifyListedChat(id){
   const list=inventory,a=scope?.accountId,e=epoch;
   const c=rows().find(x=>x.id===id);
   if(!c||!a||inventorySource!=='live_api'||working||inventoryLoading||!historyUI?.ready?.())return;
   const same=()=>valid(e,a)&&inventory===list&&inventorySource==='live_api'&&!inventoryLoading;
   const ok=await historyUI.verifyRevision(c,d.dialogueCaptureRevision,async()=>{
    if(!same())throw Error('Refresh the list.');
    const {observation}=await root.CAEConversationObservation.readProjection({
     providerId:d.id,workspaceId:a,conversationId:id,purpose:'archive',
     read:()=>request('observation',{chat:{id},scope:'selected_path',purpose:'archive'})
    });
    if(!same())throw Error('Refresh the list.');
    return observation;
   });
   if(same())status(ok?'Saved active path verified.':'Revision not confirmed. Review the chat or refresh the list.','export/all');
  }
  function chatProjection(c){
// @historical-begin
   if(document.body.dataset.vaultGeneration!=='3')return chatRow(c);
// @historical-end
   return root.CAEPageController.chat(historyUI,d,c,inventorySource==='live_api',chatDelivery(c));
  }
// @historical-begin
  function chatRow(c){const view=p.chatView(c,{currency:chatCurrency(c),remote:c.localOnly?'unavailable':inventorySource!=='live_api'?'unknown':c.archived===true?'archived':c.archived===false?'active':'unknown',vaultAvailable:catalogAvailable}),delivery=chatDelivery(c);return {...view,requiredCaptureContract:d.dialogueCaptureRevision,captureContractRevision:archivedChats[c.id]?.captureContractRevision??null,indexed:catalogAvailable&&archivedChats[c.id]?.indexed===true,integrity:archivedChats[c.id]?.integrity||null,integrityCheckedAt:archivedChats[c.id]?.integrityCheckedAt??null,integritySource:archivedChats[c.id]?.integritySource??null,captureComplete:archivedChats[c.id]?.captureComplete??null,captureCoverage:archivedChats[c.id]?.captureCoverage??null,selectable:!!delivery,localExport:root.CAEUIState.canDownloadSavedMarkdown(c,localArchiveAvailable(c)),note:[view.note,root.CAEUIState.localArchiveNote(c,{vault:$('outputFolder').checked,format:A.documentFormat(),localAvailable:localArchiveAvailable(c)})].filter(Boolean).join(' · ')};}
  function historicalRows(){const entries=inventory?.items||[],seen=new Set(entries.map(x=>x.id)),all=entries.filter(x=>!archivedChats[x.id]?.deleted).map(x=>({...x,providerVerified:inventorySource==='live_api',locallyRestored:!!archivedChats[x.id]?.localRestore}));for(const [id,x]of Object.entries(archivedChats)){if(x.deleted||seen.has(id))continue;all.push({id,title:x.title,projectId:x.projectId||'',project:inventory?.projects?.find(p=>p.id===x.projectId)?.name||'',archived:x.archived,created:x.created,updated:x.updated,localOnly:true,canMoveLocal:inventorySource==='live_api'&&!x.localRestore,locallyRestored:!!x.localRestore});}return all;}
// @historical-end
  function rows(){
// @historical-begin
   if(document.body.dataset.vaultGeneration!=='3')return historicalRows();
// @historical-end
   return inventory?.items||[];
  }
  function visible(){return A.chatFilter(rows(),chatProjection,A.chatFilters());}
  function openProject(id){if(!id)return;historyUI?.openProject?.(id);
// @historical-begin
configMode='projects';configProjectId=id;$('configurationSearch').value='';
// @historical-end
route('configuration');
// @historical-begin
if(config)renderConfig();
// @historical-end
}
  function renderChats(){const all=rows(),renderedEpoch=epoch;
   historyUI?.observe?.(all,inventorySource==='live_api',renderChats);
   root.CAEPageViews.chats({evidence:historyUI?.summary?.(),incomplete:inventorySource==='live_api'&&inventory?.complete!==true,provider:d.id,account:scope?.accountId,redraw:renderChats,current:()=>renderedEpoch===epoch&&!!scope,onVerify:verifyListedChat,rows:all,projects:inventory?.projects||[],project:chatProjection,archiveLabel:'Archived ('+d.displayName+')',emptyProjects:false,selected,collapsed,collapseInitialized:archiveCollapseInitialized,disabled:working||!selectionReady(),onProject:openProject,onMoveRestored:(id,unlisted)=>vault?.moveRestored(id,unlisted),onLocalExport:id=>{if(renderedEpoch!==epoch||!selectionReady()||working)return;const c=rows().find(x=>x.id===id);if(!root.CAEUIState.canDownloadSavedMarkdown(c,c&&localArchiveAvailable(c)))return;submitDownload('all',[{id:c.id,title:c.title,localArchive:true}],{...prefs,completeConversation:true},{documentFormat:'markdown'}).catch(e=>status(e.message));},onToggle:id=>{collapsed.has(id)?collapsed.delete(id):collapsed.add(id);renderChats();},onSelect:(ids,on)=>{if(renderedEpoch!==epoch||!selectionReady()||working)return;for(const id of ids)on?selected.add(id):selected.delete(id);saveSelection('chats');renderChats();}});archiveCollapseInitialized=true;const count=all.length;txt('listSummary',inventorySource==='live_api'?`${inventory.items.length} current chats in ${inventory.projects?.length||0} projects. Limited inventory.`:`${count} saved chats; checking provider for updates…`);countSelection();}
  function countSelection(){const canWrite=historyUI?.ready?.(),v=visible().filter(x=>chatDelivery(x)),ids=v.map(x=>x.id),coverage=root.CAEUIState.selectionCoverage(selected,chatIds(),ids),hidden=coverage.hidden.length,unresolved=coverage.unresolved.length;txt('selectedCount',selected.size+' chats selected'+(hidden?` (${hidden} hidden by filters)`:'')+(unresolved?` (${unresolved} not currently verified; excluded from this export)`:'') );enable('exportSelected',selectionReady()&&selected.size>unresolved&&!working&&(!$('outputFolder').checked||canWrite));enable('clearSelection',selectionReady()&&!working&&selected.size>0);txt('exportSelected',unresolved?($('outputFolder').checked?'Save verified selection to Vault v3':'Download verified selection ZIP'):($('outputFolder').checked?'Save selection to Vault v3':'Download selection ZIP'));const selection=root.CAEUIState.selection(ids,selected);$('selectAll').checked=selection.checked;$('selectAll').indeterminate=selection.mixed;$('selectAll').disabled=!selectionReady()||working||!ids.length;}
  function count(){countSelection();}
// @historical-begin
  function savedInventory(saved){const projects=[...new Map([...(saved.projects||[]),...(saved.inventory?.projects||[])].map(x=>[x.id,x])).values()];const items=(saved.inventory?.items||Object.entries(saved.chats||{}).filter(([,x])=>!x.deleted).map(([id,x])=>({id,title:x.title,projectId:x.projectId||'',project:projects.find(p=>p.id===x.projectId)?.name||'',archived:x.archived,created:x.created,updated:x.updated})));return {items,projects,complete:false,coverage:saved.inventory?.coverage||null};}

  async function refreshSavedAfterCommit(){const e=epoch,a=scope?.accountId,h=vault?.snapshot().dir;if(!a||!h||vault.snapshot().permission!=='granted')return;await savedRead?.task?.catch(()=>{});if(!valid(e,a)||vault?.snapshot().dir!==h)return;const saved=await vault.readCatalog('chats');if(!valid(e,a)||vault?.snapshot().dir!==h)return;useEvidence(saved);if(saved?.registered!==true){renderChats();return;}if(inventorySource!=='live_api'){inventory=savedInventory(saved);inventorySource='saved';}renderChats();}
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&(mode==='all'||inventory)&&root.CAEUIDiagnosticExport?.trashCommitted(changes,d.id,scope?.accountId))refreshSavedAfterCommit().catch(()=>{});});
// @historical-end
  function loadInventory(){
// @historical-begin
   if(document.body.dataset.vaultGeneration!=='3')return historicalInventory();
// @historical-end
   if(!scope||inventoryLoading)return inventoryLoading||Promise.resolve();
   const e=epoch,a=scope.accountId;
   status('Loading conversations…','export/all');
   const task=request('inventory').then(result=>{
    if(!valid(e,a))return;
    inventory=result;inventorySource='live_api';historyUI?.refreshEvidence?.();renderChats();
    status('Updated list: '+result.items.length+' conversations. '+p.chatNote(result),'export/all');
   }).catch(err=>{
    if(!valid(e,a))return;
    inventorySource='unknown';if(inventory)renderChats();
    status('Could not update conversations. '+err.message,'export/all');
   }).finally(()=>{if(inventoryLoading===task)inventoryLoading=null;});
   inventoryLoading=task;return task;
  }
// @historical-begin
  function historicalInventory(){if(!scope)return Promise.resolve();if(inventoryLoading)return inventoryLoading;const e=epoch,a=scope.accountId;status(inventory?'Refreshing conversations; saved list remains available…':'Loading saved conversations…','export/all');const task=A.cacheFirst({read:()=>savedView('chats'),refresh:()=>request('inventory'),valid:()=>valid(e,a),onSaved:(saved,live)=>{useEvidence(saved);if(!live&&saved.registered===true){inventory=savedInventory(saved);inventorySource='saved';renderChats();}else if(inventory)renderChats();},onLive:result=>{inventory=result;inventorySource='live_api';renderChats();status(`Updated list: ${result.items.length} conversations. `+p.chatNote(result),'export/all');},onError:err=>{status(inventory?'Showing saved chat list. Could not update: '+err.message:err.message,'export/all');if(inventory)txt('listSummary',rows().length+' saved chats · update unavailable');}});inventoryLoading=task;task.finally(()=>{if(inventoryLoading===task)inventoryLoading=null;});return task;}

  function visibleFiles(){return A.fileFilter(files?.items||[],p.fileView,A.fileFilters());}
  function fileControls(){const ids=visibleFiles().filter(f=>p.fileView(f).eligible).map(f=>f.id),s=root.CAEUIState.selection(ids,selectedResources),v=vault?.snapshot(),bound=!!v?.dir&&v.permission==='granted',busy=['queued','running','waiting','paused'].includes(v?.job?.status);$('librarySelectAll').checked=s.checked;$('librarySelectAll').indeterminate=s.mixed;const coverage=root.CAEUIState.selectionCoverage(selectedResources,fileIds(),ids),hidden=coverage.hidden.length,unresolved=coverage.unresolved.length;enable('librarySelectAll',selectionReady()&&ids.length>0&&!busy&&!working);enable('libraryClear',selectionReady()&&!busy&&!working&&selectedResources.size>0);enable('libraryArchive',selectionReady()&&bound&&!busy&&!working&&selectedResources.size>unresolved);txt('librarySelectedCount',selectedResources.size+' selected'+(hidden?` (${hidden} hidden by filters)`:'')+(unresolved?` (${unresolved} not currently verified or eligible; excluded from this export)`:'') );txt('refreshLibrary',files?'Refresh inventory':'Start inventory');}
  function renderFiles(){const all=files?.items||[],renderedEpoch=epoch;A.fileList({rows:all,project:p.fileView,selected:selectedResources,collapsed:fileCollapsed,disabled:!selectionReady()||working||['queued','running','waiting','paused'].includes(vault?.snapshot().job?.status),warnings:files?.warnings,onToggle:id=>{fileCollapsed.has(id)?fileCollapsed.delete(id):fileCollapsed.add(id);renderFiles();},onSelect:(ids,on)=>{if(renderedEpoch!==epoch||!selectionReady()||working)return;for(const id of ids)on?selectedResources.add(id):selectedResources.delete(id);saveSelection('resources');renderFiles();}});txt('librarySummary',all.filter(f=>f.archiveStatus!=='trash').length+' records · '+(filesSource==='saved'?'saved inventory; checking API for updates':filesSource==='saved_unavailable'?'saved inventory; update unavailable':'partial inventory')+' · '+p.fileNote);fileControls();}
  function loadFiles(){if(!vault?.snapshot().dir)return Promise.resolve();if(!scope)return Promise.resolve();if(filesLoading)return filesLoading;const e=epoch,a=scope.accountId;let local=null,remote=null,current=[],failed=false;const previous=files?.items||[];const publish=()=>{if(!valid(e,a))return;const items=root.CAEResourceCatalog.inventory(d.id,a,local?.items||previous,remote?.items||[],current,local?.registered);files={...(remote||{}),items,complete:false};filesSource=remote?'live_api':failed?'saved_unavailable':'saved';renderFiles();};status(files?'Refreshing inventory; saved list remains available…':'Loading saved inventory…','export/library');const task=A.cacheFirst({read:()=>savedView('files'),refresh:async()=>{const v=await request('CAE_LIBRARY_INVENTORY');return v;},valid:()=>valid(e,a),onSaved:(saved)=>{local=saved;publish();},onLive:v=>{remote=v;publish();status(p.fileNote,'export/library');},onError:e=>{failed=true;if(files&&filesSource==='saved'){filesSource='saved_unavailable';renderFiles();}status(files?'Saved inventory displayed; update unavailable: '+e.message:e.message,'export/library');}}).then(async()=>{if(!valid(e,a)||!scope?.currentId)return;const currentId=scope.currentId;try{const c=await request('CAE_GET_CHAT',{chat:{id:currentId}});if(valid(e,a)&&scope?.currentId===currentId){current=c.resources||[];publish();}}catch{} });filesLoading=task;task.finally(()=>{if(filesLoading===task)filesLoading=null;});return task;}
  let configMode='account';function renderConfig(){const snapshot=configModel,e=epoch;const result=A.configuration({snapshot,mode:configMode,projectId:configProjectId,valid:!!scope&&!!configModel,isCurrent:()=>e===epoch&&snapshot===configModel&&!!scope,projectFor:(s,id)=>s.projects.find(p=>p.id===id)||null,projectsSupported:d.capabilities.projects===true});configProjectId=result.projectId;txt('configurationOwner',p.scopeLine(scope)+' · '+(configSource==='saved'?'Saved snapshot':'Live verified workspace'));txt('configurationReadStatus',configSource==='saved'?'Saved snapshot loaded · partial provider coverage.':p.configNote);txt('configurationWarningText',(config?.warnings||[]).join('\n'));show('configurationWarnings',!!config?.warnings?.length);enable('configurationDownload',!!scope&&!!result.model);enable('configurationDownloadAll',!!scope&&!!snapshot);enable('configurationProject',!!snapshot);enable('configurationSearch',!!snapshot);enable('configurationReload',!!scope&&!!vault?.snapshot().dir);enable('configurationRefresh',!!scope&&!['queued','running','waiting','paused'].includes(vault?.snapshot().job?.status));}
  function publishConfig(next,source){
   const model=p.configModel(next,scope.accountId,{saved:source==='saved',captured:next.savedAt?new Date(next.savedAt).toISOString():new Date().toISOString()});
   config=next;configSource=source;configModel=model;renderConfig();
  }
  function loadConfig(savedOnly=true){
   if(!vault?.snapshot().dir)return Promise.resolve();
   if(!scope)return Promise.resolve();
   const e=epoch,a=scope.accountId,current=()=>valid(e,a);
   if(configLoading){
    if(savedOnly||configLoading.source==='live')return configLoading;
    // Preserve an explicit refresh that arrived during a passive read.
    return configLoading.then(()=>current()?loadConfig(false):undefined);
   }
   const source=savedOnly?'saved':'live';
   show('configurationReadProgress',true);$('configurationContent').setAttribute('aria-busy','true');
   const task=root.CAEConfigurationDocument.readChoice(source,{
    saved:()=>savedView('configuration'),refresh:()=>request('CAE_CONTEXT'),current
   }).then(next=>{
    if(!current())return;
    if(!next){
     if(!config)txt('configurationReadStatus','No verified saved configuration. Use Refresh to request one.');
     enable('configurationRefresh',true);return;
    }
    publishConfig(next,source);
    if(!savedOnly)status('Live configuration read; not archived. Unavailable fields N/A.');
   }).catch(err=>{
    if(current())txt('configurationReadStatus',(config?'Previous configuration retained. ':'')+err.message);
   }).finally(()=>{
    if(configLoading!==task)return;
    configLoading=null;
    show('configurationReadProgress',false);$('configurationContent').setAttribute('aria-busy','false');
   });
   task.source=source;configLoading=task;return task;
  }
  async function refreshConfig(){if(vault?.snapshot().dir&&vault.snapshot().permission==='granted'){const job=await vault.submit('configuration',undefined,{stay:true});if(job){txt('configurationRefreshStatus','Provider refresh accepted.');show('configurationProviderProgress',true);}}else await loadConfig(false);}
  async function exportConfig(all){if(!scope||!configModel)throw Error('Read configuration first.');const e=epoch,snapshot=configModel;await binding();if(e!==epoch||snapshot!==configModel)throw Error('Configuration changed.');const C=root.CAEConfigurationDocument,entry=(name,model)=>({path:name+'.md',content:C.markdown(model)}),project=snapshot.projects.find(x=>x.id===configProjectId);const entries=all?[entry('Account',snapshot.accountDoc),entry('Workspace',snapshot.workspaceDoc),entry('Schedules',snapshot.schedulesDoc),...snapshot.projects.map(x=>entry('Projects/'+M.safeFilename(x.name)+' ['+x.id+']',x.display))]:[configMode==='projects'&&project?entry(M.safeFilename(project.name),project.display):configMode==='account'?entry('Account',snapshot.accountDoc):configMode==='workspace'?entry('Workspace',snapshot.workspaceDoc):configMode==='schedules'?entry('Schedules',snapshot.schedulesDoc):null].filter(Boolean);if(!entries.length)throw Error('Choose a project.');if(all){const blob=await root.ChatArchiveZip.makeZip(entries);await binding();if(e!==epoch||snapshot!==configModel)throw Error('Configuration changed.');save(blob,d.displayName+'-configuration.zip');}else save(new Blob([entries[0].content],{type:'text/markdown;charset=utf-8'}),d.displayName+'-'+entries[0].path);status('Configuration downloaded.');}
// @historical-end
  function save(blob,name){const u=URL.createObjectURL(blob),a=node('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}

  // A DOM generation belongs to the rendered rows, not to the latest API object.
  let messageViewGeneration=0;
  const messageReview=E.createCurrentSelectionState(chrome.storage.session,d.id,status),reviewBinding=()=>({accountId:scope?.accountId,conversationId:scope?.currentId});
  function persistCurrentSelection(){if(chat&&scope?.currentId===chat.id)return messageReview.save(reviewBinding(),chat,selectedMessages,selectedMessageFiles,selectionExclusions);}
  function acknowledgeReview(){if(messageReview.acknowledge(reviewBinding())&&chat)previewStatus(chat);}
  function currentMessageProjection(){return E.choiceProjection(chat,prefs,selectedMessages,selectedMessageFiles);}
  function updateMessageCount(){if(!chat)return;const c=currentMessageProjection();txt('messageSelectedCount',c.label);A.downloadLabels(prefs,selectorOpen,c.files,{zip:true});enable('downloadMessages',c.chosen>0&&!selectionLoading&&!working&&!messageReview.pending(reviewBinding())&&!['pending','streaming'].includes(chat.current?.status));}
  function renderMessages(){if(!chat)return;const rendered=++messageViewGeneration,renderedId=chat.id;show('messageSelector',selectorOpen&&!prefs.completeConversation);root.CAEPageViews.current({list:$('messageRows'),rows:E.choices(chat,prefs),chat,expanded,isSelected:r=>selectedMessages.has(r.id),isCurrent:()=>rendered===messageViewGeneration&&chat?.id===renderedId&&scope?.currentId===renderedId,onSelect:(r,on)=>{E.toggleChoice(selectedMessages,selectionExclusions.text,r.id,on);acknowledgeReview();persistCurrentSelection();updateMessageCount();},isFileSelected:f=>selectedMessageFiles.has(f.id),onFileSelect:(f,on)=>{E.toggleChoice(selectedMessageFiles,selectionExclusions.files,f.id,on);acknowledgeReview();persistCurrentSelection();updateMessageCount();}});currentControls();}
  function previewStatus(fresh,lost=0){
   messageReview.mark(reviewBinding(),lost);txt('messageSelectionStatus',messageReview.notice(reviewBinding())||(fresh.current?.status==='pending'?'Waiting for the response…':fresh.current?.status==='streaming'?'Response in progress…':''));
   show('messageSelectionStatus',!!$('messageSelectionStatus')?.textContent);
  }
  async function acceptMessages(fresh,{initial=false}={}){
   if(fresh?.id!==scope?.currentId||!Array.isArray(fresh.messages)||!fresh.messages.length&&fresh.current?.status!=='pending')throw Error('No readable messages returned.');
   const old=chat,b=reviewBinding(),e=epoch;if(root.CAECurrentConversation.regresses(old,fresh))return;
   let lost=0;
   if(old?.id===fresh.id){
    const kept=messageReview.reconcile(b,old,fresh,selectedMessages,selectedMessageFiles,expanded,selectionExclusions);
    selectedMessages=kept.selected;selectedMessageFiles=kept.files;selectionExclusions=kept.excluded;expanded.clear();for(const id of kept.expanded)expanded.add(id);lost=kept.lost;
   }else{const v=await messageReview.restore(b,fresh,{all:initial});if(e!==epoch||scope?.accountId!==b.accountId||scope?.currentId!==b.conversationId||chat!==old)return;selectedMessages=v.selected;selectedMessageFiles=v.files;selectionExclusions=v.excluded;lost=v.lost;expanded.clear();}
   const changed=!old||old.id!==fresh.id||E.selectorSignature(old)!==E.selectorSignature(fresh)||old.current?.status!==fresh.current?.status||JSON.stringify(E.rows(old,prefs))!==JSON.stringify(E.rows(fresh,prefs));
   chat=fresh;if(typeof fresh.title==='string'&&fresh.title.trim())txt('currentTitle',fresh.title);
   previewStatus(fresh,lost);if(changed||lost)persistCurrentSelection();if(changed)renderMessages();else currentControls();
  }
  async function readCurrentPreview(b){
   if(!valid(b.epoch,b.accountId)||tab?.id!==b.tabId||scope.currentId!==b.conversationId)throw Error('Current conversation changed.');
   const now=await activeTab();if(now?.id!==b.tabId||R.resolve(now.url)?.id!==d.id)throw Error('Active provider changed.');
   const fresh=await root.CAEPageController.tab(b.tabId).current({chat:{id:b.conversationId},expectedAccountId:b.accountId});
   // readCurrent verifies the account and provider route before and after its
   // API read. The UI only rechecks its active tab/binding; another status RPC
   // would add an account request to every fast refresh without stronger proof.
   const active=await activeTab();
   if(!valid(b.epoch,b.accountId)||tab?.id!==b.tabId||scope.currentId!==b.conversationId||active?.id!==b.tabId||active.url!==now.url)throw Error('Current conversation or workspace changed.');
   return fresh;
  }
  function currentBinding(){return scope?.currentId?{providerId:d.id,accountId:scope.accountId,conversationId:scope.currentId,tabId:tab?.id,epoch}:null;}
  async function loadMessages(){
   if(selectionLoading||working||!scope?.currentId||prefs.completeConversation)return;
   currentMessages?.stop();const e=epoch,b=currentBinding();selectorOpen=true;selectionLoading=true;currentControls();show('messageLoadProgress',true);
   try{const fresh=await readCurrentPreview(b);if(e!==epoch)return;await acceptMessages(fresh,{initial:true});status('Select messages from the verified branch.');}
   finally{if(e===epoch){selectionLoading=false;show('messageLoadProgress',false);currentControls();if(['pending','streaming'].includes(chat?.current?.status))currentMessages.schedule(3000);}}
  }
  currentMessages=root.CAECurrentConversation.create({runtime:chrome.runtime,
   context:()=>surface==='panel'&&mode==='current'&&selectorOpen&&!prefs.completeConversation&&!selectionLoading&&!working&&document.visibilityState==='visible'?currentBinding():null,
   read:readCurrentPreview,apply:fresh=>acceptMessages(fresh),
   onError:()=>{txt('messageSelectionStatus','Live refresh unavailable; existing selection retained. Use Refresh to retry.');show('messageSelectionStatus',true);},
   onBusy:running=>{liveReading=running;currentControls();}
  });
  document.addEventListener('visibilitychange',()=>currentMessages.schedule(document.visibilityState==='visible'?0:15000));
  window.addEventListener('pagehide',()=>currentMessages.dispose(),{once:true});
  function selectMessages(mode){if(!chat||selectionLoading||working)return;E.changeChoices(chat,prefs,selectedMessages,selectedMessageFiles,mode,selectionExclusions);acknowledgeReview();persistCurrentSelection();renderMessages();}
  async function submitDownload(mode,items,intent,options={}){
   if(working||!scope||!items.length)return;
   const e=epoch,account=scope.accountId,tabId=tab.id,format=options.documentFormat||A.documentFormat();
   const M=root.CAEManualCommands,requestId=crypto.randomUUID();working=true;currentControls();count();
   try{
    await M.submit({provider:d.id,account,tabId,requestId,display:scope.display,mode,destination:'download',
     items,selectionCount:items.length,documentFormat:format,...(mode==='current'?{exportSelection:intent}:{batchPreferences:intent})},{
     context:()=>({provider:d.id,account:scope?.accountId,tabId:tab?.id,epoch,currentId:scope?.currentId,dir:vault?.snapshot().dir}),
     observe:()=>binding(),
     validateSelection:async selection=>{
      const latest=await readCurrentPreview({epoch:e,accountId:account,tabId,conversationId:selection.conversationId});
      if(!valid(e,account)||messageReview.pending(reviewBinding()))throw Error('Selection changed. Review the current conversation.');
      try{E.validate(latest,selection);}catch(error){await acceptMessages(latest);throw error;}
     },
     storage:root.CAEPageController.storage(),
     dispatch:o=>root.CAEUIState.archiveCommand('export','submit',o)
    });
    if(valid(e,account)){if(vault?.focusJob)await vault.focusJob(requestId);else await vault?.refresh();if(mode!=='current'||!messageReview.pending(reviewBinding()))await accepted();}
   }finally{if(e===epoch){working=false;currentControls();count();}}
  }
  async function downloadCurrent(){if(!prefs.completeConversation){if(surface==='popup')return openPanel('current');await loadMessages();return;}if(!scope?.currentId)return;return submitDownload('current',[{id:scope.currentId,title:scope.currentTitle||'Current conversation'}],{...prefs,completeConversation:true,conversationId:scope.currentId});}
  async function downloadSelected(){if(!chat||chat.id!==scope?.currentId||!selectorOpen||prefs.completeConversation||selectionLoading||working||messageReview.pending(reviewBinding())||['pending','streaming'].includes(chat.current?.status))return;const bound=chat,ids=currentMessageProjection().ids;if(!ids.length)return;const intent=currentMessageProjection().intent;if(!intent)return;E.validate(bound,intent);return submitDownload('current',[{id:bound.id,title:bound.title}],intent);}
  async function bulk(){
   const ids=selectedChats();if(!ids.length)return;
   const items=root.CAEManualCommands.batch(rows(),ids,chatDelivery).map(({id,title,localArchive})=>({id,title,localArchive}));
   return submitDownload('all',items,{...prefs,completeConversation:true});
  }
  async function openPanel(next){const win=tab?.windowId;if(!Number.isInteger(win))throw Error('Activate a provider tab.');const open=chrome.sidePanel.open({windowId:win});await chrome.storage.session.set({['cae.ui.intent.'+win]:nav?nav.intent(d.id,win,next):{mode:next,at:Date.now(),nonce:crypto.randomUUID()}});await open;if(surface==='popup')window.close();}
  applyPrefs();A.bindDocumentFormat?.(()=>{currentControls();if(mode==='all')renderChats();});disableWrites();A.prepareServiceUI(surface);A.mainLayout(surface,mode);$('chatProviderState').replaceChildren(...[['all','All provider states'],['active','Active'],['archived','Provider archive'],['unavailable','Not listed']].map(([v,l])=>{const n=node('option',l);n.value=v;return n;}));$('chatContainer').replaceChildren(...p.containerOptions.map(([v,l])=>{const n=node('option',l);n.value=v;return n;}));$('search').placeholder=p.chatSearch;const h=$('librarySection')?.querySelector('h2');if(h)h.textContent=p.fileTitle;
// @historical-begin
$('librarySearch').placeholder=p.fileSearch;
// @historical-end

  for(const [id,m]of Object.entries({modeCurrent:'current',modeAll:'all',modeLibrary:'library',modeConfiguration:'configuration',modeMonitor:'monitor',openSettings:'settings',openTools:'tools',openTrash:'trash',serviceBack:'current',toolsBack:'current',trashBack:'current'}))button(id,()=>surface==='options'&&mode==='tools'&&['serviceBack','toolsBack'].includes(id)?nav.closeOptions():surface==='popup'&&['all','library','configuration','monitor'].includes(m)?openPanel(m):route(['serviceBack','toolsBack','trashBack'].includes(id)?mainMode:m));for(const [id,m]of Object.entries({openChats:'all',openFiles:'library',openPanelConfiguration:'configuration',openPanelMonitor:'monitor',fullSettings:'settings',fullTools:'tools',fullTrash:'trash',openMonitor:'monitor'}))$(id)?.addEventListener('click',()=>openPanel(m).catch(e=>status(e.message)));
  async function saveArchive(mode){
   if(!historyUI?.ready?.()||working)throw Error('Connect Vault v3 in Settings first.');
   if(await historyUI.save(mode))await accepted();
  }
  button('quickVault',()=>saveArchive('current'));
  button('exportCurrent',downloadCurrent);button('downloadMessages',downloadSelected);button('reloadMessages',loadMessages);button('exportSelected',()=>$('outputFolder').checked?saveArchive('all'):bulk());button('reconnect',connect);button('refreshStatus',connect);button('loadAll',()=>{const had=!!inventory;route('all');if(had)return loadInventory();});button('openConfiguration',()=>route('configuration'));
// @historical-begin
button('refreshLibrary',()=>catalogMonitor&&vault?.snapshot().permission==='granted'?catalogMonitor.start().then(()=>route('monitor')):loadFiles());button('configurationRefresh',refreshConfig);button('configurationReload',()=>loadConfig(true));button('configurationDownload',()=>exportConfig(false));button('configurationDownloadAll',()=>exportConfig(true));
// @historical-end
for(const n of document.querySelectorAll('[data-message-selection]'))n.addEventListener('click',()=>selectMessages(n.dataset.messageSelection));
  button('exportMenuToggle',()=>{const open=$('exportContentMenu').classList.contains('hidden');show('exportContentMenu',open);$('exportMenuToggle').setAttribute('aria-expanded',String(open));});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('exportContentMenu').classList.contains('hidden')){show('exportContentMenu',false);$('exportMenuToggle').setAttribute('aria-expanded','false');$('exportMenuToggle').focus();}});$('currentSelect').addEventListener('change',()=>patchPrefs({completeConversation:$('currentSelect').checked}).catch(e=>status(e.message)));for(const n of document.querySelectorAll('[data-export-field]'))n.addEventListener('change',()=>patchPrefs({[n.dataset.exportField]:n.checked}).catch(e=>status(e.message)));$('exportAll').addEventListener('change',()=>patchPrefs(Object.fromEntries(Object.keys(E.DEFAULTS).filter(k=>k!=='completeConversation').map(k=>[k,$('exportAll').checked]))).catch(e=>status(e.message)));
  A.bindDestination?.(()=>{if(mode==='all')renderChats();else count();});$('search').addEventListener('input',renderChats);$('chatContainer').addEventListener('change',renderChats);$('chatArchived').addEventListener('change',renderChats);$('chatProviderState').addEventListener('change',renderChats);
// @historical-begin
$('librarySearch').addEventListener('input',renderFiles);for(const id of ['libraryOrigin','libraryMedia','libraryContextFilter','libraryArchiveFilter']){$(id).disabled=false;$(id).addEventListener('change',renderFiles);}$('librarySelectAll').addEventListener('change',()=>{if(!selectionReady()||working)return;for(const r of visibleFiles().filter(f=>p.fileView(f).eligible))$('librarySelectAll').checked?selectedResources.add(r.id):selectedResources.delete(r.id);saveSelection('resources');renderFiles();});button('libraryClear',()=>{if(!selectionReady()||working)return;selectedResources.clear();saveSelection('resources');renderFiles();});button('libraryArchive',()=>vault.submit('resources'));$('selectAll').addEventListener('change',()=>{if(!selectionReady()||working)return;for(const x of visible().filter(x=>chatDelivery(x)))$('selectAll').checked?selected.add(x.id):selected.delete(x.id);saveSelection('chats');renderChats();});button('clearSelection',()=>{if(!selectionReady()||working)return;selected.clear();saveSelection('chats');renderChats();});for(const [k,l]of Object.entries(p.configSections))button('configuration'+l,()=>{configMode=k;if(config)renderConfig();});$('configurationSearch').addEventListener('input',()=>{if(config)renderConfig();});$('configurationProject').addEventListener('change',()=>{configProjectId=$('configurationProject').value||null;if(config)renderConfig();});
// @historical-end

  const refresh=async()=>{const t=await activeTab().catch(()=>null),next=R.resolve(t?.url);if(next?.id!==d.id){epoch++;resetData();return;}if(!scope||t?.id!==tab?.id||t?.url!==tab?.url)connect();};chrome.tabs.onActivated?.addListener(info=>{if(surface!=='options'&&info.windowId===tab?.windowId)refresh();});chrome.tabs.onUpdated?.addListener((id,ch,t)=>{if((surface==='options'?id===pinnedTab:t?.active&&t.windowId===tab?.windowId)&&(ch.url||ch.status==='complete'))refresh();});window.addEventListener('focus',()=>refresh());
  const key='cae.ui.intent.'+tab?.windowId;if(surface==='panel'){mainMode=mode=nav?await nav.restore(d.id):'current';const accept=async i=>{if(nav?await nav.consume(i,d.id,tab?.windowId):i&&Date.now()-i.at<10000){route(i.mode);}};const i=(await chrome.storage.session.get(key).catch(()=>({})))[key];if(i)await accept(i);chrome.storage.onChanged.addListener((changes,area)=>{if(area==='session'&&changes[key]?.newValue)accept(changes[key].newValue).catch(()=>{});});}
  function resetArchiveViews(){epoch++;monitor?.reset();catalogMonitor?.reset();inventory=files=config=configModel=null;inventorySource=filesSource=configSource=null;catalogAvailable=false;archivedChats={};inventoryLoading=filesLoading=configLoading=savedRead=null;/* Selection is provider-owned; the new Vault binding is independently verified at submission. */configProjectId=null;for(const id of ['groupList','libraryGroups','configurationContent'])$(id)?.replaceChildren();route(mode,false);monitor?.refresh().catch(()=>{});catalogMonitor?.refresh().catch(()=>{});vault?.refresh().catch(()=>{});}
  async function accepted(){const result=await root.CAEUIState.acceptedExport({surface,keepOpen:$('keepPanelOpen').checked,autoClose:uiPrefs.autoClosePanel,close:typeof chrome.sidePanel?.close==='function'?o=>chrome.sidePanel.close(o):null,windowId:tab.windowId});if(result==='retained')status('Export accepted. Open Monitor for progress.');else if(result==='close_unavailable'||result==='close_failed')status('Export accepted. The job continues; close the panel manually if desired.');}
  function paintStatus(){const v=vault?.snapshot(),a=root.CAEUIState.status.withVaultAccess(root.CAEUIState.status.fromPolling(v?.manualJob,monitor?.state(),{manualKnown:v?.manualKnown===true,librarySupported:!!catalogMonitor,library:catalogMonitor?.state(),libraryKnown:catalogMonitor?.known(),trashSupported:!!vault,trash:v?.trashJobs,trashKnown:v?.trashKnown}),historyUI?.permission?.()??v?.permission).activity;root.CAEUIState.paintActivity(document,a,!scope||a.code==='?');}
  vault=(
// @historical-begin
    document.body.dataset.vaultGeneration!=='3'&&root.CAEUISnapshotVault||
// @historical-end
    root.CAEUIWorkingJobs)?.attach({descriptor:d,context:()=>({scope,tab,epoch}),status,
// @historical-begin
monitorState:()=>monitor?.state(),libraryState:()=>catalogMonitor?.state(),onAccessReady:()=>Promise.allSettled([monitor?.refresh(),catalogMonitor?.refresh()]),openSettings:()=>openPanel('settings'),verify:binding,status,route,selected:selectedChats,resources:selectedFiles,onBindingChange:resetArchiveViews,accepted,
// @historical-end
onChange:()=>{monitor?.controls();catalogMonitor?.controls();paintStatus();if(mode==='all'&&(inventory||catalogAvailable))renderChats();else count();currentControls();
// @historical-begin
if(files)fileControls();if(config&&mode==='configuration')renderConfig();},onCatalog:async()=>{if(mode==='library')await loadFiles();else if(mode==='all')await loadInventory();else if(mode==='configuration'){show('configurationProviderProgress',false);txt('configurationRefreshStatus','Latest refresh: '+(vault.snapshot().job?.status||'unknown'));await loadConfig(true);}
// @historical-end
}})||null;
  async function readCurrentCSD(){
   if(!scope||!scope.currentId||working)throw Error('Open a verified current conversation first.');
   const e=epoch,a=scope.accountId,expected=scope.currentId,tabId=tab.id;
   const verify=async()=>{if(!valid(e,a)||tab?.id!==tabId)throw Error('Current conversation or workspace changed.');const fresh=await binding();if(!valid(e,a)||fresh.currentId!==expected||fresh.accountId!==a)throw Error('Current conversation or workspace changed.');};
   const c=await root.CAEConversationPackage.readVerified({id:expected,verify,read:async()=>(await root.CAEConversationObservation.readProjection({providerId:d.id,workspaceId:a,conversationId:expected,purpose:'download',read:()=>request('observation',{chat:{id:expected},scope:'selected_path',purpose:'download',requireCurrent:true})})).chat});return {chat:c,workspace:scope.display,workspaceId:a,verify};
  }
  ({monitor,catalogMonitor}=root.CAEUIPollingMonitor.mount({
   descriptor:d,context:()=>({scope,tab,epoch,vault:vault?.snapshot(),mode,v3Root:historyUI?.rootId?.()}),
   status,verify:binding,onChange:()=>{vault?.controls();paintStatus();},
   onFiles:()=>{vault?.controls();paintStatus();}
// @historical-begin
,onComplete:()=>{if(mode==='library')loadFiles().catch(()=>{});}
// @historical-end

  }));
  historyUI=root.CAEWorkspaceController?.connect({descriptor:d,status,selectedChats,onVaultReady:()=>{currentControls();countSelection();catalogMonitor?.controls();monitor?.controls();paintStatus();if(mode==='all')renderChats();},readCurrent:readCurrentCSD,context:()=>({currentId:scope?.currentId,branchNode:chat&&chat.id===scope?.currentId?chat.branchNode:null,verified:!!scope,connected:!!scope,vaultBound:!!vault?.snapshot().dir,permission:vault?.snapshot().permission||'N/A',connectionCode,monitoring:monitor?.enabled()??null,accountId:scope?.accountId,tabId:tab?.id,epoch}),read:async b=>{if(b.epoch!==epoch||b.accountId!==scope?.accountId)throw Error('Workspace changed.');return request('diagnostics');}});
  uiPrefs=root.CAEUIState.preferences((await chrome.storage.local.get(root.CAEUIState.KEY).catch(()=>({})))[root.CAEUIState.KEY]);document.documentElement.dataset.theme=uiPrefs.theme;enable('keepPanelOpen',true);txt('showWidget','Show / hide widget on this tab');txt('panelCloseHint',!$('keepPanelOpen')?.checked&&uiPrefs.autoClosePanel?'Closes after the job is accepted.':'Panel stays open for monitoring.');$('keepPanelOpen')?.addEventListener('change',()=>txt('panelCloseHint',$('keepPanelOpen').checked||!uiPrefs.autoClosePanel?'Panel stays open for monitoring.':'Closes after the job is accepted.'));if($('themeSelect'))$('themeSelect').value=uiPrefs.theme;if($('autoClosePanel'))$('autoClosePanel').checked=uiPrefs.autoClosePanel;enable('widgetEnabled',!!d.capabilities.pollingMonitoring);$('widgetEnabled').checked=uiPrefs.widgetEnabled;const widgetLabel=$('widgetEnabled').closest('label');for(const n of widgetLabel.childNodes)if(n.nodeType===3&&n.textContent.includes('Show monitoring widget'))n.textContent='Show monitoring widget on supported provider pages';button('showWidget',async()=>{const r=await chrome.runtime.sendMessage({type:'CAE_UI_TOGGLE_WIDGET',tabId:tab.id});if(!r?.ok)throw Error(r?.error||'Widget unavailable.');});$('widgetEnabled').addEventListener('change',()=>Promise.resolve().then(async()=>{const latest=root.CAEUIState.preferences((await chrome.storage.local.get(root.CAEUIState.KEY))[root.CAEUIState.KEY]);uiPrefs={...latest,widgetEnabled:$('widgetEnabled').checked};await chrome.storage.local.set({[root.CAEUIState.KEY]:uiPrefs});if(uiPrefs.widgetEnabled&&scope){const r=await chrome.runtime.sendMessage({type:'CAE_UI_SHOW_WIDGET',tabId:tab.id});if(!r?.ok)throw Error(r?.error||'Widget unavailable.');}}).catch(e=>status(e.message)));for(const id of ['themeSelect','autoClosePanel'])$(id)?.addEventListener('change',async()=>{uiPrefs=root.CAEUIState.preferences({...uiPrefs,theme:$('themeSelect').value,autoClosePanel:$('autoClosePanel').checked});document.documentElement.dataset.theme=uiPrefs.theme;await chrome.storage.local.set({[root.CAEUIState.KEY]:uiPrefs});});button('openStableSettings',async()=>{if(surface==='options'||!scope||!tab?.id)throw Error('Verify the active workspace first.');const r=await chrome.runtime.sendMessage({type:'CAE_UI_OPEN_SETTINGS_TAB',tabId:tab.id,providerId:d.id});if(!r?.ok)throw Error(r?.error||'Settings could not be opened.');});
  if(surface==='options')mode=location.hash==='#activity'?'monitor':['tools','trash','configuration'].includes(location.hash.slice(1))?location.hash.slice(1):'settings';
  if(typeof MutationObserver==='function'){const observer=new MutationObserver(renderStatusNotice);for(const id of root.CAEUIState.noticeIds){const n=$(id);if(n)observer.observe(n,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['class']});}}
// @historical-begin
  if(surface!=='popup'&&typeof setInterval==='function')setInterval(()=>{if(mode==='all'&&document.visibilityState==='visible'&&scope&&!working&&!inventoryLoading&&vault?.snapshot().permission==='granted')refreshSavedAfterCommit().catch(()=>{});},30000);
// @historical-end
  route(mode,false);await connect();
 }
 root.CAEProviderShell={start};
})(globalThis);
