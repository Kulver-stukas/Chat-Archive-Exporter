/* Shared UI for polling-backed providers. Worker acknowledgment, not a draft,
 * is the authority for monitoring. No endpoint or writer calls. */
(function(root){'use strict';
 const $=id=>document.getElementById(id);
 const when=t=>Number.isFinite(t)&&t>0?new Date(t).toLocaleString():'not yet';
 const safeCode=e=>typeof e?.code==='string'&&/^[A-Z0-9_]{2,64}$/.test(e.code)?e.code:'UNAVAILABLE';
 function attach({descriptor,context,status,verify,onChange,fileDirty=()=>false,filePolicy=()=>({known:true,enabled:false}),acceptFiles=()=>{},fileApplying=()=>{}}){
  const policy=root.CAEUIState.monitorSettingsPolicy(descriptor);if(!policy.chat||!$('syncSection'))return null;
  let state=null,busy=false,generation=0,timer=null,error=null;
  const text=(id,s)=>{if($(id))$(id).textContent=s;},enable=(id,on)=>{if($(id))$(id).disabled=!on;};
  const current=c=>{const v=context();return c.epoch===v.epoch&&c.scope?.accountId===v.scope?.accountId&&c.tab?.id===v.tab?.id;};
  const valid=()=>!!context().scope;
  async function call(type,c,extra={}){if(type!=='CAE_BACKGROUND_STATUS')await verify();if(!current(c))throw Error('Workspace changed.');const r=await chrome.runtime.sendMessage({type,options:{provider:descriptor.id,account:c.scope.accountId,tabId:c.tab.id,...extra}});if(!current(c))throw Error('Workspace changed.');if(!r?.ok)throw Object.assign(Error(r?.error||'Monitoring unavailable.'),{code:r?.code,bridgeReason:r?.bridgeReason});if(!r.result||typeof r.result.enabled!=='boolean')throw Error('Invalid monitoring response.');return r.result;}
  const hint=$('syncSection').querySelector('.hint');if(hint)hint.textContent='Polling Beta: saved/new conversations, depending on Enrollment. Completed replies only. Resource metadata; no automatic original downloads or provider-side deletion/restore.';
  const compact=document.body.dataset.surface==='popup';
  const line=document.createElement('p');line.id='pollingSettingsStatus';line.className='activity-summary';line.setAttribute('role','status');line.setAttribute('aria-live','polite');$('syncApply').before(line);
  const check=$('pollingCheckNow');check.title='Request an immediate inventory check when eligible.';
  const diagnostic=$('pollingDiagnostics');
  const enrollmentView=(v=state)=>root.CAEUIState.monitorEnrollment(v,policy,{bound:!!context().vault?.dir,defaultEnrollment:'tracked_and_new'});
  function dirty(){return !!state&&($('syncEnabled').checked!==state.enabled||$('syncEnabled').checked&&enrollmentView().configurable&&($('syncEnrollment').value!==(state.enrollment||'tracked_and_new')||$('syncScope').value!==(state.scope||'workspace')));}
  function controls(){const c=context(),enrollment=enrollmentView(),bound=!!c.scope&&!!c.vault?.dir&&c.vault?.permission==='granted'&&!c.vault?.repairing;root.CAEUIState.paintMonitorSettings(document,policy,{editable:valid()&&!!state,busy,enrollmentView:enrollment});const f=filePolicy(),changed=dirty()||fileDirty(),activation=dirty()&&$('syncEnabled').checked||fileDirty()&&f.enabled;enable('syncApply',!busy&&!!c.scope&&!!state&&f.known&&(changed||state.enabled&&state.alarmArmed===false)&&(activation?bound&&(enrollment.configurable||!$('syncEnabled').checked):changed||bound));text('syncApply',busy?'Applying…':state?.enabled&&state.alarmArmed===false&&!changed?'Retry scheduler':compact||state?.enabled?'Apply changes':'Apply / enable');enable('syncPause',!busy&&!!c.scope&&!!state&&(state.enabled||bound&&state.status==='paused'&&enrollment.kind==='current'));text('syncPause',state?.enabled?'Pause':'Resume');enable(check.id,!!state?.enabled&&!busy&&state.status!=='running'&&!(state.retryAt>Date.now())&&!(state.lastScan&&Date.now()-state.lastScan<(state.settleMs||60000)));enable(diagnostic.id,!!c.scope&&!busy);
   const model=root.CAEUIState.status.monitor(state,{format:'polling'}),label=root.CAEUIState.status.monitorSummary(model);if(hint&&state?.scanIntervalMs)hint.textContent='Polling Beta: checks normally every '+(state.scanIntervalMs/60000)+' min; earlier recheck for settling replies. '+(state.capabilities?.liveSignals==='network_and_navigation_hints'?'Conversation activity and navigation can request an earlier check; completed replies are verified before saving. ':state.capabilities?.liveSignals==='local_navigation_hints'?'Navigation and chat-list changes can request an earlier check; response completion is detected by polling. ':'')+'Completed replies only. Resource metadata; no automatic original downloads or provider-side deletion/restore.';root.CAEUIState.paintMonitor(document,model);line.textContent=(busy?'Applying settings…':label)+(error?'\n'+error.message+' ['+error.code+']':'')+(changed&&!busy?'\nUnsaved changes.':'');line.classList.toggle('hidden',compact&&!!state&&!error&&!busy&&!(state.enabled&&state.alarmArmed===false)&&!state.lastCode);

  }
  function publish(v,settings){state=v;if(settings){$('syncEnabled').checked=v.enabled;const enrollment=enrollmentView(v);root.CAEUIState.paintMonitorEnrollment(document,enrollment,{reset:true});$('syncScope').value=enrollment.scope||policy.scopes[0];}controls();onChange?.();}
  function reset(){generation++;clearTimeout(timer);state=null;error=null;busy=false;fileApplying(false);$('syncEnabled').checked=false;root.CAEUIState.paintMonitorEnrollment(document,enrollmentView(null),{reset:true});controls();onChange?.();}
  function schedule(){clearTimeout(timer);if(['monitor','settings'].includes(context().mode))timer=setTimeout(refresh,60000);}
  async function refresh(){clearTimeout(timer);const c=context();if(!c.scope){reset();return;}if(busy){schedule();return;}const g=++generation;try{const v=await call('CAE_BACKGROUND_STATUS',c);if(g!==generation||!current(c))return;error=null;publish(v,!dirty());}catch(e){if(g===generation&&current(c)){error={message:String(e.message||e),code:safeCode(e),bridgeReason:e.bridgeReason||null};state=null;controls();onChange?.();}}finally{if(g===generation&&current(c))schedule();}}
  async function command(type,extra={}){const c=context();if(!c.scope||busy)return;generation++;clearTimeout(timer);busy=true;error=null;controls();try{const v=await call(type,c,extra);if(current(c)){publish(v,true);status(type==='CAE_BACKGROUND_CHECK'?'Inventory check requested.':v.enabled?'Monitoring enabled for verified Workspace.':'Monitoring paused.');return true;}}catch(e){if(current(c)){error={message:String(e.message||e),code:safeCode(e),bridgeReason:e.bridgeReason||null};status(error.message);}}finally{if(current(c)){busy=false;controls();schedule();}}}
  const settings=()=>({scope:enrollmentView().configurable?$('syncScope').value:state?.scope||policy.scopes[0],enrollment:enrollmentView().configurable?$('syncEnrollment').value:state?.enrollment||policy.enrollments[0],sources:$('syncEnabled').checked&&policy.projectSources&&$('syncSources').checked});
  for(const id of ['syncEnabled','syncScope','syncEnrollment','syncSources'])$(id)?.addEventListener('change',controls);
  $('syncApply')?.addEventListener('click',async()=>{
   const c=context(),f=filePolicy();if(!c.scope||busy||!f.known)return;generation++;clearTimeout(timer);busy=true;error=null;fileApplying(true);controls();
   const desired={chat:{enabled:$('syncEnabled').checked,...settings()},library:{enabled:!!f.enabled}};
   try{
    if(dirty()&&desired.chat.enabled||fileDirty()&&desired.library.enabled)await verify();
    if(!current(c))throw Error('Workspace changed.');
    const r=await chrome.runtime.sendMessage({type:'CAE_ARCHIVE_JOB',kind:'monitoring',action:'apply',options:{provider:descriptor.id,account:c.scope.accountId,tabId:c.tab.id,desired}});
    if(!current(c))return;if(!r?.ok||r.result?.schema!=='cae.monitoring-unit.v1')throw Error(r?.error||'Monitoring acknowledgement unavailable.');
    const m=r.result;publish(m.effective.chat,m.lanes.chat.state==='effective');acceptFiles(m.effective.library,m.lanes.library);
    status(m.status==='complete'?'Monitoring settings applied.':m.status==='pending'?'Monitoring settings accepted; Library baseline pending.':'Monitoring update incomplete. Chat: '+m.lanes.chat.state+'; Library: '+m.lanes.library.state+'. Retry unapplied settings.');
   }catch(e){if(current(c)){error={message:String(e.message||e),code:safeCode(e)};status(error.message);}}finally{if(current(c)){busy=false;fileApplying(false);controls();schedule();}}
  });$('syncPause')?.addEventListener('click',()=>command(state?.enabled?'CAE_BACKGROUND_PAUSE':'CAE_BACKGROUND_ENABLE',{enrollment:state?.enrollment||'tracked_and_new'}));check.addEventListener('click',()=>command('CAE_BACKGROUND_CHECK'));
  diagnostic.addEventListener('click',async()=>{const c=context();let v=null,e=null;try{v=await call('CAE_BACKGROUND_STATUS',c);}catch(x){e={code:safeCode(x),bridgeReason:x.bridgeReason||null};}if(!current(c))return;if(v){error=null;publish(v,!dirty());}const report=root.CAEUIState.monitorDiagnosticReport({provider:descriptor.id,version:chrome.runtime.getManifest().version,format:'polling',raw:v,vaultPermission:c.vault?.permission,commandError:e?.code});if(e?.bridgeReason&&['invalid_tab','ineligible_tab','page_loading','provider_changed','backoff','scripting_unavailable','injection_failed'].includes(e.bridgeReason))report.commandErrorReason=e.bridgeReason;root.CAEUIDiagnosticExport.downloadJSON(descriptor.id,'background-monitor',report);});
  // State changes arrive immediately; read back through the verified Worker API,
  // never paint a different workspace from a storage event payload.
  chrome.storage.onChanged?.addListener((changes,area)=>{const c=context();if(area==='local'&&c.scope&&(Object.keys(changes).includes('cae.background-monitor.v1.'+JSON.stringify([descriptor.id,c.scope.accountId]))||Object.hasOwn(changes,root.CAEUIState.VAULT_CHANGED))&&!busy){clearTimeout(timer);timer=setTimeout(refresh,1500);}});
  return {refresh,reset,controls,enabled:()=>state?.enabled??null,state:()=>state};
 }
 root.CAEUIPollingMonitor={attach};
})(globalThis);
