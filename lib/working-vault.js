(function(root){
 'use strict';
 const F=root.CAEVaultV3FSA,A=root.CAEArtifactObservation,C=root.CAECSDArtifact;
 const key='cae.tools.developerMode.v1',limit=16*1024*1024;
 const requireThat=(condition,message)=>{if(!condition)throw Error(message);};
 const address=(provider,account,id)=>A.identity({providerId:provider,workspaceId:account,kind:'cae.conversation',namespace:null,artifactId:id});
 async function enabled(){
  requireThat((await chrome.storage.local.get(key))[key]===true,'Enable Developer mode.');
 }
 async function inspect(port,id,revision=null){
  const r=await port.read(id,revision);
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
   if(id.providerId==='chatgpt'&&item.role==='user'){
    for(const a of message.attachments||[]){
     if(a.origin!=='uploaded'||!a.fileId||a.sandboxPath||a.messageId!==item.sourceId||!a.key)continue;
     const occurrence=root.ChatArchiveProviderContracts?.resourceOccurrence({id:id.artifactId,branchNode:g.active,updated:d.revision.providerUpdated,messages:[message]},a);
     if(!occurrence)continue;
     const rid='upload:'+A.digest(occurrence);
     if(resources.some(r=>r.resource.id===rid))continue;
     resources.push({item,selectionId:root.ChatArchiveExportSelection?.attachmentId(message,a),resource:{id:rid,stream:a,occurrence,fileId:a.fileId,name:a.name||'upload',
      mime:a.mimeType||'application/octet-stream',size:a.sizeBytes,representation:'original'}});
    }
   }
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
    resources.push({item,selectionId:root.ChatArchiveExportSelection?.attachmentId(message,attachment),resource:{...resource,placements:[placement],occurrence,leaf:g.active,updated:d.revision.providerUpdated}});
   }
  }
  return {state:'verified',revision:r.revision,leaf:g.active,pathScope:g.scope,archivable:g.activeEvidence==='provider'&&d.coverage.dialogue===true&&d.coverage.metadata!==false&&
   d.extensions.some(x=>x.type==='cae.conversation.path_context'&&x.version===1&&x.data.purpose==='archive'),title:d.metadata.title,created:d.metadata.created??null,items,resources,coverage:d.coverage};
 }
 const BINARY='cae.storage.binary',PLACEMENT='cae.storage.placement';
 const coverage=()=>Object.fromEntries(A.dimensions.map(k=>[k,null]));
 // Resolve a sealed binary only in the caller's scope. Older inline records
 // stay immutable and are still read through their original placement.
 async function binaryFor(port,d){
  if(d.identity.kind===BINARY)return d.content.data;
  const ref=d.relations.find(r=>r.id==='blob'),v=d.content.data;
  requireThat(d.identity.kind===PLACEMENT&&ref?.type==='cae.attachment.blob'&&
   ref.target.identity.kind===BINARY&&ref.target.identity.artifactId===v.sha256&&
   ref.target.revisionId&&ref.target.elementId===null,'Invalid binary reference.');
  const r=await port.read(ref.target.identity,ref.target.revisionId),b=r.record?.artifact.content.data;
  requireThat(r.state==='verified'&&b.sha256===v.sha256&&b.bytes===v.bytes,'Missing or changed bytes.');
  return b;
 }
 // Resolve prior receipts without moving them or mutating either generation.
 // Only a verified occurrence shared by both selected paths may be projected.
 function stableKey(item,r){
  if(!r.fileId||!item.variantId||!item.sourceId)return null;
  if(r.representation==='compiled_html'){if(!r.version||!r.observationId)return null;}
  else if(!['original','extracted_text'].includes(r.representation)||item.role!=='user'||
    !(r.stream?.origin==='uploaded'||r.origin==='uploaded'))return null;
  return A.digest([item.elementId,item.variantId,item.sourceId,r.fileId,r.version||null,
   r.representation,r.observationId||null,r.size??null,r.mime||null,r.occurrence?.key||null]);
 }
 function addressKey(item,r){return A.digest([item.elementId,item.variantId,r.id,r.representation]);}
 async function inherited(port,id,current,provided=null){
  const resolved=new Map(),ambiguous=new Set(),direct=new Set(),eligible=new Map();
  for(const x of current.resources){
   const k=stableKey(x.item,x.resource);
   if(k)eligible.set(k,eligible.has(k)?null:x);
  }
  if(!eligible.size)return {resolved,ambiguous};
  const entries=provided||[];
  if(!provided){
   for await(const page of port.scanHeads(PLACEMENT))for(const row of page.rows){
    const result=await port.read(row.identity,row.revision);
    requireThat(result.state==='verified','Unverified attachment receipt.');
    const link=result.record.artifact.relations.find(x=>x.id==='placement');
    if(link&&A.sameIdentity(link.target.identity,id))entries.push({row,target:link.target,data:link.data});
   }
  }
  const history=new Map();
  for(const entry of entries){
   const {row,target,data}=entry;
   if(row.identity.kind!==PLACEMENT||!A.sameIdentity(target.identity,id)||!data.providerFile||
     !['original','extracted_text','compiled_html'].includes(data.representation))continue;
   if(target.revisionId===current.revision){
    direct.add(A.digest([target.elementId,data.variantId,data.resourceId,data.representation]));continue;
   }
   if(!current.items.some(x=>x.elementId===target.elementId&&x.variantId===data.variantId&&x.sourceId===data.sourceId))continue;
   if(!history.has(target.revisionId)){
    const old=await inspect(port,id,target.revisionId);
    requireThat(old.state==='verified'&&old.revision===target.revisionId,'Historical conversation unavailable.');
    if(history.size>=8)history.delete(history.keys().next().value);
    history.set(target.revisionId,old);
   }
   const old=history.get(target.revisionId);
   const prior=old.resources.filter(({item,resource:r})=>item.elementId===target.elementId&&
    item.variantId===data.variantId&&item.sourceId===data.sourceId&&r.id===data.resourceId&&
    r.fileId===data.providerFile&&(r.version||null)===data.providerVersion&&r.representation===data.representation);
   if(old.leaf!==data.leaf||prior.length!==1)continue;
   const k=stableKey(prior[0].item,prior[0].resource),x=eligible.get(k);
   if(!x)continue;
   const saved=await port.read(row.identity,row.revision);
   requireThat(saved.state==='verified'&&(await port.resolve(saved.record)).complete,'Invalid historical attachment.');
   const d=saved.record.artifact,link=d.relations.find(l=>l.id==='placement');
   const {leaf,variantId,sourceId,resourceId,providerVersion,providerFile,representation}=data;
   const expected=A.digest({target,placement:{leaf,variantId,sourceId,resourceId,providerVersion,providerFile},representation});
   requireThat(link?.type==='cae.attachment.placement'&&link.version===1&&expected===d.identity.artifactId&&
    A.canonical(link.target)===A.canonical(target)&&A.canonical(link.data)===A.canonical(data),'Historical placement mismatch.');
   const body=await binaryFor(port,d),key=addressKey(x.item,x.resource);
   const bytes=Uint8Array.from(atob(body.base64),c=>c.charCodeAt(0));
   requireThat(bytes.length===body.bytes&&root.ChatArchiveHash.hex(bytes)===body.sha256,'Historical binary mismatch.');
   if(representation==='original'&&(x.resource.size!==body.bytes||x.resource.mime!==data.mime))continue;
   const prev=resolved.get(key);
   if(prev&&prev.sha256!==body.sha256){ambiguous.add(key);resolved.delete(key);}
   else if(!ambiguous.has(key))resolved.set(key,{row,target,sha256:body.sha256,bytes:body.bytes,sourceRevision:target.revisionId,
    data:{...data,leaf:current.leaf,resourceId:x.resource.id},inherited:true});
  }
  for(const k of direct){resolved.delete(k);ambiguous.delete(k);}
  return {resolved,ambiguous};
 }
 async function reuse(port,id,snapshot,item,resource,index){
  if(!stableKey(item,resource))return null;
  const {resolved,ambiguous}=index||await inherited(port,id,snapshot),key=addressKey(item,resource);
  requireThat(!ambiguous.has(key),'Conflicting historical bytes. Review the attachment.');
  const hit=resolved.get(key);if(!hit)return null;
  const saved=await port.read(hit.row.identity,hit.row.revision);
  requireThat(saved.state==='verified','Historical placement unavailable.');
  return {...await binaryFor(port,saved.record.artifact),mime:hit.data.mime,representation:resource.representation,id:resource.id};
 }
 function placementAddress(id,snapshot,item,resource){
  const target={kind:'artifact',identity:id,revisionId:snapshot.revision,elementId:item.elementId};
  // Reuse only an exact occurrence of a versioned publication, a scoped
  // upload or extracted text. A VM path is an observation, not a version.
  const stable=resource&&resource.representation!=='observed_output';
  const placement={leaf:snapshot.leaf,variantId:item.variantId,sourceId:item.sourceId,
   resourceId:resource?.id||null,providerVersion:resource?.version||null,providerFile:resource?.fileId||null};
  const fixed=stable?{...id,kind:'cae.storage.binary',artifactId:A.digest({target,placement,representation:resource.representation})}:null;
  return {target,placement,fixed};
 }
 // Shared by explicit acquisition and the read-only manual queue check.
 // A blob alone never proves an attachment at a given path and revision.
 async function readPlacement(port,{target,placement,fixed},resource){
  let copy=await port.read({...fixed,kind:PLACEMENT});
  if(copy.state==='missing')copy=await port.read(fixed); // legacy inline
  if(copy.state==='missing')return null;
  requireThat(copy.state==='verified','Restore the saved representation first.');
  const d=copy.record.artifact,links=d.relations.filter(x=>x.id==='placement'),link=links[0];
  requireThat(d.content.type===d.identity.kind&&links.length===1&&link.type==='cae.attachment.placement'&&link.version===1&&
   A.canonical(link.target)===A.canonical(target)&&link.data.representation===resource.representation&&
   Object.keys(placement).every(k=>link.data[k]===placement[k])&&(await port.resolve(copy.record)).complete,
   'Unverified saved placement.');
  const binary=await binaryFor(port,d);
  if(resource.representation==='original'){
   requireThat(link.ownership==='provider'&&binary.bytes===resource.size&&link.data.mime===resource.mime&&
    typeof binary.base64==='string'&&binary.base64.length<=Math.ceil(limit/3)*4,'Original metadata changed.');
   const bytes=Uint8Array.from(atob(binary.base64),c=>c.charCodeAt(0));
   requireThat(bytes.length===binary.bytes&&F.sha(bytes)===binary.sha256,'Original bytes changed.');
  }
  return {state:'skipped',revision:copy.revision,sha256:binary.sha256,bytes:binary.bytes,representation:resource.representation};
 }
 const userOriginal=x=>x.resource.representation==='original'&&x.item.role==='user';
 // Review only direct placements at the acknowledged revision, including on
 // recovery. Do not acquire, infer an alias or scan other conversations.
 async function reviewOriginals(port,id,revision,check){
  await check();
  const snapshot=await inspect(port,id,revision);
  requireThat(snapshot.state==='verified'&&snapshot.revision===revision,'Conversation receipt unavailable.');
  const rows=snapshot.resources.filter(userOriginal),keys=new Set(),duplicates=new Set();
  for(const {item,resource} of rows){
   const k=addressKey(item,resource);
   if(keys.has(k))duplicates.add(k);
   keys.add(k);
  }
  const stats={verified:0,missing:0,unchecked:0};
  let budget=64*1024*1024,left=10;
  for(const {item,resource} of rows){
   const n=resource.size;
   if(!left||!stableKey(item,resource)||duplicates.has(addressKey(item,resource))||
    !Number.isSafeInteger(n)||n<0||n>limit||n>budget){stats.unchecked++;continue;}
   await check();left--;budget-=n;
   const proof=await readPlacement(port,placementAddress(id,snapshot,item,resource),resource);
   stats[proof?'verified':'missing']++;
  }
  await check();
  return stats;
 }
 // Manual original acquisition is a separate, positively selected operation.
 // Only digests and sizes travel with the accepted dialogue intents.
 const stale=()=>{throw Object.assign(Error('Original selection changed. Review saved uploads again.'),{code:'UPLOAD_REVIEW'});};
 const digestKey=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 const originalPolicy=(id,created)=>root.ChatArchiveExportSelection.archivePolicy(id.providerId,id.workspaceId,id.artifactId,created);
 async function originalRows(port,id,rootId,previous=null){
  const snapshot=await inspect(port,id);
  if(snapshot.state!=='verified')return {reason:'save path first',rows:[]};
  const {revision,leaf,created}=snapshot;
  if(snapshot.pathScope!=='selected_path'||!snapshot.archivable)return {reason:'save a complete path first',rows:[]};
  const policy=await originalPolicy(id,created);
  const {choice,stamp}=policy;
  if(policy.reason)return {snapshot,stamp,reason:policy.reason,rows:[]};
  // Background continuation can carry only an already verified direct
  // placement. A changed leaf never grants permission to fetch new files.
  const continuation=choice&&choice.branch!==leaf&&previous&&
   snapshot.items.some(x=>x.sourceId===choice.branch);
  let selected=null,excluded=new Set();
  if(choice!==undefined){
   const valid=a=>Array.isArray(a)&&a.every(x=>Array.isArray(x)&&x.length===2&&x.every(digestKey));
   if(!choice||choice.schema!==1||choice.invalid||choice.review!==0||(choice.branch!==leaf&&!continuation)||
    !valid(choice.files)||!valid(choice.excludedFiles))return {snapshot,stamp,reason:'review Current files again',rows:[]};
   selected=new Set(choice.files.map(x=>x[0]));excluded=new Set(choice.excludedFiles.map(x=>x[0]));
  }
  const source=snapshot.resources.filter(userOriginal),seen=new Set(),duplicates=new Set();
  for(const {selectionId} of source){
   if(seen.has(selectionId))duplicates.add(selectionId);
   seen.add(selectionId);
  }
  const rows=[];let filtered=0;
  for(const x of source){
   const {item,resource:r,selectionId}=x;
   if(excluded.has(selectionId)||selected&&!selected.has(selectionId)){filtered++;continue;}
   if(!digestKey(selectionId)||duplicates.has(selectionId)||
    !stableKey(item,r)||!r.occurrence||r.occurrence.conversationId!==id.artifactId||r.occurrence.branchNode!==leaf||
    !Number.isSafeInteger(r.size)||r.size<0||r.size>limit)continue;
   const key=A.digest([rootId,id,revision,selectionId,addressKey(item,r),stableKey(item,r),r.occurrence]);
   rows.push({...x,key});
  }
  const token=A.digest([rootId,id,revision,stamp,rows.map(x=>x.key)]);
  return {snapshot,stamp,token,rows,filtered,continuation,omitted:source.length-rows.length};
 }
 async function prepareOriginals(port,ids,rootId,review){
  requireThat(Array.isArray(review)&&review.length&&review.length<=10,'Select files on saved paths first.');
  const plans=[];let bytes=0,count=0;
  for(const [n,group] of review.entries()){
   const id=ids[n];
   if(!group||group.chatId!==id.artifactId||!Array.isArray(group.keys)||!group.keys.length||
    (count+=group.keys.length)>10||new Set(group.keys).size!==group.keys.length)stale();
   const {snapshot,token,rows}=await originalRows(port,id,rootId);
   if(!token||group.token!==token)stale();
   const files=group.keys.map(key=>{
    const x=rows.find(r=>r.key===key);
    if(!x)stale();
    bytes+=x.resource.size;
    return {key,size:x.resource.size};
   });
   requireThat(bytes<=64*1024*1024,'Select at most 64 MiB of originals.');
   plans.push({revision:snapshot.revision,token,files});
  }
  return plans;
 }
 // Build the transfer list only from the verified generation, never from
 // untrusted panel URLs. A retry reuses the staged path and byte checkpoints.
 // Dedicated transport per monitor capture. The manual export RPC can be
 // serving a different account, so it cannot be borrowed by an alarm.
 async function monitorOriginal(o,id,r,guard){
  const transport=root.ChatArchiveJobTransport.forProvider(o.provider);
  const options={tabId:o.tabId,accountId:o.account,timeout:120000,recover:true,includeBackground:true};
  await guard();
  if(!r.stream)return (await transport.readBound(options,'resourceRead',{resource:r})).result;
  const {rpc,tabId}=await transport.findVerified(options);
  try{
   const a={...r.stream,conversationId:id.artifactId,occurrence:r.occurrence,localPath:'attachments/upload'};
   const channel={start:async args=>{await guard();return rpc.call('attachmentStart',{...args,expectedAccountId:o.account});},
    read:async()=>{await guard();return rpc.call('sourceRead');},close:()=>rpc.call('sourceClose')};
   const {blob,result}=await root.ChatArchiveManualAttachments.receive(a,{transport:channel,maxBytes:limit});
   if(result.sizeMatches!==true)throw Object.assign(Error('Original size changed.'),{code:'ATTACHMENT_CHANGED'});
   const after=await transport.verifyTab({tabId,accountId:o.account,forceStatus:true});
   after.rpc.close();await guard();
   const data=new Uint8Array(await blob.arrayBuffer());let raw='';
   for(let i=0;i<data.length;i+=8192)raw+=String.fromCharCode(...data.subarray(i,i+8192));
   return {id:r.id,representation:'original',mime:r.mime,bytes:data.length,base64:btoa(raw)};
  }finally{rpc.close();}
 }
 async function archiveOriginals(port,intent,revision,check,read,store,jobId,previous=null){
  await check();
  const {identity:id,rootId,selection}=intent;
  const {snapshot,rows,token,stamp,reason,filtered=0,omitted=0}=await originalRows(port,id,rootId,previous);
  const stats={verified:0,missing:0,unchecked:0};
  if(!snapshot||snapshot.revision!==revision||stamp!==selection.archive)
   return {stats:{...stats,unchecked:Math.max(1,snapshot?.resources.filter(userOriginal).length||0)},filtered:0};
  const count=snapshot.resources.filter(userOriginal).length;
  if(reason){
   const review=reason.startsWith('review');
   return {stats:{...stats,unchecked:review?count:0},filtered:review?0:count};
  }
  const files=[];let remaining=64*1024*1024;
  for(const x of rows){
   if(files.length===10||x.resource.size>remaining)continue;
   remaining-=x.resource.size;files.push({key:x.key,size:x.resource.size});
  }
  if(files.length){
   const pin={...intent,selection:{...selection,uploads:{token,revision,files}}};
   Object.assign(stats,await deliverOriginals(port,pin,check,read,store,jobId,previous));
  }
  stats.unchecked+=omitted-filtered+rows.length-files.length;
  return {stats,filtered};
 }
 async function deliverOriginals(port,intent,check,read,store,jobId,previous=null){
  const {identity:id,rootId,selection:{uploads:plan}}=intent;
  const stats={verified:0,missing:0,unchecked:0};
  const remaining=()=>plan.files.length-stats.verified-stats.missing;
  try{
   const {snapshot,rows,token,stamp,continuation}=await originalRows(port,id,rootId,previous);
   if(token!==plan.token||snapshot.revision!==plan.revision)stale();
   const guard=async()=>{
    await check();
    if((await originalPolicy(id,snapshot.created)).stamp!==stamp)stale();
   };
   const prior=previous&&previous!==plan.revision?await inspect(port,id,previous):null;
   const extended=prior?.state==='verified'&&prior.archivable&&prior.pathScope==='selected_path'&&
    prior.items.length<=snapshot.items.length&&prior.items.every((x,i)=>A.digest(x)===A.digest(snapshot.items[i]));
   for(const {key,size} of plan.files){
    const x=rows.find(r=>r.key===key);
    if(!x||size!==x.resource.size)stale();
    const {item,resource}=x;
    const verify=async()=>{
     await guard();
     const head=await port.read(id);
     if(head.state!=='verified'||head.revision!==plan.revision)stale();
    };
    await verify();
    // Read only the immediate predecessor pinned by the monitor stage.
    // Require matching occurrence, variant and policy. Publish a NEW link.
    const direct={resolved:new Map(),ambiguous:new Set()};
    if(extended){
     const matches=prior.resources.filter(y=>userOriginal(y)&&y.selectionId===x.selectionId&&
      stableKey(y.item,y.resource)===stableKey(item,resource));
     if(matches.length===1){
      const old=matches[0],address=placementAddress(id,prior,old.item,old.resource);
      const proof=await readPlacement(port,address,old.resource);
      if(proof){
       const identity={...address.fixed,kind:PLACEMENT},saved=await port.read(identity);
       if(saved.state==='verified'&&saved.revision===proof.revision)
        direct.resolved.set(addressKey(item,resource),{row:{identity,revision:proof.revision},data:{mime:resource.mime}});
      }
     }
    }
    await append(port,id,{...item,revision:plan.revision,resourceId:resource.id},async r=>{
     if(continuation)stale();
     const entry='original:'+key;
     const load=()=>store.entry(jobId,entry);
     let saved=await load();
     if(!saved){
      await verify();
      const result=await read(r,verify);
      await verify();
      if(result.id!==r.id||result.representation!=='original'||result.mime!==r.mime||result.bytes!==size||
       typeof result.base64!=='string'||result.base64.length!==Math.ceil(size/3)*4)stale();
      const data=Uint8Array.from(atob(result.base64),c=>c.charCodeAt(0));
      if(data.length!==size)stale();
      await store.stageOriginal(jobId,intent.checksum,key,new Blob([data]),F.sha(data));
      saved=await load();
     }
     if(!saved||saved.intent!==intent.checksum||saved.entryId!==entry||saved.jobId!==jobId||
      !(saved.blob instanceof Blob)||saved.blob.size!==size)throw Error('Original checkpoint mismatch.');
     const data=new Uint8Array(await saved.blob.arrayBuffer());
     if(F.sha(data)!==saved.sha256)throw Error('Original checksum mismatch.');
     let raw='';
     for(let i=0;i<data.length;i+=8192)raw+=String.fromCharCode(...data.subarray(i,i+8192));
     await verify();
     return {id:r.id,representation:'original',mime:r.mime,bytes:size,base64:btoa(raw)};
    },guard,direct);
    await verify();
    const proof=await readPlacement(port,placementAddress(id,snapshot,item,resource),resource);
    requireThat(proof,'Original placement unavailable after publication.');
    stats.verified++;
   }
  }catch(e){
   if(['UPLOAD_REVIEW','ATTACHMENT_CHANGED','ATTACHMENT_UNAVAILABLE','ATTACHMENT_NOT_FOUND','INVALID_RESPONSE'].includes(e.code)){
    stats.unchecked=remaining();
   }else throw e;
  }
  return stats;
 }

 // Publish verified bytes before their placement. The placement address includes
 // the observed variant and representation, even for identical payload bytes.
 async function append(port,id,request,read,check,index=null){
  const snapshot=await inspect(port,id);
  requireThat(snapshot.state==='verified'&&snapshot.revision===request.revision,'Inspect this revision again.');
  const item=snapshot.items.find(x=>x.elementId===request.elementId&&x.variantId===request.variantId);
  requireThat(item,'Selected message variant unavailable.');
  const candidates=snapshot.resources.filter(x=>x.item===item&&x.resource.id===request.resourceId);
  requireThat(candidates.length<=1,'Ambiguous resource occurrence.');
  const found=candidates[0];
  requireThat(!request.resourceId||found,'Resource is outside the selected message.');
  const resource=found?.resource;
  if(resource?.representation==='original')requireThat(Number.isSafeInteger(resource.size)&&resource.size>=0&&resource.size<=limit,'Original exceeds the 16 MiB limit.');
  const {target,placement,fixed}=placementAddress(id,snapshot,item,resource);
  if(fixed){
   const proof=await readPlacement(port,{target,placement,fixed},resource);
   if(proof){await check();return proof;}
  }
  await check();
  const carried=resource&&await reuse(port,id,snapshot,item,resource,index);
  const result=carried||await read(resource);
  requireThat(result&&typeof result.base64==='string'&&result.base64.length<=Math.ceil(limit/3)*4,'Missing or oversized representation.');
  const bytes=Uint8Array.from(atob(result.base64),c=>c.charCodeAt(0));
  requireThat(bytes.length===result.bytes&&bytes.length<=limit,'Representation length changed.');
  if(resource){
   requireThat(result.id===resource.id&&result.representation===resource.representation,'Representation changed.');
   if(!carried&&resource.representation==='compiled_html'){
    requireThat(resource.version&&result.version===resource.version&&result.fileId===resource.fileId&&
      result.observationId===resource.observationId&&result.mime==='text/html','Exact publication version required.');
   }
   if(['original','observed_output'].includes(result.representation))requireThat(result.mime===resource.mime&&result.bytes===resource.size,'Original metadata changed.');
  }else requireThat(result.representation==='user_copy','Only explicit local copies may be added manually.');
  const sha256=F.sha(bytes),data={...placement,representation:result.representation,name:String(resource?.name||result.name||'copy').slice(0,240),
   mime:String(result.mime||'application/octet-stream').slice(0,160)};
  const identity={...id,kind:resource?PLACEMENT:BINARY,artifactId:fixed?.artifactId||A.digest({target,data,sha256})};
  const relations=[{id:'placement',type:'cae.attachment.placement',version:1,ownership:resource?'provider':'local',
    data,requiredFor:['verify','publish'],from:null,target}];
  const payload={bytes:bytes.length,sha256};
  if(resource){
   const {link}=await ensureOriginalBlob(port,id,payload,result.base64,check);
   relations.push(link);
  }else payload.base64=result.base64;
  const record=C.encode(A.make({identity,coverage:coverage(),content:{type:identity.kind,version:1,data:payload},relations}));
  await check();
  requireThat((await port.read(id)).revision===snapshot.revision,'Saved conversation changed.');
  const existing=await port.read(identity);
  if(existing.state==='verified')requireThat(C.serialize(existing.record)===C.serialize(record),'Representation conflict.');
  const saved=await port.publish(record,{expectedRevision:existing.revision,requireComplete:true,check});
  requireThat(['saved','skipped'].includes(saved.status),saved.code||'Representation conflict.');
  const verified=await port.read(identity,saved.revision);
  requireThat(verified.state==='verified'&&C.serialize(verified.record)===C.serialize(record)&&(await port.resolve(verified.record)).complete,'Representation readback failed.');
  return {state:saved.status,carried:!!carried,revision:saved.revision,sha256,bytes:bytes.length,representation:data.representation};
 }
 // Do not lock the source during rendering. Recheck receipts under its writer
 // guard at publication. Interrupted attempts leave reusable files only.
 // The blob belongs to the physical Vault and verified workspace. Chat and
 // inventory links share it, but neither link authorizes another acquisition.
 async function ensureOriginalBlob(port,id,payload,base64,check){
  const {sha256,bytes}=payload,identity={...id,kind:BINARY,artifactId:sha256};
  let blob=await port.read(identity);
  const reused=blob.state!=='missing';
  if(!reused){
   const b=C.encode(A.make({identity,coverage:coverage(),content:{type:BINARY,version:1,data:{bytes,sha256,base64}}}));
   const saved=await port.publish(b,{expectedRevision:null,requireComplete:true,check});
   if(saved.code==='VAULT_BUSY')throw Object.assign(Error('Vault writer busy.'),{code:saved.code});
   blob=await port.read(identity);
  }
  const a=blob.record?.artifact,d=a?.content.data;
  requireThat(blob.state==='verified'&&a.content.type===BINARY&&a.content.version===1&&
   d.sha256===sha256&&d.bytes===bytes&&!a.relations.length&&d.base64===base64,'Shared binary conflict.');
  return {reused,link:{id:'blob',type:'cae.attachment.blob',version:1,ownership:'provider',data:{sha256},
   requiredFor:['verify','publish'],from:null,target:{kind:'artifact',identity,revisionId:blob.revision,elementId:null}}};
 }
 // Never accepted on a message wire. Only a pinned subscription can enter
 // the scheduler path and use its live inventory as transfer evidence.
 const cycleKey=Symbol('scheduled-catalog');
 const pollCatalog=(o,cycle)=>run({...o,action:'saveCatalog',confirmed:true,[cycleKey]:cycle});
 const ORIGINAL='cae.inventory.original';
 // Root-local visibility is versioned separately from provider observations.
 // Restoring a logical item never rewrites a dialogue or a shared blob.
 const TRASH='cae.local.trash';
 const trashId=id=>A.identity({...id,kind:TRASH,artifactId:'workspace-trash'});
 async function visibility(port,id){
  const identity=trashId(id),r=await port.read(identity);
  if(r.state==='missing')return {identity,revision:null,items:[]};
  const a=r.record?.artifact,c=a?.content,items=c?.data?.items;
  requireThat(r.state==='verified'&&A.sameIdentity(a.identity,identity)&&c.type===TRASH&&c.version===1&&
   Array.isArray(items)&&items.length<=10000&&new Set(items.map(x=>x.key)).size===items.length&&
   items.every(x=>digestKey(x.key)&&digestKey(x.revision)&&['chat','file'].includes(x.kind)&&
    typeof x.name==='string'&&x.name.length<=300&&typeof x.artifactId==='string'&&x.artifactId.length<=512),
   'Local Trash requires review.');
  return {identity,revision:r.revision,items};
 }
 const chatKey=identity=>A.digest(['chat',identity]);
 const fileKey=key=>A.digest(['catalog',key]);
 async function verifiedItem(port,id,item){
  const identity={...id,kind:item.kind==='chat'?'cae.conversation':ORIGINAL,artifactId:item.artifactId};
  const r=await port.read(identity,item.revision),a=r.record?.artifact;
  requireThat(r.state==='verified'&&r.revision===item.revision&&A.sameIdentity(a.identity,identity),'Saved item changed.');
  if(item.kind==='chat'){
   requireThat(chatKey(identity)===item.key,'Chat identity mismatch.');
   root.CAEConversationObservation.validate(a,identity);
  }else{
   const member=a.relations.find(x=>x.id==='member'),blob=a.relations.find(x=>x.id==='blob'),d=a.content.data;
   requireThat(a.content.type===ORIGINAL&&a.content.version===1&&a.relations.length===2&&
    member?.type==='cae.inventory.member'&&A.digest(member)===item.artifactId&&fileKey(member.data.key)===item.key&&
    blob?.type==='cae.attachment.blob'&&blob.data.sha256===d.sha256&&
    A.sameIdentity(blob.target.identity,{...id,kind:BINARY,artifactId:d.sha256})&&
    (await port.resolve(r.record)).complete,'Missing original placement.');
   const b=await port.read(blob.target.identity,blob.target.revisionId),p=b.record?.artifact.content.data;
   requireThat(b.state==='verified'&&p.sha256===d.sha256&&p.bytes===d.bytes&&
    F.sha(Uint8Array.from(atob(p.base64),c=>c.charCodeAt(0)))===d.sha256,'Invalid original bytes.');
  }
 }
 async function localReview(port,id,job,rootId,validate){
  const status=await visibility(port,id),rows=[],hidden=new Set(status.items.map(x=>x.key));
  const seen=new Map();
  for(const kind of ['cae.conversation',ORIGINAL]){
   let complete=false;
   for await(const page of port.scanHeads(kind,{separatelyRead:status.revision===null?status.identity:null})){
    for(const row of page.rows){
     if(row.identity.namespace!==id.namespace)continue;
     requireThat(seen.size<20000,'Local review limit reached.');
     seen.set(A.digest(row.identity),row);
    }
    complete=page.complete;
   }
   requireThat(complete,'Incomplete local review.');
  }
  for(const row of seen.values()){
   if(row.identity.kind!=='cae.conversation')continue;
   const key=chatKey(row.identity);if(hidden.has(key))continue;
   const r=await port.read(row.identity,row.revision);
   requireThat(r.state==='verified'&&r.revision===row.revision,'Unverified saved chat.');
   const a=root.CAEConversationObservation.validate(r.record.artifact,row.identity);
   rows.push({kind:'chat',key,revision:row.revision,artifactId:row.identity.artifactId,
    name:String(a.metadata.title||a.content.data.title||'Saved conversation').slice(0,300)});
  }
  const identity={...id,kind:'cae.inventory.resources',artifactId:'workspace-resources'};
  const inventory=await port.read(identity);
  requireThat(['verified','missing'].includes(inventory.state),'Unverified catalog.');
  if(inventory.state==='verified'){
   const target={kind:'artifact',identity,revisionId:inventory.revision,elementId:null};
   const data=inventory.record.artifact.content.data;
   for(const x of catalogRows(data,job).values()){
    const key=fileKey(x.key);if(hidden.has(key))continue;
    const member=memberFor(target,x),artifactId=A.digest(member);
    const receipt=seen.get(A.digest({...identity,kind:ORIGINAL,artifactId}));
    if(!receipt)continue;
    rows.push({kind:'file',key,artifactId,revision:receipt.revision,name:String(x.row.name||'Saved original').slice(0,300)});
   }
  }
  rows.sort((a,b)=>a.key.localeCompare(b.key));
  const token=A.digest([rootId,status.identity,status.revision,inventory.revision??null,rows]);
  await validate();
  return {status,rows,token};
 }
 async function localServices(o,dir,job,store){
  const {account,provider,rootId,action}=o;
  requireThat(typeof rootId==='string'&&rootId,'Reconnect Vault v3.');
  const id=address(provider,account,'workspace'),write=action==='trashChange';
  const validate=async()=>{
   const saved=await store.workingFolders(provider,account);
   requireThat(saved?.rootId===rootId&&saved.dir?.kind==='directory'&&await dir.isSameEntry(saved.dir),'Saved v3 binding changed.');
   await F.permission(dir,write?'readwrite':'read');
  };
  await validate();
  const port=await root.CAEVaultV3Runtime.create().bind(id,{development:true,dir,rootId,writer:job.writer(),check:validate});
  // An exact bound read establishes absence for this ID only. Never infer it
  // from a partial list, a failed check, a monitor cursor or an empty cache.
  if(action==='chatEvidence'){
   const ids=o.ids;
   requireThat(Array.isArray(ids)&&ids.length>0&&ids.length<=32&&new Set(ids).size===ids.length&&
    ids.every(cid=>typeof cid==='string'&&/^[a-zA-Z0-9_-]{8,120}$/.test(cid)),'Invalid evidence window.');
   const trash=await visibility(port,id),hidden=new Set(trash.items.map(x=>x.key)),rows=[];
   for(const cid of ids){
    const identity=address(provider,account,cid);
    if(hidden.has(chatKey(identity))){rows.push({id:cid,state:'trash'});continue;}
    const r=await port.read(identity);
    if(r.state!=='verified'){
     rows.push({id:cid,state:r.state==='missing'?'missing':'unknown'});continue;
    }
    const summary=root.CAEArchiveStoragePort.headSummary(r.record);
    rows.push(summary?{id:cid,state:'verified',revision:r.revision,semantic:r.record.artifact.revision.semanticSha256,coverage:{...r.record.artifact.coverage,graph:r.record.artifact.content.data.scope==='observed_graph'?r.record.artifact.content.data.admittedGraphComplete:null},summary}:{id:cid,state:'unknown'});
   }
   requireThat((await visibility(port,id)).revision===trash.revision,'Local visibility changed.');
   await validate();
   return {schema:'cae.chat-evidence.v1',rootId,rows,checkedAt:new Date().toISOString()};
  }
  if(action==='viewConfig'||action==='savedConfig'){
   const result=await verifiedConfig(port,id,validate,action==='viewConfig');
   return result;
  }
  const {status,rows,token}=await localReview(port,id,job,rootId,validate);
  if(!write){
   const present=(x,trashed)=>({key:x.key,name:x.name,kind:x.kind,trashed});
   return {state:'review',trashRevision:status.revision,token,rows:[...status.items.map(x=>present(x,true)),...rows.map(x=>present(x,false))],
    chats:rows.filter(x=>x.kind==='chat').length,files:rows.filter(x=>x.kind==='file').length,
    trashed:status.items.length,deletionAuthorized:false};
  }
  requireThat(o.confirmed===true&&o.token===token&&['move','restore'].includes(o.intent)&&
   Array.isArray(o.keys)&&o.keys.length>0&&o.keys.length<=20&&new Set(o.keys).size===o.keys.length,'Review local Trash again.');
  const keys=new Set(o.keys),move=o.intent==='move';
  const selected=(move?rows:status.items).filter(x=>keys.has(x.key));
  requireThat(selected.length===keys.size,'Selection outside the reviewed list.');
  for(const x of selected)await verifiedItem(port,id,x);
  const items=move?[...status.items,...selected]:status.items.filter(x=>!keys.has(x.key));
  requireThat(items.length<=10000,'Restore items before adding more.');
  const record=C.encode(A.make({identity:status.identity,coverage:coverage(),
   content:{type:TRASH,version:1,data:{items}},metadata:{source:'local',previous:status.revision}}));
  requireThat((await localReview(port,id,job,rootId,validate)).token===token,'Saved items changed. Review again.');
  const committed=await port.publish(record,{expectedRevision:status.revision,check:validate});
  requireThat(committed.status==='saved','Trash changed during publication. Review again.');
  const saved=await visibility(port,id);await validate();
  requireThat(A.digest(saved.items)===A.digest(items),'Review the latest local Trash state.');
  // Publish the notification before replying, even if the panel has closed.
  const marker='cae.trash.new.'+JSON.stringify([provider,account,rootId]);
  try{
   if(move)await root.chrome?.storage?.local?.set({[marker]:saved.revision});
   else if(!items.length)await root.chrome?.storage?.local?.remove(marker);
  }catch{}
  return {state:move?'moved':'restored',count:keys.size,deletionAuthorized:false};
 }
 function memberFor(target,{key,signature}){
  return {id:'member',type:'cae.inventory.member',version:1,ownership:'provider',
   requiredFor:['verify','publish'],from:null,target,data:{key,signature}};
 }
 async function verifiedConfig(port,id,check,includeScope=false){
   await check();
   const result=await port.read(configId(id)),a=result.record?.artifact;
   requireThat(result.state==='verified'&&A.sameIdentity(a.identity,configId(id))&&a.content.type===CONFIG&&
    a.content.version===1&&a.metadata.coverage==='partial'&&['provider','indexed_v2'].includes(a.metadata.source),
    'No verified v3 configuration snapshot. Save live configuration first.');
   const sections=a.content.data.sections;
   requireThat(Array.isArray(sections)&&sections.length&&sections.every(s=>
    /^(account|workspace|schedules|project:.+)$/.test(s.key)&&typeof s.title==='string'&&typeof s.body==='string'),
    'Invalid configuration sections.');
   await check();
   return {state:'verified',coverage:'partial',source:a.metadata.source,saved:a.metadata.saved,
    sections:sections.map(({key,title,body})=>({title,body,...(includeScope?{scope:key.split(':')[0],...(key.startsWith('project:')?{project:key.slice(8)}:{})}:{})}))};
  }

 function catalogRows(data,job){
  const groups=new Map();
  for(const s of data.sources){
   if(!groups.has(s.record))groups.set(s.record,[]);
   groups.get(s.record).push(s);
  }
  const rows=new Map();
  for(const row of data.records){
   const refs=groups.get(row.id)||[],route=job.catalogRoute(row,refs);
   const key=A.digest([row.id,row.file]),signature=A.digest([row,refs]);
   const sizes=new Set([row,...refs].map(x=>x.size).filter(x=>x!==null));
   const mimes=new Set([row,...refs].map(x=>x.mime?.split(';')[0].trim().toLowerCase()).filter(Boolean));
   const size=sizes.size?[...sizes][0]:null;
   if(route)Object.assign(route,{size,mime:[...mimes][0]});
   const conflict=row.conflict||sizes.size>1||mimes.size>1||refs.some(s=>s.file&&s.file!==row.file);
   const reason=conflict?'identity review':!route?'metadata only':
    size!==null&&size>route.cap?'over limit':null;
   requireThat(!rows.has(key),'Ambiguous file identity.');
   rows.set(key,{key,row,refs,route,signature,reason,policy:A.digest(row.file||row.id)});
  }
  return rows;
 }
 async function catalogOriginals({o,job,auth,transport,port,identity,before,validate,read,current}){
  requireThat(before.state==='verified','Save a v3 inventory first.');
  const {provider,account,rootId,action}=o,revision=before.revision,data=before.record.artifact.content.data;
  const local=root.chrome.storage.local,policyKey='cae.catalog.exclusions.v1.'+A.digest([provider,account]);
  const policy=async()=>{
   const saved=(await local.get(policyKey))[policyKey];
   if(saved===undefined)return [];
   requireThat(Array.isArray(saved)&&saved.length<=10000&&saved.every(digestKey),'Review catalog exclusions.');
   return saved;
  };
  const old=await policy(),excluded=new Set(old),rows=catalogRows(data,job);
  const localState=await visibility(port,identity);
  const hiddenFiles=new Set(localState.items.filter(v=>v.kind==='file').map(v=>v.key));
  if(hiddenFiles.size)for(const x of rows.values())if(hiddenFiles.has(fileKey(x.key)))x.reason='in local Trash';
  // A saved allow-list never widens on revision changes or missing files.
  const scopeKey='cae.catalog.allowed.v1.'+A.digest([provider,account]);
  const loadScope=async()=>{
   const v=(await local.get(scopeKey))[scopeKey];
   if(v===undefined||v===null)return null;
   requireThat(Array.isArray(v)&&v.length>0&&v.length<=10000&&v.every(digestKey)&&new Set(v).size===v.length,
    'Review the background file list.');
   return v;
  };
  const allowed=await loadScope(),limit=allowed&&new Set(allowed),scopeHash=A.digest(allowed);
  const background=x=>!x.reason&&!excluded.has(x.policy)&&(!limit||limit.has(x.key));
  const stamp=list=>A.digest([rootId,identity,revision,list,scopeHash,...(localState.revision?[localState.revision]:[])]);
  const token=stamp(old);
  const guard=async()=>{
   await validate();
   requireThat((await visibility(port,identity)).revision===localState.revision&&A.digest(await loadScope())===scopeHash&&stamp(await policy())===token&&(await read()).revision===revision,'Inventory or exclusions changed. Review again.');
  };
  const review=()=>({state:'review',token,scopeHash,limited:!!limit,allowed:limit?.size||0,
   eligible:[...rows.values()].filter(background).length,
   excluded:[...rows.values()].filter(x=>excluded.has(x.policy)).length,
   rows:Array.from(rows.values(),x=>({background:background(x),
   key:x.key,name:x.row.name||'Unnamed file',size:x.route?.size??x.row.size,reason:x.reason,excluded:excluded.has(x.policy),
   library:!!(x.row.locations.length||x.row.gallery.length),projects:x.refs.length,
   project:[...new Set(x.refs.map(s=>s.projectName).filter(Boolean))].join(', '),origin:x.row.origin
  }))});
  if(action==='catalogFiles'){
   const result=review();
   // Page requests only. A current placement is not a fresh audit of blob bytes.
   if(o.placements===true){
    const folders=new Map(data.folders.map(f=>[f.id,f.name])),ids=new Set();let complete=false;
    for await(const page of port.scanHeads(ORIGINAL,{separatelyRead:localState.revision===null?localState.identity:null})){
     for(const head of page.rows)if(head.identity.namespace===identity.namespace)ids.add(head.identity.artifactId);
     complete=page.complete;
    }
    requireThat(complete,'Incomplete placement review.');
    const target={kind:'artifact',identity,revisionId:revision,elementId:null};
    for(const item of result.rows){
     const x=rows.get(item.key);
     item.linked=ids.has(A.digest(memberFor(target,x)));
     item.media=String(x.row.mime||x.row.mimeType||'').slice(0,100);
     item.folders=(x.row.locations||[]).map(l=>folders.get(l.parent)||'').filter(Boolean).join(', ').slice(0,500);
    }
    result.coverage=data.complete?'complete':'partial';
   }
   await guard();return result;
  }
  const cycle=o[cycleKey];
  let plan=null;
  if(cycle){
   if(cycle.scopeHash!==scopeHash)throw Object.assign(Error('Review scheduled originals again.'),{code:'SCOPE_REVIEW'});
   const eligible=Array.from(rows.values()).filter(background);
   const offset=cycle.token===token?Math.min(eligible.length,cycle.cursor||0):0;
   // Three worst-case transfers fit below the existing 64 MiB ceiling.
   const keys=eligible.slice(offset,offset+3).map(x=>x.key);
   plan={token,offset,total:eligible.length,filtered:rows.size-eligible.length,
    excluded:Array.from(rows.values()).filter(x=>excluded.has(x.policy)).length};
   await guard();
   // No new observation and no policy delta. A completed pass has no
   // remaining work. Disk audits remain separate from scheduled discovery.
   if(cycle.complete===token)return {...plan,unchanged:true};
   if(!keys.length)return {...plan,state:'verified',verified:0,remaining:0,existing:0,newBlobs:0,reused:0,carried:0};
   o={...o,keys,token};
  }
  const fetch=action==='catalogFetch',all=action==='catalogAll';
  requireThat(o.confirmed===true&&o.token===token&&Array.isArray(o.keys)&&(all?o.keys.length===0:o.keys.length>0)&&
   o.keys.length<=(fetch?10:10000)&&new Set(o.keys).size===o.keys.length,
   fetch?'Confirm 1–10 files from the current inventory.':'Review the current inventory and confirm the background policy.');
  const picked=o.keys.map(k=>rows.get(k));
  requireThat(picked.every(Boolean),'File outside this inventory.');
  await guard();
  if(action==='catalogLimit'||all){
   const k='cae.v3.catalog.monitor.'+JSON.stringify([provider,account]),s=(await local.get(k))[k];
   requireThat(!s?.enabled||!s.originals,'Turn off scheduled originals before changing their scope.');
   requireThat(picked.every(x=>!x.reason&&!excluded.has(x.policy)),'Uncheck excluded or unavailable files.');
   const next=all?null:[...o.keys].sort();
   await guard();await local.set({[scopeKey]:next});
   requireThat(A.digest(await loadScope())===A.digest(next),'Review the background file list again.');
   return {state:all?'all eligible':'checked only',count:picked.length};
  }
  if(action==='catalogExclude'||action==='catalogInclude'){
   const adding=action==='catalogExclude';
   for(const x of picked)adding?excluded.add(x.policy):excluded.delete(x.policy);
   const next=Array.from(excluded).sort();
   requireThat(next.length<=10000,'Too many exclusions.');
   await guard();await local.set({[policyKey]:next});
   requireThat(stamp(await policy())===stamp(next),'Exclusions changed. Review again.');
   return {state:adding?'excluded':'included',count:picked.length};
  }
  requireThat(action==='catalogFetch'&&picked.every(x=>!x.reason&&!excluded.has(x.policy))&&
   picked.reduce((n,x)=>n+(x.route.size??x.route.cap),0)<=64*1024*1024,'File excluded, unavailable or over the 64 MiB batch limit.');
  const stats={state:'verified',verified:0,existing:0,reused:0,newBlobs:0,remaining:picked.length};
  const target={kind:'artifact',identity,revisionId:revision,elementId:null};
  let fresh=cycle?rows:null;
  if(plan)Object.assign(stats,plan,{carried:0});
  for(const x of picked){
   const {row,route,signature,key}=x;
   const member=memberFor(target,x);
   const address={...identity,kind:ORIGINAL,artifactId:A.digest(member)};
   async function verify(expected=member){
    const receipt=await port.read(expected===member?address:{...address,artifactId:A.digest(expected)});
    if(receipt.state==='missing')return false;
    const a=receipt.record?.artifact,v=a?.content.data,b=a?.relations.find(r=>r.id==='blob');
    requireThat(receipt.state==='verified'&&a.content.type===ORIGINAL&&a.content.version===1&&
     a.relations.length===2&&A.canonical(a.relations.find(r=>r.id==='member'))===A.canonical(expected)&&
     b?.type==='cae.attachment.blob'&&b.ownership==='provider'&&b.data.sha256===v.sha256&&
     A.sameIdentity(b.target.identity,{...identity,kind:BINARY,artifactId:v.sha256})&&
     b.target.revisionId&&b.target.elementId===null&&(await port.resolve(receipt.record)).complete,'Original receipt unavailable.');
    const blob=await port.read(b.target.identity,b.target.revisionId),d=blob.record?.artifact.content.data;
    requireThat(blob.state==='verified'&&d.sha256===v.sha256&&d.bytes===v.bytes&&
     (route.size===null||route.size===v.bytes)&&v.bytes<=route.cap&&
     F.sha(Uint8Array.from(atob(d.base64),c=>c.charCodeAt(0)))===v.sha256,'Invalid original bytes.');
    return {payload:v,link:b};
   }
   try{
    await guard();
    if(await verify()){stats.existing++;}
    else{
     let inherited=null;
     // An unchanged versioned member can use the preceding verified
     // observation. Never carry unversioned, renamed or moved records.
     if(cycle?.previous&&cycle.previous!==revision&&row.updated!=null){
      const prior={...member,target:{...target,revisionId:cycle.previous}};
      inherited=await verify(prior);
     }
     // Reject an obsolete listing before asking for any original. One
     // authenticated scan per batch, never accept transfer arguments from UI.
     if(!fresh){
      const {result}=await transport.readBound(auth,'libraryInventory');
      fresh=catalogRows(root.CAEResourceCatalog.snapshot(job,account,result),job);
      requireThat(picked.every(p=>fresh.get(p.key)?.signature===p.signature&&!fresh.get(p.key).reason),
       'Inventory changed. Save a new snapshot.');
     }
     let link,payload,reused;
     if(inherited){
      ({link,payload}=inherited);reused=true;stats.carried++;
     }else{
     const bytes=await job.catalogBytes(row,route,transport,auth,guard);
     await current();await guard();
     requireThat(bytes instanceof Uint8Array&&bytes.length<=route.cap&&(route.size===null||route.size===bytes.length),
       'Original length mismatch.');
     let raw='';
     for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
     payload={sha256:F.sha(bytes),bytes:bytes.length};
     ({link,reused}=await ensureOriginalBlob(port,identity,payload,btoa(raw),guard));
     }
     const record=C.encode(A.make({identity:address,coverage:coverage(),content:{type:ORIGINAL,version:1,data:payload},relations:[member,link]}));
     await guard();
     const result=await port.publish(record,{expectedRevision:null,check:guard,requireComplete:true});
     requireThat(['saved','skipped'].includes(result.status)&&await verify(),'Original link could not be verified.');
     stats[reused?'reused':'newBlobs']++;
    }
    await guard();stats.verified++;stats.remaining--;
   }catch(e){
    // No provider strings, URLs or paths leave the worker. A retry checks
    // durable direct receipts first and can reuse an interrupted blob.
    if(cycle&&['API_COOLDOWN','AUTH_REQUIRED','WORKSPACE_CHANGED','VAULT_PERMISSION_REQUIRED','WAIT_TAB','VAULT_BUSY','VAULT_CLAIM_REVIEW','CANCELLED','V3_ROOT_CHANGED'].includes(e.code))throw e;
    if(cycle&&[401,429].includes(e.httpStatus))throw e;
    stats.state='partial';
    if(cycle)stats.issue=[403,404,410].includes(e.httpStatus)?'HTTP_'+e.httpStatus:
     ['ATTACHMENT_CHANGED','V3_INTEGRITY','NETWORK_ERROR','TIMEOUT'].includes(e.code)?e.code:'REVIEW_REQUIRED';
    stats.code=['VAULT_BUSY','VAULT_CLAIM_REVIEW','VAULT_PERMISSION_REQUIRED','WORKSPACE_CHANGED',
     'API_COOLDOWN','AUTH_REQUIRED','ATTACHMENT_CHANGED','WAIT_TAB','V3_ROOT_CHANGED'].includes(e.code)?e.code:'REVIEW_REQUIRED';
    break;
   }
  }
  return stats;
 }
 const CONFIG='cae.configuration';
 const configId=id=>A.identity({...id,kind:CONFIG,artifactId:'saved-workspace'});
 function configSections(model){
  const docs=[['account',model.accountDoc],['workspace',model.workspaceDoc],['schedules',model.schedulesDoc],
   ...(model.projects||[]).filter(p=>p.doc).map(p=>['project:'+p.id,p.display||p.doc])];
  const sections=docs.filter(([,doc])=>doc).map(([key,d])=>({
   key,title:root.CAEConfigurationDocument.escapeText(String(d.title)),body:root.CAEConfigurationDocument.sectionsMarkdown({...d,original:null},{links:false})
  })).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
  requireThat(sections.length>0&&new Set(sections.map(s=>s.key)).size===sections.length,'Missing or duplicate configuration.');
  return sections;
 }
 async function saveConfig(port,id,model,check,source='indexed_v2'){
  requireThat(['provider','indexed_v2'].includes(source),'Unknown configuration origin.');
  const docs=[model.accountDoc,model.workspaceDoc,model.schedulesDoc,...(model.projects||[]).flatMap(p=>[p.doc,p.display])];
  requireThat((model.account==null||model.account===id.workspaceId)&&
   docs.every(d=>!d||d===true||d.account===id.workspaceId),'Configuration workspace changed.');
  const identity=configId(id),sections=configSections(model);
  // Formatted sections deliberately omit some identifiers. Store a digest
  // of the allowlisted comparison keys only, never the raw provider response.
  const evidence=model.identityEvidence?.length?A.digest(model.identityEvidence):null;
  const prior=await port.read(identity);
  requireThat(['missing','verified'].includes(prior.state),'Configuration requires review.');
  const old=prior.record?.artifact;
  await check();
  if(old&&old.content.type===CONFIG&&old.metadata.source===source&&
    (old.metadata.identityDigest??null)===evidence&&A.digest(old.content.data.sections)===A.digest(sections))
   return {state:'unchanged',revision:prior.revision,saved:old.metadata.saved};
  const saved=new Date().toISOString();
  const record=C.encode(A.make({identity,content:{type:CONFIG,version:1,data:{sections}},
   metadata:{title:'Configuration',saved,source,coverage:'partial',...(evidence?{identityDigest:evidence}:{})},
   coverage:Object.fromEntries(A.dimensions.map(k=>[k,k==='metadata'?false:null]))}));
  const result=await port.publish(record,{expectedRevision:prior.revision,check});
  const current=await port.read(identity);
  requireThat(current.state==='verified'&&C.serialize(current.record)===C.serialize(record),'Configuration changed during save.');
  return {state:result.status,revision:current.revision,saved,sections:sections.length};
 }
