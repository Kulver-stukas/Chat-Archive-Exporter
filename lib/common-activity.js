/* Common scoped diagnostic history. Native controllers own checkpoints and
 * authority; historic events never authorize a mutation or resume work. */
(function(root){'use strict';
 const SCHEMA='cae.archive-event.v1',REPORT='cae.archive-activity.v1',KEY='cae.archive-activity.v1.',LIMIT=160;
 const subs=new Set(['manual','library','chat_monitoring','trash']);
 const formats=new Set(['legacy','snapshot','polling','catalog','common']);
 const operations=new Set(['export','snapshot','configuration','current','selected','resources','migration','download','inventory','archive','incremental','manual','capture','scan','failure','lifecycle','log','move','move_restored','move_local','restore','purge']);
 const statuses=new Set(['saved','recovered','skipped','failed','conflict','deferred','complete','completed','completed_with_warnings','completed_not_saved','cancelled','error','review_required','observed','recorded']);
 const terminal=new Set(['failed','complete','completed','completed_with_warnings','completed_not_saved','cancelled','error','review_required']);
 const codes=new Set(['RESOURCE_DOWNGRADE','VAULT_BUSY','LOCAL_EDIT','BRIDGE_UNAVAILABLE','WAIT_TAB','WAIT_PERMISSION','VAULT_PERMISSION_REQUIRED','VAULT_STALE','WORKSPACE_CHANGED','WORKSPACE_UNVERIFIED','AUTH_REQUIRED','API_COOLDOWN','NETWORK_ERROR','TIMEOUT','INCOMPLETE_CONTENT','INVALID_RESPONSE','RESOURCE_LIMIT','PLACEMENT_UNVERIFIED','LIFECYCLE_REVIEW','UNSUPPORTED_FILENAME','CONFLICT','UNAVAILABLE','DELETE_OBSERVED','TRASH_QUEUED','SELECTION_CHANGED','TRASH_CONFLICT','BINDING_CHANGED','ALARM_NOT_ARMED','CANCELLED']);
 const date=x=>{const n=typeof x==='number'?x:typeof x==='string'?Date.parse(x):NaN;return Number.isFinite(n)&&n>0&&n<8640000000000000?new Date(n).toISOString():null;};
 const code=x=>typeof x==='string'&&(codes.has(x)||/^HTTP_[1-5][0-9]{2}$/.test(x))?x:null;
 const id=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x)?x:null;
 const counts=x=>Object.fromEntries(['saved','skipped','recovered','partial','failed','conflict','deferred','unavailable','total','done'].filter(k=>Number.isSafeInteger(x?.[k])&&x[k]>=0).map(k=>[k,Math.min(x[k],1000000)]));
 const key=(p,a)=>KEY+JSON.stringify([p,a]),list=x=>Array.isArray(x)?x:[];
 function clean(p,a,x){
  if(!x||x.schema!==SCHEMA||x.provider!==p||x.account_id!==a||!subs.has(x.subsystem)||!formats.has(x.origin)||!operations.has(x.operation)||!statuses.has(x.status)||!date(x.at))return null;
  return {schema:SCHEMA,provider:p,account_id:a,at:date(x.at),subsystem:x.subsystem,operation:x.operation,status:x.status,severity:['warning','error'].includes(x.severity)?x.severity:'info',code:code(x.code),operation_id:id(x.operation_id),counts:counts(x.counts),origin:x.origin,requires_action:null,partial_saved:x.partial_saved===true?true:null};
 }
 function project(p,a,sub,raw,origin){
  if(!raw||!subs.has(sub)||!formats.has(origin))return [];
  const rows=[],add=(at,operation,status='recorded',detail={})=>{
   const x=clean(p,a,{schema:SCHEMA,provider:p,account_id:a,at,subsystem:sub,operation,status,severity:detail.level==='error'||['failed','error'].includes(status)?'error':detail.level==='warning'||['conflict','deferred','completed_with_warnings','review_required'].includes(status)?'warning':'info',code:detail.code,operation_id:detail.id,counts:detail.counts,origin,partial_saved:detail.candidateSaved});if(x)rows.push(x);
  };
  const match=x=>!!x&&(!x.provider||x.provider===p)&&(!x.account||x.account===a)&&(!x.account_id||x.account_id===a)&&(!x.accountId||x.accountId===a);
  const logs=entries=>{for(const r of list(entries).slice(-100))add(r?.at,'log','recorded',{level:r?.level,code:r?.code});};
  if(sub==='trash'){
   for(const j of list(raw).slice(-200)){if(!match(j)||j.active!==false||!terminal.has(j.status))continue;add(j.finishedAt||j.finished_at,operations.has(j.action)?j.action:'log',j.status,{id:j.id,code:j.lastCode,counts:{saved:j.saved,failed:j.failed,skipped:j.skipped,total:j.total,done:j.done}});}return rows;
  }
  if(!match(raw))return [];
  if(sub==='manual'){
   logs(raw.logs);
   if(terminal.has(raw.status)&&raw.active!==true)add(raw.finished_at||raw.finishedAt,operations.has(raw.kind)?raw.kind:raw.mode==='migration'?'migration':raw.destination==='download'?'download':'export',raw.status,{id:raw.id,code:raw.lastCode,counts:{...raw.counts,total:raw.total??raw.totalChats,done:raw.cursor??raw.chatsDone}});
  }else if(sub==='library'){
   logs(raw.events);const j=raw.job;if(j&&j.active===false&&terminal.has(j.status))add(j.finished_at,operations.has(j.kind)?j.kind:'inventory',j.status,{id:j.id,code:j.lastCode,counts:{total:j.total_details,done:j.checked}});
  }else if(origin==='legacy')logs(raw.logs);
  else{
   for(const r of list(raw.scanHistory).slice(-24))if(r)add(r.at,'scan','observed',{counts:{total:r.observed}});
   for(const r of list(raw.captureHistory).slice(-24))if(r)add(r.at,'capture',r.status,{code:r.code,candidateSaved:r.candidateSaved});
   for(const r of list(raw.failureHistory).slice(-24))if(r)add(r.at,'failure','deferred',{code:r.code,level:'warning'});
   for(const r of list(raw.deletionHistory).slice(-24))if(r)add(r.at,'lifecycle','observed',{code:r.code});
  }
  return rows;
 }
 const signature=x=>JSON.stringify([x.at,x.subsystem,x.operation,x.operation_id,x.status,x.severity,x.code,x.counts,x.origin,x.partial_saved]);
 function merge(p,a,...lists){const m=new Map();for(const entries of lists)for(const raw of list(entries)){const x=clean(p,a,raw);if(x)m.set(signature(x),x);}return [...m.values()].sort((x,y)=>x.at.localeCompare(y.at)||signature(x).localeCompare(signature(y))).slice(-LIMIT);}
 function createStore({get,set,valid}){
  let serial=Promise.resolve();
  const read=async(p,a)=>{if(!valid(p,a))throw Error('Invalid activity scope.');const k=key(p,a),r=(await get(k))[k];if(r==null)return [];if(r.schema!==REPORT||r.provider!==p||r.account_id!==a||!Array.isArray(r.events))throw Error('Invalid activity history; preserved.');return merge(p,a,r.events);};
  function record(p,a,sub,raw,origin){
   if(!valid(p,a))return Promise.reject(Error('Invalid activity scope.'));
   const rows=project(p,a,sub,raw,origin);if(!rows.length)return Promise.resolve(false);
   const task=serial.catch(()=>{}).then(async()=>{const prior=await read(p,a),events=merge(p,a,prior,rows);if(JSON.stringify(prior)===JSON.stringify(events))return false;await set({[key(p,a)]:{schema:REPORT,provider:p,account_id:a,events}});return true;});serial=task;return task;
  }
  return {read,record};
 }
 const registry=()=>root.ChatArchiveProviders;
 const profile=p=>p===registry()?.legacy.id?root.ChatArchiveStorageProfile:root.CAEProviderStorageProfiles?.[p]?.profile;
 const valid=(p,a)=>!!registry()?.get(p)&&profile(p)?.validAccount(a)===true;
 const working=()=>root.CAEArchiveJobHost?.workingOnly===true;
 const supports=p=>working()?!!registry()?.get(p)&&!!profile(p)&&
  typeof root.ChatArchiveManualJobs?.inspect==='function'&&typeof root.CAEWorkingCatalog?.inspect==='function'&&
  typeof root.CAEBackgroundHost?.port(p)?.inspectCached==='function':!!registry()?.get(p)&&!!profile(p)&&typeof root.ChatArchiveTrashJobs?.inspect==='function'&&(p===registry().legacy.id?typeof root.ChatArchiveManualJobs?.inspect==='function'&&typeof root.ChatArchiveLibraryJobs?.inspect==='function'&&typeof root.ChatArchiveSync?.inspect==='function':typeof root.CAEWorkspaceSnapshot?.cachedInspect==='function'&&root.CAECatalogJobs?.supports?.(p)===true&&typeof root.CAEBackgroundHost?.port(p)?.inspectCached==='function');
 const store=createStore({get:k=>chrome.storage.local.get(k),set:v=>chrome.storage.local.set(v),valid});
 // Read-only diagnostic sources cannot hold the whole report hostage.
 // Late results are discarded; workspace verification is still mandatory.
 function boundedRead(read,ms=6000){
  let timer;
  return Promise.race([Promise.resolve().then(read),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('Diagnostic source timed out.'),{code:'TIMEOUT'})),ms);})]).finally(()=>clearTimeout(timer));
 }
 async function readSources(sources,ms=6000){
  return Promise.all(sources.map(async s=>{
   if(!s.read)return {status:'not_applicable',origin:s.origin,coverage:s.coverage,value:null,code:null};
   try{const value=await boundedRead(s.read,ms);return {status:value==null?'empty':'read',origin:s.origin,coverage:s.coverage,value,code:null};}
   catch(e){return {status:'unavailable',origin:s.origin,coverage:s.coverage,value:null,code:e?.code==='TIMEOUT'?'TIMEOUT':'UNAVAILABLE'};}
  }));
 }
 async function inspect(o){
  const p=o?.provider,a=o?.account,epoch=o?.context_epoch,legacy=p===registry()?.legacy.id;
  if(!supports(p)||!valid(p,a)||!Number.isInteger(o.tabId)||!Number.isSafeInteger(epoch)||epoch<0)throw Error('Activity context unavailable.');
  const verify=async()=>{const t=await root.ChatArchiveJobTransport.forProvider(p).verifyTab({tabId:o.tabId,accountId:a,timeout:8000,ensure:false,forceStatus:true});try{if(t.scope?.accountId!==a||!registry().identityFor(p,t.scope))throw Error('Activity workspace changed.');}finally{t.rpc.close();}};
  await verify();
  // Historical journal entries are evidence only. A parked task must not
  // appear as active in a report or cause a legacy workspace lookup.
  const sources=working()?[
   {name:'journal',origin:'common',coverage:'bounded_projected_events',read:()=>store.read(p,a)},
   {name:'manual',origin:'common',coverage:'current_manual_queue',read:()=>root.ChatArchiveManualJobs.inspect(a,p)},
   {name:'library',origin:'catalog',coverage:'working_catalog',read:()=>root.CAEWorkingCatalog.inspect(o)},
   {name:'monitor',origin:'polling',coverage:'working_chat_monitor',read:()=>root.CAEBackgroundHost.port(p).inspectCached(a)},
   {name:'trash',origin:'common',coverage:'no_background_queue',read:null},
   {name:'legacy_history',origin:'legacy',coverage:'retained_offline',read:null}
  ]:[
   {name:'journal',origin:'common',coverage:'bounded_projected_events',read:()=>store.read(p,a)},
   ...(!legacy?[{name:'exports',origin:'common',coverage:'latest_durable_export_projection',read:()=>root.ChatArchiveManualJobs.inspect(a,p)}]:[]),
   {name:'manual',origin:legacy?'legacy':'snapshot',coverage:legacy?'native_current_job_projection':'latest_snapshot_projection',read:()=>legacy?root.ChatArchiveManualJobs.inspect(a):root.CAEWorkspaceSnapshot.cachedInspect(p,a)},
   {name:'library',origin:legacy?'legacy':'catalog',coverage:legacy?'native_library_job_projection':'metadata_inventory_projection',read:()=>legacy?root.ChatArchiveLibraryJobs.inspect(a,false):root.CAECatalogJobs.inspect(o)},
   {name:'monitor',origin:legacy?'legacy':'polling',coverage:'native_monitor_projection',read:()=>legacy&&!root.CAEBackgroundHost?.port?.(p)?.unified?root.ChatArchiveSync.inspect(a):root.CAEBackgroundHost.port(p).inspectCached(a)},
   {name:'trash',origin:'common',coverage:'retained_job_projection',read:()=>root.ChatArchiveTrashJobs.inspect(a,p)},
   {name:'legacy_history',origin:'legacy',coverage:'legacy_monitor_log_projection',read:legacy?()=>chrome.storage.local.get('cae.background.v2').then(x=>{const r=x['cae.background.v2']?.workspaces?.[a];return r?.account_id===a?r:null;}):null}
  ];
  const results=await readSources(sources);
  await verify();
  const known=i=>['read','empty'].includes(results[i].status),get=i=>known(i)?results[i].value:null;
  const [m,l,s,t]=[get(1),get(2),get(3),get(4)];
  const opts={manualKnown:known(1),libraryKnown:known(2),monitorKnown:known(3),trashKnown:known(4),librarySupported:true,trashSupported:true,trash:t};
  const S=root.CAEStatusContract,model=legacy?S.fromLegacy(m,l,s,opts):S.fromPolling(m,s,{...opts,library:l});
  const current=Object.fromEntries(['manual','library','monitor','trash'].map(k=>{const x=model[k];return [k,{known:x.known,active:x.known?(k==='monitor'?x.enabled===true:x.job?.active===true):null,status:x.known?(k==='monitor'?x.status:x.job?.status||null):null,requires_action:x.known?x.flags.blocked===true:null,waiting:x.known?x.flags.waiting===true:null,vault_relation:x.vaultRelation||null}];}));
  const history=merge(p,a,get(0),project(p,a,'manual',m,working()?'common':legacy?'legacy':'snapshot'),project(p,a,'library',l,working()?'catalog':legacy?'legacy':'catalog'),project(p,a,'chat_monitoring',s?.unified?s:get(5)||s,legacy&&!s?.unified?'legacy':'polling'),project(p,a,'trash',t,'common'));
  const source_coverage=Object.fromEntries(sources.map((s,i)=>{const {value,...meta}=results[i];return [s.name,meta];}));
  return {schema:REPORT,provider:p,account_id:a,context_epoch:epoch,exported_at:new Date().toISOString(),producer:'common_activity',coverage:'bounded_projection_not_native_audit',history_available:known(0),source_errors:sources.filter((_,i)=>results[i].status==='unavailable').map(s=>s.name),source_coverage,retained_limit:LIMIT,current,events:history,note:'Browser-local bounded common summary, not a complete native job audit. Older native logs and Vault receipts remain in their original stores. Historical events never establish current action requirements.'};
 }
 root.CAECommonActivity=Object.freeze({supports,inspect,record:store.record,project,merge,createStore,boundedRead,readSources,key,SCHEMA,REPORT,LIMIT});
 if(typeof module!=='undefined')module.exports=root.CAECommonActivity;
})(globalThis);
