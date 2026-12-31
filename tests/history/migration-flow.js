/* Migration assistant: presentation only; the worker verifies all writes. */
(function(root){
'use strict';
const actions=new Set(['reuse_original','verify_or_reuse','refresh_chat','copy_chat','verify_or_copy_chat']);
function eligible(plan){
  return plan?.schema==='cae.legacy-import-plan.v1'&&plan.cleanup_enabled===false&&
    !!(plan.entries?.some(row=>actions.has(row.action))||plan.library?.status==='verified');
}
function stage({verified=false,reviewAllowed=false,otherJob=false,reviewing=false,preparing=false,submitting=false,
  plan=null,bound=false,confirmed=false,prepared=false,sessionReady=false,job=null}={}){
  if(job?.active)return 'importing';
  if(job&&['completed','completed_with_warnings'].includes(job.status))return 'complete';
  if(job&&['cancelled','failed'].includes(job.status))return 'interrupted';
  if(!verified)return 'waiting';
  if(preparing)return 'preparing';
  if(reviewing)return 'reviewing';
  if(submitting)return 'submitting';
  if(otherJob||!reviewAllowed)return 'waiting';
  if(!bound||!plan)return 'review';
  if(!eligible(plan))return 'blocked';
  return confirmed&&prepared&&sessionReady&&plan.execution_enabled?'ready':'confirm';
}
function canonical(x){
  if(Array.isArray(x))return x.map(canonical);
  if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));
  return x;
}
function stableRows(rows){return (rows||[]).map(canonical).map(x=>JSON.stringify(x)).sort();}
function fingerprint(p){
  // Ignore only transient writer claims and generated time; never silently
  // approve a changed set of records, destinations, findings or Library evidence.
  return JSON.stringify(canonical({schema:p.schema,provider:p.provider,account:p.account_id,
    target:p.target_prefix,sources:[...(p.source_prefixes||[])].sort(),entries:stableRows(p.entries),
    issues:stableRows((p.issues||[]).filter(x=>x.code!=='legacy_writer_claim')),
    counts:p.counts,library:p.library,settings:p.settings,projects:stableRows(p.projects),cleanup:p.cleanup_enabled}));
}
function summary(p,live=true){
  const c=p.counts,parts=[];
  if(c.reuse_originals)parts.push(c.reuse_originals+' originals to copy ('+Math.round(c.reuse_bytes/1048576)+' MiB)');
  if(c.refresh_chats)parts.push(c.refresh_chats+' chats to refresh');
  if(c.copy_chats)parts.push(c.copy_chats+' historical chats to copy');
  if(c.already_v2)parts.push(c.already_v2+' records already in v2');
  const retained=[];
  if(c.retained)retained.push(c.retained+' indexed records');
  if(c.unindexed)retained.push(c.unindexed+' unindexed files');
  let text=(parts.length?parts.join(' · ')+'. ':'')+
    (retained.length?retained.join(' and ')+' will remain in v1; no individual decisions needed. ':'');
  if(p.library?.status==='verified')text+='Library catalog: '+p.library.items+' records will be restored. ';
  else if(p.library?.status==='legacy_modified')text+='The legacy Library catalog changed after its indexed checksum; it will be retained. Start a new Library inventory after import. ';
  else if(p.library?.status&&p.library.status!=='not_found')text+='The legacy Library catalog could not be verified and will be retained. Start a new inventory after import. ';
  if(!live)text+='Live conversation list unavailable; only verified local copies are proposed. ';
  if(!eligible(p))return text+'No verified records are eligible. Review the diagnostic details.';
  return text+(p.execution_enabled?'Review complete. No archive files written.':'Writer activity detected. Stop other writers and confirm to check again.');
}
const api={eligible,stage,fingerprint,summary};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CAEMigrationFlow=Object.freeze(api);
})(globalThis);
