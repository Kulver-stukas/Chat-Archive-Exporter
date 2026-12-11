'use strict';
const assert=require('node:assert/strict'),{createEnvironment}=require('./manual-fixtures');
const account=e=>e.account;
const details=a=>({workspaceId:a,operation:'manual_export',jobId:'qa-0022-receipt-roundtrip'});
const reorder=row=>row&&Object.fromEntries(Object.keys(row).sort().map(key=>[key,row[key]]));
async function acquire(e,provider,a){
 const V=e.box.CAEProviderJobProfiles[provider].writer(),token=await V.acquireLock(true,{rootHandle:e.root,workspaceId:a});assert(token);
 try{const release=await V.acquireVaultGuard(e.root,token,details(a));return {V,token,release:async()=>{try{await release();}finally{await token();}}};}
 catch(error){await token();throw error;}
}
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const e=createEnvironment({sessionRecovery:true}),a=provider==='chatgpt'?account(e):'11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222';
  // Chrome storage values are dictionaries, not ordered JSON strings.
  // Prove the test exercises a changed serialization, not the identity mock.
  let reordered=false;e.sessionRead=row=>{const result=reorder(row);if(row&&JSON.stringify(row)!==JSON.stringify(result))reordered=true;return result;};
  let h=await acquire(e,provider,a);assert(reordered);const V=h.V;
  const dir=(await V.parentDirectory(e.root,V.CLAIM_DIR+'/'+a+'/placeholder',true)).dir;
  assert.equal(dir.children.size,1);const old=Object.values(e.session)[0];assert.equal(old.phase,'active');
  // Drop the local lock like a stopped worker, retain its session receipt.
  await h.token();e.reload();h=await acquire(e,provider,a);assert.equal(dir.children.size,1);assert.notEqual(Object.values(e.session)[0].name,old.name);
  await h.release();assert.equal(dir.children.size,0);assert.equal(Object.keys(e.session).length,0);
 }
 for(const mutate of [r=>({...r,raw:r.raw+' '}),r=>({...r,phase:'active'}),r=>({...r,registration:undefined}),r=>{delete r.generation;return r;},r=>({...r,unexpected:true}),r=>null]){
  const e=createEnvironment({sessionRecovery:true});e.sessionRead=row=>row?mutate(row):row;
  await assert.rejects(acquire(e,'chatgpt',e.account),{code:'VAULT_GUARD_UNAVAILABLE'});
  const V=e.box.ChatArchiveVault,dir=(await V.parentDirectory(e.root,V.CLAIM_DIR+'/'+e.account+'/placeholder',true)).dir;
  assert.equal(dir.children.size,0,'unconfirmed receipt must not publish a writer claim');assert.equal(Object.keys(e.session).length,0);
 }
 console.log('PASS unordered storage.session receipt, both adapters, same-session recovery and strict rejection of missing/changed/extra receipt fields');
})().catch(e=>{console.error(e);process.exitCode=1;});
