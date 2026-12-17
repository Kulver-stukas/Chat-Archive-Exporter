'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createEnvironment}=require('./manual-fixtures');
(async()=>{
 const e=createEnvironment();await e.submit(e.opts('inventory-lock-seed'));assert.equal((await e.drain()).status,'completed');
 const V=e.box.ChatArchiveVault,prefix=await e.workspacePrefix();V.restoreWorkspaceDirectory=async a=>a===e.account?e.root:null;await V.rememberPausedDirectory(e.account,e.root);
 const b=e.box,load=n=>vm.runInContext(fs.readFileSync(__dirname+'/../lib/'+n+'.js','utf8'),b);
 load('sync-policy');load('sync-spool');const timer=b.setTimeout;b.setTimeout=(fn,ms)=>ms===2000?(e.advance(ms),queueMicrotask(fn),1):timer(fn,ms);
 const now=b.Date.now(),state={account_id:e.account,enabled:true,scope:'workspace',enrollment:'tracked',sources:false,prefix,display:'Test',tab_id:1,status:'idle',queue:[{id:'config:identity',kind:'config_identity',notBefore:0}],catalog:[],catalog_gpts:[],pending:{},hint_checked:{},totals:{},life_scheduler_revision:1,_last_vault_permission:'granted',next_chat_scan:now+1e9,next_project_scan:now+1e9,next_config_scan:now+1e9,blocked_until:0};
 e.storage['cae.background.v2']={schema:'cae.background.v2',workspaces:{[e.account]:state},cooldown_until:0};
 let calls=0;b.ChatArchiveSyncRPC={connect:()=>({close(){},async call(type,opts){
  assert.equal((await V.inspectWriterClaims(e.root)).length,0,'read-only provider request must not hold a shared claim');
  const lock=await V.acquireLock(true);assert(lock,'local writer lock released during inventory request');await lock();
  if(type==='CAE_STATUS')return {accountId:e.account,observed:true};
  if(type==='CAE_BG_PAGE'){calls++;const q=opts.query;if(q.kind==='config_identity')return {account_id:e.account,scope_type:'personal'};if(q.kind==='config_gpts')return {items:[]};if(q.kind==='config_plugins')return {items:[],next_page_token:null};if(q.kind==='config_schedules')return {items:[],cursor:null};if(q.kind==='chats')return {items:[],nextOffset:null,inventory_valid:true,total:0};}
  throw Error('Unexpected '+type);
 }})};
 load('sync');await b.ChatArchiveSync.tick();assert(calls>0,JSON.stringify(b.ChatArchiveSync._state().workspaces[e.account]));assert.equal((await V.inspectWriterClaims(e.root)).length,0);assert(!b.ChatArchiveSync._state().workspaces[e.account].logs?.some(x=>x.level==='warning'&&x.message.includes('read-only provider request')));
 console.log('PASS: real background controller releases both locks before read-only API page');
})().catch(e=>{console.error(e);process.exitCode=1;});
