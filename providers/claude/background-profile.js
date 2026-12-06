/* Evidence advertised by the provider, not a controller. No browser, Vault,
 * scheduler, storage, writer or UI calls belong in this profile. */
(function(root){'use strict';
 root.CAEProviderBackgroundProfiles ||= Object.create(null);
 root.CAEProviderBackgroundProfiles.claude=Object.freeze({id:'claude',observations:Object.freeze({conversationLifecycle:'positive_inventory_only',resources:'chat_metadata_only',nativeDocuments:'via_conversation',deletion:'unsupported',restoration:'unsupported',liveSignals:'network_and_navigation_hints',conversationCompletion:'api_verified'}),inventory:true,activity:true});
})(globalThis);
