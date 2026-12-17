importScripts('contracts/capability-catalog.js','contracts/capabilities.js','contracts/provider.js','providers/chatgpt/capabilities.js','providers/claude/capabilities.js','providers/chatgpt/descriptor.js','providers/claude/descriptor.js','providers/registry.js');
importScripts('contracts/resources.js','contracts/storage-writer.js','contracts/vault-layout.js','providers/chatgpt/storage-profile.js','providers/claude/storage-profile.js','providers/chatgpt/job-profile.js','providers/claude/job-profile.js','lib/legacy-background-inventory.js','lib/legacy-library-scan.js','lib/job-transport.js','lib/archive-job-runtime.js','lib/archive-job-diagnostics.js','lib/archive-storage-port.js','lib/vault-v2-dialogue.js','lib/dialogue-storage.js');
importScripts('lib/export-selection.js','lib/export-preferences.js','lib/csd-markup.js','lib/structured-document.js','lib/csd-core.js','lib/csd-preview.js','contracts/artifact-observation.js','lib/conversation-observation.js','lib/csd-artifact.js','lib/conversation-package.js','lib/markdown-primitives.js','providers/chatgpt/markdown-profile.js','lib/markdown.js','lib/normalize.js','providers/chatgpt/config-inventory.js','lib/hash.js','lib/paths.js','lib/configuration-document.js','providers/chatgpt/configuration-profile.js','providers/chatgpt/project-metadata.js','lib/configuration-reader.js','lib/configuration-writer.js','lib/sources.js',
  'lib/writer-coordinator.js','lib/service-journal.js','lib/vault.js','lib/vault-access.js','lib/portable-preferences.js','providers/chatgpt/legacy-v1.js','lib/vault-import-v1.js','lib/vault-onboarding.js','lib/workspace-activity.js','lib/vault-transfer.js','lib/sync-policy.js','lib/sync-spool.js','lib/sync-rpc.js','lib/vault-context.js','lib/vault-diagnostics.js','lib/sync.js','lib/tab-bootstrap.js','lib/manual-store.js','lib/manual-attachments.js','lib/manual-jobs.js','lib/trash-index.js','lib/trash-jobs.js',
  'providers/chatgpt/library-inventory.js','lib/library-policy.js','lib/library-store.js','lib/library-vault.js','lib/library-jobs.js','lib/resource-catalog.js','lib/workspace-snapshot.js');
importScripts('lib/readable-vault.js','lib/vault-v3-fsa.js','lib/readable-vault-fsa.js','lib/vault-v3-runtime.js');
importScripts('contracts/background.js','lib/background-host.js','lib/background-monitor.js','lib/background-activity.js','providers/chatgpt/background-profile.js','providers/claude/background-profile.js','lib/background-services.js');
importScripts('providers/chatgpt/activity-profile.js','providers/claude/activity-profile.js','lib/activity-hub.js','lib/network-activity.js','lib/catalog-jobs.js','lib/archive-jobs.js','lib/journal-maintenance.js','lib/capability-runtime.js','contracts/ui-strings.js','contracts/status.js','lib/common-activity.js');
importScripts('ui/navigation.js');
const background=globalThis.CAEBackgroundHostFactory.create({registry:globalThis.ChatArchiveProviders,ports:globalThis.CAEBackgroundServices.createPorts(),getTab:id=>chrome.tabs.get(id)});
globalThis.CAEBackgroundHost=background;
const journalMaintenance=globalThis.CAEJournalMaintenance.create({writers:()=>globalThis.ChatArchiveProviders.list().flatMap(d=>{const profile=globalThis.CAEProviderJobProfiles?.[d.id];if(typeof profile?.writer!=='function')return [];const writer=profile.writer();return writer&&typeof writer.journalAccounts==='function'&&typeof writer.compactJournal==='function'?[{provider:d.id,writer}]:[];}),storage:chrome.storage.local,alarms:chrome.alarms});
const archiveJobs=globalThis.CAEArchiveJobs.create({registry:globalThis.ChatArchiveProviders,background,manual:globalThis.ChatArchiveManualJobs,library:globalThis.ChatArchiveLibraryJobs,snapshot:globalThis.CAEWorkspaceSnapshot,catalog:globalThis.CAECatalogJobs,trash:globalThis.ChatArchiveTrashJobs,store:globalThis.ChatArchiveManualStore,journal:journalMaintenance});
globalThis.CAEArchiveJobHost=archiveJobs;
const capabilityRuntime=globalThis.CAECapabilityRuntime.create({registry:globalThis.ChatArchiveProviders,background});
const legacyBackground=globalThis.ChatArchiveProviders.legacy.id;
const activity=globalThis.CAEActivityHub.create({registry:globalThis.ChatArchiveProviders,contract:globalThis.CAEBackgroundContract,
  getTab:id=>chrome.tabs.get(id),watch:(id,message)=>chrome.tabs.sendMessage(id,message,{frameId:0}),
  notify:message=>chrome.runtime.sendMessage(message),background});
