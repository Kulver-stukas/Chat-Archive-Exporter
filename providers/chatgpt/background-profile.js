/* Compatibility port for the accepted ChatGPT monitor. The common host owns
 * routing; this adapter alone knows the historical watcher wire and engine. */
(function(root){'use strict';
 const C=root.CAEBackgroundContract,engine=()=>root.ChatArchiveSync;
 function decode(m){
  const at=Date.now();if(m.kind==='workspace')return C.event({entity:'workspace',action:'activity',evidence:'hint',id:'workspace',at,projectId:typeof m.projectId==='string'?m.projectId:'',reason:m.reason||'heartbeat'});
  if(!/^[a-f0-9-]{36}$/i.test(m.conversationId||''))return null;
  return C.event({entity:'conversation',action:'activity',evidence:'hint',id:m.conversationId,at:Number(m.sampledAt)||at,projectId:typeof m.projectId==='string'?m.projectId:'',streaming:Boolean(m.streaming),initial:Boolean(m.initial),signature:String(m.signature||'').slice(0,200)});
 }
 const port={id:'chatgpt',get alarm(){return engine().ALARM;},capabilities:Object.freeze({monitoring:'existing',conversationLifecycle:'existing',resources:'existing',nativeDocuments:'via_conversation'}),
  startup:()=>engine().startup(),tick:()=>engine().tick(),armTab:id=>engine().armTab(id),
  decodeLegacy:decode,
  hint:async(id,e)=>{if(e.evidence!=='hint'||e.action!=='activity'||!['workspace','conversation'].includes(e.entity))return {accepted:false,reason:'unsupported_hint'};
   return engine().signal(id,e.entity==='workspace'?{kind:'workspace',reason:e.reason,projectId:e.projectId}:{conversationId:e.id,projectId:e.projectId,streaming:e.streaming,initial:e.initial,signature:e.signature||'',sampledAt:e.at});},
  enable:o=>engine().enable(o),pause:a=>engine().pause(a),inspect:a=>engine().inspect(a),resume:a=>engine().resume(a),accessReady:a=>engine().accessReady(a),probeAccess:(...a)=>engine().probeAccess(...a),
  observeAccess:event=>{for(const c of Object.values(engine()._state()?.workspaces||{}).filter(c=>c.enabled))engine().probeAccess(c.account_id,event).catch(()=>{});}};
 root.CAEChatGPTBackgroundPort=Object.freeze(port);
})(globalThis);
