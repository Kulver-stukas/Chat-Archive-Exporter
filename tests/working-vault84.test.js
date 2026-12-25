'use strict';
const {assert,F,fixtures,access,runtime,newDir}=require('./fsa-v3-fixture');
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
  global.ChatArchiveManualStore={validId:()=>true,directory:async name=>({dir,out})[name]};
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
  dir.permission='denied';
  await assert.rejects(run('open'),{code:'VAULT_PERMISSION_REQUIRED'});
  dir.permission='granted';
  assert.equal((await run('inspect')).revision,before);
  console.log('PASS',provider,'explicit v3 selection, configuration, collection preflight and permission recovery');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
