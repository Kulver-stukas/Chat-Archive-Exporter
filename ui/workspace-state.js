/* No persistent index. A page may only ask for exact provider IDs in its
 * current binding. Never promote a missing response to a missing chat. */
(function(root){
 'use strict';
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
   let currency=r?.state==='missing'?'missing':'unknown';
   if(saved){
    const local=Date.parse(m.updated),remote=Date.parse(c.updated);
    currency=Number.isFinite(local)&&Number.isFinite(remote)&&typeof c.archived==='boolean'&&typeof m.archived==='boolean'?
     local===remote&&m.title===c.title&&m.archived===c.archived&&String(m.projectId||'')===String(c.projectId||'')?'current':'outdated':'saved';
   }
   return {...p,currency,indexed:saved,integrity:saved?'verified':null,integrityCheckedAt:r?.at||null,
    integritySource:saved?'vault-v3':null,captureContractRevision:saved?m.captureContract:null,
    captureCoverage:saved?{conversation:!!m.captureContract}:null,captureComplete:null,
    note:[p.note,r?.state==='trash'?'In local Trash':!r?'Vault status unknown':''].filter(Boolean).join(' · ')};
  }
  return Object.freeze({observe,project,clear,invalidate,summary:()=>note});
 }
 root.CAEWorkspaceState=Object.freeze({evidence});
})(globalThis);
