/* Passive observation rules. DOM navigation and browser request metadata are
 * hints only: neither an HTTP completion nor a route proves a completed answer.
 * The common controllers own listeners, subscriptions, reads and scheduling. */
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
  const requestUrls=Object.freeze(['https://claude.ai/api/organizations/*/chat_conversations/*/completion']);
  function request({url,method,phase,statusCode}){
    if(method!=='POST'||!['start','complete','error'].includes(phase))return null;
    let u;try{u=new URL(url);}catch{return null;}
    if(u.origin!=='https://claude.ai'||u.username||u.password)return null;
    const id='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
    const m=new RegExp('^/api/organizations/'+id+'/chat_conversations/('+id+')/completion$','i').exec(u.pathname);
    if(!m)return null;
    return {entity:'conversation',id:m[1],streaming:phase==='start',
      reason:phase==='start'?'request_started':phase==='complete'&&statusCode>=200&&statusCode<300?'request_completed':'request_failed'};
  }
  // A successful, matched DELETE on this exact route is independent of
  // inventory omission. The worker verifies both session observations.
  const deletionUrls=Object.freeze(['https://claude.ai/api/organizations/*/chat_conversations/*']);
  function deletion({url,method}){
    if(method!=='DELETE')return null;let u;try{u=new URL(url);}catch{return null;}
    if(u.origin!=='https://claude.ai'||u.username||u.password)return null;
    const uuid='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
    const m=new RegExp('^/api/organizations/('+uuid+')/chat_conversations/('+uuid+')$','i').exec(u.pathname);
    return m?{organizationId:m[1],id:m[2]}:null;
  }
  (root.CAEProviderActivityProfiles ||= Object.create(null)).claude=Object.freeze({id:'claude',conversationSignals:false,snapshot,requestUrls,request,deletionUrls,deletion});
})(globalThis);
