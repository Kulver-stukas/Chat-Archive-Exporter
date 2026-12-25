'use strict';
// Experimental real-filesystem backend for the common artifact Storage Contract.
// DEVELOPER ONLY: no extension registry, Chrome state, provider APIs or v2 writes.
// Its on-disk format is provisional until the rev.12.15 compatibility gate.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
require('../lib/hash');
const A=require('../contracts/artifact-observation'),C=require('../lib/csd-artifact');
const ROOT_SCHEMA='cae.vault.v3.experimental',RECEIPT_SCHEMA='cae.vault.v3.generation.v1';
const HEAD_LIMIT=4096,ARTIFACT_LIMIT=50000,BYTE_LIMIT=48*1024*1024,RECEIPT_LIMIT=64*1024;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const fail=(msg,code='V3_INTEGRITY')=>{throw Object.assign(Error(msg),{code});};
const jsonBytes=x=>Buffer.from(JSON.stringify(x,null,2)+'\n','utf8');
const text=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
const sameScope=(scope,id)=>['providerId','workspaceId','namespace'].every(k=>scope[k]===id[k]);
const absent=e=>e?.code==='ENOENT';
const integrity=e=>['V3_INTEGRITY','V3_LIMIT','V3_UNSUPPORTED','CSD_SCHEMA','CSD_HASH','CSD_VERSION','CSD_LIMIT','OBSERVATION_HASH','OBSERVATION_VERSION','OBSERVATION_LIMIT','OBSERVATION_INVALID'].includes(e?.code);
function stat(p){try{return fs.lstatSync(p);}catch(e){if(absent(e))return null;throw e;}}
function directory(p,{create=false}={}){
 let s=stat(p);
 if(!s&&create){try{fs.mkdirSync(p);}catch(e){if(e.code!=='EEXIST')throw e;}s=stat(p);}
 if(!s)return false;
 if(!s.isDirectory()||s.isSymbolicLink())fail('Expected an ordinary directory.');
 return true;
}
function readBytes(p,limit){
 const s=stat(p);if(!s)return null;
 if(!s.isFile()||s.isSymbolicLink()||s.size>limit)fail('Invalid or oversized file.');
 const fd=fs.openSync(p,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
 try{
  const before=fs.fstatSync(fd);
  if(!before.isFile()||before.size>limit||before.dev!==s.dev||before.ino!==s.ino)fail('File changed during read.');
  const bytes=Buffer.alloc(before.size);let read=0;
  while(read<bytes.length){const n=fs.readSync(fd,bytes,read,bytes.length-read,null);if(!n)fail('Truncated file.');read+=n;}
  const after=fs.fstatSync(fd);
  if(after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs)fail('File changed during read.');
  return bytes;
 }finally{fs.closeSync(fd);}
}
function parse(b){try{return JSON.parse(text(b));}catch{fail('Malformed storage JSON.');}}
function flushDir(p){
 // POSIX directory fsync; some Windows filesystems do not expose this.
 // Process interruption is qualified here, not power-loss durability.
 if(process.platform==='win32')return;
 const fd=fs.openSync(p,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
}
function immutable(p,bytes){
 // Complete, fsynced temp file -> exclusive link in the same directory.
 // No replacement, including if another process has already published it.
 const parent=path.dirname(p),tmp=path.join(parent,'.tmp-'+crypto.randomUUID());
 const fd=fs.openSync(tmp,'wx',0o600);
 try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 try{fs.linkSync(tmp,p);flushDir(parent);}
 finally{fs.unlinkSync(tmp);}
}
function initialize(folder){
 // Deliberately refuse even empty pre-existing v2 metadata or unrelated files.
 const p=fs.realpathSync(folder);if(!directory(p)||fs.readdirSync(p).length)fail('Use a new empty disposable v3 root.','V3_UNSUPPORTED');
 const meta=path.join(p,'.cae');fs.mkdirSync(meta);
 const marker={schema:ROOT_SCHEMA,schema_version:3,purpose:'development-only',root_id:crypto.randomUUID()};
 immutable(path.join(meta,'vault.json'),jsonBytes(marker));fs.mkdirSync(path.join(meta,'records'));flushDir(meta);
 return marker;
}
function opened(folder){
 const p=fs.realpathSync(folder),initial=fs.statSync(p),meta=path.join(p,'.cae'),markerPath=path.join(meta,'vault.json');
 if(!directory(meta))fail('No experimental v3 marker.','V3_UNSUPPORTED');
 const markerBytes=readBytes(markerPath,RECEIPT_LIMIT);if(!markerBytes)fail('No experimental v3 marker.','V3_UNSUPPORTED');
 const marker=parse(markerBytes);
 if(marker?.schema!==ROOT_SCHEMA||marker.schema_version!==3||marker.purpose!=='development-only'||!uuid(marker.root_id)||!(Object.keys(marker).length===4||Object.keys(marker).length===5&&hex(marker.owner)))fail('Unsupported root; v2 and production roots are not writable here.','V3_UNSUPPORTED');
 const owner=id=>{
  if(marker.owner&&A.digest(['cae.owner.v1',marker.root_id,id.providerId,id.workspaceId])!==marker.owner)
   fail('Workspace does not own this root.','V3_OWNER_MISMATCH');
 };
 const records=path.join(meta,'records');
 function assertBound(){
  const current=fs.statSync(p);
  if(current.dev!==initial.dev||current.ino!==initial.ino||!directory(meta)||!directory(records))fail('Root changed.','V3_ROOT_CHANGED');
  const bytes=readBytes(markerPath,RECEIPT_LIMIT);
  if(!bytes||!bytes.equals(markerBytes))fail('Root marker changed.','V3_ROOT_CHANGED');
 }
 assertBound();
 const key=id=>A.digest(A.identity(id));
 const copies=names=>new Set(names.map(n=>/^([a-f0-9]{64}) \([0-9]+\)$/i.exec(n)?.[1].toLowerCase()).filter(Boolean));
 function unique(id){if(copies(fs.readdirSync(records)).has(key(id)))fail('Conflicting record directories. Preserve both copies.');}
 const location=(id,create=false)=>{
  unique(id);
  const base=path.join(records,key(id));
  if(!directory(base,{create}))return null;
  const receipts=path.join(base,'receipts'),payloads=path.join(base,'payloads');
  const r=directory(receipts,{create}),v=directory(payloads,{create});
  // Crash before creating both directories cannot have published a receipt.
  if(!r||!v){
   if(r&&fs.readdirSync(receipts).some(n=>!n.startsWith('.tmp-')))fail('Missing payload directory for published records.');
   return null;
  }
  return {base,receipts,payloads};
 };
 const seqName=n=>String(n).padStart(8,'0')+'.json';
 function chain(loc,expectedId=null){
  if(!loc)return [];
  const names=fs.readdirSync(loc.receipts).filter(n=>!/^\.tmp-[0-9a-f-]{36}$/.test(n)).sort();
  if(names.length>HEAD_LIMIT)fail('Generation review budget exceeded.','V3_LIMIT');
  const result=[];let prior=null;
  for(const [i,n] of names.entries()){
   if(n!==seqName(i+1))fail('Missing, duplicate or unknown receipt generation.');
   const row=parse(readBytes(path.join(loc.receipts,n),RECEIPT_LIMIT));
   if(!row||Object.keys(row).sort().join(',')!=='bytes,generation,identity,previous,revision,root_id,schema,semantic_sha256,sha256'||
      row.schema!==RECEIPT_SCHEMA||row.root_id!==marker.root_id||row.generation!==i+1||row.previous!==prior||
      !hex(row.revision)||!hex(row.sha256)||!hex(row.semantic_sha256)||!Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>BYTE_LIMIT)
    fail('Invalid generation receipt.');
   try{A.identity(row.identity);}catch{fail('Invalid receipt identity.');}
   if(expectedId&&!A.sameIdentity(row.identity,expectedId)||key(row.identity)!==path.basename(loc.base))fail('Receipt identity mismatch.');
   const {revision,...fields}=row;if(A.digest(fields)!==revision)fail('Receipt digest mismatch.');
   prior=revision;result.push(row);
  }
  return result;
 }
 function payload(loc,row){
  const bytes=readBytes(path.join(loc.payloads,row.revision+'.csd.json'),BYTE_LIMIT);
  if(!bytes||bytes.length!==row.bytes||sha(bytes)!==row.sha256)fail('Committed payload missing or corrupt.');
  let record;try{record=C.parse(text(bytes));}catch{fail('Invalid committed CSD.');}
  if(record.schema!==C.SCHEMA||!A.sameIdentity(row.identity,record.artifact.identity)||row.semantic_sha256!==record.artifact.revision.semanticSha256)fail('Committed CSD identity or semantic digest mismatch.');
  return {revision:row.revision,text:text(bytes),receipt:row,record};
 }
 function read(id,revision=null){
  owner(id);
  assertBound();A.identity(id);
  try{
   const loc=location(id),rows=chain(loc,id);
   const row=revision===null?rows.at(-1):rows.find(x=>x.revision===revision);
   if(!row)return null;
   const value=payload(loc,row);unique(id);return value;
  }catch(e){if(integrity(e))return {state:'corrupt',error:e.code};throw e;}
 }
 async function guarded(fn){
  assertBound();const lock=path.join(meta,'writer.lock');
  try{fs.mkdirSync(lock);}catch(e){if(e.code==='EEXIST')return {status:'conflict',code:'VAULT_BUSY'};throw e;}
  const lockStat=fs.lstatSync(lock);
  try{return await fn();}
  finally{
   // An unknown or replaced lock is never removed. A process crash leaves a
   // guard for explicit review; no timeout-based ownership transfer.
   assertBound();const s=stat(lock);
   if(!s||s.ino!==lockStat.ino||s.dev!==lockStat.dev)fail('Writer guard changed.','V3_ROOT_CHANGED');
   fs.rmdirSync(lock);
  }
 }
 async function commit({identity:id,text:body,expectedRevision,dependencies,check=()=>{}},fault=()=>{}){
  owner(id);A.identity(id);const bytes=Buffer.from(body,'utf8');
  if(bytes.length>BYTE_LIMIT)fail('Artifact exceeds byte budget.','V3_LIMIT');
  const record=C.parse(body);
  if(record.schema!==C.SCHEMA||!A.sameIdentity(id,record.artifact.identity))fail('Candidate identity mismatch.');
  return guarded(async()=>{
   await check();assertBound();
   const previous=read(id);
   if(previous?.state==='corrupt')return {status:'conflict',code:'ARCHIVE_EVIDENCE_MISMATCH'};
   if((previous?.revision??null)!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
   if(previous?.record.integrity.recordSha256===record.integrity.recordSha256)return {status:'skipped',revision:previous.revision};
   // Reread exact dependencies inside the same root guard. Never recover a
   // missing child using another namespace or its latest revision.
   if(dependencies){
    for(const dep of dependencies.manifest||[]){
     if(dep.state!=='verified')continue;
     if(!sameScope(id,dep.target))return {status:'conflict',code:'OBSERVATION_SCOPE'};
     const target=read(dep.target,dep.revision);
     if(!target?.record||target.record.artifact.revision.semanticSha256!==dep.semantic)return {status:'conflict',code:'DEPENDENCIES_CHANGED'};
    }
   }
   const loc=location(id,true),rows=chain(loc,id);
   if(rows.length>=HEAD_LIMIT)fail('Generation review budget exceeded.','V3_LIMIT');
   const fields={schema:RECEIPT_SCHEMA,root_id:marker.root_id,generation:rows.length+1,identity:id,previous:expectedRevision,
    bytes:bytes.length,sha256:sha(bytes),semantic_sha256:record.artifact.revision.semanticSha256};
   const row={...fields,revision:A.digest(fields)},dest=path.join(loc.payloads,row.revision+'.csd.json');
   const admitted=new Set(rows.map(r=>r.revision+'.csd.json'));
   // Do not write a competing successor across unresolved staged bytes.
   // Exact retry with an explicitly reviewed predecessor is the only reuse.
   if(fs.readdirSync(loc.payloads).some(n=>!admitted.has(n)&&n!==path.basename(dest)))return {status:'conflict',code:'UNRESOLVED_GENERATION'};
   const existing=readBytes(dest,BYTE_LIMIT);
   if(existing){if(!existing.equals(bytes))return {status:'conflict',code:'STAGED_CHECKSUM'};}
   else immutable(dest,bytes);
   // Orphan stage is not authority. A retry can reuse only exact staged bytes.
   if(!readBytes(dest,BYTE_LIMIT)?.equals(bytes))fail('Stage readback mismatch.');
   await fault('after_payload');await check();assertBound();
   unique(id);const latest=chain(loc,id).at(-1)?.revision??null;
   if(latest!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
   immutable(path.join(loc.receipts,seqName(row.generation)),jsonBytes(row));
   await fault('after_receipt');
   assertBound();
   const final=read(id);
   if(!final?.record||final.revision!==row.revision||final.receipt.sha256!==row.sha256)fail('Publication readback failed.');
   return {status:'saved',revision:row.revision};
  });
 }
 // Explicit integrity recovery, not observation import. Exact committed
 // receipt is authority; backup bytes must reproduce it, including whitespace.
 async function repairExact(id,revision,backup,{check=()=>{}}={}){
  owner(id);
  A.identity(id);if(!hex(revision)||!Buffer.isBuffer(backup)||backup.length>BYTE_LIMIT)fail('Exact revision backup required.');
  return guarded(async()=>{
   await check();assertBound();
   const loc=location(id),row=chain(loc,id).find(r=>r.revision===revision);
   if(!row||backup.length!==row.bytes||sha(backup)!==row.sha256)return {status:'conflict',code:'RECOVERY_COPY_UNVERIFIED'};
   let record;try{record=C.parse(text(backup));}catch{return {status:'conflict',code:'RECOVERY_COPY_UNVERIFIED'};}
   if(record.schema!==C.SCHEMA||!A.sameIdentity(record.artifact.identity,id)||record.artifact.revision.semanticSha256!==row.semantic_sha256)return {status:'conflict',code:'RECOVERY_COPY_UNVERIFIED'};
   const dest=path.join(loc.payloads,revision+'.csd.json'),before=readBytes(dest,BYTE_LIMIT);
   if(before?.equals(backup))return {status:'skipped',revision};
   // Preserve suspect bytes inside the canonical root before replacement.
   if(before){const quarantine=path.join(meta,'integrity-recovery');directory(quarantine,{create:true});
    const witness=path.join(quarantine,revision+'-'+sha(before)+'.suspect');
    const old=readBytes(witness,BYTE_LIMIT);if(old&&!old.equals(before))fail('Quarantine evidence mismatch.');if(!old)immutable(witness,before);
   }
   const stage=path.join(meta,'repair-stage');directory(stage,{create:true});
   const tmp=path.join(stage,'repair-'+crypto.randomUUID());immutable(tmp,backup);
   try{
    await check();assertBound();
    const current=readBytes(dest,BYTE_LIMIT);
    if((current===null)!==(before===null)||current&&!current.equals(before))return {status:'conflict',code:'RECOVERY_TARGET_CHANGED'};
    unique(id);const latest=chain(loc,id).find(r=>r.revision===revision);
    if(!latest||A.canonical(latest)!==A.canonical(row))return {status:'conflict',code:'RECOVERY_RECEIPT_CHANGED'};
    if(before===null)fs.linkSync(tmp,dest);else fs.renameSync(tmp,dest);
    flushDir(loc.payloads);
    const final=payload(loc,row);if(final.revision!==revision)fail('Exact recovery readback failed.');
    return {status:'recovered',revision};
   }finally{if(stat(tmp))fs.unlinkSync(tmp);}
  });
 }
 function enumerate({scope=null}={}){
  if(scope)owner(scope);
  assertBound();const keys=fs.readdirSync(records).sort();if(keys.length>ARTIFACT_LIMIT)fail('Artifact review budget exceeded.','V3_LIMIT');
  const duplicates=copies(keys),result=[];let unknownScope=false;
  for(const k of keys){
   const base=path.join(records,k);
   if(!hex(k)){if(!scope)result.push({key:k,state:'corrupt'});else unknownScope=true;continue;}
   const receipts=path.join(base,'receipts'),payloads=path.join(base,'payloads');let head=null;
   try{
    if(!directory(base)||!directory(receipts)||!directory(payloads)){if(!scope)result.push({key:k,state:'unresolved'});else unknownScope=true;continue;}
    const loc={base,receipts,payloads},rows=chain(loc);
    if(!rows.length){if(!scope)result.push({key:k,state:'uncommitted'});else unknownScope=true;continue;}
    head=rows.at(-1);owner(head.identity);
    if(scope&&!sameScope(scope,head.identity))continue;
    if(duplicates.has(k)){result.push({key:k,state:'replica_conflict'});continue;}
    const {receipt}=payload(loc,head);
    const admitted=new Set(rows.map(r=>r.revision+'.csd.json'));
    const uncommittedPayloads=fs.readdirSync(payloads).filter(n=>!admitted.has(n)).length;
    result.push({key:k,state:'verified',identity:head.identity,revision:head.revision,semanticSha256:receipt.semantic_sha256,sha256:receipt.sha256,generations:rows.length,uncommittedPayloads});
   }catch(e){if(integrity(e)){if(!scope||head&&sameScope(scope,head.identity))result.push({key:k,state:'corrupt',...(head?{identity:head.identity}: {})});else unknownScope=true;}else throw e;}
  }
  if(unknownScope)result.push({state:'unresolved_scope'});
  return result;
 }
 return Object.freeze({assertBound,read,commit,enumerate,repairExact});
}
function backend(folder,{supports=()=>false,fault=()=>{}}={}){
 const io=opened(folder);
 return {id:'vault-v3-files',artifacts:{lossless:true,retainPredecessor:true,supports},async open(scope){
  const bound=id=>{if(!sameScope(scope,A.identity(id)))fail('Artifact outside bound observation namespace.','OBSERVATION_SCOPE');};
  return {assertBound:io.assertBound,async read(id,revision){bound(id);return io.read(id,revision);},
   async commit(o){bound(o.identity);return io.commit(o,fault);},async repairExact(id,revision,backup,options){bound(id);return io.repairExact(id,revision,Buffer.from(backup),options);}};
 }};
}
module.exports=Object.freeze({ROOT_SCHEMA,RECEIPT_SCHEMA,initialize,opened,backend});
