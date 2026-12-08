'use strict';
const fs=require('node:fs'),path=require('node:path');
const paths=["contracts/resources.js","contracts/vault-layout.js","providers/chatgpt/storage-profile.js","lib/hash.js","lib/writer-coordinator.js","lib/vault.js","lib/configuration-document.js","providers/chatgpt/configuration-profile.js","providers/chatgpt/project-metadata.js"];
const code=Object.fromEntries(paths.map(p=>[p,fs.readFileSync(path.join(__dirname,'..',p),'utf8')]));
const run=async function runMaintenanceFixture(code){
  'use strict';
  let assertions=0,seq=0,mtime=0;
  const ok=(condition,msg)=>{if(!condition)throw Error('FAIL: '+msg);assertions++;};
  async function rejects(fn,match,msg){let e;try{await fn();}catch(x){e=x;}ok(e&&match(e),msg+(e?' ('+e.code+' '+e.message+')':' (no exception)'));}
  const encode=s=>Uint8Array.from(unescape(encodeURIComponent(String(s))),c=>c.charCodeAt(0));
  const decode=b=>decodeURIComponent(escape(Array.from(b,c=>String.fromCharCode(c)).join('')));
  class Enc{encode(s){return encode(s);}}
  class Dec{decode(b){return decode(b);}}
  function bytes(x){return typeof x==='string'?encode(x):new Uint8Array(x);}
  const concat=parts=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){out.set(p,i);i+=p.length;}return out;};
  class File{
    constructor(parts,modified=0){this.b=concat(parts.map(bytes));this.size=this.b.length;this.lastModified=modified;}
    async text(){return decode(this.b);}
    async arrayBuffer(){return this.b.slice().buffer;}
    slice(start,end){return new File([this.b.slice(start,end)]);}
    stream(){let pos=0,b=this.b;return {getReader:()=>({read:async()=>pos>=b.length?{done:true}:{done:false,value:b.slice(pos,pos+=Math.min(37,b.length-pos))},releaseLock(){}})};}
  }
  const uuid=()=>('00000000-0000-4000-8000-'+(++seq).toString(16).padStart(12,'0'));
  const missing=()=>Object.assign(Error('Missing'),{name:'NotFoundError'});
  let hook=null,corrupt=null;
  class FH{
    constructor(path){this.kind='file';this.path=path;this.data=new Uint8Array(0);this.lastModified=++mtime;this.writing=false;}
    async getFile(){return new File([this.data],this.lastModified);}
    async createWritable(opts={}){
      if(this.writing&&opts.mode==='exclusive')throw Object.assign(Error('Busy stream'),{name:'NoModificationAllowedError'});
      this.writing=true;let chunks=[],done=false;const h=this;
      const abort=async()=>{done=true;chunks=[];h.writing=false;};
      return {write:async x=>{if(done)throw Error('Closed');chunks.push(bytes(x));if(hook)await hook(h,'write');},
        close:async()=>{if(done)throw Error('Closed');if(hook)await hook(h,'before_close');
          h.data=concat(chunks);if(corrupt===h.path){h.data[0]^=1;corrupt=null;}h.lastModified=++mtime;done=true;h.writing=false;
          if(hook)await hook(h,'after_close');},abort};
    }
  }
  class Dir{
    constructor(path=''){this.path=path;this.kind='directory';this.children=new Map();}
    async *entries(){yield* this.children.entries();}
    async getDirectoryHandle(n,{create=false}={}){if(!this.children.has(n)){if(!create)throw missing();this.children.set(n,new Dir(this.path?this.path+'/'+n:n));}const x=this.children.get(n);if(x.kind!=='directory')throw Error('Not directory');return x;}
    async getFileHandle(n,{create=false}={}){if(!this.children.has(n)){if(!create)throw missing();this.children.set(n,new FH(this.path+'/'+n));}const x=this.children.get(n);if(x.kind!=='file')throw Error('Not file');return x;}
    async removeEntry(n){if(!this.children.delete(n))throw missing();}
    async isSameEntry(x){return x===this;}
  }
  function instance(persisted){
    let busy=false;const clone=x=>JSON.parse(JSON.stringify(x));
    const nav={locks:{request:async(_n,_o,fn)=>{if(busy)return fn(null);busy=true;try{return await fn({name:'writer'});}finally{busy=false;}}}};
    const root={navigator:nav,crypto:{randomUUID:uuid},chrome:{storage:{local:{get:async k=>({[k]:persisted[k]}),set:async x=>Object.assign(persisted,x)}},runtime:{getManifest:()=>({version:'0.2.0.9'})}}};
    const init=(path,extra={})=>{const m={exports:{}};new Function('globalThis','module','TextEncoder','TextDecoder','Blob','navigator','structuredClone',...Object.keys(extra),code[path])(root,m,Enc,Dec,File,nav,clone,...Object.values(extra));return m.exports;};
    init('contracts/resources.js');init('contracts/vault-layout.js');const storage=init('providers/chatgpt/storage-profile.js');const hash=init('lib/hash.js');
    const P={...storage,inertFilename:n=>n+'.cae-file',safe:(n)=>String(n)};root.ChatArchivePaths=P;
    init('lib/writer-coordinator.js');
    return {V:init('lib/vault.js',{ChatArchiveHash:hash,ChatArchivePaths:P}),H:hash,root};
  }


  const db={},a=instance(db),b=instance(db),c=instance({}),root=new Dir(),V=a.V,W=b.V,X=c.V;
  const A='account-a-1111',B='account-b-2222',C='account-c-3333';
  const identity=id=>({account_id:id,user_name:'Test User',scope_type:'personal',plan_type:'plus'});
  const acquire=async(v,id,operation='manual_export')=>{
    const lock=await v.acquireLock(true);if(!lock)throw Error('local lock unavailable');
    try{
      const shared=operation==='maintenance'?await v.acquireMaintenanceGuard(root,lock,{workspaceId:id}):
        await v.acquireVaultGuard(root,lock,{workspaceId:id,operation});
      return {lock,shared,release:async()=>{try{await shared();}finally{await lock();}}};
    }catch(e){await lock();throw e;}
  };
  const open=async(v,id)=>{
    const g=await acquire(v,id),p=await v.resolveWorkspacePrefix(root,'ChatGPT/Test User',id,identity(id));
    const s=await v.openStore(root,{requireGuard:true});await s.useWorkspace(p,id,identity(id));return {...g,p,s};
  };
  const a1=await open(V,A),PA=a1.p;await a1.release();
  const b1=await open(W,B),PB=b1.p;
  await V.writeFile(root,'ChatGPT/.chat-archive/index.json','historic'); // fixture seed, not a runtime writer
  await rejects(()=>acquire(V,A,'maintenance'),e=>e.code==='VAULT_BUSY','maintenance cannot enter while other workspace writer is active');
  ok((await V.inspectMaintenanceClaims(root)).length===0,'failed admission removes its own claim');
  // While the maintenance intent is visible, the already admitted writer
  // can finish; a new third profile may not enter. Model that interleaving
  // at the actual claim publication boundary.
  let sawIntent=false;
  hook=async(h,phase)=>{
    if(!h.path.includes('/maintenance-claims/')||phase!=='after_close')return;
    hook=null;sawIntent=(await X.inspectMaintenanceClaims(root)).length===1;
    await rejects(()=>acquire(X,C),e=>e.code==='VAULT_BUSY','new writer excluded while an admitted writer drains');
    await b1.s.writeText(PB+'/_project.md','drained',{kind:'metadata',key:B+'|m'});
    await b1.release();
  };
  let maint=await acquire(V,A,'maintenance');
  ok(sawIntent,'maintenance intent published before draining');
  ok((await W.inspectMaintenanceClaims(root)).length===1,'cross-profile claim visible');
  await rejects(()=>acquire(W,A),e=>e.code==='VAULT_BUSY','same workspace new writer waits');
  await rejects(()=>acquire(W,B),e=>e.code==='VAULT_BUSY','other workspace new writer waits');
  await rejects(()=>acquire(W,B,'legacy_import'),e=>e.code==='VAULT_BUSY','v2 import writer also waits');
  await rejects(()=>acquire(W,B,'maintenance'),e=>e.code==='VAULT_BUSY','second maintenance excluded');
  ok((await W.inspectWriterClaims(root)).length===0,'blocked writers leave no ordinary claims');
  await V.writeFile(root,PA+'/.cae/maintenance-test.json','{"verified":true}',{requireGuard:true,accountId:A});
  await rejects(()=>V.writeFile(root,PB+'/.cae/wrong.json','{}',{requireGuard:true,accountId:B}),e=>e.code==='VAULT_GUARD_UNAVAILABLE','maintenance guard does not change workspace identity');
  ok(await V.readJson(root,PA+'/.cae/maintenance-test.json')!==null,'maintenance can commit within its verified workspace');
  await maint.release();
  ok((await W.inspectMaintenanceClaims(root)).length===0,'maintenance released');
  // Exercise the real metadata renderer and writer together. Capture times
  // differ; only actual semantic changes or missing/divergent bytes write.
  for(const path of ['lib/configuration-document.js','providers/chatgpt/configuration-profile.js','providers/chatgpt/project-metadata.js'])new Function('globalThis',code[path])(a.root);
  const M=a.root.ChatArchiveMeta;
  const g=await open(V,A);
  const project={name:'Test',id:'g-p-test',workspace_id:A,instructions:'Preserve instructions',files:[{name:'a.txt',file_id:'file_a',category:'uploaded',download_status:'saved',local_path:'local/a.txt'}],connectors:[],connector_scopes_complete:true};
  const oldDate='2026-11-25T01:00:00.000Z',newDate='2026-11-26T01:00:00.000Z';
  for(const [name,render] of [['_project.md',M.renderProject],['_sources.md',M.renderSources]]){
    const path=PA+'/'+name,key=A+'|'+path;
    await g.s.writeText(path,render(project,oldDate),{kind:'metadata',key});
    const before=(await V.inspectTransactions(root,A)).counts.committed;
    const out=await g.s.writeText(path,render(project,newDate),{kind:'metadata',key,equivalent:prev=>M.sameProjectSnapshot(name,prev,project)});
    ok(out.status==='skipped'&&out.reason==='Unchanged snapshot.','timestamp-only snapshot is suppressed '+name);
    ok((await V.inspectTransactions(root,A)).counts.committed===before,'no new journal receipt '+name);
    const file=await V.lookupFile(root,path);file.handle.data=encode(render(project,oldDate)+'\nmodified');
    ok((await g.s.writeText(path,render(project,newDate),{kind:'metadata',key,equivalent:prev=>M.sameProjectSnapshot(name,prev,project)})).status==='saved','modified local metadata repaired '+name);
    const revised={...project,instructions:'Changed',files:[{...project.files[0],download_status:'unavailable'}]};
    ok((await g.s.writeText(path,render(revised,newDate),{kind:'metadata',key,equivalent:prev=>M.sameProjectSnapshot(name,prev,revised)})).status==='saved','changed semantic snapshot committed '+name);
  }
  await g.release();
  const b2=await acquire(W,B);await b2.release();
  maint=await acquire(V,A,'maintenance');
  // Simulate process loss: disk claim stays, local lock disappears.
  await maint.lock();
  await rejects(()=>acquire(W,B),e=>e.code==='VAULT_BUSY','abandoned maintenance barrier blocks writers');
  const stale=await W.inspectMaintenanceClaims(root);
  await rejects(()=>W.clearMaintenanceClaims(root,stale,false),e=>/confirm/.test(e.message),'claim recovery requires confirmation');
  await rejects(()=>W.clearMaintenanceClaims(root,stale.map(x=>({...x,modified:x.modified+1})),true),e=>e.code==='VAULT_BUSY','changed review is refused');
  ok(await W.clearMaintenanceClaims(root,stale,true)===1,'reviewed abandoned barrier cleared explicitly');
  const b3=await acquire(W,B);await b3.release();
  ok(await (await (await V.lookupFile(root,'ChatGPT/.chat-archive/index.json')).handle.getFile()).text()==='historic','v1 index untouched');
  ok((await V.inspectWriterClaims(root)).length===0&&(await V.inspectMaintenanceClaims(root)).length===0,'no leaked claims');
  return {assertions};
};
run(code).then(r=>console.log('PASS: Vault maintenance barrier',JSON.stringify(r))).catch(e=>{console.error(e);process.exitCode=1;});
