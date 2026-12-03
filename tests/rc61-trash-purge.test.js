'use strict';
const assert=require('node:assert/strict');
const {createEnvironment}=require('./manual-fixtures');
const {createLibraryEnvironment,fid}=require('./library-job-fixtures');
(async()=>{
 const e=createEnvironment(),c=e.chat(1),other=e.chat(2);
 await e.submit(e.opts('rc61-purge-chat-123456',[c,other]));assert.equal((await e.drain()).status,'completed');
 const {v,prefix,release}=await e.guardedStore(),V=e.box.ChatArchiveVault;
 try{
  const ledger=await v.useWorkspace(prefix,e.account),old=ledger.chats[c.id],otherPath=ledger.chats[other.id].path;
  await assert.rejects(v.purgeTrash('chat',c.id,old),/Only indexed Trash/);
  await v.trashChat(c.id,old,{at:'2026-12-03T10:00:00Z',evidence:'provider_flag'});
  let row=ledger.chats[c.id],path=row.path;
  await assert.rejects(v.purgeTrash('chat',c.id,{...row,sha256:'0'.repeat(64)}),/changed/);
  const loc=await V.lookupFile(e.root,path),original=await e.read(path);
  // Change bytes outside the Common Writer, then restore the exact original.
  const replace=async text=>{const w=await loc.handle.createWritable();await w.write(new TextEncoder().encode(text));await w.close();};
  await replace(original+'local edit');await assert.rejects(v.purgeTrash('chat',c.id,row),/local edit preserved/);await replace(original);
  const remove=loc.dir.removeEntry.bind(loc.dir);let interrupted=true;
  loc.dir.removeEntry=async name=>{await remove(name);if(interrupted){interrupted=false;throw Error('Synthetic interruption after removal');}};
  await assert.rejects(v.purgeTrash('chat',c.id,row),/Synthetic interruption/);
  row=ledger.chats[c.id];assert(row.purge_pending);assert.equal(await V.lookupFile(e.root,path),null);
  await assert.rejects(v.restoreChat(c.id,row),/Trash record changed/);
  assert.equal((await v.purgeTrash('chat',c.id,row)).status,'deleted');assert(!ledger.chats[c.id]);assert(await V.lookupFile(e.root,otherPath));
  const report=await V.inspectTransactions(e.root,e.account);assert(report.transactions.some(x=>x.kind==='purge_chat'&&x.phase==='committed'));
 }finally{await release();}
 const l=createLibraryEnvironment(),key=l.account+'|library:'+fid(1);
 l.rootRows=[l.node(1,'test.txt')];l.blobs.set(fid(1),new TextEncoder().encode('abc'));
 await l.start(true);assert.equal((await l.drainLib()).job.status,'complete');await l.L.submitArchive({accountId:l.account,ids:['file:'+fid(1)],tabId:1});assert.equal((await l.drainLib()).report.results[0].status,'saved');
 l.rootRows=[];for(let i=0;i<3;i++){l.advance(6*60_000);l.reload();await l.drainLib();}
 const g=await l.guardedStore();try{
  const r=g.v.index.sources[key];assert(r.deleted_at);const trash=r.path;
  assert.equal((await g.v.purgeTrash('file',key,r)).status,'deleted');assert(!g.v.index.sources[key]);assert.equal(await l.box.ChatArchiveVault.lookupFile(l.root,trash),null);
  const inv=JSON.parse(await l.read(g.prefix+'/_Library/_inventory.json'));assert(inv.catalog.items.find(x=>x.file_id===fid(1)).local_purged);
 }finally{await g.release();}
 l.rootRows=[l.node(1,'test.txt')];l.advance(6*60_000);l.reload();const r=await l.drainLib();assert(!r.catalog.items.find(x=>x.file_id===fid(1)).local_purged,'provider reappearance restores inventory visibility');
 console.log('PASS: guarded chat/file purge, stale/edited copies refused, interrupted removal retried, unrelated chat retained, Library reappearance');
})().catch(e=>{console.error(e);process.exitCode=1;});
