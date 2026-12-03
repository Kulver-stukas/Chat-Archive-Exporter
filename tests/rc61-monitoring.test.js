'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createEnvironment}=require('./manual-fixtures');
(async()=>{
 const e=createEnvironment(),box=e.box;vm.runInContext(fs.readFileSync(__dirname+'/../providers/chatgpt/background-inventory.js','utf8'),box);
 const I=box.ChatArchiveBackgroundInventory,P={INTERVALS:{configMs:1e9,projectsMs:1e9,chatsMs:10},enqueue:(s,t)=>s.queue.push(t)};
 const id=e.chat(1).id,ledger={chats:{[id]:{path:'ChatGPT/Workspace_test/_Unassigned/Chat.md',sha256:'a'.repeat(64),project_id:e.pid}}};
 const state={scope:'active',enrollment:'tracked',prefix:'ChatGPT/Workspace_test',queue:[],next_config_scan:1e15,next_project_scan:1e15,next_chat_scan:0};
 I.schedule(state,ledger,[],true,100,P);assert(state.life_run);assert.equal(state.next_chat_scan,110);const first=state.life_run.id;
 I.schedule(state,ledger,[],true,150,P);assert.equal(state.life_run.id,first);assert.equal(state.next_chat_scan,110,'busy queue must not move due time');
 async function finish(valid=true,present=false){while(state.queue.length){const t=state.queue.shift();if(t.kind==='life_check')continue;
  await I.process(state,t,{P,ledger,known:[],offline:false,candidate(){},page:async q=>q.kind==='life_projects'?{items:[{gizmo:{id:e.pid,display:{name:'Test'}}}],cursor:null,inventory_valid:valid}:{items:present&&t.bucket==='main'?[{id}]:[],cursor:null,nextOffset:null,inventory_valid:valid,total:present&&t.bucket==='main'?1:0}});
 }}
 await finish();assert.equal(state.life_missing[id].count,1);assert.equal(state.life_status.status,'complete');assert(state.last_complete_chat_scan);
 I.schedule(state,ledger,[],true,151,P);assert.notEqual(state.life_run.id,first);await finish(false);assert.equal(state.life_missing[id].count,1);assert.equal(state.life_status.status,'partial');
 I.schedule(state,ledger,[],true,170,P);await finish();assert.equal(state.life_missing[id].count,2);
 I.schedule(state,ledger,[],true,190,P);I.abortLife(state,'failed');assert.equal(state.life_run,null);assert.equal(state.life_missing[id].count,2);assert.equal(state.queue.length,0);
 I.schedule(state,ledger,[],true,210,P);await finish();assert.equal(state.life_missing[id].count,3);
 I.schedule(state,ledger,[],true,230,P);await finish(true,true);assert(!state.life_missing[id]);
 I.schedule(state,ledger,[],false,250,P);assert(!state.life_run);assert.equal(state.queue.length,0);
 const publicState=require('../lib/sync-policy').publicState({...state,enabled:true,scheduler_history:[{status:'idle',queued:0}]});
 assert.equal(publicState.monitoring.inventory_status,'complete');assert.equal(publicState.monitoring.missing_candidates,0);assert.equal(publicState.monitoring.scheduler_history.length,1);
 assert(publicState.monitoring.lifecycle_history.some(x=>x.status==='partial'));assert(publicState.monitoring.lifecycle_history.some(x=>x.status==='failed'));
 assert(!JSON.stringify(publicState.monitoring).includes(id));
 console.log('PASS: active-scope lifecycle scheduler, overdue busy queue, partial and interrupted cycles, bounded diagnostic projection');
})().catch(e=>{console.error(e);process.exitCode=1;});
