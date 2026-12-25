'use strict';
const assert=require('node:assert/strict');
const {Dir}=require('./standalone-fsa');
require('../lib/hash');
require('../lib/writer-coordinator');
require('../lib/archive-job-runtime');
require('../lib/archive-storage-port');
require('../contracts/artifact-observation');
require('../lib/csd-artifact');
require('../lib/readable-vault');
const F=require('../lib/vault-v3-fsa');
require('../lib/readable-vault-fsa');
require('../lib/vault-v3-runtime');
const {captureArchive}=require('./readable-vault-fixtures');
(async()=>{
 const {createWriter}=await import('../standalone/storage/writer.mjs');
 for(const providerId of ['chatgpt','claude']){
  const record=captureArchive(providerId,{browserScope:true}),id=record.artifact.identity;
  const dir=new Dir(),writer=createWriter({providerId,validAccount:a=>a===id.workspaceId});
  const ac={dir,writer,development:true,check:async()=>{}};
  const rt=globalThis.CAEVaultV3Runtime.create();
  assert.equal(require.cache[require.resolve('../lib/vault')],undefined);
  await F.initialize(ac,id);
  const port=await rt.bind(id,ac),saved=await port.publish(record);
  assert.equal(saved.status,'saved');
  assert.equal((await port.read(id)).revision,saved.revision);
  await assert.rejects(rt.bind({...id,workspaceId:'foreign'},ac));
  const legacy=new Dir(),meta=await legacy.getDirectoryHandle('.cae',{create:true});
  await meta.getFileHandle('vault.json',{create:true});
  await assert.rejects(F.initialize({...ac,dir:legacy},id));
  assert.deepEqual([...meta.children.keys()],['vault.json']);
  assert.equal(require.cache[require.resolve('../lib/vault')],undefined);
  console.log('PASS independent writer',providerId);
 }
})().catch(e=>{console.error(e);process.exitCode=1});
