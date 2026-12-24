// Run in a new CI profile. Interrupt after durable intent, before writing.
(async function streamRecovery(){
 const F=globalThis.CAEVaultV3FSA,root=await navigator.storage.getDirectory();
 const key='cae-test-'+crypto.randomUUID(),dir=await root.getDirectoryHandle(key,{create:true});
 const data=F.encode('verified generation'),intent={key,previous:null};
 try{
  let checks=0;
  try{
   await F.replace(dir,'test',data,null,4096,async()=>{if(++checks===3)throw Error('cut');},intent);
   throw Error('stream was not interrupted');
  }catch(e){if(e.message!=='cut')throw e;}
  const fresh=await root.getDirectoryHandle(key);
  if((await F.bytes(fresh,'test',4096)).length)throw Error('placeholder expected');
  if(await F.replace(fresh,'test',F.encode('other'),null,4096,async()=>{},intent))throw Error('wrong retry accepted');
  if(!await F.replace(fresh,'test',data,null,4096,async()=>{},intent))throw Error('cannot resume');
  if(F.sha(await F.bytes(fresh,'test',4096))!==F.sha(data))throw Error('wrong bytes');
  return 'verified';
 }finally{await root.removeEntry(key,{recursive:true});}
})
