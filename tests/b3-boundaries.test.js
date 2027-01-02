'use strict';
const {assert,F,V,fixtures,access,newDir,runtime}=require('./fsa-v3-fixture');
const catalog=require('../lib/resource-catalog'),docs=require('../lib/configuration-document');
require('../providers/claude/configuration-profile');
require('../lib/working-vault');
const W=global.CAEWorkingVault,profile=global.CAEConfigurationProfiles.claude;
const check=async()=>{};
function inventory(){
 const row={id:'one',kind:'file',name:'same.pdf',representation:'original',size:1,mime:'application/pdf',
  fileId:'first',requestable:true,placements:[{chatId:'x',messageId:'a'}]};
 const local={...row,archiveStatus:'indexed'},other={...row,id:'two',fileId:'second'};
 const items=(...rows)=>catalog.inventory('claude','a',[local],rows,[other],true);
 const strong=items({...row,placements:[{projectId:'p'}]});
 assert.equal(strong.length,2);assert.equal(strong[0].placements.length,2);
 assert.deepEqual(strong.map(r=>r.archiveStatus),['indexed','not_saved']);
 const conflict=items({...row,fileId:'different'})[0];
 assert(conflict.identityConflict&&!conflict.requestable);assert.equal(conflict.archiveStatus,'unverified');
 assert.throws(()=>items({...row,account_id:'b'}),{code:'WORKSPACE_CHANGED'});
 assert.throws(()=>catalog.selected('claude','a',[{...row,providerId:'chatgpt'}]),{code:'WORKSPACE_CHANGED'});
 assert.throws(()=>catalog.selected('claude','a',[row,{id:'malformed'}]),/selection/);
 for(const k of ['name','updated','projectId','leaf','mime','fileId','representation'])
  assert.equal(catalog.sameTransfer(row,{...row,[k]:'changed'}),false,k);
 const d={...row,bytes:1,base64:'YQ=='};
 assert.equal(catalog.payload(row,d,1)[0],97);
 for(const bad of [{id:'two'},{representation:'extracted_text'},{mime:'text/plain'},{bytes:2},{base64:'bad'}])
  assert.throws(()=>catalog.payload(row,{...d,...bad},2),{code:'INVALID_RESPONSE'});
}
async function admission(){
 const host=require('../lib/archive-jobs');
 const calls=[],registry={legacy:{id:'chatgpt'},get:id=>({id}),resolve:url=>({id:url}),
  bind:(_,scope)=>({ok:true,identity:scope})};
 const providers=['chatgpt','claude'];
 let actual,inject,closed;
 global.chrome={tabs:{get:async id=>({url:providers[id]})}};
 global.ChatArchiveJobTransport={forProvider:id=>({verifyTab:async()=>({
   scope:{providerId:id,accountId:actual},rpc:{close(){closed=true;}}
 })})};
 const jobs=host.create({registry,background:{},journal:{startup:check},
  provideWriter:(provider,account)=>{
   assert(closed,'must finish live verification before writer injection');
   calls.push('resolve '+provider);
   return {storage:{providerId:inject||provider},setJournalPolicy:async(dir,a,enabled)=>{
    assert.equal(a,account);assert.equal(dir,null);assert.equal(enabled,false);calls.push('pause '+provider);
   }};
  }});
 for(const [tabId,provider] of providers.entries()){
  const account=fixtures.captureArchive(provider,{browserScope:true}).artifact.identity.workspaceId;
  const pause=()=>jobs.command('journal','pause',{provider,account,tabId});
  actual='foreign';closed=false;calls.length=0;
  await assert.rejects(pause(),/not verified/);assert.deepEqual(calls,[]);
  actual=account;closed=false;inject='wrong';
  await assert.rejects(pause(),/Writer provider mismatch/);assert.deepEqual(calls,['resolve '+provider]);
  calls.length=0;closed=false;inject=null;
  assert.equal((await pause()).enabled,false);
  assert.deepEqual(calls,['resolve '+provider,'pause '+provider]);
 }
}
function projects(){
 const context={legacy:{id:'chatgpt'}};
 global.ChatArchiveProviders=context;
 require('../lib/paths');
 require('../providers/chatgpt/project-metadata');
 require('../providers/chatgpt/job-profile');
 const plan=global.ChatArchiveJobProfile.observeContext;
 const project=id=>({id,name:'same',workspace_id:'a',files:[{name:'pasted text',file_id:'f-'+id,metadata:{project_save:{project_id:id}}}]});
 const rows=[project('g-p-one'),project('g-p-two')];
 const input={active_scope:{account_id:'a'},projects:rows};
 const selected=plan(input,'a',[]).projects;
 assert.equal(selected.length,2);assert.equal(selected[1].files[0].file_id,'f-g-p-two');
 assert.throws(()=>plan(input,'b',[]),{code:'WORKSPACE_CHANGED'});
 assert.throws(()=>plan({...input,projects:[rows[0],rows[0]]},'a',[]),{code:'WORKSPACE_CHANGED'});
 rows[0].files[0].metadata.project_save.project_id=rows[1].id;
 assert.throws(()=>plan(input,'a',[]),{code:'WORKSPACE_CHANGED'});
}
async function configuration(){
 let calls=0,current=true;
 const ports={saved:async()=>null,refresh:async()=>{calls++;return {projects:[]};},current:()=>current};
 assert.equal(await docs.readChoice('saved',ports),null);assert.equal(calls,0);
 assert.deepEqual(await docs.readChoice('live',ports),{projects:[]});assert.equal(calls,1);
 const stale=docs.readChoice('live',ports);current=false;assert.equal(await stale,null);
 const id=fixtures.captureArchive('claude',{browserScope:true}).artifact.identity;
 const ac=access('claude',newDir());await F.initialize(ac,id);
 const port=await runtime().bind(id,ac);
 function model(skill,file,instructions='prompt'){
  return profile.configModel({account:[],skills:[{id:skill,name:'same'}],projects:[{id:'one',name:'same'},{id:'two',name:'same'}],
   sources:[{id:file,name:'same',projectId:'two',representation:'extracted_text'}],
   personalization:{conversation_preferences:instructions}},id.workspaceId);
 }
 const save=(m,source='provider')=>W.saveConfig(port,id,m,check,source);
 const first=model('s1','f1');
 assert.equal((await save(first)).state,'saved');
 assert.equal((await save(first)).state,'unchanged');
 assert.equal((await save(model('s2','f1'))).state,'saved');
 assert.equal((await save(model('s2','f2'))).state,'saved');
 assert.equal((await save(model('s2','f2',''))).state,'saved');
 assert.equal((await save(model('s2','f2',''),'indexed_v2')).state,'saved');
 assert.throws(()=>profile.configModel({active_scope:{account_id:'other'}},id.workspaceId),{code:'WORKSPACE_CHANGED'});
 await assert.rejects(save({...first,accountDoc:{...first.accountDoc,account:'other'}}),/workspace/);
 const currentConfig=await port.read({...id,kind:'cae.configuration',artifactId:'saved-workspace'});
 assert.equal(currentConfig.record.artifact.metadata.source,'indexed_v2');
 assert.equal(currentConfig.record.artifact.metadata.coverage,'partial');
}
async function batches(){
 const place=async({resource:r})=>({state:'saved',representation:r.representation,bytes:r.size});
 const row=size=>({resource:{representation:'original',size},item:{role:'user'}});
 const run=(rows,fn=place)=>W.placeBatch('uploads',rows,{progress:check,check,place:fn});
 let s=await run(Array.from({length:11},()=>row(1)));
 assert.deepEqual([s.state,s.saved,s.remaining],['partial',10,1]);
 s=await run([row(17000000),row(1)]);assert.deepEqual([s.state,s.saved,s.remaining],['partial',1,1]);
 s=await run(Array.from({length:5},()=>row(16*1024*1024)));
 assert.deepEqual([s.state,s.saved,s.remaining],['partial',4,1]);
 await assert.rejects(run([row(1)],async()=>({state:'saved',representation:'extracted_text',bytes:1})),/receipt/);
 const store={},session={get:async()=>store,set:async o=>Object.assign(store,o)};
 let calls=0;
 const controller=W.createController({profiles:{p:{storage:()=>({validAccount:a=>a==='a'})}},session,
   execute:async()=>{calls++;return {state:'partial',remaining:1};},clear:check});
 const o={action:'uploads',provider:'p',account:'a',operationId:'test',rootId:'test-root'};
 await assert.rejects(controller.submit({...o,account:'b'}),/scope/);
 assert.equal(calls,0);await controller.submit(o);
 const progress=await controller.status(o);
 assert.equal((await controller.status({...o,rootId:'other'})).state,'unavailable');
 assert.equal((await controller.status({...o,rootId:undefined})).state,'unavailable');
 assert.deepEqual([progress.stage,progress.state,progress.remaining],['settled','partial',1]);
}
(async()=>{
 const p=global.CAEProviderStorageProfiles.claude;
 assert.throws(()=>V.registeredWriter({...p.profile}),/Unregistered/);
 assert.equal(V.registeredWriter(p.profile),p.writer());
 inventory();await configuration();await batches();await admission();projects();
 console.log('PASS B3 scoped inventory, transfer, configuration provenance and history, partial batches and common writer');
})().catch(e=>{console.error(e);process.exitCode=1;});
