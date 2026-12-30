/* Shared Tools presentation, support reports, and browser-local preference.
 * Existing service handlers remain responsible for authority and confirmation. */
(function(root){'use strict';
 const KEY='cae.tools.developerMode.v1', $=id=>document.getElementById(id);
 const safeCode=c=>typeof c==='string'&&/^(?:WORKSPACE_(?:UNVERIFIED|CHANGED)|AUTH_REQUIRED|API_COOLDOWN|SESSION_TIMEOUT|SESSION_INVALID_RESPONSE|NETWORK_ERROR|INVALID_RESPONSE|INCOMPLETE_CONTENT|INCOMPLETE_INVENTORY|TAB_UNAVAILABLE|BRIDGE_UNAVAILABLE|VAULT_BUSY|VAULT_PERMISSION_REQUIRED|HTTP_[1-5][0-9]{2})$/.test(c)?c:null;
 function apply(enabled){document.body.dataset.developerMode=enabled?'on':'off';if($('developerMode'))$('developerMode').checked=enabled;}
 // The same envelope/name/transaction projection for every provider surface.
 function filename(provider,name,at=new Date()){const p=/^[a-z][a-z0-9_-]*$/.test(provider)?provider:'unknown';const n=String(name).replace(/^CAE-/i,'').replace(new RegExp('-'+p+'$'),'').replace(/[^a-zA-Z0-9_-]/g,'-');return 'CAE-'+n+'-'+p+'-'+at.toISOString().replace(/[:.]/g,'-')+'.json';}
 function downloadJSON(provider,name,value,{serialized=false}={}){const body=serialized?value:JSON.stringify(value,null,2)+'\n';const url=URL.createObjectURL(new Blob([body],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=filename(provider,name);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
 async function writerTransactions(V,dir,account,{check=()=>{}}={}){check();let report;if(V.inspectTransactionPage){const start=Date.now();for(let n=0;n<24;n++){check();report=await V.inspectTransactionPage(dir,account,{check});if(!report.progress?.more||report.progress.rosterChanged||Date.now()-start>=20000)break;}}else report=await V.inspectTransactions(dir,account,{check});check();const rows=await V.inspectWriterClaims(dir);check();report.writer_claims=V.writerClaimSummary(rows,account);if(V.writerDiagnostics){try{report.writer_diagnostics=await V.writerDiagnostics(dir,account);}catch{report.writer_diagnostics={status:'unavailable'};}check();}if(V.journalStatus)try{report.service_journal=await V.journalStatus(dir,account);}catch{report.service_journal={status:'unavailable'};}check();report.extension_version=chrome.runtime.getManifest().version;return report;}
 function trashCommitted(changes,provider,account){
  if(!account)return false;
  if(provider==='chatgpt'){const ch=changes['cae.background.v2'],before=ch?.oldValue?.workspaces?.[account]?.trash_revision||0,after=ch?.newValue?.workspaces?.[account]?.trash_revision||0;if(after>before)return true;}
  const change=changes['cae.trash-jobs.v1'];if(!change)return false;
  const rows=v=>(Array.isArray(v?.jobs)?v.jobs:[]).filter(j=>(j.provider||'chatgpt')===provider&&(j.account??j.accountId)===account);
  const success=j=>Array.isArray(j.results)?j.results.filter(r=>['saved','deleted','recovered'].includes(r.status)).length:Number(j.saved)||0;
  const before=new Map(rows(change.oldValue).map(j=>[j.id,success(j)]));
  return rows(change.newValue).some(j=>success(j)>(before.get(j.id)||0));
 }
 function diagnosticDeadline(read,ms=30000){
  let timer;return Promise.race([Promise.resolve().then(read),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('Diagnostic read timed out.'),{code:'TIMEOUT'})),ms);})]).finally(()=>clearTimeout(timer));
 }
 async function archiveJobDiagnostics({binding,check=()=>{},send=message=>chrome.runtime.sendMessage(message),download=downloadJSON}){
  const {provider,account,tabId}=binding||{};
  if(!provider||!account||!Number.isInteger(tabId))throw Error('Verify the current Workspace first.');
  check();const reply=await diagnosticDeadline(()=>send({type:'CAE_ARCHIVE_JOB',kind:'diagnostics',action:'inspect',options:{provider,account,tabId}}));check();
  const report=reply?.result;if(!reply?.ok||report?.schema!=='cae.archive-job-diagnostics.v1'||report.provider!==provider||report.account_id!==account)throw Error('Manual job diagnostics unavailable.');
  download(provider,'manual-job-diagnostics',report);return report;
 }
 function bindArchiveJobDiagnostics(button,{binding,check,fail,status=()=>{},download}){
  if(!button)return;let busy=false;button.addEventListener('click',async()=>{if(busy)return;busy=true;button.disabled=true;try{
   const b=binding();await archiveJobDiagnostics({binding:b,check:()=>check(b),download});status('Archive job diagnostics download started.');
  }catch(e){fail(e);}finally{busy=false;button.disabled=false;}});
 }
 function attachHistory({descriptor,context,status}){
  const host=$('manualActivity');if(!host||typeof document.createElement!=='function')return null;
  const provider=descriptor.id,box=document.createElement('details'),heading=document.createElement('summary'),line=document.createElement('p'),actions=document.createElement('div'),refresh=document.createElement('button'),download=document.createElement('button'),rows=document.createElement('pre');
  box.id='commonActivityHistory';heading.textContent='Activity history (common summary)';line.className='hint';actions.className='actions';refresh.className=download.className='small';refresh.type=download.type='button';refresh.textContent='Refresh activity history';download.textContent='Download activity history';rows.className='log';rows.id='commonActivityRows';actions.append(refresh,download);box.append(heading,line,actions,rows);host.append(box);
  let bound=null,report=null,serial=0,busy=false;
  const binding=()=>{const c=context();return c.verified&&Number.isInteger(c.tabId)&&c.accountId?{provider,account:c.accountId,tabId:c.tabId,context_epoch:c.epoch}:null;};
  const equal=(a,b)=>(!a&&!b)||a&&b&&a.account===b.account&&a.tabId===b.tabId&&a.context_epoch===b.context_epoch;
  function sync(){const b=binding();if(!equal(b,bound)){bound=b;serial++;busy=false;report=null;rows.textContent='';line.textContent=b?'Open or refresh to read recorded activity.':'Verify workspace to read history.';}refresh.disabled=!b||busy;download.disabled=!b||busy;}
  async function read(save=false){sync();const b=bound;if(!b||busy)return;const n=++serial;busy=true;refresh.disabled=download.disabled=true;line.textContent='Reading recorded activity…';
   try{const reply=await diagnosticDeadline(()=>chrome.runtime.sendMessage({type:'CAE_ACTIVITY_HISTORY',options:b}));if(n!==serial||!equal(b,binding()))return;const r=reply?.result;if(!reply?.ok||r?.schema!=='cae.archive-activity.v1'||r.provider!==provider||r.account_id!==b.account||r.context_epoch!==b.context_epoch||!Array.isArray(r.events))throw Error('Activity history unavailable.');
    report=r;const state=Object.entries(r.current||{}).map(([k,x])=>k+': '+(!x.known?'unknown':(x.status||'idle')+(x.requires_action?' (attention required)':x.waiting?' (automatic retry)':'')));
    const sources=Object.entries(r.source_coverage||{}).map(([k,x])=>k+': '+x.status+' · '+x.origin+' · '+x.coverage+(x.code?' · '+x.code:''));
    rows.textContent=[...state,'',...sources,'',...r.events.slice().reverse().map(e=>[e.at,e.subsystem,e.operation,e.status,e.code,e.partial_saved?'partial saved':null].filter(Boolean).join(' · '))].join('\n');
    line.textContent=r.events.length+' retained events · '+(r.source_errors?.length?'partial read: '+r.source_errors.join(', '):'sources read')+'. Common summary only; see native diagnostics for details.';
    if(save){const {context_epoch,...packet}=report;downloadJSON(provider,'activity-history',packet);status('Activity history download started.');}
   }catch(e){if(n===serial&&equal(b,binding())){report=null;rows.textContent='';line.textContent=e?.code==='TIMEOUT'?'Activity history timed out. Refresh to retry.':'Activity history unavailable. Reconnect and retry.';}}
   finally{if(n===serial){busy=false;sync();}}
  }
  box.addEventListener('toggle',()=>{if(box.open)read();});refresh.addEventListener('click',()=>read());download.addEventListener('click',()=>read(true));
  chrome.storage.onChanged?.addListener((changes,area)=>{sync();if(area==='local'&&bound&&Object.hasOwn(changes,'cae.archive-activity.v1.'+JSON.stringify([provider,bound.account]))&&report&&!busy)line.textContent='New activity recorded. Refresh to update history.';});
  line.textContent='Verify workspace to read history.';sync();return {sync};
 }
 // A browser download receipt is evidence of admission/delivery, not of
 // inspecting the destination file. Never repeat an uncertain submission.
 async function downloadBlob(blob,name,{api=chrome.downloads}={}){
  const url=URL.createObjectURL(blob);let release=false;
  try{
   if(typeof api?.download!=='function'){
    const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);release=true;return {id:null,state:'unobservable'};
   }
   const id=await api.download({url,filename:name,saveAs:false,conflictAction:'uniquify'});
   let row=null;if(Number.isInteger(id)&&typeof api.search==='function')try{row=(await diagnosticDeadline(()=>api.search({id}),3000))?.find(r=>r.id===id)||null;}catch{}
   const state=root.CAEConversationPackage.downloadObservation(row);
   setTimeout(()=>URL.revokeObjectURL(url),['complete','interrupted'].includes(state)?1000:300000);release=true;
   return {id:Number.isInteger(id)?id:null,state};
  }finally{if(!release)URL.revokeObjectURL(url);}
 }
 function downloadStatus(r,label='Export'){
  const suffix=Number.isInteger(r.id)?' (Chrome download #'+r.id+')':'';
  return label+': '+({complete:'download completed',interrupted:'download interrupted',in_progress:'download accepted; in progress',unobservable:'download requested; completion unverified'}[r.state]||'delivery unverified')+suffix+'.';
 }
 root.CAEUIDiagnosticExport=Object.freeze({filename,downloadJSON,downloadBlob,downloadStatus,writerTransactions,trashCommitted,diagnosticDeadline,archiveJobDiagnostics,bindArchiveJobDiagnostics});

 function attachWorkingVault(...args){
  return root.CAEWorkspaceController.attach(...args);
 }
 function attach({descriptor,context,read,status,selectedChats,onVaultReady,workspace=null,readCurrent=null,capabilityServices={}}){
  const history=attachHistory({descriptor,context,status}),journal=root.CAEUIJournalMaintenance?.attach({descriptor,context,status});
  const provider=descriptor.id;
  const syncWorking=workspace||attachWorkingVault(provider,context,selectedChats,onVaultReady);
  const services={
   sync(){history?.sync();journal?.sync();if(!workspace)syncWorking?.();},
   ready:()=>syncWorking?.ready()===true,
   rootId:()=>syncWorking?.rootId?.()||null,
   save:mode=>syncWorking?.save(mode)
  };
  const toggle=$('developerMode');if(!toggle)return services;
  $('toolsDiagnostics')?.addEventListener('click',event=>{
   if(document.body.dataset.developerMode!=='on'){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  apply(false);let changing=false;chrome.storage.local.get(KEY).then(v=>{if(!changing)apply(v[KEY]===true);}).catch(()=>{});
  toggle.addEventListener('change',async()=>{changing=true;const value=toggle.checked;toggle.disabled=true;try{await chrome.storage.local.set({[KEY]:value});apply(value);}catch{apply(!value);status('Developer mode preference could not be saved.');}finally{toggle.disabled=false;changing=false;}});
  chrome.storage.onChanged?.addListener((changes,area)=>{if(area==='local'&&Object.hasOwn(changes,KEY))apply(changes[KEY].newValue===true);});
  async function collect(detail){const local=context();const report={schema:'cae.support-report.v1',extensionVersion:chrome.runtime.getManifest().version,provider,capabilities:descriptor.capabilities,exportedAt:new Date().toISOString(),workspaceVerified:local.verified===true,online:navigator.onLine!==false,connectionCode:safeCode(local.connectionCode),bridgeConnected:local.connected===true,vaultBound:local.vaultBound===true,vaultPermission:['granted','prompt','denied'].includes(local.permission)?local.permission:'N/A',monitoring:typeof local.monitoring==='boolean'?local.monitoring:null,diagnosticsAvailable:false};
   const current=()=>{const c=context();return c.accountId===local.accountId&&c.epoch===local.epoch&&c.tabId===local.tabId&&c.verified===local.verified;};
   report.capabilityContract={schema:'cae.capability-report.v1',provider,declaration:descriptor.capabilityDeclaration,effective:null,scope_verified:false,query_error:local.verified?'CAPABILITY_QUERY_UNAVAILABLE':'WORKSPACE_UNVERIFIED'};
   if(local.verified&&Number.isInteger(local.tabId)&&root.CAECapabilityRuntime){
    try{
     const reply=await chrome.runtime.sendMessage({type:'CAE_CAPABILITIES',options:{provider,account:local.accountId,tabId:local.tabId,context_epoch:local.epoch}});
     if(!current())throw Error('Capability context changed.');
     const snapshot=reply?.result;
     if(!reply?.ok||snapshot?.context?.account_id!==local.accountId||snapshot.context.context_epoch!==local.epoch)throw Error('Capability snapshot unavailable.');
     report.capabilityContract=root.CAECapabilityRuntime.report(snapshot,descriptor,{bindings:capabilityServices});
    }catch{if(!current())throw Error('Capability context changed.');report.capabilityContract.query_error='CAPABILITY_QUERY_UNAVAILABLE';}
   }
   if(local.verified){try{const data=await read(local);if(!current()||data?.schema!=='cae.provider-diagnostics.v1'||data.provider!==provider||data.scopeVerified!==true)throw Error('Diagnostic scope unavailable');report.diagnosticsAvailable=true;const events=Array.isArray(data.events)?data.events:[];report.summary={events:events.length,errors:events.filter(e=>e.outcome==='error').length,operations:events.filter(e=>e.kind==='operation').length,http:events.filter(e=>e.kind==='http').length};if(detail)report.providerDiagnostics=root.CAEProviderDiagnostics.report(provider,data);}catch{if(!current())throw Error('Diagnostic context changed.');report.reason='provider_diagnostics_unavailable';}}
   else report.reason='workspace_unverified';return JSON.stringify(report,null,2)+'\n';
  }
  const download=(text,name)=>downloadJSON(provider,name,text,{serialized:true});
  const button=(id,fn)=>$(id)?.addEventListener('click',async()=>{const b=$(id);b.disabled=true;try{await fn();}catch{status('Diagnostic report unavailable. Reconnect the provider and retry.');}finally{b.disabled=false;}});
  button('downloadSupportReport',async()=>{download(await collect(false),'support');status('Support report download started.');});
  const developer=async()=>!changing&&(await chrome.storage.local.get(KEY))[KEY]===true&&document.body.dataset.developerMode==='on';
  button('downloadProviderDiagnostics',async()=>{
   if(!await developer())return;
   const text=await collect(true);
   if(!await developer())return;
   download(text,'provider-diagnostics');status('Provider diagnostics download started.');
  });
  const csd=$('downloadCurrentCSD');
  if(csd){
   csd.disabled=typeof readCurrent!=='function'||!root.CAECSDPreview;
   csd.addEventListener('click',async()=>{if(csd.disabled||document.body.dataset.developerMode!=='on')return;csd.disabled=true;try{
    status('Reading the current conversation for CSD preview…');
    const snapshot=await readCurrent();
    if(document.body.dataset.developerMode!=='on')throw Error('Developer mode was disabled.');
    const result=await root.CAECSDPreview.buildPackage(snapshot.chat,{providerId:provider,workspace:snapshot.workspace,workspaceId:snapshot.workspaceId,exportedAt:new Date().toISOString()});
    await snapshot.verify();if(document.body.dataset.developerMode!=='on')throw Error('Developer mode was disabled.');
    const title=String(result.document.title||'conversation').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/[.\s]+$/g,'').trim();
    const receipt=await downloadBlob(result.blob,'CAE-CSD-'+provider+'-'+(Array.from(title).slice(0,80).join('')||'conversation')+'.zip');
    status(downloadStatus(receipt,'CSD and HTML')+' Attachment metadata only.');
   }catch(e){status('CSD preview not exported: '+String(e?.message||'Unavailable'));}finally{csd.disabled=false;}});
  }
  button('copySupportReport',async()=>{const text=await collect(false);try{await navigator.clipboard.writeText(text);status('Support report copied.');}catch{const area=$('supportReportText');area.value=text;area.classList.remove('hidden');area.focus();area.select();status('Select and copy the support report.');}});
  return services;
 }
 root.CAEProviderTools=Object.freeze({attach,KEY});
})(globalThis);
