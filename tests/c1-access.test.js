'use strict';
const {assert,F,newDir,access,fixtures}=require('./fsa-v3-fixture');
require('../contracts/provider');
require('../lib/working-vault');
const {fixture,store,reload}=require('./c1-queue-fixture');
const W=global.CAEWorkingVault;
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const record=fixtures.captureArchive(provider,{browserScope:true});
  const id=record.artifact.identity,account=id.workspaceId,dir=newDir(),ac=access(provider,dir);
  const rootId=(await F.initialize(ac,id)).root_id;
  const {reads}=fixture(provider,ac.writer,[record]),handle=crypto.randomUUID();
  const jobs=reload(),params={provider,account,tabId:3,handle,rootId};
  await store.bind(handle,dir);
  const alternate=newDir();
  let saved={rootId,dir:alternate};
  store.workingFolders=async(p,a)=>{assert.equal(p,provider);assert.equal(a,account);return saved;};
  const transport=global.ChatArchiveJobTransport;
  global.ChatArchiveJobTransport={forProvider(){throw Error('passive provider access');}};
  const passive=()=>W.run({...params,action:'open',passive:true});
  await assert.rejects(passive(),/binding changed/);
  saved.dir=dir;
  assert.deepEqual(await passive(),{state:'connected',rootId});
  dir.permission='prompt';await assert.rejects(passive(),/permission not granted/);
  dir.permission='granted';saved.rootId=crypto.randomUUID();
  await assert.rejects(passive(),/binding changed/);
  await assert.rejects(W.run({...params,rootId:saved.rootId,action:'open',passive:true}),/marker changed/);
  saved={rootId,dir:alternate};
  global.ChatArchiveJobTransport=transport;
  alternate.permission='prompt';
  assert.deepEqual(await W.run({...params,action:'accessProbe'}),{worker:'granted',stored:'prompt',same:false});
  assert.equal(reads.length,0);
  const {job}=await W.run({...params,action:'save'});
  dir.permission='prompt';alternate.permission='granted';
  const retry=async()=>{await jobs.retry(job,provider,account);await jobs.tick();};
  const paused=async()=>{
   assert.equal((await store.get(job)).status,'permission_required');
   assert.equal(reads.length,0);assert.equal(await store.directory(job),dir);
   assert.equal(alternate.children.size,0);
  };
  await jobs.tick();await paused();
  // Different granted handle object representing exactly the same directory.
  const fresh=Object.create(dir);
  fresh.permission='granted';fresh.isSameEntry=async h=>h===dir||h===fresh;
  const physical=ac.writer.physicalRootIdentity;
  ac.writer.physicalRootIdentity=h=>physical(h===fresh?dir:h);
  saved={rootId:crypto.randomUUID(),dir:fresh};await retry();await paused();
  saved.rootId=rootId;dir.permission='denied';await retry();await paused();
  dir.permission='prompt';await retry();
  const j=await store.get(job);
  assert.equal(j.status,'completed',j.message);assert.equal(reads.length,1);
  console.log('PASS probe, refused alternate, wrong root, denied, same-entry recovery',provider);
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
