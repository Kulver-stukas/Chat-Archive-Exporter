'use strict';
const fs=require('node:fs'),path=require('node:path');
const paths=["contracts/resources.js","contracts/vault-layout.js","providers/chatgpt/storage-profile.js","lib/hash.js","lib/writer-coordinator.js","lib/vault.js"];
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
  const A='workspace_a_12345678',B='workspace_b_12345678',PA='ChatGPT/Workspace_Test_A_12345678',PB='ChatGPT/Workspace_Test_B_12345678';
  const indexA=()=>V.readIndex(root,PA,A),indexB=()=>W.readIndex(root,PB,B),indexPath=V.storage.resourceIndexPath(PA);
  const pathA=PA+'/_project.md',pathB=PB+'/_project.md',kA=A+'|metadata:a',kB=B+'|metadata:b';
  const scope=async(v,p,id)=>{const s=await v.openStore(root,{requireGuard:true});await s.useWorkspace(p,id);return s;};
  const hold=async(v,id)=>{const lock=await v.acquireLock(true);if(!lock)throw Error('local lock unavailable');let shared;try{shared=await v.acquireVaultGuard(root,lock,{workspaceId:id,operation:'manual_export'});return async()=>{try{await shared();}finally{await lock();}};}catch(e){await lock();throw e;}};
  const guarded=async(v,id,p)=>{const release=await hold(v,id);try{const s=await v.openStore(root,{requireGuard:true});await s.useWorkspace(p,id);return {s,release};}catch(e){await release();throw e;}};
  const getText=async(v,path)=>{const f=await v.lookupFile(root,path);return f?(await f.handle.getFile()).text():null;};
  const md=(id,body,updated='2026-11-20T01:02:03Z')=>'---\ntitle: "Test"\nconversation_id: "'+id+'"\nupdated: "'+updated+'"\n---\n\n'+body;
  const m=(s,p,k,t)=>s.writeText(p,t,{kind:'metadata',key:k});
  const chat=(s,p,id,t)=>s.writeText(p,t,{kind:'chats',key:A+'|'+id});
  // Real v2 registration and independent workspace guards, not a global v1 index.
  let g=await guarded(V,A,PA),h=await guarded(W,B,PB);
  await Promise.all([m(g.s,pathA,kA,'metadata A'),m(h.s,pathB,kB,'metadata B')]);
  ok((await indexA()).metadata[kA]&&!(await indexA()).metadata[kB]&&(await indexB()).metadata[kB]&&!(await indexB()).metadata[kA],'disjoint workspace indexes remain independent');
  await h.release();
  // Two stores under one authorized guard can still hold stale snapshots.
  let x1=await scope(V,PA,A),x2=await scope(V,PA,A);
  await m(x1,pathA,kA,'updated A');
  await rejects(()=>m(x2,pathA,kA,'stale A'),e=>e.code==='VAULT_STALE','same key stale rejection');
  ok(await getText(V,pathA)==='updated A','stale writer leaves current bytes');
  const c1='conversation-a1',c2='conversation-a2',cp1=PA+'/_Unassigned/Test ['+c1+'].md',cp2=PA+'/_Unassigned/Test ['+c2+'].md';
  let x=await scope(V,PA,A),y=await scope(V,PA,A);
  await chat(x,cp1,c1,md(c1,'original'));await chat(y,cp2,c2,md(c2,'other'));
  let ledger=await V.readWorkspaceIndex(root,PA,A);
  ok(Object.keys(ledger.chats).length===2,'workspace ledger preserves disjoint chat IDs');
  x1=await scope(V,PA,A);x2=await scope(V,PA,A);
  await chat(x1,cp1,c1,md(c1,'newer','2026-11-21T01:02:03Z'));
  await rejects(()=>chat(x2,cp1,c1,md(c1,'stale','2026-11-22T01:02:03Z')),e=>e.code==='VAULT_STALE','same chat stale rejected');
  // Reconciliation (as opposed to an explicit provider refresh) protects local edits.
  let loc=await V.lookupFile(root,cp2);const old=loc.handle.data.slice();loc.handle.data[loc.handle.data.length-1]^=1;
  x=await scope(V,PA,A);
  const res=await x.writeText(cp2,md(c2,'provider changed','2026-11-23T01:02:03Z'),{kind:'chats',key:A+'|'+c2,remoteChat:{reconcile:true}});
  ok(res.status==='conflict','same-size local edit conflict');ok(loc.handle.data.at(-1)!==old.at(-1),'local edit retained');
  await rejects(()=>hold(W,A),e=>e.code==='VAULT_BUSY','same workspace cannot steal lock');
  const claims=await V.inspectWriterClaims(root,A);ok(claims.length===1&&claims[0].owner==='own','active original claim survives competing instance');
  await rejects(()=>g.s.useWorkspace(PB,B),e=>e.code==='VAULT_GUARD_UNAVAILABLE','guard rejects wrong workspace');
  await g.release();
  await rejects(()=>V.openStore(root,{requireGuard:true}),e=>e.code==='VAULT_GUARD_UNAVAILABLE','unguarded production store blocked');
  g=await guarded(V,A,PA);
  const prior=(await V.inspectTransactions(root,A)).counts.committed;
  await m(g.s,PA+'/_sources.md',A+'|metadata:sources','sources');
  await V.writeFile(root,PA+'/.cae/preferences.json','{"test":true}\n',{requireGuard:true,accountId:A});
  await g.release();
  let tx=await V.inspectTransactions(root,A);
  ok(tx.complete&&tx.counts.committed===prior+2&&tx.counts.unresolved===0,'metadata and control receipts committed');
  ok(tx.transactions.every(t=>!('body'in t)&&t.intended?.sha256),'receipts contain hashes, no bodies');
  ok((await V.inspectTransactions(root,B)).transactions.every(t=>!t.path.startsWith(PA+'/')),'journal scope isolated');
  // Inject index failure after successful archive payload. Journal must retain
  // the independently staged expected hash and the file, without claiming commit.
  g=await guarded(V,A,PA);
  const crashPath=PA+'/_archive_report.md',crashKey=A+'|metadata:crash';
  hook=async(h,when)=>{if(h.path===indexPath&&when==='before_close'){hook=null;throw Error('simulated index failure');}};
  await rejects(()=>m(g.s,crashPath,crashKey,'durable before index'),e=>/simulated index failure/.test(e.message),'injected index close failure');
  await g.release();
  tx=await V.inspectTransactions(root,A);
  const interrupted=tx.transactions.find(t=>t.path===crashPath);
  ok(interrupted?.phase==='data_verified'&&interrupted.intended.sha256===a.H.hex(encode('durable before index')),'unresolved receipt proves intended bytes');
  ok(interrupted.index_commit?.previous.sha256&&interrupted.index_commit?.intended.sha256,'journal captures exact index revision before attempted commit');
  ok(await getText(V,crashPath)==='durable before index'&&!(await indexA()).metadata[crashKey],'file retained, not falsely committed');
  // Corrupted disk readback must fail prior to index mutation.
  g=await guarded(V,A,PA);
  const corruptPath=PA+'/_personalization.md',corruptKey=A+'|metadata:corrupt';
  corrupt=corruptPath;
  await rejects(()=>m(g.s,corruptPath,corruptKey,'check readback'),e=>e.code==='VAULT_DISK_VERIFY','corrupted physical readback blocked');
  await g.release();
  ok(!(await indexA()).metadata[corruptKey],'corrupt payload not indexed');
  // Two source files, one interrupted after close but before final record.
  const job=(id)=>({key:'library:file_'+id,fileId:'file_'+id,projectId:null,name:id+'.png',category:'generated',path:PA+'/_Library/Generated/Images/'+id+'.png'});
  const payload=encode('binary file \u0000 sample'),sha=a.H.hex(payload);
  g=await guarded(V,A,PA);let j=job('first'),d=await g.s.decideSource(j,A),t=await g.s.beginSource(d,j);
  await t.stream.write(payload);
  await rejects(()=>t.stream.close(),e=>/checkpoint/.test(e.message),'source cannot close before staged checksum');
  await g.s.stageSourceCommit(j,d,sha,payload.length);await t.stream.close();
  await g.s.completeSource(j,d,t,sha,payload.length);
  ok(g.s.getSourceIndex(A+'|'+j.key).sha256===sha,'source index verified');
  j=job('interrupted');d=await g.s.decideSource(j,A);t=await g.s.beginSource(d,j);
  await t.stream.write(payload);await g.s.stageSourceCommit(j,d,sha,payload.length);await t.stream.close();
  const pending=g.s.getSourceIndex(A+'|'+j.key);
  ok(pending.pending&&pending.ready_to_commit&&pending.transaction_id,'pending record stores journal identity');
  await g.release();
  tx=await V.inspectTransactions(root,A);
  ok(tx.transactions.find(t=>t.id===pending.transaction_id)?.phase==='data_ready','source staged journal survived interruption');
  g=await guarded(W,A,PA);const recovered=await g.s.decideSource(j,A);
  ok(recovered.status==='skipped'&&/recovered/.test(recovered.reason),'existing v2 pending recovery uses verified staged hash');
  ok(!g.s.getSourceIndex(A+'|'+j.key).pending,'source recovery commits index');
  await g.release();
  tx=await V.inspectTransactions(root,A);
  ok(tx.transactions.find(t=>t.id===pending.transaction_id)?.phase==='committed','source recovery closes existing journal');
  // Aborted download retains no index or data, but records aborted transaction.
  g=await guarded(V,A,PA);j=job('aborted');d=await g.s.decideSource(j,A);t=await g.s.beginSource(d,j);await t.stream.write(payload);
  await g.s.abortSource(t);ok(!g.s.getSourceIndex(A+'|'+j.key)&&!await V.lookupFile(root,d.path),'cancel removes only its own empty source placeholder');
  await g.release();tx=await V.inspectTransactions(root,A);
  ok(tx.transactions.find(t=>t.path===d.path)?.phase==='aborted','abort receipt retained');
  // Mid-operation claim disappearance: data commit must stop before close.
  g=await guarded(V,A,PA);const guardedPath=PA+'/_guarded.md';
  hook=async(h,when)=>{if(h.path===guardedPath&&when==='write'){hook=null;const dir=(await V.parentDirectory(root,V.CLAIM_DIR+'/'+A+'/placeholder',false)).dir;for await(const [n] of dir.entries())await dir.removeEntry(n);}};
  await rejects(()=>m(g.s,guardedPath,A+'|metadata:guard','should not close'),e=>e.code==='VAULT_GUARD_UNAVAILABLE','removed claim stops write');
  await g.release();
  const placeholder=await V.lookupFile(root,guardedPath);ok(!placeholder||(await placeholder.handle.getFile()).size===0,'claim loss prevented payload swap');
  ok(!(await indexA()).metadata[A+'|metadata:guard'],'claim loss prevented index commit');
  // A stale own claim (e.g. after a crash) is not auto-stolen.
  const lock=await V.acquireLock(true);const rel=await V.acquireVaultGuard(root,lock,{workspaceId:A,operation:'library'});await lock();
  await rejects(()=>hold(W,A),e=>e.code==='VAULT_BUSY','abandoned own claim requires explicit review');
  const otherRelease=await hold(W,B);await otherRelease();
  const review=await W.inspectWriterClaims(root,A);
  ok(await W.clearWriterClaims(root,review,true,A)===1,'explicit reviewed claim cleanup');
  // A release callback whose local authority ended must not remove disk claims.
  await rejects(()=>rel(),e=>e.code==='VAULT_GUARD_RELEASE','expired local token cannot release a claim');
  g=await guarded(W,B,PB);await m(g.s,PB+'/_sources.md',B+'|metadata:sources','workspace B sources');await g.release();
  let idx=await indexA();
  ok(idx.metadata[kA]&&(await indexB()).metadata[kB]&&(await indexB()).metadata[B+'|metadata:sources'],'both workspace records survive guarded alternation');
  ok(!(await W.inspectTransactions(root,B)).transactions.some(t=>t.path.startsWith(PA+'/')),'other workspace report contains no foreign paths');
  // Simultaneous lock acquisition in different contexts sharing the same
  // installation ID: at most one may succeed, and no stale claim is stolen.
  const both=await Promise.allSettled([hold(V,A),hold(W,A)]);
  ok(both.filter(x=>x.status==='fulfilled').length<=1,'simultaneous shared claim acquisition is exclusive');
  for(const x of both)if(x.status==='fulfilled')await x.value();else ok(x.reason.code==='VAULT_BUSY','competing lock rejected safely');
  ok((await V.inspectWriterClaims(root)).length===0,'simultaneous attempt leaves no claims');
  // Inject an unexpected valid index revision after staging a writable
  // stream, immediately before its close. The foreign revision must survive.
  g=await guarded(V,A,PA);
  const racePath=PA+'/_race.md',raceKey=A+'|metadata:race',foreignKey=A+'|metadata:foreign';
  hook=async(h,when)=>{if(h.path===indexPath&&when==='write'){
    hook=null;const fresh=JSON.parse(decode(h.data));fresh.metadata[foreignKey]={path:PA+'/_external.md',bytes:10,sha256:a.H.hex(encode('metadata B'))};
    fresh.updated_at='2026-11-28T00:00:01Z';h.data=encode(JSON.stringify(fresh)+'\n');h.lastModified=++mtime;
  }};
  await rejects(()=>m(g.s,racePath,raceKey,'race payload'),e=>e.code==='VAULT_STALE','index revision changed immediately before close');
  await g.release();idx=await indexA();
  ok(idx.metadata[foreignKey]&&!idx.metadata[raceKey]&&idx.metadata[kA]&&(await indexB()).metadata[kB],'foreign and existing records preserved after refused commit');
  tx=await V.inspectTransactions(root,A);
  ok(tx.transactions.find(t=>t.path===racePath)?.phase==='data_verified','raced payload left with unresolved receipt');
  ok(await getText(V,racePath)==='race payload','raced file preserved, no overwrite or deletion');
  return {assertions,receipt_counts:(await V.inspectTransactions(root,A)).counts};
};
run(code).then(r=>console.log('PASS: Common Vault Writer',JSON.stringify(r))).catch(e=>{console.error(e);process.exitCode=1;});
