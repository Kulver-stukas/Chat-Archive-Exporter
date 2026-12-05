/* Legacy provider presentation: existing panel keeps its tested behavior. */
(function(root){'use strict';
 (root.CAEProviderUIProfiles ||= Object.create(null)).chatgpt=Object.freeze({providerId:'chatgpt',label:'ChatGPT',logo:'icons/provider-chatgpt.svg',scopeLine:s=>'ChatGPT - '+(s.display||'N/A')+' · '+(s.accountId?s.accountId.slice(0,8):'N/A'),chatSearch:'Search chats, Projects or GPTs',fileTitle:'Library / Images'});
})(globalThis);
