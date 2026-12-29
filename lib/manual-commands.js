/* Current / Chats application boundary. Views supply observations and browser
 * actions. Only the durable worker owns an accepted job and its final status. */
(function(root){
 'use strict';
 function requireState(ok,code,message){
  if(!ok)throw Object.assign(Error(message),{code});
 }
 function chatDelivery(row,{vault=false,format='markdown',localAvailable=false}={}){
  if(!row||row.deleted||row.purge_pending)return null;
  if(row.localOnly||row.locallyRestored&&!row.providerVerified)return !vault&&format==='markdown'&&localAvailable?'local':null;
  return 'provider';
 }
 function batch(rows,ids,delivery){
  const byId=new Map(rows.map(row=>[row.id,row]));
  return [...new Set(ids)].map(id=>{
   const row=byId.get(id),source=row&&delivery(row);
   requireState(source==='provider'||source==='local','ITEM_UNAVAILABLE','Selected conversation unavailable.');
   return {...row,localArchive:source==='local'};
  });
 }
 function plan(input){
  // Freeze even nested message/file choices, list revisions and project data before any await.
  const o=structuredClone(input),current=o.mode==='current',save=o.destination==='vault';
  requireState((current||o.mode==='all')&&(save||o.destination==='download'),'INVALID_INTENT','Invalid manual operation.');
  requireState(o.account&&o.provider&&Number.isInteger(o.tabId),'INVALID_SCOPE','Verify the active workspace first.');
  requireState(Array.isArray(o.items)&&o.items.every(x=>x?.id)&&(current?o.items.length===1:o.items.length||o.selectedProjectIds?.length),'EMPTY_SELECTION','Select verified items first.');
  const local=o.items.some(x=>x.localArchive===true);
  requireState(!local||(!save&&!current&&(!o.documentFormat||o.documentFormat==='markdown')),'INVALID_SOURCE','Saved copies require Markdown download.');
  if(!save&&!current&&o.provider==='claude')requireState(o.items.length<=30,'BATCH_LIMIT','Beta limit: select at most 30 chats per download.');
  if(save){
   // A preview can identify the leaf, never limit the archived path.
   delete o.exportSelection;delete o.batchPreferences;delete o.documentFormat;
  }else if(o.exportSelection){
   requireState(current&&o.exportSelection.conversationId===o.items[0].id,'STALE_SELECTION','Selection belongs to another conversation.');
  }
  return {request:o,local,save,current,access:save?'write':local?'read':'none'};
 }
 async function submit(input,{context,observe,validateSelection,storage,grant,dispatch}){
  const p=plan(input),o=p.request,before=context(),needsRoot=p.access!=='none';
  const epoch=before.epoch,dir=needsRoot?before.dir:null;
  const check=()=>{
   const now=context();
   requireState(now.epoch===epoch&&now.account===o.account&&now.provider===o.provider&&now.tabId===o.tabId&&now.ready!==false&&
    (!p.current||now.currentId===o.items[0].id),'STALE_CONTEXT','Workspace or conversation changed before acceptance. Start again in the intended workspace.');
   if(needsRoot)requireState(dir&&now.dir===dir,'BINDING_CHANGED','Choose or reconnect the original Vault first.');
  };
  check();
  // A grant may require transient activation. Never request it for a read.
  if(p.save&&grant){requireState(await grant(dir),'ACCESS_REQUIRED','Vault write permission required.');check();}
  const fresh=await observe(o);
  check();
  requireState(fresh?.accountId===o.account&&(!fresh.providerId||fresh.providerId===o.provider)&&
   (!p.current||fresh.currentId===o.items[0].id),'STALE_CONTEXT','Conversation or workspace changed.');
  if(o.exportSelection?.completeConversation===false){
   await validateSelection(o.exportSelection);check();
  }
  if(needsRoot){
   await storage.verify(o.provider,o.account,dir,p.access);check();
   await storage.pin(o.requestId,dir);
   try{check();}catch(error){await storage.discard(o.requestId);throw error;}
  }
  // Never discard a durable pin after dispatch. A lost reply is ambiguous.
  const job=await dispatch(o);
  return {phase:'accepted',access:p.access,job};
 }
 function control(job,action,{snapshot=false,account,provider}={}){
  requireState(job?.id&&['retry','cancel','dismiss'].includes(action)&&(!job.actions||job.actions.includes(action))&&account&&(!job.accountId||job.accountId===account)&&
   (!job.account||job.account===account)&&(!job.provider||job.provider===provider),'JOB_SCOPE','Manual job scope mismatch.');
  const exported=snapshot&&(job.destination==='download'||job.typedVault===true);
  return {kind:exported?'export':'manual',action:snapshot&&!exported&&action==='retry'?'resume':action,jobId:job.id};
 }
 // RETIRE IN C (R03). Keep accepted .88 jobs attached to their original handle.
 function boundStorage(access,store){
  return {verify:(provider,account,dir)=>access.verifyBound(provider,account,dir,false),
   pin:(id,dir)=>store.bind(id,dir),discard:id=>store.clearPayload(id)};
 }
 const api=Object.freeze({chatDelivery,batch,plan,submit,control,boundStorage});
 root.CAEManualCommands=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
