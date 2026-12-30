/* Shared UI for polling-backed providers. Worker acknowledgment, not a draft,
 * is the authority for monitoring. No endpoint or writer calls. */
(function(root){'use strict';
 const $=id=>document.getElementById(id);
 const when=t=>Number.isFinite(t)&&t>0?new Date(t).toLocaleString():'not yet';
 const safeCode=e=>typeof e?.code==='string'&&/^[A-Z0-9_]{2,64}$/.test(e.code)?e.code:'UNAVAILABLE';
 function attach({descriptor,context,status,verify,onChange,committed,stageFiles,defaultEnrollment="tracked_and_new",discardFiles=()=>{},fileDirty=()=>false,filePolicy=()=>({known:true,enabled:false}),acceptFiles=()=>{},fileApplying=()=>{}}){
  const policy={...root.CAEUIState.monitorSettingsPolicy(descriptor),projectSources:false};if(!policy.chat||!$('syncSection'))return null;
  let transition=null,state=null,busy=false,generation=0,timer=null,error=null;
  const text=(id,s)=>{if($(id))$(id).textContent=s;},enable=(id,on)=>{if($(id))$(id).disabled=!on;};
  const current=c=>{const v=context();return c.epoch===v.epoch&&c.scope?.accountId===v.scope?.accountId&&c.tab?.id===v.tab?.id&&c.dir===v.dir;};
  const valid=()=>!!context().scope&&context().editable!==false;
  async function call(type,c,extra={}){if(type!=='inspect')await verify();if(!current(c)||type!=='inspect'&&!valid())throw Error('Workspace changed.');const r=await chrome.runtime.sendMessage(root.CAEUIState.archiveRequest('monitor',type,{provider:descriptor.id,account:c.scope.accountId,tabId:c.tab?.id,display:c.scope.display,...extra}));if(!current(c))throw Error('Workspace changed.');if(!r?.ok)throw Object.assign(Error(r?.error||'Monitoring unavailable.'),{code:r?.code,bridgeReason:r?.bridgeReason});if(!r.result||typeof r.result.enabled!=='boolean')throw Error('Invalid monitoring response.');return r.result;}
  const hint=$('syncSection').querySelector('.hint:not(#effectiveMonitoring)');if(hint)hint.textContent='Polling Beta: saved/new conversations, depending on Enrollment. Completed replies only. Vault v3 includes eligible original uploads. Library and Project Sources share this v3 folder.';
  const form=root.CAEUIState.monitoringForm(document,descriptor.id,controls);
  const compact=document.body.dataset.surface==='popup';
  const line=document.createElement('p');line.id='pollingSettingsStatus';line.className='activity-summary';line.setAttribute('role','status');line.setAttribute('aria-live','polite');$('syncApply').before(line);
  const check=$('pollingCheckNow');check.title='Request an immediate inventory check when eligible.';
  const diagnostic=$('pollingDiagnostics');
  const enrollmentView=(v=state)=>root.CAEUIState.monitorEnrollment(v,policy,{bound:!!context().v3Root,defaultEnrollment});
  function dirty(){
   if(!state)return false;
   const checked=$('syncEnabled').checked;
   return checked!==state.enabled||checked&&enrollmentView().configurable&&
    ($('syncEnrollment').value!==(state.enrollment||defaultEnrollment)||$('syncScope').value!==(state.scope||policy.scopes[0]));
  }
  function controls(){
   const c=context(),enrollment=enrollmentView(),bound=!!c.scope&&!!c.v3Root;
   const editable=valid()&&!!state,locked=busy||!!c.blocked;
   root.CAEArchiveViews?.backgroundSettings?.(descriptor.id,c.scope?.accountId,editable&&!locked);
   root.CAEUIState.paintMonitorSettings(document,policy,{editable,busy:locked,enrollmentView:enrollment});
   const f=filePolicy(),changed=dirty()||fileDirty()||form.dirty()||c.restoring;
   const ready=editable&&f.known&&!locked;
   const retry=state?.enabled&&state.alarmArmed===false;
   const activateChat=dirty()&&$('syncEnabled').checked;
   const activateFiles=fileDirty()&&f.enabled;
   form.controls(locked,changed,editable&&f.known,state,f.saved,!!c.restoring);
   enable('syncApply',ready&&(changed||retry&&bound)&&(!activateChat||bound&&enrollment.configurable)&&(!activateFiles||bound));
   text('syncApply',busy?'Applying…':c.restoring?'Apply restored settings':retry&&!changed?'Retry scheduler':!state?.enabled&&$('syncEnabled').checked?'Save and enable':'Apply changes');
   enable('syncPause',editable&&!locked&&(state.enabled||bound&&state.status==='paused'&&enrollment.kind==='current'));
   const pending=transition&&(state?.enabled!==transition.enabled)?transition.label:'';
   text('syncPause',pending||(state?.enabled?'Pause':'Resume'));
   const now=Date.now(),last=Math.max(state?.lastScan||0,Date.parse(state?.monitoring?.last_complete_chat_scan||'')||0);
   enable(check.id,editable&&!locked&&state.enabled&&!state.activeWriter&&state.status!=='running'&&
    !(state.retryAt>now||state.nextAttempt>now||last&&now-last<(state.settleMs||60000)));
   enable(diagnostic.id,valid()&&!locked);
   const model=root.CAEUIState.status.monitor(state,{format:'polling'}),label=root.CAEUIState.status.monitorSummary(model);if(hint&&state?.scanIntervalMs)hint.textContent='Polling Beta: checks normally every '+(state.scanIntervalMs/60000)+' min; earlier recheck for settling replies. '+(state.capabilities?.liveSignals==='network_and_navigation_hints'?'Conversation activity and navigation can request an earlier check; completed replies are verified before saving. ':state.capabilities?.liveSignals==='local_navigation_hints'?'Navigation and chat-list changes can request an earlier check; response completion is detected by polling. ':'')+'Completed replies only. Vault v3 includes eligible original uploads. Library and Project Sources share this v3 folder.';root.CAEUIState.paintMonitor(document,model,c.notice||"");if(state?.originals){const x=state.originals;$('effectiveMonitoring').textContent+=' · Last v3 capture: '+x.verified+' verified, '+x.filtered+' filtered, '+(x.missing+x.unchecked)+' unresolved';}
   if(pending){
    text('syncStatus',pending);text('monitorDetails','Waiting for scheduler confirmation.');
    $('monitorDetails')?.classList.remove('hidden');
   }
   line.textContent=pending||(busy?'Applying settings…':label)+(error?'\n'+error.message+' ['+error.code+']':'');line.classList.toggle('hidden',compact&&!!state&&!error&&!busy&&!(state.enabled&&state.alarmArmed===false)&&!state.lastCode);

  }
  function publish(v,settings){state=v;if(settings&&!context().restoring){$('syncEnabled').checked=v.enabled;const enrollment=enrollmentView(v);root.CAEUIState.paintMonitorEnrollment(document,enrollment,{reset:true});$('syncScope').value=enrollment.scope||policy.scopes[0];}controls();onChange?.(state);}
  function reset(){transition=null;form.reset();generation++;clearTimeout(timer);state=null;error=null;busy=false;fileApplying(false);$('syncEnabled').checked=false;root.CAEUIState.paintMonitorEnrollment(document,enrollmentView(null),{reset:true});controls();onChange?.(state);}
  function schedule(){clearTimeout(timer);if(['monitor','settings'].includes(context().mode))timer=setTimeout(refresh,60000);}
  async function refresh(force=false){
   clearTimeout(timer);
   const c=context();
   if(!c.scope){reset();return;}
   if(busy){schedule();return;}
   const g=++generation,live=()=>g===generation&&current(c);
   try{
    const v=await call('inspect',c);
    if(!live())return;
    const preserve=force!==true&&(dirty()||fileDirty());
    await form.load(c.scope.accountId,filePolicy().monitorOnStart,live,preserve);
    if(!live())return;
    error=null;
    publish(v,!dirty()||force===true);
   }catch(e){
    if(live()){error={message:String(e.message||e),code:safeCode(e),bridgeReason:e.bridgeReason||null};state=null;controls();onChange?.(null);}
   }finally{if(live())schedule();}
  }
  async function command(type,extra={}){
   const c=context();if(!valid()||c.blocked||busy)return;
   const g=++generation,live=()=>g===generation&&current(c);
   transition=type==='scanNow'?null:{enabled:type==='unpause',label:type==='unpause'?'Resuming…':'Pausing…'};
   clearTimeout(timer);busy=true;error=null;controls();
   // One read in flight. Never replay the mutation or infer enablement from a timer.
   const expected=transition,delays=[350,400,650,800,1200,2000];
   let probe,attempt=0,finished=false;
   const validProbe=()=>!finished&&live()&&busy&&transition===expected;
   async function inspect(){
    if(!validProbe())return;
    try{
     const actual=await call('inspect',c);
     if(validProbe()&&actual.enabled===expected.enabled){publish(actual,!dirty());return;}
    }catch{} // Only a verified response can settle the displayed state.
    if(validProbe()&&attempt<delays.length)probe=setTimeout(inspect,delays[attempt++]);
   }
   if(expected)probe=setTimeout(inspect,delays[attempt++]);
   try{
    const v=await call(type,c,extra);
    if(live()){
     publish(v,type!=='scanNow'||!dirty());
     status(type==='scanNow'?'Inventory check requested.':v.enabled?'Monitoring enabled for verified Workspace.':'Monitoring paused.');
     return true;
    }
   }catch(e){
    if(live()){error={message:String(e.message||e),code:safeCode(e),bridgeReason:e.bridgeReason||null};status(error.message);}
   }finally{
    finished=true;clearTimeout(probe);
    if(g===generation){
     transition=null;busy=false;controls();schedule();
     if(type!=='scanNow'&&live()){clearTimeout(timer);timer=setTimeout(refresh,450);}
    }
   }
  }
  const settings=()=>({scope:enrollmentView().configurable?$('syncScope').value:state?.scope||policy.scopes[0],enrollment:enrollmentView().configurable?$('syncEnrollment').value:state?.enrollment||policy.enrollments[0],sources:$('syncEnabled').checked&&policy.projectSources&&$('syncSources').checked});
  for(const id of ['syncEnabled','syncScope','syncEnrollment','syncSources'])$(id)?.addEventListener('change',controls);
  $('discardMonitoring')?.addEventListener('click',()=>{
   if(!state||busy||!valid()||context().blocked||context().restoring)return;
   form.discard();discardFiles();publish(state,true);
  });
  $('syncApply')?.addEventListener('click',async()=>{
   const c=context(),f=filePolicy();
   if(!valid()||!state||busy||c.blocked||!f.known||$('syncApply').disabled)return;
   const g=++generation,live=()=>g===generation&&current(c)&&valid()&&context().v3Root===c.v3Root;
   clearTimeout(timer);busy=true;error=null;fileApplying(true);controls();
   const desired={chat:{enabled:$('syncEnabled').checked,...settings()},library:{enabled:!!f.enabled}};
   try{
    if(dirty()&&desired.chat.enabled||fileDirty()&&desired.library.enabled)await verify();
    if(!live())throw Error('Workspace changed.');
    const options={provider:descriptor.id,account:c.scope.accountId,tabId:c.tab.id,v3Root:c.v3Root,display:c.scope.display,identity:c.identity};
    const m=await form.apply({...options,desired,
     enabledBase:{chat:!!state?.enabled,library:!!(f.saved?.enabled||f.saved?.enableAfter)}},live,f.saved);
    if(!live())return;
    if(!m){status('Cancelled. No monitoring changes applied.');return;}
    if(typeof m.effective?.chat?.enabled!=='boolean'||f.saved&&typeof m.effective?.library?.enabled!=='boolean')
     throw Error('Incomplete monitoring readback. Refresh status.');
    publish(m.effective.chat,m.lanes.chat.state==='effective');
    acceptFiles(m.effective.library,m.lanes.library);
    if(m.status!=='incomplete')await committed?.(m,live);
    if(live())status(root.CAEUIState.monitoringResult(m));
   }catch(e){if(live()){error={message:String(e.message||e),code:safeCode(e)};status(error.message);}}
   finally{if(g===generation){busy=false;fileApplying(false);controls();schedule();if(!live())refresh();}}
  });$('syncPause')?.addEventListener('click',()=>command(state?.enabled?'pause':'unpause'));check.addEventListener('click',()=>command('scanNow'));
  diagnostic.addEventListener('click',async()=>{const c=context();let v=null,e=null;try{v=await call('inspect',c);}catch(x){e={code:safeCode(x),bridgeReason:x.bridgeReason||null};}if(!current(c))return;if(v){error=null;publish(v,!dirty());}const report=root.CAEUIState.monitorDiagnosticReport({provider:descriptor.id,version:chrome.runtime.getManifest().version,format:'polling',raw:v,vaultPermission:c.vault?.permission,commandError:e?.code});if(e?.bridgeReason&&['invalid_tab','ineligible_tab','page_loading','provider_changed','backoff','scripting_unavailable','injection_failed'].includes(e.bridgeReason))report.commandErrorReason=e.bridgeReason;root.CAEUIDiagnosticExport.downloadJSON(descriptor.id,'background-monitor',report);});
  // State changes arrive immediately; read back through the verified Worker API,
  // never paint a different workspace from a storage event payload.
  chrome.storage.onChanged?.addListener((changes,area)=>{const c=context();if(area==='local'&&c.scope&&(Object.keys(changes).includes('cae.background-monitor.v1.working-v3.'+JSON.stringify([descriptor.id,c.scope.accountId]))||Object.hasOwn(changes,root.CAEUIState.VAULT_CHANGED))&&!busy){clearTimeout(timer);timer=setTimeout(refresh,1500);}});
  function stage(saved){
   if(busy||dirty()||fileDirty()||form.dirty()||!state||!valid())return false;
   const chat=saved.chat;
   if(chat){
    $('syncEnabled').checked=!!chat.enabled;
    if(policy.scopes.includes(chat.scope))$('syncScope').value=chat.scope;
    if(policy.enrollments.includes(chat.enrollment))$('syncEnrollment').value=chat.enrollment;
   }
   if(saved.library){
    const start=$('libraryMonitorOnStart');
    start.checked=!!(saved.library.monitorOnStart||saved.library.enabled&&!saved.hasInventory);
    start.dispatchEvent(new Event('change'));
    stageFiles(!!(saved.library.enabled&&saved.hasInventory));
   }
   controls();return true;
  }
  return {refresh,reset,controls,stage,appliedStart:form.appliedStart,draft:form.dirty,enabled:()=>state?.enabled??null,state:()=>state};
 }
 // The two hosts supply only verified context and presentation callbacks.
 function mount({onFiles,onComplete,...host}){
  const {descriptor,context,status}=host;
  let monitor;
  const catalog=root.CAEUICatalogMonitor.attach({descriptor,context,status,onComplete,
   onChange:v=>{onFiles?.(v);monitor?.controls();}});
  monitor=attach({...host,
   discardFiles:()=>catalog?.discard(),fileDirty:()=>catalog?.dirty(),
   filePolicy:()=>catalog?{known:catalog.known(),saved:catalog.state(),enabled:catalog.desired(),
    monitorOnStart:catalog.state()?.monitorOnStart??context().monitorOnStart}:{known:true,enabled:false},
   stageFiles:v=>catalog?.stage(v),acceptFiles:(v,lane)=>catalog?.accept(v,lane),fileApplying:v=>catalog?.setApplying(v)});
  return {monitor,catalogMonitor:catalog};
 }
 root.CAEUIPollingMonitor={attach,mount};
})(globalThis);
