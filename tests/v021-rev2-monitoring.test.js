'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createEnvironment}=require('./manual-fixtures');
(async()=>{
 const e=createEnvironment();
 function controller(){
  const b=e.box;
  b.ChatArchiveVault.restoreWorkspaceDirectory=async a=>a===e.account?e.root:null;
  b.ChatArchiveVault.rememberWorkspaceDirectory=async()=>{};
  b.chrome.tabs.sendMessage=async()=>({});
  for(const n of ['sync-policy','sync-spool','sync'])vm.runInContext(fs.readFileSync(__dirname+'/../lib/'+n+'.js','utf8'),b);
  return b.ChatArchiveSync;
 }
 const g=await e.guardedStore();let sync=controller();
 const p=g.prefix+'/_workspace_configuration.json';
 await g.v.writeText(p,JSON.stringify({schema:'cae.workspace-configuration.v1',active_scope:{account_id:e.account}}),{kind:'metadata',key:e.account+'|'+p});
 try{
  const opts={accountId:e.account,tabId:1,display:'Workspace test',scope:'workspace',enrollment:'tracked',sources:false};
  let result=await sync.enable(opts);assert.equal(result.enabled,true);assert.equal(result.status,'queued');
  assert.equal(sync._state().workspaces[e.account].activation_pending,true);
  await sync.tick();result=await sync.inspect(e.account);assert.equal(result.enabled,true);assert.equal(result.writerIssue,'busy');
  result=await sync.pause(e.account);assert.equal(result.enabled,false);
  assert.equal(sync._state().workspaces[e.account].pause_receipt_pending,true);
 }finally{await g.release();}
 e.reload();sync=controller();await sync.startup();
 assert.equal((await sync.inspect(e.account)).enabled,false,'disabled state survives restart');
 await sync.tick();assert.equal(sync._state().workspaces[e.account].pause_receipt_pending,false,'portable pause written when guard released');
 const v=e.box.ChatArchiveVault;assert.equal((await v.readJson(e.root,v.storage.resourcePath(g.prefix,'sync'))).enabled,false);
 console.log('PASS: Chat monitor intent persists during writer contention; disable prevents deferred activation and is durable across restart');
})().catch(e=>{console.error(e);process.exitCode=1;});
