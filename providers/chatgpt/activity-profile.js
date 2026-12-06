/* Passive ChatGPT page observation. The common activity controller owns timers,
 * opt-in, settling and transport. No page text leaves this snapshot. */
(function(root){
  'use strict';
  function snapshot({document,location,includeWorkspace=true}){
    const id=/\/c\/([a-f0-9-]{36})(?:\/|$)/i.exec(location.pathname)?.[1]||'';
    const projectId=/\/g\/(g-p-[a-f0-9]{32})(?:[-/]|$)/i.exec(location.pathname)?.[1]||'';
    let conversation=null,workspace=null;
    if(id&&!/[?&]temporary-chat=true\b/i.test(location.search)){
      const area=document.querySelector('main');
      const nodes=area?.querySelectorAll?.(
        '[data-message-id], [data-chatgpt-search-unit-key], [data-message-author-role], article[data-testid^="conversation-turn-"]'
      );
      const node=nodes?.length?nodes[nodes.length-1]:null;
      const stopSelector='[data-testid="stop-button"], button[aria-label="Stop generating"], button[aria-label="Stop streaming"], button[title="Stop generating"], [data-is-streaming="true"]';
      const streaming=Boolean(area?.querySelector?.(stopSelector)||document.querySelector?.(stopSelector));
      const text=node?.textContent||'';
      let hash=2166136261;
      for(const char of text.slice(-512))hash=Math.imul(hash^char.charCodeAt(0),16777619);
      const role=node?.getAttribute?.('data-message-author-role')||
        node?.querySelector?.('[data-message-author-role]')?.getAttribute?.('data-message-author-role')||'';
      const signature=id+':'+(node?.getAttribute?.('data-message-id')||node?.getAttribute?.('data-chatgpt-search-unit-key')||node?.getAttribute?.('data-testid')||'')+':'+text.length+':'+(hash>>>0);
      conversation={id,projectId,role,signature,streaming};
    }
    if(includeWorkspace&&typeof document.querySelectorAll==='function'){
      let hash=2166136261,n=0;
      for(const link of document.querySelectorAll('nav a[href], aside a[href]')){
        const href=link.getAttribute('href')||'';
        if(!/\/(?:c|g)\//.test(href))continue;
        if(++n>300)break;
        for(const ch of (href+'|'+(link.textContent||'').slice(0,160)))hash=Math.imul(hash^ch.charCodeAt(0),16777619);
      }
      workspace={route:location.pathname,signature:String(hash>>>0)+':'+n,projectId};
    }
    return {conversation,workspace};
  }
  (root.CAEProviderActivityProfiles ||= Object.create(null)).chatgpt=Object.freeze({id:'chatgpt',conversationSignals:true,snapshot});
})(globalThis);
