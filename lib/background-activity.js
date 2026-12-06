/* Worker-owned subscriptions to passive page observations. A tab hint can
 * request a verified inventory check; it cannot enable monitoring, enroll a
 * conversation, choose a Vault, or prove a lifecycle transition. */
(function(root){'use strict';
 function create({id,monitor,identify,getTab,focused,watch,now=()=>Date.now()}){
  const bindings=new Map(),inflight=new Map(),blocked=new Map();let epoch=0;
  const denied=reason=>({accepted:false,reason});
  const setWatch=(tabId,enabled)=>Promise.resolve().then(()=>watch(tabId,enabled)).catch(()=>{});
  async function available(tabId,foreground){
   const tab=await getTab(tabId).catch(()=>null);
   if(!tab||tab.discarded||root.ChatArchiveProviders.resolve(tab.url)?.id!==id)return null;
   if(foreground&&(!tab.active||!await focused(tab)))return null;
   return tab;
  }
  async function binding(tabId,foreground,force=false){
   if(!await monitor.hasEnabled()||monitor.canObserveActivity&&!await monitor.canObserveActivity(tabId))return null;
   const tab=await available(tabId,foreground);if(!tab)return null;
   if((blocked.get(tabId)||0)>now())return null;
   const old=bindings.get(tabId);
   if(old){const state=await monitor.inspectCached(old.account);if(state.retryAt>now()){blocked.set(tabId,state.retryAt);return null;}}
   if(!force&&old&&now()-old.verifiedAt<10000){
    const state=await monitor.inspectCached(old.account);
    if(state.enabled&&!(state.retryAt>now()))return old;
    bindings.delete(tabId);return null;
   }
   if(inflight.has(tabId))return inflight.get(tabId);
   const revision=epoch,operation=(async()=>{
    try{
     const scope=await identify(tabId),after=await available(tabId,foreground);
     const verified=after&&root.ChatArchiveProviders.bind(after.url,scope);
     if(!verified?.ok||verified.identity.providerId!==id)return null;
     const account=verified.identity.accountId,state=await monitor.inspectCached(account);
     if(revision!==epoch||!state.enabled||state.retryAt>now()){
      if(state.retryAt>now())blocked.set(tabId,state.retryAt);
      if(revision!==epoch||!state.enabled)await setWatch(tabId,false);
      bindings.delete(tabId);return null;
     }
     const result={account,tabId,verifiedAt:now()};bindings.set(tabId,result);return result;
    }catch(e){
     bindings.delete(tabId);
     blocked.set(tabId,now()+Math.max(e?.httpStatus===429||e?.code==='API_COOLDOWN'?300000:30000,Number(e?.retryAfterMs)||0));
     await monitor.activityAccessFailure?.(tabId,e);
     return null;
    }
   })().finally(()=>inflight.delete(tabId));inflight.set(tabId,operation);return operation;
  }
  async function armTab(tabId){
   const revision=epoch,b=await binding(tabId,true);
   if(!b||revision!==epoch){if(revision!==epoch||!await monitor.hasEnabled())await setWatch(tabId,false);return false;}
   await setWatch(tabId,true);
   // Pause can complete while the enable message is in flight. Its final
   // acknowledgment must also leave the page observer stopped.
   if(revision!==epoch||!(await monitor.inspectCached(b.account)).enabled){await setWatch(tabId,false);return false;}
   return true;
  }
  async function hint(tabId,event){
   // Contract validation is repeated here for non-message callers. Never let
   // a provider payload supply the account/organization used by the monitor.
   if(event?.schema!==root.CAEBackgroundContract.SCHEMA||event.evidence!=='hint'||event.action!=='activity'||!['workspace','conversation'].includes(event.entity))return denied('unsupported_hint');
   let observation;try{observation=root.CAEBackgroundContract.event(event);}catch{return denied('invalid_event');}
   // Heartbeats only retain an existing subscription. Do not turn a visible,
   // unchanged page into a stream of identity API calls or inventory scans.
   if(event.entity==='workspace'&&event.reason==='heartbeat'){
    const old=bindings.get(tabId),tab=await available(tabId,true);
    if(old&&tab){const state=await monitor.inspectCached(old.account);if(state.enabled)return {accepted:true,heartbeat:true};}
    return denied('unbound');
   }
   const prior=bindings.get(tabId);
   // The preceding verified hint already requested a check. Coalesce bursts
   // without querying identity every three seconds or authorizing new work
   // against a cached account after a same-tab scope change.
   // Workspace bursts share one verification. A conversation start and end
   // must remain distinct even when the full response takes less than 15 s.
   const hintKey=event.entity==='workspace'?'workspace':event.entity+'|'+event.id+'|'+String(event.streaming)+'|'+String(event.reason||'');
   if(prior?.hintedAt&&prior.hintKey===hintKey&&now()-prior.hintedAt<15000&&await available(tabId,event.entity==='workspace')){
    const state=await monitor.inspectCached(prior.account);
    if(state.enabled)return {accepted:true,coalesced:true};
   }
   const b=await binding(tabId,event.entity==='workspace',true);
   if(!b){if(!await monitor.hasEnabled())await setWatch(tabId,false);return denied('unbound');}
   const result=await monitor.activity({provider:id,account:b.account,tabId},observation);
   if(result.accepted){b.hintedAt=now();b.hintKey=hintKey;}return result;
  }
  async function stopAccount(account){
   epoch++;
   const tabs=[...bindings].filter(([,b])=>b.account===account).map(([tabId])=>tabId);
   for(const tabId of tabs)bindings.delete(tabId);
   await Promise.allSettled(tabs.map(tabId=>setWatch(tabId,false)));
  }
  return Object.freeze({armTab,hint,stopAccount});
 }
 root.CAEBackgroundActivity=Object.freeze({create});
})(globalThis);
