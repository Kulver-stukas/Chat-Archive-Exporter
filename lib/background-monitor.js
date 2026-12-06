/* Durable, provider-neutral polling engine. Only positively observed revisions
 * are eligible. No absence-based deletion, resource download, or CSD Vault
 * migration. Policy and IO are injected; the worker never sees provider URLs. */
(function(root){'use strict';
 const C=()=>root.CAEBackgroundContract,KEY='cae.background-monitor.v1.',MAX_QUEUE=200,INTERVAL=2*60_000,SETTLE=60_000;
 const error=(message,code)=>Object.assign(Error(message),{code});
 const stamp=x=>typeof x==='string'?Date.parse(x):NaN;
 const safeCode=e=>typeof e?.code==='string'&&/^[A-Z_]{2,64}$/.test(e.code)?e.code:Number.isInteger(e?.httpStatus)?'HTTP_'+e.httpStatus:'UNAVAILABLE';
 function plan(items,records,config,now,stats={}){
  Object.assign(stats,{observed:items?.length||0,eligible:0,unchanged:0,unverifiedPlacement:0,unsettled:0,invalidRevision:0,protected:0,outsideEnrollment:0,queued:0,limited:0});
  if(!Array.isArray(items)||items.length>10000)throw error('Inventory unavailable or exceeds limit.','INCOMPLETE_INVENTORY');
  const seen=new Set(),result=[];for(const item of items){
   if(!item||typeof item.id!=='string'||!item.id||item.id.length>200||seen.has(item.id))throw error('Invalid inventory identities.','INCOMPLETE_INVENTORY');seen.add(item.id);
   const r=Object.hasOwn(records,item.id)?records[item.id]:null,t=stamp(item.updated),created=stamp(item.created);
   if(!Number.isFinite(t)){stats.invalidRevision++;continue;}if(t>now-SETTLE){stats.unsettled++;continue;}if(item.projectMembershipKnown!==true||typeof item.archived!=='boolean'||typeof item.title!=='string'||item.title.length>1000||typeof item.projectId!=='string'){stats.unverifiedPlacement++;continue;}
   if(r&&(r.deleted_observed_at||r.local_restore_at||r.purge_pending||stamp(r.updated)>t)){stats.protected++;continue;}
   if(!r&&!(config.enrollment==='tracked_and_new'&&Number.isFinite(created)&&created>=config.since&&created<=t||config.enrollment==='all')){stats.outsideEnrollment++;continue;}
   if(r&&stamp(r.updated)===t&&r.title===item.title&&String(r.project_id||'')===item.projectId&&r.archived===item.archived){stats.unchanged++;continue;}
   result.push({id:item.id,title:item.title,updated:item.updated,projectId:item.projectId,archived:item.archived,projectMembershipKnown:true,created:typeof item.created==='string'?item.created:null});
  }
  stats.eligible=result.length;stats.queued=Math.min(result.length,MAX_QUEUE);stats.limited=Math.max(0,result.length-MAX_QUEUE);return result.sort((a,b)=>stamp(b.updated)-stamp(a.updated)||a.id.localeCompare(b.id)).slice(0,MAX_QUEUE);
 }
 // One policy for all polling-backed providers. Earlier due dates remain valid
 // after upgrading; settled candidates retain the full 60-second safety window.
 function scanDue(s){if(!s.nextScan||!s.lastScan)return s.nextScan||0;return Math.min(s.nextScan,s.lastScan+(s.scanStats?.unsettled>0?SETTLE:INTERVAL));}
 function create({id,io,capabilities,now=()=>Date.now()}){
  const ALARM='cae-provider-monitor-v1-'+id,stops=new Set();let serial=Promise.resolve(),running=false;
  const key=a=>KEY+C().identity(id,a),queue=fn=>{const p=serial.catch(()=>{}).then(fn);serial=p.catch(()=>{});return p;};
  const valid=o=>o?.provider===id&&io.validAccount(o.account)&&Number.isInteger(o.tabId);
  async function read(account){const k=key(account),v=(await io.get(k))[k];return v?.schema==='cae.background-monitor.v1'&&v.provider===id&&v.account===account?v:null;}
  async function save(s){await io.set({[key(s.account)]:s});}
  async function states(){return Object.entries(await io.get(null)).filter(([k,s])=>s?.schema==='cae.background-monitor.v1'&&s.provider===id&&io.validAccount(s.account)&&k===key(s.account)).map(([,s])=>s);}
  async function summary(s){
   let alarmArmed=null;try{alarmArmed=!!await io.getAlarm(ALARM);}catch{}
   return s?{provider:id,enabled:s.enabled,status:s.enabled&&alarmArmed===false?'waiting':s.status,enrollment:s.enrollment,since:s.since,queue:s.pending.length,lastAttempt:s.lastAttempt||null,lastScan:s.lastScan||null,lastCapture:s.lastCapture||null,nextScan:s.enabled?scanDue(s):null,scanIntervalMs:INTERVAL,settleMs:SETTLE,lastScanMs:s.lastScanMs??null,lastCaptureMs:s.lastCaptureMs??null,lastScanLagMs:s.lastScanLagMs??null,scanHistory:s.scanHistory||[],failureHistory:s.failureHistory||[],retryAt:s.retryAt||null,lastCode:s.enabled&&alarmArmed===false?'ALARM_NOT_ARMED':s.lastCode||null,coverage:s.coverage||null,scanStats:s.scanStats||null,counts:s.counts,events:s.events||[],eventBasis:'comparison_with_archived_index',alarmArmed,stage:s.stage||null,capabilities}:{provider:id,enabled:false,status:'disabled',queue:0,alarmArmed,scanIntervalMs:INTERVAL,settleMs:SETTLE,capabilities};
  }
  async function inspectCached(account){if(!io.validAccount(account))throw Error('Invalid monitor scope.');return summary(await read(account));}
  async function arm(){if((await states()).some(s=>s.enabled)){if(!await io.getAlarm(ALARM))await io.createAlarm(ALARM);}else await io.clearAlarm(ALARM);}
  function check(s){if(!s.enabled||stops.has(s.account))throw error('Monitoring paused.','PAUSED');}
  async function enable(o){if(!valid(o)||!['tracked','tracked_and_new','all'].includes(o.enrollment))throw Error('Invalid monitor settings.');return queue(async()=>{
   await io.verify(o);const old=await read(o.account);const handle=await io.bind(o,old); // exact directory, independent of manual jobs
   // Applying unchanged settings must not erase a durable queue or reset enrollment.
   if(old?.enabled&&old.handle===handle&&old.enrollment===o.enrollment){old.tabId=o.tabId;await save(old);await arm();return summary(old);}
   const s={schema:'cae.background-monitor.v1',provider:id,account:o.account,tabId:o.tabId,handle,enabled:true,enrollment:o.enrollment,since:old?.handle===handle?old.since:now(),status:old?.retryAt>now()?'waiting':'queued',stage:'awaiting_scan',pending:[],nextScan:0,retryAt:old?.retryAt>now()?old.retryAt:null,failures:old?.retryAt>now()?old.failures||0:0,lastCode:old?.retryAt>now()?old.lastCode||null:null,counts:old?.handle===handle?old.counts||{}:{},events:old?.handle===handle?old.events||[]:[],lastCapture:old?.handle===handle?old.lastCapture||null:null,lastCaptureMs:old?.handle===handle?old.lastCaptureMs??null:null,scanHistory:old?.handle===handle?old.scanHistory||[]:[],failureHistory:old?.handle===handle?old.failureHistory||[]:[]};
   stops.delete(o.account);try{await save(s);}catch(e){if(old?.handle!==handle)await io.release?.(handle).catch(()=>{});throw e;}if(old?.handle&&old.handle!==handle)await io.release?.(old.handle).catch(()=>{});await arm();return summary(s);
  });}
  async function inspect(o){if(!valid(o))throw Error('Invalid monitor scope.');await io.verify(o);return inspectCached(o.account);}
  async function scanNow(o){if(!valid(o))throw Error('Invalid monitor scope.');await io.verify(o);return queue(async()=>{const s=await read(o.account);if(!s?.enabled)throw error('Enable monitoring first.','MONITOR_DISABLED');if(s.retryAt>now())throw error('Retry delay is active.','RETRY_PENDING');if(s.lastScan&&now()-s.lastScan<SETTLE)throw error('Wait at least one minute between inventory checks.','SCAN_TOO_SOON');s.tabId=o.tabId;s.nextScan=0;s.status='queued';s.stage=s.pending.length?'awaiting_capture':'awaiting_scan';await save(s);await arm();return summary(s);});}
  async function pause(o){if(!valid(o))throw Error('Invalid monitor scope.');await io.verify(o);stops.add(o.account);return queue(async()=>{const s=await read(o.account);if(s){s.enabled=false;s.status='paused';s.stage=null;await save(s);}await arm();return summary(s);});}
  async function step(s){
   check(s);s.status='running';s.stage='vault_access';await save(s);const dir=await io.directory(s);check(s);if(!dir)throw error('Original Vault unavailable.','VAULT_PERMISSION_REQUIRED');
   const records=await io.index(s,dir);check(s);
   if(!s.pending.length){if(scanDue(s)>now()){s.status='idle';s.stage=null;return;}s.stage='inventory';const due=scanDue(s);await save(s);const started=now();const observed=await io.inventory(s);check(s);s.tabId=observed.tabId;s.coverage=observed.coverage||null;
    s.scanStats={};s.pending=plan(observed.items,records,s,now(),s.scanStats);s.lastScan=now();s.lastScanMs=Math.max(0,s.lastScan-started);s.lastScanLagMs=due>0?Math.max(0,started-due):null;s.nextScan=s.lastScan+(s.scanStats.unsettled>0?SETTLE:INTERVAL);s.scanHistory=[...(s.scanHistory||[]),{at:s.lastScan,scheduledAt:due||null,durationMs:s.lastScanMs,lagMs:s.lastScanLagMs,observed:s.scanStats.observed,eligible:s.scanStats.eligible,unsettled:s.scanStats.unsettled}].slice(-24);s.status=s.pending.length?'queued':'idle';s.stage=s.pending.length?'awaiting_capture':null;s.lastCode=null;
    const prior=new Map(Object.entries(records).map(([k,r])=>[k,{...r,projectId:r.project_id||'',projectMembershipKnown:true}]));
    s.events=C().changes(prior,observed.items,now()).slice(-40);await save(s);
   }
   if(s.pending.length){const item=s.pending[0];check(s);s.status='running';s.stage='capture';await save(s);const started=now();let result;try{result=await io.capture(s,dir,item,()=>check(s));}catch(e){if(![403,404,410].includes(e.httpStatus)&&!['INCOMPLETE_CONTENT','INVALID_RESPONSE','RESOURCE_LIMIT','LOCAL_EDIT','RESOURCE_DOWNGRADE','PLACEMENT_UNVERIFIED','LIFECYCLE_REVIEW','UNSUPPORTED_FILENAME'].includes(e.code))throw e;result={status:e.code==='LOCAL_EDIT'?'conflict':'deferred',code:safeCode(e)};}check(s);s.pending.shift();const status=['saved','skipped','recovered','conflict','deferred','failed'].includes(result?.status)?result.status:'failed';s.counts[status]=(s.counts[status]||0)+1;s.lastCode=result?.code||null;s.lastCapture=now();s.lastCaptureMs=Math.max(0,s.lastCapture-started);s.status=s.pending.length?'queued':'idle';s.stage=s.pending.length?'awaiting_capture':null;await save(s);}
  }
  async function tick(){if(running)return;running=true;try{const due=(await states()).filter(s=>s.enabled&&(!s.retryAt||s.retryAt<=now())&&(s.pending.length||scanDue(s)<=now())).sort((a,b)=>(a.lastAttempt||0)-(b.lastAttempt||0));
   // One workspace/one capture per wake. Persistent queue survives worker exit.
   const next=due[0];if(!next)return;await queue(async()=>{const s=await read(next.account);if(!s?.enabled||stops.has(s.account))return;s.lastAttempt=now();try{await step(s);s.retryAt=null;s.failures=0;await save(s);}catch(e){if(e.code==='PAUSED')return;s.lastCode=safeCode(e);s.failures=(s.failures||0)+1;s.status='waiting';s.retryAt=now()+Math.max(e.httpStatus===429||e.code==='API_COOLDOWN'?300000:60000,Math.min(30*60000,60000*2**Math.min(5,s.failures-1)),Number(e.retryAfterMs)||0);s.failureHistory=[...(s.failureHistory||[]),{at:now(),stage:s.stage||null,code:s.lastCode,retryAt:s.retryAt}].slice(-24);await save(s);}});
  }finally{running=false;await arm();}}
  return Object.freeze({id,alarm:ALARM,capabilities,enable,pause,inspect,inspectCached,scanNow,tick,startup:arm,armTab:async()=>false});
 }
 const api={create,plan,KEY,INTERVAL,SETTLE};root.CAEBackgroundMonitor=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
