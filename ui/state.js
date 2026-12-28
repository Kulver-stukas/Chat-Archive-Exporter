/* Presentation-only helpers. Frozen export/job engines remain authoritative. */
(function(root){
  'use strict';
  const KEY='cae.ui.preferences.v2';
  const defaults={theme:'auto',autoClosePanel:true,widgetEnabled:false,monitorOnStart:false};
  function preferences(raw){return {theme:['auto','light','dark'].includes(raw?.theme)?raw.theme:'auto',
    autoClosePanel:raw?.autoClosePanel!==false,widgetEnabled:raw?.widgetEnabled===true,monitorOnStart:raw?.monitorOnStart===true};}
  const S=root.CAEStatusContract||(typeof module!=='undefined'&&module.exports?require('../contracts/status.js'):null);
  const T=root.CAEUIStrings||(typeof module!=='undefined'&&module.exports?require('../contracts/ui-strings.js'):null);
  const {running,needsAttention,userCanceledDownload,humanStatus,indicator}=S;
  const activity=(m,l,s)=>S.fromLegacy(m,l,s).activity;
  const pollingActivity=(m,s)=>S.fromPolling(m,s).activity;
  function monitorSettingsPolicy(descriptor){
    const f=descriptor?.capabilityDeclaration?.features||{},supported=id=>f[id]?.support==='implemented';
    const opts=f['monitor.chats']?.options||{};
    return {chat:supported('monitor.chats'),scopes:opts.scope||[],enrollments:opts.enrollment||[],projectSources:supported('monitor.project_sources'),files:supported('monitor.resources.metadata'),originals:supported('resources.originals')};
  }
  // The binding is authoritative, not the most recently observed checkpoint.
  // Views are pure data; the UI alone paints the placeholder and draft controls.
  function monitorEnrollment(raw,policy,{bound=false,defaultEnrollment='tracked'}={}){
    const relation=raw?.vaultRelation?.state;
    const unavailable=(kind,label,hint)=>({kind,value:'',label:T.t(label),hint:T.t(hint),configurable:false,savedEnabled:raw?.enabled===true,recoverable:kind==='unknown'&&raw?.vaultRelation?.reason==='checkpoint_pin_missing'&&raw?.enabled===false&&bound});
    if(!bound||relation==='unbound')return unavailable('unbound','enrollment_unbound','enrollment_unbound_hint');
    if(relation==='unknown')return unavailable('unknown','enrollment_unknown','enrollment_unknown_hint');
    if(!raw)return unavailable('unknown','enrollment_unknown_status','enrollment_unknown_hint');
    const fresh=relation==='parked'||relation==='none'||!policy.enrollments.includes(raw.enrollment);
    const preferred=relation==='parked'?'tracked':defaultEnrollment;
    return {kind:fresh?'new':'current',value:fresh?(policy.enrollments.includes(preferred)?preferred:policy.enrollments[0]||''):raw.enrollment,
      scope:fresh?policy.scopes[0]:raw.scope||policy.scopes[0],label:null,hint:fresh?T.t(relation==='parked'?'enrollment_parked_hint':'enrollment_new_hint'):'',configurable:true,savedEnabled:raw.enabled===true};
  }
  function paintMonitorEnrollment(document,view,{reset=false}={}){
    const e=document.getElementById('syncEnrollment');if(!e)return;
    let placeholder=Array.from(e.options||[]).find(o=>o.dataset?.caeEnrollmentPlaceholder==='true');
    if(!view.configurable){
      if(!placeholder){placeholder=document.createElement('option');placeholder.dataset.caeEnrollmentPlaceholder='true';placeholder.value='';placeholder.disabled=true;e.prepend(placeholder);}
      placeholder.textContent=view.label;e.value='';
    }else{const changed=e.dataset.checkpointView!==view.kind;placeholder?.remove();if(reset||changed||!e.value)e.value=view.value;}
    e.dataset.checkpointView=view.kind;
    let hint=document.getElementById('monitorEnrollmentHint');
    if(!hint&&view.hint){hint=document.createElement('p');hint.id='monitorEnrollmentHint';hint.className='hint';hint.setAttribute('role','status');e.closest('label')?.after(hint);}
    if(hint){hint.textContent=view.hint;hint.classList.toggle('hidden',!view.hint);}
  }
  function paintMonitorSettings(document,policy,{editable=false,busy=false,enrollmentView=null}={}){
    const get=id=>document.getElementById(id),configurable=enrollmentView?.configurable!==false,set=(id,allowed,reason)=>{const e=get(id);if(!e)return;e.disabled=busy||!editable||!allowed;e.title=allowed?'':reason;};
    if(enrollmentView){const e=get('syncEnrollment'),changed=e?.dataset.checkpointView!==enrollmentView.kind;paintMonitorEnrollment(document,enrollmentView);if(changed&&enrollmentView.configurable&&get('syncScope'))get('syncScope').value=enrollmentView.scope;}
    const choices=(id,values)=>{const e=get(id);if(!e)return;for(const option of e.options||[]){option.disabled=!values.includes(option.value);option.title=option.disabled&&!option.dataset?.caeEnrollmentPlaceholder?'Not implemented for this provider.':'';}if(configurable&&!values.includes(e.value)&&values.length)e.value=values[0];set(id,configurable&&policy.chat&&values.length>1,values.length===1?'Only this option is implemented for the provider.':'No supported options.');};
    set('syncEnabled',policy.chat&&(configurable||enrollmentView?.savedEnabled===true),configurable?'Chat monitoring not implemented.':enrollmentView.label);choices('syncScope',policy.scopes);
    const scope=get('syncScope');
    if(scope?.closest?.('label')?.append&&policy.scopes.length===1&&!get('fixedScopeNote')){
      const note=document.createElement('small');note.id='fixedScopeNote';
      note.textContent='Only this scope is available for this provider.';scope.closest('label').append(note);
    }
    choices('syncEnrollment',policy.enrollments);
    let recovery=get('recoverCheckpoint');
    if(enrollmentView?.recoverable&&!recovery&&get('syncApply')){recovery=document.createElement('button');recovery.type='button';recovery.id='recoverCheckpoint';recovery.textContent=T.t('checkpoint_recover');get('syncApply').before(recovery);}
    if(recovery){recovery.hidden=!enrollmentView?.recoverable;recovery.disabled=busy||!editable||!enrollmentView?.recoverable;}
    const sources=get('syncSources');if(sources&&!policy.projectSources)sources.checked=false;set('syncSources',configurable&&policy.projectSources&&!!get('syncEnabled')?.checked,policy.projectSources?'Enable chat monitoring first.':'Project Sources monitoring not implemented.');
  }
  function fileMonitorSettings(policy,{known=true,bound=false,busy=false,enabled=false,blocked=false}={}){
    return {editable:policy.files&&known&&!busy&&!blocked&&(bound||enabled),onStartEditable:policy.files&&!busy&&!blocked,description:policy.files?'Save the Library and Project Sources inventory to Vault v3. Include originals only when explicitly selected.':'File metadata monitoring not implemented.'};
  }
  function paintFileMonitorSettings(document,policy,options){const m=fileMonitorSettings(policy,options);for(const [id,enabled] of [['libraryMonitor',m.editable],['libraryMonitorOnStart',m.onStartEditable]]){const e=document.getElementById(id);if(e){e.disabled=!enabled;e.title=m.description;if(e.closest?.('label'))e.closest('label').title=m.description;}}return m;}
  function paintMonitor(document,m,notice=''){
    const put=(id,value)=>{const e=document.getElementById(id);if(e)e.textContent=value;return e;};
    put('syncStatus',S.monitorSummary(m)+(notice?'\n'+notice:''));
    const details=put('monitorDetails',S.monitorDetails(m));if(details)details.classList.toggle('hidden',!details.textContent);
    put('accessState',S.accessSummary(m));
    const log=put('syncLog',S.logLines(m.logs).join('\n'));if(log)log.classList.toggle('hidden',!log.textContent);
  }
  function paintManual(document,m){
    const summary=document.getElementById('manualSummary'),progress=document.getElementById('progress'),log=document.getElementById('log');
    if(summary)summary.textContent=S.manualSummary(m)+(m.job?.operationId?'\nOperation ID: '+m.job.operationId:'');
    if(progress){const p=m.job?.progress;progress.max=Math.max(1,p?.total||0);progress.value=p?.done||0;progress.classList.toggle('hidden',!p||!!m.receipt);}
    if(log){log.textContent=S.logLines(m.logs).join('\n');log.classList.toggle('hidden',!log.textContent);log.scrollTop=log.scrollHeight;}
  }
  // One presentation model for both legacy and polling-backed controllers.
  function vaultPresentation({dir=null,candidate=null,permission='unknown',verified=false,repair=false,backgroundGranted=false,surface='panel'}={}){
    const selected=dir||candidate,setup=surface==='popup'&&!dir;
    const labels={granted:'connected',prompt:backgroundGranted?'background connected; confirm here':'confirmation required here',denied:'access denied',no_handle:'not connected',unsupported:'permission check unavailable',error:'permission check unavailable',unknown:'checking access'};
    return {label:selected?'Vault: '+selected.name+' - '+(!verified?'verify workspace first':dir?permission==='granted'&&repair?'background access needs repair':labels[permission]||'checking access':'connect to this workspace'):'Vault not selected',
      reconnectHidden:!setup&&(!verified&&!selected||verified&&!!dir&&permission==='granted'&&!repair),
      reconnectLabel:setup?'Set up Vault':dir?permission==='granted'&&repair?'Repair background access':'Reconnect Vault':'Connect Vault',reconnectDisabled:!setup&&!verified,
      reconnectTitle:setup?'Open Vault setup in Settings.':verified?permission==='granted'&&repair?'The interface has write access; verify and repair background access for this workspace.':'Connect or restore this selected Vault.':'Verify the provider workspace first.',
      folderLabel:dir?'Vault: '+dir.name+' · '+({granted:'write access available',prompt:'browser confirmation required to write; queued work is retained',denied:'write access denied by the browser',error:'permission check failed',unsupported:'File System Access permission API unavailable'}[permission]||'checking access'):candidate?'A saved Vault is available. Connect it to the verified workspace.':'No directory handle selected. Choose the existing Vault to reconnect it.',
      authorizeLabel:!dir?'Connect Vault':permission==='unsupported'?'Reselect original Vault…':permission==='granted'&&repair?'Repair background access…':permission==='error'?'Retry Vault access…':permission==='denied'?'Review Vault access…':'Restore Vault access…'};
  }
  const noticeIds=['messageSelectionStatus','chatArchiveHint','librarySummary','configurationReadStatus','configurationRefreshStatus','restoreHint','trashListStatus','accessState','catalogStamp'];
  function monitorDiagnosticReport({provider,version,format,raw,vaultPermission,commandError}){
    const {events,verifiedMissing,sourceOutcomes,logs,...safe}=raw||{};
    const projected=S.monitor(raw,{format,known:!!raw});
    return {schema:'cae.background-monitor-diagnostics.v1',version,provider,format,exportedAt:new Date().toISOString(),vaultPermission:vaultPermission||'unknown',verified:!!raw,commandError:commandError||null,state:raw?{...safe,eventCount:events?.length||0,verifiedMissingCount:verifiedMissing?.length||0,logs:projected.logs}:null,summary:projected};
  }
  function paintNotice(document,{view,mode,surface,selector=false}={}){
    const $=id=>document.getElementById(id),target=$('sectionNotice');if(!target)return;
    const ids=view==='export'?(mode==='all'?['chatArchiveHint']:mode==='library'?['librarySummary']:selector?['messageSelectionStatus']:[]):view==='configuration'?['configurationReadStatus','configurationRefreshStatus']:view==='settings'?['restoreHint']:view==='trash'?['trashListStatus']:view==='activity'?['accessState']:view==='tools'&&surface!=='popup'?['catalogStamp']:[];
    const messages=ids.map($).filter(n=>n&&!n.classList.contains('hidden')&&n.textContent.trim()).map(n=>n.textContent.trim());
    const signature=JSON.stringify(messages);
    if(target.dataset.signature!==signature){target.dataset.signature=signature;target.replaceChildren();for(const message of messages){const marker=document.createElement('span');marker.className='notice-dot'+(/unavailable|incomplete|failed|error|could not|reconnect|conflict/i.test(message)?' notice-error':'');marker.textContent=' ● ';target.append(marker,document.createTextNode(message));}}
    const status=$('status'),owner=view==='export'?'export/'+mode:view;
    if(status){const primary=status.textContent.trim();status.hidden=!!(status.dataset.owner&&status.dataset.owner!==owner)||!!(status.dataset.error!=='true'&&primary&&messages.some(m=>m===primary||m.endsWith(' · '+primary)));}
    $('serviceBack')?.classList.toggle('hidden',!(view==='tools'||surface==='popup'&&['settings','tools','trash'].includes(view)));
  }
  function paintActivity(document,a,unknown=false){
    const icon=document.getElementById('appIcon'),badge=document.getElementById('activityBadge'),label=document.getElementById('overallStatus'),title=unknown?'Monitoring status unavailable':a.label;
    if(icon){icon.src='icons/cae-'+a.icon+'-32.png';icon.alt=title;}
    if(badge){badge.hidden=unknown;badge.textContent=a.code;badge.style.backgroundColor=a.color;badge.title=a.label;}
    if(label)label.textContent=title;
  }
  function paintVault(document,input){const v=vaultPresentation(input),badge=document.getElementById('vaultBadge'),button=document.getElementById('headerReconnect');if(badge)badge.textContent=v.label;if(button){button.classList.toggle('hidden',v.reconnectHidden);button.textContent=v.reconnectLabel;button.disabled=v.reconnectDisabled;button.title=v.reconnectTitle;}return v;}
  // Selection intent is persistent; eligibility is specific to the chosen
  // destination, format and verified local archive binding.
  function chatDelivery(...args){
    const commands=root.CAEManualCommands||(typeof module!=='undefined'&&module.exports?require('../lib/manual-commands.js'):null);
    return commands.chatDelivery(...args);
  }
  function canDownloadSavedMarkdown(row,localAvailable){
    return !!(row&&(row.localOnly||row.locallyRestored)&&!row.deleted&&!row.purge_pending&&localAvailable);
  }
  function localArchiveNote(row,{vault=false,format='markdown',localAvailable=false}={}){
    if(!(row?.localOnly||row?.locallyRestored)||row.deleted||row.purge_pending)return '';
    if(!localAvailable)return 'Local ZIP unavailable: reconnect or verify the saved Vault copy';
    return vault||format!=='markdown'?'Saved Markdown ZIP available separately':'ZIP: saved Markdown only';
  }
  function selection(ids,selected){const count=ids.filter(id=>selected.has(id)).length;return {count,checked:ids.length>0&&count===ids.length,mixed:count>0&&count<ids.length};}

  // Bulk selections belong to a verified provider/workspace, not a tab,
  // inventory generation, filter, panel document or Current conversation.
  const selectionKinds=Object.freeze(['chats','projects','resources']);
  const emptySelection=()=>Object.fromEntries(selectionKinds.map(k=>[k,new Set()]));
  const selectionKey=identity=>identity&&/^[a-z][a-z0-9_-]{0,63}$/.test(identity.providerId)&&
    typeof identity.accountId==='string'&&identity.accountId.trim()
    ?'cae.ui.selection.v1:'+JSON.stringify([identity.providerId,identity.accountId]):null;
  const cleanIds=value=>Array.isArray(value)?[...new Set(value.filter(id=>typeof id==='string'&&id.trim()))]:[];
  const selectionWrites=new Set();
  async function flushSelections(){while(selectionWrites.size)await Promise.allSettled([...selectionWrites]);await root.ChatArchiveExportSelection?.flushCurrentSelections?.();}
  function createSelectionController(storage=globalThis.chrome?.storage?.session,onError=()=>{}){
    let key=null,generation=0,sets=emptySelection();
    const cache=new Map();
    function suspend(){generation++;key=null;sets=emptySelection();return sets;}
    async function bind(identity){
      const target=selectionKey(identity),g=++generation;key=null;sets=emptySelection();
      if(!target)return null;
      await flushSelections();
      const next=emptySelection();
      await Promise.all(selectionKinds.map(async kind=>{
        const name=target+':'+kind;let ids=cache.get(name)||[];
        if(storage?.get)try{const stored=await storage.get(name);ids=cleanIds(stored?.[name]);cache.set(name,ids);}
        catch{onError('Session selection could not be restored; review the selection.');}
        next[kind]=new Set(ids);
      }));
      if(g!==generation)return null;
      key=target;sets=next;return sets;
    }
    function matches(identity){return !!key&&key===selectionKey(identity);}
    function save(kind,source){
      if(!key||!selectionKinds.includes(kind)||source!==sets[kind])return false;
      const name=key+':'+kind,ids=cleanIds([...source]);cache.set(name,ids);
      if(storage?.set){
        let task;
        try{task=Promise.resolve(storage.set({[name]:ids}));}
        catch{task=Promise.reject(Error('Session selection storage unavailable'));}
        task=task.catch(()=>onError('Selection retained in this panel only; session storage unavailable.')).finally(()=>selectionWrites.delete(task));
        selectionWrites.add(task);
      }
      return true;
    }
    return {bind,suspend,matches,save};
  }
  function selectionCoverage(selected,available,visible=available){
    const known=new Set(available),shown=new Set(visible);
    return {unresolved:[...selected].filter(id=>!known.has(id)),hidden:[...selected].filter(id=>known.has(id)&&!shown.has(id))};
  }
  // Retain selection intent; submit only the verified intersection.
  function verifiedSelection(selected,available){
    const known=new Set(available);
    return [...selected].filter(id=>known.has(id));
  }
  function requireSelected(selected,available,label='items'){
    const missing=selectionCoverage(selected,available).unresolved;
    if(missing.length)throw Error(missing.length+' selected '+label+' not currently verified or eligible. Refresh the inventory, or clear and reselect.');
    return [...selected];
  }

  const VAULT_CHANGED="cae.ui.vault-access.v1";
  const invalidateVault=()=>Promise.resolve().then(()=>chrome.storage.local.set({[VAULT_CHANGED]:{at:Date.now()}})).catch(()=>{});
  // Accepted jobs may continue independently; retaining a panel must retain
  // its initiating view rather than silently navigating to Monitor.
  async function acceptedExport({surface,keepOpen,autoClose,close,windowId}={}){
   if(surface!=='panel'||keepOpen||!autoClose)return 'retained';
   if(typeof close!=='function')return 'close_unavailable';
   try{await close({windowId});return 'closed';}catch{return 'close_failed';}
  }
  function vaultBindingHint({active,repair,chatEnabled,fileEnabled}={}){return active&&!repair?T.t(!chatEnabled&&fileEnabled?'vault_pause_file_monitor':'vault_pause_jobs'):'';}
  // UI orchestration only. The storage port owns the durable cursor and
  // exact receipt decisions. Limit each user-initiated review to a time/page
  // budget; closure or cancellation retains progress.
  async function reviewReceiptBatches(step,{check=()=>{},notify=()=>{},maxPages=24,budgetMs=20000}={}){
    const start=Date.now(),reconciled=[];let r;
    for(let n=0;n<maxPages;n++){
      await check();r=await step();await check();reconciled.push(...r.reconciled);
      notify({...r,reconciled:[...reconciled]});
      if(!r.progress?.more||r.progress.rosterChanged||Date.now()-start>=budgetMs)break;
    }
    return {...r,reconciled};
  }
  function receiptDiagnosticStatus(r){const p=r.progress;return p?T.t('receipt_diagnostic_progress',{scanned:p.scanned,total:p.total,next:T.t(p.more?'receipt_diagnostic_more':'receipt_diagnostic_done')}):'';}
  function receiptReviewStatus(r){
    const p=r.progress||{};return T.t('receipt_review_progress',{repaired:r.reconciled.length,scanned:p.scanned??0,total:p.total??0,next:T.t(p.more?'receipt_review_more':'receipt_review_done')});
  }
  // One draft per mounted surface. The worker reads and commits the scoped
  // policy. Unrelated Interface changes cannot enroll a Library.
  function archiveRequest(kind,action,options){
    return {type:'CAE_ARCHIVE_JOB',kind,action,options};
  }
  // Route job admission through one transport. Only read operations have a deadline.
  async function archiveCommand(kind,action,options){
    const request=archiveRequest(kind,action,options);
    const pending=root.chrome.runtime.sendMessage(request);
    let timer;
    try{
      const response=await (['inspect','hydrate','catalog'].includes(action)
        ?Promise.race([pending,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Archive read timed out.')),12000);})]):pending);
      if(!response?.ok)throw Object.assign(Error(response?.error||'Archive unavailable. Check Monitor before retrying.'),{code:response?.code});
      return response.result;
    }finally{clearTimeout(timer);}
  }
  const ensureTab=tabId=>root.chrome.runtime.sendMessage({type:'CAE_ENSURE_TAB',tabId});
  function monitoringForm(document,provider,changed){
    const el=id=>document.getElementById(id);
    let scope=null,base=null,desiredBase=null,initial=null,draft=null,generation=0;
    const originals=el('catalogOriginals');
    let fileDraft=null;
    originals?.addEventListener('change',()=>{fileDraft=originals.checked;changed();});
    const fields=['sourceHours','libraryMinutes','libraryMonitorOnStart'];
    function reset(){generation++;fileDraft=null;if(originals)originals.checked=false;scope=initial=base=desiredBase=draft=null;}
    function paint(){
      const p=draft||initial;if(!p)return;
      el('sourceHours').value=String(p.sourceHours);
      el('libraryMinutes').value=String(p.libraryMinutes);
      el('libraryMonitorOnStart').checked=p.monitorOnStart;
    }
    async function load(account,fallback,current,preserve=false){
      if(account!==scope){reset();scope=account;}
      const key='cae.monitoring-unit.v1.'+JSON.stringify([provider,account]),g=++generation;
      const row=(await root.chrome.storage.local.get(key))?.[key];
      if(g!==generation||!current()||draft||fileDraft!==null||preserve&&initial)return;
      desiredBase=row?.provider===provider&&row.account===account?row.desired||null:null;
      base=row?.provider===provider&&row.account===account?row.appliedOptions||null:null;
      initial=base||{monitorOnStart:!!fallback,sourceHours:6,libraryMinutes:5};paint();
    }
    for(const field of fields)el(field)?.addEventListener('change',()=>{
      if(initial){
        const p={monitorOnStart:el('libraryMonitorOnStart').checked,sourceHours:Number(el('sourceHours').value),libraryMinutes:Number(el('libraryMinutes').value)};
        draft=Object.keys(p).every(k=>p[k]===initial[k])?null:p;
      }
      changed();
    });
    function controls(busy,dirty,available,chat,library,restoring=false){
      const discard=el('discardMonitoring'),effective=el('effectiveMonitoring');
      if(originals){
        const wanted=!!el('libraryMonitor')?.checked;
        originals.disabled=busy||!available||!initial||!wanted||restoring;
        if(fileDraft===!!library?.originals)fileDraft=null;
        originals.checked=wanted&&(fileDraft??!!library?.originals);
        dirty=dirty||fileDraft!==null;
      }
      const progress=el('catalogProgress');
      if(progress){
        const a=library?.counts;
        progress.textContent=!library?.catalogV3||!library.enabled?'':[
          'Vault v3',library.vaultRelation?.state==='unknown'?'folder changed · pause before switching':library.phase,
          library.originals?(library.limited?'checked only · '+library.allowed:'all eligible'): 'metadata only',
          library.lastCode==='SCOPE_REVIEW'?'Turn originals off, review the scope and re-enable.':library.lastCode,library.alarmArmed===false?'alarm missing':'',
          a?a.coverage+' · '+a.records+' records · '+a.sources+' sources':'',
          a?.eligible!=null?a.verified+'/'+a.eligible+(a.unchanged?' linked previously · ':' verified · ')+a.excluded+' excluded · '+a.failed+' failed · '+a.remaining+' pending':'',
          library.lastScan?new Date(library.lastScan).toLocaleTimeString():''
        ].filter(Boolean).join(' · ');
      }
      if(discard){
        discard.hidden=restoring||!(dirty||draft);
        discard.disabled=busy||!available;
      }
      if(effective){
        const label=x=>!x?'Unknown':x.enableAfter&&!x.enabled?'Pending':x.enabled?'Enabled':'Paused';
        effective.textContent='Saved settings · Chat '+label(chat)+' · Library '+label(library);
      }
      const locked=busy||!available||!initial;
      el('sourceHours').disabled=locked||el('syncSources').disabled||!el('syncSources').checked;
      el('libraryMinutes').disabled=locked||(!el('libraryMonitor').checked&&!el('libraryMonitorOnStart').checked);
      el('libraryMonitorOnStart').disabled=locked;
      el('monitorDraftStatus').textContent=!busy&&(dirty||draft)?'Unsaved changes.':'';
    }
    // All surfaces, including the ChatGPT panel, must use the same review
    // and send only the approval from this particular Apply attempt.
    async function apply(options,current,savedLibrary){
      if(!current()||scope!==options.account||!initial)throw Error('Verify the monitoring workspace first.');
      const sent=draft;
      if(originals&&options.desired?.library){
        options={...options,catalogV3:true,desired:{...options.desired,library:{
          enabled:options.desired.library.enabled,originals:options.desired.library.enabled&&originals.checked===true}}};
      }
      const library=options.desired?.library;
      const payload={...options,desiredBase,...(sent?{optionsDraft:sent,optionsBase:base}:{})};
      delete payload.catalogApproval;
      if(library?.enabled&&library.originals&&
         (!savedLibrary?.enabled||!savedLibrary.originals||savedLibrary.alarmArmed===false)){
        const {account,tabId,v3Root}=options;
        if(!v3Root)throw Error('Connect Vault v3 first.');
        const verify=()=>{
          if(!current()||scope!==account||!initial||draft!==sent||!originals?.checked||!el('libraryMonitor').checked)
            throw Error('Workspace or settings changed. Review again.');
        };
        verify();
        const reply=await root.chrome.runtime.sendMessage(archiveRequest('library','preview',{provider,account,tabId,v3Root}));
        verify();
        const v=reply?.result;
        if(!reply?.ok||typeof v?.token!=='string'||!v.token||typeof v.limited!=='boolean'||
           ![v.eligible,v.excluded,v.total,v.allowed].every(n=>Number.isSafeInteger(n)&&n>=0)||
           v.eligible+v.excluded>v.total||(v.limited&&(!v.allowed||v.eligible>v.allowed)))
          throw Error(reply?.error||'Save the v3 inventory first, then review catalog originals.');
        const detail=v.limited?'Only the saved list of '+v.allowed+' files. New files stay metadata only.':
          'All eligible files, including future files. To restrict downloads, cancel and choose Limit background to checked files in Library.';
        const yes=await root.CAEUIVaultDialog.ask('Confirm background originals',
          v.eligible+' eligible now out of '+v.total+' records · '+v.excluded+' excluded. '+detail,()=>true,'Enable originals');
        if(!yes)return null;
        verify();
        payload.catalogApproval=v.token;
      }
      const r=await root.chrome.runtime.sendMessage(archiveRequest('monitoring','apply',
        payload));
      if(!current())return null;
      const m=r?.result;
      if(!r?.ok||m?.schema!=='cae.monitoring-unit.v1'||!m.lanes?.chat||!m.lanes.library)
        throw Object.assign(Error(r?.error||'Monitoring acknowledgement unavailable.'),{code:r?.code});
      desiredBase=m.desired||null;if(m.lanes.library.state==='effective')fileDraft=null;
      if(sent&&m.status!=='incomplete'){
        if(!Object.keys(sent).every(k=>sent[k]===m.appliedOptions?.[k]))throw Error('Monitoring options unverified.');
        generation++;initial=base=m.appliedOptions;draft=null;paint();
      }
      return m;
    }
    return {load,reset,controls,apply,discard(){generation++;draft=fileDraft=null;paint();},dirty:()=>!!draft||fileDraft!==null,appliedStart:()=>initial?.monitorOnStart};
  }
  function monitoringResult(m){
    const lane=v=>v.state+(v.code?' ('+v.code+')':'');
    return m.status==='complete'?'Monitoring settings applied.':m.status==='pending'?'Monitoring settings accepted; Library baseline pending.':
      'Monitoring update incomplete. Chat: '+lane(m.lanes.chat)+'. Library: '+lane(m.lanes.library)+'. Retry unapplied settings.';
  }
  const api={archiveCommand,ensureTab,archiveRequest,monitoringForm,monitoringResult,vaultBindingHint,reviewReceiptBatches,receiptDiagnosticStatus,receiptReviewStatus,KEY,VAULT_CHANGED,acceptedExport,createSelectionController,flushSelections,selectionCoverage,verifiedSelection,requireSelected,chatDelivery,canDownloadSavedMarkdown,localArchiveNote,invalidateVault,defaults,preferences,running,needsAttention,userCanceledDownload,humanStatus,activity,pollingActivity,indicator,selection,vaultPresentation,paintActivity,paintVault,paintMonitor,paintManual,paintNotice,noticeIds,monitorDiagnosticReport,monitorSettingsPolicy,monitorEnrollment,paintMonitorEnrollment,paintMonitorSettings,fileMonitorSettings,paintFileMonitorSettings,status:S};root.CAEUIState=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
