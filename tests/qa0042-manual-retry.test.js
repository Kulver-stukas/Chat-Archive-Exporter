'use strict';
const assert=require('node:assert/strict');
require('../contracts/provider');
require('../lib/archive-job-runtime');
const {create}=require('../lib/archive-jobs');
(async()=>{
 const provider='claude',account='test-workspace',jobId='qa0042-existing';
 const registry={legacy:{id:'chatgpt'},get:id=>({id,operations:['observeConversation']})};
 const job={provider,account,id:jobId,destination:'vault',dialogue_backend:'vault-v3-fsa',status:'storage_error'};
 const calls=[];
 const host=create({registry,background:{},store:{get:async id=>id===jobId?job:null},
  manual:{retry:async(...args)=>calls.push(args),cancel:async(...args)=>calls.push(args)}});
 const call=(action,o={})=>host.command('export',action,{provider,account,jobId,...o});
 await call('retry');await call('cancel');
 assert.deepEqual(calls,[[jobId,provider,account],[jobId,provider,account]]);
 for(const o of [{provider:'chatgpt'},{account:'other'},{jobId:'missing'}])await assert.rejects(call('retry',o),/scope/);
 job.dialogue_backend='vault-v2';await assert.rejects(call('retry'),/scope/);
 assert.equal(calls.length,2);
 console.log('PASS scoped retry and pause for accepted Working Vault jobs');
})().catch(e=>{console.error(e);process.exitCode=1;});
