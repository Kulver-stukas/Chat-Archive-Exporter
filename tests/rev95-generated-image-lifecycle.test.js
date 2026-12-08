'use strict';
const assert=require('node:assert/strict');
const {createLibraryEnvironment,fid}=require('./library-job-fixtures');
(async()=>{
 const e=createLibraryEnvironment(),f=fid(1),key=e.account+'|library:'+f;
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4m0AAAAASUVORK5CYII=','base64');
 const image=e.image(1),unknown={...image,file_id:null};
 e.rootRows=[e.node(1,'generated.png',{mime_type:'image/png',file_size_bytes:png.length})];e.gallery=[unknown,image];e.blobs.set(f,png);e.assetMime[f]='image/png';
 await e.start(true);let r=await e.drainLib();assert.equal(r.job.status,'complete');
 assert.equal(r.catalog.items.length,1,'positive gallery observation not lost after a gallery-only row');assert.equal(r.catalog.items[0].file_id,f);
 await e.L.submitArchive({accountId:e.account,ids:['file:'+f],tabId:1});
 r=await e.drainLib();assert.equal(r.report.results[0].status,'saved',JSON.stringify(r.report.results[0]));const path=r.report.results[0].local_path;
 const get=async()=>(await e.box.ChatArchiveVault.readIndex(e.root,e.prefix,e.account)).sources[key];
 async function poll(){e.advance(6*60_000);e.reload();const v=await e.drainLib();assert.equal(v.job.status,'complete',JSON.stringify(v.job));return v;}
 e.rootRows=[];e.gallery=[unknown];
 for(let i=0;i<4;i++){r=await poll();assert.equal((await get()).path,path,'unresolved live gallery cannot establish absence');}
 assert(r.events.some(x=>x.text.includes('1 uncertain gallery holds')));
 // A known Project placement independently protects the original.
 e.gallery=[];e.projectRefs=[e.ref(1)];for(let i=0;i<3;i++){await poll();assert.equal((await get()).path,path);}
 e.projectRefs=[];await poll();assert.equal((await get()).path,path);
 e.invalidInventory=true;r=await poll();assert.equal((await get()).path,path);assert(r.events.some(x=>x.text.includes('Resource lifecycle deferred:')));
 e.invalidInventory=false;await poll();assert.equal((await get()).path,path);
 r=await poll();let row=await get();assert(row.path.includes('/Deleted/Files/'));assert.equal(row.original_path,path);assert.equal(await e.box.ChatArchiveVault.lookupFile(e.root,path),null);
 assert(r.catalog.items.find(x=>x.file_id===f).local_trash);
 e.gallery=[unknown];await poll();assert((await get()).deleted_at,'unresolved gallery never restores a trashed file');
 e.gallery=[image];r=await poll();row=await get();assert.equal(row.path,path);assert(!row.deleted_at);assert.equal((await e.box.ChatArchiveVault.lookupFile(e.root,path)).handle.bytes.length,png.length);
 console.log('PASS: generated-image gallery lifecycle, unresolved-ID hold, shared Project reference, partial scan, three complete absences and positive reappearance');
})().catch(e=>{console.error(e);process.exitCode=1;});
