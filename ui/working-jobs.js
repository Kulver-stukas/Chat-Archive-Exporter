/* Secondary provider shell: only the durable manual job projection lives
 * here. The common workspace service owns connection, catalog and Trash. */
(function(root){
 'use strict';
 function attach({descriptor,context,onChange,status}){
  if(!root.CAEProviderStorageProfiles?.[descriptor.id])return null;
  const ui=root.CAEUIState,provider=descriptor.id;
  let serial=0,job=null,known=false,poll=null,owner=null;
  const snapshot=()=>({manualJob:job,manualKnown:known,jobKnown:known,job:null,
   dir:null,candidate:null,permission:'no_handle',repairing:false,trashJobs:[],trashKnown:true});
  function controls(){
   const retry=job?.active&&['waiting_for_tab','permission_required','authorization_required',
    'storage_error','error','delivery_uncertain','download_failed','retry_wait','typed_paused'].includes(job.status);
   ui.paintManual(document,ui.status.manual(job,{known,format:'legacy'}));
   const hint=document.getElementById('manualHint');
   if(hint)hint.textContent=job?.lastCode||'Accepted jobs continue after the interface closes.';
   for(const [id,show] of [['cancel',job?.active],['retryManual',retry]]){
    const el=document.getElementById(id);
    if(el){el.disabled=!show;el.classList.toggle('hidden',!show);}
   }
   onChange?.();
  }
  const reset=()=>{serial++;clearTimeout(poll);job=owner=null;known=false;};
  const scope=()=>{const c=context();return c.scope&&c.tab?{account:c.scope.accountId,provider,tabId:c.tab.id,epoch:c.epoch}:null;};
  const same=o=>{const now=scope();return !!o&&now?.account===o.account&&now?.tabId===o.tabId&&now?.epoch===o.epoch;};
  async function refresh(){
   const o=scope();
   if(!o){reset();return;}
   if(!same(owner))reset();
   owner=o;
   const n=++serial;
   let next;
   try{next=await ui.archiveCommand('export','inspect',o);}
   catch{next=undefined;}
   if(n!==serial||!same(o))return;
   known=next!==undefined;
   job=next??null;
   controls();
   clearTimeout(poll);
   if(job?.active||!known)poll=setTimeout(refresh,8000);
  }
  for(const [id,action] of [['cancel','cancel'],['retryManual','retry']]){
   document.getElementById(id)?.addEventListener('click',async()=>{
    try{
     if(!same(owner)||!job?.active)return;
     const cmd=root.CAEManualCommands.control(job,action,{...owner,snapshot:true});
     if(cmd.kind!=='export')throw Error('Earlier job cannot be resumed.');
     await ui.archiveCommand(cmd.kind,cmd.action,{...owner,jobId:cmd.jobId});
     await refresh();
    }catch(e){status(e.message);}
   });
  }
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});
  chrome.storage.onChanged.addListener((changes,area)=>{
   const o=scope();
   if(o&&area==='local'&&Object.hasOwn(changes,'cae.manual-status.v2.'+provider+'.'+o.account)){
    clearTimeout(poll);poll=setTimeout(refresh,250);
   }
  });
  return {snapshot,refresh,reset,controls,readLocalTrash:async()=>{},readCatalog:async()=>null,
   submit:async()=>{throw Error('Use the current workspace controls.');}};
 }
 root.CAEUISnapshotVault=Object.freeze({attach});
})(globalThis);
