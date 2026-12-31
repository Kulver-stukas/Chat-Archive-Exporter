/* Persistent local projection. Each binding is its own coalescing retry queue. */
(function(root){
 'use strict';
 const F=root.CAEVaultV3FSA,S=root.ChatArchiveManualStore,alarm='cae.readable.af88';
 const max=48*1024*1024;
 const fail=code=>{throw Object.assign(Error(code),{code})};
 const lock=fn=>navigator.locks.request('cae-readable-build',fn);
 const hash=b=>b===null?null:F.sha(b);
 async function fileAt(out,path){
  const parts=path.split('/');
  if(parts.length>2||parts.some(s=>!s||s==='.'||s==='..'||/[\\:]/.test(s)))fail('INVALID_MANIFEST');
  const name=parts.pop(),dir=parts.length?await F.dir(out,parts[0]):out;
  return {dir,name,bytes:dir?await F.bytes(dir,name,max):null};
 }
 const digest=x=>root.CAEArtifactObservation.digest(x);
 function policy(o){
  const full=!o.mode||o.mode==='full';
  if(!full&&o.mode!=='selective')fail('INVALID_POLICY');
  const format=o.format||'both';
  if(!['both','md','html'].includes(format))fail('INVALID_FORMAT');
  const result={format,mode:full?'full':'selective',projects:full?[]:[...new Set(String(o.projects||'').split(',').map(x=>x.trim()).filter(Boolean))].sort()};
  for(const k of ['chats','uploads','generated','library','sources','instructions','config'])result[k]=full||o[k]===true;
  return result;
 }
 function checkpoint(r){return digest([r.targetId,r.provider,r.account,r.rootId,r.policy,r.originals||{},r.files,r.pending||null,r.token||null,...(r.pages||r.resume?[r.pages||{},r.resume||null]:[])])}
 async function persist(row){row.checkpoint=checkpoint(row);await S.saveMirror(row)}
 function journal(row,save,force=false){
  const originals={},next={},managed=row.files,cache={},present=new Set();
  let token,done=0,last=Date.now();
  const pages={},priorResume=row.resume;
  async function progress(phase){
   row.phase=phase;row.completed=done;
   if(phase==='chats'&&done%8&&Date.now()-last<6000)return;
   last=Date.now();
   row.resume={token,pages:priorResume?.token===token?{...priorResume.pages,...pages}:pages};await save(row);
   // Publish actual work counters without names or paths, including during a long run.
   if(row.targetId&&root.chrome?.storage?.session)try{
    await chrome.storage.session.set({['cae.mirror.progress.'+row.targetId]:{phase,done,at:last}});
   }catch{}
  }
  return {
   policy:row.policy,progress,
   cachedPage(id,key){
    const entry=(priorResume?.token===token&&priorResume.pages?.[id])||(!force&&row.pages?.[id]);
    if(!entry||entry.key!==key)return;
    const paths=entry.paths;
    if(!paths.every(p=>present.has(p)&&entry.hashes[p]===(managed[p]||row.pending[p])))return;
    for(const p of paths)next[p]=managed[p]||row.pending[p];
    pages[id]=entry;
    return entry;
   },
   async page(id,entry){
    if(entry)pages[id]=entry;
    done++;await progress('chats');
   },
   original(key,name,path,sha256){originals[key]={name,path,sha256}},
   async begin(t){
    token=t;
    if(!force&&row.token===t&&row.last&&row.healthy&&!row.pending&&Date.now()-row.audit<3600000)return true;
    row.healthy=false;
    row.residual=false;
    const known=new Set([...Object.keys(managed),...Object.keys(row.pending||{})]);
    for await(const [name,entry] of row.output.entries()){
     if(entry.kind==='file'){if(!known.has(name))fail('UNTRACKED_OUTPUT');continue}
     if(name==='.retired'){row.residual=true;continue}
     if(!/^(Files|Configuration|Attachments|Chats|Project-[\p{L}\p{N}._-]+)$/u.test(name))fail('UNTRACKED_OUTPUT');
     for await(const [child,h] of entry.entries()){
      if(h.kind!=='file'||!known.has(name+'/'+child))fail('UNTRACKED_OUTPUT');
     }
    }
    for(const [path,digest] of Object.entries(managed)){
     const actual=hash((await fileAt(row.output,path)).bytes);
     if(actual===digest)present.add(path);
     if(actual&&actual!==digest&&actual!==row.pending?.[path])fail('LOCAL_EDIT');
    }
    for(const [path,digest] of Object.entries(row.pending||{})){
     if(!managed[path]&&hash((await fileAt(row.output,path)).bytes)===digest)present.add(path);
    }
    row.token=null;await save(row);return false;
   },
   reuse(stem,key){
    cache[stem]=key;
    const paths=[stem+'.md',stem+'.html'];
    if(force||row.cache?.[stem]!==key||!paths.every(p=>managed[p]&&present.has(p)))return null;
    return paths.map(p=>[p,next[p]=managed[p]]);
   },
   async admit(path,actual,value){
    const before=hash(actual),after=hash(value);
    if(before&&before!==managed[path]&&before!==row.pending?.[path])fail('LOCAL_EDIT');
    next[path]=after;
    if(before!==after){
     (row.pending??={})[path]=after;
     await save(row);
    }
    return actual;
   },
   async finish(guard){
    // Retire only tracked, unchanged files. Preserve bytes before removing a live name.
    for(const path of new Set([...Object.keys(managed),...Object.keys(row.pending||{})])){
     if(Object.hasOwn(next,path))continue;
     await guard();
     const {dir,name,bytes}=await fileAt(row.output,path);
     if(!bytes)continue;
     const digest=hash(bytes);
     if(digest!==managed[path]&&digest!==row.pending?.[path])fail('LOCAL_EDIT');
     const old=await F.dir(row.output,'.retired',true),target=digest+'.bak';
     if(hash(await F.bytes(old,target,max))!==digest&&!await F.replace(old,target,bytes,null,max,guard))fail('RETIRE_CONFLICT');
     await guard();
     if(hash(await F.bytes(old,target,max))!==digest||hash(await F.bytes(dir,name,max))!==digest)fail('LOCAL_EDIT');
     row.residual=true;await save(row);await dir.removeEntry(name);
    }
    row.pages=pages;row.resume=null;row.originals=originals;row.cache=cache;row.files=next;row.pending=null;row.token=token;row.audit=Date.now();await save(row);
   }
  };
 }
 async function bound(row){
  const saved=await S.workingFolders(row.provider,row.account);
  if(!saved||saved.rootId!==row.rootId||!await saved.dir.isSameEntry(row.dir))fail('BINDING_CHANGED');
  await F.permission(row.dir,'read');await F.permission(row.output,'readwrite');
  await root.CAEReadableVaultFSA.disjoint(row.dir,row.output);
 }
 async function update(row,force=false,trigger=force?'manual':'alarm'){
  if(row.state==='checking')row.interruptions=(row.interruptions||0)+1;
  row.phase='access';row.completed=0;
  row.run=(row.run||0)+1;
  row.attempt=Date.now();row.trigger=trigger;row.written=0;
  row.state='checking';await S.saveMirror(row);
  try{
   if(row.checkpoint!==checkpoint(row))fail('CHECKPOINT_CHANGED');
   const grant=async(h,mode)=>{try{return await h.queryPermission({mode})}catch{return 'unavailable'}};
   [row.sourceAccess,row.outputAccess]=await Promise.all([grant(row.dir,'read'),grant(row.output,'readwrite')]);
   if(row.sourceAccess!=='granted'||row.outputAccess!=='granted')fail('WAITING_FOR_ACCESS');
   await bound(row);
   const id={providerId:row.provider,workspaceId:row.account,namespace:null};
   const check=async()=>{await F.permission(row.dir,'read');await F.permission(row.output,'readwrite')};
   const access={development:true,dir:row.dir,writer:root.CAEProviderJobProfiles[row.provider].writer(),rootId:row.rootId,check};
   const port=await root.CAEVaultV3Runtime.create().bind(id,access);

   const mirror=journal(row,persist,force);
   const result=await root.CAEWorkingVault.collection(port,id,access,row.output,()=>bound(row),row.config,{library:row.library,mirror});
   row.healthy=true;row.state='current';row.written=result.written;row.last=Date.now();
  }catch(e){row.healthy=false;row.state=/^[A-Z0-9_]{2,60}$/.test(e.code)?e.code:'REVIEW_OUTPUT'}
  row.duration=Date.now()-row.attempt;
  if(row.healthy)row.phase='done';
  await S.saveMirror(row);
 }
 async function schedule(){
  if((await S.mirrors()).some(x=>x.enabled)){
   if(!await chrome.alarms.get(alarm))await chrome.alarms.create(alarm,{periodInMinutes:2});
  }else await chrome.alarms.clear(alarm);
 }
 async function sweep(trigger='alarm'){return lock(async()=>{
  for(const row of await S.mirrors())if(row.enabled)try{await update(row,false,trigger)}catch(e){console.warn('Mirror checkpoint unavailable',e.name)}
 })}
 async function command(o){
  const key='mirror:'+JSON.stringify([o.provider,o.account]);
  const show=r=>r?{enabled:!!r.enabled,run:r.run||0,phase:r.phase,completed:r.completed,duration:r.duration,interruptions:r.interruptions||0,state:r.enabled?r.state:'off',residual:!!r.residual,attempt:r.attempt,trigger:r.trigger,sourceAccess:r.sourceAccess,outputAccess:r.outputAccess,policy:r.policy,last:r.last,written:r.written}:{state:'off'};
  if(o.action==='status'){
   const saved=await S.directory(key);
   if(o.targetId&&saved?.targetId!==o.targetId)fail('BINDING_CHANGED');
   return show(saved);
  }
  return lock(async()=>{
   let row=await S.directory(key);
   if(o.targetId&&row?.targetId!==o.targetId)fail('BINDING_CHANGED');
   if(o.action==='enable'){
    const {rpc}=await root.ChatArchiveJobTransport.forProvider(o.provider).verifyTab({tabId:o.tabId,accountId:o.account,forceStatus:true});
    rpc.close();
    if(!(await chrome.tabs.get(o.tabId)).active)fail('WORKSPACE_CHANGED');
    const binding=await S.workingFolders(o.provider,o.account);
    if(!binding||binding.rootId!==o.rootId)fail('BINDING_CHANGED');
    const output=await S.directory(o.handle);
    if(!output||output.kind!=='directory')fail('OUTPUT_REQUIRED');
    if(row&&await row.output.isSameEntry(output)){
     if(!row.targetId||!row.checkpoint||row.checkpoint!==checkpoint(row))fail('CHECKPOINT_CHANGED');
    }else{
     if(row?.enabled)fail('DISABLE_CURRENT_FIRST');
     if(binding.output)await root.CAEReadableVaultFSA.disjoint(binding.output,output);
     for await(const entry of output.entries())fail('EMPTY_FOLDER_REQUIRED');
     for(const other of await S.mirrors())await root.CAEReadableVaultFSA.disjoint(other.output,output);
     row={targetId:crypto.randomUUID(),type:'cae.mirror.v1',key,dir:binding.dir,rootId:o.rootId,provider:o.provider,account:o.account,output,files:{}};
    }
    await bound(row);

    const plan=policy(o);
    Object.assign(row,{enabled:true,policy:plan,policyRevision:digest(plan),state:'queued',config:plan.config||plan.instructions,library:plan.library||plan.sources});
    row.checkpoint=checkpoint(row);
   }else if(o.action==='disable'&&row)Object.assign(row,{enabled:false,state:'off',phase:'off'});
   else if(o.action!=='refresh'||!row?.enabled)fail('MIRROR_OFF');
   await S.saveMirror(row);await schedule();
   if(row.enabled)await update(row,true);
   return show(row);
  });
 }
 root.CAEReadableMirror={policy,journal,command,alarm,sweep,schedule};
})(globalThis);
