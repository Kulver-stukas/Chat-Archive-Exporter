'use strict';
/* Synthetic persisted controller and filesystem boundaries. No real Chromium.
 * Execute real discovery and suspension controllers, not a second model. */
async function run(sources){
  let assertions=0;
  const ok=(v,m)=>{if(!v)throw Error('FAIL: '+m);assertions++;};
  const rejects=async(fn,code,m)=>{try{await fn();throw Error('Expected rejection: '+m);}catch(e){ok(e.code===code,m+': '+e.message);}};
  const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
  const A='account-123456789',B='foreign-123456789',P='ChatGPT/Workspace_Test_account1',L='ChatGPT/Workspace '+A.slice(0,8),K='cae.background.v2';
  const disk=new Map(),storage={},handles=new Map(),jobs=new Map(),alarms=new Map(),watches=[];
  let library=null,registered=null,seq=0;
  const dir={name:'Vault',isSameEntry:async other=>other===dir};
  const foreign={name:'Other Vault',isSameEntry:async other=>other===foreign};
  const local={get:async k=>k===null?clone(storage):{[k]:clone(storage[k])},set:async o=>Object.assign(storage,clone(o)),remove:async k=>{delete storage[k];}};
  const chrome={storage:{local},alarms:{get:async k=>alarms.get(k),create:async(k,v)=>alarms.set(k,v),clear:async k=>alarms.delete(k)},
    tabs:{get:async()=>({active:false}),query:async()=>[],sendMessage:async(...a)=>watches.push(a)},runtime:{getManifest:()=>({version:'test'})}};
  const missing=()=>Object.assign(Error('Missing directory'),{name:'NotFoundError'});
  const V={storage:{validAccount:a=>typeof a==='string'&&a.length>=3,validPrefix:p=>p.startsWith('ChatGPT/'),resourcePath:(p,k)=>p+'/'+k},
    validPath:p=>typeof p==='string'&&p.startsWith('ChatGPT/'),
    readJson:async(_,p)=>clone(disk.get(p)||null),
    parentDirectory:async(_,p)=>{
      const prefix=p.slice(0,p.lastIndexOf('/')+1);
      const names=[...disk.keys()].filter(x=>x.startsWith(prefix)).map(x=>x.slice(prefix.length).split('/')[0]);
      if(!names.length)throw missing();
      return {dir:{entries:async function*(){for(const n of new Set(names))yield [n,{kind:'file'}];}}};
    },
    registeredWorkspace:async(_,a)=>a===A?registered:null,
    restoreWorkspaceDirectory:async()=>dir,hasPermission:async()=>true,
    verifySameDirectory:async(a,b)=>{if(!await b.isSameEntry(a))throw Error('Wrong Vault');},
    acquireLock:async()=>()=>{},acquireVaultGuard:async()=>()=>{},inspectWriterClaims:async()=>[],
    resolveWorkspacePrefix:async()=>P,openStore:async()=>({useWorkspace:async()=>{registered={prefix:P};}}),
    writeFile:async(_,p,body)=>{disk.set(p,JSON.parse(body));}};
  const S={bind:async(id,h)=>handles.set(id,h),directory:async id=>handles.get(id),get:async id=>jobs.get(id),remove:async id=>handles.delete(id)};
  const LS={get:async a=>a===A?clone(library):null,put:async c=>{library=clone(c);},directory:async()=>dir,list:async()=>library?[clone(library)]:[],validId:()=>true};
  const root={ChatArchiveVault:V,ChatArchiveManualStore:S,ChatArchiveLibraryStore:LS,
    ChatArchiveLibraryVault:{paths:()=>({inventory:'inventory'})},ChatArchiveLibraryInventory:{},ChatArchiveLibraryPolicy:{},
    ChatArchiveProviders:{isLegacyUrl:()=>true,verified:(s,a)=>s.accountId===a},
    ChatArchiveJobTransport:{legacy:()=>({connect:()=>({call:async()=>({accountId:A}),close(){}})})},
    ChatArchiveManualJobs:{hasActive:async()=>[...jobs.values()].some(j=>j.status==='running')},
    ChatArchivePaths:{createLayout:()=>({prefix:P})}};
  const fakeCrypto={randomUUID:()=>String(++seq).padStart(36,'0')};
  const mockConsole={warn(){},error(){}};
  const load=(source,extra={})=>{const args={globalThis:root,chrome,crypto:fakeCrypto,setTimeout:()=>1,clearTimeout:()=>{},console:mockConsole,...extra};
    new Function(...Object.keys(args),source)(...Object.values(args));};
  const reload=()=>{load(sources.runtime);load(sources.legacy);load(sources.onboarding);
    load(sources.sync,{ChatArchiveSyncPolicy:{INTERVALS:{alarmMinutes:1},publicState:c=>c?{enabled:c.enabled,sources:c.sources,scope:c.scope}: {enabled:false}},
      ChatArchiveVault:V,ChatArchiveSyncSpool:{}});load(sources.library);return root.ChatArchiveVaultOnboarding;};
  let O=reload();
  const options={accountId:A,tabId:1,display:'Test'};
  const index='ChatGPT/.chat-archive/index.json',ledger=L+'/.workspace.json',marker=P+'/.cae/onboarding.json';
  ok((await O.detect(dir,A)).state==='new','empty Vault');
  await O.assertAllowed(dir,A);
  disk.set(index,{schema:'cae.vault-index.v1',chats:{[B+'|chat']:{path:'ChatGPT/Workspace foreign-/chat.md'}},sources:{},metadata:{}});
  ok((await O.detect(dir,A)).state==='new','other account legacy data does not identify current account');
  disk.set(ledger,{schema:'cae.workspace-chats.v1',account_id:A,chats:{}});
  ok((await O.detect(dir,A)).state==='legacy','verified v1 ledger');
  await rejects(()=>O.assertAllowed(dir,A),'VAULT_ONBOARDING','v1-only gate');
  registered={prefix:P};
  ok((await O.detect(dir,A)).state==='mixed','mixed workspace');
  await rejects(()=>O.assertAllowed(dir,A),'VAULT_ONBOARDING','mixed gate');
  const receiptId='12345678-1234-1234-1234-123456789abc',receiptPath=P+'/.cae/migrations/'+receiptId+'.json';
  disk.set(receiptPath,{schema:'cae.legacy-import-report.v1',account_id:A,target_prefix:P,job_id:receiptId,complete:false,total:3,processed:2});
  ok((await O.detect(dir,A)).state==='mixed','incomplete RC2 receipt not accepted');
  disk.set(receiptPath,{...disk.get(receiptPath),complete:true,processed:3});
  ok((await O.detect(dir,A)).state==='completed','completed RC2 receipt recognized');
  await O.assertAllowed(dir,A);
  disk.delete(receiptPath);
  storage[K]={schema:'cae.background.v2',workspaces:{[A]:{account_id:A,enabled:true,sources:true,scope:'workspace',enrollment:'tracked_and_new',
    started_at:'2026-01-01',new_since:'2026-01-02',queue:[{id:'one'}],pending:{chat:{expires:123}},status:'idle'}},cooldown_until:0};
  library={schema:'cae.library-state.v1',account_id:A,enabled:true,prefix:P,baseline_at:'2026-01-01',catalog:{items:[]},
    job:{id:'lib',kind:'incremental',status:'queued',phase:'details',detail_index:7,next_at:123}};
  O=reload();
  const state=()=>storage[K].workspaces[A];
  await O.begin(options);
  ok(state().enabled===false&&state().sources===false,'chat and source monitors actually paused');
  ok(library.enabled===false&&library.job.detail_index===7,'Library job checkpoint retained');
  ok((await root.ChatArchiveLibraryJobs.inspect(A)).job.active===false,'paused Library job is not active');
  ok((await O.inspect(dir,A)).session===true,'durable session');
  await rejects(()=>O.assertAllowed(dir,A),'VAULT_ONBOARDING','session gate');
  const id=state().migration_hold.id;
  O=reload();await O.startup();await O.begin(options);
  ok(state().migration_hold.id===id&&state().migration_hold.enabled&&state().migration_hold.sources,'retry and worker restart preserve original flags');
  ok(library.migration_hold.enabled&&library.job.detail_index===7,'Library restore checkpoint survives restart');
  let wrong=false;try{await O.attach(foreign,A,'migration-job');}catch{wrong=true;}ok(wrong,'wrong Vault cannot attach');
  await O.attach(dir,A,'migration-job');jobs.set('migration-job',{status:'running'});
  await O.recover(A);ok(!state().enabled&&!library.enabled,'unfinished import does not restore');
  jobs.set('migration-job',{status:'storage_error'});
  O=reload();await O.startup();
  ok(!state().enabled&&!library.enabled,'failed import remains suspended');
  await O.mark(dir,A,P,'completed');jobs.set('migration-job',{status:'completed_with_warnings'});
  O=reload();await O.startup();
  ok(state().enabled&&state().sources&&!state().migration_hold,'successful restart restores chat/source flags');
  ok(state().started_at==='2026-01-01'&&state().new_since==='2026-01-02'&&state().queue[0].id==='one'&&state().pending.chat.expires===123,'enrollment and queue unchanged');
  ok(library.enabled&&library.job.detail_index===7&&!library.migration_hold,'Library checkpoint restored');
  ok(!(await O.inspect(dir,A)).session,'session cleared only after both restores');
  await O.assertAllowed(dir,A);
  disk.delete(marker);registered=null;
  await rejects(()=>O.fresh({...options,confirm:false}),'VAULT_ONBOARDING','explicit fresh confirmation');
  await O.fresh({...options,confirm:true});
  ok((await O.detect(dir,A)).state==='fresh','fresh marker durable');
  ok(disk.has(ledger),'legacy ledger preserved');
  await O.assertAllowed(dir,A);
  disk.delete(marker);registered=null;disk.delete(ledger);disk.set(L+'/unindexed.md',{});
  ok((await O.detect(dir,A)).state==='unknown','unowned folder never treated as new');
  await rejects(()=>O.assertAllowed(dir,A),'VAULT_ONBOARDING','ambiguous gate');
  // A stale provider-global index is not a physical legacy Workspace.
  disk.delete(L+'/unindexed.md');
  disk.set(index,{schema:'cae.vault-index.v1',chats:{[A+'|chat']:{path:L+'/chat.md'},[B+'|chat']:{path:'ChatGPT/Workspace foreign-/chat.md'}},sources:{},metadata:{}});
  disk.set('ChatGPT/Workspace foreign-/chat.md',{});
  ok((await O.detect(dir,A)).state==='new','stale scoped rows do not imply a physical v1 directory');
  let ui=O.uiPolicy(await O.inspect(dir,A));
  ok(!ui.tools&&!ui.offer&&!ui.prompt,'clean installation hides migration tools');
  ok(!O.uiPolicy(null).tools,'unverified binding hides migration tools');
  await rejects(()=>O.begin(options),'VAULT_ONBOARDING','no legacy review can be started without a verified folder');
  ok(state().enabled&&library.enabled,'rejected review does not pause monitoring');
  registered={prefix:P};
  ui=O.uiPolicy(await O.inspect(dir,A));
  ok(!ui.tools&&!ui.offer,'existing v2 with stale v1 records hides migration');
  disk.set(marker,{schema:'cae.vault-onboarding.v1',account_id:A,prefix:P,decision:'completed'});
  ok((await O.inspect(dir,A)).legacy_state==='absent'&&!O.uiPolicy(await O.inspect(dir,A)).tools,'completed v2 after v1 folder removal hides migration');
  // Simulate another profile still on v1 recreating and writing its folder.
  disk.set(ledger,{schema:'cae.workspace-chats.v1',account_id:A,chats:{}});
  ui=O.uiPolicy(await O.inspect(dir,A));
  ok(ui.tools&&ui.review&&!ui.offer,'retained/recreated v1 is reviewable without restarting onboarding');
  const snapshot={schema:'cae.legacy-snapshot.v1',digest:'a'.repeat(64),index:'b'.repeat(64),entries:3};
  await O.recordSnapshot(dir,A,P,snapshot);
  ok((await O.inspect(dir,A)).snapshot.digest===snapshot.digest,'older completed import records first baseline');
  const changed={...snapshot,digest:'c'.repeat(64)};
  await O.recordSnapshot(dir,A,P,changed,snapshot.digest);
  ok((await O.inspect(dir,A)).lastChanged&&disk.get(marker).source_snapshot.digest===snapshot.digest,'changed result survives without replacing baseline');
  await O.recordSnapshot(dir,A,P,snapshot,snapshot.digest);
  ok(!(await O.inspect(dir,A)).lastChanged,'reverted bytes clear persisted difference');
  await rejects(()=>O.recordSnapshot(dir,A,P,changed,'d'.repeat(64)),'VAULT_ONBOARDING','stale comparison point');
  await rejects(()=>O.recordSnapshot(dir,A,P+'-other',snapshot),'VAULT_ONBOARDING','different workspace branch');
  disk.set(marker,{schema:'cae.vault-onboarding.v1',account_id:A,prefix:P,decision:'fresh'});
  ui=O.uiPolicy(await O.inspect(dir,A));
  ok(ui.tools&&ui.review&&!ui.offer,'explicit fresh decision preserves optional later import');
  disk.delete(marker);registered=null;
  ui=O.uiPolicy(await O.inspect(dir,A));
  ok(ui.tools&&ui.review&&ui.offer&&ui.prompt,'actual v1-only workspace auto offers migration');
  const shared=disk.get(index);shared.chats[B+'|collision']={path:L+'/foreign.md'};disk.set(index,shared);
  const conflict=await O.inspect(dir,A);
  ok(conflict.state==='unknown'&&conflict.legacy_state==='unknown'&&!O.uiPolicy(conflict).tools&&O.uiPolicy(conflict).prompt,'cross-workspace ownership conflict disables migration and exposes diagnostic');
  ok(disk.has(index)&&disk.has('ChatGPT/Workspace foreign-/chat.md'),'probe never changes shared index or foreign data');
  registered={prefix:P};disk.set(marker,{schema:'cae.vault-onboarding.v1',account_id:A,prefix:P,decision:'completed'});
  ok((await O.inspect(dir,A)).state==='completed'&&(await O.inspect(dir,A)).legacy_state==='unknown','legacy conflict does not revoke a completed v2 decision');
  await O.assertAllowed(dir,A);
  return {assertions};
}
const fs=require('node:fs'),path=require('node:path');
const load=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
run({runtime:load('lib/archive-job-runtime.js'),legacy:load('providers/chatgpt/legacy-v1.js'),onboarding:load('lib/vault-onboarding.js'),sync:load('lib/sync.js'),library:load('lib/library-jobs.js')}).then(r=>console.log('PASS: Vault onboarding',JSON.stringify(r))).catch(e=>{console.error(e);process.exitCode=1;});
