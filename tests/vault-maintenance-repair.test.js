'use strict';
const fs=require('node:fs'),path=require('node:path');
const paths=["contracts/resources.js","contracts/vault-layout.js","providers/chatgpt/storage-profile.js","lib/hash.js","lib/writer-coordinator.js","lib/vault.js","lib/vault-maintenance.js","lib/configuration-document.js","providers/chatgpt/configuration-profile.js","providers/chatgpt/project-metadata.js"];
const code=Object.fromEntries(paths.map(p=>[p,fs.readFileSync(path.join(__dirname,'..',p),'utf8')]));
const run=async function runRepairFixture(code){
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



  const a=instance({}),b=instance({}),root=new Dir(),V=a.V,W=b.V;
  const A='account-repair-1111',B='account-other-2222';
  const identity=id=>({account_id:id,user_name:'Repair User',scope_type:'personal',plan_type:'plus'});
  const open=async(v,id)=>{
    const lock=await v.acquireLock(true),shared=await v.acquireVaultGuard(root,lock,{workspaceId:id,operation:'manual_export'});
    const p=await v.resolveWorkspacePrefix(root,'ChatGPT/Repair User',id,identity(id));
    const s=await v.openStore(root,{requireGuard:true});await s.useWorkspace(p,id,identity(id));
    return {p,s,release:async()=>{try{await shared();}finally{await lock();}}};
  };
  new Function('globalThis','TextEncoder','TextDecoder',code['lib/vault-maintenance.js'])(a.root,Enc,Dec);
  for(const path of ['lib/configuration-document.js','providers/chatgpt/configuration-profile.js','providers/chatgpt/project-metadata.js'])new Function('globalThis',code[path])(a.root);
  const M=a.root.ChatArchiveVaultMaintenance,Meta=a.root.ChatArchiveMeta;
  const get=async path=>{const loc=await V.lookupFile(root,path);return loc?(await loc.handle.getFile()).text():null;};
  const seed=(path,text)=>V.writeFile(root,path,text); // fixture only, outside runtime guard
  const remove=async path=>{const loc=await V.lookupFile(root,path);if(loc)await loc.dir.removeEntry(loc.filename);};
  const p1=await open(V,A),PA=p1.p,pid='g-p-123456789012345678901234567890ab',cid='conversation-repair-1';
  const rows=await p1.s.registerContainers(V.storage.containerSpecs([{id:pid,name:'Test Project'}]));
  const projectDir=PA+'/'+rows[0].directory,chatPath=projectDir+'/Chat ['+cid+'].md',metaPath=projectDir+'/_project.md';
  const md='---\ntitle: "Chat"\nconversation_id: "'+cid+'"\nproject_id: "'+pid+'"\nproject: "Test Project"\nupdated: "2026-11-20T01:02:03Z"\narchived: false\n---\n\nArchive content';
  const project={name:'Test Project',id:pid,workspace_id:A,instructions:'Keep original',files:[],connectors:[],connector_scopes_complete:true};
  await p1.s.writeText(chatPath,md,{kind:'chats',key:A+'|'+cid});
  await p1.s.writeText(metaPath,Meta.renderProject(project,'2026-11-25T01:00:00.000Z'),{kind:'metadata',key:A+'|'+metaPath});
  const binary=Uint8Array.from([0,255,1,2,128,64]),assetPath=projectDir+'/Sources/original.zip';
  const job={key:pid+':file_original',fileId:'file_original',projectId:pid,name:'original.zip',path:assetPath,category:'uploaded',expectedBytes:binary.length};
  const decision=await p1.s.decideSource(job,A),target=await p1.s.beginSource(decision,job),sha=a.H.hex(binary);
  await target.stream.write(binary);await p1.s.stageSourceCommit(job,decision,sha,binary.length);await target.stream.close();
  await p1.s.completeSource(job,decision,target,sha,binary.length);await p1.release();
  const p2=await open(W,B),PB=p2.p,otherPath=PB+'/_other.md';
  await p2.s.writeText(otherPath,'other workspace',{kind:'metadata',key:B+'|other'});await p2.release();
  const legacy='ChatGPT/.chat-archive/index.json';await seed(legacy,'v1 bytes untouched');
  const C=PA+'/.cae/chats.json',R=PA+'/.cae/resources.json',K=PA+'/.cae/containers.json',G=V.storage.registrationPath(A);
  let plan=await M.build(root,A);
  ok(plan.counts.repairs===0&&plan.counts.unresolved===0,'healthy archive review clean');
  const originalChat=await get(chatPath),originalBinary=await V.digestStream(await (await V.lookupFile(root,assetPath)).handle.getFile());
  await seed(C,'{broken chat index');await seed(R,'{broken resource index');await seed(K,'{broken container index');await remove(G);
  plan=await M.build(root,A);
  ok(plan.counts.repairs===4&&plan.counts.unresolved===0,'registered scope reconstructed from independent chat, metadata and source receipts');
  ok(await get(C)==='{broken chat index'&&await get(G)===null,'review is read only');
  // Fault at the durable prepared boundary: target not yet written.
  let interrupted=false;
  hook=async(h,phase)=>{
    if(!interrupted&&h.path.endsWith('.repair.json')&&phase==='after_close'){
      const d=JSON.parse(decode(h.data));
      if(d.phase==='prepared'){interrupted=true;hook=null;throw Error('interrupted after staging');}
    }
  };
  let result=await M.run(root,A,plan);
  ok(interrupted&&!result.complete&&result.error.includes('interrupted'),'interrupted repair reported');
  ok(await get(G)===null,'prepared replacement did not modify target');
  plan=await M.build(root,A);
  ok(plan.counts.finalizations===1&&plan.counts.repairs===4,'prepared repair resumed by reviewed identical replacement');
  result=await M.run(root,A,plan);
  ok(result.complete&&result.repairs.length===4&&result.finalized.length===1,'repair completes with prepared receipt finalized');
  ok((await V.registeredWorkspace(root,A)).prefix===PA,'registration restored');
  const ledger=await V.readJson(root,C),index=await V.readIndex(root,PA,A),registry=await V.readJson(root,K);
  ok(ledger.chats[cid].path===chatPath&&ledger.chats[cid].sha256===a.H.hex(encode(md)),'chat index exact verified bytes');
  ok(index.sources[A+'|'+job.key].file_id===job.fileId&&index.sources[A+'|'+job.key].sha256===sha&&index.sources[A+'|'+job.key].remote_fingerprint===null,'source identity and original bytes restored without invented revision');
  ok(registry.items.length===1&&registry.items[0].directory===rows[0].directory,'original container path preserved');
  ok(await get(chatPath)===originalChat&&await V.digestStream(await (await V.lookupFile(root,assetPath)).handle.getFile())===originalBinary,'archive payloads untouched');
  ok(await get(otherPath)==='other workspace'&&await get(legacy)==='v1 bytes untouched','other workspace and legacy untouched');
  const base=PA+'/.cae/maintenance';
  let backups=[];
  for await(const [name,d] of (await V.parentDirectory(root,base+'/placeholder')).dir.entries())
    for await(const [f,h] of d.entries())if(f.endsWith('.before.bin'))backups.push(await (await h.getFile()).text());
  ok(backups.includes('{broken chat index')&&backups.includes('{broken resource index')&&backups.includes('{broken container index'),'exact original corrupt controls retained');
  // A stale review cannot change data after the user edits an index.
  await seed(C,'{damaged again');plan=await M.build(root,A);await seed(C,'{changed after review');
  result=await M.run(root,A,plan);
  ok(!result.complete&&result.error.includes('changed after review')&&await get(C)==='{changed after review','changed review refused');
  plan=await M.build(root,A);result=await M.run(root,A,plan);ok(result.complete,'fresh review repairs again');
  // Fault after target bytes committed but before receipt finalization.
  await seed(C,'{damaged again 2');plan=await M.build(root,A);
  hook=async(h,phase)=>{if(h.path===C&&phase==='after_close'){hook=null;throw Error('interrupted after replacement');}};
  result=await M.run(root,A,plan);ok(!result.complete&&result.error.includes('interrupted'),'post-replacement interruption recorded');
  plan=await M.build(root,A);ok(plan.counts.repairs===0&&plan.counts.finalizations===1,'already-applied replacement found by exact evidence');
  result=await M.run(root,A,plan);ok(result.complete&&result.finalized.length===1,'applied receipt finalized without rewriting control');
  // Supply an older redundant receipt with the same verified data. Preserve
  // all original text, latest committed proof and source transaction IDs.
  const journal=PA+'/.cae/transactions';
  let latest=null;
  for await(const [name,h] of (await V.parentDirectory(root,journal+'/placeholder')).dir.entries()){
    const raw=await (await h.getFile()).text(),d=JSON.parse(raw);
    if(d.kind==='chat'&&d.phase==='committed')latest=d;
  }
  ok(!!latest,'real writer committed chat receipt');
  const oldId=uuid(),oldPath=journal+'/tx-'+oldId+'.json',oldRaw=JSON.stringify({...latest,id:oldId,updated_at:'2025-01-01T00:00:00Z'})+'\n';
  await seed(oldPath,oldRaw);
  plan=await M.build(root,A);
  ok(plan.pack.some(x=>x.id===oldId)&&!plan.pack.some(x=>x.id===latest.id),'only superseded terminal receipt selected');
  hook=async(h,phase)=>{if(h.path.includes('/receipts-')&&phase==='after_close'){hook=null;throw Error('interrupted after pack write');}};
  result=await M.run(root,A,plan);
  ok(!result.complete&&await get(oldPath)===oldRaw,'pack interruption leaves all original receipts');
  plan=await M.build(root,A);result=await M.run(root,A,plan);
  ok(result.complete&&result.packs.reduce((n,r)=>n+r.removed,0)>=1&&await get(oldPath)===null,'retry packs and removes exact redundant receipts');
  let packed=false;
  for await(const [name,d] of (await V.parentDirectory(root,base+'/placeholder')).dir.entries())
    for await(const [f,h] of d.entries())if(f.startsWith('receipts-')){
      const data=JSON.parse(await (await h.getFile()).text());
      if(data.entries.some(e=>e.id===oldId&&e.text===oldRaw&&e.evidence.sha256===a.H.hex(encode(oldRaw))))packed=true;
    }
  ok(packed&&await get(journal+'/tx-'+latest.id+'.json')!==null,'packed bytes exact and latest proof remains');
  plan=await M.build(root,A);ok(plan.counts.packed_receipts>=1&&plan.counts.unresolved===0,'packed evidence is readable in later maintenance');
  // Mismatched original cannot be silently re-indexed or allow compaction.
  const asset=await V.lookupFile(root,assetPath);asset.handle.data[0]^=1;
  await seed(R,'{broken again');plan=await M.build(root,A);
  ok(!plan.repairs.some(x=>x.kind==='resources')&&plan.findings.some(x=>x.code==='resource_reconstruction_unverified')&&plan.pack.length===0,'corrupt original blocks reconstruction and compaction');
  ok(await get(R)==='{broken again','ambiguous repair leaves old control bytes');
  const wrong={...ledger,account_id:B};await seed(C,JSON.stringify(wrong));
  plan=await M.build(root,A);ok(plan.repairs.length===0&&plan.findings.some(x=>x.code==='conflicting_control_owner'),'foreign control ownership blocks all repair');
  ok((await V.inspectMaintenanceClaims(root)).length===0,'maintenance guard released after all runs');
  return {assertions};
};
run(code).then(r=>console.log('PASS: Vault repair, interruption recovery, exact receipt packs',JSON.stringify(r))).catch(e=>{console.error(e);process.exitCode=1;});
