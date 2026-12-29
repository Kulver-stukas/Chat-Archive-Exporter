// Visible extension page only. Read local state and DOM. No provider calls.
// Use a single synthetic workspace per browser profile.
(async()=>{
 const names=['pickFolder','folderControls','headerReconnect','libraryPickVault','toolsJournal',
  'toolsReconciliation','toolsMaintenance','snapshotFull','deleteTrashSelected','configurationOffline','reviewWriterClaims'];
 const keys=(await chrome.storage.local.getKeys()).filter(k=>k.startsWith('cae.monitoring-unit.v1.'));
 const records=Object.values(await chrome.storage.local.get(keys));
 const safe=(v,list)=>list.includes(v)?v:'unknown';
 const report={buildOK:chrome.runtime.getManifest().version_name.endsWith(' — W-88'),
  retiredControls:names.filter(k=>document.getElementById(k)).length,units:records.length};
 if(records.length===1){
  const r=records[0],lanes=r?.lanes;
  report.apply=safe(r?.status,['applying','complete','incomplete','pending']);
  for(const k of ['chat','library']){
   report[k]=safe(lanes?.[k]?.state,['effective','pending','blocked','change']);
   report[k+'Busy']=lanes?.[k]?.code==='VAULT_BUSY';
  }
 }
 return report;
})()
