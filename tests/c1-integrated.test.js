'use strict';
const {assert,F,C,access,newDir,runtime,fixtures}=require('./fsa-v3-fixture');
const E=require('../lib/export-selection'),P=require('../lib/sync-policy'),N=require('../providers/claude/normalize');
require('../contracts/provider');require('../lib/sources');require('../lib/manual-attachments');require('../lib/working-vault');
const {fixture,store,reload}=require('./c1-queue-fixture');
const W=global.CAEWorkingVault,uuid=()=>crypto.randomUUID(),org=uuid(),user=uuid();
function record(provider,cid){
 if(provider==='chatgpt')return fixtures.captureArchive(provider,{browserScope:true,cid,
  upload:{id:'file-123456789012345678901234',name:'one.csv',size:3,mime_type:'text/csv'}});
 const a=uuid(),b=uuid(),file=uuid();
 const raw={uuid:cid,is_temporary:false,is_archived:false,project_uuid:null,updated_at:fixtures.time,current_leaf_message_uuid:b,name:'Fixture',chat_messages:[
  {uuid:a,parent_message_uuid:null,sender:'human',content:[{type:'text',text:'Question'}],files:[{file_uuid:file,file_name:'one.png',size_bytes:3,media_type:'image/png',
   original_asset:{url:'/api/organizations/'+org+'/files/'+file+'/contents'}}]},
  {uuid:b,parent_message_uuid:a,sender:'assistant',stop_reason:'end_turn',content:[{type:'text',text:'Answer'}]}]};
 const chat=N.conversation(raw,cid,org);chat.normalizerVersion='fixture-capture-v1';
 return C.encode(N.observeSelected(raw,chat,cid,user+'_'+org,'archive'));
}
(async()=>{
 const timer=global.setTimeout;
 global.setTimeout=(fn,t,...args)=>{if(t>500&&t<=1400)queueMicrotask(()=>fn(...args));return 1;};
 try{
 for(const provider of ['chatgpt','claude']){
  const ids=[uuid(),uuid()],records=ids.map(cid=>record(provider,cid)),id=records[0].artifact.identity,account=id.workspaceId;
  const dir=newDir(),ac=access(provider,dir),handle=uuid(),rootId=(await F.initialize(ac,id)).root_id;
  const port=await runtime().bind(id,ac);
  const {scope}=fixture(provider,{...ac.writer,restoreWorkspaceDirectory:()=>assert.fail('v2 lookup'),openStore:()=>assert.fail('v2 write')},records);
  global.CAEProviderJobProfiles[provider].wire.resourceRead='resourceRead';
  const session={};chrome.storage.session={get:async k=>({[k]:session[k]}),set:async v=>Object.assign(session,v)};
  const pk='cae.export.preferences.v1',rk=P.restrictionKey(provider,account);
  await chrome.storage.local.set({[pk]:{uploadedFiles:true}});
  let reads=0,fetches=0,part=0;
  const rpc={close(){},async call(type,o){
   if(type==='status')return scope;
   if(type==='observation'){reads++;return records[ids.indexOf(o.chat.id)].artifact;}
   if(type==='resourceRead'){fetches++;return {id:o.resource.id,mime:o.resource.mime,representation:'original',bytes:3,base64:'YWJj'};}
   if(type==='attachmentStart'){fetches++;part=0;return {contentType:'text/csv'};}
   if(type==='sourceRead')return ++part===1?{base64:'YWJj',byteLength:3}:{done:true,totalBytes:3};
   if(type==='sourceClose')return;
   assert.fail(type);
  }};
  global.ChatArchiveJobTransport={forProvider:()=>({verifyTab:async()=>({scope,rpc}),findVerified:async()=>({scope,rpc,tabId:3}),readBound:async()=>({result:records[0].artifact})})};
  let jobs=reload();
  await store.bind(handle,dir);store.workingFolders=async(p,a)=>p===provider&&a===account?{rootId,dir}:null;
  const controller=W.createController({execute:W.run,session:chrome.storage.session});
  const submit=(action,extra)=>controller.submit({provider,account,tabId:3,handle,rootId,currentId:ids[0],action,ids,...extra});
  const archive=()=>Promise.all(ids.map(async cid=>(await E.archivePolicy(provider,account,cid)).stamp));
  const single=async()=>({archive:(await archive()).slice(0,1)});
  await assert.rejects(submit('save',{}));
  await assert.rejects(submit('save',{...await single(),currentId:ids[1]}));
  await assert.rejects(submit('save',{...await single(),branchNode:'changed'}));
  const pin=await single();
  await chrome.storage.local.set({[pk]:{uploadedFiles:false}});
  await assert.rejects(submit('save',pin));
  await chrome.storage.local.set({[pk]:{uploadedFiles:true}});
  const first=await submit('save',pin);
  dir.permission='prompt';
  await jobs.tick();
  assert.equal((await store.get(first.job)).status,'permission_required');
  assert.equal(fetches+reads,0);
  dir.permission='granted';
  await jobs.retry(first.job,provider,account);
  const stage=store.stageOriginal;
  store.stageOriginal=async(...args)=>{await stage(...args);throw Error('interrupted');};
  await jobs.tick();store.stageOriginal=stage;
  const paused=await store.get(first.job);
  assert.equal(paused.status,'storage_error',paused.message);assert.match(paused.message,/interrupted/);
  assert.equal(paused.chat_index,0);assert.equal(fetches,1);
  jobs=reload();await jobs.retry(first.job,provider,account);await jobs.tick();
  const done=await store.get(first.job);
  assert.equal(done.status,'completed',done.message);assert.equal(reads,1);assert.equal(fetches,1);
  assert.equal(done.typed_ack.originals.verified,1);assert.equal(done.archive_counts.saved,1);
  assert.equal((await store.entries(first.job)).length,0);
  await chrome.storage.local.set({[rk]:{version:1,mode:'except',included:[],excluded:[ids[1]],from:null}});
  const next=await submit('selected',{archive:await archive()});
  await jobs.tick();await jobs.tick();
  const batch=await store.get(next.job);
  assert.equal(batch.status,'completed',batch.message);assert.equal(fetches,1);
  assert.deepEqual(batch.archive_counts,{saved:1,skipped:1,failed:0});
  await chrome.storage.local.set({[rk]:undefined});
  const changed=await submit('selected',{archive:await archive()});
  await chrome.storage.local.set({[pk]:{uploadedFiles:false}});
  await jobs.tick();await jobs.tick();assert.equal(fetches,1);
  assert.equal(jobs.publicState(await store.get(changed.job)).status,'completed_with_warnings');
  const off=await submit('selected',{archive:await archive()});
  await jobs.tick();await jobs.tick();assert.equal(fetches,1);
  assert.equal((await store.get(off.job)).archive_counts.skipped,2);
  await chrome.storage.local.set({[pk]:{uploadedFiles:true}});
  const choices=E.createCurrentSelectionState(chrome.storage.session,provider);
  const chat=global.CAEConversationObservation.project(records[1].artifact);
  const keys=E.choices(chat,E.DEFAULTS).flatMap(r=>r.files.map(f=>f.id));
  assert.equal(keys.length,1);
  const bound={accountId:account,conversationId:ids[1]};
  await choices.save(bound,chat,new Set(),new Set(),{text:new Set(),files:new Set(keys)});
  const excluded=await submit('selected',{archive:await archive()});
  for(const k of Object.keys(session))delete session[k];
  await jobs.tick();await jobs.tick();assert.equal(fetches,1);
  assert.deepEqual((await store.get(excluded.job)).archive_counts,{saved:1,skipped:1,failed:0});
  await choices.save(bound,chat,new Set(),new Set(keys));
  const last=await submit('selected',{archive:await archive()});
  // QA-0062 K10. Only the browser session is lost, local storage and IDB survive.
  const beforeRestart=await archive();
  for(const k of Object.keys(session))delete session[k];
  assert.deepEqual(await archive(),beforeRestart);
  jobs=reload();
  await jobs.cancel(last.job,provider,account);await jobs.tick();
  assert.equal((await store.get(last.job)).status,'typed_paused');
  assert.equal(fetches,1);
  await jobs.retry(last.job,provider,account);
  await jobs.tick();await jobs.tick();
  assert.equal((await store.get(last.job)).archive_counts.saved,2);assert.equal(fetches,2);
  assert.equal((await port.enumerate('cae.storage.binary')).length,1);
  assert.equal((await port.enumerate('cae.storage.placement')).length,2);
  for(const r of records){
   const target=r.artifact.identity;
   assert.equal((await W.reviewOriginals(port,target,(await port.read(target)).revision,async()=>{})).verified,1);
  }
  console.log('PASS',provider,'Current, Chats, consent drift, filters, byte replay, verified placement and deduplication');
 }
 }finally{global.setTimeout=timer;}
})().catch(e=>{console.error(e);process.exitCode=1;});
