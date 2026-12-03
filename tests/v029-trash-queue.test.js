'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createEnvironment}=require('./manual-fixtures');
(async()=>{
 const e=createEnvironment(),chats=[e.chat(1),e.chat(2),e.chat(3)];
 await e.submit(e.opts('v029-queue-seed',chats));assert.equal((await e.drain()).status,'completed');
 const g=await e.guardedStore(),ledger=await g.v.useWorkspace(g.prefix,e.account);
 for(const chat of chats)await g.v.trashChat(chat.id,ledger.chats[chat.id],{at:'2026-12-03T10:00:00Z',evidence:'provider_flag'});
 const items=chats.map(c=>{const r=ledger.chats[c.id];return {kind:'chat',id:c.id,path:r.path,sha256:r.sha256,bytes:r.bytes,deleted_at:r.deleted_observed_at};});
 const boot=()=>{vm.runInContext(fs.readFileSync(__dirname+'/../lib/trash-jobs.js','utf8'),e.box);return e.box.ChatArchiveTrashJobs;};
 let Q=boot();
 const request=async(id,action,selected,confirmed=true)=>{await e.S.bind(id,e.root);return Q.submit({requestId:id,accountId:e.account,prefix:g.prefix,action,items:selected,confirmed});};
 await assert.rejects(request('v029-unconfirmed','purge',[items[0]],false),/explicit/);
 const j=await request('v029-queued-purge','purge',[items[0]]);assert.equal(j.status,'queued');
 const dup=await request('v029-duplicate','purge',[items[0]]);assert.equal(dup.id,j.id);
 await Q.tick();assert.equal((await Q.inspect(e.account))[0].status,'waiting');assert(await e.box.ChatArchiveVault.lookupFile(e.root,items[0].path));
 await g.release();e.advance(65000);e.reload();Q=boot();
 await Q.tick();let r=(await Q.inspect(e.account)).find(x=>x.id===j.id);assert.equal(r.status,'complete',JSON.stringify(r));assert.equal(await e.box.ChatArchiveVault.lookupFile(e.root,items[0].path),null);
 const j2=await request('v029-restore-batch','restore',items.slice(1));await Q.tick();r=(await Q.inspect(e.account)).find(x=>x.id===j2.id);assert.equal(r.done,1);assert.equal(r.status,'queued');
 await Q.cancel(e.account,j2.id);await Q.tick();r=(await Q.inspect(e.account)).find(x=>x.id===j2.id);assert.equal(r.status,'cancelled');assert.equal(r.done,1);assert(await e.box.ChatArchiveVault.lookupFile(e.root,items[2].path));
 const last=await request('v029-stale-purge','purge',[items[2]]);const g2=await e.guardedStore();try{const fresh=await g2.v.useWorkspace(g2.prefix,e.account);await g2.v.restoreChat(chats[2].id,fresh.chats[chats[2].id]);}finally{await g2.release();}
 await Q.tick();r=(await Q.inspect(e.account)).find(x=>x.id===last.id);assert.equal(r.status,'completed_with_warnings');assert.equal(r.failed,1);
 const report=await e.box.ChatArchiveVault.inspectTransactions(e.root,e.account);assert(report.transactions.some(t=>t.job_id===j.id&&t.kind==='purge_chat'&&t.phase==='committed'));
 console.log('PASS: durable confirmed Trash admission while busy, deduplication, worker restart, purge, batch restore/cancel and changed selection refusal');
})().catch(e=>{console.error(e);process.exitCode=1;});
