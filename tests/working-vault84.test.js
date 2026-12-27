'use strict';
const {assert,F,fixtures,access,runtime,newDir,list,entry,mutate}=require('./fsa-v3-fixture');
require('../lib/configuration-document');
require('../providers/claude/configuration-profile');
require('../providers/chatgpt/configuration-profile');
require('../providers/chatgpt/project-metadata');
require('../lib/working-vault');
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const record=fixtures.captureArchive(provider,{browserScope:true});
  const {identity:id}=record.artifact,account=id.workspaceId,dir=newDir(),out=newDir(),ac=access(provider,dir);
  const writer={...ac.writer,restoreWorkspaceDirectory:()=>assert.fail('v2 directory accessed')};
  global.CAEProviderJobProfiles={[provider]:{storage:()=>writer.storage,writer:()=>writer,wire:{}}};
  let backup;
  global.ChatArchiveManualStore={validId:()=>true,retentionCheckpoints:async()=>[],directory:async name=>({dir,out,backup})[name]};
  const config=provider==='claude'?{account:[['Style','warm']],projects:[]}:{active_scope:{account_id:account},projects:[],personalization:{enabled:true}};
  global.ChatArchiveJobTransport={forProvider:()=>({verifyTab:async()=>({scope:{currentId:id.artifactId},rpc:{close(){}}}),
   readBound:async(auth,type)=>({result:type==='workspaceSnapshot'?config:record.artifact})})};
  const ctx={provider,account,tabId:3,handle:'dir',file:'out'};
  const run=(action,args={})=>global.CAEWorkingVault.run({...ctx,action,...args});
  ctx.rootId=(await run('initialize')).rootId;
  assert.equal((await run('open')).rootId,ctx.rootId);
  const foreign=provider==='chatgpt'?'other-workspace':crypto.randomUUID()+'_'+crypto.randomUUID();
  for(const rootId of [undefined,ctx.rootId])
   await assert.rejects(run('open',{account:foreign,rootId}),/different provider or workspace/);
  const ids=[id.artifactId];
  await assert.rejects(run('selected',{ids:[...ids,...ids]}));
  assert.equal((await run('selected',{ids})).saved,1);
  assert.equal((await run('selected',{ids})).skipped,1);
  await assert.rejects(run('collectionConfig'),/configuration snapshot/);
  assert.equal(out.children.size,0);
  assert.equal((await run('liveConfig')).state,'saved');
  assert.equal((await run('liveConfig')).state,'unchanged');
  assert.equal((await run('collectionConfig')).configuration,1);
  assert(out.children.has('main.html'));
  const before=(await run('inspect')).revision;
  for(const action of ['inventory','replicaReview'])assert.equal((await run(action)).deletionAuthorized,false);
  await chrome.storage.local.set({'cae.tools.developerMode.v1':true});
  assert.equal((await run('review')).deletionAuthorized,false);
  await assert.rejects(run('restore'),/Confirm the selected generation/);
  await assert.rejects(run('restore',{confirmed:true}),/exact generation file/);
  const name=before+'.csd.json',path=(await list(dir)).find(p=>p.endsWith('/'+name));
  const saved=await entry(dir,path.split('/')),bytes=saved.data.slice();
  backup={name,kind:'file',getFile:async()=>new Blob([bytes])};
  mutate(saved,'damaged');
  const args={file:'backup',confirmed:true};
  assert.equal((await run('restore',args)).status,'recovered');
  assert.equal((await run('restore',args)).status,'skipped');
  assert.equal((await run('inspect')).revision,before);
  await chrome.storage.local.set({'cae.tools.developerMode.v1':false});
  await assert.rejects(run('restore',{confirmed:true}),/Developer mode/);
  dir.permission='denied';
  await assert.rejects(run('open'),{code:'VAULT_PERMISSION_REQUIRED'});
  dir.permission='granted';
  assert.equal((await run('inspect')).revision,before);
  console.log('PASS',provider,'explicit v3 selection, configuration, collection preflight and permission recovery');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
