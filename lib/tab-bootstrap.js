/* Recover the content-script bridge in ChatGPT tabs already open when an MV3
 * extension is installed or updated. No page reload, fetch hooks or MAIN-world
 * injection; never inject into unsupported or discarded tabs. */
(function(root) {
  'use strict';
  const providers=root.ChatArchiveProviders;
  const sharedFiles=Object.freeze(['contracts/background.js','providers/chatgpt/activity-profile.js','providers/claude/activity-profile.js','lib/tab-activity.js','sync-watch.js','ui/widget.js']);
  const inflight = new Map();
  const lastFailed = new Map();
  const VERSION = () => chrome.runtime.getManifest().version;
  const MAX_PROBE_MS = 3000;
  function bounded(promise, ms=MAX_PROBE_MS) {
    let timeout;
    return Promise.race([
      Promise.resolve(promise),
      new Promise((_, reject) => { timeout=setTimeout(() => reject(Object.assign(Error('Provider bridge timed out.'),{code:'BRIDGE_TIMEOUT'})),ms); })
    ]).finally(()=>clearTimeout(timeout));
  }
  async function probe(tabId, descriptor) {
    descriptor=descriptor||providers.resolve((await chrome.tabs.get(tabId).catch(()=>null))?.url);
    if(!descriptor)return false;
    const response = await bounded(chrome.tabs.sendMessage(tabId,{type:'CAE_BRIDGE_PING'},{frameId:0}));
    return response?.ok === true && response?.version === VERSION() &&
      (response.providerId===descriptor.id||(descriptor.id===providers.legacy.id&&response.providerId==null));
  }
  async function ensure(tabId, options={}) {
    if(!Number.isInteger(tabId)||tabId<0)return {ok:false,reason:'invalid_tab'};
    if(inflight.has(tabId))return inflight.get(tabId);
    const p=(async()=>{
      const tab=await chrome.tabs.get(tabId).catch(()=>null);
      const descriptor=providers.resolve(tab?.url);
      if(!tab || !descriptor || tab.discarded)return {ok:false,reason:'ineligible_tab'};
      const stillBound=async()=>{const current=await chrome.tabs.get(tabId).catch(()=>null);return current&&!current.discarded&&current.status!=='loading'&&providers.resolve(current.url)?.id===descriptor.id;};
      // Pages still loading receive the declarative script as usual.
      if(tab.status==='loading')return {ok:false,reason:'page_loading'};
      try { if(await probe(tabId,descriptor)) {if(!await stillBound())return {ok:false,reason:'provider_changed'};lastFailed.delete(tabId);return {ok:true,already:true};} }
      catch(_) { /* This is exactly the expected condition on an old open tab. */ }
      if(lastFailed.get(tabId) > Date.now()-10000 && !options.force)
        return {ok:false,reason:'backoff'};
      if(!chrome.scripting?.executeScript) return {ok:false,reason:'scripting_unavailable'};
      try{
        if(!await stillBound())return {ok:false,reason:'provider_changed'};
        await bounded(chrome.scripting.executeScript({
          target:{tabId,frameIds:[0]},files:[...descriptor.bridgeFiles,...sharedFiles],world:'ISOLATED'
        }),12000);
        if(!await stillBound())return {ok:false,reason:'provider_changed'};
        if(!(await probe(tabId,descriptor)))throw new Error('Injected script did not answer the versioned bridge probe.');
        lastFailed.delete(tabId);
        return {ok:true,injected:true};
      }catch(error){
        lastFailed.set(tabId,Date.now());
        return {ok:false,reason:error?.code==='BRIDGE_TIMEOUT'?'injection_timeout':'injection_failed',error:String(error?.message||error)};
      }
    })().finally(()=>{if(inflight.get(tabId)===p)inflight.delete(tabId);});
    inflight.set(tabId,p);
    return p;
  }
  async function eligibleOpenTabs() {
    const tabs=await chrome.tabs.query({url:[...new Set(providers.list().flatMap(p=>p.hostPatterns))]}).catch(()=>[]);
    // This is only called on install/update, never periodically. Two at a time
    // avoid a burst of injections in profiles with many ChatGPT tabs.
    let cursor=0,seen=0,restored=0;
    const work=async()=>{
      while(cursor<tabs.length){
        const tab=tabs[cursor++];
        if(!tab?.id||tab.discarded||tab.status==='loading')continue;
        const result=await ensure(tab.id);
        seen++;if(result.injected)restored++;
      }
    };
    await Promise.all([work(),work()]);
    return {seen,restored};
  }
  root.ChatArchiveTabBootstrap={ensure,eligibleOpenTabs,probe,sharedFiles};
})(typeof globalThis==='object'?globalThis:this);
