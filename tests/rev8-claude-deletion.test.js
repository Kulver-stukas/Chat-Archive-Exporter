'use strict';
const assert=require('node:assert/strict');
require('../contracts/provider');require('../contracts/background');
const M=require('../lib/background-monitor');
let now=Date.parse('2026-12-06T12:00:00Z'),db={},alarm=null,present=true,coverage={activeChats:true,archivedChats:true},admitted=0;
const record={path:'Claude/Workspace_Fixture/_Unassigned/Fixture.md',sha256:'a'.repeat(64),bytes:10,title:'Fixture',updated:'2026-12-06T11:00:00Z',project_id:'',archived:false},records={chat:record};
const opts={provider:'fixture',account:'test',tabId:1,enrollment:'all'};
const io={validAccount:a=>a==='test',get:async k=>structuredClone(k===null?db:{[k]:db[k]}),set:async x=>Object.assign(db,structuredClone(x)),getAlarm:async()=>alarm,createAlarm:async(_,when)=>alarm={scheduledTime:when},clearAlarm:async()=>alarm=null,verify:async()=>{},bind:async()=> 'vault',directory:async()=> 'vault',index:async()=>records,
 inventory:async()=>({tabId:1,coverage,items:present?[{id:'chat',title:'Fixture',updated:record.updated,created:record.updated,projectId:'',archived:false,projectMembershipKnown:true}]:[]}),capture:async()=>({status:'saved'}),enqueueTrash:async(s,dir,event,r)=>{assert.equal(event.id,'chat');assert.equal(dir,'vault');assert.equal(r.sha256,record.sha256);admitted++;return {id:'queued'};}};
const boot=()=>M.create({id:'fixture',io,capabilities:{},now:()=>now});
(async()=>{let m=boot();await m.enable(opts);await m.tick();present=false;now+=121000;await m.tick();assert.equal(admitted,0,'Inventory omission alone cannot enqueue Trash');
 assert.equal(await m.noteDeletion(opts,{id:'chat',at:now}),true);assert.equal((await m.inspect(opts)).pendingDeletions,1);
 // The persisted, positive deletion evidence survives worker restart.
 m=boot();await m.startup();now+=121000;coverage={activeChats:true,archivedChats:null};await m.tick();assert.equal(admitted,0,'Incomplete active/archived coverage retains evidence');
 now+=121000;coverage={activeChats:true,archivedChats:true};present=true;await m.tick();assert.equal(admitted,0,'Positive presence prevents transfer');
 now+=121000;present=false;await m.tick();assert.equal(admitted,1);assert.equal((await m.inspect(opts)).pendingDeletions,0);
 assert.equal((await m.inspect(opts)).deletionHistory.at(-1).code,'TRASH_QUEUED');
 await m.noteDeletion(opts,{id:'chat',at:now});records.chat={...record,sha256:'b'.repeat(64)};now+=121000;await m.tick();assert.equal(admitted,1,'Changed indexed bytes are not moved');assert.equal((await m.inspect(opts)).deletionHistory.at(-1).code,'ARCHIVE_CHANGED');
 await m.pause(opts);assert.equal(await m.noteDeletion(opts,{id:'chat',at:now}),false);console.log('PASS: scoped observed deletion, omission safety, durable evidence, incomplete coverage, presence, and exact archived revision');
})().catch(e=>{console.error(e);process.exitCode=1;});
