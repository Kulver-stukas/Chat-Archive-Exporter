/* Browser-capable implementation of the typed artifact Storage Port.
 * Development roots only. No automatic initialization, V2 fallback, provider
 * API, job scheduling, or independent writer. FSA is not an OS CAS primitive. */
(function(root){'use strict';
 const A=()=>root.CAEArtifactObservation,C=()=>root.CAECSDArtifact;
 const ROOT_SCHEMA='cae.vault.v3.experimental',RECEIPT_SCHEMA='cae.vault.v3.generation.v1';
 const HEAD_LIMIT=4096,BYTE_LIMIT=48*1024*1024,RECEIPT_LIMIT=64*1024;
 const encode=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);
 const json=x=>encode(JSON.stringify(x,null,2)+'\n'),sha=b=>root.ChatArchiveHash.hex(b);
 const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x),uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
 const fail=(message,code='V3_INTEGRITY')=>{throw Object.assign(Error(message),{code});};
 const missing=e=>e?.name==='NotFoundError';
 const integrity=e=>['V3_INTEGRITY','V3_LIMIT','CSD_SCHEMA','CSD_HASH','CSD_VERSION','CSD_LIMIT','OBSERVATION_HASH','OBSERVATION_VERSION','OBSERVATION_LIMIT','OBSERVATION_INVALID'].includes(e?.code)||e?.name==='TypeMismatchError';
 const get=async(fn)=>{try{return await fn();}catch(e){if(missing(e))return null;throw e;}};
 const dir=(h,name,create=false)=>get(()=>h.getDirectoryHandle(name,{create}));
 const file=(h,name,create=false)=>get(()=>h.getFileHandle(name,{create}));
 const sameScope=(s,i)=>['providerId','workspaceId','namespace'].every(k=>s[k]===i[k]);
 const seq=n=>String(n).padStart(8,'0')+'.json';
 async function names(h,limit){const rows=[];for await(const [name,entry] of h.entries()){if(rows.length>=limit)fail('Directory review limit exceeded.','V3_LIMIT');rows.push({name,kind:entry.kind});}return rows;}
 async function bytes(h,name,max){
  const f=await file(h,name);if(!f)return null;
  const a=await f.getFile();if(a.size>max)fail('File exceeds read budget.','V3_LIMIT');
  const b=new Uint8Array(await a.arrayBuffer()),after=await f.getFile();
  if(b.length!==a.size||after.size!==a.size||after.lastModified!==a.lastModified)fail('File changed during read.');
  return b;
 }
 function parse(b){try{return JSON.parse(decode(b));}catch{fail('Malformed storage JSON.');}}
 const matches=(b,expected)=>b===null?expected===null:sha(b)===expected;
 // Caller holds the existing common writer guard. FSA close publishes a
 // replacement; an interrupted create may leave an empty placeholder.
 // Never treat an existing empty file as an absent file or remove it on error.
 async function replace(h,name,value,expected,max,check){
  await check();
  let before=await bytes(h,name,max);
  if(!matches(before,expected))return false;
  const f=await file(h,name,true);
  let w;
  try{
   w=await f.createWritable({mode:'exclusive'});
   // Validate again while the stream is open. For a new name FSA creates a
   // zero-byte placeholder before the swap stream is opened.
   await check();
   const current=await bytes(h,name,max),same=await f.isSameEntry(await file(h,name));
   if(!same||(before===null?current?.length!==0:!matches(current,expected))){await w.abort();return false;}
   await w.write(value);await check();
   const finalBefore=await bytes(h,name,max);
   const live=await file(h,name);
   if(!live||!await f.isSameEntry(live)||!(before===null?finalBefore?.length===0:matches(finalBefore,expected))){await w.abort();return false;}
   await w.close();w=null;
   await check();
   return matches(await bytes(h,name,max),sha(value));
  }catch(e){try{await w?.abort();}catch{}throw e;}
 }
 function validateAccess(access,scope){
  if(access?.development!==true||access.dir?.kind!=='directory'||typeof access.check!=='function'||
   access.writer?.storage?.providerId!==scope.providerId||typeof access.writer.withArtifactGuard!=='function'||
   !access.writer.storage.validAccount(scope.workspaceId))fail('Explicit development binding required.','V3_UNSUPPORTED');
 }
 async function permission(h,mode){if(typeof h.queryPermission!=='function'||await h.queryPermission({mode})!=='granted')fail('Vault permission not granted.','VAULT_PERMISSION_REQUIRED');}
 async function initialize(access,scope){
  validateAccess(access,scope);const h=access.dir;
  // Provision separately, only on a new empty directory. No marker probing
  // creates files. Initialization interruption is a separate explicit review.
  const unlock=await access.writer.acquireLock(true);
  if(!unlock)fail('Writer busy.','VAULT_BUSY');
  try{
   const check=async()=>{await access.check();await permission(h,'readwrite');};
   await check();if((await names(h,1)).length)fail('Use a new empty disposable root.','V3_UNSUPPORTED');
   const meta=await dir(h,'.cae',true);await dir(meta,'records',true);
   const marker={schema:ROOT_SCHEMA,schema_version:3,purpose:'development-only',root_id:root.crypto.randomUUID()};
   if(!(await replace(meta,'vault.json',json(marker),null,RECEIPT_LIMIT,check)))fail('Root marker not published.');
   return marker;
  }finally{await unlock();}
 }
 async function opened(scope,access){
  validateAccess(access,scope);const h=access.dir;
  const checkAccess=async(mode='read')=>{await access.check();await permission(h,mode);};
  await checkAccess();
  const meta=await dir(h,'.cae'),markerBytes=meta&&await bytes(meta,'vault.json',RECEIPT_LIMIT);
  if(!markerBytes)fail('No experimental v3 marker.','V3_UNSUPPORTED');
  const marker=parse(markerBytes);
  if(marker?.schema!==ROOT_SCHEMA||marker.schema_version!==3||marker.purpose!=='development-only'||!uuid(marker.root_id)||Object.keys(marker).length!==4)fail('Unsupported root; V2 and production roots refused.','V3_UNSUPPORTED');
  if(access.rootId!==undefined&&access.rootId!==marker.root_id)fail('Pinned Vault marker changed.','V3_ROOT_CHANGED');
  const records=await dir(meta,'records');if(!records)fail('Missing record directory.');
  async function layout(){
   const top=await names(h,16),controls=await names(meta,16);
   const allowed=new Set(['records','writer.lock','maintenance-claims','integrity-recovery','repair-stage','readable-stage']);
   if(top.length!==1||top[0].name!=='.cae'||top[0].kind!=='directory'||
      controls.some(x=>x.name==='vault.json'?x.kind!=='file':!allowed.has(x.name)||x.kind!=='directory'))
    fail('Mixed or unknown experimental root; review required.','V3_UNSUPPORTED');
  }
  await layout();
  const assertBound=async(mode='read')=>{
   await checkAccess(mode);
   const current=await dir(h,'.cae'),r=current&&await dir(current,'records');
   if(!current||!r||!await meta.isSameEntry(current)||!await records.isSameEntry(r)||!matches(await bytes(current,'vault.json',RECEIPT_LIMIT),sha(markerBytes)))fail('Root marker or directory changed.','V3_ROOT_CHANGED');
   await layout();
   if(mode==='readwrite'&&await dir(current,'writer.lock'))fail('Reference filesystem writer guard present.','VAULT_BUSY');
  };
  const bound=id=>{if(!sameScope(scope,A().identity(id)))fail('Artifact outside bound observation namespace.','OBSERVATION_SCOPE');};
  const locate=async(id,create=false)=>{
   const key=A().digest(id),base=await dir(records,key,create);if(!base)return null;
   const receipts=await dir(base,'receipts',create),payloads=await dir(base,'payloads',create);
   if(!receipts||!payloads){
    if(receipts&&(await names(receipts,HEAD_LIMIT)).length)fail('Missing published payload directory.');
    return null;
   }
   return {key,base,receipts,payloads};
  };
  async function assertLocation(loc,id){
   const fresh=await locate(id);
   if(!fresh||!await loc.base.isSameEntry(fresh.base)||!await loc.receipts.isSameEntry(fresh.receipts)||!await loc.payloads.isSameEntry(fresh.payloads))fail('Artifact record directory changed.','V3_ROOT_CHANGED');
  }
  async function chain(loc,id){
   if(!loc)return [];
   const rows=(await names(loc.receipts,HEAD_LIMIT)).sort((a,b)=>a.name.localeCompare(b.name)),result=[];let prior=null;
   for(const [i,x] of rows.entries()){
    if(x.kind!=='file'||x.name!==seq(i+1))fail('Missing, duplicate or unknown receipt generation.');
    const row=parse(await bytes(loc.receipts,x.name,RECEIPT_LIMIT));
    if(!row||Object.keys(row).sort().join(',')!=='bytes,generation,identity,previous,revision,root_id,schema,semantic_sha256,sha256'||
       row.schema!==RECEIPT_SCHEMA||row.root_id!==marker.root_id||row.generation!==i+1||row.previous!==prior||
       !hex(row.revision)||!hex(row.sha256)||!hex(row.semantic_sha256)||!Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>BYTE_LIMIT)
     fail('Invalid generation receipt.');
    try{A().identity(row.identity);}catch{fail('Invalid receipt identity.');}
    const {revision,...fields}=row;
    if(!A().sameIdentity(row.identity,id)||A().digest(row.identity)!==loc.key||A().digest(fields)!==revision)fail('Receipt identity or digest mismatch.');
    prior=revision;result.push(row);
   }
   return result;
  }
  async function payload(loc,row){
   const value=await bytes(loc.payloads,row.revision+'.csd.json',BYTE_LIMIT);
   if(!value||value.length!==row.bytes||sha(value)!==row.sha256)fail('Committed payload missing or corrupt.');
   let record,text;
   try{text=decode(value);record=C().parse(text);}catch{fail('Invalid committed CSD.');}
   if(record.schema!==C().SCHEMA||!A().sameIdentity(row.identity,record.artifact.identity)||row.semantic_sha256!==record.artifact.revision.semanticSha256)fail('Committed CSD identity or semantic digest mismatch.');
   return {revision:row.revision,text,record,receipt:row};
  }
  async function read(id,revision=null){
   bound(id);await assertBound();
   try{
    const loc=await locate(id),rows=await chain(loc,id),row=revision===null?rows.at(-1):rows.find(r=>r.revision===revision);
    if(!row)return null;
    const result=await payload(loc,row);await assertLocation(loc,id);await assertBound();return result;
   }catch(e){if(integrity(e))return {state:'corrupt',error:e.code||e.name};throw e;}
  }
  // Receipt-only inventory for an offline derived index. This is not
  // canonical content verification or an atomic snapshot. A consumer must
  // wait for the terminal frame and re-read the selected payload before use.
  async function* scanHeads(kind,{batchSize=128}={}){
   await assertBound();const inventory=(await names(records,50000)).sort((a,b)=>a.name.localeCompare(b.name));
   const fingerprint=A().digest(inventory);let batch=[],receiptsRead=0;
   for(const entry of inventory){
    if(entry.kind!=='directory'||!hex(entry.name))fail('Unknown record directory.');
    const base=await dir(records,entry.name),receipts=base&&await dir(base,'receipts');
    const first=receipts&&await bytes(receipts,seq(1),RECEIPT_LIMIT);
    if(!first)fail('Record without verified initial receipt.','V3_UNRESOLVED');
    const row=parse(first);let id;try{id=A().identity(row.identity);}catch{fail('Unknown record identity.');}
    const {revision,...fields}=row;
    if(A().digest(id)!==entry.name||row.root_id!==marker.root_id||row.schema!==RECEIPT_SCHEMA||row.generation!==1||row.previous!==null||!hex(revision)||A().digest(fields)!==revision)fail('Initial receipt evidence invalid.');
    if(!sameScope(scope,id)||kind!==id.kind)continue;
    const loc=await locate(id),rows=await chain(loc,id),head=rows.at(-1);
    if(!head)fail('Record head missing.');
    receiptsRead+=rows.length;if(receiptsRead>200000)fail('Receipt review limit exceeded.','V3_LIMIT');
    await assertLocation(loc,id);
    batch.push({identity:id,revision:head.revision,generation:head.generation,bytes:head.bytes,sha256:head.sha256,semanticSha256:head.semantic_sha256});
    if(batch.length===batchSize){await assertBound();yield {rows:batch,complete:false};batch=[];}
   }
   if(batch.length){await assertBound();yield {rows:batch,complete:false};}
   // Detect inventory changes during the scan; existing generations may
   // still advance independently. Never claim this is a coherent snapshot.
   await assertBound();
   if(A().digest((await names(records,50000)).sort((a,b)=>a.name.localeCompare(b.name)))!==fingerprint)fail('Record inventory changed during head scan.','V3_INDEX_CHANGED');
   yield {rows:[],complete:true};
  }
  // Bounded development enumeration; derive identities from verified
  // receipts, not from human-readable filenames. Until the generation index
  // is qualified, a full chain/head read is required and an unknown pending
  // directory is not evidence of an empty archive.
  async function enumerate(kind,{limit=1000,budget=32*1024*1024}={}){
   await assertBound();const result=[];let size=0;
   for(const entry of await names(records,10000)){
    if(entry.kind!=='directory'||!hex(entry.name))fail('Unknown record directory.');
    const base=await dir(records,entry.name),receipts=base&&await dir(base,'receipts');
    const first=receipts&&await bytes(receipts,seq(1),RECEIPT_LIMIT);if(!first)fail('Record without verified initial receipt.','V3_UNRESOLVED');
    const row=parse(first);let id;try{id=A().identity(row.identity);}catch{fail('Unknown record identity.');}
    if(A().digest(id)!==entry.name||row.root_id!==marker.root_id||row.schema!==RECEIPT_SCHEMA||row.generation!==1||row.previous!==null)fail('Record identity evidence invalid.');
    const {revision,...fields}=row;if(!hex(revision)||A().digest(fields)!==revision)fail('Initial receipt digest mismatch.');
    if(!sameScope(scope,id)||kind!==id.kind)continue;
    const loc=await locate(id),rows=await chain(loc,id),head=rows.at(-1);if(!head)fail('Record head missing.');
    size+=head.bytes;if(result.length>=limit||size>budget)fail('Scoped enumeration limit exceeded.','V3_LIMIT');
    const current=await payload(loc,head);await assertLocation(loc,id);result.push({identity:id,revision:current.revision,text:current.text,bytes:head.bytes,sha256:head.sha256});
   }
   await assertBound();return result;
  }
  async function verifyPublication(id,previous,hash){
   bound(id);await assertBound();
   const loc=await locate(id),rows=await chain(loc,id),row=rows.find(r=>r.previous===previous&&r.sha256===hash);
   if(!row)return null;
   await payload(loc,row);await assertLocation(loc,id);await assertBound();
   return {revision:row.revision};
  }
  async function guarded(fn){
   try{return await access.writer.withArtifactGuard(h,scope.workspaceId,()=>assertBound('readwrite'),fn);}
   catch(e){if(e?.code==='VAULT_BUSY')return {status:'conflict',code:'VAULT_BUSY'};throw e;}
  }
  async function commit({identity:id,text,expectedRevision,dependencies,check=()=>{}},fault){
   bound(id);const candidate=C().parse(text),value=encode(text);
   if(value.length>BYTE_LIMIT||candidate.schema!==C().SCHEMA||!A().sameIdentity(candidate.artifact.identity,id))fail('Invalid artifact candidate.');
   return guarded(async guard=>{
    const verify=async()=>{await check();await guard();};
    await verify();const previous=await read(id);
    if(previous?.state==='corrupt')return {status:'conflict',code:'ARCHIVE_EVIDENCE_MISMATCH'};
    if((previous?.revision??null)!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
    if(previous?.record.integrity.recordSha256===candidate.integrity.recordSha256)return {status:'skipped',revision:previous.revision};
    for(const dep of dependencies?.manifest||[]){
     if(dep.state!=='verified')continue;
     if(!sameScope(scope,dep.target))return {status:'conflict',code:'OBSERVATION_SCOPE'};
     const target=await read(dep.target,dep.revision);
     if(target?.record?.artifact.revision.semanticSha256!==dep.semantic)return {status:'conflict',code:'DEPENDENCIES_CHANGED'};
    }
    await verify();const loc=await locate(id,true),rows=await chain(loc,id);
    if(rows.length>=HEAD_LIMIT)fail('Generation review limit.','V3_LIMIT');
    if((rows.at(-1)?.revision??null)!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
    const fields={schema:RECEIPT_SCHEMA,root_id:marker.root_id,generation:rows.length+1,identity:id,previous:expectedRevision,
     bytes:value.length,sha256:sha(value),semantic_sha256:candidate.artifact.revision.semanticSha256};
    const row={...fields,revision:A().digest(fields)},dest=row.revision+'.csd.json';
    const checkLocation=async()=>{await verify();await assertLocation(loc,id);};
    const admitted=new Set(rows.map(r=>r.revision+'.csd.json'));
    if((await names(loc.payloads,HEAD_LIMIT+1)).some(x=>x.kind!=='file'||!admitted.has(x.name)&&x.name!==dest))return {status:'conflict',code:'UNRESOLVED_GENERATION'};
    const staged=await bytes(loc.payloads,dest,BYTE_LIMIT);
    if(staged!==null&&!matches(staged,row.sha256))return {status:'conflict',code:'STAGED_CHECKSUM'};
    if(staged===null&&!await replace(loc.payloads,dest,value,null,BYTE_LIMIT,checkLocation))return {status:'conflict',code:'STAGED_CHECKSUM'};
    if(!matches(await bytes(loc.payloads,dest,BYTE_LIMIT),row.sha256))fail('Stage readback mismatch.');
    await fault('after_payload');await verify();
    if((await chain(loc,id)).at(-1)?.revision!==rows.at(-1)?.revision)return {status:'conflict',code:'REVISION_CHANGED'};
    if(!await replace(loc.receipts,seq(row.generation),json(row),null,RECEIPT_LIMIT,checkLocation))fail('Receipt publication conflict.');
    await fault('after_receipt');await verify();
    const latest=await read(id);if(latest?.revision!==row.revision||latest.receipt.sha256!==row.sha256)fail('Publication readback failed.');
    return {status:'saved',revision:row.revision};
   });
  }
  async function repairExact(id,revision,backup,{check=()=>{}}={}){
   bound(id);if(!hex(revision)||!(backup instanceof Uint8Array)||backup.length>BYTE_LIMIT)fail('Exact revision backup required.');
   return guarded(async guard=>{
    const verify=async()=>{await check();await guard();};
    await verify();const loc=await locate(id),rows=await chain(loc,id),row=rows.find(r=>r.revision===revision);
    if(!row||backup.length!==row.bytes||sha(backup)!==row.sha256)return {status:'conflict',code:'RECOVERY_COPY_UNVERIFIED'};
    let record;try{record=C().parse(decode(backup));}catch{return {status:'conflict',code:'RECOVERY_COPY_UNVERIFIED'};}
    if(record.schema!==C().SCHEMA||!A().sameIdentity(record.artifact.identity,id)||record.artifact.revision.semanticSha256!==row.semantic_sha256)
     return {status:'conflict',code:'RECOVERY_COPY_UNVERIFIED'};
    const name=revision+'.csd.json',before=await bytes(loc.payloads,name,BYTE_LIMIT),expected=before===null?null:sha(before);
    if(expected===row.sha256)return {status:'skipped',revision};
    const verifyTarget=async()=>{
     await verify();await assertLocation(loc,id);
     const latest=(await chain(loc,id)).find(r=>r.revision===revision);
     if(!latest||A().canonical(latest)!==A().canonical(row))fail('Recovery receipt changed.','RECOVERY_RECEIPT_CHANGED');
    };
    if(before!==null){
     await verifyTarget();const quarantine=await dir(meta,'integrity-recovery',true),witness=revision+'-'+expected+'.suspect';
     const old=await bytes(quarantine,witness,BYTE_LIMIT);
     if(old!==null&&!matches(old,expected))fail('Quarantine evidence mismatch.');
     if(old===null&&!await replace(quarantine,witness,before,null,BYTE_LIMIT,verifyTarget))fail('Suspect byte preservation failed.');
     if(!matches(await bytes(quarantine,witness,BYTE_LIMIT),expected))fail('Suspect byte readback failed.');
    }
    if(!await replace(loc.payloads,name,backup,expected,BYTE_LIMIT,verifyTarget))return {status:'conflict',code:'RECOVERY_TARGET_CHANGED'};
    await verifyTarget();const restored=await payload(loc,row);
    if(restored.revision!==revision)fail('Exact recovery readback failed.');
    return {status:'recovered',revision};
   });
  }
  return Object.freeze({assertBound,read,enumerate,scanHeads,commit,verifyPublication,repairExact,guarded,rootId:marker.root_id});
 }
 function backend({supports=()=>false,fault=()=>{}}={}){
  return Object.freeze({id:'vault-v3-fsa',profileCapabilities:Object.freeze({canonical:true,lossless:true,generation_history:true}),artifacts:{lossless:true,retainPredecessor:true,supports},async open(scope,access){
   const io=await opened(scope,access);
   return {assertBound:io.assertBound,read:io.read,enumerate:io.enumerate,scanHeads:io.scanHeads,commit:o=>io.commit(o,fault),verifyPublication:io.verifyPublication,repairExact:io.repairExact};
  }});
 }
 const api=Object.freeze({ROOT_SCHEMA,RECEIPT_SCHEMA,initialize,opened,backend,dir,file,bytes,replace,permission,sha,encode,decode});
 root.CAEVaultV3FSA=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
