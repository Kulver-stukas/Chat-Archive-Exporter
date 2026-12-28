/* Wire bindings for the verified read bridge. No legacy API assumptions. */
(function(root){'use strict';
 const descriptor=root.ChatArchiveProviders.get('claude'),C=root.ChatArchiveProviderContracts;
 // The provider exposes active project files and only a partial artifact listing.
 function projectCatalog(result,account,scope){
  if(result.complete!==false||result.coverage?.projectSources!=='active'||!Array.isArray(result.warnings))
   throw Error('Invalid project inventory.');
  const records=[],sources=[];
  for(const row of result.items){
   scope(row);
   if(row.identityConflict)throw Error('Ambiguous project identity.');
   const project=row.projectId;
   for(const p of row.placements||[]){
    scope(p);
    if(p.projectId!==project)throw Error('Project placement changed.');
   }
   if(project){
    if(!row.fileId||!['project-doc:'+row.fileId,'project-file:'+row.fileId].includes(row.id))
     throw Error('Invalid project source.');
    sources.push({record:row.id,project,projectName:row.project,source:row.fileId,file:row.fileId,
     kind:row.kind,name:row.name,size:row.size,mime:row.mime,created:row.created});
   }else if(!['native:'+row.fileId,'legacy:'+row.fileId].includes(row.id))throw Error('Missing project scope.');
   records.push({blocked:row.requestable!==true,id:row.id,file:row.fileId,name:row.name,kind:row.kind,origin:row.origin,size:row.size,
    mime:row.mime,created:row.created,updated:row.updated,representation:row.representation,locations:[],gallery:[]});
  }
  const page=x=>['observed_page','first_page','unavailable'].includes(x)?x:'unavailable';
  return {records,sources,folders:[],coverage:{library:'partial',projects:'partial',conflicts:0,
   native:page(result.coverage.nativeArtifacts),legacy:page(result.coverage.legacyArtifacts)}};
 }
 function catalogRoute(row,refs){
  if(row.blocked||row.representation!=='original'||row.id!=='project-file:'+row.file||
     !Number.isSafeInteger(row.size)||!row.mime||refs.length!==1||refs[0].file!==row.file)return null;
  return {projectId:refs[0].project,cap:8*1024*1024};
 }
 async function catalogBytes(row,route,transport,auth,guard){
  const {projectId}=route;
  const resource={id:row.id,fileId:row.file,projectId,placements:[{projectId}],representation:'original',
   requestable:true,mime:row.mime,size:row.size};
  await guard();
  const {result}=await transport.readBound(auth,'resourceRead',{resource});
  return root.CAEResourceCatalog.payload(resource,result,route.cap);
 }
 root.CAEProviderJobProfiles ||= Object.create(null);
 root.CAEProviderJobProfiles[descriptor.id]=Object.freeze({descriptor,projectCatalog,catalogRoute,catalogBytes,exportResources:'catalog',captureMetadata:true,allowPartialAppend:true,storage:()=>root.CAEProviderStorageProfiles[descriptor.id].profile,writer:()=>root.CAEProviderStorageProfiles[descriptor.id].writer(),renderer:()=>root.ChatArchiveMarkdown.createRenderer({providerId:descriptor.id,displayName:descriptor.displayName,defaultSource:c=>'https://claude.ai/chat/'+c.id,mapSandboxLinks:s=>s}),wire:Object.freeze({status:'CAE_STATUS',list:'CAE_LIST',chat:'CAE_GET_CHAT',observation:'CAE_OBSERVE_CONVERSATION',workspaceSnapshot:'CAE_CONTEXT',libraryInventory:'CAE_LIBRARY_INVENTORY',resourceRead:'CAE_RESOURCE_READ'}),matches:descriptor.matchesUrl,verified:(s,a)=>C.verifiedScope(s,descriptor.id,a)});
})(globalThis);
