/* Provider-specific legacy watcher wire decoder. It describes an observation;
 * never starts an engine or writes/reads scheduling state. */
(function(root){'use strict';
 const C=root.CAEBackgroundContract;
 function decode(m){
  const at=Date.now();if(m.kind==='workspace')return C.event({entity:'workspace',action:'activity',evidence:'hint',id:'workspace',at,projectId:typeof m.projectId==='string'?m.projectId:'',reason:m.reason||'heartbeat'});
  if(!/^[a-f0-9-]{36}$/i.test(m.conversationId||''))return null;
  return C.event({entity:'conversation',action:'activity',evidence:'hint',id:m.conversationId,at:Number(m.sampledAt)||at,projectId:typeof m.projectId==='string'?m.projectId:'',streaming:Boolean(m.streaming),initial:Boolean(m.initial),signature:String(m.signature||'').slice(0,200)});
 }
 root.CAEProviderBackgroundProfiles ||= Object.create(null);
 root.CAEProviderBackgroundProfiles.chatgpt=Object.freeze({id:'chatgpt',decodeLegacy:decode,observations:Object.freeze({conversationLifecycle:'existing',resources:'existing',nativeDocuments:'via_conversation',liveSignals:'local_activity_hints',conversationCompletion:'local_observation'})});
})(globalThis);
