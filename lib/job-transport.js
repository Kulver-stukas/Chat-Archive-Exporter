/* Generic browser job transport. Provider-specific wire names, scope and URL
 * eligibility are supplied by a profile; the browser port remains the security boundary. */
(function(root){
  'use strict';
  const bridgeReasons=new Set(['invalid_tab','ineligible_tab','page_loading','provider_changed','backoff','scripting_unavailable','injection_failed']);
  const bridgeReason=value=>typeof value==='string'&&bridgeReasons.has(value)?value:null;
  function create(profile,io,contract=null){
    if(!profile?.descriptor||!profile.wire||typeof profile.verified!=='function')throw Error('Job transport profile required.');
    const descriptor=profile.descriptor;
    function connect(tabId,timeout){
      const raw=io.connect(tabId,timeout);
      return {call(operation,args={}){
        if(!Object.hasOwn(profile.wire,operation))throw Error('Unknown job operation: '+operation);
        const type=profile.wire[operation];
        if(contract&&!contract.allowsWire(descriptor,type,operation))throw Object.assign(Error('Provider operation not declared: '+operation),{code:'PROVIDER_OPERATION_UNSUPPORTED'});
        return raw.call(type,args);
      },close:()=>raw.close()};
    }
    async function findVerified({tabId,accountId,timeout,requirePath=false,checkpoint=()=>{},retryable=e=>e.code==='API_COOLDOWN',message,includeBackground=false}){
      const candidates=[],eligible=t=>!!t&&!t.discarded&&profile.matches(t.url,{requirePath});
      try{const t=await io.get(tabId);if(eligible(t))candidates.push(t);}catch{}
      const tabs=await io.query({active:true,lastFocusedWindow:true}).catch(()=>[]);
      for(const t of tabs)if(eligible(t)&&!candidates.some(x=>x.id===t.id))candidates.push(t);
      if(includeBackground){const others=await io.query({url:descriptor.hostPatterns}).catch(()=>[]);for(const t of others)if(candidates.length<8&&eligible(t)&&!candidates.some(x=>x.id===t.id))candidates.push(t);}
      for(const t of candidates){
        checkpoint();await io.ensure(t.id).catch(()=>{});const rpc=connect(t.id,timeout);
        try{const scope=await rpc.call('status',{force:true});if(profile.verified(scope,accountId))return {rpc,tabId:t.id,scope};}
        catch(e){rpc.close();if(retryable(e))throw e;continue;}rpc.close();
      }
      throw Object.assign(Error(message||'Waiting for an authenticated '+descriptor.displayName+' tab in the original workspace.'),{code:'WAIT_TAB'});
    }
    async function verifyTab({tabId,accountId,timeout=30000,ensure=true,forceStatus=false}){
      const tab=await io.get(tabId).catch(()=>null);
      if(!tab||tab.discarded||!profile.matches(tab.url,{}))throw Object.assign(Error('Original provider tab unavailable.'),{code:'WAIT_TAB'});
      if(ensure){const result=await io.ensure(tab.id);if(result?.ok===false)throw Object.assign(Error('Provider bridge unavailable. Reload the provider tab.'),{code:'BRIDGE_UNAVAILABLE',bridgeReason:bridgeReason(result.reason)});}
      const rpc=connect(tab.id,timeout);try{const scope=await rpc.call('status',forceStatus?{force:true}:{}),after=await io.get(tab.id).catch(()=>null);
        if(!after||after.discarded||!profile.matches(after.url,{})||!profile.verified(scope,accountId))throw Object.assign(Error('Original workspace changed.'),{code:'WORKSPACE_CHANGED'});
        return {rpc,tabId:tab.id,scope};
      }catch(e){rpc.close();throw e;}
    }
    async function readBound(options,operation,args={}){
      const found=options.recover?await findVerified({...options,includeBackground:true,retryable:e=>e.code==='API_COOLDOWN'||[401,429].includes(e.httpStatus)}):await verifyTab(options);
      const {rpc,tabId,scope}=found;
      try{const result=await rpc.call(operation,{...args,expectedAccountId:options.accountId}),after=await rpc.call('status'),tab=await io.get(tabId).catch(()=>null);
        if(!tab||tab.discarded||!profile.matches(tab.url,{})||!profile.verified(after,options.accountId))throw Object.assign(Error('Original workspace changed.'),{code:'WORKSPACE_CHANGED'});
        return {result,scope,tabId};
      }finally{rpc.close();}
    }
    return Object.freeze({connect,findVerified,verifyTab,readBound});
  }
  function forProvider(id){const registry=root.ChatArchiveProviders,descriptor=registry.get(id),profile=root.CAEProviderJobProfiles?.[id];
    if(!descriptor||profile?.descriptor?.id!==descriptor.id)throw Error('Job transport provider unavailable.');
    // Registry, not a profile-provided matcher, is the authority for host identity.
    return create({...profile,descriptor,matches:(url,options)=>registry.resolve(url)?.id===id&&profile.matches(url,options)},
      {connect:(...a)=>root.ChatArchiveSyncRPC.connect(...a),get:id=>chrome.tabs.get(id),query:q=>chrome.tabs.query(q),ensure:async id=>root.ChatArchiveTabBootstrap?.ensure?.(id)},root.ChatArchiveProviderContracts);}

  function legacy(){return forProvider(root.ChatArchiveProviders.legacy.id);}
  const api=Object.freeze({create,forProvider,legacy,bridgeReason});root.ChatArchiveJobTransport=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
