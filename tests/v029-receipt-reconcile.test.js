'use strict';
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{createEnvironment}=require('./manual-fixtures');
(async()=>{
 const e=createEnvironment(),g=await e.guardedStore(),V=e.box.ChatArchiveVault,path=g.prefix+'/_sources.md',key=e.account+'|'+path;
 try{
  await g.v.writeText(path,'current',{kind:'metadata',key,recovery:true,protectLocal:true});
  const report=await V.inspectTransactions(e.root,e.account),r=report.transactions.find(x=>x.path===path&&x.kind==='metadata'&&x.phase==='committed');assert(r);
  const jp=g.prefix+'/.cae/journal/tx-'+r.id+'.json';
  const dirpath=e.box.CAEVaultLayout.journalDir(g.prefix),actual=dirpath+'/tx-'+r.id+'.json';
  const loc=await V.lookupFile(e.root,actual),packet=JSON.parse(await e.read(actual));
  const write=async(h,d)=>{const w=await h.createWritable();await w.write(JSON.stringify(d));await w.close();};
  const older=randomUUID(),unknown=randomUUID(),dir=(await V.parentDirectory(e.root,actual)).dir;
  await write(await dir.getFileHandle('tx-'+older+'.json',{create:true}),{...packet,id:older,phase:'prepared',created_at:'2026-10-01T00:00:00Z',index_commit:null});
  await write(await dir.getFileHandle('tx-'+unknown+'.json',{create:true}),{...packet,id:unknown,phase:'prepared',intended:{bytes:100,sha256:'0'.repeat(64)}});
  await write(loc.handle,{...packet,phase:'data_verified'});
  const first=await g.v.reconcileVerifiedReceipts();assert(first.reconciled.some(x=>x.id===r.id&&x.phase==='committed'));
  const next=await g.v.reconcileVerifiedReceipts();assert(next.reconciled.some(x=>x.id===older&&x.phase==='aborted'&&x.superseded_by===r.id));
  const after=await V.inspectTransactions(e.root,e.account);assert.equal(after.transactions.find(x=>x.id===unknown).phase,'prepared');assert.equal(await e.read(path),'current');
 }finally{await g.release();}
 console.log('PASS: exact index/data receipt finalization and superseded receipt reconciliation; ambiguous evidence unchanged');
})().catch(e=>{console.error(e);process.exitCode=1;});
