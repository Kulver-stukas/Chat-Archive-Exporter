/* Composition root for the installed ChatGPT and Claude adapters.
 * The legacy identifier selects compatibility ports only; provider/account
 * bindings remain explicit and cannot be reassigned by host recognition. */
(function(root){
  'use strict';
  root.ChatArchiveProviders=root.ChatArchiveProviderContracts.createRegistry([root.ChatArchiveChatGPTDescriptor,root.ChatArchiveClaudeDescriptor].filter(Boolean),'chatgpt');
})(globalThis);
