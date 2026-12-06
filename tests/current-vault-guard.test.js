'use strict';
const assert=require('node:assert/strict');
const {createEnvironment}=require('./manual-fixtures');
const N=require('../providers/claude/normalize');
(async()=>{
 const e=createEnvironment(),V=e.box.ChatArchiveVault,account=e.account,guard=await e.guardedStore(),store=guard.v;
 try{
  await store.registerContainers(V.storage.containerSpecs([{id:e.pid,name:'Project'}]));
  const chat=e.chat(1),path=(await e.containerPath('project',e.pid))+'/Conversation ['+chat.id+'].md';
  const md=body=>`---\ntitle: "Conversation"\nconversation_id: "${chat.id}"\nupdated: "${chat.updated}"\n---\n\n${body}`;
  const raw={uuid:chat.id,name:'Fixture',is_temporary:false,project_uuid:null,is_archived:false,created_at:chat.created,updated_at:chat.updated,
   chat_messages:[{uuid:'bbbbbbbb-1111-4222-8333-000000000001',parent_message_uuid:'00000000-0000-4000-8000-000000000000',sender:'human',content:[{type:'text',text:'Question'}],created_at:chat.created}]};
  const answer={uuid:'bbbbbbbb-1111-4222-8333-000000000002',parent_message_uuid:raw.chat_messages[0].uuid,sender:'assistant',content:[{type:'text',text:'Answer'}],created_at:chat.updated,stop_reason:'end_turn'};
  const completeRaw={...raw,current_leaf_message_uuid:answer.uuid,chat_messages:[...raw.chat_messages,answer]};
  const org='cccccccc-1111-4222-8333-000000000001';
  const pending=N.current(raw,chat.id,org),complete=N.current(completeRaw,chat.id,org),streaming=N.current({...completeRaw,chat_messages:[...raw.chat_messages,{...answer,stop_reason:null}]},chat.id,org);
  assert.equal(pending.current.status,'pending');assert.equal(streaming.current.status,'streaming');assert.equal(complete.current.status,'complete');assert.equal(complete.transient,false);
  const write=remoteChat=>store.writeText(path,md('Unverified preview'),{kind:'chats',key:account+'|'+chat.id,remoteChat});
  const before=JSON.stringify(await V.readWorkspaceIndex(e.root,guard.prefix,account));
  for(const preview of [pending,streaming,complete,{...chat,transient:true}])await assert.rejects(write(preview),/read-only Current preview/);
  assert.equal(await V.lookupFile(e.root,path),null,'Rejected Current previews must not create a chat file.');
  assert.equal(JSON.stringify(await V.readWorkspaceIndex(e.root,guard.prefix,account)),before,'Rejected Current previews must not publish an index entry.');
  // The guard is a Current/temporary representation boundary, not a blanket
  // prohibition of ordinary verified archive writes through the same Writer.
  const verified={...chat,messages:[{id:'q',role:'user',content:'Question'},{id:'a',role:'assistant',content:'Answer'}],completeness:{conversation:true,resources:true,metadata:true}};
  const result=await store.writeText(path,md('Verified archive'),{kind:'chats',key:account+'|'+chat.id,remoteChat:verified});assert.equal(result.status,'saved');assert.equal(await e.read(path),md('Verified archive'));
  const saved=JSON.stringify((await V.readWorkspaceIndex(e.root,guard.prefix,account)).chats[chat.id]);
  const transactions=JSON.stringify(await V.inspectTransactions(e.root,account));
  for(const preview of [complete,streaming,pending])await assert.rejects(write(preview),/read-only Current preview/);
  assert.equal(await e.read(path),md('Verified archive'),'A complete-but-read-only Current response cannot overwrite a saved archive.');
  assert.equal(JSON.stringify((await V.readWorkspaceIndex(e.root,guard.prefix,account)).chats[chat.id]),saved);
  assert.equal(JSON.stringify(await V.inspectTransactions(e.root,account)),transactions,'Rejected previews cannot begin a writer transaction.');
 }finally{await guard.release();}
 console.log('PASS: actual guarded Vault Writer rejects pending, streaming and complete Current views without file/index/transaction mutation; verified archive write remains accepted');
})().catch(error=>{console.error(error);process.exitCode=1;});
