'use strict';
const fs=require('node:fs'),path=require('node:path');
const paths=["contracts/resources.js","contracts/vault-layout.js","providers/chatgpt/storage-profile.js","lib/hash.js","lib/writer-coordinator.js","lib/vault.js","lib/library-vault.js","lib/vault-integrity.js","providers/chatgpt/legacy-v1.js","lib/vault-import-v1.js","lib/portable-preferences.js","lib/export-selection.js","providers/chatgpt/job-profile.js","lib/markdown-primitives.js","providers/chatgpt/markdown-profile.js","lib/csd-markup.js", "lib/structured-document.js", "lib/csd-core.js","lib/archive-storage-port.js","lib/vault-v2-dialogue.js","lib/dialogue-storage.js", "lib/csd-preview.js", "lib/markdown.js","lib/normalize.js","providers/chatgpt/library-inventory.js","lib/library-policy.js","lib/vault-onboarding.js"];
const code=Object.fromEntries(paths.map(p=>[p,fs.readFileSync(path.join(__dirname,'..',p),'utf8')]));
const run=async function runCommonWriterFixture(code){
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

  const db={},a=instance(db),b=instance(db),root=new Dir(),V=a.V,W=b.V;
  const A='a1234567-1111-4000-8000-000000000001',B='a1234567-2222-4000-8000-000000000002';
  const identity=id=>({account_id:id,user_name:'Test User',scope_type:'personal',plan_type:'plus'});
  const old='ChatGPT/Workspace old/_project.md';
  await V.writeFile(root,old,'historic');await V.writeFile(root,'ChatGPT/.chat-archive/index.json','broken v1');
  const hold=async(v,id)=>{const lock=await v.acquireLock(true);if(!lock)throw Error('local lock unavailable');let shared;try{shared=await v.acquireVaultGuard(root,lock,{workspaceId:id,operation:'manual_export'});return async()=>{try{await shared();}finally{await lock();}};}catch(e){await lock();throw e;}};
  const guarded=async(v,id)=>{const release=await hold(v,id);try{const p=await v.resolveWorkspacePrefix(root,'ChatGPT/Test User',id,identity(id));const s=await v.openStore(root,{requireGuard:true});await s.useWorkspace(p,id,identity(id));return {s,p,release};}catch(e){await release();throw e;}};
  const getText=async(path)=>{const f=await V.lookupFile(root,path);return f?(await f.handle.getFile()).text():null;};
  const md=(id,body,updated='2026-11-20T01:02:03Z')=>'---\ntitle: "Test"\nconversation_id: "'+id+'"\nupdated: "'+updated+'"\n---\n\n'+body;
  let g=await guarded(V,A),h=await guarded(W,B);const PA=g.p,PB=h.p;
  ok(PA!==PB&&PA.includes('Test_User_Plus')&&PB.includes('Test_User_Plus'),'distinct workspace names with collision extension');
  ok(await getText(old)==='historic'&&await getText('ChatGPT/.chat-archive/index.json')==='broken v1','legacy untouched');
  await Promise.all([g.s.writeText(PA+'/_project.md','A',{kind:'metadata',key:A+'|m'}),h.s.writeText(PB+'/_project.md','B',{kind:'metadata',key:B+'|m'})]);
  const ia=await V.readIndex(root,PA,A),ib=await W.readIndex(root,PB,B);
  ok(Object.keys(ia.metadata).length===1&&Object.keys(ib.metadata).length===1&&ia.metadata[A+'|m']&&ib.metadata[B+'|m'],'independent concurrent indexes');
  await h.release();await rejects(()=>hold(W,A),e=>e.code==='VAULT_BUSY','same workspace lock exclusive');
  const id='g-p-123456789012345678901234567890ab',id2='g-p-223456789012345678901234567890ab';
  let rows=await g.s.registerContainers(V.storage.containerSpecs([{id,name:'My Project'},{id:id2,name:'My Project'}]));
  ok(rows.length===2&&rows[0].directory!==rows[1].directory,'container collision resolved');
  const dir=rows[0].directory;
  rows=await g.s.registerContainers(V.storage.containerSpecs([{id,name:'Renamed'}]));
  ok(rows.find(r=>r.id===id).directory===dir,'registry path stable across display rename');
  const cid='conversation-test-1',cp=PA+'/_Unassigned/Test ['+cid+'].md';
  const chat=(body,updated)=>g.s.writeText(cp,md(cid,body,updated),{kind:'chats',key:A+'|'+cid});
  await chat('original');
  let loc=await V.lookupFile(root,cp);loc.handle.data[loc.handle.data.length-1]^=1;
  let d=await g.s.decideChat({id:cid,title:'Test',updated:'2026-11-20T01:02:03Z'},{key:A+'|'+cid,path:cp});
  ok(d.action==='fetch','modified chat requests provider data');
  const editedCanonicalFixture=await getText(cp),canonicalFixtureConflict=await chat('provider authoritative');
  ok(canonicalFixtureConflict.status==='conflict'&&canonicalFixtureConflict.code==='LOCAL_EDIT','common writer protects locally edited chat');
  ok(await getText(cp)===editedCanonicalFixture,'local edit preserved');
  loc.handle.data[loc.handle.data.length-1]^=1; // restore exact indexed fixture bytes
  const unordered=await chat('provider authoritative');ok(unordered.code==='REVISION_ORDER_UNVERIFIED'&&(await getText(cp))===md(cid,'original'),'same-time changed body cannot replace a verified predecessor');
  const newer='2026-11-21T01:02:03Z';ok((await chat('provider authoritative',newer)).status==='saved','positively newer provider revision may advance');
  const predecessor=Object.values((await V.readIndex(root,PA,A)).metadata).find(x=>x.path.includes('/PreservedCoverage/'));ok(!!predecessor&&(await getText(predecessor.path))===md(cid,'original'),'exact predecessor bytes retained before refresh');
  ok((await getText(cp)).endsWith('provider authoritative'),'provider refresh updates intact tracked chat');
  await chat('old','2026-10-01T00:00:00Z');
  ok((await getText(cp)).endsWith('provider authoritative'),'older provider revision does not overwrite');
  loc=await V.lookupFile(root,PA+'/_project.md');loc.handle.data=encode('edited');
  await g.s.writeText(PA+'/_project.md','regenerated',{kind:'metadata',key:A+'|m'});
  ok(await getText(PA+'/_project.md')==='regenerated','regenerated metadata replaces mismatch');
  const j={key:'library:file_one',fileId:'file_one',projectId:null,name:'one.png',category:'generated',path:PA+'/_Library/Generated/Images/one.png'};
  const payload=encode('binary data'),sha=a.H.hex(payload);
  d=await g.s.decideSource(j,A);let t=await g.s.beginSource(d,j);await t.stream.write(payload);await g.s.stageSourceCommit(j,d,sha,payload.length);await t.stream.close();await g.s.completeSource(j,d,t,sha,payload.length);
  ok(g.s.getSourceIndex(A+'|'+j.key).sha256===sha,'binary registered');
  loc=await V.lookupFile(root,d.path);loc.handle.data=encode('changed bytes');
  d=await g.s.decideSource(j,A);ok(d.action==='download','modified asset requests provider data');
  t=await g.s.beginSource(d,j);await t.stream.write(payload);await g.s.abortSource(t);
  ok(await getText(d.path)==='changed bytes'&&!g.s.getSourceIndex(A+'|'+j.key).pending,'abort preserves prior binary and record');
  d=await g.s.decideSource(j,A);t=await g.s.beginSource(d,j);await t.stream.write(payload);await g.s.stageSourceCommit(j,d,sha,payload.length);await t.stream.close();await g.s.completeSource(j,d,t,sha,payload.length);
  ok(await getText(d.path)==='binary data','verified fresh binary replaces mismatch');
  await g.release();
  const tx=await V.inspectTransactions(root,A);
  ok(tx.complete&&tx.counts.unresolved===0&&tx.counts.invalid===0,'normal receipts terminal');
  ok((await W.inspectTransactions(root,B)).transactions.every(x=>x.path.startsWith(PB+'/')),'journal scoped');
  ok((await V.inspectWriterClaims(root)).length===0,'all claims released');
  
  a.root.ChatArchiveVault={...V,permissionState:async()=>({state:'granted'})};
  a.root.ChatArchiveLibraryStore={directory:async()=>root};a.root.ChatArchiveLibraryInventory={goodFile:()=>true};
  new Function('globalThis',code['lib/library-vault.js'])(a.root);
  const lib=a.root.ChatArchiveLibraryVault,c={account_id:A,prefix:PA,identity:identity(A)};
  const catalog={items:[{id:'item-one',file_id:'file_one'}],active_scope:{account_id:A}};
  let packet=lib.packet(c,catalog,'2026-11-20T00:00:00Z','commit-one');
  await lib.commit(c,packet,null);
  ok((await lib.load(c)).commit_id==='commit-one','Library inventory initialized');
  loc=await V.lookupFile(root,lib.paths(c).inventory);loc.handle.data=encode(JSON.stringify({...packet,catalog:{...catalog,items:[]}}));
  packet=lib.packet(c,catalog,'2026-11-20T00:00:00Z','commit-two');await lib.commit(c,packet,'commit-one');
  ok((await lib.load(c)).catalog.items.length===1,'Library refresh regenerates changed inventory');
  await lib.writeReport(c,{items:1});loc=await V.lookupFile(root,lib.paths(c).report);loc.handle.data=encode('edited report');
  await lib.writeReport(c,{items:2});ok(JSON.parse(await getText(lib.paths(c).report)).items===2,'Library report regenerates changed file');
  const im={exports:{}};new Function('globalThis','module',code['lib/vault-integrity.js'])(a.root,im);
  const report=await im.exports.create(a.root.ChatArchiveVault).scan(root,{accountId:A,full:true});
  ok(report.complete&&!report.provisional&&report.counts.hash_mismatch===0&&report.counts.missing===0,'active integrity audit clean and scoped');
  ok(report.prefix===PA,'audit uses registered workspace');

  const oldA='ChatGPT/Workspace '+A.slice(0,8),oldB='ChatGPT/Workspace separate';
  a.root.ChatArchivePaths.createLayout=(...args)=>V.storage.createLayout(n=>String(n),...args);
  a.root.ChatArchiveProviders={legacy:{id:"chatgpt"},isLegacyUrl:()=>true,verified:()=>true};
  const load=(p)=>new Function('globalThis','TextEncoder','TextDecoder','Blob','URL',code[p])(a.root,Enc,Dec,File,class{constructor(){throw Error('not used')}});
  for(const p of ['lib/export-selection.js','lib/markdown-primitives.js','providers/chatgpt/markdown-profile.js','lib/csd-markup.js','lib/structured-document.js','lib/csd-core.js','lib/archive-storage-port.js','lib/vault-v2-dialogue.js','lib/dialogue-storage.js','lib/csd-preview.js','lib/markdown.js','lib/normalize.js','providers/chatgpt/job-profile.js','lib/portable-preferences.js','providers/chatgpt/legacy-v1.js','lib/vault-import-v1.js'])load(p);
  const imp=a.root.ChatArchiveVaultImport;
  const legacySource=oldA+'/_Library/Generated/Images/legacy.png',legacyOther=oldB+'/_Library/Generated/Images/other.png';
  const legacyChatId='conversation-historical',freshChatId='conversation-refreshing', legacyChat=oldA+'/_Unassigned/Test ['+legacyChatId+'].md',freshChat=oldA+'/_Unassigned/Test ['+freshChatId+'].md';
  const mk=(path,body,more={})=>({path,bytes:encode(body).length,sha256:a.H.hex(encode(body)),...more});
  const rec=mk(legacySource,'original payload',{file_id:'file_legacy',project_id:null,name:'legacy.png',category:'generated',remote_fingerprint:JSON.stringify({file_id:'file_legacy',expected_bytes:null,modified:null,remote_modified:null,location:'library'})});
  const unknown=mk(oldA+'/_Library/Generated/Images/pending.png','pending payload',{file_id:'file_pending',project_id:null,pending:true});
  const edited=mk(oldA+'/_Library/Uploaded/Files/changed.txt','before',{file_id:'file_edited',project_id:null});
  const journal={schema:'cae.vault-index.v1',sources:{[A+'|library:file_legacy']:rec,[A+'|library:file_pending']:unknown,[A+'|library:file_edited']:edited,[B+'|library:file_other']:mk(legacyOther,'other bytes',{file_id:'file_other'})},chats:{},metadata:{}};
  const historical=md(legacyChatId,'Historical only'),freshOld=md(freshChatId,'Old render');
  await V.writeFile(root,legacySource,'original payload');await V.writeFile(root,unknown.path,'pending payload');await V.writeFile(root,edited.path,'after changed');
  await V.writeFile(root,legacyOther,'other bytes');await V.writeFile(root,legacyChat,historical);await V.writeFile(root,freshChat,freshOld);
  await V.writeFile(root,oldA+'/_Library/Uploaded/Files/unindexed.bin','unindexed payload');
  await V.writeFile(root,'ChatGPT/.chat-archive/index.json',JSON.stringify(journal));
  const ledger={schema:'cae.workspace-chats.v1',account_id:A,chats:{[legacyChatId]:mk(legacyChat,historical,{title:'Test',conversation_id:legacyChatId}),[freshChatId]:mk(freshChat,freshOld,{title:'Test',conversation_id:freshChatId})}};
  await V.writeFile(root,oldA+'/.workspace.json',JSON.stringify(ledger));
  const pref={schema:'cae.workspace-preferences.v1',account_id:A,chat:{enabled:true,scope:'workspace',enrollment:'tracked',sources:true},library:{enabled:true,monitorOnStart:true},export:a.root.ChatArchiveExportSelection.DEFAULTS};
  await V.writeFile(root,oldA+'/.preferences.json',JSON.stringify(pref));
  const opts={accountId:A,display:'Test User',identity:identity(A),liveChats:[{id:freshChatId,title:'Test',updated:'2026-11-25T01:00:00Z'}],projects:[]};
  const p=await imp.plan(root,opts);
  ok(p.execution_enabled&&p.target_prefix===PA&&p.counts.reuse_originals===1&&p.counts.copy_chats===1&&p.counts.refresh_chats===1,'plan verifies scoped binary and chat candidates');
  ok(p.counts.retained===2&&p.counts.unindexed===1&&!p.entries.some(x=>x.source===legacyOther),'unverified pending, edited, unindexed and other account stay untouched');
  ok(await getText(PA+'/_Library/Generated/Images/legacy.png')===null,'preview writes no destination');
  const accepted=imp.accept(p,A),ctx={...opts,prefix:PA};
  let requests=0;
  const requestChat=async item=>{requests++;return {id:item.id,title:'Test',created:'2026-11-20T01:02:03Z',updated:'2026-11-25T01:00:00Z',messages:[{id:'m1',role:'assistant',content:'Corrected render'}]};};
  const acquire=async()=>{const lock=await V.acquireLock(true);const shared=await V.acquireVaultGuard(root,lock,{workspaceId:A,operation:'legacy_import'});const store=await V.openStore(root,{requireGuard:true});await store.useWorkspace(PA,A,identity(A));return {store,release:async()=>{await shared();await lock();}}};
  let mig=await acquire();
  const r=accepted.entries.find(x=>x.kind==='resource');
  // Simulate interruption after creation of a new destination and pending
  // index record, before streaming any bytes.
  const recovered=await a.root.ChatArchiveLegacyV1.confirm(root,r,A);
  const job={...recovered.job,path:r.target};
  const decision=await mig.store.decideSource(job,A),staged=await mig.store.beginSource(decision,job);
  await staged.stream.abort();await mig.release();
  mig=await acquire();
  const results=[];
  for(const row of accepted.entries)results.push(await imp.runEntry(root,mig.store,row,ctx,{requestChat}));
  ok(results.some(x=>x.status==='copied_original')&&await getText(r.target)==='original payload','interrupted empty import resumes and copies exact bytes');
  ok(results.some(x=>x.status==='copied_chat')&&results.some(x=>x.status==='refreshed_chat')&&requests===1,'historical and live chat paths');
  ok(results.find(x=>x.status==='copied_original').network_original_requests===0,'binary copy requires no network original');
  ok((await imp.restorePreferences(root,p,ctx))==='imported_preferences','portable preferences imported separately from controller state');
  const restored=await V.readJson(root,PA+'/.cae/preferences.json');
  ok(restored.chat.enabled&&restored.chat.sources&&restored.library.enabled&&restored.library.monitorOnStart,'original portable policy preserved');
  ok(!await V.lookupFile(root,PA+'/.cae/sync.json'),'preference import does not enable a controller or write sync configuration');
  const repeat=await imp.runEntry(root,mig.store,r,ctx,{requestChat});
  ok(repeat.status==='already_v2'&&requests===1,'binary import is idempotent');
  const changed=JSON.parse(await getText('ChatGPT/.chat-archive/index.json'));changed.sources[A+'|library:file_legacy'].name='changed after review';
  await mig.release();await V.writeFile(root,'ChatGPT/.chat-archive/index.json',JSON.stringify(changed));mig=await acquire();
  ok((await imp.runEntry(root,mig.store,r,ctx,{requestChat})).status==='retained_legacy','changed record after plan refused');
  await mig.release();
  ok(await getText(legacySource)==='original payload'&&await getText(legacyChat)===historical&&await getText(legacyOther)==='other bytes','legacy bytes and other workspace preserved');
  const final=await V.inspectTransactions(root,A);
  ok(final.counts.unresolved===0&&final.counts.invalid===0,'interrupted new-copy receipt closed');

  // RC4: real common writer, legacy catalog, verified local originals and
  // completed-import recovery. The catalog contains non-archived items too.
  load('providers/chatgpt/library-inventory.js');load('lib/library-policy.js');
  new Function('globalThis',code['lib/library-vault.js'])(a.root);
  const LV=a.root.ChatArchiveLibraryVault;
  const C='c1234567-3333-4000-8000-000000000003',oldC='ChatGPT/Workspace '+C.slice(0,8);
  const f1='file_1111111111111111',f2='file_2222222222222222',f3='file_3333333333333333',f4='file_4444444444444444',f5='file_5555555555555555';
  const baseAt='2026-10-01T00:00:00Z',captured='2026-11-25T00:00:00Z';
  const item=(fid,oldPath=null)=>({id:'file:'+fid,file_id:fid,name:fid+'.png',mime_type:'image/png',origin:'generated',media_class:'image',format_class:'image',sources:['library','images'],gallery_ids:['s_'+fid],library_locations:[],placements:[{type:'generated_image_gallery',gallery_id:'s_'+fid}],contexts:['generated_image_gallery'],created_at:baseAt,
    ...(oldPath?{archive:{status:'saved',local_path:oldPath,bytes:999,sha256:'untrusted-old-receipt'}}:{})});
  const old1=oldC+'/_Library/Generated/Images/one.png',old2=oldC+'/Project/Sources/two.png',old5=oldC+'/_Library/Generated/Images/five.png';
  const catC={schema:'cae.library-inventory.v3',active_scope:{account_id:C,workspace_name:'Test C'},status:'complete',captured_at:captured,
    items:[item(f1,old1),item(f2,old2),item(f3,oldC+'/_Library/Generated/Images/missing.png'),item(f4),item(f5,old5)],
    folders:[],project_references:[{type:'project_source',project_id:id,file_id:f2,name:'two.png'}],message_references:[]};
  const packetC={schema:'cae.library-vault.v1',account_id:C,baseline_at:baseAt,saved_at:captured,commit_id:'v1-commit-c',catalog:catC};
  const textC=JSON.stringify(packetC,null,2)+'\n',catalogC=oldC+'/_Library/_inventory.json';
  await V.writeFile(root,catalogC,textC);
  const jC=JSON.parse(await getText('ChatGPT/.chat-archive/index.json'));
  for(const [fid,src,body,project] of [[f1,old1,'one bytes',null],[f2,old2,'two bytes',id],[f5,old5,'five bytes',null]]){
    await V.writeFile(root,src,body);
    jC.sources[C+'|'+(project?project+':'+fid:'library:'+fid)]=mk(src,body,{file_id:fid,project_id:project,name:src.split('/').at(-1)});
  }
  jC.metadata[C+'|library:inventory']=mk(catalogC,textC);
  await V.writeFile(root,'ChatGPT/.chat-archive/index.json',JSON.stringify(jC));
  const oc={accountId:C,display:'Test C',identity:identity(C),projects:[{id,name:'Project'}]};
  const pc=await imp.plan(root,oc);
  ok(pc.library.status==='verified'&&pc.library.items===5&&pc.library.baseline_at===baseAt,'review detects verified catalog and original cutoff');
  const ac=imp.accept(pc,C),cc={...oc,prefix:pc.target_prefix};
  const acquireFor=async(account,prefix,identity)=>{const lock=await V.acquireLock(true);const shared=await V.acquireVaultGuard(root,lock,{workspaceId:account,operation:'legacy_import'});const store=await V.openStore(root,{requireGuard:true});await store.useWorkspace(prefix,account,identity);return {store,release:async()=>{await shared();await lock();}}};
  let gc=await acquireFor(C,cc.prefix,cc.identity),binary=[];
  for(const row of ac.entries)binary.push(await imp.runEntry(root,gc.store,row,cc,{requestChat:()=>{throw Error('unexpected chat request');}}));
  ok(binary.every(x=>x.status==='copied_original'),'all three original bytes copied through writer');
  const f5record=gc.store.index.sources[C+'|library:'+f5];
  (await V.lookupFile(root,f5record.path)).handle.data=encode('FIVE bytes');
  const resultC=await imp.restoreLibrary(root,gc.store,pc,cc);
  ok(resultC.status==='imported'&&resultC.items===5&&resultC.archived===2&&resultC.unverified===2,'catalog imported; only verified originals archived');
  const catalogTarget=V.storage.resourcePath(cc.prefix,'library');
  const savedC=await LV.readSnapshot({account_id:C,prefix:cc.prefix},root);
  ok(savedC.baseline_at===baseAt&&savedC.catalog.captured_at===captured&&savedC.catalog.items.length===5,'preserve provider inventory and monitoring cutoff');
  const byC=Object.fromEntries(savedC.catalog.items.map(x=>[x.file_id,x]));
  ok(byC[f1].archive.local_path.startsWith(cc.prefix+'/')&&byC[f2].archive.local_path.includes('/Sources/'),'Library and alternate Source paths remapped');
  ok(byC[f2].source_copy_verified&&!byC[f2].archive_eligibility.selectable,'alternate original not requested twice');
  ok(byC[f3].local_archive.state==='not_indexed'&&byC[f4].archive===undefined,'missing and never archived distinct');
  ok(byC[f5].local_archive.state==='hash_mismatch'&&byC[f5].archive.status==='not_migrated','same-size corrupt file not saved');
  await LV.reconcileLocal({account_id:C,prefix:cc.prefix},savedC.catalog,root);
  ok(byC[f5].local_archive.state==='hash_mismatch','hydration retains established hash mismatch');
  ok(byC[f2].local_archive.state==='present','alternate original remains visible after hydration');
  ok(!JSON.stringify(savedC.catalog).includes(oldC+'/'),'no v1 archive paths carried into catalog');
  ok(gc.store.index.metadata[C+'|library:inventory'].path===catalogTarget,'catalog committed to v2 metadata index');
  const beforeC=await getText(catalogTarget);
  ok((await imp.restoreLibrary(root,gc.store,pc,cc)).status==='existing_v2_preserved'&&await getText(catalogTarget)===beforeC,'retry preserves existing v2 catalog');
  await gc.release();
  ok(await getText(catalogC)===textC,'v1 catalog byte-for-byte unchanged');

  // B has a registered v2 archive but no Library inventory. A completed
  // RC2 receipt is the authorization for automatic catalog-only recovery.
  const fb='file_6666666666666666',oldBP=oldB+'/_Library/Generated/Images/b.png',oldBC=oldB+'/_Library/_inventory.json';
  const packetB={...packetC,account_id:B,catalog:{...catC,active_scope:{account_id:B},items:[item(fb,oldBP)],project_references:[]}};
  const textB=JSON.stringify(packetB,null,2)+'\n';
  await V.writeFile(root,oldBC,textB);await V.writeFile(root,oldBP,'B payload');
  const jB=JSON.parse(await getText('ChatGPT/.chat-archive/index.json'));
  delete jB.sources[B+'|library:file_other'];
  jB.sources[B+'|library:'+fb]=mk(oldBP,'B payload',{file_id:fb,project_id:null,name:'b.png'});
  jB.metadata[B+'|library:inventory']=mk(oldBC,textB);
  await V.writeFile(root,'ChatGPT/.chat-archive/index.json',JSON.stringify(jB));
  const ob={accountId:B,display:'Test User',identity:identity(B),projects:[]};
  const pb=await imp.plan(root,ob),cb={...ob,prefix:PB};
  let gb=await acquireFor(B,PB,cb.identity);
  await imp.runEntry(root,gb.store,imp.accept(pb,B).entries[0],cb,{requestChat:()=>{throw Error('unexpected chat request');}});
  const receiptId=uuid();
  await V.writeFile(root,PB+'/.cae/migrations/'+receiptId+'.json',JSON.stringify({schema:'cae.legacy-import-report.v1',account_id:B,target_prefix:PB,job_id:receiptId,complete:true,total:1,processed:1}),{requireGuard:true,accountId:B});
  await gb.release();
  new Function('globalThis','chrome',code['lib/vault-onboarding.js'])(a.root,a.root.chrome);
  a.root.ChatArchiveProviders.verified=(s,account)=>s.accountId===account;
  let verifiedCalls=0;
  a.root.ChatArchiveJobTransport={legacy:()=>({connect:()=>({call:async op=>{if(op!=='status')throw Error('unexpected provider call');verifiedCalls++;return {accountId:B};},close(){}})})};
  ok((await a.root.ChatArchiveVaultOnboarding.detect(root,B)).state==='completed','recognize RC2 completed receipt');
  const repair=await imp.recoverLibrary(root,cb,1);
  ok(repair?.status==='imported'&&repair.archived===1&&verifiedCalls===1,'old completed import restores catalog without content requests');
  ok((await LV.readSnapshot({account_id:B,prefix:PB},root)).catalog.items.length===1,'restored catalog immediately readable');
  ok(await imp.recoverLibrary(root,cb,1)===null&&verifiedCalls===1,'upgrade recovery idempotent and existing v2 preserved');
  ok(await getText(oldBC)===textB,'old catalog retained after repair');
  const btx=await V.inspectTransactions(root,B);
  ok(btx.counts.unresolved===0&&btx.counts.invalid===0,'catalog recovery has committed writer receipts');
  const cReport=await im.exports.create(a.root.ChatArchiveVault).scan(root,{accountId:C,full:true});
  ok(cReport.counts.hash_mismatch===1&&cReport.records.some(x=>x.path===catalogTarget&&x.status==='hash_verified'),'integrity recognizes catalog and independently detects corrupt original');

  return {assertions,counts:final.counts,import_results:results.map(x=>x.status)};

};
run(code).then(r=>console.log('PASS: legacy import RC',JSON.stringify(r))).catch(e=>{console.error(e);process.exitCode=1;});
