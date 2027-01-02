/* UI-0 v1. Local transport boundary. A view cannot dispatch arbitrary Chrome messages. */
(function(N){
 'use strict';
 const allowed=['none','running','interrupted','verified','partial','failed','no_eligible_versions','no_eligible_uploads'];
 function normalize(p){
  if(!allowed.includes(p?.state))return {errorCode:'UNAVAILABLE'};
  const count=k=>Number.isSafeInteger(p[k])&&p[k]>=0?p[k]:null;
  const saved=count('saved'),skipped=count('skipped'),remaining=count('remaining');
  const done=saved===null||skipped===null?null:saved+skipped;
  return {kind:'resources',state:({none:'idle',interrupted:'interrupted',verified:'completed',no_eligible_versions:'empty',no_eligible_uploads:'empty'})[p.state]||p.state,
   revision:count('updated')??0,saved,skipped,remaining,done,total:done===null||remaining===null?null:done+remaining,
   inspectRequired:!!p.inspectRequired||['interrupted','failed'].includes(p.state)};
 }
 const fields=['provider','account','workspace','root','epoch'];
 const same=(a,b)=>!!a&&!!b&&fields.every(k=>a[k]===b[k]);
 const reply=(q,data)=>({v:1,requestId:q.requestId,epoch:q.scope.epoch,status:'ok',revision:data.revision??0,data});
 const failure=(q,code)=>({v:1,requestId:q?.requestId,epoch:q?.scope?.epoch,status:'error',error:{code,retryable:code==='UNAVAILABLE'}});
 function port(scope,handlers,timeout=5000){
  async function dispatch(kind,q){
   const name=q?.id;
   if(q?.v!==1||q.kind!==kind||!q.requestId||!q.payload||Array.isArray(q.payload)||typeof q.payload!=='object')return failure(q,'INVALID');
   if(!Object.prototype.hasOwnProperty.call(handlers,name)||handlers[name].kind!==kind)return failure(q,'UNSUPPORTED');
   const before=scope();
   if(!before?.root)return failure(q,'ACCESS_REQUIRED');
   if(!same(q.scope,before))return failure(q,'STALE_SCOPE');
   let timer;
   try{
    const data=await Promise.race([handlers[name].run(q,before),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error()),timeout)})]);
    if(!same(before,scope()))return failure(q,'STALE_SCOPE');
    return data?.errorCode?failure(q,data.errorCode):reply(q,data);
   }catch{return failure(q,same(before,scope())?'UNAVAILABLE':'STALE_SCOPE')}
   finally{clearTimeout(timer)}
  }
  return Object.freeze({query:q=>dispatch('query',q),execute:q=>dispatch('execute',q)});
 }
 let seq=0;
 function request(scope,id,payload={},kind='query',revision=0){
  const requestId='ui1-'+(++seq);
  return {v:1,kind,id,surface:'panel',requestId,scope:{...scope},payload,
   ...(kind==='execute'?{expectedRevision:revision,idempotencyKey:requestId}:{})};
 }
 Object.assign(N,{same,port,request,normalize});
})(globalThis.CAEUI1 = globalThis.CAEUI1 || {});
