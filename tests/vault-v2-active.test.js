'use strict';
const fs=require('node:fs'),path=require('node:path');
const paths=["contracts/resources.js","contracts/vault-layout.js","providers/chatgpt/storage-profile.js","lib/hash.js","lib/writer-coordinator.js","lib/vault.js","lib/library-vault.js","lib/vault-integrity.js"];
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
  const claims=await V.inspectWriterClaims(root,A),all=V.writerClaimSummary(await V.inspectWriterClaims(root),A);
  ok(claims.length===1&&claims[0].bucket===A,'review only the physical workspace claim bucket');
  ok(all.some(x=>x.workspace==='other'&&x.blocks_workspace===false),'other workspace claim is informational');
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
  const edited=await getText(cp),conflict=await chat('provider authoritative');
  ok(conflict.status==='conflict'&&conflict.code==='LOCAL_EDIT','common writer protects locally edited chat');
  ok(await getText(cp)===edited,'local edit preserved');
  loc.handle.data[loc.handle.data.length-1]^=1; // restore original fixture bytes
  const unordered=await chat('provider authoritative');ok(unordered.code==='REVISION_ORDER_UNVERIFIED'&&(await getText(cp))===md(cid,'original'),'same-time changed body cannot replace a verified predecessor');
  const newer='2026-11-21T01:02:03Z';ok((await chat('provider authoritative',newer)).status==='saved','positively newer provider revision may advance');
  const predecessor=Object.values((await V.readIndex(root,PA,A)).metadata).find(x=>x.path.includes('/PreservedCoverage/'));ok(!!predecessor&&(await getText(predecessor.path))===md(cid,'original'),'exact predecessor bytes retained before refresh');
  ok((await getText(cp)).endsWith('provider authoritative'),'provider refresh updates intact tracked chat');
  await chat('old','2026-10-01T00:00:00Z');
  ok((await getText(cp)).endsWith('provider authoritative'),'older provider revision does not overwrite');
  const current=(await g.s.useWorkspace(PA,A)).chats[cid],deletedAt='2026-12-01T12:00:00Z';
  await rejects(()=>g.s.trashChat(cid,current,{at:deletedAt,evidence:'absence'}),e=>/confirmed deletion/.test(e.message),'absence never moves a file');
  const trashPath=PA+'/Deleted/Chats/_Unassigned/Test ['+cid+'].md';
  loc=await V.lookupFile(root,cp);loc.handle.data[loc.handle.data.length-1]^=1;
  await rejects(()=>g.s.trashChat(cid,current,{at:deletedAt,evidence:'user_confirmed'}),e=>/modified/.test(e.message),'edited original is retained');
  loc.handle.data[loc.handle.data.length-1]^=1;
  const r=await g.s.trashChat(cid,current,{at:deletedAt,evidence:'user_confirmed'});
  ok(r.status==='saved'&&r.path===trashPath&&!await V.lookupFile(root,cp),'confirmed deletion moves verified chat after commit');
  const moved=(await g.s.useWorkspace(PA,A)).chats[cid];
  ok(moved.original_path===cp&&moved.deletion_evidence==='user_confirmed'&&moved.deleted_observed_at===deletedAt,'trash evidence indexed');
  ok((await getText(trashPath)).endsWith('provider authoritative'),'body retained in Trash');
  ok(V.trashInfo(PA,trashPath,await V.readChatHeader(await (await V.lookupFile(root,trashPath)).handle.getFile()))?.original_path===cp,'trash reconstructable from header');
  await chat('provider authoritative',newer);
  ok(!await V.lookupFile(root,trashPath)&&!!await V.lookupFile(root,cp),'reappearing provider chat reconciles same ID');
  ok(!(await g.s.useWorkspace(PA,A)).chats[cid].deletion_evidence,'live chat clears deletion status');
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
  return {assertions,counts:(await V.inspectTransactions(root,A)).counts,PA,PB,integrity:report.counts};
};
run(code).then(r=>console.log('PASS: active Vault v2',JSON.stringify(r))).catch(e=>{console.error(e);process.exitCode=1;});
