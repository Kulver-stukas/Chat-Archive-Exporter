/* ChatGPT job policy: legacy wire mapping, normalization, folder assignment and
 * metadata planning. The common controllers retain queues, retry/checkpoint and IO. */
(function(root){
  'use strict';
  function normalizedItem(x){
    const P=root.ChatArchivePaths;
    if(!x||typeof x.id!=='string'||!/^[a-zA-Z0-9-]{10,100}$/.test(x.id))throw Error('Invalid selected chat ID.');
    const scalar=v=>typeof v==='string'||typeof v==='number'?v:null;
    const rawProject=P.canonical(x.projectId||'');
    const legacyGPT=P.isGPT(rawProject)?rawProject:'';
    return {id:x.id,title:String(x.title||'Untitled chat').slice(0,1000),project:String(x.project||'').slice(0,500),
      projectId:P.isProject(rawProject)?rawProject:'',gptId:P.gptId(x.gptId||legacyGPT),
      gptName:String(x.gptName||'').slice(0,250),archived:Boolean(x.archived),
      containerObserved:Boolean(x.containerObserved),created:scalar(x.created),updated:scalar(x.updated)};
  }
  function layout(j){
    return root.ChatArchivePaths.createLayout(j.display,j.projects,j.prefix,j.container_registry||[]);
  }
  const containerSpecs=(...args)=>root.ChatArchiveStorageProfile.containerSpecs(...args);
  function addProject(j,id,name){if(!/^g-p-/.test(id||''))return;if(!j.projectIds.includes(id))j.projectIds.push(id);
    if(!j.projects.some(x=>x.id===id))j.projects.push({id,name:name||'Project_'+id.slice(-12)});}
  function observeContext(snapshot,account,observedGpts){
    const changed=()=>{throw Object.assign(Error('Workspace or project changed.'),{code:'WORKSPACE_CHANGED'});};
    if(!snapshot||snapshot.active_scope?.account_id!=null&&snapshot.active_scope.account_id!==account)changed();
    const projects=(snapshot.projects||[]).map(root.ChatArchiveMeta.normalizeProject),seen=new Set();
    for(const p of projects){
      if(!p.id||seen.has(p.id)||p.workspace_id&&p.workspace_id!==account)changed();
      seen.add(p.id);
      for(const file of p.files||[])if(file.project_save?.project_id&&file.project_save.project_id!==p.id)changed();
    }
    const gpts=[...new Map([...(observedGpts||[]),...(snapshot.gpts||[])]
      .filter(x=>root.ChatArchivePaths.isGPT(x?.id)).map(x=>[x.id,x])).values()];
    return {context:{...snapshot,gpts},projects};
  }
  function captureManual(j,item,chat,exportedAt){
    const P=root.ChatArchivePaths;
      const rawPid=P.canonical(item.projectId||chat.projectId);
      const projectId=P.isProject(rawPid)?rawPid:'',project=projectId?(item.project||chat.projectName||'Project_'+projectId.slice(-12)):'';
      const gptId=P.gptId(item.gptId||chat.gptId),gptName=item.gptName||chat.gptName||'';
      addProject(j,projectId,project);
      const out={...item,title:chat.title,project,projectId,gptId,gptName,archived:chat.archiveObserved===true?chat.archived===true:Boolean(item.archived),
        ...(j.mode==='current'?{created:chat.created,updated:chat.updated}:{})};
      const record=root.CAEArchiveStoragePort.capture({...chat,projectId,archived:out.archived},{conversationId:item.id,providerId:descriptor.id,workspace:j.display,workspaceId:j.account,exportedAt});
      const info={workspace:j.display,project,gptId,gptName,exportedAt:record.core.document.exportedAt};
      return {out,record,info};
  }
  const wire=Object.freeze({"status":"CAE_STATUS","list":"CAE_LIST","chat":"CAE_GET_CHAT","observation":"CAE_OBSERVE_CONVERSATION","workspaceSnapshot":"CAE_CONTEXT","backgroundPage":"CAE_BG_PAGE","conversationLifecycle":"CAE_CONVERSATION_LIFECYCLE","libraryInventory":"CAE_LIBRARY_INVENTORY","libraryPage":"CAE_LIBRARY_PAGE","sourceStart":"CAE_SOURCE_START","sourceRead":"CAE_SOURCE_READ","sourceClose":"CAE_SOURCE_CLOSE","attachmentStart":"CAE_ATTACHMENT_START","assetStart":"CAE_ASSET_START"});
  const descriptor=root.ChatArchiveProviders.legacy;
  // Metadata only. Preserve the adapter's observed links, never infer
  // equivalence from a name or turn an unlinked Source into a Library file.
  function projectCatalog(result,account,scope){
    if(result.schema!=='cae.library-inventory.v2'||result.active_scope?.account_id!==account||
       !Array.isArray(result.unmatched_project_refs)||!Array.isArray(result.folders))
      throw Error('Invalid Library inventory or account.');
    const parts=[result.status,result.classification_status,result.links_status];
    if(parts.some(x=>!['complete','partial'].includes(x)))throw Error('Missing Library coverage.');
    const sources=[],records=[],folders=[];
    for(const folder of result.folders){
      scope(folder);
      folders.push({id:folder.library_id,parent:folder.parent_directory_id,name:folder.name});
    }
    for(const item of result.items){
      scope(item);
      if(!Array.isArray(item.placements))throw Error('Missing Library placements.');
      const locations=[],gallery=[];
      for(const p of item.placements){
        scope(p);
        if(p.type==='library')locations.push({id:p.library_file_id,parent:p.directory_id});
        else if(p.type==='generated_image_gallery')gallery.push(p.gallery_id);
        else if(p.type==='project_source'){
          if(p.file_id&&item.file_id&&p.file_id!==item.file_id)throw Error('Project file changed.');
          sources.push({record:item.id,project:p.project_id,projectName:p.project_name,
            source:p.source_record_id,library:p.library_file_id,file:p.file_id,kind:p.source_kind,
            name:p.name,size:p.file_size_bytes,mime:p.mime_type,created:p.created_at});
        }else if(p.type!=='conversation_message')throw Error('Unsupported Library placement.');
      }
      const external=(item.library_locations||[]).some(l=>/mounted|external|connector/i.test(l.access_kind||''));
      const blocked=external||['page','site','space','slides','report','deep_research','deep_research_report'].includes(item.library_artifact_type);
      records.push({blocked,id:item.id,file:item.file_id,name:item.name,size:item.file_size_bytes,mime:item.mime_type,
        created:item.created_at,updated:item.updated_at,origin:item.origin,kind:item.library_artifact_type||item.media_class,
        representation:'metadata_only',locations,gallery});
    }
    let conflicts=0;
    const files=new Set(),nodes=new Set();
    for(const p of result.unmatched_project_refs){
      scope(p);if(!p.identityConflict)continue;
      conflicts++;
      if(p.file_id)files.add(p.file_id);
      if(p.library_file_id)nodes.add(p.library_file_id);
    }
    for(const r of records)if(files.has(r.file)||r.locations.some(x=>nodes.has(x.id)))r.conflict=true;
    return {records,sources,folders,coverage:{library:parts[0],classification:parts[1],projects:parts[2],conflicts}};
  }
  function catalogRoute(row,refs){
    if(row.blocked||!/^file_[a-zA-Z0-9_-]{8,140}$/.test(row.file||'')||row.id!=='file:'+row.file)return null;
    const library=row.locations.length||row.gallery.length;
    const source=row.file.length<=125&&refs.find(s=>s.file===row.file&&/^g-p-[a-zA-Z0-9-]{1,120}$/.test(s.project));
    if(!library&&!source)return null;
    return {operation:library?'assetStart':'sourceStart',projectId:source?.project||null,cap:16*1024*1024};
  }
  async function catalogBytes(row,route,transport,auth,guard){
    const {rpc}=await transport.verifyTab(auth);
    const start=(op,extra={})=>rpc.call(op,{fileId:row.file,expectedAccountId:auth.accountId,maxBytes:route.cap,...extra});
    try{
      await guard();
      let info;
      if(route.operation==='assetStart'){
        try{info=await start('assetStart');}
        catch(e){
          if(!route.projectId||![400,403,404].includes(e.httpStatus)||e.code==='AUTH_REQUIRED')throw e;
          await guard();info=await start('sourceStart',{projectId:route.projectId});
        }
      }else info=await start('sourceStart',{projectId:route.projectId});
      const mime=x=>String(x||'').split(';')[0].trim().toLowerCase();
      const actual=mime(info.contentType),expected=mime(route.mime);
      if(info.representation||actual&&actual!==expected&&!['application/octet-stream','binary/octet-stream'].includes(actual)&&
        (expected&&expected!=='application/octet-stream'||['text/html','application/json','application/problem+json'].includes(actual)))
        throw Error('Unexpected file type.');
      const chunks=[];let bytes=0;
      for(let i=0;i<4096;i++){
        const part=await rpc.call('sourceRead');
        if(part.done){
          if(part.totalBytes!==bytes||route.size!==null&&bytes!==route.size)throw Error('File length changed.');
          const data=new Uint8Array(bytes);let offset=0;
          for(const c of chunks){data.set(c,offset);offset+=c.length;}
          return data;
        }
        const chunk=root.ChatArchiveSources.decode(part.base64,part.byteLength);
        bytes+=chunk.length;
        if(!chunk.length||bytes>route.cap||route.size!==null&&bytes>route.size)throw Error('Invalid file length.');
        chunks.push(chunk);
      }
      throw Error('File transfer did not finish.');
    }finally{try{await rpc.call('sourceClose');}catch{}rpc.close();}
  }
  function monitorItem(item){
    const iso=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<8640000000000?new Date(v*1000).toISOString():v;
    return {...item,updated:iso(item.updated),created:iso(item.created),projectMembershipKnown:item.containerObserved===true};
  }
  root.ChatArchiveJobProfile=Object.freeze({descriptor,projectCatalog,catalogRoute,catalogBytes,monitorItem,exportResources:'stream',legacyVault:true,storage:()=>root.ChatArchiveStorageProfile,writer:()=>root.ChatArchiveVault,renderer:()=>root.ChatArchiveNormalize,networkState:()=>root.ChatArchiveSync?._state?.(),networkBusy:()=>root.ChatArchiveSync?.isRunning?.(),deferNetwork:t=>root.ChatArchiveSync?.deferNetwork?.(t),wire,matches:root.ChatArchiveProviders.isLegacyUrl,verified:root.ChatArchiveProviders.verified,normalizedItem,layout,addProject,containerSpecs,observeContext,captureManual});
  root.CAEProviderJobProfiles ||= Object.create(null);root.CAEProviderJobProfiles[descriptor.id]=root.ChatArchiveJobProfile;
})(globalThis);
