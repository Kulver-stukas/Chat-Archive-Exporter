'use strict';
const {assert,F,fixtures,access,newDir}=require('./fsa-v3-fixture');
require('../contracts/provider');require('../lib/working-vault');require('../lib/working-host');
const {fixture,store,reload}=require('./c1-queue-fixture');
const uuid=()=>crypto.randomUUID();
(async()=>{
 const timer=global.setTimeout;
 global.setTimeout=()=>1;
 try{
  for(const provider of ['chatgpt','claude']){
   const record=fixtures.captureArchive(provider,{browserScope:true,cid:uuid()});
   const identity=record.artifact.identity,account=identity.workspaceId;
   const dir=newDir(),oldRoot=newDir(),ac=access(provider,dir);
   const rootId=(await F.initialize(ac,identity)).root_id;
   const {reads}=fixture(provider,{...ac.writer,restoreWorkspaceDirectory:()=>assert.fail('v2 handle'),openStore:()=>assert.fail('v2 writer')},[record]);
   const old=[{}, {mode:'migration',migration:{total:2,index:1}},
    {status:'completed'}, {destination:'download',mode:'all',batch_download:true,capture_contract:'artifact_observation_v1',items:[{localArchive:true}]},
    {dialogue_backend:'vault-v3-fsa',typed_intent:{}},{dialogue_backend:'unknown'}]
    .map(x=>({id:uuid(),account,provider,schema:'cae.manual-job.v1',mode:'current',destination:'vault',status:'queued',items:[],...x}));
   for(const row of old){await store.put(row);await store.bind(row.id,oldRoot);}
   let retired=0,live=0;
   const trap=()=>{retired++;throw Error('retired');},lane=name=>({ALARM:name,startup:trap,tick:trap,downloadChanged:trap});
   const background={startup:async()=>live++,alarm:async()=>{}};
   const workingCatalog={ALARM:'working',startup:async()=>live++,tick:async()=>live++,inspect:async()=>({enabled:false})};
   const p={id:provider},registry={get:()=>p,resolve:()=>p,
    bind:(_,scope)=>({ok:true,identity:{providerId:provider,accountId:scope.accountId}}),legacy:{id:'chatgpt'}};
   const boot=()=>global.CAEArchiveJobs.create({workingOnly:true,workingCatalog,registry,background,manual:reload(),store,
    snapshot:lane('snapshot'),library:lane('library'),catalog:lane('catalog'),trash:lane('trash'),journal:lane('journal'),onboarding:{startup:trap}});
   let host=boot();
   const options={provider,account,tabId:3};
   const names=['cae-library-maintenance-v2','cae-resource-catalog-v1','cae-trash-jobs-v1','cae-service-journal-v1','cae-workspace-snapshot-v1'];
   for(const n of names)await chrome.alarms.create(n,{});
   const clear=chrome.alarms.clear;
   chrome.alarms.clear=async n=>{if(n===names[0])throw Error('clear refused');return clear(n);};
   const starting=host.startup();
   await Promise.all([...names.map(n=>host.alarm(n)),host.resume(),host.downloadChanged({id:4,state:{current:'complete'}})]);
   assert.equal((await starting).filter(x=>x.status==='rejected').length,1);
   chrome.alarms.clear=clear;
   await host.alarm(names[0]);await host.alarm('working');assert.equal(live,3);
   assert.equal(retired,0);assert.equal(reads.length,0);
   assert.equal(await ChatArchiveManualJobs.hasActive(),false);
   assert.equal((await ChatArchiveManualJobs.parkedSummary(account,provider)).manual,5);
   assert.equal((await ChatArchiveManualJobs.parkedSummary('elsewhere',provider)).manual,0);
   assert.equal(await ChatArchiveManualJobs.inspect(account,provider),null);
   const summary=await host.command('recovery','inspect',options);
   assert.deepEqual(summary,{state:'retained',manual:5,automaticReplay:false});
   const foreign=provider==='chatgpt'?uuid():uuid()+'_'+uuid();
   await assert.rejects(host.command('recovery','inspect',{...options,account:foreign}));
   for(const [kind,action] of [['access','ready'],['access','recover'],['trash','wake'],['library','resume'],['journal','run'],['manual','submit']])
    await assert.rejects(host.command(kind,action,options),{code:'LEGACY_REVIEW'});
   for(const j of old){
    await assert.rejects(ChatArchiveManualJobs.retry(j.id,provider,account));
    await assert.rejects(ChatArchiveManualJobs.cancel(j.id,provider,account));
   }
   await assert.rejects(ChatArchiveManualJobs.submit({provider,accountId:account,requestId:uuid(),destination:'download',
    mode:'all',tabId:3,items:[{id:identity.artifactId,localArchive:true}]}));
   const handle=uuid();await store.bind(handle,dir);
   const job=await CAEWorkingVault.run({...options,handle,rootId,action:'save'});
   assert.equal(job.state,'queued');host=boot();await host.startup();
   await host.alarm(ChatArchiveManualJobs.ALARM);
   assert.equal((await store.get(job.job)).status,'completed');
   assert.equal(reads.length,1);
   for(const row of old){assert.deepEqual(await store.get(row.id),row);assert.equal(await store.directory(row.id),oldRoot);}
   for(const n of names)assert(!await chrome.alarms.get(n));
   assert.equal(retired,0);
   console.log('PASS',provider,'six retained jobs, stale alarm race, failed clear, scoped refusal, independent v3 restart');
  }
 }finally{global.setTimeout=timer;}
})().catch(e=>{console.error(e);process.exitCode=1;});
