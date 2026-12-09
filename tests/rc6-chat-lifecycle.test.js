'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createEnvironment}=require('./manual-fixtures');
(async()=>{
 const e=createEnvironment(),V=e.box.ChatArchiveVault,c={...e.chat(1),archived:true};
 await e.submit(e.opts('rc6-lifecycle-chat-123456',[c]));assert.equal((await e.drain()).status,'completed');
 const {v,prefix,release}=await e.guardedStore();
 try{
  const row=async()=> (await v.useWorkspace(prefix,e.account)).chats[c.id];
  const old=await row(),at='2026-12-02T10:00:00Z';
  assert(old.path.includes('/Archived/Chats/'));assert(old.archive_original_path.includes('/Project_test'));
  await assert.rejects(v.trashChat(c.id,old,{at,evidence:'presumed_deleted',observations:2}),/confirmed deletion/);
  const out=await v.trashChat(c.id,old,{at,evidence:'presumed_deleted',observations:3});assert.equal(out.status,'saved');
  const moved=await row();assert.equal(moved.original_path,old.path);assert.equal(moved.deletion_evidence,'presumed_deleted');
  assert.equal(await V.lookupFile(e.root,old.path),null);assert((await e.read(moved.path)).includes('Response'));
  const restored=await v.restoreChat(c.id,moved);assert.equal(restored.status,'saved');
  const rr=await row();assert.equal(rr.path,old.path);assert(rr.local_restore_at);assert(!rr.deleted_observed_at);
  await assert.rejects(v.trashChat(c.id,rr,{at,evidence:'provider_flag'}),/protected/);
  assert.equal(await V.lookupFile(e.root,moved.path),null);
 }finally{await release();}
 e.failNext(Object.assign(Error('Conversation unavailable'),{httpStatus:404}));
 await e.submit(e.opts('rc6-absent-restored-123456',[{...c,archived:false}]));const absent=await e.drain();assert.equal(absent.counts.skipped,1);assert.equal(absent.counts.failed,0);
 const retained=JSON.parse(await e.read(await e.workspacePath('.cae/chats.json'))).chats[c.id];assert(retained.local_restore_at&&retained.path.includes('/Archived/'));
 await e.submit(e.opts('rc6-reappeared-chat-123456',[{...c,archived:false}]));assert.equal((await e.drain()).status,'completed');
 const restored=JSON.parse(await e.read(await e.workspacePath('.cae/chats.json'))).chats[c.id];assert(!restored.local_restore_at&&!restored.path.includes('/Archived/'));
 const box=e.box;vm.runInContext(fs.readFileSync(__dirname+'/../lib/legacy-background-inventory.js','utf8'),box);
 const I=box.ChatArchiveBackgroundInventory,P={INTERVALS:{configMs:1e9,projectsMs:1e9,chatsMs:1},enqueue:(s,t)=>s.queue.push(t)};
 const state={scope:'workspace',enrollment:'tracked',prefix:await e.workspacePrefix(),queue:[],next_config_scan:1e15,next_project_scan:1e15,next_chat_scan:0};
 const ledger={chats:{[c.id]:restored}};
 async function scan(now,{valid=true,present=false,project=true}={}){
  state.queue=[];I.schedule(state,ledger,[],true,now,P);
  while(state.queue.length){const t=state.queue.shift();if(t.kind==='life_check')continue;
   await I.process(state,t,{P,ledger,known:[],offline:false,candidate(){},page:async()=>t.kind==='life_projects'||t.kind==='projects'?{items:project?[{gizmo:{id:e.pid,display:{name:'Project test'}}}]:[],cursor:null,inventory_valid:valid}:{items:present&&t.bucket==='main'?[{id:c.id}]:[],cursor:null,nextOffset:null,inventory_valid:valid,total:present&&t.bucket==='main'?1:0}});
  }
 }
 await scan(1);assert.equal(state.life_missing[c.id].count,1);await scan(2,{valid:false});assert.equal(state.life_missing[c.id].count,1);await scan(3);assert.equal(state.life_missing[c.id].count,2);await scan(4);assert.equal(state.life_missing[c.id].count,3);await scan(5,{present:true});assert(!state.life_missing[c.id]);await scan(6,{project:false});assert(!state.life_missing[c.id]);
 console.log('PASS: guarded archived-chat moves, three observations, incomplete inventory, local restore protection and provider reappearance');
})().catch(e=>{console.error(e);process.exitCode=1;});
