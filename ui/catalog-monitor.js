/* Shared metadata inventory UI for catalog-backed providers. Commands are
 * scoped to the verified tab; only the Worker owns job execution. */
(function(root){'use strict';
 const $=id=>document.getElementById(id),active=s=>['queued','running','waiting','paused'].includes(s?.job?.status);
 function attach({descriptor,context,status,onChange,onComplete}){
  const policy=root.CAEUIState.monitorSettingsPolicy(descriptor);if(!policy.files)return null;
  const compact=document.body.dataset.surface==='popup';let state=null,known=false,busy=false,generation=0,timer=null,draft=null;
  const wanted=()=>state?.enabled===true||state?.enableAfter===true;const dirty=()=>compact&&draft!==null&&draft!==wanted();
  const same=c=>{const n=context();return n.epoch===c.epoch&&n.scope?.accountId===c.scope?.accountId&&n.tab?.id===c.tab?.id;};
  const enabled=(id,v)=>{if($(id))$(id).disabled=!v;};
  async function call(action,c,extra={}){if(!c.scope||!same(c))throw Error('Workspace changed.');const r=await chrome.runtime.sendMessage({type:'CAE_ARCHIVE_JOB',kind:'library',action,options:{provider:descriptor.id,account:c.scope.accountId,tabId:c.tab.id,...extra}});if(!same(c))throw Error('Workspace changed.');if(!r?.ok||typeof r.result?.enabled!=='boolean')throw Error(r?.error||'Library status unavailable.');return r.result;}
  function controls(){const c=context(),bound=!!c.scope&&c.vault?.permission==='granted'&&!c.vault?.repairing,model=root.CAEUIState.status.library(state,{known});
   if($('libraryJobStatus'))$('libraryJobStatus').textContent=root.CAEUIState.status.librarySummary(model);
   if($('libraryWarnings')){$('libraryWarnings').textContent=root.CAEUIState.status.logLines(model.logs,40).join('\n');$('libraryWarnings').classList.toggle('hidden',!model.logs.length);}
   root.CAEUIState.paintFileMonitorSettings(document,policy,{known,bound,busy,enabled:state?.enabled||state?.enableAfter,blocked:false});enabled('libraryStop',known&&!busy&&(active(state)||!!state?.enabled));enabled('libraryResume',known&&!busy&&bound&&['paused','waiting'].includes(state?.job?.status));$('libraryResume')?.classList.toggle('hidden',!['paused','waiting'].includes(state?.job?.status));
   if($('libraryMonitor'))$('libraryMonitor').checked=dirty()?draft:wanted();if($('libraryMonitorOnStart'))$('libraryMonitorOnStart').checked=state?.monitorOnStart===true;
  }
  function publish(v){const before=state?.job?.status;state=v;known=true;controls();onChange?.();if(['queued','running','waiting'].includes(before)&&v.job?.status==='complete')onComplete?.();}
  function reset(){generation++;clearTimeout(timer);state=null;draft=null;known=busy=false;controls();}
  async function refresh(){const c=context();if(!c.scope||busy)return;const g=++generation;try{const v=await call('inspect',c);if(g===generation&&same(c))publish(v);}catch{if(g===generation&&same(c)){known=false;controls();onChange?.();}}}
  async function command(action,extra={}){const c=context();if(!c.scope||busy)return;generation++;busy=true;controls();try{const v=await call(action,c,extra);if(same(c)){publish(v);status(action==='start'?'Metadata inventory accepted.':action==='stop'?'Library monitoring paused.':'Library settings applied.');}return v;}finally{if(same(c)){busy=false;controls();refresh().catch(()=>{});}}}
  const run=(fn)=>Promise.resolve().then(fn).catch(e=>status(String(e.message||e)));
  $('libraryMonitorOnStart')?.addEventListener('change',()=>{const value=$('libraryMonitorOnStart').checked;run(()=>command('configure',{monitorOnStart:value}));});$('libraryMonitor')?.addEventListener('change',()=>{const desired=$('libraryMonitor').checked;if(compact){draft=desired;controls();onChange?.();}else run(()=>command('monitor',{enabled:desired}));});$('libraryStop')?.addEventListener('click',()=>run(()=>command('stop')));$('libraryResume')?.addEventListener('click',()=>run(()=>command('resume')));
  chrome.storage.onChanged?.addListener((changes,area)=>{const c=context();if(area==='local'&&c.scope&&Object.hasOwn(changes,'cae.catalog-job.v1.'+JSON.stringify([descriptor.id,c.scope.accountId]))){clearTimeout(timer);timer=setTimeout(refresh,500);}});
  return {refresh,reset,controls,dirty,apply:async()=>{if(!dirty())return true;const value=draft,v=await command('monitor',{enabled:value});if(v){draft=null;controls();onChange?.();return true;}return false;},start:()=>command('start'),state:()=>state,known:()=>known};
 }
 root.CAEUICatalogMonitor={attach};
})(globalThis);
