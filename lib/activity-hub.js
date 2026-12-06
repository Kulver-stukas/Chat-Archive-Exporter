/* Independent subscribers to a common hint stream. Current leases authorize
 * local observation only. Monitor subscription/write authority is separate. */
(function(root){'use strict';
 function create({registry,contract,getTab,watch,notify,background}){
  async function providerTab(tabId,providerId){
   if(!Number.isInteger(tabId)||tabId<0||typeof providerId!=='string'||!registry.get(providerId))return null;
   const tab=await getTab(tabId).catch(()=>null);
   return tab&&!tab.discarded&&registry.resolve(tab.url)?.id===providerId?tab:null;
  }
  async function currentWatch({tabId,providerId,subscriberId,enabled}){
   if(typeof subscriberId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(subscriberId)||!await providerTab(tabId,providerId))return {accepted:false};
   await watch(tabId,{type:'CAE_ACTIVITY_CURRENT',subscriberId,enabled:enabled===true});
   return {accepted:true};
  }
  async function publish(tabId,providerId,input){
   if(input?.schema!==contract.SCHEMA||input.evidence!=='hint'||input.action!=='activity'||!['conversation','workspace'].includes(input.entity))return {accepted:false,reason:'unsupported_hint'};
   let event;try{event=contract.event(input);}catch{return {accepted:false,reason:'invalid_event'};}
   if(!await providerTab(tabId,providerId))return {accepted:false,reason:'provider_changed'};
   // A slow/unavailable monitor must never delay the read-only Current UI.
   try{Promise.resolve(notify({type:'CAE_CURRENT_ACTIVITY',providerId,tabId,event})).catch(()=>{});}catch{}
   return background.hint(tabId,providerId,event);
  }
  return Object.freeze({currentWatch,publish});
 }
 root.CAEActivityHub=Object.freeze({create});
})(globalThis);
