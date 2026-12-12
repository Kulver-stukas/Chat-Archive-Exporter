/* Common read-only provider bridge. This path never dispatches legacy jobs. */
globalThis.ChatArchiveContentRuntime((runtime,version)=>{'use strict';
 if(globalThis.__CAE_CONTENT_BOOT_VERSION===version)return;
 const d=ChatArchiveProviders.resolve(location.href);if(!d||d.uiProfile!=='read-only')return;
 const api=ChatArchiveProviders.clientFor(d.id,()=>globalThis.CAEProviderReadApi);
 const diagnostics=globalThis.CAEProviderDiagnostics?.forProvider(d.id);
 const ops={CAE_PROVIDER_DIAGNOSTICS:async m=>{const s=await api.status();if(!ChatArchiveProviders.identityFor(d.id,s)||s.accountId!==m.expectedAccountId)throw Object.assign(Error('Workspace changed.'),{code:'WORKSPACE_CHANGED'});return diagnostics.snapshot(s.accountId);},CAE_STATUS:()=>api.status(),CAE_GET_CHAT:m=>api.getChat(m.chat,m.expectedAccountId),CAE_GET_CURRENT_CHAT:m=>api.readCurrent(m.chat,m.expectedAccountId),CAE_OBSERVE_CONVERSATION:m=>api.observeConversation(m.chat,m.expectedAccountId,{scope:m.scope,requireCurrent:m.requireCurrent===true}),CAE_LIST:m=>api.listAll(null,m.expectedAccountId),CAE_CONTEXT:m=>api.getWorkspaceSnapshot(m.expectedAccountId),CAE_LIBRARY_INVENTORY:m=>api.libraryInventory(m.expectedAccountId),CAE_RESOURCE_READ:m=>api.resourceRead(m.resource,m.expectedAccountId)};
 runtime.onConnect.addListener(port=>{if(port.name!=='CAE_API'||port.sender?.id&&port.sender.id!==runtime.id)return;port.onMessage.addListener(async m=>{if(!Number.isInteger(m?.id)||!Object.hasOwn(ops,m.type))return;let reply;const finish=diagnostics?.operation(m.type);try{const result=await ops[m.type](m);finish?.(null,result);reply={result};}catch(e){finish?.(e);reply={error:String(e?.message||e),errorCode:e?.code||null,httpStatus:e?.httpStatus||null};}try{port.postMessage({id:m.id,...reply});}catch{}});});
 runtime.onMessage.addListener((m,s,reply)=>{if(m?.type==='CAE_BRIDGE_PING'&&(!s?.id||s.id===runtime.id))reply({ok:true,version,providerId:d.id});return false;});
 globalThis.__CAE_CONTENT_BOOT_VERSION=version;
});