globalThis.CAENetworkActivity.create({webRequest:chrome.webRequest,registry:globalThis.ChatArchiveProviders,
  profiles:globalThis.CAEProviderActivityProfiles,contract:globalThis.CAEBackgroundContract,publish:activity.publish,
  lifecycle:{prepare:(tab,provider,event)=>background.port(provider)?.prepareDeletion?.(tab,event),
    complete:(tab,provider,event,scope,at)=>background.port(provider)?.completeDeletion?.(tab,event,scope,at)}}).install();

/* Options pages can have a sender.tab. Require an allowlisted UI or top-level provider script. */
function caeMessageContext(sender) {
  if (sender?.id !== chrome.runtime.id) return '';
  const url=String(sender.url||'').split(/[?#]/)[0];
  if (['panel.html','popup.html','options.html'].some(p=>url===chrome.runtime.getURL(p))) return 'ui';
  const providers=globalThis.ChatArchiveProviders;
  if (Number.isInteger(sender.tab?.id)&&sender.frameId===0){const p=providers.resolve(url),t=providers.resolve(sender.tab.url||'');if(p&&t?.id===p.id)return p.id===providers.legacy.id?'chat':'provider';}
  return '';
}

const admitVaultBinding=(fn)=>globalThis.CAEVaultAccess.bindingAdmission(fn);
const bindingJobActions=new Set(['submit','enable','start','restore','hydrate','refreshOnce','submitArchive','monitor','resume','retry','apply']);
const bindingWires=new Set(['CAE_MANUAL_QUICK','CAE_MANUAL_SUBMIT','CAE_MANUAL_RETRY','CAE_MANUAL_WAKE','CAE_BACKGROUND_ENABLE','CAE_SNAPSHOT_SUBMIT','CAE_SNAPSHOT_RESUME','CAE_LIBRARY_JOB_START','CAE_LIBRARY_JOB_RESTORE','CAE_LIBRARY_JOB_LOAD_VAULT','CAE_LIBRARY_JOB_REFRESH_ONCE','CAE_LIBRARY_JOB_MONITOR','CAE_LIBRARY_JOB_RESUME','CAE_LIBRARY_JOB_ARCHIVE']);
const rootBridgeReason=e=>globalThis.ChatArchiveJobTransport?.bridgeReason?.(e?.bridgeReason)??null;
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const context=caeMessageContext(sender);
  if(!context||message?.target)return false;
  if(message?.type==='CAE_UI_OPEN_SETTINGS_TAB'){
    if(context!=='ui')return false;
    // The source tab must still be active in its own window. No Vault or
    // job authority is granted by this navigation-only message.
    globalThis.CAEUINavigation.openSettingsTab({tabs:chrome.tabs,sidePanel:chrome.sidePanel,runtime:chrome.runtime,registry:globalThis.ChatArchiveProviders,tabId:message.tabId,providerId:message.providerId})
      .then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e?.message||e)}));return true;
  }
  if(message?.type==='CAE_ACTIVITY_HISTORY'){
    if(context!=='ui')return false;
    Promise.resolve().then(()=>globalThis.CAECommonActivity.inspect(message.options||{})).then(result=>sendResponse({ok:true,result}),()=>sendResponse({ok:false,error:'Activity history unavailable. Verify the workspace and retry.'}));return true;
  }
  if(message?.type==='CAE_CAPABILITIES'){
    if(context!=='ui')return false;
    Promise.resolve().then(()=>capabilityRuntime.inspect(message.options||{})).then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:'Capability context unavailable.',code:e?.code==='WORKSPACE_UNVERIFIED'?'WORKSPACE_UNVERIFIED':'CAPABILITY_QUERY_UNAVAILABLE'}));return true;
  }
  if(message?.type==='CAE_CURRENT_WATCH'){
    if(context!=='ui')return false;
    activity.currentWatch(message).then(result=>sendResponse({ok:true,result}),()=>sendResponse({ok:false,error:'Current observation unavailable.'}));return true;
  }
  if(message?.type==='CAE_ACTIVITY_HELLO'){
    if(!['chat','provider'].includes(context))return false;
    background.armTab(sender.tab.id).then(result=>sendResponse({ok:true,result}),()=>sendResponse({ok:false,error:'Activity subscription unavailable.'}));return true;
  }
  if(message?.type==='CAE_BACKGROUND_HINT'){
    if(!['chat','provider'].includes(context))return false;
    const provider=globalThis.ChatArchiveProviders.resolve(sender.url)?.id;
    activity.publish(sender.tab.id,provider,message.event).then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:'Activity hint unavailable.'}));return true;
  }
  if(message?.type==='CAE_ARCHIVE_JOB'){
    if(context!=='ui')return false;
    Promise.resolve().then(()=>{const fn=()=>archiveJobs.command(message.kind,message.action,message.options||{});return bindingJobActions.has(message.action)&&message.kind!=='export'?admitVaultBinding(fn):fn();}).then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e?.message||e),code:e?.code,bridgeReason:rootBridgeReason(e)}));return true;
  }
  if(context==='ui'||context==='chat'&&message.type==='CAE_MANUAL_QUICK'){
    const run=archiveJobs.compatibility(message,{context,sender,activeTab:async()=>(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]?.id});
    if(run){Promise.resolve().then(()=>bindingWires.has(message.type)?admitVaultBinding(run):run()).then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e?.message||e),code:e?.code,bridgeReason:rootBridgeReason(e)}));return true;}
  }
  if(message?.type?.startsWith('CAE_ONBOARDING_')){
    if(context!=='ui')return false;
    const O=globalThis.ChatArchiveVaultOnboarding,action={CAE_ONBOARDING_BEGIN:O.begin,CAE_ONBOARDING_FRESH:O.fresh,CAE_ONBOARDING_CANCEL:O.cancel}[message.type];
    if(!action)return false;
    Promise.resolve().then(()=>admitVaultBinding(()=>action(message.options||{}))).then(result=>sendResponse({ok:true,result}),
      e=>sendResponse({ok:false,error:String(e?.message||e),code:e?.code}));return true;
  }
  if(message?.type?.startsWith('CAE_EXPORT_PREFS_')){
    if(context!=='ui')return false;
    const prefs=globalThis.ChatArchiveExportPreferences;
    const run=message.type==='CAE_EXPORT_PREFS_GET'?()=>prefs.get():
      message.type==='CAE_EXPORT_PREFS_PATCH'?()=>prefs.patch(message.patch):null;
    if(!run)return false;
    Promise.resolve().then(run).then(result=>sendResponse({ok:true,result}),
      e=>sendResponse({ok:false,error:String(e?.message||e),code:e?.code==='VAULT_BUSY'?'VAULT_BUSY':undefined}));return true;
  }
  if(message?.type?.startsWith('CAE_TRASH_')){
    if(context!=='ui')return false;
    const J=globalThis.ChatArchiveTrashJobs;
    const commands={CAE_TRASH_SUBMIT:()=>J.submit(message.options),CAE_TRASH_STATUS:()=>J.inspect(message.accountId),CAE_TRASH_CANCEL:()=>J.cancel(message.accountId,message.jobId),CAE_TRASH_WAKE:()=>J.startup()};
    const fn=commands[message.type];if(!fn)return false;
    Promise.resolve().then(()=>message.type==='CAE_TRASH_SUBMIT'?admitVaultBinding(fn):fn()).then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e?.message||e),code:e?.code}));return true;
  }
  if (message?.type === 'CAE_OPEN_PANEL') {
    if(context!=='chat')return false;
    const tabId=sender.tab?.id;
    if(!tabId){sendResponse({ok:false,error:'ChatGPT tab not found.'});return false;}
    const opened=chrome.sidePanel.open({tabId});
    chrome.storage.session.set({['cae.ui.intent.'+sender.tab.windowId]:{providerId:'chatgpt',windowId:sender.tab.windowId,mode:message.mode==='all'?'all':'current',at:Date.now(),nonce:crypto.randomUUID()}}).catch(()=>{});
    opened.then(()=>sendResponse({ok:true}),e=>sendResponse({ok:false,error:e.message}));return true;
  }
  const commands=new Set(['CAE_SYNC_ENABLE','CAE_SYNC_RECOVER_CHECKPOINT','CAE_SYNC_PAUSE','CAE_SYNC_STATUS','CAE_SYNC_WAKE','CAE_SYNC_HELLO','CAE_SYNC_SIGNAL','CAE_VAULT_READY','CAE_VAULT_DIAGNOSTICS','CAE_ENSURE_TAB']);
  if(!commands.has(message?.type))return false;
  // A content script can report activity, never enable sync or change its Vault.
  const signal=['CAE_SYNC_HELLO','CAE_SYNC_SIGNAL'].includes(message.type);
  if(signal ? context!=='chat' : context!=='ui')return false;
  const operation=async()=>{
    if(message.type==='CAE_SYNC_ENABLE'){
      const result=await background.command(legacyBackground,'enable',message.options||{});
      return result;
    }
    if(message.type==='CAE_SYNC_RECOVER_CHECKPOINT')return background.command(legacyBackground,'recoverCheckpoint',message.options||{});
    if(message.type==='CAE_SYNC_PAUSE'){
      const result=await background.command(legacyBackground,'pause',message.accountId);
      return result;
    }
    if(message.type==='CAE_VAULT_READY'){
      await globalThis.ChatArchiveVaultOnboarding?.recover(message.accountId).catch(()=>{});
      const result=await background.command(legacyBackground,'accessReady',message.accountId);
      await ChatArchiveManualJobs.resume(message.accountId);
      await globalThis.ChatArchiveTrashJobs?.startup().catch(()=>{});
      return result;
    }
    if(message.type==='CAE_VAULT_DIAGNOSTICS'){
      // Diagnostics are intentionally passive, even if every Vault IPC is stuck.
      return await ChatArchiveVaultDiagnostics.report();
    }
    if(message.type==='CAE_SYNC_STATUS')return await background.command(legacyBackground,'inspect',message.accountId);
    if(message.type==='CAE_ENSURE_TAB'){
      // Only an extension UI may request a recovery, and the tab-bootstrap
      // module itself enforces the narrow ChatGPT host allowlist.
      if(!Number.isInteger(message.tabId))throw new Error('Invalid tab ID.');
      return await globalThis.ChatArchiveTabBootstrap.ensure(message.tabId,{force:true});
    }
    if(message.type==='CAE_SYNC_WAKE')return await background.command(legacyBackground,'resume',message.accountId);
    if(!sender.tab)return null;
    if(message.type==='CAE_SYNC_HELLO')return await background.armTab(sender.tab.id);
    return await background.legacySignal(sender.tab.id,message);
  };
  (['CAE_SYNC_ENABLE','CAE_SYNC_RECOVER_CHECKPOINT'].includes(message.type)?admitVaultBinding(operation):operation()).then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e?.message||e),code:e?.code==='VAULT_BUSY'?'VAULT_BUSY':undefined}));return true;
});
chrome.alarms.onAlarm.addListener(a=>archiveJobs.alarm(a.name).catch(console.warn));
chrome.downloads.onChanged.addListener(d=>archiveJobs.downloadChanged(d).catch(console.warn));
let lastAccessEvent=0;
function observeEnabledAccess(event){
  if(Date.now()-lastAccessEvent<15000)return;
  lastAccessEvent=Date.now();
  background.observeAccess(event);
}
async function ensureAndArm(tabId) {
  // The tab may have been open across a Web Store update. A failed ping is
  // recovered by injection, not by reloading or navigating the user's page.
  await globalThis.ChatArchiveTabBootstrap?.ensure(tabId).catch(()=>{});
  await background.armTab(tabId).catch(()=>{});
  await archiveJobs.resume().catch(()=>{});
}
chrome.tabs.onActivated.addListener(x=>{
  ensureAndArm(x.tabId).catch(()=>{});observeEnabledAccess('tab_activated');
});
chrome.tabs.onRemoved?.addListener(id=>{chrome.storage.session?.remove?.('cae.export.destination.v2.'+id)?.catch(()=>{});});
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
  if(tab.active && change.status==='complete') {
    // Let document_idle declarative injection complete on fresh navigation.
    setTimeout(()=>ensureAndArm(id).catch(()=>{}),700);
  } else if(tab.active&&change.url) background.armTab(id).catch(()=>{});
});
chrome.windows.onFocusChanged.addListener(async id=>{
  observeEnabledAccess(id===chrome.windows.WINDOW_ID_NONE?'window_blur':'window_focus');
  if(id===chrome.windows.WINDOW_ID_NONE)return;
  const tabs=await chrome.tabs.query({active:true,windowId:id}).catch(()=>[]);
  for(const t of tabs)ensureAndArm(t.id).catch(()=>{});
});
const startBackground=async()=>{
  // Never resume v1 jobs after this storage epoch change.
  await Promise.allSettled(['cae-background-v1','cae-manual-exports-v1','cae-library-maintenance-v1'].map(name=>chrome.alarms.clear(name)));
  // A failed controller must not suppress recovery of the other two.
  await globalThis.ChatArchiveVaultOnboarding?.startup().catch(console.warn);
  await archiveJobs.startup();
};
chrome.runtime.onStartup.addListener(()=>startBackground().catch(console.warn));
chrome.runtime.onInstalled.addListener(info=>{
  startBackground().catch(console.warn);
  if(['install','update'].includes(info?.reason))
    globalThis.ChatArchiveTabBootstrap?.eligibleOpenTabs().catch(()=>{});
});
// Recreate a missing alarm on every worker start, but only for enabled configs.
startBackground().catch(console.warn);

