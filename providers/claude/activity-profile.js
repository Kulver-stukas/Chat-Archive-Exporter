/* Passive, best-effort navigation observation only. The available export
 * fixtures do not contain Claude's live DOM or verified completion selectors.
 * This profile therefore never claims that a response finished streaming. */
(function(root){
  'use strict';
  function snapshot({document,location,includeWorkspace=true}){
    if(!includeWorkspace)return {conversation:null,workspace:null};
    let hash=2166136261,n=0;
    if(typeof document.querySelectorAll==='function'){
      for(const link of document.querySelectorAll('nav a[href], aside a[href]')){
        const href=link.getAttribute('href')||'';
        // /chat/<uuid> is an existing verified provider route. A link is only
        // an activity hint, never evidence of membership, revision or deletion.
        if(!/^\/chat\/[a-f0-9-]{36}(?:\/|[?#]|$)/i.test(href))continue;
        if(++n>300)break;
        for(const ch of (href+'|'+(link.textContent||'').slice(0,160)))hash=Math.imul(hash^ch.charCodeAt(0),16777619);
      }
    }
    return {conversation:null,workspace:{route:location.pathname,signature:String(hash>>>0)+':'+n,projectId:''}};
  }
  (root.CAEProviderActivityProfiles ||= Object.create(null)).claude=Object.freeze({id:'claude',conversationSignals:false,snapshot});
})(globalThis);
