/* Shared metadata inventory UI for catalog-backed providers. Commands are
 * scoped to the verified tab; only the Worker owns job execution. */
(function(root){'use strict';
 const $=id=>document.getElementById(id),active=s=>s?.job?.active||['queued','running','waiting','paused'].includes(s?.job?.status);
 function attach({descriptor,context,status,onChange,onComplete}){
  const policy=root.CAEUIState.monitorSettingsPolicy(descriptor);if(!policy.files)return null;
  let revision=0,state=null,known=false,busy=false,generation=0,timer=null,draft=null,applying=false;
  const wanted=()=>state?.enabled===true||state?.enableAfter===true;const dirty=()=>draft!==null&&draft!==wanted();
  const same=c=>{const n=context();return n.epoch===c.epoch&&n.scope?.accountId===c.scope?.accountId&&n.tab?.id===c.tab?.id&&n.dir===c.dir;};
  const enabled=(id,v)=>{if($(id))$(id).disabled=!v;};
  async function call(action,c,extra={}){if(!c.scope||!same(c))throw Error('Workspace changed.');const r=await chrome.runtime.sendMessage(root.CAEUIState.archiveRequest('library',action,{provider:descriptor.id,account:c.scope.accountId,tabId:c.tab?.id,...(!c.vault?.dir&&!c.dir&&action!=='start'?{catalogV3:true}:{}),...extra}));if(!same(c))throw Error('Workspace changed.');if(!r?.ok||typeof r.result?.enabled!=='boolean')throw Error(r?.error||'Library status unavailable.');return r.result;}
  function controls(){const c=context(),bound=!!c.scope&&!!c.v3Root,model=root.CAEUIState.status.library(state,{known});
   if(!c.externalJobView&&$('libraryJobStatus'))$('libraryJobStatus').textContent=root.CAEUIState.status.librarySummary(model);
   if(!c.externalJobView&&$('libraryWarnings')){$('libraryWarnings').textContent=root.CAEUIState.status.logLines(model.logs,40).join('\n');$('libraryWarnings').classList.toggle('hidden',!model.logs.length);}
   root.CAEUIState.paintFileMonitorSettings(document,policy,{known,bound,busy:busy||applying||c.blocked,enabled:state?.enabled||state?.enableAfter,blocked:c.editable===false});
   const ready=known&&!busy&&!applying&&!c.blocked&&c.editable!==false;
   const resume=['paused','waiting','waiting_for_tab','permission_required','error','retry_wait','cooldown'].includes(state?.job?.status);
   enabled('libraryStop',ready&&(active(state)||!!state?.enabled));
   enabled('libraryResume',ready&&(bound||c.legacyJobBound)&&resume);
   $('libraryResume')?.classList.toggle('hidden',!resume);
   if($('libraryMonitor'))$('libraryMonitor').checked=dirty()?draft:wanted();
  }
  function publish(v,notify=true){if(!v||typeof v.enabled!=="boolean"){known=false;controls();return;}if(draft!==null&&draft===!!(v.enabled||v.enableAfter))draft=null;const before=state?.job?.status;state=v;known=true;controls();if(notify){revision++;onChange?.(v);}if(['queued','running','waiting'].includes(before)&&v.job?.status==='complete')onComplete?.();}
  function reset(){revision++;generation++;clearTimeout(timer);state=null;draft=null;known=busy=applying=false;controls();}
  async function refresh(){const c=context();if(!c.scope||busy||applying)return;const g=++generation;try{const v=await call('inspect',c);if(g===generation&&same(c))publish(v);}catch{if(g===generation&&same(c)){known=false;controls();onChange?.();}}}
  async function command(action,extra={}){const c=context();if(!c.scope||busy||applying||c.blocked||c.editable===false)return;
   const g=++generation,live=()=>g===generation&&same(c);
   busy=true;controls();onChange?.();
   try{
    const v=await call(action,c,extra);
    if(!live())return;
    const next=action==='start'?v:await call('inspect',c);
    if(!live())return;
    publish(next);
    status(action==='start'?'Metadata inventory accepted.':action==='stop'?'Library monitoring paused.':'Library settings applied.');
    return v;
   }finally{if(g===generation){busy=false;controls();onChange?.();}}
  }
  const run=(fn)=>Promise.resolve().then(fn).catch(e=>status(String(e.message||e)));
  $('libraryMonitor')?.addEventListener('change',()=>{const desired=$('libraryMonitor').checked;draft=desired;controls();onChange?.();});$('libraryStop')?.addEventListener('click',()=>run(()=>command('stop')));$('libraryResume')?.addEventListener('click',()=>run(()=>command('resume')));
  chrome.storage.onChanged?.addListener((changes,area)=>{const c=context();if(area==='local'&&c.scope&&['cae.v3.catalog.monitor.','cae.catalog-job.v1.'].some(k=>Object.hasOwn(changes,k+JSON.stringify([descriptor.id,c.scope.accountId])))){clearTimeout(timer);timer=setTimeout(refresh,500);}});
  return {refresh,reset,controls,dirty,revision:()=>revision,sync(v){if(!busy&&!applying){generation++;publish(v,false);}},stage(v){draft=v;controls();},discard(){draft=null;controls();},setApplying:value=>{applying=value;if(value){generation++;revision++;}controls();},desired:()=>dirty()?draft:wanted(),accept:(v,lane)=>{if(!v)return;if(['effective','pending'].includes(lane?.state))draft=null;publish(v);},start:()=>command('start'),state:()=>state,known:()=>known&&!busy};
 }
 root.CAEUICatalogMonitor={attach};
})(globalThis);
