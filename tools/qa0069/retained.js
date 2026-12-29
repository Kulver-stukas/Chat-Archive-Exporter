// Run in a visible extension document of an isolated synthetic QA profile.
// Compare the local digests on screen. Do not include either digest in reports.
(async()=>{
 const name='cae-manual-exports-v2';
 if(!(await indexedDB.databases()).some(d=>d.name===name))return {baseline:'missing'};
 const db=await new Promise((resolve,reject)=>{
  const r=indexedDB.open(name);
  r.onupgradeneeded=()=>r.transaction.abort();
  r.onerror=()=>reject(Error('Existing test database unavailable'));
  r.onsuccess=()=>resolve(r.result);
 });
 const get=r=>new Promise((ok,err)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>err(Error('Read failed'));});
 const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
 try{
  const names=['jobs','handles','entries','controls'],tx=db.transaction(names,'readonly');
  const [jobs,keys,entries,controls]=await Promise.all(names.map(n=>{
   const os=tx.objectStore(n);return get(n==='handles'?os.getAllKeys():os.getAll());
  }));
  const held=jobs.filter(j=>j.destination==='vault'&&j.dialogue_backend!=='vault-v3-fsa'||
    j.mode==='migration'||j.migration||j.items?.some(x=>x.localArchive===true));
  const ids=new Set(held.map(j=>j.id)),links=keys.filter(k=>ids.has(k)),bytes=[];
  for(const e of entries)if(ids.has(e.jobId)){
   const {blob,...rest}=e;
   bytes.push([rest,blob instanceof Blob?await hash(await blob.arrayBuffer()):null]);
  }
  const sessions=(await chrome.storage.local.getKeys()).filter(k=>k.startsWith('cae.migration-session.v1.')).sort();
  const state=await chrome.storage.local.get(sessions);
  const pending=held.filter(j=>!['cancelled','completed','completed_with_warnings','completed_not_saved','failed'].includes(j.status));
  const digest=await hash(new TextEncoder().encode(JSON.stringify([held,links,bytes,controls.filter(c=>ids.has(c.jobId||c.id)),sessions.map(k=>state[k])])));
  return {held:held.length,pending:pending.length,handles:links.length,staged:bytes.length,sessions:sessions.length,localOnly:digest};
 }finally{db.close();}
})()
