'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const J=require('../lib/service-journal.js');
const R=require('../lib/archive-job-runtime.js');
const Scheduler=require('../lib/journal-maintenance.js');
const HOUR=3600000,base=Date.parse('2026-12-11T00:00:00Z');
const id=i=>'00000000-0000-4000-8000-'+i.toString(16).padStart(12,'0');
const ev=text=>({bytes:Buffer.byteLength(text),sha256:crypto.createHash('sha256').update(text).digest('hex')});
function fixture(provider='chatgpt',limits={}){
 const account=provider==='chatgpt'?'account-one':'account-two',prefix=(provider==='chatgpt'?'ChatGPT':'Claude')+'/Workspace_A',scope={provider,account,prefix},files=new Map(),p=J.layout(scope,J.transactionPolicy);let now=base,seq=1000000,fail=null;
 function putRaw(path,text,modified=base-2*HOUR){files.set(path,{text,evidence:ev(text),modified});}
 const io={validPath:p=>p.startsWith(prefix+'/')&&!p.includes('..'),uuid:()=>id(++seq),check:async()=>{},
  async list(dir){return [...files].filter(([p])=>p.startsWith(dir+'/')&&!p.slice(dir.length+1).includes('/')).map(([p,s])=>({name:p.slice(dir.length+1),kind:'file',modified:s.modified}));},
  async read(path,max){const r=files.get(path);return r&&r.evidence.bytes>max?{oversized:true}:r?{...r}:{evidence:null,text:null};},
  async assert(path,expected){assert.deepEqual(files.get(path)?.evidence,expected);},
  async put(path,text,expected){assert.deepEqual(files.get(path)?.evidence||null,expected);putRaw(path,text,now);if(fail)await fail('put',path);},
  async remove(path,expected){await io.assert(path,expected);files.delete(path);if(fail)await fail('remove',path);}};
 const engine=()=>J.create({scope,io,limits,now:()=>now});
 const seed=(i,extra={})=>{const name='tx-'+id(i)+'.json',path=p.loose+'/'+name,text=JSON.stringify({schema:'cae.write-transaction.v2',id:id(i),account_id:account,kind:'control',key:'sync',path:prefix+'/.cae/sync.json',phase:'committed',operation:'background_update',created_at:new Date(base-3*HOUR+i*10).toISOString(),updated_at:new Date(base-3*HOUR+i*10).toISOString(),...extra})+'\n';putRaw(path,text);return path;};
 return {files,scope,p,io,engine,seed,putRaw,setFail:x=>fail=x,advance:ms=>now+=ms};
}
async function drain(f,refs=new Set(),max=10000){let r;for(let i=0;i<max;i++){r=await f.engine().step(refs);if(!r.more)return r;}throw Error('maintenance did not settle');}
async function historical(f){const rows=new Map(),bad=[];for await(const b of f.engine().history()){if(b.error){bad.push(b);continue;}for(const x of b.rows){if(rows.has(x.name))assert.equal(rows.get(x.name),x.text);rows.set(x.name,x.text);}}return {rows,bad};}
(async()=>{
 assert.equal(J.LIMITS.notebook,1024);assert.equal(J.LIMITS.journal,256);
 for(const provider of ['chatgpt','claude']){
  const f=fixture(provider,{notebook:4,journal:2,scan:16,remove:2,ageMs:HOUR});
  for(let i=1;i<=10;i++)f.seed(i,{job_id:'snapshot-job',operation:'background_update'});
  const pending=f.seed(11,{phase:'data_verified'}),foreign=f.seed(12,{account_id:'foreign'}),unknown=f.seed(13,{phase:'unknown'}),protectedPath=f.seed(14,{key:'reference'});
  const refs=new Set([id(14)]),latest=f.p.loose+'/tx-'+id(10)+'.json';
  const initial=new Map(f.files);await drain(f,refs);
  let st=await f.engine().status({inventory:true});assert.equal(st.physical.notebooks,2);assert.equal(st.physical.loose,6);assert.equal(st.stats.loose_retired,8);for(const path of [pending,foreign,unknown,protectedPath,latest])assert.equal(f.files.get(path).text,initial.get(path).text);
  f.advance(2*HOUR);await drain(f,refs);st=await f.engine().status({inventory:true});assert.equal(st.physical.notebooks,0);assert.equal(st.physical.segments,1);assert.equal(st.stats.notebooks_retired,2);
  const h=await historical(f);assert.equal(h.bad.length,0);assert.equal(h.rows.size,8);for(const [name,text] of h.rows)assert.equal(text,initial.get(f.p.loose+'/'+name).text);
 }
 // Publication and deletion failures. Same durable continuation is restarted.
 for(const cut of ['state','notebook','catalog','retire','segment','retire_notebook']){
  const f=fixture('chatgpt',{notebook:4,journal:2,scan:16,remove:2,ageMs:HOUR});for(let i=1;i<=10;i++)f.seed(i);const initial=new Map(f.files);
  if(['segment','retire_notebook'].includes(cut)){await drain(f);f.advance(2*HOUR);}
  let crashed=false;f.setFail((stage,path)=>{const match=cut==='state'?stage==='put'&&path===f.p.state:cut==='notebook'?stage==='put'&&path.includes('/nb-'):cut==='catalog'?stage==='put'&&path===f.p.index:cut==='retire'?stage==='remove'&&path.startsWith(f.p.loose+'/'):cut==='segment'?stage==='put'&&path.includes('/seg-'):stage==='remove'&&path.includes('/nb-');if(match&&!crashed){crashed=true;throw Error('simulated stop');}});
  await assert.rejects(drain(f),/simulated stop/);assert(crashed);f.setFail(null);await drain(f);f.advance(2*HOUR);await drain(f);
  const h=await historical(f);assert.equal(h.bad.length,0);for(const [path,row] of initial){const name=path.split('/').at(-1);assert.equal(f.files.get(path)?.text??h.rows.get(name),row.text);}
 }
 // If a packed source changes before cleanup, preserve it and stop.
 {const f=fixture('chatgpt',{notebook:4,journal:2,scan:16,remove:2});for(let i=1;i<=8;i++)f.seed(i);await f.engine().step();const state=JSON.parse(f.files.get(f.p.state).text),path=f.p.loose+'/'+state.pending.sources[0].name;f.putRaw(path,'changed');await assert.rejects(f.engine().step(),e=>e.code==='JOURNAL_REVIEW_REQUIRED');assert.equal(f.files.get(path).text,'changed');}
 // New index reference after publication: preserve source even though archived.
 {const f=fixture('chatgpt',{notebook:4,journal:2,scan:16,remove:8});for(let i=1;i<=8;i++)f.seed(i);await f.engine().step();const state=JSON.parse(f.files.get(f.p.state).text),n=state.pending.sources[0].name,path=f.p.loose+'/'+n;await f.engine().step(new Set([n.slice(3,-5)]));assert(f.files.has(path));assert((await historical(f)).rows.has(n));}
 // Missing catalog or indexed block cannot authorize more retirement.
 {const f=fixture('chatgpt',{notebook:4,journal:2,scan:16,remove:8});for(let i=1;i<=10;i++)f.seed(i);await drain(f);const index=f.files.get(f.p.index);f.files.delete(f.p.index);await assert.rejects(f.engine().step(),e=>e.code==='JOURNAL_REVIEW_REQUIRED');f.files.set(f.p.index,index);const n=Object.keys(JSON.parse(index.text).notebooks)[0];f.files.delete(f.p.notebooks+'/'+n);await assert.rejects(f.engine().step(),e=>e.code==='JOURNAL_REVIEW_REQUIRED');assert((await historical(f)).bad.some(x=>x.error==='JOURNAL_INDEXED_BLOCK_MISSING'));}
 // Scale: real 1024-record notebooks, >30k logical receipts, preserved bytes.
 {const f=fixture('chatgpt',{scan:4096,remove:1024});for(let i=1;i<=38000;i++)f.seed(i);const original=f.files.size;await drain(f);const st=await f.engine().status({inventory:true});assert(st.physical.notebooks>=36);assert(st.physical.loose<1025);const h=await historical(f);assert.equal(h.bad.length,0);assert.equal(h.rows.size+st.physical.loose,original);assert(h.rows.size>30000);console.log('Scale: '+original+' loose -> '+st.physical.loose+' loose + '+st.physical.notebooks+' notebooks');}
 // Real second-level threshold; physically small notebooks simulate byte-bounded
 // blocks. The group owns 256 notebooks, segments retain their exact contents.
 {const f=fixture('chatgpt',{notebook:2,scan:4,remove:256});for(let i=1;i<=513;i++)f.seed(i);await drain(f);let st=await f.engine().status({inventory:true});assert.equal(st.physical.notebooks,256);f.advance(2*HOUR);await drain(f);st=await f.engine().status({inventory:true});assert.equal(st.physical.notebooks,0);assert(st.physical.segments>=1);assert.equal(st.stats.notebooks_retired,256);assert.equal((await historical(f)).rows.size,512);}
 // Alarm fairness, recurring hourly admission, restart continuation, disabled scope.
 {let t=base,enabled=true,seen=[],state={},alarm=null;const storage={get:async k=>({[k]:structuredClone(state[k])}),set:async x=>Object.assign(state,structuredClone(x))},alarms={get:async()=>alarm,create:async(_n,x)=>{alarm=x;},clear:async()=>{alarm=null;}},writers=()=>['chatgpt','claude'].map(provider=>({provider,writer:{journalAccounts:async()=>enabled?['account']:[],compactJournal:async()=>{seen.push(provider);return {status:'working',more:seen.length<3};}}}));
  const create=()=>Scheduler.create({writers,storage,alarms,now:()=>t});await create().startup();assert(alarm);await create().tick();t+=60000;await create().tick();assert.deepEqual(seen,['chatgpt','claude']);t+=60000;await create().tick();assert.equal(seen.length,3);enabled=false;await create().startup();assert.equal(alarm,null);}
 console.log('PASS: hierarchical service journal, exact history, interruption, retention, 38k scale, L2 threshold and scheduled fairness');
})().catch(e=>{console.error(e);process.exitCode=1;});
