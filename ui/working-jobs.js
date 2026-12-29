/* Secondary provider shell: only the durable manual job projection lives
 * here. The common workspace service owns connection, catalog and Trash. */
(function(root){
 'use strict';
 // Both shells use the same job identity, controls and confirmation policy.
 function picker(refresh,dispatch){
   let selected,select,remove,notice;
   function clear(){
     selected=undefined;
     if(select){select.replaceChildren();select.hidden=true;remove.hidden=true;notice.textContent='';}
   }
   function render(j){
     const anchor=document.getElementById('manualSummary');
     if(!j||!anchor){clear();return;}
     if(!select){
       select=document.createElement('select');select.id='manualJobPicker';
       select.setAttribute('aria-label','Manual job in this workspace');
       select.style.cssText='width:100%;max-width:100%;margin:6px 0';
       select.addEventListener('change',()=>{selected=select.value;refresh();});
       notice=document.createElement('div');notice.className='hint';notice.id='manualQueueStatus';
       remove=document.createElement('button');remove.type='button';remove.id='discardManual';
       remove.className='small';remove.textContent='Discard staged download';
       remove.addEventListener('click',()=>dispatch('dismiss'));
       anchor.before(select,notice);document.getElementById('retryManual').after(remove);
     }
     const items=j.queue||[];
     if(items.length){
       selected=j.id;
       const options=items.map(row=>{
         const o=document.createElement('option');o.value=row.id;
         const time=row.createdAt?.slice(11,19)||'';
         o.textContent=[row.destination==='vault'?'Vault':'Download',row.total+' chat(s)',row.status,time+' UTC',row.id.slice(-6)].join(' · ');
         return o;
       });
       select.replaceChildren(...options);select.value=selected;
     }
     select.hidden=items.length<2;
     const counts=j.transferCounts||{};
     const faults=['SOURCE_NETWORK','SOURCE_HTTP','SOURCE_STREAM_INVALID','ATTACHMENT_INVALID_CONTENT'].filter(k=>counts[k]).map(k=>k+' '+counts[k]);
     notice.textContent=[items.length?j.activeCount+' pending · '+j.parkedCount+' need review':'',...faults,j.reason].filter(Boolean).join(' · ');
     remove.hidden=!j.actions?.includes('dismiss');
     for(const [id,action] of [['cancel','cancel'],['retryManual','retry']]){
       const el=document.getElementById(id);
       if(!el||!j.actions)continue;
       const available=j.actions.includes(action);
       el.disabled=!available;el.classList.toggle('hidden',!available);
       if(id==='retryManual')el.textContent=['delivery_uncertain','download_failed'].includes(j.status)?'Retry delivery':'Retry';
     }
   }
   return {render,clear,id:()=>selected,select:id=>{selected=id;}};
 }
 async function control(job,action,scope,valid){
   const cmd=root.CAEManualCommands.control(job,action,{...scope,snapshot:true});
   if(cmd.kind!=='export')throw Error('Earlier job cannot be resumed.');
   const perform=()=>{
     if(!valid())throw Error('Workspace or job changed. Refresh Monitor.');
     return root.CAEUIState.archiveCommand('export',cmd.action,{...scope,jobId:cmd.jobId,
       expected:{status:job.status,attempt:job.attempt||0}});
   };
   const discard=action==='dismiss';
   if(discard||action==='retry'&&job.status==='delivery_uncertain'){
     return root.CAEUIVaultDialog.confirm({kind:'action',perform,
       title:discard?'Discard this download?':'Retry uncertain delivery?',
       message:discard?'Remove the temporary files for this job. No ZIP will be delivered.':'Check browser downloads first. A second copy may be saved.',
       approve:discard?'Discard':'Retry delivery'});
   }
   return perform();
 }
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
   jobs.render(job);onChange?.();
  }
  const jobs=picker(refresh,run);
  const reset=()=>{jobs.clear();serial++;clearTimeout(poll);job=owner=null;known=false;};
  const scope=()=>{const c=context();return c.scope&&c.tab?{account:c.scope.accountId,provider,tabId:c.tab.id,epoch:c.epoch}:null;};
  const same=o=>{const now=scope();return !!o&&now?.account===o.account&&now?.tabId===o.tabId&&now?.epoch===o.epoch;};
  async function refresh(){
   const o=scope();
   if(!o){reset();return;}
   if(!same(owner))reset();
   owner=o;
   const n=++serial;
   let next;
   try{next=await ui.archiveCommand('export','inspect',{...o,jobId:jobs.id()});}
   catch{next=undefined;}
   if(n!==serial||!same(o))return;
   known=next!==undefined;
   job=next??null;
   controls();
   clearTimeout(poll);
   if(job?.active||!known)poll=setTimeout(refresh,8000);
  }
  async function run(action){
   try{
     const before=job,o=owner;
     if(!same(o)||!before?.active)return;
     await control(before,action,o,()=>same(o)&&before.id===job?.id&&(!jobs.id()||jobs.id()===before.id));
     await refresh();
   }catch(e){status(e.message);}
  }
  for(const [id,action] of [['cancel','cancel'],['retryManual','retry']])
   document.getElementById(id)?.addEventListener('click',()=>run(action));
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});
  chrome.storage.onChanged.addListener((changes,area)=>{
   const o=scope();
   if(o&&area==='local'&&Object.hasOwn(changes,'cae.manual-status.v2.'+provider+'.'+o.account)){
    clearTimeout(poll);poll=setTimeout(refresh,250);
   }
  });
  return {snapshot,refresh,reset,controls,focusJob:id=>{jobs.select(id);return refresh();}};
 }
 root.CAEUIWorkingJobs=Object.freeze({attach,picker,control});
})(globalThis);
