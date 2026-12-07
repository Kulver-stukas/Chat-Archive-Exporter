'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),I=require('../lib/trash-index');
const {createEnvironment}=require('./manual-fixtures');
(async()=>{const e=createEnvironment(),c=e.chat(1);await e.submit(e.opts('common-trash-index-seed',[c]));await e.drain();const V=e.box.ChatArchiveVault;V.restoreWorkspaceDirectory=async a=>a===e.account?e.root:null;
 const g=await e.guardedStore();try{const l=await g.v.useWorkspace(g.prefix,e.account);await g.v.trashChat(c.id,l.chats[c.id],{at:'2026-12-03T10:00:00Z',evidence:'provider_flag'});}finally{await g.release();}
 const a=await e.box.CAELocalTrashIndex.read(V,V.storage,e.root,e.account);assert.equal(a.items.length,1);assert.equal(a.items[0].kind,'chat');assert.equal(a.items[0].deletion_evidence,'provider_flag');
 vm.runInContext(fs.readFileSync(__dirname+'/../lib/trash-jobs.js','utf8'),e.box);const Q=e.box.ChatArchiveTrashJobs,host=e.box.CAEArchiveJobs.create({registry:e.box.ChatArchiveProviders,background:{},trash:Q,store:e.S});const review=await host.command('trash','review',{provider:'chatgpt',account:e.account});assert.equal(review.epoch,a.epoch);assert.equal(I.token(review.items[0]),I.token(a.items[0]));
 const x={provider:'chatgpt',account:e.account,prefix:review.prefix,epoch:review.epoch,reviewId:review.reviewId,requestId:'common-trash-review-restore',action:'restore',items:review.items};
 await assert.rejects(host.command('trash','inspect',{provider:'unknown',account:e.account}),/scope/);const j=await host.command('trash','submit',x);await Q.tick();assert.equal((await Q.inspect(e.account)).find(v=>v.id===j.id).status,'complete');
 assert.equal((await Q.review('chatgpt',e.account)).items.length,0);
 for(const provider of ['chatgpt','claude']){
  const p=provider==='chatgpt'?'ChatGPT/Workspace_Fixture':'Claude/Workspace_Fixture',account='fixture',profile={validAccount:a=>a===account,validPrefix:x=>x===p,workspaceSchema:'cae.chats.v2'},w={validPath:x=>typeof x==='string'&&x.startsWith(p+'/')&&!x.includes('..')},date='2026-12-06T00:00:00Z',id='chat-one',file=account+'|library:example';
  const l={schema:'cae.chats.v2',account_id:account,chats:{[id]:{conversation_id:id,title:'Test chat',path:p+'/Deleted/Chats/_Unassigned/chat.md',sha256:'a'.repeat(64),bytes:10,deleted_observed_at:date,deletion_evidence:'provider_flag'}}},resources={sources:{[file]:{name:'Test file',path:p+'/Deleted/Files/_Library/file.txt',original_path:p+'/_Library/file.txt',bytes:3,sha256:'b'.repeat(64),deleted_at:date,purge_pending:true},'other|library:example':{path:p+'/Deleted/Files/_Library/other.txt',deleted_at:date}}};
  const r=I.project(w,profile,account,p,l,resources);assert.equal(r.items.length,2);assert.equal(r.invalid,1);assert(r.items.find(x=>x.kind==='file').purge_pending);assert.equal(I.evidence(r.items[0]).title,undefined);
 }
 console.log('PASS: common scoped chat/file projection, exact worker review admission, restore, invalid foreign record exclusion and interrupted purge evidence');
})().catch(e=>{console.error(e);process.exitCode=1;});
