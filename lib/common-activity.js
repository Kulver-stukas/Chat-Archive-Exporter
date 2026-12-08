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
 const supports=p=>!!registry()?.get(p)&&!!profile(p)&&typeof root.ChatArchiveTrashJobs?.inspect==='function'&&(p===registry().legacy.id?typeof root.ChatArchiveManualJobs?.inspect==='function'&&typeof root.ChatArchiveLibraryJobs?.inspect==='function'&&typeof root.ChatArchiveSync?.inspect==='function':typeof root.CAEWorkspaceSnapshot?.cachedInspect==='function'&&root.CAECatalogJobs?.supports?.(p)===true&&typeof root.CAEBackgroundHost?.port(p)?.inspectCached==='function');
 const store=createStore({get:k=>chrome.storage.local.get(k),set:v=>chrome.storage.local.set(v),valid});
 async function inspect(o){
  const p=o?.provider,a=o?.account,epoch=o?.context_epoch,legacy=p===registry()?.legacy.id;
  if(!supports(p)||!valid(p,a)||!Number.isInteger(o.tabId)||!Number.isSafeInteger(epoch)||epoch<0)throw Error('Activity context unavailable.');
  const verify=async()=>{const t=await root.ChatArchiveJobTransport.forProvider(p).verifyTab({tabId:o.tabId,accountId:a,timeout:8000,ensure:false,forceStatus:true});try{if(t.scope?.accountId!==a||!registry().identityFor(p,t.scope))throw Error('Activity workspace changed.');}finally{t.rpc.close();}};
  await verify();
  const results=await Promise.allSettled([
   store.read(p,a),
   Promise.resolve().then(()=>legacy?root.ChatArchiveManualJobs.inspect(a):root.CAEWorkspaceSnapshot.cachedInspect(p,a)),
   Promise.resolve().then(()=>legacy?root.ChatArchiveLibraryJobs.inspect(a,false):root.CAECatalogJobs.inspect(o)),
   Promise.resolve().then(()=>legacy?root.ChatArchiveSync.inspect(a):root.CAEBackgroundHost.port(p).inspectCached(a)),
   root.ChatArchiveTrashJobs.inspect(a,p),
   Promise.resolve().then(()=>legacy?chrome.storage.local.get('cae.background.v2').then(x=>{const r=x['cae.background.v2']?.workspaces?.[a];return r?.account_id===a?r:null;}):null)
  ]);
  await verify();
  const get=i=>results[i].status==='fulfilled'?results[i].value:null;
  const [m,l,s,t]=[get(1),get(2),get(3),get(4)],known=i=>results[i].status==='fulfilled';
  const opts={manualKnown:known(1),libraryKnown:known(2),monitorKnown:known(3),trashKnown:known(4),librarySupported:true,trashSupported:true,trash:t};
  const S=root.CAEStatusContract,model=legacy?S.fromLegacy(m,l,s,opts):S.fromPolling(m,s,{...opts,library:l});
  const current=Object.fromEntries(['manual','library','monitor','trash'].map(k=>{const x=model[k];return [k,{known:x.known,active:k==='monitor'?x.enabled===true:x.job?.active===true,status:k==='monitor'?x.status:x.job?.status||null,requires_action:x.known?x.flags.blocked===true:null,waiting:x.flags.waiting===true}];}));
  const history=merge(p,a,get(0),project(p,a,'manual',m,legacy?'legacy':'snapshot'),project(p,a,'library',l,legacy?'legacy':'catalog'),project(p,a,'chat_monitoring',get(5)||s,legacy?'legacy':'polling'),project(p,a,'trash',t,'common'));
  return {schema:REPORT,provider:p,account_id:a,context_epoch:epoch,exported_at:new Date().toISOString(),history_available:known(0),source_errors:['journal','manual','library','monitor','trash','legacy_history'].filter((_,i)=>!known(i)),retained_limit:LIMIT,current,events:history,note:'Browser-local bounded history. Older native logs and Vault receipts remain in their original stores. Historical events never establish current action requirements.'};
 }
 root.CAECommonActivity=Object.freeze({supports,inspect,record:store.record,project,merge,createStore,key,SCHEMA,REPORT,LIMIT});
 if(typeof module!=='undefined')module.exports=root.CAECommonActivity;
})(globalThis);
