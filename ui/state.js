/* Presentation-only helpers. Frozen export/job engines remain authoritative. */
(function(root){
  'use strict';
  const KEY='cae.ui.preferences.v2';
  const defaults={theme:'auto',autoClosePanel:true,widgetEnabled:false,monitorOnStart:false};
  function preferences(raw){return {theme:['auto','light','dark'].includes(raw?.theme)?raw.theme:'auto',
    autoClosePanel:raw?.autoClosePanel!==false,widgetEnabled:raw?.widgetEnabled===true,monitorOnStart:raw?.monitorOnStart===true};}
  const S=root.CAEStatusContract||(typeof module!=='undefined'&&module.exports?require('../contracts/status.js'):null);
  const {running,needsAttention,userCanceledDownload,humanStatus,indicator}=S;
  const activity=(m,l,s)=>S.fromLegacy(m,l,s).activity;
  const pollingActivity=(m,s)=>S.fromPolling(m,s).activity;
  function paintMonitor(document,m,notice=''){
    const put=(id,value)=>{const e=document.getElementById(id);if(e)e.textContent=value;return e;};
    put('syncStatus',S.monitorSummary(m)+(notice?'\n'+notice:''));
    const details=put('monitorDetails',S.monitorDetails(m));if(details)details.classList.toggle('hidden',!details.textContent);
    put('accessState',S.accessSummary(m));
    const log=put('syncLog',S.logLines(m.logs).join('\n'));if(log)log.classList.toggle('hidden',!log.textContent);
  }
  function paintManual(document,m){
    const summary=document.getElementById('manualSummary'),progress=document.getElementById('progress'),log=document.getElementById('log');
    if(summary)summary.textContent=S.manualSummary(m);
    if(progress){const p=m.job?.progress;progress.max=Math.max(1,p?.total||0);progress.value=p?.done||0;progress.classList.toggle('hidden',!p||!!m.receipt);}
    if(log){log.textContent=S.logLines(m.logs).join('\n');log.classList.toggle('hidden',!log.textContent);log.scrollTop=log.scrollHeight;}
  }
  // One presentation model for both legacy and polling-backed controllers.
  function vaultPresentation({dir=null,candidate=null,permission='unknown',verified=false,repair=false,backgroundGranted=false,surface='panel'}={}){
    const selected=dir||candidate,setup=surface==='popup'&&!dir;
    const labels={granted:'connected',prompt:backgroundGranted?'background connected; confirm here':'confirmation required here',denied:'access denied',no_handle:'not connected',unsupported:'permission check unavailable',error:'permission check unavailable',unknown:'checking access'};
    return {label:selected?'Vault: '+selected.name+' - '+(!verified?'verify workspace first':dir?permission==='granted'&&repair?'background access needs repair':labels[permission]||'checking access':'connect to this workspace'):'Vault not selected',
      reconnectHidden:!setup&&(!verified&&!selected||verified&&!!dir&&permission==='granted'&&!repair),
      reconnectLabel:setup?'Set up Vault':dir?'Reconnect Vault':'Connect Vault',reconnectDisabled:!setup&&!verified,
      reconnectTitle:setup?'Open Vault setup in Settings.':verified?'Connect or restore this selected Vault.':'Verify the provider workspace first.',
      folderLabel:dir?'Vault: '+dir.name+' · '+({granted:'write access available',prompt:'browser confirmation required to write; queued work is retained',denied:'write access denied by the browser',error:'permission check failed',unsupported:'File System Access permission API unavailable'}[permission]||'checking access'):candidate?'A saved Vault is available. Connect it to the verified workspace.':'No directory handle selected. Choose the existing Vault to reconnect it.',
      authorizeLabel:!dir?'Connect Vault':['error','unsupported'].includes(permission)||repair?'Reselect original Vault…':permission==='denied'?'Review Vault access…':'Restore Vault access…'};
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
    $('serviceBack')?.classList.toggle('hidden',!(view==='tools'||surface==='popup'&&['settings','tools','trash'].includes(view)));
  }
  function paintActivity(document,a,unknown=false){
    const icon=document.getElementById('appIcon'),badge=document.getElementById('activityBadge'),label=document.getElementById('overallStatus'),title=unknown?'Monitoring status unavailable':a.label;
    if(icon){icon.src='icons/cae-'+a.icon+'-32.png';icon.alt=title;}
    if(badge){badge.hidden=unknown;badge.textContent=a.code;badge.style.backgroundColor=a.color;badge.title=a.label;}
    if(label)label.textContent=title;
  }
  function paintVault(document,input){const v=vaultPresentation(input),badge=document.getElementById('vaultBadge'),button=document.getElementById('headerReconnect');if(badge)badge.textContent=v.label;if(button){button.classList.toggle('hidden',v.reconnectHidden);button.textContent=v.reconnectLabel;button.disabled=v.reconnectDisabled;button.title=v.reconnectTitle;}return v;}
  function selection(ids,selected){const count=ids.filter(id=>selected.has(id)).length;return {count,checked:ids.length>0&&count===ids.length,mixed:count>0&&count<ids.length};}
  const VAULT_CHANGED="cae.ui.vault-access.v1";
  const invalidateVault=()=>Promise.resolve().then(()=>chrome.storage.local.set({[VAULT_CHANGED]:{at:Date.now()}})).catch(()=>{});
  const api={KEY,VAULT_CHANGED,invalidateVault,defaults,preferences,running,needsAttention,userCanceledDownload,humanStatus,activity,pollingActivity,indicator,selection,vaultPresentation,paintActivity,paintVault,paintMonitor,paintManual,paintNotice,noticeIds,monitorDiagnosticReport,status:S};root.CAEUIState=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
