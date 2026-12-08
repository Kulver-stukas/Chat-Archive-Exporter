'use strict';
// Per-origin named Web Locks simulation. FIFO, shared/exclusive, ifAvailable.
// No real browser authority: native Chromium tests exercise the same protocol.
function createFakeWebLocks(){
 const entries=new Map();
 const compatible=(e,mode)=>!e.active.length||mode==='shared'&&e.active.every(x=>x.mode==='shared');
 function pump(name,e){
  while(e.queue.length&&compatible(e,e.queue[0].mode)){
   const q=e.queue.shift();start(name,e,q);
  }
  if(!e.active.length&&!e.queue.length&&entries.get(name)===e)entries.delete(name);
 }
 function start(name,e,q){
  e.active.push(q);
  function finish(){e.active=e.active.filter(x=>x!==q);pump(name,e);}
  Promise.resolve().then(()=>q.fn({name,mode:q.mode})).then(v=>{finish();q.resolve(v);},err=>{finish();q.reject(err);});
 }
 return {request(name,options,fn){
  const mode=options?.mode||'exclusive',e=entries.get(name)||{active:[],queue:[]};
  entries.set(name,e);
  if(options?.ifAvailable&&(e.queue.length||!compatible(e,mode)))return Promise.resolve().then(()=>fn(null));
  return new Promise((resolve,reject)=>{e.queue.push({mode,fn,resolve,reject});pump(name,e);});
 }};
}
module.exports={createFakeWebLocks};
