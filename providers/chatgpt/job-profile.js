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
  function monitorItem(item){
    const iso=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<8640000000000?new Date(v*1000).toISOString():v;
    return {...item,updated:iso(item.updated),created:iso(item.created),projectMembershipKnown:item.containerObserved===true};
  }
  root.ChatArchiveJobProfile=Object.freeze({descriptor,monitorItem,exportResources:'stream',legacyVault:true,storage:()=>root.ChatArchiveStorageProfile,writer:()=>root.ChatArchiveVault,renderer:()=>root.ChatArchiveNormalize,networkState:()=>root.ChatArchiveSync?._state?.(),networkBusy:()=>root.ChatArchiveSync?.isRunning?.(),deferNetwork:t=>root.ChatArchiveSync?.deferNetwork?.(t),wire,matches:root.ChatArchiveProviders.isLegacyUrl,verified:root.ChatArchiveProviders.verified,normalizedItem,layout,addProject,containerSpecs,observeContext,captureManual});
  root.CAEProviderJobProfiles ||= Object.create(null);root.CAEProviderJobProfiles[descriptor.id]=root.ChatArchiveJobProfile;
})(globalThis);
