/* Presentation-only profile; portable reference syntax is common. */
(function(root){
  'use strict';
  const {mapSandboxLinks,safeSandboxPath}=root.ChatArchiveMarkdownPrimitives||require('../../lib/markdown-primitives.js');
  const profile=Object.freeze({providerId:'chatgpt',displayName:'ChatGPT',
    defaultSource:chat=>'https://chatgpt.com/c/'+chat.id,mapSandboxLinks,safeSandboxPath});
  root.ChatArchiveChatGPTMarkdownProfile=profile;
  if(typeof module!=='undefined'&&module.exports)module.exports=profile;
})(globalThis);
