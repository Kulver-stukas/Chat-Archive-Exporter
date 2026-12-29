// Disposable OPFS and IndexedDB. Exercise the actual packaged writer and
// both scopes, including a lost acknowledgement and cold readback.
(async records=>{
 const assert=(ok,m)=>{if(!ok)throw Error(m);};
 const root=await navigator.storage.getDirectory(),done=[];
 for(const record of records){
  const id=record.artifact.identity,p=id.providerId,V=CAEProviderJobProfiles[p].writer();
  assert(!V.openStore&&!V.restoreWorkspaceDirectory&&!V.resolveWorkspacePrefix,'Earlier writer present');
  const name='ci-v3-'+crypto.randomUUID(),dir=await root.getDirectoryHandle(name,{create:true});
  try{
   const access={development:true,dir,writer:V,check:async()=>{}};
   const pin=await V.physicalRootIdentity(dir);
   assert(pin&&await V.physicalRootIdentity(dir)===pin,'Physical identity changed');
   const marker=await CAEVaultV3FSA.initialize(access,id);
   access.rootId=marker.root_id;
   const bind=()=>CAEVaultV3Runtime.create().bind(id,access);
   const first=await (await bind()).publish(record);
   assert(first.status==='saved','Initial publication: '+first.code);
   const replay=await (await bind()).publish(record);
   assert(replay.status==='skipped','Duplicate publication');
   const read=await (await bind()).read(id);
   assert(read.state==='verified'&&read.revision===first.revision,'Receipt readback');
   assert((await V.inspectMaintenanceClaims(dir)).length===0,'Stale claim');
   done.push(p);
  }finally{await root.removeEntry(name,{recursive:true});}
 }
 return done;
})
