/* Generic browser job transport. Provider-specific wire names, scope and URL
 * eligibility are supplied by a profile; the browser port remains the security boundary. */
(function(root){
  'use strict';
  const bridgeReasons=new Set(['invalid_tab','ineligible_tab','page_loading','provider_changed','backoff','scripting_unavailable','injection_failed','injection_timeout']);
  const bridgeReason=value=>typeof value==='string'&&bridgeReasons.has(value)?value:null;
  // Worker-side cooldown observation. The wire does not yet prove whether a
  // server limit applies to a workspace or a provider-wide session. Until it
  // does, persist unknown scope at provider level, not a guessed account.
  // This is independent of lane scheduling and never covers local commits.
  function createCooldownGate({get,set,now=()=>Date.now()}){
    const prefix='cae.api-cooldown.v1.',memory=new Map(),dirty=new Set();let tail=Promise.resolve();
    const serial=fn=>{const next=tail.then(fn,fn);tail=next.catch(()=>{});return next;};
    const key=id=>{if(typeof id!=='string'||!/^[a-z][a-z0-9_-]{0,63}$/.test(id))throw Error('Invalid cooldown provider.');return prefix+id;};
    const statuses=new Set([429,502,503,504]);
    const fault=()=>Object.assign(Error('Cannot verify durable API cooldown.'),{code:'NETWORK_GATE_UNAVAILABLE'});
    async function persist(k,row){try{await set({[k]:row});dirty.delete(k);}catch{dirty.add(k);throw fault();}}
    async function read(id){const k=key(id);if(memory.has(k))return memory.get(k);let row;try{row=(await get(k))[k];}catch{throw fault();}
      if(row!=null&&(row.schema!=='cae.api-cooldown.v1'||row.provider!==id||!Number.isSafeInteger(row.until)||row.until<0||row.status!==null&&!statuses.has(row.status)))throw fault();
      row=row||{schema:'cae.api-cooldown.v1',provider:id,until:0,status:null};memory.set(k,row);return row;}
    async function admit(id){return serial(async()=>{const row=await read(id),k=key(id);if(dirty.has(k))await persist(k,row);const left=row.until-now();if(left>0)throw Object.assign(Error('Durable provider API cooldown in progress.'),{code:'API_COOLDOWN',httpStatus:row.status,retryAfterMs:left});});}
    async function observe(id,e){if(!statuses.has(e?.httpStatus)&&e?.code!=='API_COOLDOWN')return;
      return serial(async()=>{const row=await read(id),status=statuses.has(e.httpStatus)?e.httpStatus:null,reported=Number(e.retryAfterMs),at=now(),delay=Math.max(status!==null&&status!==429?5000:60000,Number.isFinite(reported)?reported:0),until=Math.min(Number.MAX_SAFE_INTEGER,Math.ceil(at+delay));
        if(row.until>=until){if(dirty.has(key(id)))await persist(key(id),row);return;}
        const next={schema:'cae.api-cooldown.v1',provider:id,until,status};memory.set(key(id),next);
        await persist(key(id),next);
      });}
    return Object.freeze({admit,observe});
  }
  let workerGate;
  function create(profile,io,contract=null){
    if(!profile?.descriptor||!profile.wire||typeof profile.verified!=='function')throw Error('Job transport profile required.');
    const descriptor=profile.descriptor;
    function connect(tabId,timeout){
      const raw=io.connect(tabId,timeout);
      return {call(operation,args={}){
        if(!Object.hasOwn(profile.wire,operation))throw Error('Unknown job operation: '+operation);
        const type=profile.wire[operation];
        if(contract&&!contract.allowsWire(descriptor,type,operation))throw Object.assign(Error('Provider operation not declared: '+operation),{code:'PROVIDER_OPERATION_UNSUPPORTED'});
        if(!io.gate||['sourceClose','libraryCancel'].includes(operation))return raw.call(type,args);
        // Never feed a rejected admission back into observation: that would
        // extend the deadline each time a busy scheduler checks eligibility.
        return (async()=>{await io.gate.admit(descriptor.id);try{return await raw.call(type,args);}catch(e){await io.gate.observe(descriptor.id,e);throw e;}})();
      },close:()=>raw.close()};
    }
    async function findVerified({tabId,accountId,timeout,requirePath=false,checkpoint=()=>{},retryable=e=>e.code==='API_COOLDOWN',message,includeBackground=false,onConnect=null}){
      const candidates=[],eligible=t=>!!t&&!t.discarded&&profile.matches(t.url,{requirePath});
      try{const t=await io.get(tabId);if(eligible(t))candidates.push(t);}catch{}
      const tabs=await io.query({active:true,lastFocusedWindow:true}).catch(()=>[]);
      for(const t of tabs)if(eligible(t)&&!candidates.some(x=>x.id===t.id))candidates.push(t);
      if(includeBackground){const others=await io.query({url:descriptor.hostPatterns}).catch(()=>[]);for(const t of others)if(candidates.length<8&&eligible(t)&&!candidates.some(x=>x.id===t.id))candidates.push(t);}
      for(const t of candidates){
        checkpoint();await io.ensure(t.id).catch(()=>{});checkpoint();const rpc=connect(t.id,timeout);onConnect?.(rpc);
        try{const scope=await rpc.call('status',{force:true});if(profile.verified(scope,accountId))return {rpc,tabId:t.id,scope};}
        catch(e){rpc.close();if(retryable(e))throw e;continue;}rpc.close();
      }
      throw Object.assign(Error(message||'Waiting for an authenticated '+descriptor.displayName+' tab in the original workspace.'),{code:'WAIT_TAB'});
    }
    async function verifyTab({tabId,accountId,timeout=30000,ensure=true,forceStatus=false}){
      const tab=await io.get(tabId).catch(()=>null);
      if(!tab||tab.discarded||!profile.matches(tab.url,{}))throw Object.assign(Error('Original provider tab unavailable.'),{code:'WAIT_TAB'});
      if(ensure){const result=await io.ensure(tab.id);if(result?.ok===false)throw Object.assign(Error(result.reason==='injection_timeout'?'Provider bridge timed out. Retry after 10 seconds.':'Provider bridge unavailable. Reload the provider tab.'),{code:'BRIDGE_UNAVAILABLE',bridgeReason:bridgeReason(result.reason)});}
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
      {connect:(...a)=>root.ChatArchiveSyncRPC.connect(...a),get:id=>chrome.tabs.get(id),query:q=>chrome.tabs.query(q),ensure:async id=>root.ChatArchiveTabBootstrap?.ensure?.(id),gate:chrome.storage?.local?.get&&chrome.storage?.local?.set?(workerGate ||= createCooldownGate({get:k=>chrome.storage.local.get(k),set:v=>chrome.storage.local.set(v)})):null},root.ChatArchiveProviderContracts);}

  function legacy(){return forProvider(root.ChatArchiveProviders.legacy.id);}
  const api=Object.freeze({create,createCooldownGate,forProvider,legacy,bridgeReason});root.ChatArchiveJobTransport=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
