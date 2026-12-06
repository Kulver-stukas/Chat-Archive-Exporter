/* Claude's polling capability. Transport and archive services are shared;
 * provider policy only advertises evidence actually available in this Beta. */
(function(root){'use strict';
 const id='claude',R=root.ChatArchiveProviders,storage=()=>root.CAEProviderStorageProfiles[id],S=()=>root.ChatArchiveManualStore;
 const transport=()=>root.ChatArchiveJobTransport.forProvider(id),capture=()=>root.CAEWorkspaceSnapshot;
 const fail=(message,code)=>Object.assign(Error(message),{code});
 async function verify(o){const tab=await chrome.tabs.get(o.tabId).catch(()=>null);if(!tab||tab.discarded||R.resolve(tab.url)?.id!==id)throw fail('Original provider tab unavailable.','WAIT_TAB');const ensured=await root.ChatArchiveTabBootstrap?.ensure?.(tab.id);if(ensured?.ok===false)throw fail('Provider bridge unavailable. Reload the provider tab.','BRIDGE_UNAVAILABLE');const rpc=transport().connect(tab.id,30000);try{const s=await rpc.call('status');const after=await chrome.tabs.get(tab.id).catch(()=>null);if(!after||after.discarded||!R.bind(after.url,s,{providerId:id,accountId:o.account}).ok)throw fail('Original workspace changed.','WORKSPACE_CHANGED');}finally{rpc.close();}}
 const capabilities=Object.freeze({monitoring:'polling_beta',scope:'observed_workspace',enrollments:['tracked','tracked_and_new','all'],conversationLifecycle:'positive_inventory_only',resources:'chat_metadata_only',nativeDocuments:'via_conversation',deletion:'unsupported',restoration:'unsupported',liveSignals:'unsupported'});
 const io={validAccount:a=>storage().profile.validAccount(a),get:k=>chrome.storage.local.get(k),set:o=>chrome.storage.local.set(o),getAlarm:n=>chrome.alarms.get(n),createAlarm:n=>chrome.alarms.create(n,{periodInMinutes:1}),clearAlarm:n=>chrome.alarms.clear(n),verify,
  async bind(o,old){const V=storage().writer(),dir=await V.restoreWorkspaceDirectory(o.account);if(!dir||!await V.hasPermission(dir,false))throw fail('Connect the original Vault first.','VAULT_PERMISSION_REQUIRED');
   if(old?.handle){const pinned=await S().directory(old.handle);try{await V.verifySameDirectory(pinned,dir);return old.handle;}catch(e){if(old.enabled)throw e;}}const handle=crypto.randomUUID();await S().bind(handle,dir);return handle;},
  release:h=>S().clearPayload(h),directory:s=>S().directory(s.handle),index:(s,dir)=>capture().monitorIndex(s,dir),
  async inventory(s){const {rpc,tabId}=await transport().findVerified({tabId:s.tabId,accountId:s.account,includeBackground:true,timeout:120000,retryable:e=>e.code==='API_COOLDOWN'||[401,429].includes(e.httpStatus)});try{const result=await rpc.call('list',{expectedAccountId:s.account});const after=await rpc.call('status');const tab=await chrome.tabs.get(tabId);if(tab.discarded||!R.bind(tab.url,after,{providerId:id,accountId:s.account}).ok)throw fail('Original workspace changed.','WORKSPACE_CHANGED');return {...result,tabId};}finally{rpc.close();}},
  async capture(s,dir,item,check){const {rpc,tabId}=await transport().findVerified({tabId:s.tabId,accountId:s.account,includeBackground:true,timeout:30000,retryable:e=>e.code==='API_COOLDOWN'||[401,429].includes(e.httpStatus)});rpc.close();check();s.tabId=tabId;return capture().monitorCapture(s,dir,item,check);}
 };
 root.CAEClaudeBackgroundPort=root.CAEBackgroundMonitor.create({id,io,capabilities});
})(globalThis);
