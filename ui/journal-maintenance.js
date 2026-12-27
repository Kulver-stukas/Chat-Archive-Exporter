/* One contextual Tools module for all providers; no direct filesystem mutation. */
(function(root){'use strict';
function attach({descriptor,context,status}){const $=id=>document.getElementById(id),host=$('toolsJournal');if(!host)return null;
 let scope=null,report=null,busy=false,generation=0;
 const binding=()=>{const c=context();return c.verified&&c.accountId&&Number.isInteger(c.tabId)?{provider:descriptor.id,account:c.accountId,tabId:c.tabId,epoch:c.epoch,granted:c.vaultBound&&c.permission==='granted'}:null;};
 const equal=(a,b)=>!a&&!b||!!a&&!!b&&a.account===b.account&&a.tabId===b.tabId&&a.epoch===b.epoch&&a.granted===b.granted;
 function sync(){const next=binding();if(!equal(scope,next)){scope=next;generation++;report=null;busy=false;$('journalConfirmed').checked=false;$('journalStatus').textContent=scope?'Refresh to inspect the current Workspace.':'Verify Workspace first.';}
  $('journalRefresh').disabled=busy||!scope?.granted;$('journalEnable').disabled=busy||!scope?.granted||report?.enabled===true||!$('journalConfirmed').checked;$('journalPause').disabled=busy||!scope||report?.enabled===false;$('journalRun').disabled=busy||!scope?.granted||report?.enabled!==true;$('journalReport').disabled=busy||!report;}
 function paint(){if(!report)return;const c=report.physical,s=report.schedule,p=report.pending,g=report.group;
  $('journalStatus').textContent=(report.enabled?'Automatic maintenance enabled':'Automatic maintenance paused / not enabled')+(c?` · ${c.loose} loose · ${c.notebooks} notebooks · ${c.segments} segments · ${c.unknown} unknown`: '')+(p?` · Level ${p.level}: ${p.done}/${p.total} sources reviewed`: '')+(g?` · Journal group: ${g.remaining} notebooks remaining`: '')+(s?` · Last scheduler state: ${s.status}`:'');}
 async function run(action){sync();const b=scope;if(busy||!b||action!=='pause'&&!b.granted)return;const confirmed=action==='enable'&&$('journalConfirmed').checked;
  if(action==='enable'&&!confirmed)return;
  $('journalConfirmed').checked=false;
  const n=++generation;busy=true;sync();try{const r=await chrome.runtime.sendMessage({type:'CAE_ARCHIVE_JOB',kind:'journal',action,options:{provider:b.provider,account:b.account,tabId:b.tabId,confirmed}});if(n!==generation||!equal(b,binding()))return;if(!r?.ok)throw Error(r?.error||'Service journal unavailable.');report=r.result;paint();if(action==='enable'||action==='run')status('Journal maintenance scheduled; accepted archive jobs are not cancelled.');}catch(e){if(n===generation&&equal(b,binding()))$('journalStatus').textContent=String(e?.message||e);}finally{if(n===generation){busy=false;sync();}}}
 for(const [id,action] of [['journalRefresh','inspect'],['journalEnable','enable'],['journalPause','pause'],['journalRun','run']])$(id).addEventListener('click',()=>run(action));
 $('journalConfirmed').addEventListener('change',sync);$('journalReport').addEventListener('click',()=>{sync();if(report)root.CAEUIDiagnosticExport.downloadJSON(descriptor.id,'service-journal',{schema:'cae.service-journal-report.v1',extension_version:chrome.runtime.getManifest().version,...report});});sync();return {sync};
}
root.CAEUIJournalMaintenance=Object.freeze({attach});
})(globalThis);
