/* Archive command and lifecycle host. Compatibility wires terminate here;
 * providers supply verified reads, never queue ownership or UI routing. */
(function(root){'use strict';
 function create({registry,background,manual,snapshot,library,catalog,trash,store}){
  const legacy=registry.legacy.id;
  const lanes=[background,...[manual,library,snapshot,catalog,trash].filter(Boolean).map(e=>({startup:()=>e.startup?.(),alarm:n=>n===e.ALARM?e.tick?.():undefined,downloadChanged:e.downloadChanged?d=>e.downloadChanged(d):undefined}))];
  const life=root.CAEArchiveJobRuntime.host(lanes);
  function scope(o){const p=registry.get(o?.provider),s=p?.id===legacy?root.ChatArchiveStorageProfile:root.CAEProviderStorageProfiles?.[o?.provider]?.profile;if(!p||!s?.validAccount(o.account))throw Error('Invalid archive job scope.');return p;}
  async function command(kind,action,o){const p=scope(o),old=p.id===legacy;
   if(kind==='monitor'){const arg=old?(['enable'].includes(action)?{...o,accountId:o.account}:o.account):o;const result=await background.command(p.id,action,arg);if(!old&&['enable','scanNow'].includes(action))background.alarm(background.port(p.id).alarm).catch(console.warn);return result;}
   if(kind==='manual'){
    if(!old){if(!['submit','inspect','cancel','resume'].includes(action))throw Error('Manual operation unavailable.');return snapshot[action](o);}
    if(action==='submit')return manual.submit({...o,accountId:o.account});
    if(action==='inspect')return manual.inspect(o.account);
    if(action==='resume')return manual.resume(o.account);
    if(['cancel','retry'].includes(action)){const j=await store.get(o.jobId);if(!j||j.account!==o.account)throw Error('Manual job scope mismatch.');return manual[action](o.jobId);}
   }
   if(kind==='library'){
    if(old){if(action==='inspect')return library.inspect(o.account,o.withCatalog!==false);if(action==='monitor')return library.monitor(o.account,o.enabled===true);if(['stop','resume'].includes(action))return library[action](o.account);if(['start','restore','hydrate','refreshOnce','submitArchive'].includes(action))return library[action]({...o,accountId:o.account});}
    else if(catalog?.supports(p.id)&&['start','inspect','configure','monitor','stop','resume'].includes(action))return catalog[action](o);
   }
   if(kind==='trash'&&trash){
    if(action==='review')return trash.review(p.id,o.account);
    if(action==='reviewRestored')return trash.reviewRestored(p.id,o.account);
    if(action==='reviewLocal')return trash.reviewLocal(p.id,o.account,o.id);
    if(action==='inspect')return trash.inspect(o.account,p.id);
    if(action==='submit')return trash.submitFor(o);
    if(action==='cancel')return trash.cancel(o.account,o.jobId,p.id);
   }
   if(kind==='access'&&action==='ready'&&!old){const m=await background.command(p.id,'accessReady',o),j=await snapshot.accessReady(o),l=await catalog?.accessReady(o);return {monitor:m,job:j,library:l};}
   throw Error('Archive operation unavailable.');
  }
  // Preserve accepted older UI requests while command controllers migrate.
  function compatibility(m,{context,sender,activeTab}){
   const type=m.type,o=m.options||{};if(typeof type!=='string'||!type.startsWith('CAE_'))return null;
   if(type==='CAE_VAULT_ACCESS_READY'&&background.port(o.provider)?.capabilities.monitoring==='polling_beta')return ()=>command('access','ready',o);
   const b={CAE_BACKGROUND_ENABLE:'enable',CAE_BACKGROUND_PAUSE:'pause',CAE_BACKGROUND_STATUS:'inspect',CAE_BACKGROUND_CHECK:'scanNow'}[type];
   if(b&&background.port(o.provider)?.capabilities.monitoring==='polling_beta')return ()=>command('monitor',b,o);
   const s={CAE_SNAPSHOT_SUBMIT:'submit',CAE_SNAPSHOT_STATUS:'inspect',CAE_SNAPSHOT_CANCEL:'cancel',CAE_SNAPSHOT_RESUME:'resume',CAE_SNAPSHOT_CATALOG:'catalog',CAE_SNAPSHOT_REVIEW:'review',CAE_SNAPSHOT_TRASH:'trash',CAE_SNAPSHOT_RESTORE:'restore'}[type];if(s)return ()=>snapshot[s](o);
   const l={CAE_LIBRARY_JOB_START:'start',CAE_LIBRARY_JOB_RESTORE:'restore',CAE_LIBRARY_JOB_LOAD_VAULT:'hydrate',CAE_LIBRARY_JOB_REFRESH_ONCE:'refreshOnce',CAE_LIBRARY_JOB_STATUS:'inspect',CAE_LIBRARY_JOB_STOP:'stop',CAE_LIBRARY_JOB_MONITOR:'monitor',CAE_LIBRARY_JOB_RESUME:'resume',CAE_LIBRARY_JOB_ARCHIVE:'submitArchive'}[type];
   if(l)return ()=>l==='inspect'?library.inspect(m.accountId,m.withCatalog!==false):l==='monitor'?library.monitor(m.accountId,m.enabled===true):['stop','resume'].includes(l)?library[l](m.accountId):library[l](o);
   const a={CAE_MANUAL_QUICK:'quick',CAE_MANUAL_SUBMIT:'submit',CAE_MANUAL_STATUS:'inspect',CAE_MANUAL_CANCEL:'cancel',CAE_MANUAL_RETRY:'retry',CAE_MANUAL_WAKE:'resume'}[type];
   if(a)return async()=>a==='quick'?manual.quick(context==='chat'?sender.tab.id:await activeTab()):a==='submit'?manual.submit(m.options):a==='inspect'?manual.inspect(m.accountId):a==='resume'?manual.resume(m.accountId):manual[a](m.jobId);
   return null;
  }
  return Object.freeze({command,compatibility,...life,resume:scope=>manual.resume(scope)});
 }
 root.CAEArchiveJobs={create};if(typeof module!=='undefined')module.exports={create};
})(globalThis);
