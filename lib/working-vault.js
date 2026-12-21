/* Developer surface for an isolated Working Vault. No default root and no
 * implicit migration, deletion, or assignment to normal archive jobs. */
(function(root){
 'use strict';
 const F=root.CAEVaultV3FSA,A=root.CAEArtifactObservation,C=root.CAECSDArtifact;
 const key='cae.tools.developerMode.v1',limit=16*1024*1024;
 const requireThat=(condition,message)=>{if(!condition)throw Error(message);};
 const address=(provider,account,id)=>A.identity({providerId:provider,workspaceId:account,kind:'cae.conversation',namespace:null,artifactId:id});
 async function enabled(){
  requireThat((await chrome.storage.local.get(key))[key]===true,'Enable Developer mode.');
 }
 async function inspect(port,id){
  const r=await port.read(id);
  if(r.state==='missing')return {state:'missing',items:[],resources:[]};
  requireThat(r.state==='verified','Unverified generation. Restore an exact copy.');
  const d=r.record.artifact,g=d.content.data,path=g.paths.find(p=>p.leaf===g.active);
  root.CAEConversationObservation.validate(d,id);
  const elements=new Map(d.elements.map(e=>[e.id,e.data]));
  const items=path.items.map(({elementId,variantId})=>{
   const e=elements.get(elementId),v=e.variants.find(x=>x.id===variantId);
   return {elementId,variantId,sourceId:e.sourceId,role:v.value.role};
  });
  const resources=[];
  for(const item of items){
   const message=elements.get(item.elementId).variants.find(v=>v.id===item.variantId).value;
   for(const b of message.structuredBlocks||[]){
    const version=b.nativeEvidence?.providerRevision;
    if(b.type!=='native_document'||!version||!b.providerDocumentId||!b.observationId)continue;
    resources.push({item,resource:{id:'frame:'+A.digest([b.providerDocumentId,version,b.observationId]),fileId:b.providerDocumentId,
     name:'Frame '+version+'.html',version,observationId:b.observationId,leaf:g.active,updated:d.revision.providerUpdated,
     representation:'compiled_html',placements:[{chatId:id.artifactId,messageId:item.sourceId}]}});
   }
  }
  for(const resource of d.extensions.find(x=>x.type==='cae.conversation.path_context'&&x.version===1)?.data.resources||[]){
   if(!resource.requestable||resource.identityConflict||!['original','extracted_text','observed_output'].includes(resource.representation))continue;
   for(const placement of resource.placements){
    if(!placement.messageId||placement.chatId!==id.artifactId)continue;
    const matches=items.filter(x=>x.sourceId===placement.messageId);
    const attached=matches.filter(x=>elements.get(x.elementId).variants.find(v=>v.id===x.variantId).value.attachments?.some(a=>a.resourceId===resource.id));
    if(attached.length!==1)continue;
    const item=attached[0],message=elements.get(item.elementId).variants.find(v=>v.id===item.variantId).value;
    const attachment=message.attachments.find(a=>a.resourceId===resource.id);
    const occurrence=root.ChatArchiveProviderContracts.resourceOccurrence({id:id.artifactId,branchNode:g.active,updated:d.revision.providerUpdated,messages:[message]},attachment);
    if(!occurrence)continue;
    resources.push({item,resource:{...resource,placements:[placement],occurrence,leaf:g.active,updated:d.revision.providerUpdated}});
   }
  }
  return {state:'verified',revision:r.revision,leaf:g.active,items,resources,coverage:d.coverage};
 }
 // Payload and placement form a single immutable commit. The address includes
 // the observed variant and representation, even for identical payload bytes.
 async function append(port,id,request,read,check){
  const snapshot=await inspect(port,id);
  requireThat(snapshot.state==='verified'&&snapshot.revision===request.revision,'Inspect this revision again.');
  const item=snapshot.items.find(x=>x.elementId===request.elementId&&x.variantId===request.variantId);
  requireThat(item,'Selected message variant unavailable.');
  const found=snapshot.resources.find(x=>x.item===item&&x.resource.id===request.resourceId);
  requireThat(!request.resourceId||found,'Resource is outside the selected message.');
  const resource=found?.resource;
  if(resource?.representation==='original')requireThat(Number.isSafeInteger(resource.size)&&resource.size>=0&&resource.size<=limit,'Original exceeds the 16 MiB limit.');
  const target={kind:'artifact',identity:id,revisionId:snapshot.revision,elementId:item.elementId};
  // Reuse only an exact occurrence of a versioned publication, a scoped
  // upload or extracted text. A VM path is an observation, not a version.
  const stable=resource&&resource.representation!=='observed_output';
  const placement={leaf:snapshot.leaf,variantId:item.variantId,sourceId:item.sourceId,
   resourceId:resource?.id||null,providerVersion:resource?.version||null,providerFile:resource?.fileId||null};
  const fixed=stable?{...id,kind:'cae.storage.binary',artifactId:A.digest({target,placement,representation:resource.representation})}:null;
  if(fixed){
   const copy=await port.read(fixed);
   requireThat(copy.state!=='corrupt','Restore the saved representation first.');
   if(copy.state==='verified'){
    const d=copy.record.artifact,link=d.relations.find(x=>x.id==='placement'),binary=d.content.data;
    requireThat(d.content.type===fixed.kind&&link?.type==='cae.attachment.placement'&&link.version===1&&
     A.canonical(link.target)===A.canonical(target)&&link.data.representation===resource.representation&&
     Object.keys(placement).every(k=>link.data[k]===placement[k])&&(await port.resolve(copy.record)).complete,
     'Unverified saved placement.');
    await check();
    return {state:'skipped',revision:copy.revision,sha256:binary.sha256,bytes:binary.bytes,representation:resource.representation};
   }
  }
  const result=await read(resource);
  requireThat(result&&typeof result.base64==='string'&&result.base64.length<=Math.ceil(limit/3)*4,'Missing or oversized representation.');
  const bytes=Uint8Array.from(atob(result.base64),c=>c.charCodeAt(0));
  requireThat(bytes.length===result.bytes&&bytes.length<=limit,'Representation length changed.');
  if(resource){
   requireThat(result.id===resource.id&&result.representation===resource.representation,'Representation changed.');
   if(['original','observed_output'].includes(result.representation))requireThat(result.mime===resource.mime&&result.bytes===resource.size,'Original metadata changed.');
  }else requireThat(result.representation==='user_copy','Only explicit local copies may be added manually.');
  const sha256=F.sha(bytes),data={...placement,representation:result.representation,name:String(resource?.name||result.name||'copy').slice(0,240),
   mime:String(result.mime||'application/octet-stream').slice(0,160)};
  const identity=fixed||{...id,kind:'cae.storage.binary',artifactId:A.digest({target,data,sha256})};
  const record=C.encode(A.make({identity,coverage:Object.fromEntries(A.dimensions.map(k=>[k,null])),
   content:{type:identity.kind,version:1,data:{bytes:bytes.length,sha256,base64:result.base64}},
   relations:[{id:'placement',type:'cae.attachment.placement',version:1,ownership:resource?'provider':'local',
    data,requiredFor:['verify','publish'],from:null,target}]}));
  await check();
  const existing=await port.read(identity);
  if(existing.state==='verified')requireThat(C.serialize(existing.record)===C.serialize(record),'Representation conflict.');
  const saved=await port.publish(record,{expectedRevision:existing.revision,requireComplete:true,check});
  requireThat(['saved','skipped'].includes(saved.status),saved.code||'Representation conflict.');
  const verified=await port.read(identity,saved.revision);
  requireThat(verified.state==='verified'&&C.serialize(verified.record)===C.serialize(record)&&(await port.resolve(verified.record)).complete,'Representation readback failed.');
  return {state:saved.status,revision:saved.revision,sha256,bytes:bytes.length,representation:data.representation};
 }
 async function run(o){
  await enabled();
  const {provider,account,tabId,action,handle,rootId}=o,store=root.ChatArchiveManualStore;
  const job=root.CAEProviderJobProfiles?.[provider];
  requireThat(job?.storage?.().validAccount(account)&&Number.isInteger(tabId)&&store.validId(handle),'Verify the provider and workspace.');
  const dir=await store.directory(handle);
  requireThat(dir?.kind==='directory','Choose a separate Working Vault.');
  const transport=root.ChatArchiveJobTransport.forProvider(provider),auth={accountId:account,tabId,forceStatus:true};
  async function current(){
   const t=await transport.verifyTab(auth);
   try{return t.scope.currentId;}finally{t.rpc.close();}
  }
  const chatId=await current(),id=address(provider,account,chatId||'workspace');
  const writer=job.writer(),access={development:true,dir,writer,check:async()=>{}};
  const rt=root.CAEVaultV3Runtime.create();
  if(action==='initialize'){
   const marker=await F.initialize(access,id);
   return {state:'initialized',rootId:marker.root_id};
  }
  if(action!=='open'){
   requireThat(typeof rootId==='string'&&rootId,'Open the Working Vault again.');
   access.rootId=rootId;
  }
  const opened=await F.opened(id,access);
  if(action==='open')return {state:'connected',rootId:opened.rootId};
  const port=await rt.bind(id,access);
  if(action==='inventory'){
   let r=await port.generationInventory();
   if(r.state==='stale')r=await port.generationInventory({restart:true});
   return {state:r.state,run:r.run,progress:r.progress,deletionAuthorized:false};
  }
  if(action==='review'){
   const report=await rt.reviewRetention(id,access,'mirror');
   return {state:report.state,counts:report.counts,gaps:report.gaps.map(x=>x.code).slice(0,10),deletionAuthorized:false};
  }
  const check=async()=>{await enabled();await opened.assertBound();requireThat(await current()===chatId,'Conversation changed.');};
  if(action==='restore'){
   const backup=await store.directory(o.file);
   requireThat(backup?.kind==='file'&&/^[a-f0-9]{64}\.csd\.json$/.test(backup.name),'Select an exact generation file.');
   const f=await backup.getFile();
   requireThat(f.size<=48*1024*1024,'Backup is too large.');
   const bytes=new Uint8Array(await f.arrayBuffer()),record=C.parse(F.decode(bytes)),source=record.artifact.identity;
   requireThat(source.providerId===provider&&source.workspaceId===account&&source.namespace===null,'Foreign workspace or namespace.');
   await check();
   return port.recoverExact(source,backup.name.slice(0,64),bytes,{check:enabled});
  }
  requireThat(chatId,'Open a saved conversation first.');
  if(action==='save'){
   const {result}=await transport.readBound(auth,'observation',{chat:{id:chatId},scope:'selected_path',purpose:'current',requireCurrent:true});
   const graph=root.CAEConversationObservation.validate(result,id).content.data;
   requireThat(graph.activeEvidence==='provider'&&graph.active,'Wait for a stable selected path.');
   await check();
   const state=await root.ChatArchiveManualJobs.submitTyped({development:true,provider,tabId,identity:id,
    requestId:crypto.randomUUID(),selection:{scope:'selected_path',leaf:graph.active}},dir);
   return {state:state.status,job:state.id};
  }
  if(action==='inspect'){
   const s=await inspect(port,id);
   return {...s,chatId,resources:job.wire.resourceRead?s.resources.map(x=>({item:x.item,id:x.resource.id,name:x.resource.name,representation:x.resource.representation})):[]};
  }
  if(action==='readable'){
   requireThat(chatId===o.chatId&&['md','html'].includes(o.format),'Inspect the current conversation first.');
   const source=await port.read(id);
   requireThat(source.state==='verified'&&source.revision===o.revision,'Saved revision changed. Inspect again.');
   const output=await store.directory(o.file);
   requireThat(output?.kind==='directory','Choose a separate readable folder.');
   const {title,projectId,projectName}=source.record.artifact.metadata;
   await check();
   const result=await rt.reconcileReadable(id,access,{dir:output,check:enabled},o.format,{title,projectId,projectName},
    {protectEdits:true,expectedRevision:o.revision});
   return {state:result.state,revision:result.revision,sha256:result.sha256,format:o.format};
  }
  if(action==='append'){
   requireThat(chatId===o.chatId,'Conversation changed.');
   return append(port,id,o,async resource=>{
    if(resource){
     requireThat(job.wire.resourceRead,'Original retrieval unavailable.');
     const {result}=await transport.readBound(auth,'resourceRead',{resource});
     return result;
    }
    const file=await store.directory(o.file);
    requireThat(file?.kind==='file','Select a local copy.');
    const f=await file.getFile();requireThat(f.size<=limit,'Local copy exceeds 16 MiB.');
    const b=new Uint8Array(await f.arrayBuffer());let raw='';
    for(let i=0;i<b.length;i+=8192)raw+=String.fromCharCode(...b.subarray(i,i+8192));
    return {base64:btoa(raw),bytes:b.length,mime:f.type,name:f.name,representation:'user_copy'};
   },check);
  }
  throw Error('Unknown Working Vault operation.');
 }
 root.CAEWorkingVault=Object.freeze({inspect,append,run});
})(globalThis);
