(function(N){
 'use strict';
 function live(provider,context,rootId,store,timeout){
  function scope(){
   const c=context();
   if(!c?.verified||!c.accountId||!Number.isInteger(c.tabId)||!Number.isSafeInteger(c.epoch))return null;
   return {provider,account:c.accountId,workspace:c.accountId,root:rootId(),epoch:c.epoch};
  }
  async function run(q,pin){
   if(Object.keys(q.payload).length||q.surface!=='panel')return {errorCode:'INVALID'};
   const c=context();
   const valid=async()=>{
    const saved=await store.workingFolders(provider,pin.account);
    return saved?.rootId===pin.root&&N.same(pin,scope())&&c.tabId===context()?.tabId;
   };
   if(!await valid())return {errorCode:'STALE_SCOPE'};
   const result=await store.batch({...c,rootId:pin.root});
   if(!await valid())return {errorCode:'STALE_SCOPE'};
   return N.normalize(result?.progress);
  }
  return {scope,port:N.port(scope,{'jobs.batchStatus':{kind:'query',run}},timeout)};
 }
 Object.assign(N,{live});
})(globalThis.CAEUI1);
