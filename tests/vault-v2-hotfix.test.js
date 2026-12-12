'use strict';
const fs=require('node:fs'),path=require('node:path');
const paths=["contracts/resources.js","contracts/vault-layout.js","providers/chatgpt/storage-profile.js","lib/hash.js","lib/writer-coordinator.js","lib/vault.js","lib/library-vault.js","lib/vault-integrity.js","lib/library-policy.js","lib/sync-policy.js","lib/vault-transfer.js","lib/export-selection.js","lib/sync.js","lib/configuration-writer.js","lib/legacy-background-inventory.js"];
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
  
  new Function('globalThis',code['lib/library-policy.js'])(a.root);
  const L=a.root.ChatArchiveLibraryPolicy,item=catalog.items[0];
  item.archive={status:'saved',local_path:j.path,sha256:sha};item.sources=['images'];
  item.archive_eligibility=L.eligible(item,L.sourceSets([],[]));
  await lib.reconcileLocal(c,catalog,root);
  ok(item.local_archive.state==='present','Library indexed bytes present');
  const history=JSON.stringify(item.archive);
  loc=await V.lookupFile(root,j.path);await loc.dir.removeEntry(loc.filename);
  const priorIndex=JSON.stringify(await V.readIndex(root,PA,A));
  ok(await lib.reconcileLocal(c,catalog,root)&&item.local_archive.state==='missing','Library deletion detected without new remote metadata');
  ok(JSON.stringify(item.archive)===history&&JSON.stringify(await V.readIndex(root,PA,A))===priorIndex,'local evidence is read-only, historical receipt retained');
  ok(item.archive_eligibility.selectable,'missing Library original is requestable');
  ok(!(await lib.reconcileLocal(c,catalog,root)),'stable missing state');
  g=await guarded(V,A);d=await g.s.decideSource(j,A);
  ok(d.action==='download'&&d.replacingMissing&&d.path===j.path,'repair uses exact existing registered placement');
  t=await g.s.beginSource(d,j);await t.stream.write(payload);await g.s.stageSourceCommit(j,d,sha,payload.length);await t.stream.close();await g.s.completeSource(j,d,t,sha,payload.length);await g.release();
  ok(await lib.reconcileLocal(c,catalog,root)&&item.local_archive.state==='present','restored Library file detected');
  loc=await V.lookupFile(root,j.path);loc.handle.data=encode('bad');
  ok(await lib.reconcileLocal(c,catalog,root)&&item.local_archive.state==='size_mismatch','wrong size detected');
  loc.handle.data=payload;
  const m={exports:{}};new Function('globalThis','module',code['lib/sync-policy.js'])(a.root,m);const P=m.exports,n=Date.parse('2026-11-29T00:00:00Z');
  const cfg={account_id:A,enabled:true,sources:true,enrollment:'tracked',scope:'workspace',new_since:null,queue:[],next_project_scan:n+P.INTERVALS.projectsMs,totals:{}};
  const sc={account_id:A,enabled:true,totals:{saved:2,failed:1},updated_at:'old'};
  ok(P.sameDiskConfig(sc,{...sc,totals:{failed:1,saved:2},updated_at:'new'}),'timestamp-only change does not require config write');
  ok(!P.sameDiskConfig(sc,{...sc,enabled:false,updated_at:'new'}),'settings change persisted');
  // rev.12.10: operational observations are local runtime state, not portable intent.
  ok(P.sameDiskConfig(sc,{...sc,totals:{saved:3,failed:1}}),'counter-only change does not require config write');
  ok(P.sameDiskConfig({...sc,status:'idle',message:'old',tracked_chats:2,queued_jobs:8},{...sc,status:'running',message:'new',tracked_chats:3,queued_jobs:1,totals:{saved:3,failed:2},updated_at:'new'}),'volatile presentation and queue changes do not require config write');
  const intent={...sc,sources:true,enrollment:'tracked',scope:'workspace',new_since:null};
  ok(!P.sameDiskConfig(intent,{...intent,sources:false,totals:{saved:3,failed:1}}),'durable source setting persists despite runtime counter changes');
  ok(!P.sameDiskConfig(intent,{...intent,new_since:'2026-12-12T00:00:00Z'}),'durable enrollment date change persists');
  ok(!P.sameDiskConfig(intent,{...intent,enrollment:'tracked_and_new'}),'durable enrollment policy change persists');
  const sp={key:id+':file_source',fileId:'file_source',projectId:id,name:'source.docx',path:PA+'/'+dir+'/Sources/source.docx',expectedBytes:payload.length,attachedAt:'2020-01-01'};
  g=await guarded(V,A);d=await g.s.decideSource(sp,A);t=await g.s.beginSource(d,sp);await t.stream.write(payload);await g.s.stageSourceCommit(sp,d,sha,payload.length);await t.stream.close();await g.s.completeSource(sp,d,t,sha,payload.length);
  await g.release();loc=await V.lookupFile(root,sp.path);await loc.dir.removeEntry(loc.filename);
  g=await guarded(V,A);const recs=g.s.index.sources;
  const found=await P.checkTrackedSources(cfg,recs,async r=>await V.lookupFile(root,r.path)?'present':'missing',n);
  ok(found.length===1&&found[0].key===A+'|'+sp.key&&cfg.next_project_scan===0,'tracked missing Source requests early inventory');
  ok((await P.checkTrackedSources(cfg,recs,async()=>{throw Error('unexpected probe');},n+1000)).length===0,'probe cadence bounded');
  ok((await P.checkTrackedSources(cfg,recs,async()=> 'missing',n+60001)).length===0,'missing item rescan cooldown');
  ok((await P.checkTrackedSources({...cfg,sources:false,source_presence_next_at:0},recs,async()=> 'missing',n+120000)).length===0,'monitor off prevents repair');
  const adapter={};new Function('globalThis',code['lib/legacy-background-inventory.js'])(adapter);
  cfg.queue=[{id:'connectors:busy',kind:'connectors'}];cfg.next_config_scan=n+P.INTERVALS.configMs;cfg.next_chat_scan=n+P.INTERVALS.chatsMs;
  adapter.ChatArchiveBackgroundInventory.schedule(cfg,{chats:{}},[],true,n,P);
  ok(cfg.next_project_scan===0,'due inventory not lost behind existing inventory');
  cfg.queue=[];adapter.ChatArchiveBackgroundInventory.schedule(cfg,{chats:{}},[],true,n,P);
  ok(cfg.queue.some(x=>x.kind==='projects'),'repair enters provider enumeration');
  const Source={plan:()=>[sp],decode:(_b,len)=>{if(len!==payload.length)throw Error('bad chunk');return payload;}};
  const transfer={};new Function('globalThis','ChatArchiveHash','ChatArchiveSources',code['lib/vault-transfer.js'])(transfer,a.H,Source);
  const layout={projectPath:()=>PA+'/'+dir};
  const meta={normalizeProject:p=>p,applyDownloads:(p,r)=>{p.downloads=r.results;},renderProject:()=> '# Project',renderSources:p=>JSON.stringify(p.downloads),mergeReadableMetadata:(_path,_previous,incoming)=>incoming};
  a.root.ChatArchiveMeta=meta;new Function('globalThis',code['lib/configuration-writer.js'])(a.root);
  const sync=code['lib/sync.js'];const begin=sync.indexOf('  function rememberSource('),end=sync.indexOf('  async function drainBuffered(',begin);
  if(begin<0||end<0)throw Error('fixture anchors changed');
  const funcs=new Function('P','I','V','root','ChatArchiveMeta','ChatArchiveSources','ChatArchiveVaultTransfer','layoutFor','note','has','wake',sync.slice(begin,end)+'\nreturn {projectResult,process};')(
    P,P.INTERVALS,V,{ChatArchiveBackgroundInventory:{process:async()=>null},CAEConfigurationWriter:a.root.CAEConfigurationWriter},meta,Source,transfer.ChatArchiveVaultTransfer,()=>layout,()=>{},(o,k)=>Object.hasOwn(o||{},k),()=>{});
  cfg.queue=[];await funcs.projectResult(cfg,{id,name:'My Project',workspace_id:A,connectors:[],connector_scopes_complete:false},g.s,[],layout);
  const task=cfg.queue.find(x=>x.kind==='source');
  ok(task?.job.key===sp.key&&task.repair&&cfg.source_outcomes[sp.key].status==='queued','real projectResult queues missing tracked source');
  let reads=0,closed=false;
  const rpc={call:async(type,args)=>{
    if(type==='sourceStart'){ok(args.fileId===sp.fileId&&args.projectId===sp.projectId&&args.background===true,'transfer requested correct original');return {contentType:'application/octet-stream'};}
    if(type==='sourceRead')return reads++?{done:true,totalBytes:payload.length}:{done:false,base64:'fixture',byteLength:payload.length};
    if(type==='sourceClose'){closed=true;return {closed:true};}throw Error('unexpected '+type);
  }};
  const result=await funcs.process(cfg,task,{rpc,vault:g.s,ledger:{chats:{}},known:[],layout,dir:root});
  ok(result.startsWith('Source saved:')&&closed&&cfg.source_outcomes[sp.key].status==='saved','source controller records committed outcome');
  ok((await getText(sp.path))==='binary data'&&g.s.getSourceIndex(A+'|'+sp.key).sha256===sha,'missing Source restored through writer');
  // Remote failure remains diagnosable and preserves prior archive metadata.
  loc=await V.lookupFile(root,sp.path);await loc.dir.removeEntry(loc.filename);
  const failRpc={call:async()=>{throw Object.assign(Error('Original unavailable'),{httpStatus:404,code:'HTTP_ERROR'});}};
  await rejects(()=>funcs.process(cfg,task,{rpc:failRpc,vault:g.s,ledger:{chats:{}},known:[],layout,dir:root}),e=>e.httpStatus===404,'source retrieval error reaches controller');
  ok(cfg.source_outcomes[sp.key].status==='failed'&&cfg.source_outcomes[sp.key].http_status===404,'failure receipt retained');
  reads=0;await funcs.process(cfg,task,{rpc,vault:g.s,ledger:{chats:{}},known:[],layout,dir:root});await g.release();
  const em={exports:{}};new Function('globalThis','module',code['lib/export-selection.js'])(a.root,em);const E=em.exports;
  const msg=(id,role,content)=>({id,role,content}),first={id:cid,branchNode:'a1',messages:[msg('q1','user','Question'),msg('a1','assistant','Answer')]};
  const next={...first,branchNode:'a2',messages:[...first.messages,msg('q2','user','New question'),msg('a2','assistant','New answer')]};
  let kept=E.reconcileRows(first,next,new Set(['a1']),new Set(['a1']));
  ok([...kept.selected].join()==='a1'&&kept.expanded.has('a1')&&!kept.selected.has('q2')&&!kept.selected.has('a2'),'append preserves selection and expansion');
  kept=E.reconcileRows(first,next,new Set(['q1','a1']),new Set());
  ok(kept.selected.size===2&&!kept.selected.has('q2'),'Select all does not select future rows');
  const branch={...first,branchNode:'replacement',messages:[first.messages[0],msg('replacement','assistant','Different answer')]};
  kept=E.reconcileRows(first,branch,new Set(['q1','a1']),new Set(['a1']));
  // rev.9.3 / Issue #30: divergent Current branches require explicit reselection,
  // including formerly selected shared-prefix rows; normal append remains covered above.
  ok(kept.selected.size===0&&kept.expanded.size===0&&kept.lost===2,'divergent branch clears stale selection and expansion for review');
  ok(E.selectorSignature(first)!==E.selectorSignature(next)&&E.selectorSignature(first)===E.selectorSignature(JSON.parse(JSON.stringify(first))),'changed signature only');
  await rejects(async()=>E.validate(next,{...E.DEFAULTS,completeConversation:false,conversationId:cid,branchNode:first.branchNode,messageIds:['a1']}),e=>e.code==='SELECTION_CHANGED','frozen selection cannot change branch');
  const final=await im.exports.create(a.root.ChatArchiveVault).scan(root,{accountId:A,full:true});
  ok(final.complete&&!final.provisional&&final.counts.hash_mismatch===0&&final.counts.missing===0,'post-repair scoped audit clean');
  return {assertions,counts:(await V.inspectTransactions(root,A)).counts,integrity:final.counts};

};
run(code).then(r=>console.log('PASS: v2 hotfix',JSON.stringify(r))).catch(e=>{console.error(e);process.exitCode=1;});
