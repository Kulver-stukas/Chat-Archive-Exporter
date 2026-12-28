/* Durable, provider-neutral polling engine. Only positively observed revisions
 * are eligible. No absence-based deletion, resource download, or CSD Vault
 * migration. Policy and IO are injected; the worker never sees provider URLs. */
(function(root){'use strict';
 const runtime=root.CAEArchiveJobRuntime||(typeof module!=='undefined'&&module.exports?require('./archive-job-runtime.js'):null);
 const C=()=>root.CAEBackgroundContract,KEY='cae.background-monitor.v1.',MAX_QUEUE=200,INTERVAL=2*60_000,SETTLE=60_000,ALARM_MIN=60_000,ACTIVITY_DEBOUNCE=5000;
 const error=(message,code)=>Object.assign(Error(message),{code});
 const stamp=x=>typeof x==='string'?Date.parse(x):NaN;
 const safeCode=e=>typeof e?.code==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(e.code)?e.code:Number.isInteger(e?.httpStatus)?'HTTP_'+e.httpStatus:'UNAVAILABLE';
 // A protected archive revision is not a transient writer failure. Back off
 // only the identical observation against the identical archived bytes.
 const revisionKey=(item,record)=>JSON.stringify([item.id,stamp(item.updated),item.title,item.projectId,item.archived,record?.sha256||null]);
 const retryKey=(item,r)=>JSON.stringify([item.id,item.updated,item.projectId,item.archived,r?.sha256??null,r?.capture_contract_revision??null]);
 const attemptLimit=1024;
 const orderedConflict=code=>['REVISION_COMPARISON_UNVERIFIED','REVISION_ORDER_UNVERIFIED','BRANCH_INCOMPLETE'].includes(code);
 function changedRecently(item,record,now){return !sameRevision(item,record)&&stamp(item.updated)>now-24*60*60000;}
 function reconcileConflicts(s,records,seen,local){
  const required=root.ChatArchiveProviders?.get(s.provider)?.dialogueCaptureRevision;if(!required)return;
  const resolved=new Set();
  s.captureConflicts=(s.captureConflicts||[]).filter(x=>{const r=records[x.id],item=seen.get(x.id);
   // A different committed, physically verified generation can resolve an
   // earlier comparison/order conflict. Never erase local edits or resource
   // conflicts, or infer resolution from a matching timestamp alone.
   if(orderedConflict(x.code)&&x.captureAttempt===true&&item&&r?.capture_contract_revision===required&&sameRevision(item,r)&&local.get(x.id)==='verified'&&Number.isFinite(x.at)&&stamp(r.saved_at)>x.at&&(!x.priorSha256||r.sha256!==x.priorSha256)){resolved.add(x.id);return false;}return true;
  });
  if(resolved.size)s.contractAttempts=(s.contractAttempts||[]).filter(x=>!resolved.has(x.id));
 }
 const delayFor=n=>[15*60000,60*60000,6*60*60000][Math.min(2,Math.max(0,n-1))];
 function rememberResourceConflict(s,item,record,at,candidateSaved,resourceEvidence){
  const key=revisionKey(item,record),rows=Array.isArray(s.resourceBackoff)?s.resourceBackoff:[],prior=rows.find(x=>x.key===key),attempts=Math.min(3,(prior?.attempts||0)+1);
  s.resourceBackoff=[...rows.filter(x=>x.id!==item.id),{id:item.id,key,attempts,candidateSaved:candidateSaved===true,at,resourceEvidence:resourceEvidence||null,rev123Recheck:true,retryAt:at+delayFor(attempts)}].slice(-MAX_QUEUE);
 }
 const sameRevision=(item,r)=>!!r&&Number.isFinite(stamp(item.updated))&&stamp(r.updated)===stamp(item.updated)&&r.title===item.title&&String(r.project_id||'')===item.projectId&&r.archived===item.archived;
 function plan(items,records,config,now,stats={},local=new Map()){
  Object.assign(stats,{observed:items?.length||0,eligible:0,unchanged:0,unverifiedPlacement:0,unsettled:0,invalidRevision:0,protected:0,outsideEnrollment:0,queued:0,limited:0});
  if(config.dialogue_backend==='vault-v3-fsa'||Object.hasOwn(stats,'verificationPending'))stats.verificationPending=0;
  if(!Array.isArray(items)||items.length>50000)throw error('Inventory unavailable or exceeds limit.','INCOMPLETE_INVENTORY');
  const attempts=new Map((config.contractAttempts||[]).filter(x=>x.retryAt>now).map(x=>[x.id,x]));
  const seen=new Set(),result=[];
  const deferred=new Map((config.selectionRetries||[]).map(x=>[x.id,x]));for(const item of items){
   if(!item||typeof item.id!=='string'||!item.id||item.id.length>200||seen.has(item.id))throw error('Invalid inventory identities.','INCOMPLETE_INVENTORY');seen.add(item.id);
   const r=Object.hasOwn(records,item.id)?records[item.id]:null,t=stamp(item.updated),created=stamp(item.created);
   if(!Number.isFinite(t)){stats.invalidRevision++;continue;}if(t>now-SETTLE){stats.unsettled++;continue;}if(item.projectMembershipKnown!==true||typeof item.archived!=='boolean'||typeof item.title!=='string'||item.title.length>1000||typeof item.projectId!=='string'){stats.unverifiedPlacement++;continue;}
   const priorMismatch=deferred.get(item.id);
   if(priorMismatch?.count>=3&&priorMismatch.key===revisionKey(item,null)){
    stats.selectionDeferred=(stats.selectionDeferred||0)+1;continue;
   }
   if(r&&(r.deleted_observed_at||r.local_restore_at||r.purge_pending||stamp(r.updated)>t)){stats.protected++;continue;}
   if(!r&&!(config.enrollment==='tracked_and_new'&&Number.isFinite(created)&&created>=config.since&&created<=t||config.enrollment==='all')){stats.outsideEnrollment++;continue;}
   const required=root.ChatArchiveProviders?.get(config.provider)?.dialogueCaptureRevision;
   if(r?.index_evidence==='unverified'||local.get(item.id)==='index_changed'){stats.verificationPending=(stats.verificationPending||0)+1;continue;}
   if(['modified','header_unreadable','evidence_mismatch','check_failed'].includes(local.get(item.id))){stats.protected++;continue;}
   if(sameRevision(item,r)&&(!required||r?.capture_contract_revision===required)&&local.get(item.id)!=='missing'&&(local.get(item.id)!=='replace'||(config.captureConflicts||[]).some(x=>x.id===item.id&&x.code==='LOCAL_EDIT'&&x.captureAttempt&&x.at>now-15*60000))){if(r?.index_evidence==='derived'&&local.get(item.id)!=='verified')stats.verificationPending=(stats.verificationPending||0)+1;else stats.unchanged++;continue;}
   if(Array.isArray(config.resourceBackoff)&&config.resourceBackoff.some(x=>x.id===item.id&&x.key===revisionKey(item,r)&&x.retryAt>now)){stats.resourceDeferred=(stats.resourceDeferred||0)+1;continue;}
   if(required&&!['missing','replace'].includes(local.get(item.id))&&attempts.get(item.id)?.key===retryKey(item,r)&&attempts.get(item.id)?.contract===required){stats.contractDeferred=(stats.contractDeferred||0)+1;continue;}
   // Evidence is local to a retry for this exact inventory tuple. Never
   // accept a proof from the list payload or bypass the ordinary filters.
   const proof=config.dialogue_backend==='vault-v3-fsa'&&priorMismatch?.key===revisionKey(item,null)&&
    priorMismatch.reason==='UPDATED'&&priorMismatch.detailProof;
   const confirmed=proof&&stamp(proof.updated)<=now-SETTLE&&priorMismatch.at<=now-SETTLE;
   if(proof&&!confirmed){stats.unsettled++;continue;}
   result.push({...(confirmed?{detailProof:proof}:{}),id:item.id,title:item.title,updated:item.updated,projectId:item.projectId,archived:item.archived,projectMembershipKnown:true,created:typeof item.created==='string'?item.created:null});
  }
  stats.eligible=result.length;stats.queued=Math.min(result.length,MAX_QUEUE);stats.limited=Math.max(0,result.length-MAX_QUEUE);
  const compare=(a,b)=>stamp(b.updated)-stamp(a.updated)||a.id.localeCompare(b.id);
  result.sort(compare);const cursor=config.contractCursor;
  const rotate=rows=>{const start=cursor?rows.findIndex(x=>compare(x,cursor)>0):-1;return start>0?[...rows.slice(start),...rows.slice(0,start)]:rows;};
  const urgent=result.filter(x=>changedRecently(x,records[x.id],now)),maintenance=rotate(result.filter(x=>!changedRecently(x,records[x.id],now)));
  // Three recent changes at most before servicing an old record. Replanning
  // during a nonempty queue must not force a newly edited chat behind it.
  const ordered=[];let streak=config.priorityStreak||0,u=0,m=0;
  while(ordered.length<MAX_QUEUE&&(u<urgent.length||m<maintenance.length)){
   if(u<urgent.length&&(m===maintenance.length||streak<3)){ordered.push(urgent[u++]);streak++;}
   else{ordered.push(maintenance[m++]);streak=0;}
  }
  return ordered.slice(0,MAX_QUEUE);
 }
 // One policy for all polling-backed providers. Earlier due dates remain valid
 // after upgrading; settled candidates retain the full 60-second safety window.
 function scanDue(s){const periodic=!s.nextScan||!s.lastScan?s.nextScan||0:Math.min(s.nextScan,s.lastScan+(s.scanStats?.unsettled>0?SETTLE:s.periodMs||INTERVAL));return s.activityDue==null?periodic:Math.min(periodic,s.activityDue);}
 function workDue(s){return Math.max(s.retryAt||0,s.captureCheckpoint||s.captureAck?0:s.pending.length?Math.min(s.nextCapture||0,scanDue(s)):scanDue(s));}
 function create({id,io,capabilities,now=()=>Date.now()}){
  const namespace=capabilities?.workingVault?'working-v3.':'',ALARM='cae-provider-monitor-v1-'+namespace+id,stops=new Set();
  const key=a=>KEY+namespace+C().identity(id,a),queue=runtime.serial();
  const valid=o=>o?.provider===id&&io.validAccount(o.account)&&Number.isInteger(o.tabId);
  // A stale alarm may arrive before startup. Never resolve a compatibility
  // handle, even if an earlier row was copied into the working namespace.
  const admitted=s=>!capabilities.unified||!root.CAEArchiveJobHost?.workingOnly||
   s?.unified===true&&s.dialogue_backend==='vault-v3-fsa'&&s.typed_binding?.backendId===s.dialogue_backend;
  async function read(account){const k=key(account),v=(await io.get(k))[k];return v?.schema==='cae.background-monitor.v1'&&v.provider===id&&v.account===account&&admitted(v)?v:null;}
  async function save(s){if(!admitted(s))throw error('Review monitor owner.','INVALID_STORAGE_CONTRACT');
   if(s.contractAttempts)s.contractAttempts=s.contractAttempts.filter(x=>x.retryAt>now()).slice(-attemptLimit);await io.set({[key(s.account)]:s});await root.CAECommonActivity?.record(id,s.account,'chat_monitoring',s,'polling').catch(()=>{});}
  async function states(){return Object.entries(await io.get(null)).filter(([k,s])=>s?.schema==='cae.background-monitor.v1'&&s.provider===id&&io.validAccount(s.account)&&k===key(s.account)&&admitted(s)).map(([,s])=>s);}
  async function summary(s){
   let alarmArmed=null;try{alarmArmed=!!await io.getAlarm(ALARM);}catch{}
   const vaultRelation=s&&io.rootRelation?await io.rootRelation(s).catch(()=>({state:'unknown',rootName:null})):undefined;
   return s?{provider:id,vaultRelation,...(s.unified?{unified:true,scope:s.scope,startedAt:s.since,nextAttempt:s.retryAt,
    originals:s.originals||null,activeWriter:s.status==='running',sources:false}:{}),selectionReason:s.selectionReason||null,selectionDeltaMs:s.selectionRetries?.at(-1)?.deltaMs??null,parkedCheckpoints:(s.parked||[]).length,enabled:s.enabled,status:s.enabled&&alarmArmed===false?'waiting':s.status,enrollment:s.enrollment,since:s.since,queue:s.pending.length,lastAttempt:s.lastAttempt||null,lastScan:s.lastScan||null,lastCapture:s.lastCapture||null,trackedChats:s.trackedChats??null,indexedAt:s.indexedAt??null,captureHistory:s.captureHistory||[],localCheck:s.localCheck||null,localEditIds:(s.captureConflicts||[]).filter(x=>x.code==='LOCAL_EDIT').map(x=>x.id),pendingDeletions:(s.deleteEvidence||[]).length,deletionHistory:s.deletionHistory||[],resourceConflicts:(s.resourceBackoff||[]).length,resourceConflictDetails:(s.resourceBackoff||[]).map(({id,attempts,candidateSaved,retryAt,at,resourceEvidence})=>({id,code:'RESOURCE_DOWNGRADE',attempts,candidateSaved,retryAt,at:at||null,resourceEvidence:resourceEvidence||null})),captureConflictDetails:s.captureConflicts||[],resourceActionRequired:(s.resourceBackoff||[]).filter(x=>x.candidateSaved!==true).length,vaultName:s.vaultName||null,activeCaptureConflicts:(s.captureConflicts||[]).length,nextResourceRetry:(s.resourceBackoff||[]).reduce((min,x)=>x.retryAt>now()&&(min===null||x.retryAt<min)?x.retryAt:min,null),nextScan:s.enabled?scanDue(s):null,nextWorkAt:s.enabled?workDue(s):null,scanIntervalMs:s.periodMs||INTERVAL,settleMs:SETTLE,lastScanMs:s.lastScanMs??null,lastCaptureMs:s.lastCaptureMs??null,lastScanLagMs:s.lastScanLagMs??null,scanHistory:s.scanHistory||[],failureHistory:s.failureHistory||[],lastSignal:s.lastSignal||null,signalCount:s.signalCount||0,signalHistory:s.signalHistory||[],retryAt:s.retryAt||null,lastCode:s.enabled&&alarmArmed===false?'ALARM_NOT_ARMED':s.lastCode||null,coverage:s.coverage||null,scanStats:s.scanStats||null,captureProgress:s.captureProgress||null,headIndexProgress:s.headIndexProgress||null,localDrain:s.localDrain||null,counts:s.counts,events:s.events||[],eventBasis:'comparison_with_archived_index',alarmArmed,stage:s.stage||null,access:s.access||null,capabilities}:{provider:id,enabled:false,status:'disabled',queue:0,alarmArmed,scanIntervalMs:INTERVAL,settleMs:SETTLE,capabilities};
  }
  async function inspectCached(account){
   if(!io.validAccount(account))throw Error('Invalid monitor scope.');
   const s=await read(account);
   if(s&&!s.enabled&&s.parked?.length&&io.rootRelation&&(await io.rootRelation(s)).state==='parked'){
    const relations=await Promise.all(s.parked.map(p=>io.rootRelation(p).catch(()=>({state:'unknown'}))));const matches=s.parked.filter((_,i)=>relations[i].state==='current');
    if(matches.length===1)return summary({...matches[0],parked:s.parked});
   }
   return summary(s);
  }
  async function enabledAccounts(){return (await states()).filter(s=>s.enabled).map(s=>s.account);}
  async function enabledCompatibilityAccounts(){return (await states()).filter(s=>s.enabled&&s.dialogue_backend!=='vault-v3-fsa').map(s=>s.account);}
  async function hasEnabled(){return (await enabledAccounts()).length>0;}
  async function canObserveActivity(tabId){
   const enabled=(await states()).filter(s=>s.enabled),bound=enabled.filter(s=>s.tabId===tabId);
   return (bound.length?bound:enabled).some(s=>!s.retryAt||s.retryAt<=now());
  }
  // Scope verification belongs to the common subscription service. Its server
  // cooldown must survive a worker restart just like an inventory failure.
  // When the account is unknown, only a rate limit can conservatively suspend
  // all enabled scopes of this provider; this grants no new scope or write rights.
  async function activityAccessFailure(tabId,failure){
   if(!Number.isInteger(tabId)||tabId<0)return;
   return queue(async()=>{
    const enabled=(await states()).filter(s=>s.enabled),bound=enabled.filter(s=>s.tabId===tabId);
    const rateLimited=failure?.httpStatus===429||failure?.code==='API_COOLDOWN';
    const affected=bound.length?bound:rateLimited?enabled:[];
    const at=now(),retryAt=at+runtime.retryDelay(failure);
    for(const s of affected){
     s.retryAt=Math.max(s.retryAt||0,retryAt);s.lastCode=safeCode(failure);s.status='waiting';
     s.failureHistory=[...(s.failureHistory||[]),{at,stage:'activity_scope',code:s.lastCode,retryAt:s.retryAt}].slice(-24);
     await save(s);
    }
    if(affected.length)await arm();
   });
  }
  // Persisted deadlines own cadence. A repeating minute alarm otherwise keeps
  // its old phase: a two-second inventory makes its second tick two seconds too
  // early, causing a needless third-minute wait. An operation gets a recovery
  // alarm before any long I/O, then replaces only its own watchdog on success.
  const arm=runtime.deadlines({name:ALARM,now,min:ALARM_MIN,io,due:async()=>(await states()).filter(s=>s.enabled).map(workDue)});
  function check(s){if(!s.enabled||stops.has(s.account))throw error('Monitoring paused.','PAUSED');}
  async function enable(o,typedDir=null){if(!valid(o)||!['tracked','tracked_and_new','all'].includes(o.enrollment))throw Error('Invalid monitor settings.');return queue(async()=>{
   await io.verify(o);let old=await read(o.account);
   if(old?.dialogue_backend&&old.dialogue_backend!=='vault-v3-fsa'||typedDir&&(!io.bindTyped||o.development!==true||old&&old.dialogue_backend!=='vault-v3-fsa')||!typedDir&&old?.dialogue_backend==='vault-v3-fsa')throw error('Explicit typed monitor admission required; no backend conversion.','INVALID_STORAGE_CONTRACT');
   // Retain exact root-scoped state in one atomic storage record. Only the
   // selected checkpoint is runnable; parked entries retain their original pins.
   if(!old&&capabilities.unified&&root.CAEArchiveJobHost?.workingOnly&&(await io.get(key(o.account)))[key(o.account)]!=null)
    throw error('Unrecognized checkpoint retained.','INVALID_STORAGE_CONTRACT');
   let parked=old?.parked||[],previous=old;
   if(old&&io.rootRelation){
    const relation=await io.rootRelation(old);
    if(relation.state!=='current'){
     if(old.enabled||relation.state!=='parked')throw error('Original monitor Vault identity cannot be verified.','VAULT_STALE');
     if(parked.some(p=>!admitted(p)))throw error('Unrecognized parked checkpoint.','INVALID_STORAGE_CONTRACT');
     const relations=await Promise.all(parked.map(p=>io.rootRelation(p).catch(()=>({state:'unknown'}))));
     if(relations.some(r=>r.state==='unknown'))throw error('Parked monitor Vault identity cannot be verified.','VAULT_STALE');
     const matches=parked.filter((_,i)=>relations[i].state==='current');
     if(matches.length>1)throw error('Ambiguous monitor checkpoints.','VAULT_STALE');
     old=matches[0]||null;
     const {parked:omit,...checkpoint}=previous;
     parked=[...parked.filter(x=>x!==old),checkpoint];
     if(parked.length>8)throw error('Monitor checkpoint limit reached. Reconnect a previous Vault.','VAULT_BUFFER_PINNED');
    }
   }
   if(o.resumeOnly&&(!old||old.enabled||old.status!=='paused'||old.since!==o.checkpoint||old.enrollment!==o.enrollment))
    throw error('Paused policy changed. Refresh Monitor.','POLICY_CHANGED');
   const typed=typedDir?await io.bindTyped(o,typedDir,old):null;
   const handle=typed?typed.handle:await io.bind(o,old); // exact directory, independent of manual jobs
   if(o.resumeOnly&&handle!==old.handle)throw error('Original paused Vault required.','VAULT_STALE');
   // Applying unchanged settings must not erase a durable queue or reset enrollment.
   if(old?.enabled&&old.handle===handle&&old.enrollment===o.enrollment&&(!o.unified||old.unified&&old.scope===o.scope)){old.tabId=o.tabId;
    if(typed&&old.selectionRetries?.some(x=>x.count>=3)){
     old.selectionRetries=[];old.selectionReason=null;old.nextScan=0;
    }
    await save(old);await arm();return summary(old);}
   if(old?.handle===handle&&old.dialogue_backend==='vault-v3-fsa'&& (old.enrollment!==o.enrollment||o.unified&&old.scope!==o.scope)){
    // Parameter changes fence further admission, then attempt the same
    // local-only settlement as Pause; retained accepted slots keep their pin.
    old.enabled=false;old.status='paused';old.stage=null;await save(old);await drainLocal(old);
   }
   const s={schema:'cae.background-monitor.v1',provider:id,account:o.account,tabId:o.tabId,handle,enabled:true,enrollment:o.enrollment,since:old?.handle===handle?old.since:now(),status:old?.retryAt>now()?'waiting':'queued',stage:'awaiting_scan',pending:[],nextScan:0,retryAt:old?.retryAt>now()?old.retryAt:null,failures:old?.retryAt>now()?old.failures||0:0,lastCode:old?.retryAt>now()?old.lastCode||null:null,counts:old?.handle===handle?old.counts||{}:{},events:old?.handle===handle?old.events||[]:[],lastCapture:old?.handle===handle?old.lastCapture||null:null,lastCaptureMs:old?.handle===handle?old.lastCaptureMs??null:null,scanHistory:old?.handle===handle?old.scanHistory||[]:[],failureHistory:old?.handle===handle?old.failureHistory||[]:[],trackedChats:old?.handle===handle?old.trackedChats??null:null,indexedAt:old?.handle===handle?old.indexedAt??null:null,captureHistory:old?.handle===handle?old.captureHistory||[]:[],resourceBackoff:old?.handle===handle?old.resourceBackoff||[]:[],captureConflicts:old?.handle===handle?old.captureConflicts||[]:[],deleteEvidence:old?.handle===handle?old.deleteEvidence||[]:[],deletionHistory:old?.handle===handle?old.deletionHistory||[]:[],lastSignal:old?.handle===handle?old.lastSignal||null:null,signalCount:old?.handle===handle?old.signalCount||0:0,signalHistory:old?.handle===handle?old.signalHistory||[]:[]};
   if(o.unified&&typed){
    s.unified=true;s.scope=o.scope;s.activeIds=old?.activeIds||[];s.originals=old?.originals||null;
    if(old?.enrollment!==o.enrollment&&o.enrollment==='tracked_and_new')s.since=now();
   }
   if(typed){s.dialogue_backend='vault-v3-fsa';s.typed_binding=typed.pin;}
   if(old?.handle===handle){
    // Preserve durable observations, pending work, and retry evidence on resume.
    for(const field of ['selectionReason','selectionRetries','discardIntent','localCheck','localCheckCursor','captureProgress','scanStats','coverage','contractAttempts','contractCursor','priorityStreak','lastScan','lastScanMs','lastScanLagMs','access','vaultName','nextCapture','currencyRetryRevision','captureCheckpoint','captureAck','localDrain','headIndexProgress'])if(Object.hasOwn(old,field))s[field]=old[field];
    if(old.enrollment===o.enrollment&&(!o.unified||old.scope===o.scope))s.pending=old.pending||[];else if(old.captureCheckpoint)s.pending=[old.captureCheckpoint.item];
   }
   s.parked=parked;
   stops.delete(o.account);try{await save(s);}catch(e){if(old?.handle!==handle)await io.release?.(handle).catch(()=>{});throw e;}
   if(old?.handle&&old.handle!==handle&&!parked.some(x=>x.handle===old.handle))await io.release?.(old.handle).catch(()=>{});
   await arm();return summary(s);
  });}
  // Explicit permission recovery, not Enable: retain enrollment, pending items,
  // settlement, rate-limit cooldowns and Pause. Replace only the same entry.
  async function accessReady(o){if(!valid(o))throw Error('Invalid monitor scope.');await io.verify(o);return queue(async()=>{
   const s=await read(o.account);if(!s?.enabled||stops.has(o.account))return summary(s);
   if(!io.refreshBinding)throw Error('Vault recovery unavailable.');await io.refreshBinding(o,s);if(stops.has(o.account))return summary(s);s.tabId=o.tabId;
   if(io.probeAccess){s.access=await io.probeAccess(s,await io.directory(s),true);if(stops.has(o.account))return summary(s);if(s.access.worker!=='granted'){if(!(s.retryAt>now()&&s.lastCode&&!root.CAEVaultAccess.permissionFailure(s.lastCode)))s.lastCode='VAULT_PERMISSION_REQUIRED';s.status='waiting';await save(s);return summary(s);}}
   if(root.CAEVaultAccess.permissionFailure(s.lastCode)){s.retryAt=null;s.failures=0;s.lastCode=null;s.status='queued';s.stage=s.pending.length?'awaiting_capture':'awaiting_scan';}
   await save(s);await arm();return summary(s);
  });}
  // A persisted last-granted sample is not proof after a Worker restart.
  // Probe without requesting permission, changing the pin, or dropping cooldown.
  async function probeAccess(account){if(!io.validAccount(account))throw Error('Invalid monitor scope.');return queue(async()=>{
   const s=await read(account);if(!s?.enabled||stops.has(account)||!io.probeAccess)return summary(s);
   try{s.access=await io.probeAccess(s,await io.directory(s),false);}catch(e){s.access={checkedAt:new Date(now()).toISOString(),worker:'error',offscreen:'unknown',workerErrorName:e?.name||'Error'};}
   if(s.access?.worker!=='granted'){if(!(s.retryAt>now()&&s.lastCode&&!root.CAEVaultAccess.permissionFailure(s.lastCode)))s.lastCode='VAULT_PERMISSION_REQUIRED';s.status='waiting';s.retryAt=Math.max(s.retryAt||0,now()+ALARM_MIN);}
   await save(s);return summary(s);
  });}
  async function startup(){await queue(async()=>{for(const s of await states()){if(!s.enabled)continue;
    if(capabilities.unified&&!s.unified){s.enabled=false;s.status='paused';s.lastCode='REVIEW_V3_SETTINGS';await save(s);continue;}
    let changed=false;const policyChanged=s.currencyRetryRevision!==1;if(policyChanged){s.currencyRetryRevision=1;if(s.contractAttempts?.length){s.contractAttempts=[];changed=true;}}s.resourceBackoff=(s.resourceBackoff||[]).map(x=>{if(typeof x.candidateSaved==='boolean'&&(x.resourceEvidence||x.rev123Recheck))return x;changed=true;return {...x,candidateSaved:x.candidateSaved===true,retryAt:0,rev123Recheck:true};});if(changed)s.nextScan=0;if(changed||policyChanged)await save(s);}});await arm();for(const account of await enabledAccounts())try{await probeAccess(account);}catch{}await arm();}
  async function inspect(o){if(!valid(o))throw Error('Invalid monitor scope.');await io.verify(o);return inspectCached(o.account);}
  // Called only after the common subscription service has verified the real
  // sender tab and workspace. A hint can request a read, never authorize a
  // capture, weaken enrollment/settlement or assert a lifecycle transition.
  async function activity(o,input){
   if(!valid(o))return {accepted:false,reason:'invalid_scope'};
   if(input?.schema!==C().SCHEMA||input.evidence!=='hint'||input.action!=='activity'||!['workspace','conversation'].includes(input.entity))return {accepted:false,reason:'unsupported_hint'};
   let event;try{event=C().event(input);}catch{return {accepted:false,reason:'invalid_event'};}
   return queue(async()=>{
    const s=await read(o.account);if(!s?.enabled||stops.has(o.account))return {accepted:false,reason:'disabled'};
    const at=now(),advance=event.entity==='conversation'?event.streaming===false&&event.reason!=='request_failed':['route','sidebar','visible'].includes(event.reason);
    const row={at,entity:event.entity,reason:event.reason||'activity',streaming:event.streaming===true};
    if(s.unified&&s.scope==='active'&&event.entity==='conversation'){
     s.activeIds=[...(s.activeIds||[]).filter(x=>x.id!==event.id),{id:event.id,at}].slice(-64);
    }
    s.lastSignal=row;s.signalCount=(s.signalCount||0)+1;s.signalHistory=[...(s.signalHistory||[]),row].slice(-24);s.tabId=o.tabId;
    if(advance){
     const requested=Math.max(at+ACTIVITY_DEBOUNCE,(s.lastScan||0)+SETTLE,s.retryAt||0);
     s.activityDue=s.activityDue==null?requested:Math.min(s.activityDue,requested);
     if(!s.pending.length&&(!s.retryAt||s.retryAt<=at)){s.status='queued';s.stage='awaiting_scan';}
    }
    await save(s);await arm();return {accepted:true,queued:advance,nextWorkAt:workDue(s)};
   });
  }
  function deletionLog(s,code){s.deletionHistory=[...(s.deletionHistory||[]),{at:now(),code}].slice(-24);}
  // The caller has matched an actual successful browser DELETE and verified
  // the exact provider/account twice. Persist only bounded evidence for a
  // previously indexed chat and the exact archived bytes; no raw request.
  async function noteDeletion(o,event){
   if(!io.enqueueTrash||!valid(o)||typeof event?.id!=='string'||!event.id||event.id.length>200||!Number.isFinite(event.at)||event.at>now()||now()-event.at>120000)return false;
   return queue(async()=>{
    const s=await read(o.account);if(!s?.enabled||stops.has(s.account)||s.dialogue_backend==='vault-v3-fsa')return false;
    const dir=await io.directory(s);if(!dir)return false;
    let records;try{records=await io.index(s,dir);}catch{deletionLog(s,'VAULT_UNAVAILABLE');await save(s);return false;}
    const r=Object.hasOwn(records,event.id)?records[event.id]:null;
    if(!r||r.deleted_observed_at||r.local_restore_at||r.purge_pending){deletionLog(s,'UNTRACKED_OR_PROTECTED');await save(s);return false;}
    const row={id:event.id,at:event.at,path:r.path,sha256:r.sha256,bytes:r.bytes,expiresAt:event.at+10*60000};
    s.deleteEvidence=[...(s.deleteEvidence||[]).filter(x=>x.id!==event.id&&x.expiresAt>now()),row].slice(-50);
    s.tabId=o.tabId;deletionLog(s,'DELETE_OBSERVED');const due=Math.max(now()+ACTIVITY_DEBOUNCE,(s.lastScan||0)+SETTLE,s.retryAt||0);
    s.activityDue=s.activityDue==null?due:Math.min(s.activityDue,due);
    await save(s);await arm();return true;
   });
  }
  async function reconcileDeletions(s,dir,records,seen,coverage){
   if(!io.enqueueTrash||s.dialogue_backend==='vault-v3-fsa'||!s.deleteEvidence?.length)return;
   const rows=s.deleteEvidence.slice(),keep=[];
   for(const event of rows){
    if(event.expiresAt<=now()){deletionLog(s,'EVIDENCE_EXPIRED');continue;}
    if(coverage?.activeChats!==true||coverage?.archivedChats!==true||seen.has(event.id)){keep.push(event);continue;}
    const r=Object.hasOwn(records,event.id)?records[event.id]:null;
    if(!r||r.path!==event.path||r.sha256!==event.sha256||r.bytes!==event.bytes||r.deleted_observed_at||r.local_restore_at||r.purge_pending){deletionLog(s,'ARCHIVE_CHANGED');continue;}
    check(s);
    try{
     const result=await io.enqueueTrash(s,dir,event,r);check(s);
     if(result?.id){s.counts.trashQueued=(s.counts.trashQueued||0)+1;deletionLog(s,'TRASH_QUEUED');}
     else deletionLog(s,'ARCHIVE_CHANGED');
    }catch(e){if(e.code==='PAUSED')throw e;keep.push(event);deletionLog(s,'TRASH_ADMISSION_RETRY');}
   }
   s.deleteEvidence=keep;
  }
  async function scanNow(o){if(!valid(o))throw Error('Invalid monitor scope.');await io.verify(o);return queue(async()=>{const s=await read(o.account);if(!s?.enabled)throw error('Enable monitoring first.','MONITOR_DISABLED');if(s.retryAt>now())throw error('Retry delay is active.','RETRY_PENDING');if(s.lastScan&&now()-s.lastScan<SETTLE)throw error('Wait at least one minute between inventory checks.','SCAN_TOO_SOON');s.tabId=o.tabId;s.nextScan=0;s.resourceBackoff=(s.resourceBackoff||[]).map(x=>({...x,retryAt:0}));s.status='queued';s.stage=s.pending.length?'awaiting_capture':'awaiting_scan';await save(s);await arm();return summary(s);});}
  // Deactivation changes only an existing local policy. No provider/tab or
  // Vault authorization is needed to stop admitting work. Enable still verifies.
  async function pause(o){if(o?.provider!==id||!io.validAccount(o.account))throw Error('Invalid monitor scope.');stops.add(o.account);return queue(async()=>{const s=await read(o.account);if(s){s.enabled=false;s.status='paused';s.stage=null;await save(s);await drainLocal(s);}await arm();return summary(s);});}
  // A matching remote revision is not evidence of local file integrity. Rotate
  // across positively observed, settled revisions with a fixed per-scan budget.
  async function checkLocal(s,dir,records,items){
   const local=new Map();if(!io.checkLocal)return local;
   const at=now(),eligible=items.filter(x=>{const r=Object.hasOwn(records,x.id)?records[x.id]:null;return r&&!r.deleted_observed_at&&!r.local_restore_at&&!r.purge_pending&&x.projectMembershipKnown===true&&typeof x.archived==='boolean'&&stamp(x.updated)<=at-SETTLE&&(sameRevision(x,r)||r.index_evidence==='unverified'||r.index_evidence==='derived');}).map(x=>x.id);
   // Locally reconcile typed records even when the current provider list
   // omits them. Omission alone is never a remote lifecycle event.
   if(s.dialogue_backend==='vault-v3-fsa'){
    const observed=new Set(items.map(x=>x.id));
    for(const id of Object.keys(records))if(!observed.has(id))eligible.push(id);
   }
   eligible.sort();
   let start=eligible.findIndex(x=>x>(s.localCheckCursor||''));if(start<0)start=0;
   const ids=[];let budget=0;for(let n=0;n<Math.min(32,eligible.length);n++){const id=eligible[(start+n)%eligible.length],bytes=records[id].bytes;if(Number.isSafeInteger(bytes)&&bytes>=0&&bytes<=(s.dialogue_backend==='vault-v3-fsa'?48:12)*1024*1024){if(ids.length&&budget+bytes>32*1024*1024)break;budget+=bytes;}ids.push(id);}
   const states=await io.checkLocal(s,dir,records,ids,()=>check(s));check(s);
   for(const id of ids){const state=states.get(id)||'unverified';local.set(id,state);
    if(state==='modified'||state==='replace'){const prior=(s.captureConflicts||[]).find(x=>x.id===id&&x.code==='LOCAL_EDIT');if(!prior)s.captureConflicts=[...(s.captureConflicts||[]).filter(x=>x.id!==id),{id,code:'LOCAL_EDIT',at}].slice(-MAX_QUEUE);}
    else if(state==='verified')s.captureConflicts=(s.captureConflicts||[]).filter(x=>x.id!==id||x.code!=='LOCAL_EDIT');
   }
   if(ids.length)s.localCheckCursor=ids.at(-1);
   s.localCheck={at,eligible:eligible.length,checked:states.size,verified:[...local.values()].filter(x=>x==='verified').length,modified:[...local.values()].filter(x=>x==='modified'||x==='replace').length,missing:[...local.values()].filter(x=>x==='missing').length,unverified:[...local.values()].filter(x=>['unverified','header_unreadable','evidence_mismatch','check_failed','index_changed'].includes(x)).length};return local;
  }
  async function discardIntent(s){
   if(!s.discardIntent)return;
   if(!io.discardEmpty||s.captureCheckpoint?.operationId!==s.discardIntent||s.captureAck)
    throw error('Invalid rescan checkpoint.','STAGED_CHECKSUM');
   await io.discardEmpty(s,s.discardIntent);
   delete s.discardIntent;delete s.captureCheckpoint;
   s.pending.shift();s.nextScan=0;await save(s);
  }
  async function captureOne(s,dir,item,records){check(s);
   if(!s.captureCheckpoint&&root.ChatArchiveSyncPolicy&& !await root.ChatArchiveSyncPolicy.captureAllowed(s.provider,s.account,item)){
    check(s);s.pending.shift();await save(s);return;
   }
   check(s);s.status='running';s.stage='capture';if(s.dialogue_backend==='vault-v3-fsa'){if(!io.releaseCapture)throw error('Typed capture acknowledgement unavailable.','INVALID_STORAGE_CONTRACT');if(!s.captureCheckpoint){
    const archive=s.unified?(await root.ChatArchiveExportSelection.archivePolicy(s.provider,s.account,item.id,item.created)).stamp:null;
    check(s);
    s.captureCheckpoint={item,operationId:root.crypto.randomUUID(),accepted:false,...(archive?{archive}:{})};
   }else if(JSON.stringify(s.captureCheckpoint.item)!==JSON.stringify(item))throw error('Accepted capture selection changed.','STAGED_CHECKSUM');}await save(s);const started=now();let result;try{result=await io.capture(s,dir,item,()=>check(s),async operationId=>{check(s);if(s.captureCheckpoint?.operationId!==operationId)throw error("Accepted operation changed.","STAGED_CHECKSUM");s.captureCheckpoint.accepted=true;await save(s);});}catch(e){
    if(s.dialogue_backend==='vault-v3-fsa'){
     if(io.discardEmpty&&e.unstagedOperation&&e.unstagedOperation===s.captureCheckpoint?.operationId){
      check(s);
      const key=revisionKey(item,null),rest=(s.selectionRetries||[]).filter(x=>x.id!==item.id);
      const previous=s.selectionRetries?.find(x=>x.key===key);
      const count=(previous?.count||0)+1;
      s.selectionReason=e.selectionReason;
      s.selectionRetries=[...rest,{id:item.id,key,count,reason:e.selectionReason,at:now(),
       ...(e.selectionReason==='UPDATED'?{deltaMs:e.deltaMs??null,detailProof:stamp(e.detailProof?.updated)<=now()?e.detailProof:item.detailProof||null}:{})}].slice(-MAX_QUEUE);
      s.discardIntent=e.unstagedOperation;
      await save(s);
      await discardIntent(s);
      s.stage=count>=3?'selection_review':'refresh_inventory';
     }
     throw e;
    }
    if(![403,404,410].includes(e.httpStatus)&&!['INCOMPLETE_CONTENT','INVALID_RESPONSE','RESOURCE_LIMIT','LOCAL_EDIT','RESOURCE_DOWNGRADE','PLACEMENT_UNVERIFIED','LIFECYCLE_REVIEW','UNSUPPORTED_FILENAME'].includes(e.code))throw e;result={status:e.code==='LOCAL_EDIT'?'conflict':'deferred',code:safeCode(e)};}check(s);await settleCapture(s,item,records,result,started);}
  async function settleCapture(s,item,records,result,started){
   if(s.selectionRetries){
    s.selectionRetries=s.selectionRetries.filter(x=>x.id!==item.id);
    s.selectionReason=s.selectionRetries.at(-1)?.reason||null;
   }
   if(s.dialogue_backend==='vault-v3-fsa'){if(result?.monitorAck?.operationId!==s.captureCheckpoint.operationId||!['saved','skipped','recovered'].includes(result.status))throw error('Typed capture not acknowledged.','DIALOGUE_ACK_FAILED');if(result.originals)s.originals={...result.originals,filtered:result.filtered||0,at:now()};
    s.captureAck=result.monitorAck;delete s.captureCheckpoint;}s.pending.shift();const required=root.ChatArchiveProviders?.get(s.provider)?.dialogueCaptureRevision;if(required&&(!['saved','recovered'].includes(result?.status)||result?.partial===true)){s.contractAttempts=(s.contractAttempts||[]).filter(x=>x.id!==item.id);s.contractAttempts.push({id:item.id,at:now(),key:retryKey(item,Object.hasOwn(records,item.id)?records[item.id]:null),contract:required,retryAt:now()+(['REVISION_COMPARISON_UNVERIFIED','REVISION_ORDER_UNVERIFIED','BRANCH_INCOMPLETE'].includes(result?.code)?6*60*60000:15*60000)});}s.contractCursor={id:item.id,updated:item.updated};s.priorityStreak=changedRecently(item,records[item.id],s.lastAttempt||now())?Math.min(3,(s.priorityStreak||0)+1):0;const status=['saved','skipped','recovered','conflict','deferred','failed'].includes(result?.status)?result.status:'failed';s.counts[status]=(s.counts[status]||0)+1;s.lastCode=result?.code||null;s.lastCapture=now();if(status==='conflict'&&s.lastCode!=='RESOURCE_DOWNGRADE'){s.captureConflicts=[...(s.captureConflicts||[]).filter(x=>x.id!==item.id),{id:item.id,code:s.lastCode||'CONFLICT',at:s.lastCapture,captureAttempt:true,priorSha256:records[item.id]?.sha256||null}].slice(-MAX_QUEUE);}else if(['saved','recovered'].includes(status)||status==='skipped'&&s.lastCode==='VERIFIED_CURRENT')s.captureConflicts=(s.captureConflicts||[]).filter(x=>x.id!==item.id);if(s.lastCode==='RESOURCE_DOWNGRADE')rememberResourceConflict(s,item,Object.hasOwn(records,item.id)?records[item.id]:null,s.lastCapture,result?.candidateSaved,result?.resourceEvidence);else if(['saved','recovered'].includes(status)||status==='skipped'&&s.lastCode==='VERIFIED_CURRENT'&&result?.partial!==true)s.resourceBackoff=(s.resourceBackoff||[]).filter(x=>x.id!==item.id);s.lastCaptureMs=Math.max(0,s.lastCapture-started);s.captureHistory=[...(s.captureHistory||[]),{at:s.lastCapture,id:item.id,status,code:s.lastCode,...(item.detailProof?{confirmedDeltaMs:stamp(item.detailProof.updated)-stamp(item.updated)}:{}),...(result?.resourceEvidence?{resourceEvidence:result.resourceEvidence}:{}),...(result?.candidateSaved===true?{candidateSaved:true}:{})}].slice(-24);s.nextCapture=s.lastCapture+ALARM_MIN;s.status=s.enabled?(s.pending.length?'queued':'idle'):'paused';s.stage=s.enabled&&s.pending.length?'awaiting_capture':null;await save(s);if(s.captureAck){await io.releaseCapture(s,s.captureAck);delete s.captureAck;await save(s);}}
  async function drainLocal(s){
   await discardIntent(s);
   if(s.dialogue_backend!=='vault-v3-fsa'||!s.captureCheckpoint&&!s.captureAck)return;
   const result=await runtime.localDrain({now,run:async({check,complete})=>{
    if(s.captureAck){check();await io.releaseCapture(s,s.captureAck);delete s.captureAck;await save(s);complete();return 'complete';}
    if(!io.drainCapture||!s.pending.length||JSON.stringify(s.pending[0])!==JSON.stringify(s.captureCheckpoint?.item))throw error('Accepted monitor selection changed.','STAGED_CHECKSUM');
    check();const dir=await io.directory(s);if(!dir)throw error('Original Vault unavailable.','VAULT_PERMISSION_REQUIRED');
    const item=s.captureCheckpoint.item,started=now(),out=await io.drainCapture(s,dir,item,check);
    if(out?.status==='retained')return 'retained';
    // The receipt is authoritative after a physical commit even if the
    // cooperative deadline elapsed during the write. Finish its local ack.
    await settleCapture(s,item,Object.create(null),out,started);complete();return 'complete';
   }});
   s.localDrain=result;s.status='paused';s.stage=null;await save(s);
  }
  async function step(s){
   await discardIntent(s);
   check(s);s.status='running';s.stage='vault_access';await save(s);const dir=await io.directory(s);check(s);if(!dir)throw error('Original Vault unavailable.','VAULT_PERMISSION_REQUIRED');s.vaultName=typeof dir.name==='string'?dir.name.slice(0,200):s.vaultName||null;
   if(io.probeAccess){s.access=await io.probeAccess(s,dir,false);await save(s);check(s);
    if(s.unified&&s.access.worker!=='granted')throw error('Reconnect Vault v3.','VAULT_PERMISSION_REQUIRED');
   }
   if(s.captureAck){await io.releaseCapture(s,s.captureAck);delete s.captureAck;await save(s);}
   if(s.captureCheckpoint){if(s.dialogue_backend!=='vault-v3-fsa'||!s.pending.length||JSON.stringify(s.pending[0])!==JSON.stringify(s.captureCheckpoint.item))throw error('Accepted monitor capture changed.','STAGED_CHECKSUM');await captureOne(s,dir,s.captureCheckpoint.item,Object.create(null));return;}
   // A pending typed capture needs only its selected canonical record.
   // Do not reread the complete derived catalog on every capture wake.
   if(s.dialogue_backend==='vault-v3-fsa'&&io.indexRecord&&scanDue(s)>now()&&s.pending.length&&(!s.nextCapture||s.nextCapture<=now())){
    const records=await io.indexRecord(s,dir,s.pending[0].id,()=>check(s));check(s);await captureOne(s,dir,s.pending[0],records);return;
   }
   const records=await io.index(s,dir,()=>check(s),{verifyInventory:scanDue(s)<=now()});check(s);
   if(s.dialogue_backend==='vault-v3-fsa')s.headIndexProgress={state:'ready',indexed:Object.keys(records).length,evidence:'derived_only'};
   s.trackedChats=Object.keys(records).length;s.indexedAt=now();const requiredContract=root.ChatArchiveProviders?.get(s.provider)?.dialogueCaptureRevision;if(requiredContract){const rows=Object.values(records).filter(r=>r&&!r.deleted_observed_at&&!r.local_restore_at&&!r.purge_pending),current=rows.filter(r=>r.capture_contract_revision===requiredContract).length;s.captureProgress={indexed:rows.length,contractCurrent:current,contractPending:rows.length-current,at:s.indexedAt};}const protectedRecord=x=>{const r=Object.hasOwn(records,x.id)?records[x.id]:null;return !!(r?.deleted_observed_at||r?.local_restore_at||r?.purge_pending);};s.captureConflicts=(s.captureConflicts||[]).filter(x=>!protectedRecord(x));s.resourceBackoff=(s.resourceBackoff||[]).filter(x=>!protectedRecord(x));
   if(scanDue(s)<=now()){s.stage='inventory';const due=scanDue(s);await save(s);const started=now();const observed=await io.inventory(s);check(s);s.tabId=observed.tabId;s.coverage=observed.coverage||null;
    s.scanStats={};const seen=new Map(observed.items.map(x=>[x.id,x]));s.resourceBackoff=(s.resourceBackoff||[]).filter(x=>!seen.has(x.id)||x.key===revisionKey(seen.get(x.id),Object.hasOwn(records,x.id)?records[x.id]:null));plan(observed.items,records,s,now());const local=await checkLocal(s,dir,records,observed.items);reconcileConflicts(s,records,seen,local);s.pending=plan(observed.items,records,s,now(),s.scanStats,local);if(s.dialogue_backend==='vault-v3-fsa'&&s.captureProgress){s.captureProgress.contractCurrent=s.scanStats.unchanged;s.captureProgress.contractPending=Math.max(0,s.captureProgress.indexed-s.scanStats.unchanged);}await reconcileDeletions(s,dir,records,seen,s.coverage);s.lastScan=now();s.lastScanMs=Math.max(0,s.lastScan-started);s.lastScanLagMs=due>0?Math.max(0,started-due):null;s.periodMs=root.ChatArchiveSyncPolicy?(await root.ChatArchiveSyncPolicy.cadence(s.provider,s.account)).chatsMs:INTERVAL;s.nextScan=s.lastScan+(s.scanStats.unsettled>0?SETTLE:s.periodMs);s.activityDue=null;s.scanHistory=[...(s.scanHistory||[]),{at:s.lastScan,scheduledAt:due||null,durationMs:s.lastScanMs,lagMs:s.lastScanLagMs,observed:s.scanStats.observed,eligible:s.scanStats.eligible,unsettled:s.scanStats.unsettled}].slice(-24);s.status=s.pending.length?'queued':'idle';s.stage=s.pending.length?'awaiting_capture':null;s.lastCode=null;
    const prior=new Map(Object.entries(records).map(([k,r])=>[k,{...r,projectId:r.project_id||'',projectMembershipKnown:true}]));
    s.events=C().changes(prior,observed.items,now()).slice(-40);await save(s);
   }
   if(!s.pending.length){
    const deferred=s.scanStats?.selectionDeferred;
    s.status=deferred?'waiting':'idle';s.stage=deferred?'selection_review':null;
    if(deferred)s.lastCode='SELECTION_CHANGED';
   }
   if(s.pending.length&&(!s.nextCapture||s.nextCapture<=now()))await captureOne(s,dir,s.pending[0],records);
  }
  const {tick}=runtime.monitorController({
   load:states,eligible:s=>s.enabled&&(!capabilities.unified||s.unified),deadline:workDue,order:(a,b)=>(a.lastAttempt||0)-(b.lastAttempt||0),now,
   limit:1,busy:()=>arm(true),settle:()=>arm(),
   async run(next){await queue(async()=>{const s=await read(next.account);if(!s?.enabled||stops.has(s.account)||workDue(s)>now())return;s.lastAttempt=now();await save(s);await arm(true);try{await step(s);s.retryAt=null;s.failures=0;await save(s);}catch(e){if(e.code==='PAUSED')return;
   if(e.code==='V3_INDEX_BUILDING'){s.headIndexProgress={state:'building',...e.progress,evidence:'derived_only'};s.status='waiting';s.stage='index_rebuild';s.lastCode='V3_INDEX_BUILDING';s.retryAt=now()+ALARM_MIN;s.failures=0;await save(s);return;}
   s.lastCode=safeCode(e);s.failures=(s.failures||0)+1;s.status='waiting';s.retryAt=now()+runtime.retryDelay(e,{backoff:Math.min(30*60000,60000*2**Math.min(5,s.failures-1))});s.failureHistory=[...(s.failureHistory||[]),{at:now(),stage:s.stage||null,code:s.lastCode,retryAt:s.retryAt,...(s.lastCode==='BRIDGE_UNAVAILABLE'&&root.ChatArchiveJobTransport?.bridgeReason?.(e.bridgeReason)?{bridgeReason:root.ChatArchiveJobTransport.bridgeReason(e.bridgeReason)}:{}),...(s.lastCode==='VAULT_BUSY'?{busySource:['local_lock','manual_snapshot','vault_guard','persistent_claim'].includes(e.busySource)?e.busySource:'unknown'}:{})}].slice(-24);await save(s);}});
  }});
  return Object.freeze({id,alarm:ALARM,capabilities,enable:o=>enable(o),enableTyped:(o,dir)=>{if(dir?.kind!=='directory')throw error('Explicit directory required.','INVALID_STORAGE_CONTRACT');return enable(o,dir);},pause,accessReady,inspect,inspectCached,hasEnabled,enabledAccounts,enabledCompatibilityAccounts,canObserveActivity,activityAccessFailure,activity,noteDeletion,scanNow,tick,startup,probeAccess,armTab:async()=>false});
 }
 const api={create,plan,reconcileConflicts,KEY,INTERVAL,SETTLE};root.CAEBackgroundMonitor=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
