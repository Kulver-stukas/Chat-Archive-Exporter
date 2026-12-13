/* Read-only Current controller. UI supplies a verified binding and projection;
 * this module owns refresh cadence, event subscription and stale-result guards.
 * It never enables monitoring, enrolls a chat, or writes to a Vault. */
(function(root){
  'use strict';
  const POLICY=Object.freeze({idleMs:15000,activeMs:3000,eventMs:300,minReadMs:1000,
    activeWindowMs:120000,completionWindowMs:15000,watchMs:15000,maxFailures:3});
  const key=b=>b?JSON.stringify([b.providerId,b.tabId,b.accountId,b.conversationId,b.epoch??null]):null;
  const scopeKey=b=>JSON.stringify([b.providerId,b.tabId,b.accountId]);
  const progress=r=>JSON.stringify([r?.branchNode,r?.current?.status,(r?.messages||[]).map(m=>[m.id,m.role,m.content,m.textContent,(m.attachments||[]).map(a=>a.key),(m.sourceFragments||[]).filter(f=>f.disposition!=='excluded')])]);
  function create({context,read,apply,onError=()=>{},onBusy=()=>{},runtime=null,
    now=()=>Date.now(),schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id),subscriberId}){
    const subscriber=subscriberId||(root.crypto?.randomUUID?.()||'current-'+Math.random().toString(36).slice(2));
    let timer=null,due=0,watchTimer=null,watch=null,epoch=0,running=false,disposed=false;
    let failures=0,retryAt=0,lastRead=-Infinity,activeUntil=0,follow=false,lastKey=null,wanted=false;
    let retryScope=null,progressKey=null,lastProgress=null;
    function binding(){if(disposed)return null;try{return context()||null;}catch{return null;}}
    function send(message){try{Promise.resolve(runtime?.sendMessage(message)).catch(()=>{});}catch{}}
    function releaseWatch(){
      if(watchTimer!==null)cancel(watchTimer);watchTimer=null;
      if(watch)send({type:'CAE_CURRENT_WATCH',providerId:watch.providerId,tabId:watch.tabId,subscriberId:subscriber,enabled:false});
      watch=null;
    }
    function renewWatch(b){
      if(!runtime)return;
      if(watch&&(watch.providerId!==b.providerId||watch.tabId!==b.tabId))releaseWatch();
      if(watch&&watchTimer!==null)return;
      watch={providerId:b.providerId,tabId:b.tabId};
      send({type:'CAE_CURRENT_WATCH',...watch,subscriberId:subscriber,enabled:true});
      watchTimer=schedule(()=>{watchTimer=null;const next=binding();if(next)renewWatch(next);else stop();},POLICY.watchMs);
    }
    function clear(){if(timer!==null)cancel(timer);timer=null;due=0;}
    function stop(){clear();releaseWatch();epoch++;follow=false;lastKey=null;wanted=false;}
    function current(){
      const b=binding();if(!b){stop();return null;}
      const next=key(b);
      if(lastKey!==null&&lastKey!==next){clear();epoch++;follow=false;}
      if(progressKey!==next){progressKey=next;lastProgress=null;activeUntil=0;}
      if(retryScope!==null&&retryScope!==scopeKey(b)){failures=0;retryAt=0;retryScope=null;}
      lastKey=next;renewWatch(b);return b;
    }
    function arm(delay=POLICY.idleMs){
      wanted=true;if(!current()||running)return;
      const target=Math.max(now()+Math.max(0,delay),retryAt,lastRead+POLICY.minReadMs);
      if(timer!==null&&due<=target)return;
      clear();due=target;timer=schedule(()=>{timer=null;due=0;refresh().catch(()=>{});},Math.max(0,target-now()));
    }
    async function refresh(){
      wanted=true;const b=current();if(!b||running)return;
      if(now()<retryAt){arm(retryAt-now());return;}
      clear();running=true;follow=false;const started=epoch,bound=key(b);lastRead=now();onBusy(true);
      try{
        const result=await read(b);
        if(started!==epoch||key(binding())!==bound)return;
        failures=0;retryAt=0;retryScope=null;
        const state=result?.current?.status;
        const signature=progress(result),changed=signature!==lastProgress;lastProgress=signature;
        if((state==='pending'||state==='streaming')&&changed)activeUntil=now()+POLICY.activeWindowMs;
        else if(state==='complete')activeUntil=Math.min(activeUntil,now()+POLICY.completionWindowMs);
        // A completion hint is followed for a short bounded period: the API can
        // lag the transport. Only a provider snapshot supplies the actual data.
        await apply(result,b);
      }catch(error){
        if(started===epoch&&key(binding())===bound){
          failures=Math.min(POLICY.maxFailures,failures+1);
          retryScope=scopeKey(b);
          const retry=Number(error?.retryAfterMs)||Number(error?.retryAfter)*1000||0;
          retryAt=now()+Math.max(POLICY.idleMs*2**failures,retry,Number(error?.httpStatus)===429?300000:0);
          onError(error,b);
        }
      }finally{
        running=false;onBusy(false);
        if(wanted&&binding())arm(follow?POLICY.eventMs:now()<activeUntil?POLICY.activeMs:POLICY.idleMs);
      }
    }
    function activity(message){
      const b=current(),e=message?.event;
      if(!b||message.providerId!==b.providerId||message.tabId!==b.tabId||e?.action!=='activity'||e.evidence!=='hint')return false;
      if(e.entity==='conversation'){if(e.id!==b.conversationId)return false;}
      else if(e.entity!=='workspace'||!['route','sidebar','visible'].includes(e.reason))return false;
      if(e.streaming||e.reason==='request_started')activeUntil=now()+POLICY.activeWindowMs;
      else if(e.reason==='request_completed'||e.entity==='conversation')activeUntil=now()+POLICY.completionWindowMs;
      wanted=true;if(running)follow=true;else arm(POLICY.eventMs);
      return true;
    }
    function onMessage(message,sender){
      if(sender?.id!==runtime?.id||message?.type!=='CAE_CURRENT_ACTIVITY')return;
      activity(message);
    }
    runtime?.onMessage?.addListener(onMessage);
    function dispose(){stop();disposed=true;runtime?.onMessage?.removeListener?.(onMessage);}
    return Object.freeze({schedule:arm,refresh,activity,stop,dispose,isRunning:()=>running});
  }
  // An in-progress read may briefly contain an older prefix. Retain the user's
  // existing view until the API supplies the missing rows or a distinct branch.
  function regresses(previous,next){
    if(!previous||previous.id!==next?.id||!['pending','streaming'].includes(next.current?.status))return false;
    const a=previous.messages||[],b=next.messages||[];
    if(b.length>a.length)return false;
    let shorter=b.length<a.length;
    for(let i=0;i<b.length;i++){
      const before=a[i],after=b[i];if(before?.id!==after.id||before.role!==after.role)return false;
      const oldText=typeof before.textContent==='string'?before.textContent:String(before.content||'');
      const newText=typeof after.textContent==='string'?after.textContent:String(after.content||'');
      if(!oldText.startsWith(newText))return false;
      if(newText.length<oldText.length)shorter=true;
      const oldFiles=before.attachments||[],newFiles=after.attachments||[];
      if(newFiles.length>oldFiles.length||newFiles.some((f,j)=>f.key!==oldFiles[j]?.key||f.fileId!==oldFiles[j]?.fileId))return false;
      if(newFiles.length<oldFiles.length)shorter=true;
    }
    return shorter;
  }
  const api=Object.freeze({POLICY,create,regresses});root.CAECurrentConversation=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
