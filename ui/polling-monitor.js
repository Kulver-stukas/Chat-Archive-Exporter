/* Shared UI for polling-backed providers. Worker acknowledgment, not a draft,
 * is the authority for monitoring. No endpoint or writer calls. */
(function(root){'use strict';
 const $=id=>document.getElementById(id);
 const when=t=>Number.isFinite(t)&&t>0?new Date(t).toLocaleString():'not yet';
 const safeCode=e=>typeof e?.code==='string'&&/^[A-Z0-9_]{2,64}$/.test(e.code)?e.code:'UNAVAILABLE';
 function attach({descriptor,context,status,verify}){
  if(!descriptor.capabilities.pollingMonitoring||!$('syncSection'))return null;
  let state=null,busy=false,generation=0,timer=null,error=null;
  const text=(id,s)=>{if($(id))$(id).textContent=s;},enable=(id,on)=>{if($(id))$(id).disabled=!on;};
  const current=c=>{const v=context();return c.epoch===v.epoch&&c.scope?.accountId===v.scope?.accountId&&c.tab?.id===v.tab?.id;};
  const valid=()=>!!context().scope;
  async function call(type,c,extra={}){if(type!=='CAE_BACKGROUND_STATUS')await verify();if(!current(c))throw Error('Workspace changed.');const r=await chrome.runtime.sendMessage({type,options:{provider:descriptor.id,account:c.scope.accountId,tabId:c.tab.id,...extra}});if(!current(c))throw Error('Workspace changed.');if(!r?.ok)throw Object.assign(Error(r?.error||'Monitoring unavailable.'),{code:r?.code});if(!r.result||typeof r.result.enabled!=='boolean')throw Error('Invalid monitoring response.');return r.result;}
  const hint=$('syncSection').querySelector('.hint');if(hint)hint.textContent='Polling Beta: saved/new conversations, depending on Enrollment. Checks every 15 minutes; completed replies only. Resource metadata, no automatic originals or deletion/restore.';
  const line=document.createElement('p');line.id='pollingSettingsStatus';line.className='activity-summary';line.setAttribute('role','status');line.setAttribute('aria-live','polite');$('syncApply').before(line);
  const details=document.createElement('p');details.id='pollingScanDetails';details.className='activity-summary';$('accessState')?.after(details);
  const check=document.createElement('button');check.id='pollingCheckNow';check.type='button';check.className='small';check.textContent='Check now';$('syncActivity')?.append(check);
  const diagnostic=document.createElement('button');diagnostic.id='pollingDiagnostics';diagnostic.type='button';diagnostic.className='small wide';diagnostic.textContent='Download monitoring diagnostics';$('syncActivity')?.append(diagnostic);
  if($('syncScope')){$('syncScope').value='workspace';$('syncScope').disabled=true;}
  if($('syncSources')){$('syncSources').checked=false;$('syncSources').disabled=true;}
  function dirty(){return !!state&&($('syncEnabled').checked!==state.enabled||$('syncEnabled').checked&&$('syncEnrollment').value!==(state.enrollment||'tracked_and_new'));}
  function description(){if(!state)return 'Monitoring status unavailable.';if(!state.enabled)return state.status==='paused'?'Monitoring paused.':'Monitoring off.';if(state.alarmArmed===false)return 'Monitoring enabled, but scheduler is not armed.';return 'Monitoring enabled · '+(state.status||'unknown')+(state.stage?' / '+state.stage:'')+' · '+(state.queue||0)+' queued · '+(state.counts?.saved||0)+' saved · '+(state.counts?.conflict||0)+' conflicts';}
  function controls(){const c=context(),bound=!!c.scope&&c.vault?.permission==='granted',changed=dirty();enable('syncEnabled',valid()&&!!state&&!busy);enable('syncEnrollment',valid()&&!!state&&!busy);enable('syncApply',!busy&&!!c.scope&&!!state&&(changed||state.enabled&&state.alarmArmed===false)&&(bound||!$('syncEnabled').checked));text('syncApply',busy?'Applying…':changed?'Apply / enable':state?.enabled&&state.alarmArmed===false?'Retry scheduler':state?'Applied':'Apply / enable');enable('syncPause',!busy&&!!c.scope&&!!state&&(state.enabled||bound&&state.status==='paused'));text('syncPause',state?.enabled?'Pause':'Resume');enable(check.id,!!state?.enabled&&!busy&&state.status!=='running'&&!(state.retryAt>Date.now())&&!(state.lastScan&&Date.now()-state.lastScan<60000));enable(diagnostic.id,!!c.scope&&!busy);
   const label=description();text('syncStatus',label);line.textContent=(busy?'Applying settings…':label)+(error?'\n'+error.message+' ['+error.code+']':'')+(changed&&!busy?'\nUnsaved changes.':'');
   text('accessState',state?.lastCode?'Last result: '+state.lastCode:'Polling Beta · partial inventory · no deletion inference');
   const x=state?.scanStats;details.textContent=state&&state.enabled?'Scheduler: '+(state.alarmArmed===true?'armed':state.alarmArmed===false?'not armed':'unknown')+'\nLast attempt: '+when(state.lastAttempt)+'\nLast scan: '+when(state.lastScan)+'\nNext scan: '+(state.nextScan===0?'due now':when(state.nextScan))+'\nLast capture: '+when(state.lastCapture)+(state.retryAt?'\nRetry: '+when(state.retryAt):'')+(x?'\nObserved '+x.observed+' · eligible '+x.eligible+' · unchanged '+x.unchanged+' · unverified placement '+x.unverifiedPlacement+' · settling '+x.unsettled+' · outside enrollment '+x.outsideEnrollment+' · protected '+x.protected+' · invalid revision '+x.invalidRevision+' · queue limit '+x.limited:''):'';
   text('syncLog',(state?.events||[]).map(e=>new Date(e.at).toLocaleString()+' '+e.entity+' '+e.action+' · '+e.id).join('\n'));$('syncLog')?.classList.toggle('hidden',!(state?.events||[]).length);
  }
  function publish(v,settings){state=v;if(settings){$('syncEnabled').checked=v.enabled;$('syncEnrollment').value=v.enrollment||'tracked_and_new';}controls();}
  function reset(){generation++;clearTimeout(timer);state=null;error=null;busy=false;$('syncEnabled').checked=false;$('syncEnrollment').value='tracked_and_new';controls();}
  function schedule(){clearTimeout(timer);if(['monitor','settings'].includes(context().mode))timer=setTimeout(refresh,60000);}
  async function refresh(){clearTimeout(timer);const c=context();if(!c.scope){reset();return;}if(busy){schedule();return;}const g=++generation;try{const v=await call('CAE_BACKGROUND_STATUS',c);if(g!==generation||!current(c))return;publish(v,!dirty());}catch(e){if(g===generation&&current(c)){error={message:String(e.message||e),code:safeCode(e)};state=null;controls();}}finally{if(g===generation&&current(c))schedule();}}
  async function command(type,extra={}){const c=context();if(!c.scope||busy)return;generation++;clearTimeout(timer);busy=true;error=null;controls();try{const v=await call(type,c,extra);if(current(c)){publish(v,true);status(type==='CAE_BACKGROUND_CHECK'?'Inventory check requested.':v.enabled?'Monitoring enabled for verified Workspace.':'Monitoring paused.');}}catch(e){if(current(c)){error={message:String(e.message||e),code:safeCode(e)};status(error.message);}}finally{if(current(c)){busy=false;controls();schedule();}}}
  const settings=()=>({enrollment:$('syncEnrollment').value});
  for(const id of ['syncEnabled','syncEnrollment'])$(id)?.addEventListener('change',controls);
  $('syncApply')?.addEventListener('click',()=>command($('syncEnabled').checked?'CAE_BACKGROUND_ENABLE':'CAE_BACKGROUND_PAUSE',settings()));$('syncPause')?.addEventListener('click',()=>command(state?.enabled?'CAE_BACKGROUND_PAUSE':'CAE_BACKGROUND_ENABLE',{enrollment:state?.enrollment||'tracked_and_new'}));check.addEventListener('click',()=>command('CAE_BACKGROUND_CHECK'));
  diagnostic.addEventListener('click',async()=>{const c=context();let v=state,e=error;try{v=await call('CAE_BACKGROUND_STATUS',c);}catch(x){e={code:safeCode(x)};}if(!current(c))return;const {events,...safe}=v||{};const report={schema:'cae.background-monitor-diagnostics.v1',version:chrome.runtime.getManifest().version,provider:descriptor.id,exportedAt:new Date().toISOString(),vaultPermission:c.vault?.permission||'unknown',verified:!!v,commandError:e?.code||null,state:v?{...safe,eventCount:events?.length||0}:null};const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='CAE-background-monitor-'+descriptor.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);});
  // State changes arrive immediately; read back through the verified Worker API,
  // never paint a different workspace from a storage event payload.
  chrome.storage.onChanged?.addListener((changes,area)=>{const c=context();if(area==='local'&&c.scope&&Object.keys(changes).includes('cae.background-monitor.v1.'+JSON.stringify([descriptor.id,c.scope.accountId]))&&!busy&&['monitor','settings'].includes(c.mode)){clearTimeout(timer);timer=setTimeout(refresh,1500);}});
  return {refresh,reset,controls,enabled:()=>state?.enabled??null};
 }
 root.CAEUIPollingMonitor={attach};
})(globalThis);
