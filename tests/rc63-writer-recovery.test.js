'use strict';
const assert=require('node:assert/strict');
const {createLibraryEnvironment,fid}=require('./library-job-fixtures');
(async()=>{
 const e=createLibraryEnvironment(),key=e.account+'|library:'+fid(1),V=e.box.ChatArchiveVault;
 e.rootRows=[e.node(1,'test.txt')];e.blobs.set(fid(1),new TextEncoder().encode('abc'));
 await e.start(true);assert.equal((await e.drainLib()).job.status,'complete');
 await e.L.submitArchive({accountId:e.account,ids:['file:'+fid(1)],tabId:1});
 const result=await e.drainLib(),path=result.report.results[0].local_path;
 const target=e.prefix+'/Deleted/Files/'+path.slice(e.prefix.length+1);
 const get=async()=>(await V.readIndex(e.root,e.prefix,e.account)).sources[key];
 const g=await e.guardedStore(),old=await get(),obs={complete:true,observations:3,at:new Date().toISOString()};
 try{
   let dir=e.root;for(const part of target.split('/').slice(0,-1))dir=await dir.getDirectoryHandle(part,{create:true});
   const name=target.split('/').at(-1),foreign=await dir.getFileHandle(name,{create:true});
   assert.equal((await g.v.quarantineSource(key,old,obs)).status,'conflict','unknown empty file is not ours');
   await dir.removeEntry(name);
   const lookup=dir.getFileHandle.bind(dir);let interrupted=false;
   dir.getFileHandle=async(n,o)=>{const h=await lookup(n,o);if(n===name&&o?.create&&!interrupted){interrupted=true;const original=h.createWritable.bind(h);h.createWritable=async()=>{h.createWritable=original;throw Error('injected open failure');};}return h;};
   await assert.rejects(g.v.quarantineSource(key,old,obs),/injected open failure/);
   assert.equal(await e.read(path),'abc');assert.equal(await e.read(target),'');assert.equal((await get()).path,path);
   const report=await V.inspectTransactions(e.root,e.account),tx=report.transactions.find(x=>x.path===target&&x.phase==='prepared');assert(tx);
   const h=await dir.getFileHandle(name),w=await h.createWritable();await w.write('foreign');await w.close();
   assert.equal((await g.v.quarantineSource(key,old,obs)).status,'conflict','nonempty foreign bytes preserved even with receipt');
   assert.equal(await e.read(target),'foreign');assert.equal(await e.read(path),'abc');
   const empty=await h.createWritable();await empty.close();
   const recovered=await g.v.quarantineSource(key,old,obs);assert.equal(recovered.status,'saved');assert.equal(recovered.recovered,true);
   assert.equal(await e.read(target),'abc');assert.equal(await V.lookupFile(e.root,path),null);assert.equal((await get()).path,target);
   const after=await V.inspectTransactions(e.root,e.account);assert.equal(after.transactions.find(x=>x.id===tx.id).phase,'committed');assert(after.transactions.find(x=>x.id===tx.id).recovered_at);
   // Simulate a metadata write completing its data swap, then failing before index commit.
   const meta=e.prefix+'/_workspace_configuration.md',mk=e.account+'|'+meta;
   await g.v.writeText(meta,'old',{kind:'metadata',key:mk,recovery:true,protectLocal:true});
   const indexPath=e.prefix+'/.cae/resources.json',ih=(await V.lookupFile(e.root,indexPath)).handle,original=ih.createWritable.bind(ih);
   ih.createWritable=async()=>{ih.createWritable=original;throw Error('injected index failure');};
   await assert.rejects(g.v.writeText(meta,'new',{kind:'metadata',key:mk,recovery:true,protectLocal:true}),/injected index failure/);
   assert.equal(await e.read(meta),'new');assert.equal(g.v.index.metadata[mk].sha256,V.storage?e.box.ChatArchiveHash.hex(new TextEncoder().encode('old')):'');
   const before=await V.inspectTransactions(e.root,e.account),mt=before.transactions.find(x=>x.path===meta&&x.phase==='data_verified');assert(mt);
   const update=await g.v.writeText(meta,'next',{kind:'metadata',key:mk,recovery:true,protectLocal:true});assert.equal(update.status,'saved');assert.equal(await e.read(meta),'next');
   assert.equal((await V.inspectTransactions(e.root,e.account)).transactions.find(x=>x.id===mt.id).phase,'committed');
   const mh=(await V.lookupFile(e.root,meta)).handle,mw=await mh.createWritable();await mw.write('edit');await mw.close();
   assert.equal((await g.v.writeText(meta,'next2',{kind:'metadata',key:mk,recovery:true,protectLocal:true})).status,'conflict');assert.equal(await e.read(meta),'edit');
 }finally{await g.release();}
 console.log('PASS: interrupted resource copy resumes exact receipt; foreign bytes preserved; metadata index recovery and local edit protection');
})().catch(e=>{console.error(e);process.exitCode=1;});
