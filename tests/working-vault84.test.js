'use strict';
const {assert,F,fixtures,access,runtime,newDir,list,entry,mutate}=require('./fsa-v3-fixture');
require('../lib/configuration-document');
require('../providers/claude/configuration-profile');
require('../providers/chatgpt/configuration-profile');
require('../providers/chatgpt/project-metadata');
require('../lib/working-vault');
const {fixture,store}=require('./c1-queue-fixture');
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const record=fixtures.captureArchive(provider,{browserScope:true});
  const {identity:id}=record.artifact,account=id.workspaceId,dir=newDir(),out=newDir(),ac=access(provider,dir);
  const writer={...ac.writer,restoreWorkspaceDirectory:()=>assert.fail('v2 directory accessed')};
  let backup;
  const directory=store.directory;
  store.directory=async name=>({'fixture-dir':dir,out,backup})[name]||directory(name);
  const config=provider==='claude'?{account:[['Style','warm']],projects:[]}:{active_scope:{account_id:account},projects:[],personalization:{enabled:true}};
  fixture(provider,writer,[record],config);
  const ctx={provider,account,tabId:3,handle:'fixture-dir',file:'out'};
  const run=(action,args={})=>global.CAEWorkingVault.run({...ctx,action,...args});
  ctx.rootId=(await run('initialize')).rootId;
  assert.equal((await run('open')).rootId,ctx.rootId);
  const foreign=provider==='chatgpt'?'other-workspace':crypto.randomUUID()+'_'+crypto.randomUUID();
  for(const rootId of [undefined,ctx.rootId])
   await assert.rejects(run('open',{account:foreign,rootId}),/different provider or workspace/);
  const ids=[id.artifactId];
  await assert.rejects(run('selected',{ids:[...ids,...ids]}));
  const folders=store.workingFolders;
  store.workingFolders=async()=>({dir,rootId:ctx.rootId});
  const claims=await (await dir.getDirectoryHandle('.cae')).getDirectoryHandle('maintenance-claims',{create:true});
  const k=writer.INSTALL_KEY,install=crypto.randomUUID();await chrome.storage.local.set({[k]:install});
  const claimName='writer-'+install+'-'+crypto.randomUUID()+'.lock';
  await claims.getFileHandle(claimName,{create:true});
  const interrupted=await run('selected',{ids});
  await global.ChatArchiveManualJobs.tick();
  const held=await store.get(interrupted.job);
  assert.equal(held.status,'storage_error');assert.equal(held.writerIssue,'review');
  const review=await run('reviewClaim');assert.equal(review.state,'review');
  await assert.rejects(run('clearClaim',{token:review.token}));
  const confirm={token:review.token,confirmed:true};
  await claims.removeEntry(claimName);await claims.getFileHandle(claimName,{create:true});
  await assert.rejects(run('clearClaim',confirm));
  const foreignName='writer-'+crypto.randomUUID()+'-'+crypto.randomUUID()+'.lock';
  await claims.getFileHandle(foreignName,{create:true});
  assert.equal((await run('reviewClaim')).state,'protected');
  await claims.removeEntry(foreignName);
  confirm.token=(await run('reviewClaim')).token;
  assert.equal((await run('clearClaim',confirm)).removed,1);
  const guard=writer.withArtifactGuard,clock=Date.now;
  let now=clock();
  Date.now=()=>now;
  writer.withArtifactGuard=async()=>{throw Object.assign(Error('Held'),{code:'VAULT_BUSY'});};
  try{
   await global.ChatArchiveManualJobs.retry(interrupted.job,provider,account);
   for(let n=1;n<=3;n++){
    await global.ChatArchiveManualJobs.tick();
    const job=await store.get(interrupted.job);
    assert.equal(job.status,n===3?'storage_error':'queued');
    assert.equal(job.typedBusy,n);now+=10000;
   }
  }finally{writer.withArtifactGuard=guard;Date.now=clock;}
  await global.ChatArchiveManualJobs.retry(interrupted.job,provider,account);
  await global.ChatArchiveManualJobs.tick();
  const resumedJob=await store.get(interrupted.job);
  assert.equal(resumedJob.status,'completed');assert.equal(resumedJob.counts.saved,1);
  assert.equal(resumedJob.typedBusy,0);assert.equal(resumedJob.writerIssue,null);
  console.log('PASS',provider,'claim review, stale confirmation, bounded contention and same-job Retry');
  store.workingFolders=folders;
  for(const field of ['skipped']){
   const accepted=await run('selected',{ids});
   assert.equal(accepted.state,'queued');assert.equal(accepted.total,1);
   await global.ChatArchiveManualJobs.tick();
   const result=await store.get(accepted.job);
   assert.equal(result.status,'completed',result.message);assert.equal(result.counts[field],1);
  }
  await assert.rejects(run('collectionConfig'),/configuration snapshot/);
  assert.equal(out.children.size,0);
  await assert.rejects(run('savedConfig'),/No verified/);
  assert.equal((await run('liveConfig')).state,'saved');
  const snapshotConfig=await run('savedConfig');
  assert.equal(snapshotConfig.source,'provider');assert.equal(snapshotConfig.coverage,'partial');
  assert.ok(snapshotConfig.sections.length&&snapshotConfig.sections.every(s=>Object.keys(s).sort().join()==='body,title'));
  assert.equal((await run('liveConfig')).state,'unchanged');
  assert.equal((await run('collectionConfig')).configuration,1);
  assert(out.children.has('main.html'));
  store.workingFolders=async()=>({dir,rootId:ctx.rootId});
  const savedTransport=global.ChatArchiveJobTransport.forProvider;
  global.ChatArchiveJobTransport.forProvider=()=>assert.fail('Local services contacted provider');
  const scan=()=>run('workspaceReview');
  const row=await scan();assert.equal(row.chats,1);
  const change={intent:'move',token:row.token,keys:[row.rows[0].key],confirmed:true};
  try{
   const sections=(await run('viewConfig')).sections;
   assert.ok(sections.every(s=>['account','project','workspace','schedules'].includes(s.scope)));
   assert.deepEqual(sections.map(({title,body})=>({title,body})),snapshotConfig.sections);
   const result=await run('chatEvidence',{ids:[ids[0],'missing-1234']});
   assert.deepEqual(result.rows.map(r=>r.state),['verified','missing']);
   assert.equal(result.schema,'cae.chat-evidence.v1');
   assert.match(result.rows[0].semantic,/^[a-f0-9]{64}$/);
   assert(!JSON.stringify(result).includes('"content":'));
   await assert.rejects(run('chatEvidence',{ids,rootId:'foreign'}));
   await assert.rejects(run('chatEvidence',{ids:[ids[0],ids[0]]}));
   await assert.rejects(run('trashChange',{...change,rootId:'foreign'}));
   await assert.rejects(run('trashChange',{...change,keys:['no-such-key']}));
   await assert.rejects(run('trashChange',{...change,intent:'purge'}));
   const runtimeBefore=global.CAEVaultV3Runtime;
   global.CAEVaultV3Runtime={...runtimeBefore,create:()=>runtimeBefore.create({fault:step=>{
    if(step==='after_payload')throw Error('INTERRUPTED');
   }})};
   try{await assert.rejects(run('trashChange',change),/INTERRUPTED/);}
   finally{global.CAEVaultV3Runtime=runtimeBefore;}
   assert.equal((await scan()).token,row.token);
   assert.equal((await run('trashChange',change)).state,'moved');
   await assert.rejects(run('trashChange',change));
   assert.equal((await scan()).trashed,1);
   assert.equal((await run('chatEvidence',{ids})).rows[0].state,'trash');
  }finally{global.ChatArchiveJobTransport.forProvider=savedTransport;}
  assert.equal((await run('collectionConfig')).chats,0);
  assert.equal((await run('trashChange',{...change,intent:'restore',token:(await scan()).token})).state,'restored');
  assert.equal((await run('chatEvidence',{ids})).rows[0].state,'verified');
  assert.equal((await run('collectionConfig')).chats,1);
  store.workingFolders=folders;
  console.log('PASS',provider,'local configuration, reversible v3 Trash, collection filtering, no network');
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
  store.directory=directory;
  console.log('PASS',provider,'explicit v3 selection, configuration, collection preflight and permission recovery');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
