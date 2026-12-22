'use strict';
const assert=require('node:assert/strict'),access=require('../lib/vault-access');
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const root={};let grants=0;
  const writer={hasPermission:async(d,write)=>{if(write)grants++;return true;},restoreWorkspaceDirectory:async()=>root,
   verifySameDirectory:async(a,b)=>{if(a!==b)throw Error('Different Vault');}};
  global.CAEProviderJobProfiles={[provider]:{descriptor:{id:provider},storage:()=>({validAccount:x=>x==='known'}),writer:()=>writer}};
  await access.verifyBound(provider,'known',root);
  await access.verifyBound(provider,'known',root,false);
  assert.equal(grants,1);
  await assert.rejects(access.verifyBound(provider,'unknown',root));assert.equal(grants,1);
  await assert.rejects(access.verifyBound(provider,'known',{}),/Different Vault/);
 }
 console.log('PASS provider binding and read-only lookup');
})().catch(e=>{console.error(e);process.exitCode=1;});
