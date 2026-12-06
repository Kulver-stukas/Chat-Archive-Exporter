importScripts('contracts/provider.js','providers/chatgpt/descriptor.js','providers/claude/descriptor.js','providers/registry.js');
importScripts('contracts/resources.js','contracts/vault-layout.js','providers/chatgpt/storage-profile.js','providers/claude/storage-profile.js','providers/chatgpt/job-profile.js','providers/claude/job-profile.js','lib/legacy-background-inventory.js','lib/legacy-library-scan.js','lib/job-transport.js');
importScripts('lib/export-selection.js','lib/export-preferences.js','lib/csd-markup.js','lib/structured-document.js','lib/csd-core.js','lib/csd-preview.js','lib/markdown-primitives.js','providers/chatgpt/markdown-profile.js','lib/markdown.js','lib/normalize.js','providers/chatgpt/config-inventory.js','lib/hash.js','lib/paths.js','lib/configuration-document.js','providers/chatgpt/configuration-profile.js','providers/chatgpt/project-metadata.js','lib/configuration-reader.js','lib/configuration-writer.js','lib/sources.js',
  'lib/vault.js','lib/vault-access.js','lib/portable-preferences.js','providers/chatgpt/legacy-v1.js','lib/vault-import-v1.js','lib/vault-onboarding.js','lib/workspace-activity.js','lib/vault-transfer.js','lib/sync-policy.js','lib/sync-spool.js','lib/sync-rpc.js','lib/vault-context.js','lib/vault-diagnostics.js','lib/sync.js','lib/tab-bootstrap.js','lib/manual-store.js','lib/manual-attachments.js','lib/manual-jobs.js','lib/trash-jobs.js',
  'providers/chatgpt/library-inventory.js','lib/library-policy.js','lib/library-store.js','lib/library-vault.js','lib/library-jobs.js','lib/resource-catalog.js','lib/workspace-snapshot.js');
importScripts('contracts/background.js','lib/background-host.js','lib/background-monitor.js','lib/background-activity.js','providers/chatgpt/background-profile.js','providers/claude/background-profile.js','lib/background-services.js');
importScripts('providers/chatgpt/activity-profile.js','providers/claude/activity-profile.js','lib/activity-hub.js','lib/network-activity.js');
const background=globalThis.CAEBackgroundHostFactory.create({registry:globalThis.ChatArchiveProviders,ports:globalThis.CAEBackgroundServices.createPorts(),getTab:id=>chrome.tabs.get(id)});
globalThis.CAEBackgroundHost=background;
const legacyBackground=globalThis.ChatArchiveProviders.legacy.id;
const activity=globalThis.CAEActivityHub.create({registry:globalThis.ChatArchiveProviders,contract:globalThis.CAEBackgroundContract,
  getTab:id=>chrome.tabs.get(id),watch:(id,message)=>chrome.tabs.sendMessage(id,message,{frameId:0}),
  notify:message=>chrome.runtime.sendMessage(message),background});
globalThis.CAENetworkActivity.create({webRequest:chrome.webRequest,registry:globalThis.ChatArchiveProviders,
  profiles:globalThis.CAEProviderActivityProfiles,contract:globalThis.CAEBackgroundContract,publish:activity.publish}).install();

