'use strict';
const {assert,newDir,mutate,writer,fixtures}=require('./fsa-v3-fixture');
const uuid=()=>crypto.randomUUID();
(async()=>{
 const get=chrome.storage.local.get;
 chrome.storage.local.get=async k=>{
  const row=await get(k);
  if(k.startsWith('cae.v3-claim.')&&row[k])row[k]=Object.fromEntries(Object.entries(row[k]).reverse());
  return row;
 };
 for(const provider of ['chatgpt','claude']){
  const storage=writer(provider).storage,dir=newDir(),physical=uuid(),logical=uuid();
  const workspaceId=fixtures.captureArchive(provider,{browserScope:true}).artifact.identity.workspaceId;
  const create=()=>global.CAEWriterCoordinator.create({storage,registrationClaimDir:'x',rootIdentity:async()=>physical,
   isMissing:e=>e.name==='NotFoundError',deadline:x=>x,assertAllowed(){},localAccountKey:x=>x,
   async parentDirectory(dir,path,create){
    for(const n of path.split('/').slice(0,-1))dir=await dir.getDirectoryHandle(n,{create});
    return {dir};
   }});
  const acquire=async(c,root=logical,verify=async()=>{})=>{
   const unlock=await c.acquireLock(true,{rootHandle:dir,maintenance:true});
   assert.ok(unlock);
   try{return {unlock,release:await c.acquireMaintenanceGuard(dir,unlock,{workspaceId,artifactRoot:root,verify})};}
   catch(e){await unlock();throw e;}
  };
  for(const empty of [true,false]){
   const a=create(),b=create(),first=await acquire(a);
   const {dir:d,name,raw}=a.currentGuard(first.unlock);
   const file=await d.getFileHandle(name);
   if(empty)mutate(file,'');
   assert.equal(await b.acquireLock(true,{rootHandle:dir,maintenance:true}),null);
   await first.unlock(); // lose the process without releasing disk claim
   const blocked={code:'VAULT_CLAIM_REVIEW'};
   await assert.rejects(acquire(b,uuid()),blocked);
   const extra='writer-'+uuid()+'-'+uuid()+'.lock';
   await d.getFileHandle(extra,{create:true});
   await assert.rejects(acquire(b),blocked);
   await d.removeEntry(extra);
   mutate(file,raw+' ');
   await assert.rejects(acquire(b),blocked);
   mutate(file,empty?'':raw);
   await assert.rejects(acquire(b,logical,async()=>{throw Error('changed root');}),/changed root/);
   assert.ok(d.children.has(name));
   const second=await acquire(b);
   assert.ok(!d.children.has(name));
   await second.release();await second.unlock();
   assert.equal(d.children.size,0);
  }
  console.log('PASS',provider,'exclusive v3 restart with empty and published claims, wrong root, changed bytes, concurrent admission and revalidation');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
