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
   for(const x of document.querySelectorAll('button,input'))if(!x.closest?.('#mirrorRows'))x.disabled=x.id!=='stop';
   $('stop').hidden=id!=='run';
   try{await fn()}catch(e){status(e.name==='AbortError'?'Cancelled.':e.name==='SyntaxError'?'Invalid v3 source.':e.message)}
   finally{
    for(const x of document.querySelectorAll('button,input'))if(!x.closest?.('#mirrorRows'))x.disabled=false;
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

// Local controls never register a target or read provider data.
document.getElementById('listMirrors').onclick=async()=>{
 const host=document.getElementById('mirrorRows');
 host.replaceChildren();
 const date=n=>n?new Date(n).toLocaleString():'—';
 try{
  const rows=await ChatArchiveManualStore.mirrors();
  if(!rows.length)host.textContent='No local mirrors.';
  for(const {provider,account,targetId,dir,output} of rows){
   const section=document.createElement('section'),title=document.createElement('strong'),status=document.createElement('p');
   title.textContent=provider+' · '+dir.name+' → '+output.name+' · '+targetId.slice(0,8);
   section.append(title,status);host.append(section);
   const query=async(h,mode)=>{try{return await h.queryPermission({mode})}catch{return 'unavailable'}};
   let sequence=0,off=false;
   const controls=[];
   async function run(action){
    const ticket=++sequence;
    status.textContent='Checking…';
    try{
     const r=await chrome.runtime.sendMessage({type:'CAE_LOCAL_MIRROR',action,provider,account,targetId});
     const [w,m]=await Promise.all([query(dir,'read'),query(output,'readwrite')]);
     if(ticket!==sequence)return;
     off=r.enabled===false||r.state==='off';
     for(const b of controls)b.disabled=off;
     status.textContent=[off?'off':r.state,'Run '+(r.run||0),off?'paused':(r.phase||'idle')+' · '+(r.completed||0)+' chats · '+(r.interruptions||0)+' interrupted','Working '+w,'Mirror '+m,'Last attempt '+date(r.attempt)+' ('+(r.trigger||'—')+')','Last success '+date(r.last),r.residual?'Private copies in .retired':''].filter(Boolean).join(' · ');
    }catch{if(ticket===sequence)status.textContent='Status unavailable. Check mirrors again.'}
   }
   function button(text,fn){
    const b=document.createElement('button');b.textContent=text;section.append(b);
    controls.push(b);
    b.onclick=async()=>{if(off)return;b.disabled=true;try{await fn()}catch{status.textContent='Access not restored. Check folder permissions.'}finally{b.disabled=off}};
   }
   for(const [label,h,mode] of [['Working',dir,'read'],['Mirror',output,'readwrite']]){
    button('Allow '+label,async()=>{const grant=await h.requestPermission({mode});await run(grant==='granted'?'refresh':'status')});
   }
   button('Update now',()=>run('refresh'));button('Disable',()=>run('disable'));
   await run('status');
  }
 }catch{host.textContent='Unable to read saved mirrors.'}
};
