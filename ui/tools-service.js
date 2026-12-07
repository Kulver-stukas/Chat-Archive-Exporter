/* Shared Tools presentation, support reports, and browser-local preference.
 * Existing service handlers remain responsible for authority and confirmation. */
(function(root){'use strict';
 const KEY='cae.tools.developerMode.v1', $=id=>document.getElementById(id);
 const safeCode=c=>typeof c==='string'&&/^(?:WORKSPACE_(?:UNVERIFIED|CHANGED)|AUTH_REQUIRED|API_COOLDOWN|SESSION_TIMEOUT|SESSION_INVALID_RESPONSE|NETWORK_ERROR|INVALID_RESPONSE|INCOMPLETE_CONTENT|INCOMPLETE_INVENTORY|TAB_UNAVAILABLE|BRIDGE_UNAVAILABLE|VAULT_BUSY|VAULT_PERMISSION_REQUIRED|HTTP_[1-5][0-9]{2})$/.test(c)?c:null;
 function apply(enabled){document.body.dataset.developerMode=enabled?'on':'off';if($('developerMode'))$('developerMode').checked=enabled;}
 function attach({descriptor,context,read,status,readCurrent=null,capabilityServices={}}){
  const toggle=$('developerMode');if(!toggle)return;
  apply(false);let changing=false;chrome.storage.local.get(KEY).then(v=>{if(!changing)apply(v[KEY]===true);}).catch(()=>{});
  toggle.addEventListener('change',async()=>{changing=true;const value=toggle.checked;toggle.disabled=true;try{await chrome.storage.local.set({[KEY]:value});apply(value);}catch{apply(!value);status('Developer mode preference could not be saved.');}finally{toggle.disabled=false;changing=false;}});
  chrome.storage.onChanged?.addListener((changes,area)=>{if(area==='local'&&Object.hasOwn(changes,KEY))apply(changes[KEY].newValue===true);});
  const provider=descriptor.id;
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
   if(local.verified){try{const data=await read(local);if(!current()||data?.schema!=='cae.provider-diagnostics.v1'||data.provider!==provider||data.scopeVerified!==true)throw Error('Diagnostic scope unavailable');report.diagnosticsAvailable=true;const events=Array.isArray(data.events)?data.events:[];report.summary={events:events.length,errors:events.filter(e=>e.outcome==='error').length,operations:events.filter(e=>e.kind==='operation').length,http:events.filter(e=>e.kind==='http').length};if(detail)report.providerDiagnostics=data;}catch{if(!current())throw Error('Diagnostic context changed.');report.reason='provider_diagnostics_unavailable';}}
   else report.reason='workspace_unverified';return JSON.stringify(report,null,2)+'\n';
  }
  const download=(text,name)=>{const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='CAE-'+name+'-'+provider+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);};
  const button=(id,fn)=>$(id)?.addEventListener('click',async()=>{const b=$(id);b.disabled=true;try{await fn();}catch{status('Diagnostic report unavailable. Reconnect the provider and retry.');}finally{b.disabled=false;}});
  button('downloadSupportReport',async()=>{download(await collect(false),'support');status('Support report download started.');});
  button('downloadProviderDiagnostics',async()=>{download(await collect(true),'provider-diagnostics');status('Provider diagnostics download started.');});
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
    const url=URL.createObjectURL(result.blob),a=document.createElement('a');a.href=url;a.download='CAE-CSD-'+provider+'-'+(Array.from(title).slice(0,80).join('')||'conversation')+'.zip';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    status('CSD and HTML download started. Attachment metadata only.');
   }catch(e){status('CSD preview not exported: '+String(e?.message||'Unavailable'));}finally{csd.disabled=false;}});
  }
  button('copySupportReport',async()=>{const text=await collect(false);try{await navigator.clipboard.writeText(text);status('Support report copied.');}catch{const area=$('supportReportText');area.value=text;area.classList.remove('hidden');area.focus();area.select();status('Select and copy the support report.');}});
 }
 root.CAEProviderTools=Object.freeze({attach,KEY});
})(globalThis);
