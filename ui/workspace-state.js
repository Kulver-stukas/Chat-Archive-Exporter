/* No persistent index. A page may only ask for exact provider IDs in its
 * current binding. Never promote a missing response to a missing chat. */
(function(root){
 'use strict';
 // List timestamps are not always in the same representation as CSD.
 // Never pass Unix numbers (or malformed numeric text) to Date.parse.
 function instant(value){
  const s=typeof value==='string'?value.trim():'';
  if(typeof value==='number'||/^\d+(?:\.\d+)?$/.test(s)){
   const n=Number(value);
   if(!Number.isFinite(n)||n<=0)return NaN;
   return new Date(n<1e11?n*1000:n).getTime();
  }
  const iso=/^(\d{4}-\d\d-\d\d)T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)$/i.exec(s);
  if(!iso)return NaN;
  const day=new Date(iso[1]+'T00:00:00Z');
  return Number.isFinite(day.getTime())&&day.toISOString().startsWith(iso[1])?Date.parse(s):NaN;
 }
 function compare(c,m,required){
  const local=instant(m.updated),remote=instant(c.updated);
  const time=Number.isFinite(local)&&Number.isFinite(remote);
  const archive=typeof c.archived==='boolean'&&typeof m.archived==='boolean'&&c.archiveStateKnown!==false;
  const project=c.projectMembershipKnown!==false&&c.containerObserved!==false;
  const title=typeof c.title==='string'&&typeof m.title==='string';
  const type=typeof c.updated==='number'?'number':typeof c.updated==='string'&&/^\d+(?:\.\d+)?$/.test(c.updated.trim())?'numeric-text':Number.isFinite(remote)?'iso':'unknown';
  const eq=(known,equal)=>known?Number(equal):null;
  // Only comparison flags may reach diagnostics. No identifiers or raw fields.
  const checks={type,time:eq(time,local===remote),archive:eq(archive,m.archived===c.archived),
   project:eq(project,String(m.projectId||'')===String(c.projectId||'')),title:eq(title,m.title===c.title),
   contract:eq(!!required,m.captureContract===required)};
  const unknown=!time?'revision time':!archive?'archive state':!project?'project membership':!title?'title':'';
  const changed=[checks.time,checks.archive,checks.project,checks.title].includes(0);
  return {checks,currency:changed?'outdated':unknown?'saved':'current',
   note:unknown?'Cannot fully compare · '+unknown+' unavailable':''};
 }
 function evidence(read,active){
  let serial=0,token=null,items=new Map(),paint=null,note='',timer;
  function clear(){
   ++serial;token=null;items.clear();note='';clearTimeout(timer);
  }
  function invalidate(){
   clear();
   timer=setTimeout(()=>paint?.(),180);
  }
  function observe(rows,live,redraw){
   paint=redraw;
   if(!live||!active()){clear();return;}
   const ids=[...new Set(rows.filter(x=>!x.localOnly&&typeof x.id==='string'&&/^[a-zA-Z0-9_-]{8,120}$/.test(x.id)).map(c=>c.id))];
   const key=JSON.stringify(ids);
   if(token===key)return;
   clear();token=key;
   const ticket=serial,valid=()=>ticket===serial&&active();
   if(!ids.length)return;
   note='Checking local Vault…';
   (async()=>{
    let known=0;
    for(let i=0;i<ids.length;i+=32){
     const batch=ids.slice(i,i+32);
     let result;
     try{result=await read(batch);}catch{}
     if(!valid())return;
     if(result?.schema!=='cae.chat-evidence.v1'||result.rows?.length!==batch.length||
      batch.some((id,j)=>result.rows[j]?.id!==id)){
      note='Incomplete Vault check. Unread chats have unknown status.';redraw();return;
     }
     for(const r of result.rows){
      if(['missing','trash'].includes(r.state)||r.state==='verified'&&r.revision&&r.summary){
       items.set(r.id,{...r,at:result.checkedAt});known++;
      }
     }
     note=i+32<ids.length?'Checking local Vault · '+known+'/'+ids.length:
      known<ids.length?'Partial Vault check · '+known+'/'+ids.length:'';
     if(i+32>=ids.length||i===0)redraw();
     if(!valid())return;
    }
   })();
  }
  function project(c,p){
   const r=active()&&items.get(c.id),m=r?.summary;
   const saved=r?.state==='verified';
   const comparison=saved?compare(c,m,p.requiredCaptureContract):null;
   const currency=comparison?.currency||(r?.state==='missing'?'missing':'unknown');
   return {...p,currency,checks:comparison?.checks,indexed:saved,integrity:saved?'verified':null,integrityCheckedAt:r?.at||null,
    integritySource:saved?'vault-v3':null,captureContractRevision:saved?m.captureContract:null,
    captureCoverage:saved?{conversation:!!m.captureContract}:null,captureComplete:null,
    note:[p.note,comparison?.note,r?.state==='trash'?'In local Trash':!r?'Vault status unknown':''].filter(Boolean).join(' · ')};
  }
  return Object.freeze({observe,project,clear,invalidate,summary:()=>note});
 }
 root.CAEWorkspaceState=Object.freeze({evidence});
})(globalThis);
