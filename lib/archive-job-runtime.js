/* Shared execution primitives for durable archive lanes. A lane owns its
 * scheduler and serialization, never a provider, DOM or storage schema.
 * Durable checkpoints remain the authority; short wake timers are optional.
 */
(function(root){'use strict';
 function serial(){let tail=Promise.resolve();return fn=>{const next=tail.then(fn,fn);tail=next.catch(()=>{});return next;};}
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
 // Worker event routing is common for all lanes. Lanes retain their own
 // checkpoints, so one failed startup cannot suppress another's recovery.
 function host(lanes){const list=lanes.filter(Boolean);const run=(name,...args)=>Promise.allSettled(list.filter(x=>typeof x[name]==='function').map(x=>Promise.resolve().then(()=>x[name](...args))));return Object.freeze({startup:()=>run('startup'),resume:scope=>run('resume',scope),downloadChanged:d=>run('downloadChanged',d),alarm:name=>run('alarm',name)});}
 root.CAEArchiveJobRuntime=Object.freeze({serial,wakeTimer,periodic,deadlines,retryDelay,dueRows,archiveItem,runSlice,runPhase,host});if(typeof module!=='undefined')module.exports=root.CAEArchiveJobRuntime;
})(globalThis);
