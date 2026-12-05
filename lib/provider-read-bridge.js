/* Common read-only provider bridge. This path never dispatches legacy jobs. */
globalThis.ChatArchiveContentRuntime((runtime,version)=>{'use strict';
 if(globalThis.__CAE_CONTENT_BOOT_VERSION===version)return;
 const d=ChatArchiveProviders.resolve(location.href);if(!d||d.uiProfile!=='read-only')return;
 const api=ChatArchiveProviders.clientFor(d.id,()=>globalThis.CAEProviderReadApi);
 const ops={CAE_STATUS:()=>api.status(),CAE_GET_CHAT:m=>api.getChat(m.chat,m.expectedAccountId),CAE_LIST:m=>api.listAll(null,m.expectedAccountId),CAE_CONTEXT:m=>api.getWorkspaceSnapshot(m.expectedAccountId),CAE_LIBRARY_INVENTORY:m=>api.libraryInventory(m.expectedAccountId)};
 runtime.onConnect.addListener(port=>{if(port.name!=='CAE_API'||port.sender?.id&&port.sender.id!==runtime.id)return;port.onMessage.addListener(async m=>{if(!Number.isInteger(m?.id)||!Object.hasOwn(ops,m.type))return;let reply;try{reply={result:await ops[m.type](m)};}catch(e){reply={error:String(e?.message||e),errorCode:e?.code||null,httpStatus:e?.httpStatus||null};}try{port.postMessage({id:m.id,...reply});}catch{}});});
 runtime.onMessage.addListener((m,s,reply)=>{if(m?.type==='CAE_BRIDGE_PING'&&(!s?.id||s.id===runtime.id))reply({ok:true,version,providerId:d.id});return false;});
 globalThis.__CAE_CONTENT_BOOT_VERSION=version;
});
