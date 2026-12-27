'use strict';
const assert=require('node:assert/strict'),{createEnvironment}=require('./manual-fixtures');
(async()=>{
 const e=createEnvironment();let V=e.box.ChatArchiveVault;const setting=V.TRACE_SETTING;
 const a=await e.guardedStore();assert(!(JSON.parse((await V.inspectWriterClaims(e.root))[0].raw).diagnostics));await a.release();
 e.storage[setting]=true;const off=await e.guardedStore();assert(!JSON.parse((await V.inspectWriterClaims(e.root))[0].raw).diagnostics);await off.release();e.storage['cae.tools.developerMode.v1']=true;
 const lock=await V.acquireLock(true),release=await V.acquireVaultGuard(e.root,lock,{workspaceId:e.account,operation:'background_update',trigger:'foreground',queued:7});
 const row=(await V.inspectWriterClaims(e.root))[0],meta=JSON.parse(row.raw);assert.equal(meta.diagnostics.source,'lib/sync.js:runWorkspace');assert.equal(meta.diagnostics.trigger,'foreground');
 await V.writerStage('task_begin',{task:'chats'});assert.equal((await V.inspectWriterClaims(e.root))[0].raw,row.raw,'claim remains immutable');
 const dir=(await V.parentDirectory(e.root,V.CLAIM_DIR+'/'+e.account+'/placeholder')).dir,remove=dir.removeEntry.bind(dir);let fail=true;
 dir.removeEntry=async n=>{if(fail){fail=false;throw Object.assign(Error('private diagnostic payload'),{name:'NotReadableError',code:'TEST_RELEASE'});}return remove(n);};
 await release();await lock();assert.equal((await V.inspectWriterClaims(e.root)).length,0);
 e.reload();V=e.box.ChatArchiveVault;const d=await V.writerDiagnostics(e.root,e.account);const t=d.history.find(x=>x.operation_id===meta.operation_id);assert(t);assert(t.events.some(x=>x.stage==='release_failed'&&x.error_name==='NotReadableError'&&x.error_code==='TEST_RELEASE'));assert(t.events.some(x=>x.stage==='released'));assert(!JSON.stringify(d).includes('private diagnostic payload'));
 const l2=await V.acquireLock(true);await V.acquireVaultGuard(e.root,l2,{workspaceId:e.account,operation:'background_update'});const old=(await V.inspectWriterClaims(e.root))[0];await l2();e.reload();V=e.box.ChatArchiveVault;e.advance(3600000);
 const l3=await V.acquireLock(true);await assert.rejects(V.acquireVaultGuard(e.root,l3,{workspaceId:e.account,operation:'background_update'}),e=>e.code==='VAULT_BUSY'&&e.claimReview===true);await l3();assert.equal((await V.inspectWriterClaims(e.root))[0].raw,old.raw);
 assert.equal(await V.clearWriterClaims(e.root,await V.inspectWriterClaims(e.root),true),1);
 console.log('PASS: opt-in immutable provenance, correlated history across restart, release retry/error, persistent claim review without stealing');
})().catch(e=>{console.error(e);process.exitCode=1;});