// Passive panel lifecycle observation only. An open Port is not used as an
// artificial keepalive; there are no heartbeats. A dormant worker can restart.
chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=='cae-panel-lifecycle'||port.sender?.id!==chrome.runtime.id||
    caeMessageContext(port.sender)!=='ui')return;
  let account=null,lastSignature='',lastAt=0;
  port.onMessage.addListener(msg=>{
    if(msg?.type!=='bind'||typeof msg.accountId!=='string'||!/^[a-zA-Z0-9_-]{3,120}$/.test(msg.accountId))return;
    const signature=msg.accountId+'|'+String(msg.permission);
    if(signature===lastSignature&&Date.now()-lastAt<15000)return;
    const event=account===msg.accountId?'panel_state':'panel_open';
    account=msg.accountId;lastSignature=signature;lastAt=Date.now();
    background.port(legacyBackground).probeAccess(account,event,{panelState:msg.permission,
      panelErrorName:typeof msg.errorName==='string'?msg.errorName.slice(0,60):null,userActivation:msg.userActivation===true}).catch(()=>{});
  });
  port.onDisconnect.addListener(()=>{
    const ignored=chrome.runtime.lastError?.message; // acknowledge expected close
    if(account)background.port(legacyBackground).probeAccess(account,'panel_disconnect').catch(()=>{});
  });
});

// v0.1.7: UI-only observer/routing; archive engines remain unchanged.
importScripts('contracts/status.js','ui/state.js','ui/chat-list-cache.js','ui/worker-ui.js');
