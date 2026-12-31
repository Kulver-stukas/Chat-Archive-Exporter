'use strict';
// Synthetic filesystem/IDB boundary; each directory() call returns a fresh wrapper.
// Guard checks mirror the exact-reference invariant in lib/vault.js.
const fs=require('node:fs'),path=require('node:path');
const run=async function runMigrationGuardRegression(source,baseline=null){
  let assertions=0;
  const ok=(value,message)=>{if(!value)throw Error('FAIL: '+message);assertions++;};
  const copy=x=>JSON.parse(JSON.stringify(x));
  const ACCOUNT='test-workspace',PREFIX='ChatGPT/Workspace_Test_Personal_12345678';
  const make=(n,code)=>{
    const rows=Array.from({length:n},(_,i)=>i<Math.min(16,n)?
      {kind:'chat',id:'chat-'+i,item:{id:'chat-'+i,title:'Chat '+i},target:PREFIX+'/chat-'+i+'.md'}:
      {kind:'resource',id:'resource-'+i,target:PREFIX+'/original-'+i});
    let persisted={schema:'cae.manual-job.v1',id:'migration-test-123',account:ACCOUNT,display:'Test',
      identity:{account_id:ACCOUNT},prefix:PREFIX,mode:'migration',destination:'vault',
      phase:'migration',status:'queued',created_at:new Date().toISOString(),next_at:0,
      items:rows.filter(r=>r.kind==='chat').map(r=>r.item),projects:[],chat_index:0,
      counts:{saved:0,skipped:0,failed:0,conflict:0},metadataCounts:{},warnings:[],logs:[],
      migration:{plan:{entries:rows,counts:{retained:0,unindexed:0},issues:[],source_prefixes:['legacy']},
        total:n,index:0,counts:{},bytes:0,results:[],reportPath:null}};
    const disk={},reports=[],processed=[],reads=[],alarms=new Map(),state={granted:true,failReport:false,foreign:false,cleared:0};
    let guard=null,locked=false;
    const error=(code,message)=>Object.assign(Error(message),{code});
    const strict=(dir,account)=>{
      if(!locked||!guard||guard.dir!==dir||guard.account!==account)
        throw error('VAULT_GUARD_UNAVAILABLE','The active Vault writer guard no longer matches this operation.');
      if(state.foreign)throw error('VAULT_BUSY','Another writer claim is present.');
    };
    const S={list:async()=>[copy(persisted)],get:async()=>copy(persisted),
      put:async j=>{persisted=copy(j);},directory:async()=>{
        const h={name:'Vault',disk,queryPermission:async()=>state.granted?'granted':'prompt'};
        reads.push(h);return h;
      },cancelled:async()=>false,validId:()=>true,clearPayload:async()=>{state.cleared++;},remove:async()=>{}};
    const V={permissionState:async dir=>({state:await dir.queryPermission()}),
      resolveWorkspacePrefix:async()=>PREFIX,
      acquireLock:async()=>{if(locked)return null;locked=true;return async()=>{locked=false;};},
      acquireVaultGuard:async(dir,token,o)=>{guard={dir,account:o.workspaceId};return async()=>{guard=null;};},
      openStore:async dir=>({useWorkspace:async(p,a)=>strict(dir,a),check:()=>strict(dir,ACCOUNT)}),
      writeFile:async(dir,path,body,o)=>{
        strict(dir,o.accountId);
        if(state.failReport){state.failReport=false;throw error('VAULT_GUARD_UNAVAILABLE','Injected interrupted report write');}
        reports.push(JSON.parse(body));return {};
      }};
    const root={ChatArchiveManualStore:S,ChatArchiveVault:V,ChatArchivePaths:{createLayout:()=>({prefix:PREFIX})},ChatArchiveProviders:{legacy:{id:'chatgpt'},isLegacyUrl:()=>true},
      ChatArchiveJobProfile:{normalizedItem:x=>x,layout:()=>({}),addProject:()=>{}},
      ChatArchiveSync:{isRunning:()=>false,inspect:async()=>({enabled:false}),_state:()=>({workspaces:{}})},
      ChatArchiveLibraryJobs:{inspect:async()=>({enabled:false})},
      ChatArchiveLegacyV1:{assertQuiet:async dir=>{if(dir.disk!==disk)throw Error('Wrong Vault');}},
      ChatArchiveVaultContext:{ensure:async()=>true,reconcile:async()=>true},
      ChatArchiveJobTransport:{forProvider:()=>({findVerified:async()=>({tabId:1,rpc:{close(){}}})})},
      ChatArchiveVaultImport:{runEntry:async(dir,store,row,ctx)=>{
        if(dir.disk!==disk)throw Error('Wrong Vault entry');store.check();processed.push(row.id);
        return {kind:row.kind,id:row.id,status:row.kind==='chat'?'refreshed_chat':'already_v2',target:row.target};
      },restorePreferences:async(dir,plan,ctx)=>{strict(dir,ctx.accountId);return 'existing_v2_preserved';}}};
    const chrome={storage:{local:{set:async()=>{}}},runtime:{sendMessage:async()=>({ok:true})},
      alarms:{get:async n=>alarms.get(n),create:async(n,o)=>alarms.set(n,o),clear:async n=>alarms.delete(n)}};
    const fixtureConsole={warn(...args){throw Error('Controller warning: '+args.map(x=>x?.stack||String(x)).join(' '));},error(...args){throw Error(args.join(' '));}};
    let C;
    new Function('globalThis','chrome','setTimeout','clearTimeout','console',fs.readFileSync(path.join(__dirname,'../lib/archive-job-runtime.js'),'utf8'))(root,chrome,()=>1,()=>{},fixtureConsole);
    new Function('globalThis',fs.readFileSync(path.join(__dirname,'../lib/archive-job-diagnostics.js'),'utf8'))(root);
    new Function('globalThis',fs.readFileSync(path.join(__dirname,'../lib/manual-queue.js'),'utf8'))(root);
    const reload=src=>{
      new Function('globalThis','ChatArchiveManualStore','ChatArchiveVault','ChatArchivePaths','chrome','setTimeout','clearTimeout','console',
        src)(root,S,V,{createLayout:()=>({prefix:PREFIX})},chrome,()=>1,()=>{},fixtureConsole);
      C=root.ChatArchiveManualJobs;return C;
    };
    reload(code);
    const drain=async()=>{for(let i=0;i<30;i++){
      await C.tick();if(['completed','completed_with_warnings','storage_error','permission_required','error'].includes(persisted.status))break;
    }return copy(persisted);};
    return {state,reports,reads,processed,reload,drain,get C(){return C;},get job(){return copy(persisted);},get guard(){return guard;},get locked(){return locked;}};
  };
  for(const n of [1,16,29]){
    const e=make(n,source),j=await e.drain();
    ok(j.status==='completed'&&j.migration.index===n,'complete '+n+' records: '+JSON.stringify(j));
    ok(e.reports.at(-1)?.complete&&e.reports.at(-1).processed===n,'final receipt '+n);
    ok(e.reports.at(-1).results.length===n&&e.processed.length===n,'all item checkpoints '+n);
    ok(e.reports.filter(r=>!r.complete).map(r=>r.processed).join(',')===(n===29?'16,29':String(n)),'periodic receipts '+n);
    ok(!e.guard&&!e.locked&&e.state.cleared===1,'guard released '+n);
    ok(new Set(e.reads).size===e.reads.length,'fresh handles across ticks '+n);
  }
  const e=make(29,baseline||source);
  if(!baseline)e.state.failReport=true;
  let j=await e.drain();
  ok(j.status==='storage_error'&&j.migration.index===16,'first receipt failure keeps checkpoint 16');
  ok(e.processed.length===16&&j.migration.results.length===16&&e.state.cleared===0,'failed report retains payload');
  ok(!e.guard&&!e.locked,'failure releases guard');
  e.reload(source);
  await e.C.startup();
  await e.C.tick();
  ok(e.job.status==='storage_error'&&e.job.migration.index===16,'reload does not silently retry storage_error');
  e.state.granted=false;
  await e.C.retry(j.id);await e.C.tick();
  ok(e.job.status==='permission_required'&&e.job.migration.index===16,'permission loss preserves checkpoint');
  e.state.granted=true;
  await e.C.retry(j.id);
  j=await e.drain();
  ok(j.status==='completed_with_warnings'&&j.migration.index===29,'explicit retry resumes and completes: '+JSON.stringify(j));
  ok(e.processed.length===29&&new Set(e.processed).size===29,'no completed entries repeated');
  ok(e.reports.at(-1).complete&&e.reports.at(-1).results.length===29,'final receipt includes all prior outcomes');
  ok(!e.guard&&!e.locked&&e.state.cleared===1,'resumed job released and cleaned');
  const f=make(1,source);f.state.foreign=true;await f.C.tick();
  ok(f.job.migration.index===0&&f.reports.length===0&&f.processed.length===0,'foreign claim blocks commit');
  ok(!f.guard&&!f.locked,'foreign-claim failure releases local fixture guard');
  return {assertions};
};
const source=fs.readFileSync(path.join(__dirname,'./history/manual-jobs.js'),'utf8');
run(source).then(r=>console.log('PASS: manual migration guard',JSON.stringify(r))).catch(e=>{console.error(e);process.exitCode=1;});
