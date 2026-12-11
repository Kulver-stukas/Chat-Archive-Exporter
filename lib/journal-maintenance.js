/* Common low-priority, provider-neutral scheduled maintenance lane.
 * A browser-local opt-in is pinned to a registered physical Workspace.
 * No account/tab discovery, permission prompts or provider network requests. */
(function(root){'use strict';
const ALARM='cae-service-journal-v1',KEY='cae.service-journal-schedule.v1',HOUR=3600000,MINUTE=60000;
function create({writers,storage,alarms,now=()=>Date.now()}){
 const serial=root.CAEArchiveJobRuntime.serial(),key=(p,a)=>JSON.stringify([p,a]);
 async function load(){const x=(await storage.get(KEY))[KEY];return x&&typeof x==='object'&&!Array.isArray(x)?x:{};}
 async function save(s){await storage.set({[KEY]:s});}
 async function scopes(){const out=[];for(const {provider,writer} of writers())try{for(const account of await writer.journalAccounts())out.push({provider,account,writer});}catch(e){console.warn('Service journal scope unavailable',e?.code||e?.name);}return out;}
 const arm=root.CAEArchiveJobRuntime.periodic({name:ALARM,minutes:1,alarms:()=>alarms,needed:async()=>!!(await scopes()).length});
 const startup=()=>serial(async()=>{await arm();});
 function safeResult(r){const out={status:/^[a-z_]+$/.test(r?.status||'')?r.status:'error'};for(const k of ['removed','retained','staged','staged_notebooks','scanned','loose','eligible','unknown'])if(Number.isSafeInteger(r?.[k])&&r[k]>=0)out[k]=r[k];return out;}
 async function tick(){return serial(async()=>{
   const rows=await scopes(),s=await load(),at=now(),allowed=new Set(rows.map(r=>key(r.provider,r.account)));for(const k of Object.keys(s))if(!allowed.has(k))delete s[k];
   const due=rows.filter(r=>(s[key(r.provider,r.account)]?.next_at||0)<=at).sort((a,b)=>(s[key(a.provider,a.account)]?.next_at||0)-(s[key(b.provider,b.account)]?.next_at||0)||key(a.provider,a.account).localeCompare(key(b.provider,b.account)));
   const row=due[0];if(!row){await save(s);await arm();return null;}
   const id=key(row.provider,row.account);s[id]={...s[id],status:'running',last_at:at,next_at:at+MINUTE};await save(s);
   // One bounded step per alarm. Persist watchdog before entering the Writer;
   // a worker restart can continue the disk checkpoint without losing scope.
   let result;try{result=await row.writer.compactJournal(row.account);}catch(e){result={status:e?.code==='VAULT_BUSY'?'busy':e?.code==='JOURNAL_REVIEW_REQUIRED'?'review_required':e?.code==='VAULT_PERMISSION_REQUIRED'||e?.name==='NotAllowedError'?'permission_required':'error',more:e?.code==='VAULT_BUSY'};}
   s[id]={...safeResult(result),last_at:now(),next_at:now()+(result.more===true?MINUTE:HOUR)};await save(s);await arm();return s[id];
 });}
 async function request(provider,account){return serial(async()=>{const s=await load(),id=key(provider,account);s[id]={status:'queued',last_at:null,next_at:0};await save(s);await arm();return s[id];});}
 async function inspect(provider,account){return (await load())[key(provider,account)]||null;}
 return Object.freeze({ALARM,startup,tick,request,inspect});
}
const api={create};if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CAEJournalMaintenance=api;
})(globalThis);
