'use strict';
const assert=require('node:assert/strict'),{createEnvironment}=require('./manual-fixtures'),U=require('../ui/state');
(async()=>{
  const row={id:'fixture',localOnly:true},restored={id:'restored',locallyRestored:true};
  for(const c of [row,restored]){
    assert.equal(U.chatDelivery(c,{vault:true,localAvailable:true}),null);
    assert.equal(U.chatDelivery(c,{format:'html',localAvailable:true}),null);
    assert.equal(U.chatDelivery(c,{format:'json',localAvailable:true}),null);
    assert.equal(U.chatDelivery(c,{localAvailable:false}),null);
    assert.equal(U.chatDelivery(c,{localAvailable:true}),'local');
  }
  assert.equal(U.chatDelivery({id:'live'},{vault:true}),'provider');
  assert.equal(U.chatDelivery({...restored,providerVerified:true},{vault:true}),'provider');
  assert.equal(U.chatDelivery({...restored,providerVerified:true,localOnly:true},{vault:true}),null);
  assert.equal(U.chatDelivery({...row,deleted:true},{localAvailable:true}),null);
  for(const c of [row,restored]){
    assert(U.canDownloadSavedMarkdown(c,true));
    assert(!U.canDownloadSavedMarkdown(c,false));
    assert(!U.canDownloadSavedMarkdown({...c,purge_pending:true},true));
    assert(!U.canDownloadSavedMarkdown({...c,deleted:true},true));
    assert.equal(U.chatDelivery(c,{vault:true,format:'html',localAvailable:true}),null);
    assert.match(U.localArchiveNote(c,{vault:true,format:'html',localAvailable:true}),/available separately/);
  }
  assert(!U.canDownloadSavedMarkdown({id:'live'},true));
  const e=createEnvironment(),item=e.chat(1);
  await e.box.ChatArchiveVault.rememberWorkspaceDirectory(e.account,e.root);
  await e.submit(e.opts('job-local-seed-12345',[item]));
  assert.match((await e.drain()).status,/^completed/);
  const V=e.box.ChatArchiveVault,reg=await V.registeredWorkspace(e.root,e.account);
  const rec=(await V.readWorkspaceIndex(e.root,reg.prefix,e.account)).chats[item.id];
  const before=await e.read(rec.path),report=await V.inspectTransactions(e.root,e.account);
  const local=await V.readArchivedChat(e.root,e.account,item.id);
  assert.equal(await local.blob.text(),before);assert.equal(local.report.sha256,rec.sha256);
  assert.equal(local.report.originals_included,false);
  await assert.rejects(V.readArchivedChat(e.root,'different-workspace',item.id),/registered Vault/);
  await assert.rejects(V.readArchivedChat(e.root,e.account,e.chat(9).id),/eligible canonical/);
  await assert.rejects(e.submit(e.opts('job-local-invalid-12345',[{...item,localArchive:true}],'vault')),/Markdown ZIP/);
  e.calls.length=0;e.downloadState='in_progress';
  const job=e.opts('job-local-zip-12345',[{...item,localArchive:true},e.chat(2)],'download');
  await e.submit(job);assert.equal((await e.drain()).status,'download_pending');
  const entries=await e.S.entries(job.requestId),md=entries.find(x=>x.entryId==='chat:'+item.id);
  assert.equal(await md.blob.text(),before);
  assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT'&&x.chat.id===item.id).length,0);
  assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT'&&x.chat.id===e.chat(2).id).length,1);
  const receipt=JSON.parse(await entries.find(x=>x.entryId==='selection-report:'+item.id).blob.text());
  assert.equal(receipt.source,'vault_markdown');assert.equal(receipt.originals_included,false);
  assert.equal((await V.inspectTransactions(e.root,e.account)).counts.committed,report.counts.committed);
  assert.equal(await e.read(rec.path),before);
  e.downloads[0].state='complete';await e.C.downloadChanged({id:e.downloads[0].id,state:{current:'complete'}});
  // Protected local restore must remain independently downloadable, without
  // authorizing provider mutation or a second Vault write.
  const g=await e.guardedStore();let restoredRow;
  try{
    await g.v.trashChat(item.id,rec,{at:'2026-12-03T10:00:00Z',evidence:'user_confirmed'});
    const deleted=(await V.readWorkspaceIndex(e.root,g.prefix,e.account)).chats[item.id];
    await assert.rejects(V.readArchivedChat(e.root,e.account,item.id),/eligible canonical/);
    await g.v.restoreChat(item.id,deleted);
    restoredRow=(await V.readWorkspaceIndex(e.root,g.prefix,e.account)).chats[item.id];
  }finally{await g.release();}
  const restoredBytes=await e.read(restoredRow.path),restoredCount=(await V.inspectTransactions(e.root,e.account)).counts.committed;
  const restoredLocal=await V.readArchivedChat(e.root,e.account,item.id);
  assert(restoredLocal.report.local_restore);assert.equal(await restoredLocal.blob.text(),restoredBytes);
  e.calls.length=0;const restoreJob=e.opts('job-restored-local-12345',[{...item,localArchive:true}],'download');
  await e.submit(restoreJob);assert.equal((await e.drain()).status,'download_pending');
  const restoredEntries=await e.S.entries(restoreJob.requestId);
  assert.equal(await restoredEntries.find(x=>x.entryId==='chat:'+item.id).blob.text(),restoredBytes);
  assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT').length,0);
  assert.equal((await V.inspectTransactions(e.root,e.account)).counts.committed,restoredCount);
  // Same-size corruption cannot be silently exported as verified.
  const loc=await V.lookupFile(e.root,rec.path),w=await loc.handle.createWritable();
  await w.write(restoredBytes.replace('Prompt','Xrompt'));await w.close();
  await assert.rejects(V.readArchivedChat(e.root,e.account,item.id),/differs from the indexed bytes/);
  console.log('PASS: destination-specific eligibility, exact local read, workspace isolation, mixed ZIP, no provider body fetch or Vault writes, local edit rejection');
})().catch(e=>{console.error(e);process.exitCode=1;});
