'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createEnvironment}=require('./manual-fixtures');
(async()=>{
  const e=createEnvironment(),box=e.box,a=e.account,v=box.ChatArchiveVault,root=e.root;
  for(const name of ['providers/chatgpt/legacy-v1.js','lib/vault-onboarding.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',name),'utf8'),box);
  }
  const old='ChatGPT/Workspace '+a.slice(0,8),idx='ChatGPT/.chat-archive/index.json';
  const global={schema:'cae.vault-index.v1',chats:{},sources:{},metadata:{}};
  const write=async(file,value)=>{
    const {dir}=await v.parentDirectory(root,file,true);
    const h=await dir.getFileHandle(file.split('/').at(-1),{create:true});
    const w=await h.createWritable();await w.write(value);await w.close();
  };
  await write(old+'/.workspace.json',JSON.stringify({schema:'cae.workspace-chats.v1',account_id:a,chats:{}}));
  await write(old+'/unindexed.txt','123');
  await write(idx,JSON.stringify(global));
  const snap=()=>box.ChatArchiveLegacyV1.retainedSnapshot(root,a);
  const first=await snap();
  assert.equal(first.entries,2);
  global.metadata['other|note']={path:'ChatGPT/Workspace other/note'};
  await write(idx,JSON.stringify(global));assert.equal((await snap()).digest,first.digest);
  await write(old+'/unindexed.txt','456');assert.notEqual((await snap()).digest,first.digest);
  await write(old+'/unindexed.txt','123');assert.equal((await snap()).digest,first.digest);
  global.metadata[a+'|note']={path:old+'/unindexed.txt'};await write(idx,JSON.stringify(global));
  assert.notEqual((await snap()).index,first.index);
  global.metadata['other|collision']={path:old+'/foreign'};await write(idx,JSON.stringify(global));
  await assert.rejects(snap,/another workspace/);
  delete global.metadata['other|collision'];await write(idx,JSON.stringify(global));
  await write('ChatGPT/.chat-archive/writers/writer-test.lock','busy');
  await assert.rejects(snap,/writer claim/);
  console.log('PASS: retained v1 bytes, unindexed files, same-size edit, change reversal, scoped global rows, foreign ownership and writer contention.');
})().catch(e=>{console.error(e);process.exitCode=1;});
