'use strict';
const {assert,F,newDir,access,runtime,fixtures}=require('./fsa-v3-fixture');
require('../lib/sync-policy');require('../lib/working-vault');require('../providers/visible');
const W=global.CAEWorkingVault;
(async()=>{
 const adapter=global.CAEVisibleAdapters;
 assert.equal(adapter.match('https://grok.com/c/a').name,'Grok');
 assert.equal(adapter.match('https://gemini.google.com/u/1/app/a').name,'Gemini');
 assert.ok(!adapter.match('https://grok.com.example/c/a'));
 assert.doesNotMatch(require('fs').readFileSync(require.resolve('../providers/visible'),'utf8'),/chrome\.|sendMessage|Worker|CAEProviderShell/);
 for(const provider of ['chatgpt','claude']){
  const record=fixtures.captureArchive(provider,{browserScope:true}),id=record.artifact.identity,dir=newDir(),legacy=newDir(),ac=access(provider,dir);
  const rootId=(await F.initialize(ac,id)).root_id,port=await runtime().bind(id,ac);
  let calls=0;
  const chats={[id.artifactId]:{},'deleted-chat':{deleted_observed_at:1}};
  const writer={registeredWorkspace:async()=>({prefix:'p'}),readWorkspaceIndex:async()=>({chats})};
  const o={provider,account:id.workspaceId,rootId,action:'previewRebuild'};
  const run=(src=legacy)=>W.rebuild(o,src,dir,writer,port,{readBound:async()=>{calls++;return {result:record.artifact};}},{},async()=>{});
  await assert.rejects(run(dir));
  const preview=await run();assert.equal(preview.eligible,1);assert.equal(calls,0);
  Object.assign(o,{action:'rebuild',cursor:0,token:preview.token});
  chats[id.artifactId].updated=1;await assert.rejects(run());delete chats[id.artifactId].updated;
  assert.deepEqual((await run()).results,['saved']);
  assert.deepEqual((await run()).results,['present']);assert.equal(calls,1);
  const rule={version:1,mode:'except',included:[],excluded:[id.artifactId],from:null};
  assert.equal(W.rebuildPlan(provider,id.workspaceId,rootId,'p',chats,rule).ids.length,0);
 }
 console.log('PASS trial boundaries, scoped rebuild, stale preview, resume, exclusions');
})().catch(e=>{console.error(e);process.exitCode=1;});
