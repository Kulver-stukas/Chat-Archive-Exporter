/* Plan, single in-flight payload and proofs are separate IndexedDB entries.
 * A transaction commits the cursor evidence and drops the payload together. */
(function(root){
'use strict';
const {requireOK}=root.CAERebuildProcess;
async function open(){
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('cae-rebuild-v1',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('sessions');
  req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
 });
 function tx(mode,work){
  return new Promise((resolve,reject)=>{
   const t=db.transaction('sessions',mode),store=t.objectStore('sessions');
   let result,problem;
   t.oncomplete=()=>resolve(result);
   t.onabort=()=>reject(problem||t.error||Error('Checkpoint unavailable'));
   const read=(req,fn)=>{req.onsuccess=()=>{try{result=fn(req.result)}catch(e){problem=e;t.abort()}}};
   work(store,read);
  });
 }
 const get=k=>tx('readonly',(s,r)=>r(s.get(k),x=>x));
 function session(id,initial){
  const key=['session',id],stage=['payload',id],manifest=['plan',id];
  function save(previous,fields,action=()=>{}){
   return tx('readwrite',(s,r)=>r(s.get(key),v=>{
    requireOK((v?.revision??0)===(previous?.revision??0),'STALE_ACTION');
    const next={...(v||initial()),...fields,revision:(v?.revision??0)+1};
    if(!v){
     s.add(next.selection,manifest);delete next.selection;
     next.schema='cae.rebuild.v1';
    }
    action(s);s.put(next,key);return next;
   }));
  }
  return {
   async load(){
    const v=await get(key);
    if(!v)return null;
    const selection=await get(manifest);
    requireOK(v.schema==='cae.rebuild.v1'&&Array.isArray(selection)&&selection.length<=10000,'INVALID_CHECKPOINT');
    return {...v,selection};
   },
   begin:plan=>save(null,{fingerprint:plan.fingerprint,pending:null}),
   proofs:()=>tx('readonly',(s,r)=>r(s.getAll(IDBKeyRange.bound(['proof',id],['proof',id,[]])),items=>new Map(items.map(x=>[x.op,x.proof])))),
   async staged(v,op){
    if(!v.pending)return null;
    const row=await get(stage);
    requireOK(row?.op===op&&row.digest===root.CAEArtifactObservation.digest(row.payload));
    return row.payload;
   },
   stage:(v,op,payload)=>save(v,{pending:op},s=>s.add({op,payload,digest:root.CAEArtifactObservation.digest(payload)},stage)),
   accept:(v,op,proof)=>save(v,{pending:null},s=>{s.add({op,proof},['proof',id,op]);s.delete(stage)}),
   finish:(v,counts,deferred)=>save(v,{counts,deferredCount:deferred.size}),
   forget:v=>tx('readwrite',(s,r)=>r(s.get(key),current=>{
    requireOK(current&&current.revision===v.revision,'STALE_ACTION');
    s.delete(key);s.delete(manifest);s.delete(stage);s.delete(IDBKeyRange.bound(['proof',id],['proof',id,[]]));
   }))
  };
 }
 return {session,close:()=>db.close()};
}
root.CAERebuildStore={open};
})(globalThis);
