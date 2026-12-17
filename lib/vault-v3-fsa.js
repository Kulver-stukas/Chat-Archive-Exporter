/* Browser-capable implementation of the typed artifact Storage Port.
 * Development roots only. No automatic initialization, V2 fallback, provider
 * API, job scheduling, or independent writer. FSA is not an OS CAS primitive. */
(function(root){'use strict';
 const A=()=>root.CAEArtifactObservation,C=()=>root.CAECSDArtifact;
 const ROOT_SCHEMA='cae.vault.v3.experimental',RECEIPT_SCHEMA='cae.vault.v3.generation.v1';
 const HEAD_LIMIT=4096,BYTE_LIMIT=48*1024*1024,RECEIPT_LIMIT=64*1024;
 const INDEX_LIMIT=4*1024*1024,INDEX_MANIFEST_LIMIT=128*1024,INDEX_KIND='cae.conversation';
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
 async function opened(scope,access,{projectHead,validSummary,fault=()=>{}}={}){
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
   const allowed=new Set(['records','writer.lock','maintenance-claims','integrity-recovery','repair-stage','readable-stage','head-index']);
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
  async function headForEntry(entry,kind){
   if(entry.kind!=='directory'||!hex(entry.name))fail('Unknown record directory.');
   const base=await dir(records,entry.name),receipts=base&&await dir(base,'receipts');
   const first=receipts&&await bytes(receipts,seq(1),RECEIPT_LIMIT);
   if(!first)fail('Record without verified initial receipt.','V3_UNRESOLVED');
   const row=parse(first);let id;try{id=A().identity(row.identity);}catch{fail('Unknown record identity.');}
   const {revision,...fields}=row;
   if(A().digest(id)!==entry.name||row.root_id!==marker.root_id||row.schema!==RECEIPT_SCHEMA||row.generation!==1||row.previous!==null||!hex(revision)||A().digest(fields)!==revision)fail('Initial receipt evidence invalid.');
   if(!sameScope(scope,id)||kind!==null&&kind!==id.kind)return null;
   const loc=await locate(id),rows=await chain(loc,id),head=rows.at(-1);
   if(!head)fail('Record head missing.');
   await assertLocation(loc,id);return {loc,head,rows,receiptsRead:rows.length};
  }
  // A derived (untitled) index is scoped by the full observation identity
  // and never the authority for currency, placement, content or lifecycle.
  // Two alternating files per shard, one checksummed manifest as commit
  // pointer. Only the shared root writer may change either.
  const indexIdentity={...scope,kind:INDEX_KIND,artifactId:'head-index'},indexKey=A().digest(indexIdentity);
  const bucket=id=>A().digest(id).slice(0,2),slotName=(b,slot)=>b+'-'+slot+'.json';
  const indexEnabled=()=>typeof projectHead==='function'&&typeof validSummary==='function';
  const hashFile=b=>b===null?null:sha(b);
  const envelope=fields=>({...fields,checksum:A().digest(fields)});
  const countIndex=m=>Object.values(m.shards).reduce((n,x)=>n+x.count,0);
  async function indexDir(create=false){
   const base=await dir(meta,'head-index',create);return base&&await dir(base,indexKey,create);
  }
  async function envelopeRead(h,name,max){
   const raw=await bytes(h,name,max);if(raw===null)return {raw,data:null};
   let data;try{data=parse(raw);}catch(e){if(integrity(e))return {raw,data:null};throw e;}
   if(!data||typeof data!=='object'||Array.isArray(data))return {raw,data:null};const {checksum,...fields}=data;
   return {raw,data:hex(checksum)&&A().digest(fields)===checksum?fields:null};
  }
  function validManifest(m){
   if(!m||m.schema!=='cae.v3.head-index.v1'||m.root_id!==marker.root_id||A().digest(m.identity)!==indexKey||!['building','ready','dirty'].includes(m.phase)||!uuid(m.run)||!Number.isSafeInteger(m.cursor)||!Number.isSafeInteger(m.total)||m.cursor<0||m.total<0||m.cursor>m.total||m.total>50000||!Number.isSafeInteger(m.receipts)||m.receipts<0||m.receipts>200000||
      !m.shards||Array.isArray(m.shards)||typeof m.shards!=='object'||Object.keys(m.shards).length>256||!hex(m.inventory)||!hex(m.membership)||!Number.isFinite(m.completedAt)&&m.completedAt!==null)return false;
   for(const [b,v] of Object.entries(m.shards))if(!/^[a-f0-9]{2}$/.test(b)||!['a','b'].includes(v?.slot)||!hex(v.sha256)||!Number.isSafeInteger(v.count)||v.count<1||v.count>50000)return false;
   if(countIndex(m)>50000||m.phase==='ready'&&m.cursor!==m.total)return false;
   if(m.phase==='dirty'){try{bound(m.pending);if(m.pending.kind!==INDEX_KIND)return false;}catch{return false;}}
   else if(m.pending!==null)return false;
   return true;
  }
  async function indexManifest(){
   const h=await indexDir();if(!h)return {h:null,raw:null,m:null};
   const x=await envelopeRead(h,'manifest.json',INDEX_MANIFEST_LIMIT);let valid=false;try{valid=validManifest(x.data);}catch{}
   return {h,raw:x.raw,m:valid?x.data:null};
  }
  async function writeManifest(ctx,m,check){
   await check();let h=ctx.h;if(!h)h=await indexDir(true);
   const verify=async()=>{await check();const live=await indexDir();if(!live||!await h.isSameEntry(live))fail('Derived index directory changed.','V3_ROOT_CHANGED');};
   const value=json(envelope(m));
   if(value.length>INDEX_MANIFEST_LIMIT||!await replace(h,'manifest.json',value,hashFile(ctx.raw),INDEX_MANIFEST_LIMIT,verify))fail('Derived index manifest publication failed.','V3_INDEX_CHANGED');
   return {h,raw:value,m};
  }
  function rowValid(r,b){
   try{bound(r.identity);return r.identity.kind===INDEX_KIND&&bucket(r.identity)===b&&hex(r.revision)&&hex(r.sha256)&&hex(r.semanticSha256)&&Number.isSafeInteger(r.generation)&&r.generation>0&&Number.isSafeInteger(r.bytes)&&r.bytes>0&&r.bytes<=BYTE_LIMIT&&['materialized','unverified'].includes(r.state)&&(r.state==='materialized'?validSummary(r.summary):r.summary===null);}catch{return false;}
  }
  async function shard(ctx,b){
   const ref=ctx.m?.shards[b];if(!ref)return new Map();
   const x=await envelopeRead(ctx.h,slotName(b,ref.slot),INDEX_LIMIT),d=x.data;
   if(!x.raw||sha(x.raw)!==ref.sha256||d?.schema!=='cae.v3.head-shard.v1'||d.root_id!==marker.root_id||d.index_key!==indexKey||d.run!==ctx.m.run||d.bucket!==b||!Array.isArray(d.rows)||d.rows.length!==ref.count)fail('Derived index shard unavailable.','V3_INDEX_CORRUPT');
   const result=new Map();for(const r of d.rows){const k=r?.identity?.artifactId;if(!rowValid(r,b)||result.has(k))fail('Derived index row invalid.','V3_INDEX_CORRUPT');result.set(k,r);}return result;
  }
  async function writeShards(ctx,updates,check){
   const refs={...ctx.m.shards};for(const [b,rows] of updates){
    if(!rows.size){delete refs[b];continue;}
    const slot=refs[b]?.slot==='a'?'b':'a',name=slotName(b,slot),prior=await bytes(ctx.h,name,INDEX_LIMIT);
    const content=json(envelope({schema:'cae.v3.head-shard.v1',root_id:marker.root_id,index_key:indexKey,run:ctx.m.run,bucket:b,rows:[...rows.values()].sort((a,b)=>a.identity.artifactId.localeCompare(b.identity.artifactId))}));
    const verify=async()=>{await check();const live=await indexDir();if(!live||!await ctx.h.isSameEntry(live))fail('Derived index directory changed.','V3_ROOT_CHANGED');};
    if(content.length>INDEX_LIMIT||!await replace(ctx.h,name,content,hashFile(prior),INDEX_LIMIT,verify))fail('Derived index shard publication failed.','V3_INDEX_CHANGED');
    refs[b]={slot,sha256:sha(content),count:rows.size};await fault('after_index_shard');
   }return refs;
  }
  const xor=(a,b)=>{let s='';for(let i=0;i<64;i++)s+=(parseInt(a[i],16)^parseInt(b[i],16)).toString(16);return s;};
  function inventoryEvidence(keys){
   const combined=new Uint8Array(32);
   for(const key of keys){if(!hex(key))fail('Unknown record directory.');for(let i=0;i<32;i++)combined[i]^=parseInt(key.slice(2*i,2*i+2),16);}
   return {fingerprint:A().digest(keys),member:[...combined].map(x=>x.toString(16).padStart(2,'0')).join('')};
  }
  async function indexInventory(){
   const sorted=(await names(records,50000)).sort((a,b)=>a.name.localeCompare(b.name));
   if(sorted.some(x=>x.kind!=='directory'))fail('Unknown record directory.');
   return {sorted,...inventoryEvidence(sorted.map(x=>x.name))};
  }
  const progress=m=>({processed:m?.cursor||0,total:m?.total||0,indexed:m?countIndex(m):0});
  const indexResult=(m,rows=[])=>({state:m.phase==='ready'?'ready':'building',evidence:'derived_only',progress:progress(m),rows});
  async function indexRow(loc,head,known=null){
   const r={identity:head.identity,revision:head.revision,generation:head.generation,bytes:head.bytes,sha256:head.sha256,semanticSha256:head.semantic_sha256,state:'unverified',summary:null};
   try{const current=known||await payload(loc,head);const summary=projectHead(current.record);if(validSummary(summary)){r.summary=summary;r.state='materialized';}}
   catch(e){if(!integrity(e))throw e;}await assertLocation(loc,head.identity);return r;
  }
  function newBuild(inv){
   return {schema:'cae.v3.head-index.v1',root_id:marker.root_id,identity:indexIdentity,phase:'building',run:root.crypto.randomUUID(),cursor:0,total:inv.sorted.length,receipts:0,inventory:inv.fingerprint,membership:inv.member,completedAt:null,pending:null,shards:{}};
  }
  async function startBuild(ctx,inv,check){
   const m=newBuild(inv);await check();const h=ctx.h||await indexDir(true);
   const verify=async()=>{await check();const live=await indexDir();if(!live||!await h.isSameEntry(live))fail('Derived index directory changed.','V3_ROOT_CHANGED');};
   const raw=await bytes(h,'inventory.json',INDEX_LIMIT),data=json(envelope({schema:'cae.v3.head-inventory.v1',root_id:marker.root_id,index_key:indexKey,run:m.run,keys:inv.sorted.map(x=>x.name)}));
   if(data.length>INDEX_LIMIT||!await replace(h,'inventory.json',data,hashFile(raw),INDEX_LIMIT,verify))fail('Derived index inventory publication failed.','V3_INDEX_CHANGED');
   return writeManifest({...ctx,h},m,check);
  }
  async function loadInventory(ctx){
   const {data:d}=await envelopeRead(ctx.h,'inventory.json',INDEX_LIMIT),m=ctx.m;
   if(d?.schema!=='cae.v3.head-inventory.v1'||d.root_id!==marker.root_id||d.index_key!==indexKey||d.run!==m.run||!Array.isArray(d.keys)||d.keys.length!==m.total||d.keys.some((x,i)=>!hex(x)||i>0&&d.keys[i-1]>=x))return null;
   const evidence=inventoryEvidence(d.keys);return evidence.fingerprint===m.inventory&&evidence.member===m.membership?{sorted:d.keys.map(name=>({name,kind:'directory'})),...evidence}:null;
  }
  async function readIndexRows(ctx){
   const result=[],seen=new Set();for(const b of Object.keys(ctx.m.shards).sort())for(const [id,r] of await shard(ctx,b)){if(seen.has(id))fail('Duplicate derived head.','V3_INDEX_CORRUPT');seen.add(id);result.push(r);}
   await assertBound();const latest=await indexManifest();if(!latest.h||!await ctx.h.isSameEntry(latest.h)||hashFile(latest.raw)!==hashFile(ctx.raw))fail('Derived index changed during read.','V3_INDEX_CHANGED');return result;
  }
  async function finishDirty(ctx,check,known=null){
   const m=ctx.m,id=m.pending,loc=await locate(id),rows=await chain(loc,id),head=rows.at(-1);if(!head)fail('Pending index change has no verified receipt.','V3_UNRESOLVED');
   const b=bucket(id),data=await shard(ctx,b),added=!data.has(id.artifactId),r=await indexRow(loc,head,known?.revision===head.revision?known:null);
   data.set(id.artifactId,r);const shards=await writeShards(ctx,new Map([[b,data]]),check);
   const total=m.total+(added?1:0);return writeManifest(ctx,{...m,phase:'ready',pending:null,shards,total,cursor:total,membership:added?xor(m.membership,A().digest(id)):m.membership},check);
  }
  async function fenceIndex(id,check){
   if(!indexEnabled()||id.kind!==INDEX_KIND)return null;
   const ctx=await indexManifest(),m=ctx.m;if(!m)return null; // absent or invalid derived cache cannot certify anything
   if(m.phase==='ready'){
    // Validate the target shard before promising an incremental repair.
    try{await shard(ctx,bucket(id));}catch(e){if(e.code!=='V3_INDEX_CORRUPT')throw e;await startBuild(ctx,await indexInventory(),check);return null;}
    return writeManifest(ctx,{...m,phase:'dirty',pending:id},check);
   }
   if(m.phase==='dirty'&&A().sameIdentity(m.pending,id))return ctx;
   // A different write overtakes a partial reconstruction. Invalidate it
   // before admitting any new receipt, not after it has become visible.
   await startBuild(ctx,await indexInventory(),check);return null;
  }
  async function advanceIndex(kind,{maxEntries=256,maxBytes=32*1024*1024,maxMs=8000,verifyInventory=true}={}){
   if(!indexEnabled()||kind!==INDEX_KIND)fail('Derived index unsupported.','STORAGE_UNSUPPORTED');
   await assertBound();let ctx=await indexManifest(),m=ctx.m,needsBuild=false;
   if(m?.phase==='ready'){
    // Check the directory inventory at provider scan boundaries. Generation
    // changes with unchanged names require targeted physical reconciliation.
    const inv=verifyInventory?await indexInventory():null;
    if(!inv||inv.sorted.length===m.total&&inv.member===m.membership){
     try{return indexResult(m,await readIndexRows(ctx));}catch(e){if(e.code!=='V3_INDEX_CORRUPT')throw e;needsBuild=true;}
    }else needsBuild=true;
   }
   return guarded(async check=>{
    await check();ctx=await indexManifest();m=ctx.m;
    if(m?.phase==='dirty'){
     try{ctx=await finishDirty(ctx,check);m=ctx.m;}catch(e){if(e.code!=='V3_INDEX_CORRUPT')throw e;needsBuild=true;}
    }
    const loaded=m?.phase==='building'&&!needsBuild?await loadInventory(ctx):null;
    const inv=loaded||await indexInventory();
    if(m?.phase==='ready'&&!needsBuild&&inv.sorted.length===m.total&&inv.member===m.membership){return indexResult(m,await readIndexRows(ctx));}
    if(!m||m.phase!=='building'||m.inventory!==inv.fingerprint||needsBuild){
     ctx=await startBuild(ctx,inv,check);m=ctx.m;
    }else if(!loaded){ctx=await startBuild(ctx,inv,check);m=ctx.m;}
    const updates=new Map(),started=Date.now();let cursor=m.cursor,used=0,receipts=m.receipts;
    while(cursor<inv.sorted.length&&cursor-m.cursor<maxEntries){
     if(cursor>m.cursor&&(Date.now()-started>=maxMs||used>=maxBytes))break;
     await access.check();let found;try{found=await headForEntry(inv.sorted[cursor],kind);}catch(e){
      if(e.code!=='V3_UNRESOLVED'&&!integrity(e))throw e;
      const actual=await indexInventory();if(actual.fingerprint===inv.fingerprint)throw e;
      const reset=await startBuild(ctx,actual,check);return indexResult(reset.m);
     }
     if(found){
      if(used&&used+found.head.bytes>maxBytes)break;
      receipts+=found.receiptsRead;if(receipts>200000)fail('Receipt review limit exceeded.','V3_LIMIT');
      const r=await indexRow(found.loc,found.head),b=bucket(r.identity);let data=updates.get(b);
      if(!data){try{data=await shard(ctx,b);}catch(e){if(e.code!=='V3_INDEX_CORRUPT')throw e;const reset=await startBuild(ctx,await indexInventory(),check);return indexResult(reset.m);}updates.set(b,data);}
      data.set(r.identity.artifactId,r);used+=found.head.bytes;
     }cursor++;
    }
    const shards=await writeShards(ctx,updates,check);
    const complete=cursor===inv.sorted.length;
    if(complete){const actual=await indexInventory();if(actual.fingerprint!==inv.fingerprint){const reset=await startBuild(ctx,actual,check);return indexResult(reset.m);}}
    ctx=await writeManifest(ctx,{...m,phase:complete?'ready':'building',cursor,receipts,shards,completedAt:complete?Date.now():null},check);
    return indexResult(ctx.m,complete?await readIndexRows(ctx):[]);
   });
  }
  async function reconcileIndex(kind,ids){
   if(!indexEnabled()||kind!==INDEX_KIND)fail('Derived index unsupported.','STORAGE_UNSUPPORTED');
   return guarded(async check=>{
    let ctx=await indexManifest();if(ctx.m?.phase!=='ready')fail('Derived index not ready.','V3_INDEX_BUILDING');
    const updates=new Map(),states=[];let used=0;
    for(const id of ids){
     bound(id);await access.check();const b=bucket(id),data=updates.get(b)||await shard(ctx,b),prior=data.get(id.artifactId);if(!prior){states.push({identity:id,state:'unverified',revision:null,sha256:null});continue;}
     let current;try{const loc=await locate(id),rows=await chain(loc,id),head=rows.at(-1);if(head){if(used&&used+head.bytes>32*1024*1024){states.push({identity:id,state:'deferred',revision:null,sha256:null});continue;}used+=head.bytes;current=await indexRow(loc,head);}}
     catch(e){if(!integrity(e))throw e;}
     if(!current)current={...prior,state:'unverified',summary:null};
     const unchanged=A().canonical(current)===A().canonical(prior);
     if(!unchanged){data.set(id.artifactId,current);updates.set(b,data);}
     states.push({identity:id,state:current.state!=='materialized'?'unverified':unchanged?'verified':'changed',revision:current.state==='materialized'?current.revision:null,sha256:current.state==='materialized'?current.sha256:null});
    }
    if(updates.size){const shards=await writeShards(ctx,updates,check);ctx=await writeManifest(ctx,{...ctx.m,shards},check);}
    return {states};
   });
  }
  // Receipt-only inventory for an offline derived index. This is not
  // canonical content verification or an atomic snapshot. A consumer must
  // wait for the terminal frame and re-read the selected payload before use.
  async function* scanHeads(kind,{batchSize=128}={}){
   await assertBound();const inventory=(await names(records,50000)).sort((a,b)=>a.name.localeCompare(b.name));
   const fingerprint=A().digest(inventory);let batch=[],receiptsRead=0;
   for(const entry of inventory){
    const found=await headForEntry(entry,kind);if(!found)continue;
    const {head}=found,id=head.identity;receiptsRead+=found.receiptsRead;if(receiptsRead>200000)fail('Receipt review limit exceeded.','V3_LIMIT');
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
  // Generation evidence for retention review, never a deletion plan. All
  // scoped kinds, including service artifacts; orphan payloads and receipts
  // are not garbage. No writer guard or service directory is created.
  async function* scanGenerations({maxRecords,maxBytes}){
   await assertBound();
   const inventory=async()=>(await names(records,50000)).sort((a,b)=>a.name.localeCompare(b.name));
   const initial=await inventory(),fingerprint=A().digest(initial),verified=[];let count=0,used=0;
   async function checkPayloadNames(loc,rows){
    const actual=(await names(loc.payloads,HEAD_LIMIT+1)).sort((a,b)=>a.name.localeCompare(b.name));
    const expected=rows.map(r=>({name:r.revision+'.csd.json',kind:'file'})).sort((a,b)=>a.name.localeCompare(b.name));
    if(A().digest(actual)!==A().digest(expected))fail('Unresolved generation payload inventory.','V3_UNRESOLVED');
   }
   for(const entry of initial){
    await assertBound();const found=await headForEntry(entry,null);if(!found)continue;
    const {loc,head,rows}=found;
    if(count+rows.length>maxRecords||used+rows.reduce((n,r)=>n+r.bytes,0)>maxBytes)fail('Generation review budget exceeded.','V3_LIMIT');
    await checkPayloadNames(loc,rows);
    count+=rows.length;verified.push({loc,id:head.identity,rows});
    for(const row of rows){
     const result=await payload(loc,row);used+=row.bytes;
     yield {complete:false,identity:row.identity,revision:row.revision,generation:row.generation,previous:row.previous,head:head.revision===row.revision,bytes:row.bytes,sha256:row.sha256,text:result.text};
    }
   }
   // Recheck chain membership AND exact payload bytes within the same
   // bounded scope. This detects common concurrent changes, not a snapshot
   // or a guarantee against a concurrent external writer after readback.
   for(const {loc,id,rows} of verified){
    await assertBound();await assertLocation(loc,id);
    const fresh=await chain(loc,id);
    if(A().digest(fresh)!==A().digest(rows))fail('Generation chain changed during review.','V3_INDEX_CHANGED');
    await checkPayloadNames(loc,rows);
    for(const row of rows){const b=await bytes(loc.payloads,row.revision+'.csd.json',BYTE_LIMIT);if(!b||sha(b)!==row.sha256)fail('Generation payload changed during review.','V3_INDEX_CHANGED');}
   }
   await assertBound();
   if(A().digest(await inventory())!==fingerprint)fail('Record inventory changed during generation review.','V3_INDEX_CHANGED');
   yield {complete:true};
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
    const indexFence=await fenceIndex(id,verify);await verify();
    if((await chain(loc,id)).at(-1)?.revision!==rows.at(-1)?.revision)return {status:'conflict',code:'REVISION_CHANGED'};
    if(!await replace(loc.receipts,seq(row.generation),json(row),null,RECEIPT_LIMIT,checkLocation))fail('Receipt publication conflict.');
    await fault('after_receipt');await verify();
    const latest=await read(id);if(latest?.revision!==row.revision||latest.receipt.sha256!==row.sha256)fail('Publication readback failed.');
    if(indexFence)await finishDirty(indexFence,verify,latest);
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
  return Object.freeze({assertBound,read,enumerate,scanHeads,scanGenerations,advanceIndex,reconcileIndex,commit,verifyPublication,repairExact,guarded,rootId:marker.root_id});
 }
 function backend({supports=()=>false,fault=()=>{},projectHead,validSummary}={}){
  return Object.freeze({id:'vault-v3-fsa',profileCapabilities:Object.freeze({canonical:true,lossless:true,generation_history:true}),artifacts:{lossless:true,retainPredecessor:true,supports},async open(scope,access){
   const io=await opened(scope,access,{projectHead,validSummary,fault});
   return {rootId:io.rootId,assertBound:io.assertBound,read:io.read,enumerate:io.enumerate,scanHeads:io.scanHeads,scanGenerations:io.scanGenerations,advanceIndex:io.advanceIndex,reconcileIndex:io.reconcileIndex,commit:o=>io.commit(o,fault),verifyPublication:io.verifyPublication,repairExact:io.repairExact};
  }});
 }
 const api=Object.freeze({ROOT_SCHEMA,RECEIPT_SCHEMA,initialize,opened,backend,dir,file,bytes,replace,permission,sha,encode,decode});
 root.CAEVaultV3FSA=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
