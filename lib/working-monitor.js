/* Typed monitor only. The caller owns accepted checkpoints and deadlines. */
(function(root){
 'use strict';
 const queue=root.CAEArchiveJobRuntime.serial();
 function invoke(method,s,dir,...args){
  if(s.dialogue_backend!=='vault-v3-fsa')throw Error('Unknown monitor backend.');
  const profile=root.CAEProviderJobProfiles[s.provider];
  if(!profile?.storage().validAccount(s.account))throw Error('Unknown monitor scope.');
  return root.CAEVaultV3Runtime.create()[method](s,dir,profile.writer(),...args);
 }
 const forward=method=>(...args)=>invoke(method,...args);
 root.CAEWorkingMonitor=Object.freeze({
  monitorIndex:forward('monitorIndex'), monitorRecord:forward('monitorRecord'),
  monitorLocal:forward('monitorLocal'),
  monitorDrain:(s,dir,item,check)=>queue.tryRun(()=>{check();return invoke('drainMonitorCapture',s,dir,item,check);}),
  monitorCapture:(s,dir,item,check,accepted)=>queue(async()=>{
   check();
   return invoke('executeMonitorCapture',s,dir,item,async selection=>{
    check();
    const transport=root.ChatArchiveJobTransport.forProvider(s.provider);
    const {result,tabId}=await transport.readBound({tabId:s.tabId,accountId:s.account,
     timeout:120000,recover:true},'observation',{chat:{id:item.id,updated:item.updated},
     scope:selection.scope,purpose:'archive'});
    s.tabId=tabId;check();return result;
   },{check,accepted});
  })
 });
})(globalThis);
