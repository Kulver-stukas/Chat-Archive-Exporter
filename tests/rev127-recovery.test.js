'use strict';
const assert=require('node:assert/strict'),{createEnvironment,Dir}=require('./manual-fixtures');
const details=account=>({workspaceId:account,operation:'manual_export',jobId:'qa-0022-durable'});
const receipt=e=>Object.values(e.session).find(r=>r?.schema==='cae.writer-session-receipt.v1');
const enter=async(e,provider='chatgpt',dir=e.root,account=e.account)=>{const V=e.box.CAEProviderJobProfiles[provider].writer(),lock=await V.acquireLock(true,{rootHandle:dir,workspaceId:account});assert(lock);let release;try{release=await V.acquireVaultGuard(dir,lock,details(account));return {V,lock,release:async()=>{try{await release();}finally{await lock();}}};}catch(e){await lock();throw e;}};
const claimDir=async(V,dir,a)=>(await V.parentDirectory(dir,V.CLAIM_DIR+'/'+a+'/placeholder',true)).dir;
async function interruptedPublication(afterWrite){
 const e=createEnvironment({sessionRecovery:true});let V=e.box.ChatArchiveVault;
 const dir=await claimDir(V,e.root,e.account),original=dir.getFileHandle.bind(dir);let reached;
 const ready=new Promise(r=>{reached=r;});
 dir.getFileHandle=async(name,opts)=>{const h=await original(name,opts);if(opts?.create&&name.startsWith('writer-')){if(afterWrite){const w=await h.createWritable();await w.write(receipt(e).raw);await w.close();}reached();return new Promise(()=>{});}return h;};
 const token=await V.acquireLock(true,{rootHandle:e.root,workspaceId:e.account});assert(token);
 const suspended=V.acquireVaultGuard(e.root,token,details(e.account));void suspended;await ready;
 const r=receipt(e);assert.equal(r.phase,'publishing');assert.equal(dir.children.size,1);
 // Drop the local worker's Web Lock without running finally. Session storage
 // persists; the abandoned promise is never resumed in the simulated worker.
 await token();dir.getFileHandle=original;e.reload();const next=await enter(e);
 assert.notEqual(receipt(e).name,r.name);assert.equal(dir.children.size,1);await next.release();assert.equal(dir.children.size,0);assert(!receipt(e));
}
(async()=>{
 await interruptedPublication(false);await interruptedPublication(true);
 for(const provider of ['chatgpt','claude']){
  const e=createEnvironment({sessionRecovery:true}),a=provider==='chatgpt'?e.account:'11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222';
  let h=await enter(e,provider,e.root,a);const previous=receipt(e);assert.equal(previous.phase,'active');
  const dir=await claimDir(h.V,e.root,a),sentinel=await e.root.getFileHandle('keep.txt',{create:true}),stream=await sentinel.createWritable();await stream.write('do not replace');await stream.close();
  // A live scoped writer cannot be reclaimed; different workspaces may use their own claims.
  assert.equal(await h.V.acquireLock(true,{rootHandle:e.root,workspaceId:a}),null);
  await h.lock();e.reload();h=await enter(e,provider,e.root,a);assert.notEqual(receipt(e).name,previous.name);assert.equal(await(await sentinel.getFile()).text(),'do not replace');await h.release();assert.equal(dir.children.size,0);
 }
 // Permission revocation during release is safe; reconnect in same Chrome session.
 let e=createEnvironment({sessionRecovery:true}),h=await enter(e),dir=await claimDir(h.V,e.root,e.account);const saved=receipt(e),original=dir.getFileHandle.bind(dir);
 dir.getFileHandle=async()=>{throw Object.assign(Error('Permission revoked'),{name:'NotAllowedError'});};
 await assert.rejects(h.release(),{code:'VAULT_PERMISSION_REQUIRED'});assert.equal(receipt(e).name,saved.name);dir.getFileHandle=original;e.reload();h=await enter(e);assert.notEqual(receipt(e).name,saved.name);await h.release();
 // Changed bytes are never taken over. A different physical root and copied installation ID do not qualify.
 e=createEnvironment({sessionRecovery:true});h=await enter(e);const row=receipt(e);dir=await claimDir(h.V,e.root,e.account);const fh=await dir.getFileHandle(row.name),w=await fh.createWritable();await w.write('different bytes');await w.close();await h.lock();e.reload();await assert.rejects(enter(e),{code:'VAULT_BUSY'});assert.equal(await(await fh.getFile()).text(),'different bytes');
 const other=new Dir(e.root.name),otherDir=await claimDir(e.box.ChatArchiveVault,other,e.account);const foreign=await otherDir.getFileHandle(row.name,{create:true});const fw=await foreign.createWritable();await fw.write(row.raw);await fw.close();await assert.rejects(enter(e,'chatgpt',other),{code:'VAULT_BUSY'});
 const clone=createEnvironment({sessionRecovery:true});clone.storage[h.V.INSTALL_KEY]=e.storage[h.V.INSTALL_KEY];await assert.rejects(enter(clone,'chatgpt',e.root),{code:'VAULT_BUSY'});assert.equal(dir.children.size,1);
 // Same installed profile but a full browser restart clears session authority.
 e=createEnvironment({sessionRecovery:true});h=await enter(e);await h.lock();for(const k of Object.keys(e.session))delete e.session[k];e.reload();await assert.rejects(enter(e),{code:'VAULT_BUSY'});
 console.log('PASS same-session writer recovery: before publication, empty/closed claim, active guard, permission loss, changed bytes, physical scope, cloned installation and browser-session boundary');
 // Registration claim publication can also be interrupted. Its receipt
 // survives outer workspace-claim cleanup and is reconciled before retry.
 e=createEnvironment({sessionRecovery:true});h=await enter(e);let reg=(await h.V.parentDirectory(e.root,h.V.CLAIM_DIR+'/$registration/placeholder',true)).dir;
 const regGet=reg.getFileHandle.bind(reg);let inject=true;reg.getFileHandle=async(name,opts)=>{const f=await regGet(name,opts);if(inject&&opts?.create&&name.startsWith('writer-')){inject=false;throw Object.assign(Error('Interrupted registration'),{name:'NotAllowedError'});}return f;};
 let store=await h.V.openStore(e.root,{requireGuard:true,guardToken:h.lock}),path=await h.V.resolveWorkspacePrefix(e.root,'ChatGPT/Test',e.account);
 await assert.rejects(store.useWorkspace(path,e.account),{name:'NotAllowedError'});assert.equal(reg.children.size,1);assert.equal(receipt(e).registration,'publishing');await h.release();assert(receipt(e));reg.getFileHandle=regGet;e.reload();h=await enter(e);assert.equal(reg.children.size,0);store=await h.V.openStore(e.root,{requireGuard:true,guardToken:h.lock});await store.useWorkspace(path,e.account);await h.release();assert(!receipt(e));
 console.log('PASS interrupted registration publication and exact marker reconciliation');
 // Production manual Vault lane: chat committed before metadata permission
 // interruption; original operation resumes without recapturing chat bytes.
 e=createEnvironment({sessionRecovery:true});const job=e.opts('job-metadata-orphan-1234',[e.chat(1)],'vault','current');await e.submit(job);
 const cd=await claimDir(e.box.ChatArchiveVault,e.root,e.account),remove=cd.removeEntry.bind(cd);let lost=false;e.onCall=async(type)=>{if(type==='CAE_CONTEXT'&&!lost){lost=true;e.root.granted=false;cd.removeEntry=async()=>{throw Object.assign(Error('Permission revoked'),{name:'NotAllowedError'});};throw Object.assign(Error('Permission revoked'),{name:'NotAllowedError'});}};
 for(let n=0;n<8&&!lost;n++){await e.C.tick();e.advance(3000);}assert(lost);let pending=await e.S.get(job.requestId);assert.equal(pending.chat_index,1);assert.equal(pending.status,'permission_required');assert(receipt(e));assert.equal(cd.children.size,1);e.reload();e.root.granted=true;cd.removeEntry=remove;await e.C.resume(e.account);pending=await e.drain(20);assert.equal(pending.id,job.requestId);assert.equal(pending.active,false);assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT').length,1);assert.equal(cd.children.size,0);assert(!receipt(e));
 console.log('PASS native manual job recovers metadata-stage permission interruption, same operation and no recapture');
 // Independent accepted jobs: blocked ChatGPT Vault does not prevent Claude ZIP or another ChatGPT workspace.
 e=createEnvironment();const old=e.opts('aa-blocked-job-1234',[e.chat(1)]);await e.submit(old);let j=await e.S.get(old.requestId);j.status='storage_error';j.next_at=Number.MAX_SAFE_INTEGER;await e.S.put(j);
 await assert.rejects(e.submit({...old,requestId:'aa-same-scope-1234'}),/already accepted/);
 const claudeAccount='11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222';
 e.tabProvider='claude';e.scopeAccount=claudeAccount;e.scopeCurrentId=e.chat(2).id;
 const c={...e.opts('zz-claude-zip-1234',[e.chat(2)],'download'),provider:'claude',accountId:claudeAccount};
 await e.submit(c);for(let n=0;n<6;n++){await e.C.tick();e.advance(3000);}assert.equal((await e.C.inspect(claudeAccount,'claude')).active,false);assert.equal((await e.S.get(old.requestId)).status,'storage_error');assert.equal(e.downloads.length,1);
 e.tabProvider='chatgpt';e.scopeAccount='workspace-two';const b={...e.opts('zz-other-workspace-1234',[e.chat(3)],'download'),accountId:e.scopeAccount};await e.submit(b);for(let n=0;n<6;n++){await e.C.tick();e.advance(3000);}assert.equal((await e.C.inspect(e.scopeAccount,'chatgpt')).active,false);assert.equal(e.downloads.length,2);
 // Crash after durable cancel control, before job row acknowledges it.
 await e.S.requestCancel(old.requestId);e.reload();await e.C.tick();assert.equal((await e.S.get(old.requestId)).status,'cancelled');
 // A live local writer lock delays only the owning job, not every queued scope.
 e=createEnvironment();const heldJob=e.opts('job-held-local-lock-1234',[e.chat(1)],'vault','current');await e.submit(heldJob);
 const held=await e.box.ChatArchiveVault.acquireLock(true,{rootHandle:e.root,workspaceId:e.account});assert(held);
 e.tabProvider='claude';e.scopeAccount=claudeAccount;e.scopeCurrentId=e.chat(2).id;
 const otherJob={...e.opts('job-other-lock-scope-1234',[e.chat(2)],'download'),provider:'claude',accountId:claudeAccount};await e.submit(otherJob);
 for(let n=0;n<10;n++){await e.C.tick();e.advance(500);}
 assert.equal((await e.C.inspect(claudeAccount,'claude')).active,false);assert.equal((await e.S.get(heldJob.requestId)).status,'queued');await held();
 console.log('PASS scope admission, scheduler non-starvation (including live local lock) and durable cancelled control');
 // Stop after all members prepared: package completeness is independent of cancellation and delivery.
 e=createEnvironment();e.downloadState='in_progress';const o=e.opts('job-stop-complete-1234',[e.chat(1),e.chat(2)],'download');await e.submit(o);
 const stage=e.S.stage;let stop=false;e.S.stage=async(...args)=>{const r=await stage(...args);if(!stop&&args[1]==='chat:'+e.chat(2).id){stop=true;await e.C.cancel(o.requestId);}return r;};
 for(let n=0;n<8;n++){await e.C.tick();j=await e.S.get(o.requestId);if(j.download_id!=null)break;}
 assert(stop);assert.equal(j.chat_index,2);assert.notEqual(j.download_id,null);
 const report=JSON.parse(await(await e.S.entry(o.requestId,'batch-report')).blob.text());assert.equal(report.prepared,2);assert.equal(report.partial,false);assert.equal(report.delivery_preparation_complete,true);assert.equal(report.cancel_requested_at_preparation,true);
 e.downloads[0].state='complete';await e.C.downloadChanged({id:e.downloads[0].id,state:{current:'complete'}});j=await e.S.get(o.requestId);assert.equal(j.status,'cancelled');assert.equal(j.delivery_outcome,'download_completed');const result=e.box.CAEArchiveJobDiagnostics.results(j);assert.equal(result.cancellation.terminal,true);assert.equal(result.preparation.package_partial,false);assert.equal(result.delivery.outcome,'download_completed');
 console.log('PASS independent cancellation, prepared package and actual delivery receipt');
})().catch(e=>{console.error(e);process.exitCode=1;});