// @historical-begin
 async function captureConfig(o,id,dir,writer,port,check){
  const {account,provider,tabId}=o;
  const source=await writer.restoreWorkspaceDirectory(account);
  requireThat(source,'Connect a saved workspace first.');
  const guard=async()=>{
   await check();await root.CAEReadableVaultFSA.disjoint(source,dir);
   await writer.verifySameDirectory(source,await writer.restoreWorkspaceDirectory(account));
  };
  await guard();
  const profile=root.CAEConfigurationProfiles[provider];
  let model;
  if(profile.configModel){
   const saved=await root.CAEWorkspaceSnapshot.catalog({provider,account,tabId,view:'configuration'});
   requireThat(saved.configuration,'No verified saved configuration.');
   model=profile.configModel({...saved.configuration,sources:saved.items},account,{saved:true});
  }else{
   model=await root.CAEConfigurationReader.load(source,account,profile);
   requireThat(model.accountData||model.workspaceAvailable||model.projects.some(x=>x.doc),'No saved configuration.');
  }
  return saveConfig(port,id,model,guard);
 }
// @historical-end
 function originalName(name,mime,b,hash){
  const parts=String(name).normalize('NFC').split('.');
  const ext=parts.length>1?parts.pop().toLowerCase():'';
  const stem=Array.from(parts.join('.').replace(/[^\p{L}\p{N}_~() -]/gu,'_').trim()).slice(0,42).join('')||'original';
  const type=String(mime||'').split(';')[0].toLowerCase();
  const sig=String.fromCharCode(...b.slice(0,12));
  let suffix='bin';
  if(sig.startsWith('\x89PNG\r\n\x1a\n'))suffix='png';
  else if(sig.startsWith('\xff\xd8\xff'))suffix='jpg';
  else if(sig.startsWith('RIFF')&&sig.endsWith('WEBP'))suffix='webp';
  else if(sig.startsWith('%PDF-'))suffix='pdf';
  else if(/^GIF8[79]a/.test(sig))suffix='gif';
  else if(sig.startsWith('ID3')&&type==='audio/mpeg')suffix='mp3';
  else if(['svg','html','htm','xml','js'].includes(ext))suffix=ext+'.bin';
  else if(!b.includes(0)){
   try{
    const text=new TextDecoder('utf-8',{fatal:true}).decode(b);
    if(!/^\s*<(?:!doctype|html|svg|script|\?xml)/i.test(text)){
     if(['md','csv','txt','json','tsv'].includes(ext))suffix=ext;
     else if(type==='text/plain')suffix='txt';
    }
   }catch{}
  }
  return stem+'-'+hash+'.'+suffix;
 }
 async function collection(port,id,access,out,check,includeConfig=false,offline=null){
  const io=await F.opened(id,access),max=48*1024*1024;
  const mirror=offline?.mirror,policy=mirror?.policy;
  const inScope=id=>!policy?.projects.length||policy.projects.includes(id||'@unassigned');
  const html=policy?.format!=='md',mdPage=policy?.format!=='html';
  const binaryAllowed=user=>!policy||(user?policy.uploads:policy.generated);
  const pageLinks=(stem,title)=>'<a href="'+stem+(html?'.html':'.md')+'">'+title+'</a>'+(html&&mdPage?' · <a href="'+stem+'.md">Markdown</a>':'');
  const scope=A.digest([io.rootId,id.providerId,id.workspaceId,id.namespace,...(mirror?['mirror-v1']:offline?['readable-v1']:[])]);
  const library=offline?.library===true;
  const markdown=[],published=new Map();
  const label=x=>String(x||'Untitled').replace(/[^\p{L}\p{N} ._-]/gu,' ').trim()||'Untitled';
  const slug=x=>Array.from(label(x)).slice(0,36).join('').replace(/ +/g,'-');
  const csp=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: 'self'; base-uri 'none'; form-action 'none'">`;
  const style='<style>body{max-width:70rem;margin:3rem auto;padding:0 1rem;font:16px/1.6 system-ui;color:#20383c}a{color:#066961}li{padding:.4rem;border-bottom:1px solid #ddd}pre{white-space:pre-wrap}</style>';
  const protect=async()=>{
   await check();await io.assertBound();await F.permission(out,'readwrite');
   await root.CAEReadableVaultFSA.disjoint(access.dir,out);
  };
  requireThat(out?.kind==='directory','Choose a separate collection folder.');
  await protect();
  const previous=await F.bytes(out,'main.html',max);
  const stamp=body=>'<!doctype html><!-- cae-v1 '+scope+' '+F.sha(F.encode(body))+' -->\n'+body;
  // Verify the original bytes independently of text decoding and the streaming writer.
  async function checkIndex(){
   const actual=await F.bytes(out,'main.html',max);
   requireThat(previous?actual&&actual.length===previous.length&&actual.every((v,i)=>v===previous[i]):!actual,
    'Collection index changed during build. Choose another folder.');
  }
  if(previous){
   const start=previous.indexOf(10)+1;
   const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',previous.subarray(start)));
   const digest=Array.from(hash,v=>v.toString(16).padStart(2,'0')).join('');
   const header=F.encode('<!doctype html><!-- cae-v1 '+scope+' '+digest+' -->\n');
   requireThat(start===header.length&&header.every((v,i)=>previous[i]===v)&&F.decode(previous)===stamp(F.decode(previous.subarray(start))),
    'Edited or unrelated main.html. Choose another folder.');
  }
  const stats={preflight:previous?'verified':'new',state:'verified',chats:0,placements:0,written:0,skipped:0,otherPlacements:0};
  const destination=async(path,create)=>{
   const parts=path.split('/'),name=parts.pop();
   let dir=out;
   for(const part of parts){
    requireThat(offline&&/^(Chats|Files|Attachments|Configuration|Project-[\p{L}\p{N}._-]+)$/u.test(part),'Unexpected directory.');
    dir=await F.dir(dir,part,create);
    requireThat(dir,'Missing output directory.');
   }
   return {dir,name};
  };
  async function write(path,value,prior=null,guard=protect){
   requireThat(value.length<=max,'Collection file too large.');
   if(offline){
    await protect();
    offline.progress?.(stats);
    if(path!=='main.html')published.set(path,F.sha(value));
   }
   const {dir,name}=await destination(path,true);
   const actual=await F.bytes(dir,name,max);
   if(mirror)prior=await mirror.admit(path,actual,value);
   if(actual&&F.sha(actual)===F.sha(value)){stats.skipped++;return;}
   if(actual?.length===0)throw Error('Empty output after possible interruption: '+name+'. Preserve this folder and rebuild in a new empty folder.');
   requireThat(await F.replace(dir,name,value,prior&&F.sha(prior),max,guard),'Edited or conflicting file: '+name);
   stats.written++;
  }
  const scan=async()=>{
   const rows=[];
   for(const kind of ['cae.conversation',BINARY,PLACEMENT,...(library?['cae.inventory.resources',ORIGINAL]:[]),...(includeConfig?[CONFIG]:[])]){
    for await(const page of port.scanHeads(kind))rows.push(...page.rows);
   }
   return rows.sort((a,b)=>{
    const x=a.identity.kind+'/'+a.identity.artifactId,y=b.identity.kind+'/'+b.identity.artifactId;
    return x<y?-1:x>y?1:0;
   });
  };
  const localState=await visibility(port,id),hidden=new Set(localState.items.map(x=>x.key));
  const rows=await scan(),groups=new Map(),links=[];
  const configRow=includeConfig&&rows.find(r=>A.sameIdentity(r.identity,configId(id)));
  if(mirror){
   const token=A.digest([rows,localState.revision,includeConfig,library,'af2',policy||null]);
   if(await mirror.begin(token))return {...stats,state:'current'};
   includeConfig=!!configRow;
  }
  if(includeConfig)requireThat(configRow,'Save a configuration snapshot to v3 first.');
  const read=async row=>{
   const r=await port.read(row.identity,row.revision);
   requireThat(r.state==='verified'&&r.revision===row.revision,'Unverified source. Review generations.');
   return r.record;
  };
  const projects=new Map();
  let inventory,target;
  if(library&&(!mirror||rows.some(r=>r.identity.kind==='cae.inventory.resources'&&r.identity.artifactId==='workspace-resources'))){
   const catalog=rows.find(r=>A.sameIdentity(r.identity,{...id,kind:'cae.inventory.resources',artifactId:'workspace-resources'}));
   requireThat(catalog,'No saved file inventory. Clear the Files option.');
   target={kind:'artifact',identity:catalog.identity,revisionId:catalog.revision,elementId:null};
   inventory=(await read(catalog)).artifact;
   for(const x of inventory.content.data.sources){
    if(x.project&&x.projectName){
     const old=projects.get(x.project);
     projects.set(x.project,old===undefined||old===x.projectName?x.projectName:null);
    }
   }
  }
  for(const row of rows){
   if(![BINARY,PLACEMENT].includes(row.identity.kind))continue;
   const record=await read(row),d=record.artifact,b=d.content.data;
   const link=d.relations.find(x=>x.id==='placement');
   if(!link&&row.identity.kind===BINARY&&row.identity.artifactId===b.sha256&&!d.relations.length)continue;
   requireThat(link?.type==='cae.attachment.placement'&&link.version===1&&link.target.kind==='artifact','Invalid placement.');
   const {data,target}=link,{leaf,variantId,sourceId,resourceId,providerVersion,providerFile,representation}=data;
   const placement={leaf,variantId,sourceId,resourceId,providerVersion,providerFile};
   const key=resourceId&&representation!=='observed_output'?A.digest({target,placement,representation}):A.digest({target,data,sha256:b.sha256});
   requireThat(key===row.identity.artifactId&&(await port.resolve(record)).complete,'Unverified attachment.');
   const ref=A.digest(target.identity);
   if(!groups.has(ref))groups.set(ref,[]);
   groups.get(ref).push({row,target,data});
   stats.otherPlacements++;
  }
  const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  for(const row of rows){
   if(row.identity.kind!=='cae.conversation'||hidden.has(chatKey(row.identity)))continue;
   const pageId=A.digest(row.identity);
   const simple=mirror&&!groups.has(pageId);
   const pageKey=simple&&A.digest(['ah1',row.revision,policy||null,target?.revisionId||null]);
   const ready=simple&&mirror.cachedPage?.(pageId,pageKey);
   if(ready){
    const {group,title,stem,paths}=ready;
    for(const p of paths)published.set(p,ready.hashes[p]);
    stats.skipped+=paths.length;
    markdown.push('- '+label(group)+' · ['+label(title)+']('+stem+(mdPage?'.md)':'.html)'));
    links.push('<li>'+escape(group)+' · '+pageLinks(stem,escape(title||'Untitled'))+'</li>');
    stats.chats++;await mirror.page(pageId);continue;
   }
   const record=await read(row),doc=root.CAEConversationObservation.validate(record.artifact,row.identity);
   if(policy&&(!policy.chats||!inScope(doc.metadata.projectId)))continue;
   const graph=doc.content.data,path=graph.paths.find(p=>p.leaf===graph.active);
   const inline=new Map(path.items.map(x=>[x.elementId,[]]));
   const snapshot=await inspect(port,row.identity);
   requireThat(snapshot.revision===row.revision,'Collection changed.');
   const all=groups.get(A.digest(row.identity))||[];
   const {resolved,ambiguous}=await inherited(port,row.identity,snapshot,all);
   stats.inherited=(stats.inherited||0)+resolved.size;
   stats.ambiguous=(stats.ambiguous||0)+ambiguous.size;
   for(const {row:child,target,data} of [...all.filter(x=>x.target.revisionId===row.revision),...resolved.values()]){
    if(data.leaf!==graph.active)continue;
    const index=path.items.findIndex(x=>x.elementId===target.elementId&&x.variantId===data.variantId);
    requireThat(index>=0&&doc.elements.find(e=>e.id===target.elementId)?.data.sourceId===data.sourceId,'Unverified message placement.');
    if(!binaryAllowed(snapshot.resources.some(x=>x.item.elementId===target.elementId&&x.item.role==='user')))continue;
    const b=await binaryFor(port,(await read(child)).artifact);
    requireThat(b.bytes<=limit,'Attachment exceeds collection budget.');
    const bytes=Uint8Array.from(atob(b.base64),c=>c.charCodeAt(0));
    requireThat(bytes.length===b.bytes&&F.sha(bytes)===b.sha256,'Attachment verification failed.');
    const ext=new Map([['image/png','png'],['image/jpeg','jpg'],['text/plain','txt'],['image/webp','webp']]).get(data.mime)||'bin';
    const file='asset-'+b.sha256+'.'+ext;
    await write((offline?'Attachments/':'')+file,bytes);
    const label=(index+1)+' · '+data.representation+' · '+data.name;
    inline.get(target.elementId).push({label,file,resourceId:data.resourceId,providerFile:data.providerFile});
    stats.placements++;stats.otherPlacements--;
   }
   for(const {item,resource} of snapshot.resources){
    const list=inline.get(item.elementId);
    if(!list.some(x=>x.resourceId===resource.id))list.push({label:resource.representation+' · '+resource.name,resourceId:resource.id,providerFile:resource.fileId});
   }
   const build=format=>root.CAEReadableVault.build(record,format,inline,offline?'../Attachments/':'').text;
   const group=doc.metadata.projectName||projects.get(doc.metadata.projectId)||(offline&&doc.metadata.projectId?'Saved project':'Chats');
   const folder=offline?(doc.metadata.projectId?'Project-'+slug(group)+'-'+A.digest(doc.metadata.projectId).slice(0,12)+'/':'Chats/'):'';
   const home=offline?'../main.html':'main.html';
   const footer='<footer><a href="'+home+'">Index</a></footer>';
   const prefix=folder+'chat-'+(offline?slug(doc.metadata.title)+'-':'');
   let stem=mirror?prefix+A.digest(row.identity).slice(0,24):null;
   const cached=mirror?.reuse(stem,A.digest(['af2',policy||null,row.revision,JSON.stringify([...inline])]));
   if(cached){
    for(const [path,digest] of cached)published.set(path,digest);
    stats.skipped+=2;
   }else{
    const page=build('html');
    requireThat(page.includes('</body>'),'Invalid HTML view.');
    const values=[F.encode(page.replace(/<\/body>(?![\s\S]*<\/body>)/,()=>footer+'</body>')),
     F.encode(build('md')+'\n\n[Index]('+home+')\n')];
    if(!stem)stem=prefix+A.digest([row.identity,row.revision,...values.map(F.sha)]);
    if(html)await write(stem+'.html',values[0]);
    if(mdPage)await write(stem+'.md',values[1]);
   }
   const m=doc.metadata;
   if(offline)markdown.push('- '+label(group)+' · ['+label(m.title)+']('+stem+(mdPage?'.md)':'.html)'));
   links.push('<li>'+escape(group)+' · '+pageLinks(stem,escape(m.title||'Untitled'))+'</li>');
   stats.chats++;
   if(mirror?.page){
    const paths=[...(html?[stem+'.html']:[]),...(mdPage?[stem+'.md']:[])];
    await mirror.page(pageId,simple?{key:pageKey,group,title:m.title||'',stem,paths,hashes:Object.fromEntries(paths.map(p=>[p,published.get(p)]))}:null);
   }
  }
  if(includeConfig){
   const row=configRow;
   const d=(await read(row)).artifact;
   requireThat(d.content.type===CONFIG&&d.content.version===1,'Unsupported configuration.');
   const selected=d.content.data.sections.filter(s=>!policy||(s.key.startsWith('project:')?policy.instructions&&inScope(s.key.slice(8)):policy.config));
   if(selected.length){
   const body=selected.map(s=>'## '+s.title.replace(/[\r\n]/g,' ')+'\n\n'+s.body).join('\n\n');
   const text='# Configuration · partial snapshot\n\nSaved '+d.metadata.saved+'\n\n'+body+'\n';
   const stem=(offline?'Configuration/':'')+(mirror?'configuration':'configuration-'+row.revision);
   if(mdPage)await write(stem+'.md',F.encode(text));
   if(html)await write(stem+'.html',F.encode('<!doctype html><meta charset="utf-8"><title>Configuration</title><a href="'+(offline?'../main.html':'main.html')+'">Index</a><pre style="white-space:pre-wrap">'+escape(text.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&'))+'</pre>'));
   links.unshift('<li>'+pageLinks(stem,'Configuration')+'</li>');
   if(offline)markdown.push('- [Configuration]('+stem+(mdPage?'.md)':'.html)'));
   stats.configuration=1;
   }
  }
  if(library&&inventory){
   const originals=new Map(rows.filter(x=>x.identity.kind===ORIGINAL).map(x=>[x.identity.artifactId,x]));
   const delivered=new Map();
   stats.originals=0;stats.uniqueBytes=0;stats.unlinked=0;
   for(const x of catalogRows(inventory.content.data,root.CAEProviderJobProfiles[id.providerId]).values()){
    if(hidden.has(fileKey(x.key)))continue;
    if(policy){
     const source=policy.sources&&x.refs.some(ref=>inScope(ref.project));
     const standalone=policy.library&&inScope(null)&&(x.row.locations.length||x.row.gallery.length);
     const allowed=x.row.origin==='uploaded'?policy.uploads:x.row.origin==='generated'?policy.generated:policy.uploads&&policy.generated;
     if(!(source||standalone)||!allowed)continue;
    }
    const member=memberFor(target,x),row=originals.get(A.digest(member));
    const name=x.row.name||'Original';
    if(!row){
     stats.unlinked++;links.push('<li>Files · '+escape(name)+' · metadata only</li>');
     markdown.push('- Files · '+label(name)+' · metadata only');continue;
    }
    const record=await read(row),a=record.artifact,v=a.content.data,ref=a.relations.find(r=>r.id==='blob');
    requireThat(a.content.type===ORIGINAL&&a.content.version===1&&a.relations.length===2&&
     A.canonical(a.relations.find(r=>r.id==='member'))===A.canonical(member)&&
     ref?.type==='cae.attachment.blob'&&ref.ownership==='provider'&&ref.data.sha256===v.sha256&&
     A.sameIdentity(ref.target.identity,{...id,kind:BINARY,artifactId:v.sha256})&&ref.target.revisionId&&
     ref.target.elementId===null&&(await port.resolve(record)).complete,'Unverified original link.');
    const binary=await port.read(ref.target.identity,ref.target.revisionId),b=binary.record?.artifact.content.data;
    requireThat(binary.state==='verified'&&b.sha256===v.sha256&&b.bytes===v.bytes&&b.bytes<=max,'Missing original.');
    let file=delivered.get(v.sha256);
    if(!file){
     const bytes=Uint8Array.from(atob(b.base64),c=>c.charCodeAt(0));
     requireThat(bytes.length===v.bytes&&F.sha(bytes)===v.sha256,'Damaged original.');
     file='Files/'+originalName(name,x.row.mime,bytes,v.sha256);
     await write(file,bytes);delivered.set(v.sha256,file);stats.uniqueBytes+=v.bytes;
    }
    mirror?.original?.(x.key,name,file,v.sha256);
    stats.originals++;
    const note=file.endsWith('.bin')?' · isolated active or unrecognized format':'';
    links.push('<li>Files · <a download href="'+file+'">'+escape(name)+'</a> · '+v.bytes+' B'+note+'</li>');
    markdown.push('- Files · ['+label(name)+'](<'+file+'>)'+note);
   }
  }
  requireThat(mirror||stats.chats||stats.configuration||stats.originals||stats.unlinked,'No verified conversations in scope.');
  let heading='';
  if(offline){
   const md=F.encode('# Readable Vault · '+id.providerId+'\n\n'+markdown.sort().join('\n')+'\n');
   const index=mirror?'Index.md':'Index-'+F.sha(md)+'.md';
   await write(index,md);
   heading=csp+style+'<p><a href="'+index+'">Markdown index</a> · '+stats.chats+' chats · '+(stats.originals||0)+' originals · '+(stats.unlinked||0)+' metadata only</p>';
  }
  const body='<meta charset="utf-8"><title>Readable Vault</title>'+heading+'<h1>'+escape(id.providerId)+' · Readable Vault</h1><p>Current saved paths · '+stats.placements+' linked files · '+stats.otherPlacements+' other placements omitted</p><ol>'+links.sort().join('')+'</ol>';
  const commit=async guard=>{
   await protect();
   await mirror?.progress?.('verify');
   for(const [name,hash] of published){
    await check();
    const saved=await destination(name,false);
    const bytes=await F.bytes(saved.dir,saved.name,max);
    requireThat(bytes&&F.sha(bytes)===hash,'Output changed before index publication.');
   }
   requireThat((await visibility(port,id)).revision===localState.revision&&A.digest(rows)===A.digest(await scan()),'Saved revisions changed. Rebuild the collection.');
   await checkIndex();
   await write('main.html',F.encode(stamp(body)),previous,async()=>{await guard();await protect();});
   if(mirror){await mirror.progress?.('retire');await mirror.finish(protect)}
   return stats;
  };
  if(offline)return commit(protect);
  return io.guarded(commit);
 }
// @historical-begin
 function rebuildPlan(provider,account,rootId,prefix,chats,rule){
  const ids=[],rows=Object.entries(chats).sort(([a],[b])=>a<b?-1:a>b?1:0);
  for(const [id,r] of rows){
   if(r.deleted_observed_at||r.purge_pending||r.local_restore_at||r.trash||r.path?.startsWith(prefix+'/Deleted/')||!/^[a-zA-Z0-9-]{10,100}$/.test(id))continue;
   const verdict=root.ChatArchiveSyncPolicy.restriction(rule,{id,created:r.created_ms??r.created_at??r.created});
   requireThat(verdict!=='invalid','Invalid archive restriction.');
   if(verdict==='eligible')ids.push(id);
  }
  return {ids,total:rows.length,excluded:rows.length-ids.length,mode:rule?.mode||'indexed',from:rule?.from??null,policyDigest:A.digest(rule??null),
   token:A.digest([provider,account,rootId,prefix,rule??null,rows])};
 }
 // Keep an immutable, inert copy of a verified v2 Markdown file. No v3 import.
 async function preserveLegacy(out,legacy,dir,id,source,guard){
  const check=async()=>{
   await guard();
   await F.permission(out,'readwrite');
   for(const other of [dir,legacy])await root.CAEReadableVaultFSA.disjoint(other,out);
  };
  await check();
  const bytes=new Uint8Array(await source.blob.arrayBuffer()),digest=F.sha(bytes);
  requireThat(bytes.length===source.report.bytes&&digest===source.report.sha256,'Source changed.');
  const folder=await F.dir(out,'Legacy Archive',true);
  const key=A.digest(id)+'-'+digest;
  const protect=async()=>{
   await check();
   requireThat(await folder.isSameEntry(await F.dir(out,'Legacy Archive')),'Legacy destination changed.');
  };
  async function immutable(name,data){
   await protect();
   const prior=await F.bytes(folder,name,limit);
   if(!prior)requireThat(await F.replace(folder,name,data,null,limit,protect),'Legacy copy conflict.');
   await protect();
   const saved=await F.bytes(folder,name,limit);
   requireThat(saved&&F.sha(saved)===F.sha(data),'Legacy destination differs. Keep both roots.');
  }
  await immutable(key+'.md.txt',bytes);
  await immutable(key+'.json',F.encode(JSON.stringify({schema:'cae.legacy.copy.v1',identity:id,source:'v2-indexed-markdown',
   bytes:bytes.length,sha256:digest,file:key+'.md.txt',canonical:false,deletionAuthorized:false},null,2)+'\n'));
  return digest;
 }
 async function reviewBatch(o,ids,writer,legacy,dir,port,guard,output){
  const items=[];
  let cursor=o.cursor;
  while(cursor<ids.length&&items.length<3){
   await guard();
   const cid=ids[cursor],id=address(o.provider,o.account,cid);
   const row={position:++cursor,key:A.digest(id).slice(0,12)};
   const target=await port.read(id);
   row.target=target.state;
   if(target.state==='verified'){
    const doc=root.CAEConversationObservation.validate(target.record.artifact,id);
    row.dialogue=doc.coverage.dialogue===true;
    row.revision=target.revision.slice(0,12);
   }
   let source;
   try{source=await writer.readArchivedChat(legacy,o.account,cid);}
   catch(e){if(e.code!=='LOCAL_ARCHIVE_UNAVAILABLE')throw e;}
   row.source=source?'verified':'unverified';
   row.status='unverified';
   if(source&&target.state==='missing'){
    row.status='missing_in_v3';
    if(o.action==='preserve'){
     row.copy=await preserveLegacy(output,legacy,dir,id,source,async()=>{
      await guard();requireThat((await port.read(id)).state==='missing','Target changed. Review again.');
     });
    }
   }else if(source&&target.state==='verified'){
    const before=Date.parse(source.report.updated),after=Date.parse(target.record.artifact.revision.providerUpdated);
    row.status=!row.dialogue?'partial_recovery':after>before?'newer_provider_revision':
     before>after?'legacy_newer':before===after?'same_timestamp_unverified':'unverified';
   }else if(target.state==='corrupt')row.status='review_receipts';
   items.push(row);
  }
  await guard();
  return {state:cursor===ids.length?'end of eligible index':'continue',cursor,eligible:ids.length,itemsReviewed:items,
   scope:'indexed chats only',disposition:'keep v2',deletionAuthorized:false};
 }
 async function rebuild(o,legacy,dir,writer,port,transport,auth,check,output){
  const {provider,account,rootId}=o;
  requireThat(legacy?.kind==='directory','Choose a v2 root.');
  async function plan(){
   await F.permission(legacy,'read');
   await root.CAEReadableVaultFSA.disjoint(legacy,dir);
   const reg=await writer.registeredWorkspace(legacy,account);
   requireThat(reg,'No matching v2 workspace.');
   const index=await writer.readWorkspaceIndex(legacy,reg.prefix,account);
   const k=root.ChatArchiveSyncPolicy.restrictionKey(provider,account);
   return rebuildPlan(provider,account,rootId,reg.prefix,index.chats,(await chrome.storage.local.get(k))[k]);
  }
  const {ids,...summary}=await plan();
  if(['policyExport','policyCompare'].includes(o.action)){
   requireThat(o.token===summary.token,'Preview again.');
   const k=root.ChatArchiveSyncPolicy.restrictionKey(provider,account);
   const rule=(await chrome.storage.local.get(k))[k]??null;
   requireThat(A.digest(rule)===summary.policyDigest,'Policy changed. Preview again.');
   const make=value=>({schema:'cae.policy.preview.v1',scope:A.digest([provider,account,rootId]),restriction:value});
   const data=make(rule);
   if(o.action==='policyExport')return {state:'preview only',document:{...data,revision:A.digest(data)}};
   const doc=o.document;
   requireThat(doc&&doc.scope===data.scope&&doc.schema===data.schema&&doc.revision===A.digest(make(doc.restriction)),'Foreign or altered preview.');
   const reg=await writer.registeredWorkspace(legacy,account);
   const {chats}=await writer.readWorkspaceIndex(legacy,reg.prefix,account);
   const proposed=rebuildPlan(provider,account,rootId,reg.prefix,chats,doc.restriction??undefined);
   const before=new Set(ids),after=new Set(proposed.ids);
   await check();requireThat((await plan()).token===o.token,'Preview again.');
   return {state:'preview only',sameRevision:doc.revision===A.digest(data),added:proposed.ids.filter(x=>!before.has(x)).length,
    removed:ids.filter(x=>!after.has(x)).length,activated:false};
  }
  const slot='cae.rebuild.cursor.v1.'+A.digest([provider,account,rootId]);
  if(o.action==='previewRebuild'){
   const prior=(await chrome.storage.local.get(slot))[slot];
   const resume=prior?.token===summary.token&&Number.isSafeInteger(prior.cursor)&&prior.cursor>0&&prior.cursor<ids.length?prior.cursor:0;
   return {...summary,eligible:ids.length,state:'preview',cursor:resume,activated:false};
  }
  const guard=async()=>{
   await check();
   requireThat((await plan()).token===o.token,'Index or policy changed. Preview again.');
  };
  if(o.action==='resetPass'){
   await guard();await chrome.storage.local.set({[slot]:null});
   return {state:'pass reset; v2 remains active',activated:false,cursor:0};
  }
  requireThat(o.token===summary.token&&Number.isSafeInteger(o.cursor)&&o.cursor>=0&&o.cursor<ids.length,'Preview again.');
  if(['reconcile','preserve'].includes(o.action))return reviewBatch(o,ids,writer,legacy,dir,port,guard,output);
  const checkpoint=async cursor=>{
   await guard();
   await chrome.storage.local.set({[slot]:{token:o.token,cursor}});
  };
  if(o.action==='defer'){
   await checkpoint(o.cursor+1);
   return {state:'deferred for review',position:o.cursor+1,cursor:o.cursor+1,activated:false};
  }
  const results=[];
  let cursor=o.cursor;
  while(cursor<ids.length&&results.length<3){
   if(results.length)await new Promise(resolve=>setTimeout(resolve,2000));
   await guard();
   const cid=ids[cursor],id=address(provider,account,cid),prior=await port.read(id);
   if(prior.state==='verified'){
    root.CAEConversationObservation.validate(prior.record.artifact,id);
    results.push('present');
   }else{
    requireThat(prior.state==='missing','Unverified target. Inspect before continuing.');
    const {observation}=await root.CAEConversationObservation.readProjection({
     providerId:provider,workspaceId:account,conversationId:cid,purpose:'archive',
     read:async()=>(await transport.readBound(auth,'observation',{chat:{id:cid},scope:'selected_path',purpose:'archive'})).result
    });
    const graph=observation.content.data;
    requireThat(graph.scope==='selected_path'&&graph.activeEvidence==='provider'&&observation.coverage.dialogue===true,'Incomplete path. Retry later.');
    const record=C.encode(observation);
    await guard();
    await port.publish(record,{expectedRevision:null,check:guard});
    const verified=await port.read(id);
    requireThat(verified.state==='verified'&&C.serialize(verified.record)===C.serialize(record),'Rebuild readback failed.');
    results.push('saved');
   }
   await checkpoint(++cursor);
  }
  return {state:cursor===ids.length?'end of pass; reconcile next':'continue',cursor,eligible:ids.length,results,activated:false};
 }
// @historical-end
 // User operations share one pinned directory and never infer a v2 destination.
 const standard=new Set(['chatEvidence','viewConfig','workspaceReview','trashChange','accessProbe','open','initialize','save','selected','inspect','reviewUploads','reviewSelected','uploads','versions','append','liveConfig','collection','collectionConfig','monitorStart','monitorPause','monitorStatus','inventory','replicaReview','configHistory','savedConfig','reviewClaim','clearClaim','saveCatalog','inspectCatalog','catalogFiles','catalogFetch','catalogExclude','catalogInclude','catalogLimit','catalogAll']);
 // Only the Worker admits overlapping requests. File receipts remain authoritative.
 function createBatches(execute,session,clear){
  const active=new Map(),key=o=>'cae.v3.batch.'+JSON.stringify([o.provider,o.account]);
  async function status(o){
   const k=key(o),current=active.get(k);
   if(current)return {...current};
   const last=(await session.get(k))[k];
   if(!last)return {state:'none'};
   return last.state==='running'?{...last,state:'interrupted',inspectRequired:true}:last;
  }
  async function submit(o){
   const k=key(o);
   if(active.has(k)){
    if(active.get(k).operationId!==o.operationId)void clear(o.handle).catch(()=>{});
    throw Error('Batch already running. Check batch status.');
   }
   const current={rootId:o.rootId,operationId:o.operationId,action:o.action,state:'running',stage:'admitted',saved:0,skipped:0};
   active.set(k,current);
   const update=async fields=>{
    Object.assign(current,fields,{updated:Date.now()});
    await session.set({[k]:{...current}}).catch(()=>{});
   };
   try{
    await update({});
    const result=await execute(o,async(stage,stats={})=>{
     const {saved,skipped,remaining,carried}=stats;
     await update({stage,saved,skipped,remaining,carried});
    });
    await update({...result,stage:'settled'});
    return result;
   }catch(e){
    await update({state:'failed',code:e.code||'BATCH_FAILED',inspectRequired:true});throw e;
   }finally{
    active.delete(k);
    void clear(o.handle).catch(()=>{});
   }
  }
  return {status,submit};
 }
 // RETIRE IN C (V3-02, C3 placement work). Keep the existing UI wires
 // and session checkpoints until ordinary commands support late recovery.
 function createController({execute,session,clear,profiles=root.CAEProviderJobProfiles}){
  const batches=createBatches(execute,session,clear);
  function verify(o){
   const profile=profiles?.[o?.provider];
   requireThat(profile?.storage?.().validAccount(o.account),'Invalid Working Vault scope.');
  }
  return Object.freeze({
   async status(o){
    verify(o);
    const last=await batches.status(o);
    if(last.state==='none')return last;
    if(!o.rootId||!last.rootId||last.rootId!==o.rootId)return {state:'unavailable'};
    const {rootId,...safe}=last;
    return safe;
   },
   async submit(o){
    verify(o);
    if(['save','selected'].includes(o.action))requireThat(Array.isArray(o.archive),'Refresh the panel before saving to v3.');
    if(o.action!=='versions'&&!(o.action==='uploads'&&o.review===undefined))return execute(o);
    requireThat(typeof o.operationId==='string'&&o.operationId.length>0&&o.operationId.length<=128,'Missing operation ID.');
    return batches.submit({...o});
   }
  });
 }
 async function placeBatch(action,rows,{check,place,progress}){
  const versions=action==='versions';
  const eligible=rows.filter(x=>versions?['compiled_html','extracted_text'].includes(x.resource.representation):
    userOriginal(x));
  const stats={state:versions?'no_eligible_versions':'no_eligible_uploads',carried:0,saved:0,skipped:0,remaining:eligible.length};
  let total=0;
  for(const row of eligible){
   const budget=versions?limit:row.resource.size;
   if(!Number.isSafeInteger(budget)||budget<0||budget>limit)continue;
   if(total+budget>64*1024*1024||stats.saved>=10)break;
   await check();
   await progress('verify',stats);
   const r=await place(row,stats);
   requireThat(['saved','skipped'].includes(r?.state)&&Number.isSafeInteger(r.bytes)&&r.bytes>=0&&r.bytes<=budget&&
    r.representation===row.resource.representation,'Invalid placement receipt.');
   if(r.carried)stats.carried++;
   stats[r.state]++;stats.remaining--;if(r.state==='saved')total+=r.bytes;
   await progress('readback',stats);
  }
  return {...stats,state:stats.remaining?'partial':eligible.length?'verified':stats.state};
 }
 // UI timeouts do not cancel the worker. Refuse duplicate writes during a late reply.
 const activeWrites=new Set();
 async function run(o,progress){
  if(['chatEvidence','viewConfig','workspaceReview','accessProbe','monitorPause','monitorStatus','open','inspect','review','replicaReview','configHistory','savedConfig','reviewClaim','inspectCatalog'].includes(o.action))
   return execute(o,progress);
  const key=JSON.stringify([o.provider,o.account]);
  if(activeWrites.has(key))throw Object.assign(Error('A Working Vault operation is still running.'),{code:'VAULT_BUSY'});
  activeWrites.add(key);
  try{return await execute(o,progress);}finally{activeWrites.delete(key);}
 }
 async function execute(o,progress=async()=>{}){
  const cycle=o[cycleKey];
  const authorize=cycle?cycle.check:standard.has(o.action)?async()=>{}:enabled;
  await authorize();
  if(o.action==='restore')requireThat(o.confirmed===true,'Confirm the selected generation first.');
  const {provider,account,tabId,action,handle,rootId}=o,store=root.ChatArchiveManualStore;
  const job=root.CAEProviderJobProfiles?.[provider];
  requireThat(job?.storage?.().validAccount(account)&&Number.isInteger(tabId)&&(['monitorStatus','monitorPause'].includes(action)||store.validId(handle)),'Verify the provider and workspace.');
  if(action==='monitorPause'||action==='monitorStatus'){
   const s=await root.CAEBackgroundHost.working(action,{provider,account,tabId});
   return {state:s.status,enabled:s.enabled,queue:s.queue,lastCode:s.lastCode,root:s.vaultRelation?.rootName,lastScan:s.lastScan,lastCapture:s.lastCapture,tracked:s.trackedChats,access:s.access?.worker,holder:s.access?.offscreen,retained:s.access?.retained,stage:s.stage,retryAt:s.retryAt,selectionReason:s.selectionReason,selectionDeltaMs:s.selectionDeltaMs??null,confirmedDeltaMs:s.captureHistory?.at(-1)?.confirmedDeltaMs??null};
  }
  const dir=await store.directory(handle);
  requireThat(dir?.kind==='directory','Choose a separate Working Vault.');
  if(['chatEvidence','viewConfig','workspaceReview','trashChange'].includes(action)||action==='savedConfig'&&o.localOnly===true)
   return localServices(o,dir,job,store);
  // Passive panel readback is local. Never reconnect a monitor, read a
  // provider, or accept a caller-selected replacement through this path.
  if(action==='open'&&o.passive===true){
   const saved=await store.workingFolders(provider,account);
   requireThat(rootId&&saved?.rootId===rootId&&saved.dir?.kind==='directory'&&
    await dir.isSameEntry(saved.dir),'Saved v3 binding changed.');
   await F.permission(dir,'readwrite');
   const opened=await F.opened(address(provider,account,'workspace'),{
    development:true,dir,writer:job.writer(),rootId,check:async()=>{}
   });
   await F.permission(dir,'readwrite');
   return {state:'connected',rootId:opened.rootId};
  }
  const localCatalog=['catalogFiles','inspectCatalog','catalogLimit','catalogAll','catalogInclude','catalogExclude'].includes(action);
  const transport=localCatalog?null:root.ChatArchiveJobTransport.forProvider(provider),auth={accountId:account,tabId,forceStatus:true};
  async function current(){
   const t=await transport.verifyTab(auth);
   try{return t.scope.currentId;}finally{t.rpc.close();}
  }
  const chatId=localCatalog?null:await current(),id=address(provider,account,chatId||'workspace');
  if(action==='accessProbe'){
   const saved=await store.workingFolders(provider,account);
   requireThat(saved?.rootId===rootId&&saved.dir?.kind==='directory','Saved binding changed.');
   const grant=async h=>{
    try{const s=await h.queryPermission({mode:'readwrite'});return ['granted','prompt','denied'].includes(s)?s:'unknown';}
    catch{return 'unknown';}
   };
   const same=await dir.isSameEntry(saved.dir).catch(()=>false);
   return {worker:await grant(dir),stored:await grant(saved.dir),same};
  }
  const writer=job.writer(),access={development:true,dir,writer,check:cycle?cycle.check:async()=>{}};
  const rt=root.CAEVaultV3Runtime.create();
  if(action==='initialize'){
   const marker=await F.initialize(access,id);
   return {state:'initialized',rootId:marker.root_id};
  }
  if(action!=='open'||rootId!==undefined){
   requireThat(typeof rootId==='string'&&rootId,'Open the Working Vault again.');
   access.rootId=rootId;
  }
  const opened=await F.opened(id,access);
  if(action==='open'){
   let monitor;
   if(!o.passive&&rootId&&root.CAEBackgroundHost?.working){
    try{
     const state=await root.CAEBackgroundHost.working('reconnect',{provider,account,tabId},dir);
     monitor=state?.status;
    }catch(e){monitor=e.code||'MONITOR_RECHECK_REQUIRED';}
   }
   return {state:'connected',rootId:opened.rootId,...(monitor?{monitor}:{})};
  }
  const port=await rt.bind(id,access);
  const check=async()=>{await authorize();await opened.assertBound();requireThat(await current()===chatId,'Conversation changed.');};
  const originals=['catalogFiles','catalogFetch','catalogExclude','catalogInclude','catalogLimit','catalogAll'].includes(action);
  if(action==='saveCatalog'||action==='inspectCatalog'||originals){
   const kind='cae.inventory.resources',identity={...id,kind,artifactId:'workspace-resources'};
   const writing=action==='saveCatalog'||action==='catalogFetch';
   requireThat(!writing||o.confirmed===true,'Confirm the workspace inventory first.');
   const validate=async()=>{
    if(cycle)await cycle.check();
    const saved=await store.workingFolders(provider,account);
    requireThat(saved?.rootId===rootId&&saved.dir?.kind==='directory'&&await dir.isSameEntry(saved.dir),
     'Current v3 folder changed. Review the inventory again.');
    await opened.assertBound(writing?'readwrite':'read');
   };
   const read=async()=>{
    const r=await port.read(identity);
    if(r.state==='missing')return r;
    const a=r.record?.artifact,c=a?.content,v=c?.data;
    requireThat(r.state==='verified'&&A.sameIdentity(a.identity,identity)&&c.type===kind&&c.version===1&&
     a.metadata.source==='provider'&&a.coverage.originals===false&&v?.complete===a.coverage.inventory&&
     Array.isArray(v.records)&&Array.isArray(v.sources)&&Array.isArray(v.folders)&&v.coverage,
     'Unverified v3 inventory. Review the saved generation.');
    return r;
   };
   const summary=(r,state)=>{
    const a=r.record.artifact,d=a.content.data;
    return {state,saved:a.metadata.saved,coverage:d.complete?'complete':'partial',records:d.records.length,
     folders:d.folders.length,sources:d.sources.length,projects:new Set(d.sources.map(x=>x.project)).size,
     conflicts:d.coverage.conflicts,metadataOnly:true};
   };
   await validate();
   const before=await read();
   if(originals)return catalogOriginals({o,job,auth:{...auth,timeout:120000},transport,port,identity,before,validate,read,current});
   if(!writing){
    await validate();
    return before.state==='missing'?{state:'missing'}:summary(before,'verified');
   }
   requireThat(job.wire.libraryInventory&&job.projectCatalog,'Inventory unavailable for this provider.');
   const {result}=await transport.readBound({...auth,timeout:120000},'libraryInventory');
   const data=root.CAEResourceCatalog.snapshot(job,account,result);
   await validate();
   const finish=async(r,state)=>{
    const result=summary(r,state);
    if(!cycle)return result;
    await validate();
    if(!cycle.originals)return result;
    const transfers=await catalogOriginals({o:{...o,action:'catalogFetch'},job,auth:{...auth,timeout:120000},
     transport,port,identity,before:r,validate,read,current});
    return {...result,transfers};
   };
   if(before.state==='verified'&&A.digest(before.record.artifact.content.data)===A.digest(data)){
    const latest=await read();
    requireThat(latest.revision===before.revision,'Inventory changed during scan.');
    await validate();return finish(latest,'unchanged');
   }
   const record=C.encode(A.make({identity,content:{type:kind,version:1,data},
    metadata:{title:'Library and Project Sources',source:'provider',saved:new Date().toISOString()},
    coverage:{dialogue:null,graph:null,references:null,inventory:data.complete,metadata:false,originals:false}}));
   await current();await validate();
   if(cycle)await cycle.checkpoint(before.revision||null);
   const published=await port.publish(record,{expectedRevision:before.revision,check:validate});
   const latest=await read();
   requireThat(latest.state==='verified'&&C.serialize(latest.record)===C.serialize(record),
    'Inventory publication requires review.');
   await validate();return finish(latest,published.status);
  }
  if(action==='reviewClaim'||action==='clearClaim'){
   const validate=async()=>{
    await check();
    const saved=await store.workingFolders(provider,account);
    requireThat(saved?.rootId===rootId&&await dir.isSameEntry(saved.dir),'Saved v3 binding changed.');
   };
   await validate();
   const rows=await writer.inspectMaintenanceClaims(dir);
   const install=(await root.chrome.storage.local.get(writer.INSTALL_KEY))[writer.INSTALL_KEY];
   const uuid=/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
   const prefix='writer-'+install+'-',row=rows[0];
   const own=rows.length===1&&row.size===0&&row.raw===''&&uuid.test(install)&&
    row.name.startsWith(prefix)&&row.name.endsWith('.lock')&&uuid.test(row.name.slice(prefix.length,-5));
   const token=own?A.digest([provider,account,rootId,await writer.physicalRootIdentity(dir),rows]):null;
   if(action==='reviewClaim')return {state:own?'review':rows.length?'protected':'clear',count:rows.length,token};
   requireThat(own&&o.confirmed===true&&o.token===token,'Review this installation’s empty claim again.');
   const removed=await writer.clearMaintenanceClaims(dir,rows,true,validate);
   return {state:'removed',removed};
  }
  if(action==='savedConfig')return verifiedConfig(port,id,check);
  if(action==='inventory'){
   await check();
   let r=await port.generationInventory();
   if(r.state==='stale'){await check();r=await port.generationInventory({restart:true});}
   await check();
   return {state:r.state,run:r.run,progress:r.progress,deletionAuthorized:false};
  }
  if(action==='review'){
   await check();const report=await rt.reviewRetention(id,access,'mirror');await check();
   return {state:report.state,counts:report.counts,gaps:report.gaps.map(x=>x.code).slice(0,10),deletionAuthorized:false};
  }
  if(action==='monitorStart'){
   await check();
   // RETIRE IN C (R04). This explicit test command cannot change ordinary enrollment.
   const result=await root.CAEBackgroundHost.working(action,{provider,account,tabId},dir);
   return {state:result.status,enabled:result.enabled,enrollment:result.enrollment};
  }
  if(action==='liveConfig'){
   const profile=root.CAEConfigurationProfiles[provider];
   const {result}=await transport.readBound({...auth,timeout:120000},'workspaceSnapshot',
    {projectIds:null,includePersonalization:true,includeConfiguration:true});
   await check();
   const model=profile.liveModel?profile.liveModel(result,account):profile.configModel(result,account,{saved:false});
   return saveConfig(port,id,model,check,'provider');
  }
  if(['reviewUploads','reviewSelected','uploads'].includes(action)){
   const submit=action==='uploads';
   const ids=submit?(Array.isArray(o.review)?o.review.map(x=>x?.chatId):[]):action==='reviewSelected'?o.ids:[chatId];
   requireThat(Array.isArray(ids)&&ids.length&&ids.length<=30&&new Set(ids).size===ids.length&&
    ids.every(cid=>typeof cid==='string'&&/^[a-zA-Z0-9_-]{8,120}$/.test(cid)),'Review 1–30 saved chats first.');
   const identities=ids.map(cid=>address(provider,account,cid));
   if(!submit){
    const groups=[];
    for(const identity of identities){
     await check();
     const {snapshot,rows,token,reason,omitted}=await originalRows(port,identity,rootId);
     groups.push({chatId:identity.artifactId,title:snapshot?.title,token,reason,omitted,
      files:rows.map(({key,resource:r,item})=>({key,name:r.name,size:r.size,message:snapshot.items.indexOf(item)+1}))});
    }
    await check();return {state:'review',groups};
   }
   if(o.current===true)requireThat(ids.length===1&&ids[0]===chatId,'Current chat changed.');
   const uploads=await prepareOriginals(port,identities,rootId,o.review);
   await check();
   const state=await root.ChatArchiveManualJobs.submitTyped({development:true,provider,tabId,rootId,
    identity:identities[0],identities,uploads,requestId:crypto.randomUUID()},dir);
   return {state:state.status,job:state.id,total:state.totalChats,originals:uploads.reduce((n,x)=>n+x.files.length,0)};
  }
  if(action==='selected'||action==='save'){
   const currentOnly=action==='save';
   const ids=currentOnly?[chatId]:o.ids;
   const full=o.archive!==undefined;
   requireThat(!currentOnly||chatId&&(!full||o.currentId===chatId),'Current conversation changed. Refresh first.');
   requireThat(Array.isArray(ids)&&ids.length>0&&ids.length<=30&&new Set(ids).size===ids.length&&
    ids.every(cid=>typeof cid==='string'&&/^[a-zA-Z0-9_-]{8,120}$/.test(cid)),'Select 1–30 distinct provider chats.');
   const identities=ids.map(cid=>address(provider,account,cid));
   requireThat(!full||Array.isArray(o.archive)&&o.archive.length===ids.length,'Review file options before saving.');
   const validate=async()=>{
    if(!full)return check();
    const saved=await store.workingFolders(provider,account);
    requireThat(saved?.rootId===rootId&&await dir.isSameEntry(saved.dir),'Saved Vault changed. Reconnect first.');
    for(const [i,item] of identities.entries())if((await originalPolicy(item)).stamp!==o.archive[i])stale();
    await check();
   };
   await validate();
   let selection;
   if(currentOnly){
    const {result}=await transport.readBound(auth,'observation',{chat:{id:chatId},scope:'selected_path',purpose:'current',requireCurrent:true});
    const graph=root.CAEConversationObservation.validate(result,id).content.data;
    requireThat(graph.activeEvidence==='provider'&&graph.active&&(!o.branchNode||o.branchNode===graph.active),'Wait for a stable selected path.');
    selection={scope:'selected_path',leaf:graph.active,...(full?{archive:o.archive[0]}:{})};
    await validate();
   }
   const state=await root.ChatArchiveManualJobs.submitTyped({development:true,provider,tabId,rootId,identity:identities[0],
    ...(currentOnly?{selection}:{identities,archive:o.archive}),requestId:crypto.randomUUID()},dir);
   return {state:state.status,job:state.id,total:state.totalChats};
  }
  if(action==='configHistory'){await check();return opened.recentGenerations(configId(id));}
// @historical-begin
  if(action==='saveConfiguration')return captureConfig(o,id,dir,writer,port,check);
// @historical-end
  if(action==='replicaReview'){
   requireThat(chatId,'Open the conversation to check.');
   await check();const report=await opened.replicaReview(id);await check();
   return {...report,deletionAuthorized:false};
  }
// @historical-begin
  if(['previewRebuild','rebuild','defer','reconcile','preserve','policyCompare','policyExport','resetPass'].includes(action))
   return rebuild(o,await store.directory(o.file),dir,writer,port,transport,auth,check,action==='preserve'?await store.directory(o.output):null);
// @historical-end
  if(o.source&&['collection','collectionConfig','readable'].includes(action))await root.CAEReadableVaultFSA.disjoint(await store.directory(o.source),await store.directory(o.file));
  if(['collection','collectionConfig'].includes(action))return collection(port,id,access,await store.directory(o.file),check,action==='collectionConfig');
  if(action==='restore'){
   const backup=await store.directory(o.file);
   requireThat(backup?.kind==='file'&&/^[a-f0-9]{64}\.csd\.json$/.test(backup.name),'Select an exact generation file.');
   const f=await backup.getFile();
   requireThat(f.size<=48*1024*1024,'Backup is too large.');
   const bytes=new Uint8Array(await f.arrayBuffer()),record=C.parse(F.decode(bytes)),source=record.artifact.identity;
   requireThat(source.providerId===provider&&source.workspaceId===account&&source.namespace===null,'Foreign workspace or namespace.');
   await check();
   return port.recoverExact(source,backup.name.slice(0,64),bytes,{check});
  }
  requireThat(chatId,'Open a saved conversation first.');
  if(action==='inspect'){
   const s=await inspect(port,id);
   const links=s.state==='verified'?await inherited(port,id,s):null;
   const {title,created,pathScope,archivable,...view}=s;
   return {...view,chatId,inherited:links?.resolved.size||0,ambiguous:links?.ambiguous.size||0,resources:s.resources.filter(x=>job.wire.resourceRead||x.resource.stream).map(x=>({item:x.item,id:x.resource.id,name:x.resource.name,representation:x.resource.representation}))};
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
  async function acquire(resource){
   requireThat(resource.representation!=='original','Review saved uploads first.');
   requireThat(job.wire.resourceRead,'Original retrieval unavailable.');
   const {result}=await transport.readBound(auth,'resourceRead',{resource});
   return result;
  }
  if(action==='versions'){
   requireThat(chatId===o.chatId,'Conversation changed.');
   const snapshot=await inspect(port,id);
   requireThat(snapshot.state==='verified'&&snapshot.revision===o.revision,'Inspect again.');
   await progress('index');
   const index=await inherited(port,id,snapshot);
   return placeBatch(action,snapshot.resources,{check,progress,
    place:({item,resource},stats)=>append(port,id,{...item,revision:o.revision,resourceId:resource.id},async selected=>{
     await progress('receive',stats);
     const result=await acquire(selected);
     await progress('publish',stats);
     return result;
    },check,index)});
  }
  if(action==='append'){
   requireThat(chatId===o.chatId,'Conversation changed.');
   if(o.resourceId){
    const snap=await inspect(port,id);
    requireThat(!snap.resources.some(x=>x.resource.id===o.resourceId&&x.resource.representation==='original'),
     'Use Review saved uploads to choose originals.');
   }
   return append(port,id,o,async resource=>{
    if(resource)return acquire(resource);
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
 root.CAEWorkingVault=Object.freeze({originalName,catalogRows,memberFor,configSections,inspect,inherited,pollCatalog,reviewOriginals,archiveOriginals,monitorOriginal,deliverOriginals,append,collection,run,createController,createBatches,placeBatch,saveConfig,
// @historical-begin
 rebuildPlan,rebuild,preserveLegacy
// @historical-end
 });
})(globalThis);
