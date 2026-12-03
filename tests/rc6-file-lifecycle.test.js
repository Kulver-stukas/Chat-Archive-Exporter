'use strict';
const assert=require('node:assert/strict');
const {createLibraryEnvironment,fid}=require('./library-job-fixtures');
(async()=>{
 const e=createLibraryEnvironment(),key=e.account+'|library:'+fid(1),V=e.box.ChatArchiveVault;
 e.rootRows=[e.node(1,'test.txt')];e.blobs.set(fid(1),new TextEncoder().encode('abc'));
 await e.start(true);assert.equal((await e.drainLib()).job.status,'complete');
 await e.L.submitArchive({accountId:e.account,ids:['file:'+fid(1)],tabId:1});
 const result=await e.drainLib();assert.equal(result.report.results[0].status,'saved');
 const path=result.report.results[0].local_path;
 const get=async()=>(await e.box.ChatArchiveVault.readIndex(e.root,e.prefix,e.account)).sources[key];
 async function poll(){e.advance(6*60_000);e.reload();const r=await e.drainLib();assert.equal(r.job.status,'complete',JSON.stringify(r.job));return r;}
 e.rootRows=[];await poll();assert.equal((await get()).path,path);
 e.invalidInventory=true;await poll();assert.equal((await get()).path,path);e.invalidInventory=false;
 await poll();assert.equal((await get()).path,path);
 let r=await poll(),row=await get();assert(row.path.includes('/Deleted/Files/'));assert.equal(row.original_path,path);assert.equal(await e.read(row.path),'abc');assert.equal(await V.lookupFile(e.root,path),null);assert(r.catalog.items.find(x=>x.file_id===fid(1)).local_trash);
 const trash=row.path,g=await e.guardedStore();try{assert.equal((await g.v.restoreSource(key,row)).status,'saved');}finally{await g.release();}
 row=await get();assert.equal(row.path,path);assert(row.local_restore_at);assert.equal(await V.lookupFile(e.root,trash),null);
 for(let i=0;i<3;i++)await poll();assert.equal((await get()).path,path);
 e.rootRows=[e.node(1,'test.txt')];await poll();assert(!(await get()).local_restore_at);
 e.rootRows=[];e.projectRefs=[e.ref(1)];for(let i=0;i<3;i++)await poll();assert.equal((await get()).path,path,'live Project Source protects file');
 e.projectRefs=[];for(let i=0;i<3;i++)await poll();assert((await get()).deleted_at);
 e.rootRows=[e.node(1,'test.txt')];r=await poll();assert.equal((await get()).path,path);assert(!(await get()).deleted_at);assert.equal(await e.read(path),'abc');assert(!r.catalog.items.find(x=>x.file_id===fid(1)).local_trash);
 console.log('PASS: Library complete inventories, partial scan, local restore hold, Project reference protection and provider reappearance');
})().catch(e=>{console.error(e);process.exitCode=1;});
