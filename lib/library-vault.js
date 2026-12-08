/* The same Vault writer lock/index as chat export. No network calls here. */
(function(root){
  'use strict';
  const V=root.ChatArchiveVault, P=root.ChatArchivePaths, S=root.ChatArchiveLibraryStore, I=root.ChatArchiveLibraryInventory;
  const error=(code,message)=>Object.assign(Error(message),{code});
  function paths(c){
    const base=c.prefix+'/_Library';
    const result={inventory:V.storage.resourcePath(c.prefix,'library'),report:V.storage.resourcePath(c.prefix,'libraryReport'),base};
    if(!V.validPath(result.inventory)||c.prefix.split('/').length!==2)throw error('VAULT_PATH','Invalid workspace folder.');
    return result;
  }
  async function directory(c){
    const dir=await S.directory(c.account_id);
    const state=await V.permissionState(dir);
    if(state.state!=='granted')throw error('WAIT_PERMISSION','Library Vault access: '+state.state+'. Restore access from the panel.');
    return dir;
  }
  async function withVault(c,fn){
    const release=await V.acquireLock(true);
    if(!release)throw error('VAULT_BUSY','Another export is writing to this Vault.');
    let shared;
    try {const dir=await directory(c);shared=await V.acquireVaultGuard(dir,release,{workspaceId:c.account_id,jobId:c.job?.id,operation:'library',trigger:c.job?.kind==='incremental'?'alarm':'manual'});const v=await V.openStore(dir,{requireGuard:true});const resolved=await V.resolveWorkspacePrefix(dir,c.prefix,c.account_id,c.identity);
      if(resolved!==c.prefix){if(c.catalog||c.baseline_at||c.job?.pending_asset)throw error('VAULT_PATH','Library workspace registration changed.');c.prefix=resolved;}
      await v.useWorkspace(c.prefix,c.account_id,c.identity);await V.writerStage?.('task_begin',{task:c.job?.phase});return await fn(v,dir);}
    catch(e){await V.writerStage?.('task_failed',{task:c.job?.phase,error:e});throw e;}
    finally{try{await shared?.();}finally{await release();}}
  }
  // Passive snapshot reads never acquire a writer claim or migrate an index.
  async function readSnapshot(c,dir){
    const saved=await V.readJson(dir,paths(c).inventory);
    if(!saved)return null;
    if(saved.schema!=='cae.library-vault.v1'||saved.account_id!==c.account_id||
        !Array.isArray(saved.catalog?.items)||saved.catalog.items.length>15000||!Number.isFinite(Date.parse(saved.baseline_at||''))||
        (saved.catalog.active_scope?.account_id&&saved.catalog.active_scope.account_id!==c.account_id))
      throw error('VAULT_SCHEMA','Existing Library inventory is not a valid snapshot of this workspace.');
    return saved;
  }
  async function load(c){return withVault(c,async(v,dir)=>readSnapshot(c,dir));}
  function packet(c,catalog,baselineAt,commitId){return {
    schema:'cae.library-vault.v1',account_id:c.account_id,baseline_at:baselineAt,
    saved_at:new Date().toISOString(),commit_id:commitId,catalog
  };}
  const FSlookup=(v,path)=>V.lookupFile(v.rootHandle,path);
  async function commit(c,staged,expected){return withVault(c,async v=>{
    const latest=await V.readJson(v.rootHandle,paths(c).inventory);
    if(latest?.commit_id!==staged.commit_id){
      const actual=latest?.commit_id??null;
      if(expected!==undefined?actual!==expected:!!latest&&latest.catalog?.captured_at!==c.catalog?.captured_at)
        throw error('VAULT_STALE','Library inventory changed in another browser. Existing inventory was preserved.');
    }
    const text=JSON.stringify(staged,null,2)+'\n';
    const res=await v.writeText(paths(c).inventory,text,
      {kind:'metadata',key:c.account_id+'|library:inventory',recovery:true});
    if(res.status==='conflict'||(res.status==='skipped'&&res.reason!=='Unchanged.'))
      throw error('VAULT_CONFLICT',res.reason||'Library inventory was not written.');
    return res;
  });}
  async function sources(c,onlyFileIds=null){
    const dir=await directory(c),index=await V.readIndex(dir,c.prefix,c.account_id);
    const wanted=onlyFileIds ? new Set([...onlyFileIds].filter(x=>typeof x==='string')) : null;
    const result=[];
    for(const [key,r]of Object.entries(index.sources)){
      if(!key.startsWith(c.account_id+'|')||!r?.project_id||r.deleted_at||r.pending||!I.goodFile(r.file_id) ||
         (wanted&&!wanted.has(r.file_id)))continue;
      const item={file_id:r.file_id,project_id:r.project_id,path:r.path,verified:false,verification:'unavailable'};
      try {
        if(V.validPath(r.path)&&r.path.startsWith(c.prefix+'/')&&
            /^[a-f0-9]{64}$/i.test(r.sha256||'')&&Number.isSafeInteger(r.bytes)&&r.bytes>=0){
          const loc=await V.lookupFile(dir,r.path);
          if(!loc)item.verification='missing';
          else {
            const file=await loc.handle.getFile();
            item.verified=file.size===r.bytes && await V.digestStream(file)===r.sha256;
            item.verification=item.verified?'sha256_verified':'modified_or_corrupt';
          }
        }else item.verification='invalid_index_record';
      }catch(_e){item.verification='inaccessible';}
      result.push(item);
    }
    return result;
  }
  // Local reconciliation is read-only. Do not treat a historic saved receipt
  // as proof of current bytes. No provider requests or full-file hash here.
  async function reconcileLocal(c,catalog,dir=null){
    if(!catalog||!Array.isArray(catalog.items))return false;
    dir ||= await directory(c);
    const registration=await V.registeredWorkspace(dir,c.account_id);
    if(!registration||registration.prefix!==c.prefix)throw error('VAULT_PATH','Library workspace is not registered.');
    const index=await V.readIndex(dir,c.prefix,c.account_id);
    const records=new Map(),projectRecords=new Map(),trashed=new Map();
    for(const [key,r] of Object.entries(index.sources||{})){
      if(key.startsWith(c.account_id+'|')&&I.goodFile(r?.file_id)&&r.deleted_at&&r.path?.startsWith(c.prefix+'/Deleted/Files/'))trashed.set(r.file_id,r);
      if(!key.startsWith(c.account_id+'|')||!I.goodFile(r?.file_id)||r.deleted_at||
        !V.validPath(r.path)||!r.path.startsWith(c.prefix+'/'))continue;
      if(r.project_id){const list=projectRecords.get(r.file_id)||[];list.push(r);projectRecords.set(r.file_id,list);}
      else if(key===c.account_id+'|library:'+r.file_id)records.set(r.file_id,r);
    }
    const seen=new Map();
    async function presence(r,previous){
      if(!r)return {state:'not_indexed'};
      if(seen.has(r.path))return seen.get(r.path);
      let ev={state:'unknown',path:r.path};
      if(r.pending)ev.state='pending';
      else if(!Number.isSafeInteger(r.bytes)||r.bytes<0||!(/^[a-f0-9]{64}$/i.test(r.sha256||'')))ev.state='unverified';
      else try{
        const loc=await V.lookupFile(dir,r.path);
        if(!loc)ev.state='missing';
        else{
          const file=await loc.handle.getFile();ev.state=file.size===r.bytes?'present':'size_mismatch';
          // A hash mismatch already established during migration must not turn
          // into a green size-only receipt on the first Library hydration.
          if(ev.state==='present'&&previous?.state==='hash_mismatch'&&previous.path===r.path&&previous.expected_sha256===r.sha256){
            if(previous.observed_last_modified===file.lastModified||await V.digestStream(file)!==r.sha256)
              ev={state:'hash_mismatch',path:r.path,expected_sha256:r.sha256,observed_last_modified:file.lastModified};
          }
        }
      }catch(e){ev.state=e?.name==='NotFoundError'?'missing':'unknown';}
      seen.set(r.path,ev);return ev;
    }
    let changed=false;
    // Only inspect indexed originals and previously archived items; never scan
    // unrelated files or infer their identity from a filename.
    const P=root.ChatArchiveLibraryPolicy,refs=catalog.project_references||[];
    for(const item of catalog.items){
      const historical=['saved','already_archived'].includes(item.archive?.status),own=records.get(item.file_id);
      const before=JSON.stringify([item.local_archive,item.source_copy_verified,item.source_archive_status,item.archive_eligibility,item.local_trash]);
      if(item.local_purged&&!own&&!projectRecords.has(item.file_id)&&!trashed.has(item.file_id)){item.archive_eligibility={selectable:false,reason:'Local Trash copy permanently deleted'};continue;}
      if(item.local_purged)delete item.local_purged;
      const wasTrashed=item.local_trash===true;
      if(trashed.has(item.file_id)&&!own&&!projectRecords.has(item.file_id)){
        item.local_trash=true;item.local_archive={state:'trashed',path:trashed.get(item.file_id).path};item.archive_eligibility={selectable:false,reason:'Local copy is in Trash'};
        if(before!==JSON.stringify([item.local_archive,item.source_copy_verified,item.source_archive_status,item.archive_eligibility,item.local_trash]))changed=true;continue;
      }
      delete item.local_trash;if(wasTrashed)item.archive_eligibility=P.eligible(item,P.sourceSets(refs,[]));
      if(own||historical||item.local_archive){
        let ev=await presence(own,item.local_archive);
        if(historical&&item.archive?.local_path&&item.archive.local_path!==own?.path){
          const alternate=(projectRecords.get(item.file_id)||[]).find(r=>r.path===item.archive.local_path);
          if(alternate){const alternative=await presence(alternate,item.local_archive);if(!own||alternative.state==='present')ev=alternative;}
        }
        item.local_archive=ev;
      }
      if(item.source_copy_verified){
        let present=false;
        for(const rec of projectRecords.get(item.file_id)||[]){
          if((await presence(rec)).state==='present'){present=true;break;}
        }
        if(!present){
          item.source_copy_verified=false;item.source_archive_status=item.managed_by_project_sources?'unverified':'not_linked';
          if(item.enrichment_status==='source_copy_verified')delete item.enrichment_status;
          item.archive_eligibility=P.eligible(item,P.sourceSets(refs,[]));
        }
      }
      if(before!==JSON.stringify([item.local_archive,item.source_copy_verified,item.source_archive_status,item.archive_eligibility,item.local_trash]))changed=true;
    }
    return changed;
  }
  function jobFor(c,item,contentType,audio){
    const group={uploaded:'Uploaded',generated:'Generated',unknown:'Unknown'}[item.origin]||'Unknown';
    const type=item.media_class==='image'?'Images':'Files';
    const native=item.library_artifact_type==='deep_research_report';
    const mime=native?'text/markdown':contentType||item.mime_type;
    const nameMime=audio===null&&/^audio\//i.test(mime||'')?null:mime;
    const originalName=item.name||item.file_id;
    let name=P.sourceFilename(native?originalName.replace(/\.md$/i,'')+'.md':P.audioFilename(originalName,audio),item.file_id,nameMime);
    const m=/^(.*?)(\.[^./\\\s]{1,20})$/.exec(name);
    name=(m?m[1]:name)+' ['+P.safe(item.file_id.slice(-32),40)+']'+(m?m[2]:'');
    const path=paths(c).base+'/'+group+'/'+type+'/'+name;
    if(!V.validPath(path))throw error('VAULT_PATH','Unsafe file name.');
    return {key:'library:'+item.file_id,fileId:item.file_id,projectId:null,path,name:item.name,
      expectedBytes:native?null:item.file_size_bytes??null,sourceModifiedMs:null,sourceLocation:'library',category:type,
      sourceIdentity:(native?'native-report:':'file:')+item.file_id};
  }
  // Stronger than mtime checks for originals: same-length local edits are protected.
  async function preflight(v,c,item,contentType,audio){
    for(const [key,record]of Object.entries(v.index.sources)){
      if(!key.startsWith(c.account_id+'|')||record.file_id!==item.file_id||record.deleted_at)continue;
      if(!V.validPath(record.path)||!record.path.startsWith(c.prefix+'/'))continue;
      if(record.pending&&record.project_id)return {skip:true,result:{id:item.id,file_id:item.file_id,name:item.name,
        status:'pending_recovery',local_path:record.path,
        reason:'Interrupted Project Source requires checksum recovery before other exports can duplicate it.'}};
      const loc=await V.lookupFile(v.rootHandle,record.path);if(!loc)continue;
      const hash=await V.digestStream(await loc.handle.getFile());
      if(record.pending||hash!==record.sha256){
        if(record.project_id)return {skip:true,result:{id:item.id,file_id:item.file_id,name:item.name,
          status:'conflict',local_path:record.path,reason:'Indexed Project Source differs from its verified bytes; preserve it for review.'}};
        continue; // An explicitly selected Library original can be repaired in its own indexed location.
      }
      return {skip:true,result:{id:item.id,file_id:item.file_id,name:item.name,status:'already_archived',
        local_path:record.path,sha256:record.sha256,bytes:record.bytes,
        reason:'Verified existing archive; not duplicated.'}};
    }
    const job=jobFor(c,item,contentType,audio),decision=await v.decideSource(job,c.account_id);
    if(decision.action!=='download')return {skip:true,result:{id:item.id,file_id:item.file_id,name:item.name,
      status:decision.status||'skipped',local_path:decision.path,reason:decision.reason}};
    return {job,decision};
  }
  async function reconcileLifecycle(c,presence,checkpoint=()=>{},note=()=>{}){
    if(!c.enabled||c.job?.kind!=='incremental')return false;
    if(!presence?.complete){note('Resource lifecycle deferred: '+(presence?.incompleteReasons?.join(', ')||'incomplete inventory')+'. No absence observations advanced.');return false;}
    return withVault(c,async(v,dir)=>{
      const saved=await readSnapshot(c,dir);
      if((saved?.commit_id??null)!==(c.job.expected_commit??null))throw error('VAULT_STALE','Inventory changed during lifecycle scan.');
      const binding=c.prefix+'|'+(v.index.created_at||'');
      if(c.resource_lifecycle?.binding!==binding)c.resource_lifecycle={binding,missing:{}};
      const state=c.resource_lifecycle,old=state.missing||{},next={},live=new Set(presence.fileIds),uncertain=new Set(presence.uncertainFileIds||[]),projects=new Set(presence.projects),scan=c.job.id;
      let changed=false,moves=0,held=0,protectedCopies=0,unobservedProjects=0;const rows=Object.entries(v.index.sources);
      const move=async(key,fn)=>{
        try{const result=await fn();
          if(result.status==='conflict')note('Resource lifecycle conflict: '+key+' — '+result.reason);
          if(result.recovered)note('Recovered interrupted resource move: '+key);
          return result;
        }catch(e){note('Resource lifecycle move interrupted: '+key+' — '+(e.code||e.name||'Error'));throw e;}
      };
      for(const [key,r] of rows){
        checkpoint();if(!key.startsWith(c.account_id+'|')||!I.goodFile(r?.file_id)||r.pending||r.purge_pending)continue;
        if(r.project_id&&!projects.has(r.project_id)){unobservedProjects++;continue;} // inaccessible Project is not a deletion.
        if(live.has(r.file_id)){
          if(r.deleted_at&&moves<8){moves++;const result=await move(key,()=>v.restoreSource(key,r,true));changed=changed||result.status==='saved';}
          else if(r.local_restore_at)await v.clearResourceRestore(key,r);
          continue;
        }
        if(r.deleted_at||r.local_restore_at){if(r.local_restore_at)protectedCopies++;continue;}
        if(uncertain.has(r.file_id)){held++;continue;} // no positive presence or restore authority; reset this absence streak.
        const prior=old[key],same=prior?.path===r.path&&prior.sha256===r.sha256;
        const count=same?Math.min(3,prior.scan===scan?prior.count:prior.count+1):1;
        next[key]={path:r.path,sha256:r.sha256,count,scan};
        if(count>=3&&moves<8){moves++;const result=await move(key,()=>v.quarantineSource(key,r,{complete:true,observations:count,at:new Date().toISOString()}));
          if(result.status==='saved'){delete next[key];changed=true;}}
      }
      state.missing=next;
      note('Resource lifecycle: '+live.size+' verified file identities; '+(presence.unresolvedGallery||0)+' gallery observations without file ID; '+held+' uncertain gallery holds; '+unobservedProjects+' unobserved Project holds; '+protectedCopies+' locally restored holds; '+Object.keys(next).length+' pending absence checks; '+moves+' move attempts.');return changed;
    });
  }
  async function writeReport(c,report){return withVault(c,async v=>{
    const text=JSON.stringify(report,null,2)+'\n';
    const res=await v.writeText(paths(c).report,text,
      {kind:'metadata',key:c.account_id+'|library:download-report',recovery:true});
    if(res.status==='conflict'||(res.status==='skipped'&&res.reason!=='Unchanged.'))throw error('VAULT_CONFLICT',res.reason||'Download report was not committed.');
    return res;
  });}
  root.ChatArchiveLibraryVault={paths,directory,withVault,load,readSnapshot,packet,commit,sources,reconcileLocal,reconcileLifecycle,jobFor,preflight,writeReport};
})(globalThis);
