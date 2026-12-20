'use strict';
const assert=require('node:assert/strict');
const {needsBackgroundRepair}=require('../lib/vault-access');
const {closeOptions}=require('../ui/navigation');
require('../lib/archive-job-runtime');
const {create}=require('../lib/archive-jobs');

(async()=>{
 const failure={lastCode:'VAULT_PERMISSION_REQUIRED',access:{worker:'prompt'}};
 const paused={...failure,status:'paused',enabled:false};
 assert.equal(needsBackgroundRepair(paused),false);
 assert.equal(needsBackgroundRepair({...paused,enabled:true}),true);
 assert.equal(needsBackgroundRepair(paused,{...failure,status:'completed'}),false);
 assert.equal(needsBackgroundRepair(paused,{...failure,status:'waiting'}),true);
 assert.equal(needsBackgroundRepair(paused,null,{enabled:true,job:failure}),true);
 assert.equal(needsBackgroundRepair(paused,null,{enabled:false,job:failure}),false);
 const closed=[];
 await closeOptions({getCurrent:async()=>({id:19}),remove:async id=>closed.push(id)},()=>assert.fail());
 await closeOptions({},()=>closed.push('fallback'));
 assert.deepEqual(closed,[19,'fallback']);
 const profile={validAccount:a=>a==='test'};
 global.ChatArchiveStorageProfile=profile;global.CAEProviderStorageProfiles={claude:{profile}};
 const registry={legacy:{id:'chatgpt'},get:id=>({id})};
 for(const provider of ['chatgpt','claude']){
  let current={...paused,enrollment:'tracked',vaultRelation:{state:'current'},...(provider==='chatgpt'?{startedAt:'yesterday',pausedSources:true,scope:'active'}:{since:42})};
  const calls=[];
  const background={command:async(p,a,o)=>{
   assert.equal(p,provider);
   if(a==='inspect')return current;
   assert.equal(a,'enable');calls.push(o);return {enabled:true};
  },port:()=>({}),alarm:async()=>{}};
  const jobs=create({registry,background});
  const unpause=()=>jobs.command('monitor','unpause',{provider,account:'test',tabId:2,enrollment:'all',scope:'workspace',sources:false});
  assert((await unpause()).enabled);
  assert.equal(calls.length,1);assert.equal(calls[0].enrollment,'tracked');
  assert.equal(calls[0].scope,provider==='chatgpt'?'active':'workspace');
  assert.equal(calls[0].sources,provider==='chatgpt');assert(calls[0].requireBoundVault);
  current.enabled=true;await unpause();current.enabled=false;
  for(const state of ['unknown','unbound','parked']){
   current.vaultRelation.state=state;
   await assert.rejects(unpause(),e=>e.code==='VAULT_STALE');
  }
  assert.equal(calls.length,1);
 }
 console.log('PASS QA-0041 controls: tab-local Back, active access failures and scoped unpause');
})().catch(e=>{console.error(e);process.exitCode=1;});
