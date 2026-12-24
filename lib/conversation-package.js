/* Portable archive builder. Only normalized resource identities, verified
 * bytes and local package paths enter the renderer. No provider URLs. */
(function(root){'use strict';
 const MAX_ITEM=8*1024*1024,MAX_TOTAL=100*1024*1024,MAX_FILES=2000;
 const abort=()=>Object.assign(Error('Workspace changed during export.'),{code:'WORKSPACE_CHANGED'});
 const fail=(message,code)=>Object.assign(Error(message),{code});
 function decode(r,p){if(!p||p.id!==r.id||p.representation!==r.representation||!Number.isSafeInteger(p.bytes)||p.bytes<0||p.bytes>MAX_ITEM||typeof p.base64!=='string'||p.base64.length>Math.ceil(MAX_ITEM/3)*4)throw fail('Invalid resource payload.','INVALID_RESPONSE');const raw=atob(p.base64),data=Uint8Array.from(raw,c=>c.charCodeAt(0));if(data.length!==p.bytes||['original','observed_output'].includes(r.representation)&&(r.size!==p.bytes||r.mime!==p.mime))throw fail('Resource byte evidence differs.','INVALID_RESPONSE');return data;}
 const E=()=>root.ChatArchiveExportSelection||(typeof require==='function'?require('./export-selection.js'):null),C=()=>root.CAECSDCore||(typeof require==='function'?require('./csd-core.js'):null);
 const LIMITS=Object.freeze({maxFileBytes:MAX_ITEM,maxTotalBytes:MAX_TOTAL,maxFiles:MAX_FILES});
 // The read port supplies its own workspace proof; the common controller
 // checks identity at the read boundary and never guesses a replacement.
 async function readVerified({id,verify,read}){
  await verify();const chat=await read();
  if(!chat||chat.id!==id||!Array.isArray(chat.messages))throw fail('Unexpected conversation identity.','SELECTION_CHANGED');
  await verify();return chat;
 }
 function prepare(chat,{selection,context,documentFormat='markdown',metadataOnly,compatibilityOnly=false,expectedId=chat?.id}={}){
  if(chat?.id!==expectedId)throw fail('Unexpected conversation identity.','SELECTION_CHANGED');
  const chosen=E().validate(chat,selection),files=E().attachments(chat,chosen),format=C().format(documentFormat);
  // Only a uniquely bound observed output can be reacquired. Metadata
  // remains reportable even when there is no safe transfer route.
  const resources=new Map((chat.resources||[]).map(r=>[r.id,r]));for(const a of files)if(a.relationship==='conversation_local_resource'){const r=resources.get(a.resourceId);a.catalogOnly=!(r?.representation==='observed_output'&&r.requestable&&!r.identityConflict&&r.placements?.length===1&&r.placements[0].chatId===chat.id&&r.placements[0].messageId===a.messageId);if(r?.representation==='metadata_only'&&r.placements?.some(p=>p.chatId===chat.id&&p.messageId===a.messageId))a.sizeBytes=r.size??null;}
  const core=context?C().compile(chat,{...context,selection:chosen,metadataOnly:metadataOnly??!files.length,compatibilityOnly}):null;
  // The CSD already applies complete-conversation, category and placement
  // filtering to catalog-only resources. Account for the same objects in
  // both delivery lanes, without admitting a speculative original read.
  if(core)for(const section of core.document.sections){
   if(section.type!=='attachment'||section.relationship!=='conversation_catalog'||section.occurrenceKey)continue;
   files.push({key:section.id,keys:[section.id],catalogOnly:true,resourceId:section.resourceId,fileId:section.fileId,
    name:section.title,origin:section.origin||'unknown',sizeBytes:section.expectedBytes,mimeType:section.mimeType,
    messageId:section.ownerMessageId,messageIds:section.ownerMessageId?[section.ownerMessageId]:[],conversationId:chat.id});
  }
  if(metadataOnly!==true&&files.length>MAX_FILES)throw fail('Select fewer attachments.','SELECTION_INVALID');
  return {selection:chosen,files,format,core};
 }
 // Opt-in contract projection; reference evidence is metadata only.
 function prepareObservation(observation,{selection,context,documentFormat='markdown',leaf=null,metadataOnly=true,compatibilityOnly=false}={}){
  if(!context?.providerId||!context?.workspaceId||!context?.conversationId)throw fail('Verified observation scope required.','OBSERVATION_SCOPE');
  const O=root.CAEConversationObservation||(typeof require==='function'?require('./conversation-observation.js'):null);
  const chat=O.project(observation,{leaf,expectedIdentity:{providerId:context.providerId,workspaceId:context.workspaceId,kind:O.KIND,artifactId:context.conversationId,namespace:null}});
  return prepare(chat,{selection,context,documentFormat,metadataOnly,compatibilityOnly,expectedId:context.conversationId});
 }
 function finalize(core,results,{renderer,format='markdown',metadataOnly=false,info={},decorate=null,selection=null}={}){
  const c=C(),ready=c.withTransfers(core,results,{metadataOnly}),output=c.render(ready,renderer,format,info);
  if(format==='markdown'&&decorate)output.text=decorate(output.text,c.markdownView(ready).chat,selection);
  return {ready,output};
 }
 function captureMetadata(chat,ids){const sourceIds=[...new Set((chat.messages||[]).filter(m=>!ids||ids.has(m.id)).map(m=>m.sourceMessageId||m.id))],c=chat.completeness||{};return ['capture_complete: '+(typeof chat.complete==='boolean'?chat.complete:'null'),...['conversation','resources','metadata'].map(k=>'capture_'+k+'_complete: '+(typeof c[k]==='boolean'?c[k]:'null')),'excluded_categories: '+JSON.stringify(chat.excludedCategories||[]),'provider_source_message_ids: '+JSON.stringify(sourceIds)].join('\n');}
 function decorateCapture(md,chat,selection){const ids=selection?.messageIds?new Set(selection.messageIds):null;return md.replace('\n---\n','\n'+captureMetadata(chat,ids)+'\n---\n');}
 function basename(chat,fallback='Untitled chat'){
  const P=root.ChatArchivePaths||(typeof require==='function'?require('./paths.js'):null);
  return P.safe(chat.title||fallback,100)+' ['+P.safe(chat.id,80)+']';
 }
 function counts(rows,includeZero=true){return rows.reduce((out,r)=>(out[r.status]=(out[r.status]||0)+1,out),includeZero?{saved:0,unavailable:0,failed:0,skipped:0,cancelled:0}:{});}
 function selectedReport({chat,provider,workspace,createdAt,selection,partial=false,cancelRequested,limits=LIMITS,results,receivedBytes=0,storedBytes=0}){
  // Existing ChatGPT report schema is the common contract; retain field
  // order and values for admitted durable jobs and historical consumers.
  const coverage={references_complete:chat.resourceReferencesComplete??null,inventory_complete:chat.resourceInventoryComplete??null,provider_resources_complete:chat.completeness?.resources??null};
  const hasCoverage=Object.values(coverage).some(v=>typeof v==='boolean')||results.some(r=>r.catalogOnly);
  const requestOutcome=requestedCoverage(chat,results);
  return {schema:'cae.selected-export-report.v1',provider,conversation_id:chat.id,
    branch_node:chat.branchNode||null,workspace,created_at:createdAt,
    selection,...(Array.isArray(selection?.textMessageIds)?{selection_id_semantics:'normalized_message_components; one visible response row may contain multiple text/Thinking/work-log components; attachment IDs identify occurrences'}:{}),partial:!!partial||requestOutcome?.text==='partial'||requestOutcome?.files==='partial'||results.some(r=>r.status!=='saved'),...(requestOutcome?{requested_coverage:{...requestOutcome,outcome:partial||requestOutcome.text==='partial'||requestOutcome.files==='partial'?'partial':'complete'}}:{}),...(cancelRequested===true?{cancel_requested_at_preparation:true}:{}),limits,counts:counts(results,false),
    ...(hasCoverage?{resource_coverage:coverage}:{}),
    received_bytes:receivedBytes,stored_bytes:storedBytes,files:results};
 }
 function requestedCoverage(chat,results){const r=chat.requestedSelection;if(!r)return null;
  const originalKeys=new Set((results||[]).filter(x=>x.status==='saved'&&(x.representation==null||x.representation==='original')&&/^[a-f0-9]{64}$/.test(x.sha256||'')).flatMap(x=>x.keys||[x.key]));
  return {text:r.text,files:r.attachmentIds.length?r.attachmentIds.every(x=>originalKeys.has(x))?'complete':'partial':'not_requested',source_dialogue:r.sourceDialogue};}
 function captureStatus(chat){return chat?.complete===false||Object.values(chat?.completeness||{}).some(x=>x===false)?'incomplete':chat?.complete===true&&!Object.values(chat?.completeness||{}).some(x=>x!==true)?'complete':'unknown';}
 function batchReport({selectionCount,prepared,failed,partial=false,cancelRequested,attachmentCounts={},attachmentBytes=0,localPrepared=0,warnings=null,captureCounts={}}){
  return {schema:'cae.conversation-zip-report.v1',selection_count:selectionCount,prepared,failed,partial:!!partial,...(cancelRequested===true?{cancel_requested_at_preparation:true}:{}),delivery_preparation_complete:!partial&&prepared===selectionCount&&failed===0,capture_counts:{complete:captureCounts.complete||0,incomplete:captureCounts.incomplete||0,unknown:Math.max(0,prepared-(captureCounts.complete||0)-(captureCounts.incomplete||0))},browser_delivery:'not_yet_observed',
    attachment_counts:{...counts([]),...attachmentCounts},attachment_bytes:attachmentBytes,local_markdown_prepared:localPrepared,local_originals_included:false,...(Array.isArray(warnings)&&warnings.length?{warnings:warnings.slice(0,200).map(x=>String(x).slice(0,300))}:{})};
 }
 function resourceResult(a,extra={}){return {key:a.key,keys:a.keys||[a.key],name:a.name,origin:a.origin,fileId:a.fileId||null,messageId:a.messageId||null,messageIds:a.messageIds||[a.messageId].filter(Boolean),status:'unavailable',localPath:null,bytes:0,sha256:null,expectedBytes:Number.isFinite(a.sizeBytes)?a.sizeBytes:null,resourceId:a.resourceId||null,...extra};}
 function downloadObservation(row){return !row?'unobservable':row.state==='complete'?'complete':row.state==='interrupted'?'interrupted':row.state==='in_progress'?'in_progress':'unobservable';}
 async function build({chat,selection,render,read,valid,writer=null,base='',filename,documentContext=null,documentFormat='markdown',markdownRenderer=null,markdownDecorate=null}){
  const prepared=prepare(chat,{selection,context:documentContext&&markdownRenderer?documentContext:null,documentFormat}),p=prepared.selection,files=prepared.files,core=prepared.core,format=prepared.format;if(format!=='markdown'&&!core)throw fail('Document context required.','CSD_REQUIRED');if(!valid())throw abort();const own=writer===null,zip=writer||(files.length?root.ChatArchiveZip.createWriter({maxBytes:MAX_TOTAL+16*1024*1024}):null);let bytes=0,failed=0;const results=[],used={uploaded:new Set(),generated:new Set()},resources=new Map((chat.resources||[]).map(r=>[r.id,r]));
  try{for(const a of files){if(!valid())throw abort();const r=resources.get(a.resourceId),row=resourceResult(a);if(a.catalogOnly){Object.assign(row,{status:'unavailable',catalogOnly:true,code:'CATALOG_ONLY_UNVERIFIED',errorCode:'CATALOG_ONLY_UNVERIFIED'});results.push(row);failed++;continue;}try{if(!r?.requestable||r.identityConflict||!['original','observed_output','extracted_text'].includes(r.representation)||!Array.isArray(r.placements)||!r.placements.some(x=>x.chatId===chat.id&&x.messageId===a.messageId))throw fail('Resource representation unavailable.','UNAVAILABLE');if(['original','observed_output'].includes(r.representation)&&(!Number.isSafeInteger(r.size)||r.size>MAX_ITEM||r.size>MAX_TOTAL-bytes))throw fail('Resource exceeds transfer budget.','RESOURCE_LIMIT');const occurrence=root.ChatArchiveProviderContracts?.resourceOccurrence(chat,a);const d=decode(r,await read(occurrence?{...r,occurrence}:r));if(!valid())throw abort();if(d.length>MAX_TOTAL-bytes)throw fail('Resource exceeds transfer budget.','RESOURCE_LIMIT');const origin=a.origin==='uploaded'?'uploaded':'generated',name=root.ChatArchivePaths.sourceFilename(r.representation==='extracted_text'?a.name+'.extracted.txt':a.name,a.fileId||a.key,r.representation==='extracted_text'?'text/plain':r.mime,used[origin]),path='attachments/'+(origin==='uploaded'?'Uploaded':'Generated')+'/'+name;await zip.add({path:base+path,bytes:d});bytes+=d.length;Object.assign(row,{status:'saved',representation:r.representation,localPath:path,bytes:d.length,sha256:root.ChatArchiveHash.hex(d)});}catch(e){if(!valid()||['WORKSPACE_CHANGED','ZIP_LIMIT'].includes(e?.code)||[401,429].includes(e?.httpStatus))throw e;row.code=Number.isInteger(e?.httpStatus)?'HTTP_'+e.httpStatus:e.code||'UNAVAILABLE';row.status='failed';failed++;}results.push(row);}
   if(!valid())throw abort();let output;if(core){output=finalize(core,results,{renderer:markdownRenderer,format,metadataOnly:!files.length,decorate:markdownDecorate,selection:p}).output;}
   else {if(format!=='markdown')throw fail('Document context required.','CSD_REQUIRED');const document=documentContext?root.CAEStructuredDocument.build(chat,{...documentContext,selection:p,attachmentResults:results}):null;output={...C().FORMATS.markdown,text:render(p,results,document)};}
   if(new Blob([output.text]).size>48*1024*1024)throw fail('Document exceeds the 48 MiB export limit.','CHAT_LIMIT');if(!zip)return {name:filename+output.extension,blob:new Blob([output.text],{type:output.mime}),failed,results};await zip.add({path:base+filename+output.extension,content:output.text});if(files.length){const report=core?selectedReport({chat,provider:documentContext.providerId,workspace:documentContext.workspace,createdAt:core.document.exportedAt,selection:p,results,receivedBytes:bytes,storedBytes:bytes}):{schema:'cae.attachment-report.v1',conversationId:chat.id,files:results,coverage:{selected:files.length,saved:files.length-failed,failed}};await zip.add({path:base+(core?'export-report.json':'CAE-attachment-report.json'),content:JSON.stringify(report,null,2)+'\n'});}if(!valid())throw abort();return {name:filename+'.zip',blob:own?zip.finish():null,failed,results};
  }finally{if(own)zip?.dispose();}
 }
 const api=Object.freeze({build,decode,captureMetadata,decorateCapture,prepare,prepareObservation,finalize,readVerified,basename,counts,selectedReport,requestedCoverage,captureStatus,batchReport,resourceResult,downloadObservation,LIMITS,MAX_ITEM,MAX_TOTAL});root.CAEConversationPackage=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
