/* Pure enrollment rules. A later update does NOT make an old object new. */
(function(root) {
  'use strict';
  const INTERVALS = Object.freeze({ alarmMinutes: 1, chatsMs: 15*60_000, projectsMs: 6*3600_000, configMs: 24*3600_000,
    activeDebounceMs: 5000, activeMinMs: 15000, foregroundMs: 30000, foregroundFreshMs: 75000, eventScanMinMs: 60000, absenceRetryMs: 20000, absenceFreshMs: 180000, requestGapMs: 2000, retryMs: 2*60_000,
    maxTasks: 4, maxTickMs: 25000, maxQueue: 10000, maxSourceBytes: 128*1024*1024 });
  function timestamp(value) {
    if (value == null || value === '') return null;
    if (typeof value === 'number' || /^\d+(\.\d+)?$/.test(String(value))) {
      const n=Number(value); return Number.isFinite(n)&&n>0 ? Math.round(n<1e11?n*1000:n) : null;
    }
    const n=Date.parse(value); return Number.isFinite(n)?n:null;
  }
  function eligible(config, exists, created, now=Date.now()) {
    if (exists || config.enrollment==='all') return true;
    const since=timestamp(config.new_since), at=timestamp(created);
    return config.enrollment==='tracked_and_new' && since!==null && at!==null && at>since && at<=now+300000;
  }
  const normalizeTitle=value=>String(value??'').replace(/[\r\n]+/g,' ').trim();
  function sameRevision(item, record) {
    const updated=timestamp(item.updated);
    return !!record && updated!==null && (record.listed_updated_ms===updated ||
      (Number.isFinite(record.updated_ms)&&updated<=record.updated_ms)) &&
      normalizeTitle(record.title)===normalizeTitle(item.title) &&
      String(record.project_id||'')===String(item.projectId||'') &&
      (typeof item.archived!=='boolean'||Boolean(record.archived)===item.archived) &&
      (!item.gptId||String(record.gpt_id||'')===String(item.gptId)) &&
      (!item.gptName||String(record.gpt_name||'')===String(item.gptName));
  }
  function enqueue(cfg, task) {
    cfg.queue ||= [];
    const prior=cfg.queue.find(t=>t.id===task.id);
    if (prior) {
      // Keep the server cooldown/retry deadline. Fresh payload may replace stale
      // list metadata, but a hint must not bypass a bounded retry.
      // A normal inventory page can re-enqueue a chat after a completion
      // hint requested a forced detail check. Do not lose that pending intent.
      const intent=prior.kind==='chat'&&task.kind==='chat'?
        {forceDetail:!!(prior.forceDetail||task.forceDetail),checkPending:!!(prior.checkPending||task.checkPending)}:{};
      Object.assign(prior, task, intent, {notBefore:Math.max(prior.notBefore||0,task.notBefore||0), attempts:prior.attempts||0,_revision:(prior._revision||0)+1});
      return false;
    }
    if(cfg.queue.length>=INTERVALS.maxQueue) throw new Error('Background queue limit reached; pause and reduce the tracked scope.');
    cfg.queue.push({...task, attempts:0,_revision:1}); return true;
  }
  function sameDiskConfig(a,b){
    if(!a||!b)return false;
    const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?
      Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
    const clean=x=>{const {updated_at,status,message,tracked_chats,queued_jobs,totals,...rest}=x;return JSON.stringify(stable(rest));};
    return clean(a)===clean(b);
  }
  async function checkTrackedSources(cfg,records,probe,now=Date.now(),limit=32){
    if(!cfg.enabled||!cfg.sources||now<(cfg.source_presence_next_at||0))return [];
    cfg.source_presence_next_at=now+60000;
    const entries=Object.entries(records||{}).filter(([key,r])=>key.startsWith(cfg.account_id+'|')&&r?.project_id&&r.file_id&&!r.pending&&!r.deleted_at);
    const cooldown=cfg.source_presence_cooldown||={};
    for(const k of Object.keys(cooldown))if(!records[k]||cooldown[k]<=now)delete cooldown[k];
    const found=[];
    let cursor=entries.length?(cfg.source_presence_cursor||0)%entries.length:0;
    for(let n=0;n<Math.min(limit,entries.length);n++){
      const [key,r]=entries[cursor];cursor=(cursor+1)%entries.length;
      if(cooldown[key]>now)continue;
      let state;try{state=await probe(r);}catch{continue;}
      if(state==='missing'||state==='size_mismatch'){
        cooldown[key]=now+INTERVALS.projectsMs;found.push({key,record:r,state});
      }
    }
    cfg.source_presence_cursor=cursor;
    // Request a fresh provider inventory, not a blind download based on a stale
    // attachment ID. The existing queue and retry limits still apply.
    if(found.length)cfg.next_project_scan=0;
    return found;
  }
  function backoff(attempt) { return Math.min(30*60_000, INTERVALS.retryMs * 2**Math.max(0,attempt-1)); }
  function retryDelay(error, attempt=1) {
    if(error.code==='API_COOLDOWN'||[429,502,503,504].includes(error.httpStatus))
      return Math.max(60000, Number(error.retryAfterMs)||0) + 1500;
    return backoff(attempt);
  }
  // A rapid detail check can supplement a *recent completed* catalog absence.
  // Counts from separate paths are never summed. Partial pages cannot seed it.
  function absenceObservation(cfg,missing,detail,now=Date.now()){
    const available=detail.state==='active'||detail.state==='archived';
    const denied=detail.state==='unavailable'&&detail.http_status===403;
    const unavailable=detail.state==='unavailable'&&[404,410].includes(detail.http_status);
    if(available||denied)return {reset:true,move:false,retry:false,count:0};
    const rapid=cfg.foreground_at>0&&now-cfg.foreground_at>=0&&now-cfg.foreground_at<INTERVALS.foregroundFreshMs&&missing.complete_at>0&&now-missing.complete_at>=0&&now-missing.complete_at<INTERVALS.absenceFreshMs;
    const advanced=!!(unavailable&&rapid&&(!missing.direct_at||now-missing.direct_at>=INTERVALS.absenceRetryMs));
    if(advanced){missing.direct_count=Math.min(3,(missing.direct_count||0)+1);missing.direct_at=now;}
    const count=Math.max(missing.count||0,rapid?missing.direct_count||0:0);
    return {reset:false,move:detail.state==='deleted'||unavailable&&count>=3,retry:advanced&&count<3,count,rapid,advanced};
  }
  function monitoringState(cfg){
    const missing=Object.values(cfg.life_missing||{}),queue=cfg.queue||[],run=cfg.life_run;
    return {last_complete_chat_scan:cfg.last_complete_chat_scan||null,next_chat_scan:cfg.next_chat_scan||null,
      foreground:{last_signal:cfg.foreground_at||null,last_probe:cfg.foreground_probe_at||null,last_event:cfg.foreground_event_at||null,events:(cfg.foreground_history||[]).slice(-40),revision:cfg.inventory_revision||0},
      inventory_status:run?'running':cfg.life_status?.status||'not_observed',
      active_scan:run?{id:run.id,pages:run.pages||0,buckets:Object.keys(run.buckets).length,completed_buckets:Object.values(run.buckets).filter(b=>b.done).length}:null,
      missing_candidates:missing.length,absence_counts:[1,2,3].map(n=>missing.filter(x=>Math.max(x.count,x.direct_count||0)===n).length),
      queue_by_kind:Object.fromEntries([...new Set(queue.map(t=>t.kind))].map(k=>[k,queue.filter(t=>t.kind===k).length])),
      lifecycle_history:(cfg.life_history||[]).slice(-40),revision_decisions:(cfg.revision_decisions||[]).slice(-40),scheduler_history:(cfg.scheduler_history||[]).slice(-120)};
  }
  function publicState(cfg) {
    if (!cfg) return {enabled:false,status:'disabled',queue:0};
    const writerRetryAt=cfg.enabled&&cfg.status==='manual_export'&&cfg.writerIssue==='busy'?cfg.writer_retry_at||null:null;
    const nextAttempt=Math.max(cfg.blocked_until||0,writerRetryAt||0);
    return {enabled:cfg.enabled, scope:cfg.scope, enrollment:cfg.enrollment, sources:!!cfg.enabled&&!!cfg.sources,
      since:cfg.new_since||cfg.started_at, startedAt:cfg.started_at, status:cfg.status||'idle',
      message:cfg.message||'', vaultName:cfg.vault_name, trackedChats:cfg.tracked_chats||0,
      writerIssue:cfg.writerIssue||null,localDrain:cfg.local_drain||null,pendingWrites:!!cfg.activation_pending||cfg.buffer?.pending>0||!!cfg.queue?.some(t=>['chat','source'].includes(t.kind)),
      queue:cfg.queue?.length||0, buffer:cfg.buffer||{pending:0,conflicts:0,bytes:0}, nextAttempt:nextAttempt>Date.now()?nextAttempt:null,
      writerRetryAt,
      lastRun:cfg.last_run||null, verifiedMissing:Object.entries(cfg.life_available||{}).filter(([,r])=>Date.now()-r.at<INTERVALS.chatsMs).map(([id,r])=>({id,state:r.state,at:r.at})), monitoring:monitoringState(cfg),captureProgress:cfg.captureProgress||null, access:cfg.access||null, totals:cfg.totals||{}, sourceOutcomes:Object.values(cfg.source_outcomes||{}).slice(-12), logs:(cfg.logs||[]).slice(-8)};
  }
  // Shared Archive Policy v1. Installation permission stays outside the
  // portable policy. A legacy preview cannot activate any new category.
  const kinds=new Set(['conversation','attachment','artifact','library','project','source','personalization','workspace_settings','schedule','agent_configuration']);
  const validId=x=>typeof x==='string'&&x.length>0&&x.length<=512&&!/[\x00-\x1f]/.test(x);
  const validScope=s=>s&&['provider','account','workspace'].every(k=>validId(s[k]));
  function previewPolicy(scope,legacy,savedIds){
    if(!validScope(scope)||!Array.isArray(savedIds)||!savedIds.every(validId))throw Error('Verified scope and explicit inventory required.');
    if(!['tracked','all'].includes(legacy?.enrollment))return {state:'keep_legacy',requiresChoice:true};
    const all=legacy.enrollment==='all';
    const policy={version:1,scope:{provider:scope.provider,account:scope.account,workspace:scope.workspace},
      mode:all?'except':'selected',categories:['conversation'],from:null,
      included:all?[]:[...new Set(savedIds)].map(id=>({kind:'conversation',id})),excluded:[]};
    return {state:'preview',requiresChoice:true,wasEnabled:legacy.enabled===true,legacyScope:legacy.scope,policy};
  }
  function archiveDecision(policy,item,local){
    const reject=reason=>({allowed:false,reason});
    if(local?.enabled!==true)return reject('disabled');
    if(!validScope(policy?.scope)||!validScope(item)||['provider','account','workspace'].some(k=>item[k]!==policy.scope[k]))return reject('scope');
    if(policy.version!==1||!['except','selected'].includes(policy.mode)||!Array.isArray(policy.categories)||
       ![policy.included,policy.excluded].every(a=>Array.isArray(a)&&a.every(x=>kinds.has(x?.kind)&&validId(x.id))))return reject('invalid_policy');
    if(!kinds.has(item.kind)||!validId(item.id)||!policy.categories.includes(item.kind)||!Array.isArray(local.supported)||!local.supported.includes(item.kind))return reject('unsupported');
    if(item.kind==='agent_configuration'&&item.userAuthored!==true)return reject('not_user_authored');
    const matches=x=>x.kind===item.kind&&x.id===item.id;
    if(policy.excluded.some(matches))return reject('excluded');
    if(policy.mode==='selected'&&!policy.included.some(matches))return reject('not_selected');
    if(policy.from!==null){
      const start=timestamp(policy.from),created=timestamp(item.created);
      if(start===null||created===null||created<=start)return reject('creation_boundary');
    }
    return {allowed:true,reason:'included'};
  }
  // Local restrictions can narrow, never widen, existing enrollment.
  function restrictionKey(provider,account){
    if(!validId(provider)||!validId(account))throw Error('Missing archive scope.');
    return 'cae.archive.restriction.v1.'+JSON.stringify([provider,account]);
  }
  function restriction(rule,item){
    if(rule===undefined)return 'eligible';
    if(rule?.version!==1||!['except','selected'].includes(rule.mode)||
       ![rule.included,rule.excluded].every(a=>Array.isArray(a)&&a.every(validId)))return 'invalid';
    if(rule.excluded.includes(item.id))return 'excluded';
    if(rule.mode==='selected'&&!rule.included.includes(item.id))return 'outside selection';
    if(rule.from!==null){
      const created=timestamp(item.created);
      if(!Number.isSafeInteger(rule.from)||rule.from<=0||!created||created<=rule.from||created>Date.now()+300000)return 'outside dates';
    }
    return 'eligible';
  }
  async function captureAllowed(provider,account,item){
    const key=restrictionKey(provider,account),state=await root.chrome.storage.local.get(key);
    const result=restriction(state[key],item);
    if(result==='invalid')throw Error('Archive restrictions need review.');
    return result==='eligible';
  }
  function intervals(provider,rule){
    const selected=(field,values)=>values.includes(rule?.[field])?rule[field]:values[0];
    return {chatsMs:selected('minutes',provider==='chatgpt'?[15,30,60,120]:[2,5,15,30,60,120])*60000,
     configMs:selected('configHours',[24,48,72])*3600000};
  }
  // The same projection drives the confirmation and the worker mutation.
  // Accept intent only. A stale filter cannot restore old timing or vice versa.
  function editRule(provider,rule,edit){
    const invalid=()=>{throw Object.assign(Error('Invalid archive filter or interval.'),{code:'INVALID_MONITORING_POLICY'});};
    if(rule!==undefined&&(restriction(rule,{id:'probe'})==='invalid'||
       rule.from!==null&&(!Number.isSafeInteger(rule.from)||rule.from<=0)))invalid();
    const next=rule?{...rule}:{version:1,mode:'except',from:null,included:[],excluded:[]};
    switch(edit?.kind){
      case 'intervals':{
        const choices=provider==='chatgpt'?[15,30,60,120]:[2,5,15,30,60,120];
        if(!choices.includes(edit.minutes))invalid();
        next.minutes=edit.minutes;
        if(provider==='chatgpt'){
          if(![24,48,72].includes(edit.configHours))invalid();
          next.configHours=edit.configHours;
        }else if(edit.configHours!==undefined)invalid();
        break;
      }
      case 'filter':
        if(!['selected','except'].includes(edit.mode)||edit.from!==null&&
          (!Number.isSafeInteger(edit.from)||edit.from<=0||edit.from>Date.now()+300000&&edit.from!==next.from))invalid();
        next.mode=edit.mode;next.from=edit.from;break;
      case 'included':case 'excluded':case 'reset':{
        if(!Array.isArray(edit.ids)||!edit.ids.length||!edit.ids.every(validId))invalid();
        const ids=new Set(edit.ids);
        for(const field of ['included','excluded'])next[field]=next[field].filter(id=>!ids.has(id));
        if(edit.kind!=='reset')next[edit.kind]=next[edit.kind].concat([...ids]);
        break;
      }
      default:invalid();
    }
    return next;
  }
  async function cadence(provider,account){
    const key=restrictionKey(provider,account);
    return intervals(provider,(await root.chrome.storage.local.get(key))[key]);
  }
  const api={editRule,cadence,intervals,restrictionKey,restriction,captureAllowed,previewPolicy,archiveDecision,INTERVALS,timestamp,eligible,sameRevision,enqueue,sameDiskConfig,checkTrackedSources,backoff,retryDelay,absenceObservation,publicState};
  root.ChatArchiveSyncPolicy=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
