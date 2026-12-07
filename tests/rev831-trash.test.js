'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createEnvironment}=require('./manual-fixtures');
const {createLibraryEnvironment,fid}=require('./library-job-fixtures');
const boot=e=>{vm.runInContext(fs.readFileSync(__dirname+'/../lib/trash-jobs.js','utf8'),e.box);return e.box.ChatArchiveTrashJobs;};
(async()=>{
 const e=createEnvironment(),c=e.chat(1);await e.submit(e.opts('rev831-local-seed',[c]));await e.drain();const V=e.box.ChatArchiveVault;V.restoreWorkspaceDirectory=async a=>a===e.account?e.root:null;const Q=boot(e);
 const review=await Q.reviewLocal('chatgpt',e.account,c.id),item=review.items[0];assert.equal(item.restored_at,null);
 const req={provider:'chatgpt',account:e.account,prefix:review.prefix,epoch:review.epoch,reviewId:review.reviewId,requestId:'rev831-local-move',action:'move_local',items:[item]};
 await assert.rejects(Q.submitFor(req),/explicit/);
 await assert.rejects(Q.submitFor({...req,confirmed:true,items:[{...item,sha256:'a'.repeat(64)}]}),/selection changed/);
 const accepted=await Q.submitFor({...req,confirmed:true});await Q.tick();assert.equal((await Q.inspect(e.account)).find(x=>x.id===accepted.id).status,'complete');
 const t=await Q.review('chatgpt',e.account);assert.equal(t.items.length,1);assert.equal(t.items[0].deletion_evidence,'user_confirmed');assert.equal(await V.lookupFile(e.root,item.path),null);
 const l=createLibraryEnvironment(),key=l.account+'|library:'+fid(1);
 l.rootRows=[l.node(1,'test.txt')];l.blobs.set(fid(1),new TextEncoder().encode('abc'));await l.start(true);await l.drainLib();await l.L.submitArchive({accountId:l.account,ids:['file:'+fid(1)],tabId:1});assert.equal((await l.drainLib()).report.results[0].status,'saved');
 l.rootRows=[];for(let i=0;i<3;i++){l.advance(6*60_000);l.reload();await l.drainLib();}
 const W=l.box.ChatArchiveVault;W.restoreWorkspaceDirectory=async a=>a===l.account?l.root:null;const jobs=boot(l);
 const tr=await jobs.review('chatgpt',l.account),file=tr.items.find(x=>x.id===key);assert(file);
 const restore={provider:'chatgpt',account:l.account,prefix:tr.prefix,epoch:tr.epoch,reviewId:tr.reviewId,requestId:'rev831-file-restore',action:'restore',items:[file]};
 const j=await jobs.submitFor(restore);
 const duplicate=await jobs.review('chatgpt',l.account);await assert.rejects(jobs.submitFor({...restore,reviewId:duplicate.reviewId,requestId:'rev831-overlap-purge',action:'purge',confirmed:true}),/pending Trash operation/);
 const g=await l.guardedStore();try{assert.equal((await g.v.restoreSource(key,g.v.index.sources[key],true)).status,'saved');}finally{await g.release();}
 await jobs.tick();const done=(await jobs.inspect(l.account)).find(x=>x.id===j.id);assert.equal(done.status,'complete');assert.equal(done.skipped,1);assert.equal(done.saved,0);assert.equal(done.failed,0);assert.match(done.message,/already restored/);assert.equal(await W.lookupFile(l.root,file.path),null);assert(await W.lookupFile(l.root,file.original_path));
 console.log('PASS: explicit local-only chat move, pending overlap refusal and real resource already-restored verification');
})().catch(e=>{console.error(e);process.exitCode=1;});
