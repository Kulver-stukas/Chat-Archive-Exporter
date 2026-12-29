/* Shared execution primitives for durable archive lanes. A lane owns its
 * scheduler and serialization, never a provider, DOM or storage schema.
 * Durable checkpoints remain the authority; short wake timers are optional.
 */
(function(root){'use strict';
 function serial(){let tail=Promise.resolve(),pending=0;const enqueue=fn=>{pending++;const next=tail.then(fn,fn).finally(()=>{pending--;});tail=next.catch(()=>{});return next;};enqueue.tryRun=fn=>pending?Promise.reject(Object.assign(Error('Archive lane busy.'),{code:'VAULT_BUSY'})):enqueue(fn);return enqueue;}
 function wakeTimer(run,{mode='earliest',now=()=>Date.now(),set=(fn,ms)=>setTimeout(fn,ms),clear=id=>clearTimeout(id),onError=e=>console.warn(e)}={}){
  let timer=null,due=null;
  function cancel(){if(timer!==null)clear(timer);timer=null;due=null;}
  function wake(delay){const at=now()+Math.max(0,delay);if(timer!==null&&(mode==='first'||mode==='earliest'&&due<=at))return;cancel();due=at;timer=set(()=>{timer=null;due=null;try{Promise.resolve(run()).catch(onError);}catch(e){onError(e);}},Math.max(0,at-now()));}
  return Object.freeze({wake,cancel,pending:()=>timer!==null});
 }
 function periodic({name,needed,minutes=1,alarms=()=>chrome.alarms,onIdle=()=>{}}){
  const queue=serial();return ()=>queue(async()=>{const api=alarms();if(await needed()){if(!await api.get(name))await api.create(name,{periodInMinutes:minutes});}else{await api.clear(name);onIdle();}});
 }
 // Exact deadline scheduling with a durable recovery wake before long IO.
 // Do not shorten a server cooldown; callers supply already computed deadlines.
 function deadlines({name,due,now=()=>Date.now(),min=60000,io}){
  const queue=serial();let watchdogAt=null;
  return (watchdog=false)=>queue(async()=>{const values=await due();if(!values.length){await io.clearAlarm(name);watchdogAt=null;try{io.wake?.(null);}catch{}return;}
   const at=now(),next=Math.min(...values),when=watchdog?at+min:Math.max(at+min,next),existing=await io.getAlarm(name),scheduled=existing?.scheduledTime;
   const replaceOwn=!watchdog&&watchdogAt!=null&&scheduled===watchdogAt;
   if(!existing||existing.periodInMinutes!=null||!Number.isFinite(scheduled)||scheduled<=at||replaceOwn||scheduled>when){await io.createAlarm(name,when);watchdogAt=watchdog||next<=at?when:null;}
   try{io.wake?.(!watchdog&&next<=at+30000?Math.max(at+1,next):null);}catch{}
  });
 }
 function retryDelay(e,{minimum=60000,rateLimit=300000,backoff=0}={}){return Math.max(e?.httpStatus===429||e?.code==='API_COOLDOWN'?rateLimit:minimum,backoff,Number(e?.retryAfterMs)||0);}
 function dueRows(rows,{eligible=()=>true,deadline=()=>0,order=()=>0,now=Date.now()}={}){return rows.filter(r=>eligible(r)&&deadline(r)<=now).sort(order);}
 // Both monitoring policies use the same re-entry fence, due selection,
 // serialized workspace execution and recovery wake. A policy owns its
 // durable rows, admission and IO, including offline settlement.
 function monitorController({load,eligible,deadline,order,now=Date.now,run,settle,busy,limit=Infinity}){
  let running=false,again=false;
  async function tick(){
   if(running){again=true;await busy?.();return;}
   running=true;
   try{
    const rows=await load();
    for(const row of dueRows(rows,{eligible,deadline,order,now:now()}).slice(0,limit)){
     if(eligible(row))await run(row);
    }
   }finally{
    const repeat=again;again=false;running=false;
    await settle(repeat);
   }
  }
  return Object.freeze({tick,isRunning:()=>running});
 }
 // Acknowledgement is the durable boundary, not the physical write alone.
 // On restart a verified staged record is reused; acknowledge before dropping
 // payload. Backend-specific compare/commit must be idempotent.
 async function archiveItem({load,prepare,stage,commit,acknowledge,release=async()=>{},cleanupFailed=()=>{},check=async()=>{}}){
  await check();let checkpoint=await load();let outcome;
  if(!checkpoint){const next=await prepare();await check();
   if(next&&Object.hasOwn(next,'outcome')){outcome=next.outcome;await acknowledge(outcome);return outcome;}
   checkpoint=await stage(next);
  }
  await check();outcome=await commit(checkpoint);await acknowledge(outcome);try{await release(checkpoint);}catch(e){try{await cleanupFailed(e);}catch{}}return outcome;
 }
 // Shared bounded phase execution. The lane supplies readiness, durable
 // state/guards and phase ports; the runner owns iteration and settlement.
 async function runSlice({maxSteps,maxMs,step,now=()=>Date.now()}){
  const start=now();for(let i=0;i<maxSteps&&now()-start<maxMs;i++)if(await step()===false)break;
 }
 async function runPhase({job,execute,before=async()=>{},success=async()=>{},failure}){
  const phase=job.phase,started=Date.now();try{await before(phase);const result=await execute(phase);await success(phase,Date.now()-started,result);return result!==false;}
  catch(e){await failure(e,phase);return false;}
 }
 // A stop/reconfiguration may settle only already admitted local work.
 // Deadlines are cooperative, not Promise.race: a writer already committing
 // is never abandoned or allowed to run concurrently with a new policy.
 async function localDrain({run,now=Date.now,maxMs=8000}){
  const deadline=now()+maxMs,check=()=>{if(now()>=deadline)throw Object.assign(Error('Local drain budget reached.'),{code:'LOCAL_DRAIN_BUDGET'});};let handled=0;
  const complete=()=>{handled++;};
  try{check();const state=await run({check,complete});if(!['none','complete','retained'].includes(state))throw Error('Invalid local drain outcome.');return {state,handled,at:now()};}
  catch(e){return {state:'blocked',handled,at:now(),code:typeof e?.code==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(e.code)?e.code:'UNAVAILABLE'};}
 }
 // One desired monitoring unit, with each existing controller authoritative
 // about effective state. No cross-lane rollback: a successful disable or
 // accepted baseline cannot be undone because a sibling lane failed.
 // The last acknowledged options survive a failed or interrupted lane change.
 function monitoringOptions(p){
  if(!p||typeof p.monitorOnStart!=='boolean'||![6,12,24].includes(p.sourceHours)||![5,15,30,60].includes(p.libraryMinutes))
   throw Object.assign(Error('Invalid monitoring options.'),{code:'INVALID_MONITORING_POLICY'});
  return {monitorOnStart:p.monitorOnStart,sourceHours:p.sourceHours,libraryMinutes:p.libraryMinutes};
 }
 async function savedOptions(provider,account){
  const key='cae.monitoring-unit.v1.'+JSON.stringify([provider,account]);
  const row=(await root.chrome?.storage?.local?.get?.(key))?.[key];
  if(!row?.appliedOptions||row.provider!==provider||row.account!==account)return null;
  return monitoringOptions(row.appliedOptions);
 }
 function monitoringApply({read,write,inspect,validate,pin,change,rules,now=Date.now}){
  // Serialize changes per workspace. A suspended provider must not block another.
  const pending=new Map();
  function queue(o,fn){
   const key=JSON.stringify([o.provider,o.account]);
   const task=(pending.get(key)||Promise.resolve()).then(fn,fn);
   pending.set(key,task);
   const release=()=>{if(pending.get(key)===task)pending.delete(key);};
   task.then(release,release);return task;
  }
  const fail=(code,message)=>Object.assign(Error(message),{code});
  const code=e=>typeof e?.code==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(e.code)?e.code:'UNAVAILABLE';
  function desired(o){
   const d=o?.desired,c=d?.chat,l=d?.library;
   if(typeof c?.enabled!=='boolean'||typeof c.sources!=='boolean'||typeof l?.enabled!=='boolean'||c.enabled&&(!['active','workspace'].includes(c.scope)||!['tracked','tracked_and_new','all'].includes(c.enrollment))||c.sources&&!c.enabled)throw fail('INVALID_MONITORING_POLICY','Explicit Chat, Sources and Library policy required.');
   return {chat:{enabled:c.enabled,scope:c.enabled?c.scope:'workspace',enrollment:c.enabled?c.enrollment:'tracked',sources:c.sources},library:{enabled:l.enabled,...(o.catalogV3===true?{originals:l.enabled&&l.originals===true}:{})}};
  }
  // Chrome storage may reorder object keys, including nested lane settings.
  function same(a,b){
   if(a===b)return true;
   if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
   const keys=Object.keys(a);
   return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
  }
  function effective(lane,d,v){
   if(lane==='chat'){
    if(!d.enabled)return !v?.enabled?'effective':'change';
    if(!v?.enabled||v.alarmArmed===false||v.enrollment!==d.enrollment||(v.scope||'workspace')!==d.scope||!!v.sources!==d.sources)return 'change';
    return v.vaultRelation?.state==='current'?'effective':'blocked';
   }
   if(!d.enabled)return !v?.enabled&&!v?.enableAfter?'effective':'change';
   if(v?.enabled&&v.catalogV3&&v.vaultRelation?.state==='current'&&
      (v.originals!==d.originals||v.alarmArmed===false))return 'change';
   if(v?.enabled)return v.vaultRelation?.state==='current'?'effective':'blocked';
   if(v?.enableAfter)return v.vaultRelation?.state==='current'?'pending':'blocked';
   return 'change';
  }
  async function report(o,row){
   const actual=await inspect(o),d=row?.desired;
   if(!d)return {schema:'cae.monitoring-unit.v1',desired:null,status:'unconfigured',effective:actual,lanes:{}};
   const states=Object.fromEntries(['chat','library'].map(l=>{const state=effective(l,d[l],actual[l]);return [l,{state,code:state==='effective'||state==='pending'?null:row.lanes?.[l]?.code||null}];}));
   const status=Object.values(states).every(x=>x.state==='effective')?'complete':Object.values(states).some(x=>['change','blocked'].includes(x.state))?'incomplete':'pending';
   return {schema:'cae.monitoring-unit.v1',desired:d,status,effective:actual,lanes:states,updatedAt:row.updatedAt};
  }
  const stale=()=>{throw fail('POLICY_CHANGED','Settings changed in another window. Review and retry.');};
  function edit(o){
   if(!rules||!Object.hasOwn(o,'base'))throw fail('INVALID_MONITORING_POLICY','A reviewed policy is required.');
   const {provider,account}=o,base=structuredClone(o.base),intent=structuredClone(o.edit);
   return queue(o,()=>rules.lock(provider,account,async()=>{
    const current=await rules.read(provider,account);
    // Check only the fields being edited. Merge disjoint edits on the latest row.
    const project=r=>intent?.kind==='intervals'?[r?.minutes,r?.configHours]:
     [r?.version,r?.mode,r?.from,r?.included,r?.excluded];
    const initial={version:1,mode:'except',from:null,included:[],excluded:[]};
    if(!same(project(current??initial),project(base??initial)))stale();
    const next=rules.reduce(provider,current,intent);
    await rules.write(provider,account,next);
    if(!same(next,await rules.read(provider,account)))stale();
    return {schema:'cae.monitoring-edit.v1',kind:intent.kind,status:'saved'};
   }));
  }
  return Object.freeze({edit,queue,inspect:o=>queue(o,async()=>report(o,await read(o))),apply:o=>queue(o,async()=>{
   if(o.enabledBase){
    const actual=await inspect(o);
    if(o.enabledBase.chat!==!!actual.chat?.enabled||
       o.enabledBase.library!==!!(actual.library?.enabled||actual.library?.enableAfter))stale();
   }
   const d=desired(o),options=o.optionsDraft===undefined?null:monitoringOptions(o.optionsDraft);
   await validate(o,d);const prior=await read(o);
   if(o.desiredBase!==undefined&&!same(prior?.desired||null,o.desiredBase))stale();
   if(options&&o.optionsBase!==undefined&&!same(prior?.appliedOptions||null,o.optionsBase))
    throw fail('POLICY_CHANGED','Settings changed in another window. Reopen Settings.');
   const continuing=prior&&same(prior.desired,d)&&prior.status!=='complete';
   const row={schema:'cae.monitoring-unit.v1',provider:o.provider,account:o.account,desired:d,appliedOptions:prior?.appliedOptions||null,rootId:continuing?prior.rootId:null,chatRoot:continuing?prior.chatRoot:null,lanes:{},status:'applying',updatedAt:now()};
   const save=async()=>{row.updatedAt=now();await write(o,row);};await save();
   // Disable first and without network/permission. The other lane's enabled
   // setting does not require auth if it is already effective.
   // Chat activation arms an immediate first capture. A v3 catalog must
   // recheck its approved scope on the same root before that writer starts.
   // Disables always run first. An unrelated busy writer remains visible.
   const order=o.catalogV3===true&&d.library.enabled&&d.chat.enabled?
     ['library','chat']:['chat','library'].sort((a,b)=>Number(d[a].enabled)-Number(d[b].enabled));
   for(const l of order){
    try{
     const state=effective(l,d[l],(await inspect(o))[l]);row.lanes[l]={state,code:null};
     if(state==='change'){
      if(d[l].enabled){const physical=await pin(o,l),slot=l==='chat'&&o.v3Root?'chatRoot':'rootId';if(typeof physical!=='string'||!physical||row[slot]&&row[slot]!==physical)throw fail('VAULT_STALE','Monitoring Apply belongs to another Vault.');row[slot]=physical;await save();}
      await change(o,l,d[l]);
      row.lanes[l].state=effective(l,d[l],(await inspect(o))[l]);
     }
     if(row.lanes[l].state==='blocked')row.lanes[l].code='VAULT_STALE';
    }catch(e){row.lanes[l]={state:'blocked',code:code(e)};}
    await save();
   }
   const result=await report(o,row);row.status=result.status;
   if(options&&result.status!=='incomplete')row.appliedOptions=options;
   await save();
   if(options){
    const saved=await read(o);
    if(!same(saved?.appliedOptions,row.appliedOptions))throw fail('POLICY_CHANGED','Monitoring options could not be verified.');
    result.appliedOptions=saved.appliedOptions;
   }
   return result;
  })});
 }
 // Worker event routing is common for all lanes. Lanes retain their own
 // checkpoints, so one failed startup cannot suppress another's recovery.
 function host(lanes){const list=lanes.filter(Boolean);const run=(name,...args)=>Promise.allSettled(list.filter(x=>typeof x[name]==='function').map(x=>Promise.resolve().then(()=>x[name](...args))));return Object.freeze({startup:()=>run('startup'),resume:scope=>run('resume',scope),downloadChanged:d=>run('downloadChanged',d),alarm:name=>run('alarm',name)});}
 root.CAEArchiveJobRuntime=Object.freeze({serial,wakeTimer,periodic,deadlines,retryDelay,dueRows,monitorController,archiveItem,runSlice,runPhase,localDrain,monitoringOptions,savedOptions,monitoringApply,host});if(typeof module!=='undefined')module.exports=root.CAEArchiveJobRuntime;
})(globalThis);
