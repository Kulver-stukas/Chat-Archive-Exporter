'use strict';
const assert=require('node:assert/strict');
const {workingAccess}=require('../lib/vault-access.js');
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const scopes=new Map();
  let prompts=0;
  const dir=(id,state)=>({name:'Vault',id,state,
   async isSameEntry(b){return b.id===id;},
   async queryPermission(q){assert.equal(q.mode,'readwrite');return this.state;},
   requestPermission(q){assert.equal(q.mode,'readwrite');prompts++;return Promise.resolve(this.state);}
  });
  const store={workingFolders(p,a){return scopes.get(p+'/'+a);},restoreDirectory(){assert.fail('v2 fallback');}};
  const access=workingAccess(store,provider);
  const a=dir(1,'granted'),b=dir(1,'prompt'),pin={dir:a,rootId:'w'};
  scopes.set(provider+'/one',{dir:b,rootId:'w'});
  assert.equal((await access.inspect('two',a)).candidate,null);
  assert.equal((await access.inspect('one',a)).permission.state,'prompt');
  await assert.rejects(access.verify('one',pin),{code:'VAULT_PERMISSION_REQUIRED'});
  b.state='denied';
  await assert.rejects(access.verify('one',pin),{code:'VAULT_PERMISSION_REQUIRED'});
  assert.equal(prompts,0);
  await assert.rejects(access.grant(b),{code:'VAULT_PERMISSION_REQUIRED'});
  b.state='granted';
  const result=access.grant(b);assert.equal(prompts,2);assert.equal(await result,true);
  assert.equal((await access.inspect('one',a)).dir,a);
  await access.verify('one',pin);
  for(const other of [{dir:dir(2,'granted'),rootId:'w'},{dir:b,rootId:'other'},null]){
   scopes.set(provider+'/one',other);
   await assert.rejects(access.verify('one',pin),{code:'VAULT_STALE'});
  }
  assert.equal(await access.sameDir({isSameEntry(){throw Error();}},a),false);
  assert.equal(prompts,2);
 }
 console.log('PASS v3 scoped access, passive permissions, grant, stale and different roots');
})().catch(e=>{console.error(e);process.exitCode=1;});
