/* Scoped, lossless, hierarchical service-record store. No browser/provider IO.
 * A stream policy validates identity, terminality and retention dependencies.
 * IO is supplied only by a verified Storage & Writer scope. Blocks are content
 * addressed; state is a bounded continuation, not the authority for payloads. */
(function(root){'use strict';
const H=root.ChatArchiveHash||(typeof require==='function'?require('./hash.js'):null),enc=new TextEncoder();
const LIMITS=Object.freeze({notebook:1024,journal:256,recordBytes:65536,notebookBytes:16*1024*1024,segmentBytes:32*1024*1024,scan:4096,remove:64,ageMs:3600000,stepMs:20000});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const hex=/^[a-f0-9]{64}$/;
const evidence=text=>({bytes:enc.encode(text).length,sha256:H.hex(enc.encode(text))});
const equal=(a,b)=>!!a&&!!b&&a.bytes===b.bytes&&a.sha256===b.sha256;
const validEvidence=e=>Number.isSafeInteger(e?.bytes)&&e.bytes>0&&hex.test(e.sha256||'');
const json=x=>JSON.stringify(x)+'\n';
const err=(code,message)=>Object.assign(Error(message),{code});
const invalid=()=>err('JOURNAL_REVIEW_REQUIRED','Service journal evidence is missing, changed or unsupported; preserved for review.');
const time=s=>{const n=Date.parse(s||'');return Number.isFinite(n)?n:null;};
const transactionPolicy=Object.freeze({id:'transactions',looseName:n=>/^tx-[a-f0-9-]+\.json$/.test(n)&&uuid.test(n.slice(3,-5)),
 validate(d,name,scope,validPath){const id=name.slice(3,-5);return d?.schema==='cae.write-transaction.v2'&&d.account_id===scope.account&&d.id===id&&validPath(d.path)&&d.path.startsWith(scope.prefix+'/')&&typeof d.key==='string'&&typeof d.kind==='string'&&['prepared','data_ready','data_verified','index_committed','committed','aborted'].includes(d.phase);},
 terminal:d=>d.phase==='committed'||d.phase==='aborted',
 // Keep lifecycle/unknown job-bound receipts until their consumers have a history-aware lookup.
 // Never move directly referenced evidence or ambiguous latest revisions.
 protected:(d,refs)=>refs.has(d.id)||d.kind.startsWith('purge_')||!!d.job_id&&(!['background_update','manual_export','library'].includes(d.operation)||/(?:^|\/)Deleted\//.test(d.path)||/(?:^|\/)Deleted\//.test(d.previous_path||''))||time(d.updated_at)===null||time(d.created_at)===null,
 group:d=>JSON.stringify([d.kind,d.key,d.path]),date:d=>time(d.updated_at),committed:d=>d.phase==='committed'});
const policies=Object.freeze({transactions:transactionPolicy});
function layout(scope,policy){const base=scope.prefix+'/.cae/';return {loose:base+policy.id,notebooks:base+'notebooks/'+policy.id,journal:base+'journal/'+policy.id,state:base+'journal/'+policy.id+'/state.json',index:base+'journal/'+policy.id+'/index.json'};}
function create({scope,io,policy=transactionPolicy,limits={},now=()=>Date.now()}){
 const l={...LIMITS,...limits},p=layout(scope,policy),owner={provider:scope.provider,account_id:scope.account,prefix:scope.prefix,stream:policy.id};
 const owns=d=>d&&Object.keys(owner).every(k=>d[k]===owner[k]);
 const nameOf=path=>path.split('/').at(-1);
 const sourcePath=(level,n)=>level===1?p.loose+'/'+n:p.notebooks+'/'+n;
 const isNotebook=n=>/^nb-[a-f0-9]{64}\.json$/.test(n);
 const isSegment=n=>/^seg-[a-f0-9]{64}\.json$/.test(n);
 const blockPath=(level,ev)=>(level===1?p.notebooks+'/nb-':p.journal+'/seg-')+ev.sha256+'.json';
 const sourceValid=(level,r)=>r&&typeof r.name==='string'&&(level===1?policy.looseName(r.name):isNotebook(r.name))&&validEvidence(r.evidence);
 const ref=(name,s)=>({name,evidence:s.evidence});
 const matches=(a,b)=>a.name===b.name&&equal(a.evidence,b.evidence);
 function parse(text){try{return JSON.parse(text);}catch{throw invalid();}}
 function exactText(s,max){if(!s?.evidence||typeof s.text!=='string'||s.evidence.bytes>max||!equal(s.evidence,evidence(s.text)))throw invalid();return s.text;}
 function loose(s,n){const text=exactText(s,l.recordBytes),d=parse(text);if(!policy.validate(d,n,scope,io.validPath))throw invalid();return {data:d,text,evidence:s.evidence,name:n};}
 function notebook(s,n){const text=exactText(s,l.notebookBytes),d=parse(text);if(!isNotebook(n)||n!=='nb-'+s.evidence.sha256+'.json'||!owns(d)||d.schema!=='cae.service-notebook.v1'||!Array.isArray(d.entries)||!d.entries.length||d.entries.length>l.notebook)throw invalid();const seen=new Set();for(const e of d.entries){if(!sourceValid(1,e)||seen.has(e.name))throw invalid();seen.add(e.name);if(!policy.terminal(loose(e,e.name).data))throw invalid();}return {data:d,text,evidence:s.evidence,name:n};}
 function segment(s,n){const text=exactText(s,l.segmentBytes),d=parse(text);if(!isSegment(n)||n!=='seg-'+s.evidence.sha256+'.json'||!owns(d)||d.schema!=='cae.service-journal-segment.v1'||!uuid.test(d.group_id||'')||!Number.isSafeInteger(d.part)||d.part<0||!Array.isArray(d.notebooks)||!d.notebooks.length||d.notebooks.length>l.journal)throw invalid();const seen=new Set();for(const e of d.notebooks){if(!sourceValid(2,e)||seen.has(e.name))throw invalid();seen.add(e.name);notebook(e,e.name);}return {data:d,text,evidence:s.evidence,name:n};}
 const initial=()=>({schema:'cae.service-journal-state.v1',...owner,cursor:null,scan:null,pending:null,group:null,stats:{notebooks:0,segments:0,receipts:0,notebooks_retired:0,loose_retired:0},last:null});
 function validateState(d){if(!owns(d)||d.schema!=='cae.service-journal-state.v1'||!(d.cursor===null||policy.looseName(d.cursor))||!d.stats||!['notebooks','segments','receipts','notebooks_retired','loose_retired'].every(k=>Number.isSafeInteger(d.stats[k])&&d.stats[k]>=0))throw invalid();
  if(d.scan&&(!Array.isArray(d.scan.rows)||d.scan.rows.length>l.scan||!Number.isSafeInteger(d.scan.count)||d.scan.count<d.scan.rows.length||d.scan.count>l.scan||d.scan.rows.some(r=>!sourceValid(1,r)||!hex.test(r.group||'')||!Number.isFinite(r.date)||typeof r.committed!=='boolean'||typeof r.eligible!=='boolean')||new Set(d.scan.rows.map(r=>r.name)).size!==d.scan.rows.length))throw invalid();
  if(d.group){const g=d.group;if(!uuid.test(g.id||'')||!Number.isSafeInteger(g.part)||g.part<0||!Array.isArray(g.remaining)||g.remaining.length>l.journal||!g.remaining.length||g.remaining.some(n=>!isNotebook(n))||new Set(g.remaining).size!==g.remaining.length)throw invalid();}
  if(d.pending){const b=d.pending;if(![1,2].includes(b.level)||!validEvidence(b.destination)||b.path!==blockPath(b.level,b.destination)||!Array.isArray(b.sources)||!b.sources.length||b.sources.length>(b.level===1?l.notebook:l.journal)||b.sources.some(r=>!sourceValid(b.level,r))||new Set(b.sources.map(r=>r.name)).size!==b.sources.length||!Number.isSafeInteger(b.offset)||b.offset<0||b.offset>b.sources.length)throw invalid();if(b.level===1&&b.sources.some(r=>!sourceValid(1,r.witness)))throw invalid();if(b.level===2&&(!d.group||b.group_id!==d.group.id||b.part!==d.group.part||b.sources.some((r,i)=>r.name!==d.group.remaining[i])))throw invalid();}
  return d;}
 async function state(){const s=await io.read(p.state,2*1024*1024);if(s?.oversized)throw invalid();if(!s?.evidence)return {data:initial(),evidence:null};if(s.evidence.bytes===0)return {data:initial(),evidence:s.evidence};return {data:validateState(parse(exactText(s,2*1024*1024))),evidence:s.evidence};}
 async function save(st){const text=json(st.data);await io.put(p.state,text,st.evidence);st.evidence=evidence(text);}
 // A small authoritative catalog of live physical blocks, not an index of
 // every receipt. Publish it before retiring any redundant source. Segment
 // names include the content hash; their bodies retain source notebook proofs.
 const indexLimit=16*1024*1024;
 function emptyIndex(){return {schema:'cae.service-journal-index.v1',...owner,notebooks:{},segments:{}};}
 async function index(){const s=await io.read(p.index,indexLimit);if(s?.oversized)throw invalid();if(!s?.evidence||s.evidence.bytes===0)return {data:emptyIndex(),evidence:s?.evidence||null};const d=parse(exactText(s,indexLimit));
  if(!owns(d)||d.schema!=='cae.service-journal-index.v1'||!d.notebooks||Array.isArray(d.notebooks)||!d.segments||Array.isArray(d.segments)||typeof d.notebooks!=='object'||typeof d.segments!=='object')throw invalid();
  for(const [kind,rows] of [['nb',d.notebooks],['seg',d.segments]])for(const [name,ev] of Object.entries(rows))if(!validEvidence(ev)||name!==kind+'-'+ev.sha256+'.json')throw invalid();return {data:d,evidence:s.evidence};}
 async function publishIndex(b,decoded){const ix=await index(),name=nameOf(b.path),rows=b.level===1?ix.data.notebooks:ix.data.segments,prior=rows[name];
  if(prior&&!equal(prior,b.destination))throw invalid();
  if(!prior){if(b.level===2){for(const r of decoded.data.notebooks)if(!equal(ix.data.notebooks[r.name],r.evidence))throw invalid();for(const r of decoded.data.notebooks)delete ix.data.notebooks[r.name];}rows[name]=b.destination;const raw=json(ix.data);if(enc.encode(raw).length>indexLimit)throw invalid();await io.put(p.index,raw,ix.evidence);await io.assert(p.index,evidence(raw));}
  else {if(b.level===2&&decoded.data.notebooks.some(r=>Object.hasOwn(ix.data.notebooks,r.name)))throw invalid();await io.assert(p.index,ix.evidence);}
 }

 function body(level,rows,group){return level===1?json({schema:'cae.service-notebook.v1',...owner,entries:rows.map(({name,text,evidence})=>({name,text,evidence}))}):json({schema:'cae.service-journal-segment.v1',...owner,group_id:group.id,part:group.part,notebooks:rows.map(({name,text,evidence})=>({name,text,evidence}))});}
 async function build(level,refs,group){const rows=[];for(const r of refs){const s=await io.read(sourcePath(level,r.name),level===1?l.recordBytes:l.notebookBytes);if(!equal(s?.evidence,r.evidence))throw invalid();const row=level===1?loose(s,r.name):notebook(s,r.name);if(level===1&&!policy.terminal(row.data))throw invalid();rows.push(row);}return body(level,rows,group);}
 async function stage(st,level,refs,text){const dest=evidence(text),max=level===1?l.notebookBytes:l.segmentBytes;if(dest.bytes>max)throw invalid();st.data.pending={level,path:blockPath(level,dest),destination:dest,sources:refs,offset:0,...(level===2?{group_id:st.data.group.id,part:st.data.group.part}:{})};await save(st);const current=await io.read(st.data.pending.path,max);if(current?.oversized)throw invalid();if(!current?.evidence||current.evidence.bytes===0)await io.put(st.data.pending.path,text,current?.evidence||null);else if(!equal(current.evidence,dest))throw invalid();await io.assert(st.data.pending.path,dest);}
 async function finishPending(st,until,refs){const b=st.data.pending;const max=b.level===1?l.notebookBytes:l.segmentBytes;let dest=await io.read(b.path,max);
  if(dest?.oversized)throw invalid();if(!dest?.evidence||dest.evidence.bytes===0){const text=await build(b.level,b.sources,st.data.group);if(!equal(evidence(text),b.destination))throw invalid();await io.put(b.path,text,dest?.evidence||null);dest=await io.read(b.path,max);}
  if(!equal(dest?.evidence,b.destination))throw invalid();const decoded=b.level===1?notebook(dest,nameOf(b.path)):segment(dest,nameOf(b.path));
  const rows=b.level===1?decoded.data.entries:decoded.data.notebooks;if(rows.length!==b.sources.length||rows.some((r,i)=>!matches(r,b.sources[i])))throw invalid();
  await publishIndex(b,decoded);
  const published=await index();
  let removed=0,retained=0;const witnesses=new Map();
  // Guard, destination verification, and exact source checks on every bounded
  // continuation. If interrupted, already absent sources are safe to skip.
  await io.assert(b.path,b.destination);
  for(;b.offset<b.sources.length&&removed+retained<l.remove&&(removed+retained===0||now()<until);b.offset++){
   const r=b.sources[b.offset],path=sourcePath(b.level,r.name);await io.check();const s=await io.read(path,b.level===1?l.recordBytes:l.notebookBytes);
   if(s?.oversized)throw invalid();if(!s?.evidence){retained++;continue;}if(!equal(s.evidence,r.evidence))throw invalid();
   // A newly referenced loose receipt stays loose, even after publication.
   if(b.level===1){const d=loose(s,r.name).data;if(policy.protected(d,refs)){retained++;continue;}let w=witnesses.get(r.witness.name);if(!w){const observed=await io.read(sourcePath(1,r.witness.name),l.recordBytes);if(observed?.evidence&&equal(observed.evidence,r.witness.evidence)){w=loose(observed,r.witness.name).data;witnesses.set(r.witness.name,w);}}if(!w||!policy.committed(w)||policy.group(w)!==policy.group(d)||!(policy.date(w)>policy.date(d))){retained++;continue;}}
   await io.assert(p.index,published.evidence);await io.remove(path,r.evidence);removed++;
  }
  await io.assert(b.path,b.destination);
  if(b.level===1)st.data.stats.loose_retired+=removed;
  if(b.offset===b.sources.length){if(b.level===1){st.data.stats.notebooks++;st.data.stats.receipts+=rows.length;}else{st.data.stats.segments++;st.data.stats.notebooks_retired+=rows.length;const g=st.data.group;g.remaining=g.remaining.slice(rows.length);g.part++;if(!g.remaining.length)st.data.group=null;}st.data.pending=null;}
  st.data.last={stage:b.level===1?'notebook':'journal',removed,retained,at:now()};await save(st);return {status:'working',removed,retained,more:true,state:st.data};
 }
 const groupKey=d=>H.hex(enc.encode(policy.group(d)));
 async function nextNotebook(st,refs,until){const files=await io.list(p.loose),names=files.filter(r=>r.kind==='file'&&policy.looseName(r.name)).map(r=>r.name).sort();
  if(names.length<l.notebook){if(st.data.scan){st.data.scan=null;await save(st);}return {status:'idle',loose:names.length,more:false};}
  // Persist compact selection evidence across short steps. Name enumeration is
  // bounded; contents are read in rotating windows, never whole historical log.
  const scan=st.data.scan||={rows:[],count:0,unknown:0};const start=st.data.cursor===null?0:names.findIndex(n=>n>st.data.cursor);
  const offset=start<0?names.length:start;let last=st.data.cursor,exhausted=true;
  for(const name of names.slice(offset,offset+l.scan-scan.count)){
   if(now()>=until&&scan.count>0){exhausted=false;break;}last=name;scan.count++;
   try{const s=await io.read(sourcePath(1,name),l.recordBytes);if(s?.oversized)throw invalid();if(!s?.evidence)continue;const r=loose(s,name),d=r.data,date=policy.date(d);if(date===null)continue;
    scan.rows.push({...ref(name,r),group:groupKey(d),date,committed:policy.committed(d),eligible:policy.terminal(d)&&!policy.protected(d,refs)&&date<now()-l.ageMs});}
   catch(e){if(e.code!=='JOURNAL_REVIEW_REQUIRED'&&e.name!=='SyntaxError')throw e;scan.unknown=(scan.unknown||0)+1;}
  }
  st.data.cursor=last;
  const latest=new Map();for(const r of scan.rows)if(r.committed&&(!latest.has(r.group)||latest.get(r.group).date<r.date))latest.set(r.group,r);
  const candidates=scan.rows.filter(r=>r.eligible&&r.date<(latest.get(r.group)?.date??-Infinity)).sort((a,b)=>a.date-b.date||a.name.localeCompare(b.name));
  if(candidates.length<l.notebook){const done=scan.count>=l.scan||exhausted;const summary={status:done?'idle':'scanning',loose:names.length,scanned:scan.count,eligible:candidates.length,unknown:scan.unknown||0,more:!done};st.data.last={stage:'scan',...summary,at:now()};if(done){st.data.scan=null;if(last===names.at(-1)||start<0)st.data.cursor=null;}await save(st);return summary;}
  // The selection checkpoint is not authority. Re-read each exact receipt
  // and its strictly newer committed witness before publishing a notebook.
  const rows=[],proofs=[],witnesses=new Map();let bytes=512+enc.encode(json(owner)).length;
  for(const r of candidates.slice(0,l.notebook)){
   const s=await io.read(sourcePath(1,r.name),l.recordBytes),wref=latest.get(r.group);if(!equal(s?.evidence,r.evidence)){st.data.scan=null;await save(st);return {status:'changed',more:true};}
   const row=loose(s,r.name),d=row.data;if(!policy.terminal(d)||policy.protected(d,refs)||!(policy.date(d)<now()-l.ageMs)){st.data.scan=null;await save(st);return {status:'changed',more:true};}
   let w=witnesses.get(wref.name);if(!w){const observed=await io.read(sourcePath(1,wref.name),l.recordBytes);if(!equal(observed?.evidence,wref.evidence)){st.data.scan=null;await save(st);return {status:'changed',more:true};}w=loose(observed,wref.name);witnesses.set(wref.name,w);}
   if(!policy.committed(w.data)||policy.group(w.data)!==policy.group(d)||!(policy.date(w.data)>policy.date(d)))throw invalid();
   const size=enc.encode(JSON.stringify({name:row.name,text:row.text,evidence:row.evidence})).length+1;if(bytes+size>l.notebookBytes)break;rows.push(row);proofs.push({...ref(r.name,row),witness:ref(w.name,w)});bytes+=size;
  }
  if(rows.length<2)throw invalid();const text=body(1,rows,null);st.data.scan=null;st.data.cursor=null;await stage(st,1,proofs,text);return {status:'working',more:true,staged:rows.length,loose:names.length,byte_limited:rows.length<l.notebook};
 }
 async function nextSegment(st,until){if(!st.data.group){const ix=await index(),all=await io.list(p.notebooks),known=new Set(all.filter(r=>r.kind==='file'&&isNotebook(r.name)).map(r=>r.name));if(Object.keys(ix.data.notebooks).some(n=>!known.has(n)))throw invalid();const files=all.filter(r=>r.kind==='file'&&Object.hasOwn(ix.data.notebooks,r.name)&&Number.isFinite(r.modified)&&r.modified<now()-l.ageMs).sort((a,b)=>a.modified-b.modified||a.name.localeCompare(b.name));if(files.length<l.journal)return null;st.data.group={id:io.uuid(),part:0,remaining:files.slice(0,l.journal).map(r=>r.name)};await save(st);}
  const rows=[];let bytes=1024+enc.encode(json(owner)).length;
  for(const name of st.data.group.remaining){if(now()>=until&&rows.length)break;const s=await io.read(sourcePath(2,name),l.notebookBytes),r=notebook(s,name);const size=enc.encode(JSON.stringify({name:r.name,text:r.text,evidence:r.evidence})).length+1;if(bytes+size>l.segmentBytes)break;rows.push(r);bytes+=size;}
  if(!rows.length)throw invalid();const text=body(2,rows,st.data.group);await stage(st,2,rows.map(r=>ref(r.name,r)),text);return {status:'working',more:true,staged_notebooks:rows.length};
 }
 async function step(refs=new Set()){const until=now()+l.stepMs;await io.check();const st=await state(),ix=await index();if(!ix.evidence?.bytes){if(st.data.stats.notebooks||st.data.stats.segments||st.data.pending?.offset)throw invalid();const files=[...await io.list(p.notebooks),...await io.list(p.journal)].filter(x=>isNotebook(x.name)||isSegment(x.name));if(files.some(x=>x.name!==nameOf(st.data.pending?.path||'')))throw invalid();}if(st.data.pending)return finishPending(st,until,refs);const s=await nextSegment(st,until);if(s)return s;return nextNotebook(st,refs,until);}
 // Explicit historical reader; ordinary recovery works on retained loose
 // receipts. Yield one verified physical block at a time, never the whole log.
 async function* history(){let ix;try{ix=await index();}catch(e){yield {path:p.index,error:e.code||'JOURNAL_INDEX_READ_FAILED'};return;}
  for(const [dir,level,registered] of [[p.notebooks,1,ix.data.notebooks],[p.journal,2,ix.data.segments]]){
   const files=await io.list(dir),names=new Set(files.filter(f=>f.kind==='file').map(f=>f.name));
   for(const name of Object.keys(registered))if(!names.has(name))yield {path:dir+'/'+name,error:'JOURNAL_INDEXED_BLOCK_MISSING'};
   for(const f of files){if(['state.json','index.json'].includes(f.name)&&level===2)continue;const path=dir+'/'+f.name;await io.check();try{if(f.kind!=='file')throw invalid();const s=await io.read(path,level===1?l.notebookBytes:l.segmentBytes);const d=level===1?notebook(s,f.name):segment(s,f.name);if(Object.hasOwn(registered,f.name)&&!equal(registered[f.name],s.evidence))throw invalid();
    // A crash can leave an exact redundant, unindexed block. It remains
    // readable as evidence; its unindexed status is reported explicitly.
    const rows=level===1?d.data.entries:d.data.notebooks.flatMap(x=>notebook(x,x.name).data.entries);yield {path,evidence:s.evidence,rows,indexed:Object.hasOwn(registered,f.name)};
   }catch(e){yield {path,error:e.code||'JOURNAL_READ_FAILED'};}}
  }
 }
 return Object.freeze({step,history,layout:p,status:async({inventory=false}={})=>{const s=await state();let physical=null;if(inventory){const a=await io.list(p.loose),b=await io.list(p.notebooks),c=await io.list(p.journal);physical={loose:a.filter(x=>x.kind==='file'&&policy.looseName(x.name)).length,notebooks:b.filter(x=>x.kind==='file'&&isNotebook(x.name)).length,segments:c.filter(x=>x.kind==='file'&&isSegment(x.name)).length,unknown:a.filter(x=>x.kind!=='file'||!policy.looseName(x.name)).length+b.filter(x=>x.kind!=='file'||!isNotebook(x.name)).length+c.filter(x=>!['state.json','index.json'].includes(x.name)&&(x.kind!=='file'||!isSegment(x.name))).length};}return {scope:owner,physical,pending:s.data.pending?{level:s.data.pending.level,total:s.data.pending.sources.length,done:s.data.pending.offset}:null,group:s.data.group?{remaining:s.data.group.remaining.length,part:s.data.group.part}:null,stats:s.data.stats,last:s.data.last};}});
}
const api=Object.freeze({create,policies,transactionPolicy,LIMITS,evidence,equal,layout});if(typeof module!=='undefined'&&module.exports)module.exports=api;root.CAEServiceJournal=api;
})(globalThis);
