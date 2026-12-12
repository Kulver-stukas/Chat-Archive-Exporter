/* Wire bindings for the verified read bridge. No legacy API assumptions. */
(function(root){'use strict';
 const descriptor=root.ChatArchiveProviders.get('claude'),C=root.ChatArchiveProviderContracts;
 root.CAEProviderJobProfiles ||= Object.create(null);
 root.CAEProviderJobProfiles[descriptor.id]=Object.freeze({descriptor,exportResources:'catalog',captureMetadata:true,allowPartialAppend:true,storage:()=>root.CAEProviderStorageProfiles[descriptor.id].profile,writer:()=>root.CAEProviderStorageProfiles[descriptor.id].writer(),renderer:()=>root.ChatArchiveMarkdown.createRenderer({providerId:descriptor.id,displayName:descriptor.displayName,defaultSource:c=>'https://claude.ai/chat/'+c.id,mapSandboxLinks:s=>s}),wire:Object.freeze({status:'CAE_STATUS',list:'CAE_LIST',chat:'CAE_GET_CHAT',observation:'CAE_OBSERVE_CONVERSATION',workspaceSnapshot:'CAE_CONTEXT',libraryInventory:'CAE_LIBRARY_INVENTORY',resourceRead:'CAE_RESOURCE_READ'}),matches:descriptor.matchesUrl,verified:(s,a)=>C.verifiedScope(s,descriptor.id,a)});
})(globalThis);
