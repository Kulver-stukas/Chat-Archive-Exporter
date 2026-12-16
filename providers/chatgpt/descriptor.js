/* ChatGPT-specific URL, route, session and capability rules. Pure functions.
 * The two route recognizers intentionally preserve Beta 2's distinct API and
 * observer semantics; do not broaden the injection allowlist in a refactor. */
(function(root){
  'use strict';
  const C=root.ChatArchiveProviderContracts;
  const hosts=Object.freeze(['https://chatgpt.com/*','https://chat.openai.com/*']);
  const withPath=/^https:\/\/(chatgpt\.com|chat\.openai\.com)\//i;
  const eligible=/^https:\/\/(chatgpt\.com|chat\.openai\.com)(\/|$)/i;
  function matchesUrl(url,options={}){return (options.requirePath?withPath:eligible).test(url||'');}
  function accountInfo(session){
    const account=session.account||{};
    const accountId=account.id||session.accountId||'';
    const userName=typeof session?.user?.name==='string'?session.user.name.slice(0,200):null;
    const scopeType=['workspace','personal'].includes(account.structure)?account.structure:'unknown';
    const workspaceName=typeof (account.name||account.display_name)==='string'?(account.name||account.display_name).slice(0,200):null;
    const plan=typeof account.plan_type==='string'?account.plan_type.slice(0,40):null;
    const display=workspaceName||userName||(accountId?'Workspace '+accountId.slice(0,8):'Current workspace');
    return {accountId,display,observed:Boolean(account.id),archiveIdentity:{account_id:accountId,scope_type:scopeType,user_name:userName,workspace_name:workspaceName,plan_type:plan}};
  }
  const conversationId=pathname=>(pathname.match(/\/c\/([0-9a-f-]{36})/i)||[])[1]||'';
  const routeProjectId=pathname=>(pathname.match(/\/g\/(g-p-[a-z0-9-]+)\/c\//i)||[])[1];
  const observedConversationId=pathname=>/\/c\/([a-f0-9-]{36})(?:\/|$)/i.exec(pathname)?.[1]||'';
  const observedProjectId=pathname=>/\/g\/(g-p-[a-f0-9]{32})(?:[-/]|$)/i.exec(pathname)?.[1]||'';
  const descriptor=C.defineProvider({id:'chatgpt',dialogueCaptureRevision:'cae-dialogue-chatgpt-3',displayName:'ChatGPT',logo:'icons/provider-chatgpt.svg',hostPatterns:hosts,matchesUrl,
    accountInfo,conversationId,routeProjectId,observedConversationId,observedProjectId,
    // Provider bridge only. Common bootstrap owns activity subscriptions and UI.
    bridgeFiles:['contracts/capability-catalog.js','contracts/capabilities.js','contracts/provider.js','providers/chatgpt/capabilities.js','providers/claude/capabilities.js','providers/chatgpt/descriptor.js','providers/claude/descriptor.js','providers/registry.js','lib/provider-diagnostics.js','lib/hash.js','contracts/artifact-observation.js','lib/conversation-observation.js','lib/export-selection.js','lib/markdown-primitives.js','providers/chatgpt/markdown-profile.js','providers/chatgpt/normalize.js','providers/chatgpt/config-inventory.js','providers/chatgpt/original-policy.js','lib/source-transfer.js','providers/chatgpt/library-inventory.js','providers/chatgpt/http.js','providers/chatgpt/api.js','lib/content-runtime.js','content.js'],
    operations:['status','listAll','getChat','readCurrent','observeConversation','getWorkspaceSnapshot','sourceLocation','backgroundPage','libraryInventory','libraryPage','assetLocation','attachmentLocation','conversationLifecycle'],
    capabilityDeclaration:root.CAEProviderCapabilityDeclarations.chatgpt,capabilityEvidence:root.CAEProviderCapabilityEvidence.chatgpt,
    capabilities:{conversations:true,projects:true,customGpts:true,library:true,images:true,configuration:true,schedules:true,backgroundMonitoring:true,selectiveExport:true,originals:true,visibleThinking:true}});
  root.ChatArchiveChatGPTDescriptor=descriptor;
})(globalThis);
