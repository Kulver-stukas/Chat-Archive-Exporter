/* One public document owns supported semantics and source representations.
 * Internal v1 checkpoints have a narrow read/finish compatibility path;
 * new checkpoints contain only the public semantic document. */
(function(root){'use strict';
 const C=()=>root.CAEStructuredDocument||(typeof require==='function'?require('./structured-document.js'):null),E=()=>root.ChatArchiveExportSelection||(typeof require==='function'?require('./export-selection.js'):null);
 const SCHEMA='cae.csd-core.v2',LEGACY_SCHEMA='cae.csd-core.v1',FORMATS=Object.freeze({markdown:{extension:'.md',mime:'text/markdown;charset=utf-8',label:'Markdown'},json:{extension:'.csd.json',mime:'application/json;charset=utf-8',label:'JSON'},html:{extension:'.html',mime:'text/html;charset=utf-8',label:'HTML'}});
 const fail=(code,message)=>Object.assign(Error(message),{code});
 function format(value){const v=value??'markdown';if(!Object.hasOwn(FORMATS,v))throw fail('INVALID_FORMAT','Unsupported document format.');return v;}
 function fields(x,keys){return Object.fromEntries(keys.filter(k=>x[k]!==undefined).map(k=>[k,x[k]]));}
 function compileObservation(observation,context={}){
  const O=root.CAEConversationObservation||(typeof require==='function'?require('./conversation-observation.js'):null);
  if(!context.providerId||!context.workspaceId||!context.conversationId)throw fail('OBSERVATION_SCOPE','Verified projection scope required.');
  const chat=O.project(observation,{expectedIdentity:{providerId:context.providerId,workspaceId:context.workspaceId,kind:O.KIND,artifactId:context.conversationId,namespace:null}});
  return compile(chat,context);
 }
 function compile(chat,context={}){
  if(!chat||!Array.isArray(chat.messages)||chat.current?.readOnly===true||chat.readOnly===true)throw fail('INCOMPLETE_CONTENT','A verified conversation snapshot is required.');
  const e=E(),archive=context.archive===true,p=archive?e.normalize(null):e.validate(chat,context.selection??null),seen=new Set();
  const messages=chat.messages.filter(m=>['user','assistant','thinking'].includes(m.role)).map((m,i)=>{
   let id=m.id,local=false;if(typeof id!=='string'||!id||seen.has(id)){if(!archive&&!context.compatibilityOnly)throw fail('CSD_ID','Stable message identity required.');id='cae-local-'+i;while(seen.has(id))id+='-';local=true;}
   seen.add(id);return {...m,id,...(local?{identityEvidence:'legacy_local'}:{})};
  });
  const document=C().build({...chat,messages},{...context,exportedAt:context.exportedAt??new Date().toISOString(),archive,selection:archive?null:p,allowEmpty:archive,metadataOnly:context.metadataOnly===true});
  return {schema:SCHEMA,document};
 }
 function portableResults(rows){return (Array.isArray(rows)?rows:[]).map(r=>fields(r,['key','keys','fileId','resourceId','status','representation','localPath','bytes','sha256']));}
 function isCore(core){return core?.schema===SCHEMA||core?.schema===LEGACY_SCHEMA;}
 function check(core){
  if(!isCore(core)||core.document?.schema!==C().SCHEMA||core.schema===SCHEMA&&core.document.semanticVersion!==C().SEMANTIC_VERSION||core.schema===LEGACY_SCHEMA&&!Array.isArray(core.compatibility?.records))throw fail('CSD_SCHEMA','Invalid internal CSD.');
  return core;
 }
 function publicDocument(core){if(core?.schema===C().SCHEMA)return core;return check(core).document;}
 function legacyMarkdownView(core){check(core);const d=core.document,compat=core.compatibility,byId=new Map(d.messages.map(m=>[m.messageId,m]));
  const messages=compat.records.map(r=>{const n=byId.get(r.address),leaves=n?.children?.filter(x=>x.type==='markdown')||[],source=r.sourceText??(leaves.length===1?leaves[0].text:'');return {...fields(r,['id','sourceMessageId','role','blockType','time','model','duration','legacyOmitted','selectionOnly']),content:r.legacyText??source,textContent:source,attachments:r.attachments||[]};});
  const selection=compat.selection?{...compat.selection}:null;if(selection)delete selection.snapshot_sha256; // verified against the original snapshot at compilation
  return {chat:{...compat.metadata,messages},selection,attachmentResults:compat.attachmentResults};
 }
 function legacyWithTransfers(core,rows,{metadataOnly=false}={}){check(core);const c=C(),e=E(),doc=core.document,compat=core.compatibility,selection=compat.selection||e.normalize(null),lookup=new Map();
  for(const r of portableResults(rows))for(const key of new Set([r.key,...(r.keys||[])].filter(x=>typeof x==='string'))){if(lookup.has(key)&&lookup.get(key)!==r)lookup.set(key,null);else lookup.set(key,r);}
  const evidence=new Map();for(const m of compat.records){for(const [i,a] of e.messageFiles(m,selection).entries())evidence.set(c.anchor('resource',JSON.stringify([m.address,a.key,i])),{a,r:lookup.get(a.key)});}
  const warnings=[...doc.warnings],sections=doc.sections.map(s=>{const item=evidence.get(s.id);if(s.type!=='attachment')return s;if(!item)return {...s,status:metadataOnly?'not_requested':'unavailable',representation:'metadata_only',target:null};const result=c.attachmentEvidence(item.a,item.r,metadataOnly);if(result.warning)warnings.push(result.warning);return {...s,status:result.status,representation:result.representation,target:result.target};});
  return {...core,document:{...doc,sections,warnings:[...new Set(warnings)],resourceCapture:metadataOnly?'metadata_only':'transfer_results'},compatibility:{...compat,attachmentResults:portableResults(rows)}};
 }

 function sourceOf(m){if(typeof m.sourceText==='string')return m.sourceText;return (m.children||[]).filter(x=>x.type==='markdown').map(x=>x.text).join('\n\n');}
 function toolMarkdown(op){
  const tick=String.fromCharCode(96),fence=text=>tick.repeat(Math.max(3,1+(String(text).match(new RegExp(tick+'+','g'))||[]).reduce((n,x)=>Math.max(n,x.length),0)));
  const block=(language,text)=>{const f=fence(text);return f+(/^[a-zA-Z0-9_+-]{1,40}$/.test(language||'')?language:'')+'\n'+text+'\n'+f;};
  return ['**Analysis / Tool activity — '+op.status+'**',block(op.language,op.code),...op.outputs.map(o=>'**'+o.kind+'**\n\n'+block('text',o.text))].join('\n\n');
 }
 function nativeMarkdown(s){
  const value=x=>x==null?'unknown':String(x).replace(/[\x00-\x1f\x7f]/g,' ').replace(/[^\p{L}\p{N} _-]/gu,c=>'\\'+c);
  return '**Native document (metadata only):** '+value(s.kind)+'; document '+value(s.providerDocumentId)+'; observed revision '+value(s.nativeEvidence.providerRevision)+'; original '+value(s.nativeEvidence.original)+'.';
 }
 function markdownView(core){
  if(core?.schema===LEGACY_SCHEMA)return legacyMarkdownView(core);
  const d=publicDocument(core);if(d.semanticVersion!==C().SEMANTIC_VERSION)throw fail('CSD_LEGACY','Legacy public CSD lacks the complete Markdown source contract.');
  const byOwner=new Map(),byId=new Map(d.sections.map(s=>[s.id,s])),results=[];
  for(const s of d.sections)if(s.type==='attachment'&&s.occurrenceKey&&s.ownerMessageId){
   const rows=byOwner.get(s.ownerMessageId)||[];
   rows.push({key:s.id,dedupKey:s.occurrenceKey+'|'+s.logicalId,name:s.title,fileId:s.fileId||null,resourceId:s.resourceId||null,sandboxPath:s.sourceReference||null,origin:s.origin,relationship:s.relationship,mimeType:s.mimeType,mediaClass:s.mediaClass,sizeBytes:s.expectedBytes});byOwner.set(s.ownerMessageId,rows);
   results.push({key:s.id,status:s.status,representation:s.representation,localPath:s.target?.path??null,bytes:s.target?.bytes??null,sha256:s.target?.sha256??null});
  }
  const messages=d.messages.map(m=>{
   const source=sourceOf(m),native=m.children.filter(x=>x.type==='link'&&x.relationship==='native_document').map(x=>byId.get(x.href?.slice(1))).filter(x=>x?.nativeEvidence?.representation==='metadata_only'),notice=native.length?(root.CAEArtifactObservation||(typeof require==='function'?require('../contracts/artifact-observation.js'):null)).NATIVE_DOCUMENT_NOTICE:null,withNative=t=>native.length?[t,...(!t.includes(notice)?[notice]:[]),...native.map(nativeMarkdown)].filter(Boolean).join('\n\n'):t,tools=m.children.filter(x=>x.type==='link'&&x.relationship==='tool_activity').map(x=>byId.get(x.href?.slice(1))).filter(x=>x?.type==='tool_activity').map(x=>toolMarkdown(x.operation)),withTools=t=>[t,...tools].filter(Boolean).join('\n\n');
   return {id:m.messageId,sourceMessageId:m.sourceMessageId,parentId:m.parentId,role:m.role,blockType:m.blockType,time:m.time,model:m.model,duration:m.duration,groupOrder:m.groupOrder,...(m.turnOrder!==undefined?{turnOrder:m.turnOrder,promptState:m.promptState}:{}),legacyOmitted:m.archiveDisposition==='omitted',selectionOnly:m.archiveDisposition==='selection_only',textContent:withTools(withNative(source)),content:withTools(withNative(m.archiveText??source)),attachments:byOwner.get(m.messageId)||[]};
  });
  const selection=d.presentation.mode==='archive'?null:{...Object.fromEntries(E().FIELDS.filter(k=>k!=='completeConversation').map(k=>[k,d.selection.categories.includes(k)])),completeConversation:d.selection.completeConversation,conversationId:d.identity.conversationId,branchNode:d.identity.branchNode,messageIds:d.selection.completeConversation?null:d.selection.messageIds};
  return {chat:{id:d.identity.conversationId,providerId:d.identity.providerId,branchNode:d.identity.branchNode,title:d.title,source:d.source,projectId:d.projectId,projectName:d.projectName,gptId:d.gptId,gptName:d.gptName,archived:d.archived,created:d.created,updated:d.updated,warnings:d.warnings,complete:d.capture.complete,completeness:d.completeness,resourceReferencesComplete:d.capture.resourceReferencesComplete,resourceInventoryComplete:d.capture.resourceInventoryComplete,...(d.capture.nativeDocuments?{nativeDocuments:d.capture.nativeDocuments}:{}),excludedCategories:d.excludedCategories,...(d.selection.requested?{requestedSelection:d.selection.requested}:{}),restrictedProjection:d.presentation.mode==='selected'&&(!d.selection.completeConversation||E().FIELDS.some(k=>k!=='completeConversation'&&!d.selection.categories.includes(k))),messages,catalogResources:d.sections.filter(s=>s.type==='attachment'&&s.relationship==='conversation_catalog'&&!s.occurrenceKey).map(s=>({name:s.title,origin:s.origin,status:s.status,availableRepresentation:s.availableRepresentation}))},selection,attachmentResults:results};
 }
 function withTransfers(core,rows,{metadataOnly=false}={}){
  if(core?.schema===LEGACY_SCHEMA)return legacyWithTransfers(core,rows,{metadataOnly});
  const c=C(),doc=publicDocument(core),lookup=new Map(),warnings=[...doc.warnings];
  for(const r of portableResults(rows))for(const key of new Set([r.key,...(r.keys||[])].filter(x=>typeof x==='string'))){if(lookup.has(key)&&lookup.get(key)!==r)lookup.set(key,null);else lookup.set(key,r);}
  const sections=doc.sections.map(s=>{
   if(s.type!=='attachment')return s;
   const item=lookup.get(s.occurrenceKey||s.id),result=c.attachmentEvidence({fileId:s.fileId,resourceId:s.resourceId},item,metadataOnly);
   if(result.warning)warnings.push(result.warning);return {...s,status:result.status,representation:result.representation,target:result.target};
  });
  const document={...doc,sections,warnings:[...new Set(warnings)],resourceCapture:metadataOnly?'metadata_only':'transfer_results'};
  return {schema:SCHEMA,document};
 }
 function render(core,renderer,requested='markdown',info={}){
  const kind=format(requested),spec=FORMATS[kind],doc=publicDocument(core);let text;
  if(kind==='json')text=JSON.stringify(doc,null,2)+'\n';
  else if(kind==='html'){const p=root.CAECSDPreview||(typeof require==='function'?require('./csd-preview.js'):null);text=p.render(doc);}
  else {if(!renderer?.renderDocument)throw Error('Markdown renderer unavailable.');text=renderer.renderDocument(core,info);}
  return {format:kind,...spec,text};
 }
 // Archive capture is storage-independent; a storage adapter chooses its projection.
 function archiveRecord(chat,context={}){const core=compile(chat,{...context,archive:true});return Object.freeze({schema:'cae.archive-record.v1',identity:core.document.identity,revision:core.document.revision,core});}
 function projectArchive(record,renderer,requested,info={}){if(record?.schema!=='cae.archive-record.v1'||!isCore(record.core))throw fail('CSD_SCHEMA','Invalid archive record.');return render(record.core,renderer,requested,info);}
 function renderPortable(document,requested='markdown',info={}){
  const c=C(),v=c.validate(document),kind=format(requested);
  if(kind==='markdown'&&v.legacy)throw fail('CSD_LEGACY','Legacy public CSD lacks the complete Markdown source contract; HTML and JSON remain readable.');
  const M=root.ChatArchiveMarkdown||(typeof require==='function'?require('./markdown.js'):null),P=root.ChatArchiveMarkdownPrimitives||(typeof require==='function'?require('./markdown-primitives.js'):null);
  const renderer=M.createRenderer({providerId:document.identity.providerId,displayName:document.presentation?.providerLabel||document.identity.providerId,defaultSource:()=>'',mapSandboxLinks:P.mapSandboxLinks});
  return render(document,renderer,kind,info);
 }
 const api=Object.freeze({SCHEMA,LEGACY_SCHEMA,FORMATS,format,isCore,compile,compileObservation,archiveRecord,projectArchive,publicDocument,markdownView,withTransfers,render,renderPortable});root.CAECSDCore=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
