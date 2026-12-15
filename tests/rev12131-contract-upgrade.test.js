'use strict';
const assert=require('node:assert/strict');
const {createEnvironment}=require('./manual-fixtures');
(async()=>{
 const e=createEnvironment(),item=e.chat(1),V=e.box.ChatArchiveVault;
 const required=e.box.ChatArchiveProviders.legacy.dialogueCaptureRevision;
 const c={...item,projectName:item.project,archived:false,archiveStateKnown:true,projectMembershipKnown:true,branchNode:'fixture-answer',messages:[{id:'fixture-question',role:'user',content:'Prompt'},{id:'fixture-answer',role:'assistant',content:'Response'}],complete:true,completeness:{conversation:true,resources:true,metadata:true},resourceReferencesComplete:true,resourceInventoryComplete:true,resources:[],warnings:[]};
 async function run(n){const o=e.opts('capture-upgrade-'+n,[item]);await e.submit(o);await e.drain();return e.S.get(o.requestId);}
 async function record(){return JSON.parse(await e.read(await e.workspacePath('.cae/chats.json'))).chats[item.id];}
 e.normalizedChats.set(item.id,c);await run(1);const old=await record();assert.equal(old.capture_contract_revision,undefined,'old capture is not certified retroactively');
 e.normalizedChats.set(item.id,{...c,normalizerVersion:required});await run(2);const current=await record();assert.equal(current.updated,old.updated);assert.equal(current.capture_contract_revision,required);assert.notEqual(current.sha256,old.sha256);assert.match(await e.read(current.path),/capture_contract_revision:/);
 const reads=e.calls.filter(x=>x.type==='CAE_GET_CHAT').length;e.reload();await run(3);assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT').length,reads,'current generation unchanged after restart');assert.equal((await record()).sha256,current.sha256);
 const S=require('../contracts/storage-status');const p={requiredCaptureContract:required,indexed:true,currency:'current',integrity:'unverified'};assert.equal(S.chatKey(p),'contract_pending');assert.equal(S.chatKey({...p,captureContractRevision:required}),'contract_current');assert.equal(S.chatKey({...p,captureContractRevision:required,integrity:'missing'}),'file_missing');assert.equal(S.chatKey({...p,captureContractRevision:required,integrity:'modified'}),'local_edit');
 console.log('PASS: same-revision contract upgrade, durable evidence, restart/no-op and truthful independent integrity state');
})().catch(e=>{console.error(e);process.exitCode=1;});
