'use strict';
// Exercise the distributed manual controller before listener registration.
const assert=require('node:assert/strict'),vm=require('node:vm'),cp=require('node:child_process'),path=require('node:path'),fs=require('node:fs');
const dir=path.resolve(__dirname,'..');
const get=p=>process.argv[2]?fs.readFileSync(path.join(process.argv[2],p),'utf8'):cp.execFileSync('python3',['-B','-c',`
import sys,pathlib
sys.path.insert(0,'tools')
import retirement
p=sys.argv[1]
sys.stdout.buffer.write(retirement.runtime_bytes(p,pathlib.Path(p).read_bytes()))
`,p],{cwd:dir,encoding:'utf8'});
const source=get('lib/manual-jobs.js');
assert.doesNotMatch(source,/plan\.entries|migrationPlan|stepMigration|MIGRATION_MONITORING|Legacy import accepted|ChatArchiveVaultImport|requirePaused/);
const env={crypto,CAEManualQueue:{terminal:new Set(),create:()=>({})},CAEArchiveJobRuntime:{periodic:()=>({}),wakeTimer:()=>({}),serial:()=>f=>f()},
 ChatArchiveProviders:{legacy:{id:'chatgpt'},get:()=>({operations:['observeConversation']})},
 CAEProviderJobProfiles:{chatgpt:{wire:{observation:true}}},
 ChatArchiveProviderContracts:{validAccountKey:()=>true},ChatArchiveManualStore:{validId:()=>true}};
vm.runInNewContext(get('ui/navigation.js'),env);
const nav=env.CAEUINavigation;
for(const mode of ['migration','trash','current'])assert.equal(nav.accepts(nav.intent('chatgpt',2,mode),'chatgpt',2),mode!=='migration');
vm.runInNewContext(source,env);
(async()=>{
 const j={id:'test',schema:'cae.manual-job.v1',mode:'current',account:'user',provider:'chatgpt',status:'queued',destination:'download',items:[],capture_contract:'artifact_observation_v1'};
 const rows=[j,{...j,mode:'migration'},{...j,migration:{index:1}}];
 const before=JSON.stringify(rows);
 env.ChatArchiveManualStore.list=async()=>rows;
 const m=env.ChatArchiveManualJobs;
 for(const destination of ['vault','download'])await assert.rejects(m.submit({provider:'chatgpt',accountId:'user',tabId:1,requestId:'test',mode:'migration',destination}),/Invalid provider export scope|Invalid manual export request|Earlier Vault operations/);
 for(let n=0;n<2;n++){
  const r=await m.parkedSummary('user','chatgpt');
  assert.equal(r.manual,2);assert.equal(r.automaticReplay,false);m.selectWorkingQueues();
 }
 assert.equal(JSON.stringify(rows),before);
 console.log('PASS AD-88 distributed navigation, prior job isolation and admission');
})().catch(e=>{console.error(e);process.exitCode=1});
