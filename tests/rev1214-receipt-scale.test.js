'use strict';
const assert=require('node:assert/strict'),{createEnvironment}=require('./manual-fixtures');
(async()=>{
 const e=createEnvironment();let g=await e.guardedStore(),V=e.box.ChatArchiveVault;
 const target=g.prefix+'/_scale_control.json';
 await V.writeFile(e.root,target,'verified control');
 const receipt=(await V.inspectTransactions(e.root,e.account)).transactions.find(x=>x.path===target);
 assert(receipt);
 const jp=e.box.CAEVaultLayout.journalDir(g.prefix)+'/tx-'+receipt.id+'.json',dir=(await V.parentDirectory(e.root,jp)).dir;
 const data=JSON.parse(await e.read(jp)),readCounts=new Map();
 // Real directory enumeration and actual scoped receipt validation; synthetic
 // terminal rows are produced lazily rather than allocating 40,000 blobs.
 for(let i=0;i<40000;i++){
  const id='00000000-0000-4000-8000-'+String(i).padStart(12,'0'),name='tx-'+id+'.json';
  dir.children.set(name,{kind:'file',name,async getFile(){readCounts.set(name,(readCounts.get(name)||0)+1);return new Blob([JSON.stringify({...data,id,phase:'committed'})]);}});
 }
 const last='ffffffff-ffff-4fff-8fff-ffffffffffff',name='tx-'+last+'.json';
 const h=await dir.getFileHandle(name,{create:true});let w=await h.createWritable();await w.write(JSON.stringify({...data,id:last,phase:'prepared'}));await w.close();
 dir.children.set('broken.json',{kind:'file',name:'broken.json',getFile:async()=>new Blob(['not JSON'])});
 try{
  let diag=await V.inspectTransactionPage(e.root,e.account);assert.equal(diag.complete,false);assert.equal(diag.progress.scanned,256);assert.equal(diag.counts.committed,255);assert.equal(diag.counts.invalid,1);readCounts.clear();
  let p=await g.v.reconcileVerifiedReceipts();
  assert.equal(p.progress.scanned,256);assert.equal(p.progress.total>=40003,true);assert.equal(p.progress.more,true);
  assert(readCounts.size<257);
  await g.release();g=null;e.reload();V=e.box.ChatArchiveVault;g=await e.guardedStore();
  p=await g.v.reconcileVerifiedReceipts();assert.equal(p.progress.scanned,512,'durable cursor survives reload');
  assert.equal(Math.max(...readCounts.values()),1,'does not restart first page');
  const newName='tx-00000000-0000-4000-8000-999999999999.json';
  dir.children.set(newName,{kind:'file',name:newName,getFile:async()=>new Blob(['invalid new entry'])});
  let rounds=2,recovered=false;
  while(p.progress.scanned<p.progress.total&&rounds<170){p=await g.v.reconcileVerifiedReceipts();rounds++;recovered||=p.reconciled.some(x=>x.id===last&&x.phase==='committed');}
  assert(recovered,'late exact prepared receipt reconciled beyond old cap');
  assert.equal(readCounts.size,40000);assert.equal(Math.max(...readCounts.values()),1);
  assert.equal(p.progress.rosterChanged,true);assert.equal(p.progress.more,true);
  assert.equal(await e.read(target),'verified control');
  diag=await V.inspectTransactionPage(e.root,e.account);assert.equal(diag.progress.scanned,512);assert.equal(diag.counts.committed,511);assert.equal(diag.counts.invalid,1);
  p=await g.v.reconcileVerifiedReceipts();assert.equal(p.progress.scanned,256,'new roster begins only after previous one completes');
 }finally{await g?.release();}
 console.log('PASS: 40k loose receipts; bounded continuation, reload, late recovery, changed roster, unchanged payload');
})().catch(e=>{console.error(e);process.exitCode=1});
