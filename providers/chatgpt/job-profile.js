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
  async function planManualContext(j,{request,beforeRequest,note,register=async()=>{}}){
    const P=root.ChatArchivePaths;
    if(j.destination!=='vault')throw Error('Workspace snapshot is not part of conversation download.');
    const fullConfiguration=j.mode==='configuration'||j.destination==='vault';
    if(fullConfiguration||j.projectIds.length){
      await beforeRequest('Reading current workspace configuration.');
      j.context=await request('workspaceSnapshot',{projectIds:fullConfiguration?null:j.projectIds,
        includePersonalization:fullConfiguration,includeConfiguration:fullConfiguration,
        observedGpts:j.observedGpts});
    }else j.context={captured_at:new Date().toISOString(),projects:[],projects_complete:true,personalization:null,
      personalization_requested:false,selection:'selected_projects',gpts:j.observedGpts||[]};
    j.context.gpts=[...new Map([...(j.observedGpts||[]),...(j.context.gpts||[])]
      .filter(x=>P.isGPT(x?.id)).map(x=>[x.id,x])).values()];
    for(const w of j.context.warnings||[])note(j,w,'warning');
    const projects=(j.context.projects||[]).map(root.ChatArchiveMeta.normalizeProject);
    const selectedProjects=new Set(j.projectIds);
    for(const p of projects)addProject(j,p.id,p.name);
    await register(projects,j.context.gpts);
    if(j.mode==='configuration'){
      // No conversation bodies or Source bytes: this is a metadata-only snapshot.
      j.sourceJobs=[];return false;
    }
    j.sourceJobs=root.ChatArchiveSources.plan(projects.filter(p=>j.fullWorkspace||
      selectedProjects.has(p.id)),layout(j));
    return true;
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
  // Only the v1 importer and previously accepted deliveries require ready text.
  function manualChat(j,item,chat,exportedAt){
    const {out,record,info}=captureManual(j,item,chat,exportedAt),path=layout(j).chatPath(out);
    const text=root.CAECSDCore.projectArchive(record,root.ChatArchiveNormalize,'markdown',info).text;
    return {out,path,text,record,info};
  }
  const wire=Object.freeze({"status":"CAE_STATUS","list":"CAE_LIST","chat":"CAE_GET_CHAT","observation":"CAE_OBSERVE_CONVERSATION","workspaceSnapshot":"CAE_CONTEXT","backgroundPage":"CAE_BG_PAGE","conversationLifecycle":"CAE_CONVERSATION_LIFECYCLE","libraryInventory":"CAE_LIBRARY_INVENTORY","libraryPage":"CAE_LIBRARY_PAGE","sourceStart":"CAE_SOURCE_START","sourceRead":"CAE_SOURCE_READ","sourceClose":"CAE_SOURCE_CLOSE","attachmentStart":"CAE_ATTACHMENT_START","assetStart":"CAE_ASSET_START"});
  const descriptor=root.ChatArchiveProviders.legacy;
  function monitorItem(item){
    const iso=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<8640000000000?new Date(v*1000).toISOString():v;
    return {...item,updated:iso(item.updated),created:iso(item.created),projectMembershipKnown:item.containerObserved===true};
  }
  root.ChatArchiveJobProfile=Object.freeze({descriptor,monitorItem,exportResources:'stream',legacyVault:true,storage:()=>root.ChatArchiveStorageProfile,writer:()=>root.ChatArchiveVault,renderer:()=>root.ChatArchiveNormalize,networkState:()=>root.ChatArchiveSync?._state?.(),networkBusy:()=>root.ChatArchiveSync?.isRunning?.(),deferNetwork:t=>root.ChatArchiveSync?.deferNetwork?.(t),wire,matches:root.ChatArchiveProviders.isLegacyUrl,verified:root.ChatArchiveProviders.verified,normalizedItem,layout,addProject,containerSpecs,planManualContext,captureManual,manualChat});
  root.CAEProviderJobProfiles ||= Object.create(null);root.CAEProviderJobProfiles[descriptor.id]=root.ChatArchiveJobProfile;
})(globalThis);