/* Options pages can have a sender.tab. Require an allowlisted UI or top-level provider script. */
function caeMessageContext(sender) {
  if (sender?.id !== chrome.runtime.id) return '';
  const url=String(sender.url||'').split(/[?#]/)[0];
  if (['panel.html','popup.html','options.html'].some(p=>url===chrome.runtime.getURL(p))) return 'ui';
  const providers=globalThis.ChatArchiveProviders;
  if (Number.isInteger(sender.tab?.id)&&sender.frameId===0){const p=providers.resolve(url),t=providers.resolve(sender.tab.url||'');if(p&&t?.id===p.id)return p.id===providers.legacy.id?'chat':'provider';}
  return '';
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const context=caeMessageContext(sender);
  if(!context||message?.target)return false;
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
  if(message?.type==='CAE_VAULT_ACCESS_READY'){
    if(context!=='ui')return false;
    const o=message.options||{},port=background.port(o.provider);
    // Legacy wire retained until the archive-job migration. The polling port
    // and snapshot service both verify the exact workspace before touching a pin.
    if(port?.capabilities.monitoring!=='polling_beta')return false;
    (async()=>{const monitor=await background.command(o.provider,'accessReady',o);const job=await globalThis.CAEWorkspaceSnapshot.accessReady(o);
      return {monitor,job};})().then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e?.message||e),code:e?.code}));return true;
  }
  if(message?.type?.startsWith('CAE_BACKGROUND_')){
    if(context!=='ui')return false;
    const action={CAE_BACKGROUND_ENABLE:'enable',CAE_BACKGROUND_PAUSE:'pause',CAE_BACKGROUND_STATUS:'inspect',CAE_BACKGROUND_CHECK:'scanNow'}[message.type],o=message.options||{};
    // Legacy settings keep their established wire until UI migration.
    if(!action||background.port(o.provider)?.capabilities.monitoring!=='polling_beta')return false;
    Promise.resolve().then(()=>background.command(o.provider,action,o)).then(result=>{sendResponse({ok:true,result});if(action==='enable'||action==='scanNow')background.alarm(background.port(o.provider).alarm).catch(console.warn);},e=>sendResponse({ok:false,error:String(e?.message||e),code:e?.code}));return true;
  }
  if(message?.type?.startsWith('CAE_SNAPSHOT_')){
    if(context!=='ui')return false;
    const J=globalThis.CAEWorkspaceSnapshot;
    const action={CAE_SNAPSHOT_SUBMIT:J.submit,CAE_SNAPSHOT_STATUS:J.inspect,CAE_SNAPSHOT_CANCEL:J.cancel,CAE_SNAPSHOT_RESUME:J.resume,CAE_SNAPSHOT_CATALOG:J.catalog,CAE_SNAPSHOT_REVIEW:J.review,CAE_SNAPSHOT_TRASH:J.trash,CAE_SNAPSHOT_RESTORE:J.restore}[message.type];
    if(!action)return false;
    Promise.resolve().then(()=>action(message.options||{})).then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e?.message||e),code:e?.code}));return true;
  }
  if(message?.type?.startsWith('CAE_ONBOARDING_')){
    if(context!=='ui')return false;
    const O=globalThis.ChatArchiveVaultOnboarding,action={CAE_ONBOARDING_BEGIN:O.begin,CAE_ONBOARDING_FRESH:O.fresh,CAE_ONBOARDING_CANCEL:O.cancel}[message.type];
    if(!action)return false;
    Promise.resolve().then(()=>action(message.options||{})).then(result=>sendResponse({ok:true,result}),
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
  if (message?.type?.startsWith('CAE_LIBRARY_JOB_')) {
    if(context!=='ui')return false;
    const L=globalThis.ChatArchiveLibraryJobs;
    const actions={
      CAE_LIBRARY_JOB_START:()=>L.start(message.options||{}),
      CAE_LIBRARY_JOB_RESTORE:()=>L.restore(message.options||{}),
      CAE_LIBRARY_JOB_LOAD_VAULT:()=>L.hydrate(message.options||{}),
      CAE_LIBRARY_JOB_REFRESH_ONCE:()=>L.refreshOnce(message.options||{}),
      CAE_LIBRARY_JOB_STATUS:()=>L.inspect(message.accountId,message.withCatalog!==false),
      CAE_LIBRARY_JOB_STOP:()=>L.stop(message.accountId),
      CAE_LIBRARY_JOB_MONITOR:()=>L.monitor(message.accountId,message.enabled===true),
      CAE_LIBRARY_JOB_RESUME:()=>L.resume(message.accountId),
      CAE_LIBRARY_JOB_ARCHIVE:()=>L.submitArchive(message.options||{})
    };
    if(!actions[message.type])return false;
    actions[message.type]().then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e?.message||e),code:e?.code==='VAULT_BUSY'?'VAULT_BUSY':undefined}));
    return true;
  }
  if(message?.type?.startsWith('CAE_TRASH_')){
    if(context!=='ui')return false;
    const J=globalThis.ChatArchiveTrashJobs;
    const commands={CAE_TRASH_SUBMIT:()=>J.submit(message.options),CAE_TRASH_STATUS:()=>J.inspect(message.accountId),CAE_TRASH_CANCEL:()=>J.cancel(message.accountId,message.jobId),CAE_TRASH_WAKE:()=>J.startup()};
    const fn=commands[message.type];if(!fn)return false;
    Promise.resolve().then(fn).then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e?.message||e),code:e?.code}));return true;
  }
  // The manual controller accepts commands only from extension UI pages.
  if (message?.type?.startsWith('CAE_MANUAL_')) {
    if(context!=='ui'&&!(context==='chat'&&message.type==='CAE_MANUAL_QUICK'))return false;
    const commands = {
      CAE_MANUAL_QUICK: async () => {
        const tabId=context==='chat'?sender.tab.id:(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]?.id;
        return ChatArchiveManualJobs.quick(tabId);
      },
      CAE_MANUAL_SUBMIT: () => ChatArchiveManualJobs.submit(message.options),
      CAE_MANUAL_STATUS: () => ChatArchiveManualJobs.inspect(),
      CAE_MANUAL_CANCEL: () => ChatArchiveManualJobs.cancel(message.jobId),
      CAE_MANUAL_RETRY: () => ChatArchiveManualJobs.retry(message.jobId),
      CAE_MANUAL_WAKE: () => ChatArchiveManualJobs.resume(message.accountId)
    };
    if (!commands[message.type]) return false;
    commands[message.type]().then(result => sendResponse({ok:true,result}),
      e => sendResponse({ok:false,error:String(e?.message||e),code:e?.code==='VAULT_BUSY'?'VAULT_BUSY':undefined}));
    return true;
  }
  if (message?.type === 'CAE_OPEN_PANEL') {
    if(context!=='chat')return false;
    const tabId=sender.tab?.id;
    if(!tabId){sendResponse({ok:false,error:'ChatGPT tab not found.'});return false;}
    const opened=chrome.sidePanel.open({tabId});
    chrome.storage.session.set({['cae.ui.intent.'+sender.tab.windowId]:{providerId:'chatgpt',windowId:sender.tab.windowId,mode:message.mode==='all'?'all':'current',at:Date.now(),nonce:crypto.randomUUID()}}).catch(()=>{});
    opened.then(()=>sendResponse({ok:true}),e=>sendResponse({ok:false,error:e.message}));return true;
  }
  const commands=new Set(['CAE_SYNC_ENABLE','CAE_SYNC_PAUSE','CAE_SYNC_STATUS','CAE_SYNC_WAKE','CAE_SYNC_HELLO','CAE_SYNC_SIGNAL','CAE_VAULT_READY','CAE_VAULT_DIAGNOSTICS','CAE_ENSURE_TAB']);
  if(!commands.has(message?.type))return false;
  // A content script can report activity, never enable sync or change its Vault.
  const signal=['CAE_SYNC_HELLO','CAE_SYNC_SIGNAL'].includes(message.type);
  if(signal ? context!=='chat' : context!=='ui')return false;
  const operation=async()=>{
    if(message.type==='CAE_SYNC_ENABLE'){
      const result=await background.command(legacyBackground,'enable',message.options||{});
      return result;
    }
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
  operation().then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e?.message||e),code:e?.code==='VAULT_BUSY'?'VAULT_BUSY':undefined}));return true;
});
chrome.alarms.onAlarm.addListener(a=>{
  if(a.name===globalThis.CAEWorkspaceSnapshot?.ALARM)globalThis.CAEWorkspaceSnapshot.tick().catch(console.warn);
  background.alarm(a.name).catch(console.warn);
  if(a.name===globalThis.ChatArchiveLibraryJobs?.ALARM)ChatArchiveLibraryJobs.tick().catch(console.warn);
  if(a.name===ChatArchiveManualJobs.ALARM)ChatArchiveManualJobs.tick().catch(console.warn);
  if(a.name===globalThis.ChatArchiveTrashJobs?.ALARM)ChatArchiveTrashJobs.tick().catch(console.warn);
});
chrome.downloads.onChanged.addListener(d=>ChatArchiveManualJobs.downloadChanged(d).catch(console.warn));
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
  await ChatArchiveManualJobs.resume().catch(()=>{});
}
chrome.tabs.onActivated.addListener(x=>{
  ensureAndArm(x.tabId).catch(()=>{});observeEnabledAccess('tab_activated');
});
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
  await Promise.allSettled([background.startup(),ChatArchiveManualJobs.startup(),globalThis.ChatArchiveLibraryJobs?.startup(),globalThis.ChatArchiveTrashJobs?.startup(),globalThis.CAEWorkspaceSnapshot?.startup()]);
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
