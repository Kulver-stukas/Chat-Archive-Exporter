/* AE-88. No tab, session, account store or remote request. */
(()=>{
 'use strict';
 const F=CAEVaultV3FSA,$=id=>document.getElementById(id);
 let source,out,stop=false;
 const status=s=>$('status').textContent=s;
 const check=async()=>{if(stop)throw Error('Stopped. Earlier output remains. Repeat to verify and reuse it.')};
 async function open(dir){
  const records=await F.dir(await F.dir(dir,'.cae'),'records');
  if(records)for await(const [,entry] of records.entries()){
   if(entry.kind!=='directory')throw Error('Unexpected record. Check the source.');
   const data=await F.bytes(await F.dir(entry,'receipts'),'00000001.json',1024*1024);
   if(!data)throw Error('Uncommitted record. Check the source.');
   const {identity,root_id}=JSON.parse(F.decode(data));
   const {providerId,workspaceId}=identity;
   if(!['chatgpt','claude'].includes(providerId))throw Error('Unsupported workspace.');
   const id={providerId,workspaceId,namespace:null};
   const access={development:true,dir,rootId:root_id,writer:CAEProviderJobProfiles[providerId].writer(),check};
   await F.opened(id,access);
   const port=await CAEVaultV3Runtime.create().bind(id,access);
   return {id,access,port};
  }
  throw Error('No saved v3 records.');
 }
 function action(id,fn){
  $(id).onclick=async()=>{
   stop=false;
   for(const x of document.querySelectorAll('button,input'))x.disabled=x.id!=='stop';
   $('stop').hidden=id!=='run';
   try{await fn()}catch(e){status(e.name==='AbortError'?'Cancelled.':e.name==='SyntaxError'?'Invalid v3 source.':e.message)}
   finally{
    for(const x of document.querySelectorAll('button,input'))x.disabled=false;
    $('stop').hidden=true;$('run').disabled=!out;$('output').disabled=!source;
   }
  };
 }
 action('source',async()=>{
  source=out=null;$('who').textContent=$('where').textContent='';
  const dir=await showDirectoryPicker({id:'cae-readable-source',mode:'read'});
  source=await open(dir);$('who').textContent=dir.name+' · '+source.id.providerId;
  status('Choose a separate output folder.');
 });
 action('output',async()=>{
  out=null;$('where').textContent='';
  const next=await showDirectoryPicker({id:'cae-readable-output',mode:'readwrite'});
  await CAEReadableVaultFSA.disjoint(source.access.dir,next);
  if(await F.dir(next,'.cae'))throw Error('Do not write into a Working Vault.');
  out=next;$('where').textContent=out.name;status('Review optional content before building.');
 });
 $('stop').onclick=()=>{stop=true;status('Stopping…')};
 action('run',async()=>{
  const {id,access,port}=source;
  status('Checking saved records…');
  await navigator.locks.request('cae-readable-build',{ifAvailable:true},async lock=>{
   if(!lock)throw Error('Another Readable build is in progress.');
   const s=await CAEWorkingVault.collection(port,id,access,out,check,$('config').checked,{
    library:$('library').checked,progress:r=>status(r.chats+' chats · '+r.written+' written · '+r.skipped+' unchanged')
   });
   status('Open main.html · '+s.chats+' chats · '+s.placements+' attachments · '+(s.originals||0)+' file links · '+(s.uniqueBytes||0)+' unique library bytes · '+(s.configuration||0)+' configuration · '+s.written+' written · '+s.skipped+' unchanged');
  });
 });
})();
