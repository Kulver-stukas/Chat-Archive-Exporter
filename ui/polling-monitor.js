/* Shared UI for polling-backed providers. No endpoint or writer calls. */
(function(root){'use strict';
 const $=id=>document.getElementById(id);
 function attach({descriptor,context,status,verify}){
  if(!descriptor.capabilities.pollingMonitoring||!$('syncSection'))return null;
  let state=null,busy=false,generation=0,timer=null;
  const text=(id,s)=>{if($(id))$(id).textContent=s;},enable=(id,on)=>{if($(id))$(id).disabled=!on;};
  const current=c=>{const v=context();return c.epoch===v.epoch&&c.scope?.accountId===v.scope?.accountId&&c.tab?.id===v.tab?.id;};
  const valid=()=>!!context().scope;
  async function call(type,c,extra={}){if(type!=='CAE_BACKGROUND_STATUS')await verify();if(!current(c))throw Error('Workspace changed.');const r=await chrome.runtime.sendMessage({type,options:{provider:descriptor.id,account:c.scope.accountId,tabId:c.tab.id,...extra}});if(!current(c))throw Error('Workspace changed.');if(!r?.ok)throw Error(r?.error||'Monitoring unavailable.');return r.result;}
  const hint=$('syncSection').querySelector('.hint');if(hint)hint.textContent='Polling Beta: observed saved/new conversations, depending on Enrollment. Checks every 15 minutes; completed replies only. Resource metadata, no automatic originals, no automatic deletion/restore. An authorized provider tab and the original Vault are required.';
  if($('syncScope')){$('syncScope').value='workspace';$('syncScope').disabled=true;}
  if($('syncSources')){$('syncSources').checked=false;$('syncSources').disabled=true;}
  function controls(){const c=context(),bound=!!c.scope&&c.vault?.permission==='granted';enable('syncEnabled',valid()&&!!state&&!busy);enable('syncEnrollment',valid()&&!!state&&!busy);enable('syncApply',!busy&&!!c.scope&&!!state&&(bound||state.enabled));enable('syncPause',!busy&&!!c.scope&&state?.enabled===true);text('syncPause','Pause');if(!state){text('syncStatus','Monitoring not verified.');return;}text('syncStatus',state.status+' · '+(state.queue||0)+' queued · '+(state.counts?.saved||0)+' saved · '+(state.counts?.conflict||0)+' conflicts');text('accessState',state.lastCode||'Polling Beta · partial inventory · no deletion inference');text('syncLog',(state.events||[]).map(e=>new Date(e.at).toLocaleString()+' '+e.entity+' '+e.action+' · '+e.id).join('\n'));$('syncLog')?.classList.toggle('hidden',!(state.events||[]).length);}
  function publish(v,settings){state=v;if(settings){$('syncEnabled').checked=!!v?.enabled;$('syncEnrollment').value=v?.enrollment||'tracked_and_new';}controls();}
  function reset(){generation++;clearTimeout(timer);state=null;busy=false;delete $('syncApply').dataset.dirty;$('syncEnabled').checked=false;$('syncEnrollment').value='tracked_and_new';text('accessState','');text('syncLog','');controls();}
  async function refresh(){clearTimeout(timer);const c=context(),g=++generation;if(!c.scope){reset();return;}if(busy)return;try{const v=await call('CAE_BACKGROUND_STATUS',c);if(g!==generation||!current(c))return;publish(v,!$('syncApply').dataset.dirty);}catch{if(g===generation&&current(c)){state=null;controls();}}finally{if(g===generation&&current(c)&&c.mode==='monitor')timer=setTimeout(refresh,60000);}}
  async function apply(pause=false){const c=context();if(!c.scope||busy)return;busy=true;controls();try{const enabled=!pause&&$('syncEnabled').checked;const v=await call(enabled?'CAE_BACKGROUND_ENABLE':'CAE_BACKGROUND_PAUSE',c,{enrollment:$('syncEnrollment').value});if(current(c)){delete $('syncApply').dataset.dirty;publish(v,true);status(enabled?'Monitoring enabled for verified Workspace.':'Monitoring paused.');}}catch(e){if(current(c))status(e.message);}finally{if(current(c)){busy=false;controls();if(c.mode==='monitor')timer=setTimeout(refresh,60000);}}}
  for(const id of ['syncEnabled','syncEnrollment'])$(id)?.addEventListener('change',()=>{$('syncApply').dataset.dirty='true';controls();});$('syncApply')?.addEventListener('click',()=>apply());$('syncPause')?.addEventListener('click',()=>apply(true));
  return {refresh,reset,controls,enabled:()=>state?.enabled??null};
 }
 root.CAEUIPollingMonitor={attach};
})(globalThis);
