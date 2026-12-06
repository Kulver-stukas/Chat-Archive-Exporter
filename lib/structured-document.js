/* Common Structured Document v1. Provider-neutral and serializable.
 * Original normalized Markdown leaves remain lossless; typed blocks are a preview projection. */
(function(root){'use strict';
 const SCHEMA='cae.structured-document.v1',roles=new Set(['user','assistant','thinking']),kinds=new Set(['writing_block','research_report','canvas','artifact']),formats=new Set(['markdown','text','source']);
 const states=new Set(['unavailable','failed','skipped','cancelled','saved','not_requested']),representations=new Set(['original','extracted_text','preview','metadata_only','unknown']);
 const str=v=>typeof v==='string'?v:null,number=v=>Number.isSafeInteger(v)&&v>=0?v:null,bool=v=>typeof v==='boolean'?v:null;
 const error=(code,message)=>Object.assign(Error(message),{code});
 const anchor=(prefix,key)=>prefix+'-'+Array.from(String(key),c=>c.codePointAt(0).toString(16).padStart(6,'0')).join('');
 function companionPath(path){if(typeof path!=='string'||path.length>2048||!path.startsWith('attachments/')||/[\\\x00-\x1f\x7f?#:]/.test(path))return null;const parts=path.split('/');if(parts.some(p=>!p||p==='.'||p==='..'))return null;try{return {path,href:parts.map(encodeURIComponent).join('/')};}catch{return null;}}
 function publicUrl(value){if(typeof value!=='string'||value.length>4096||/[\x00-\x20\x7f]/.test(value))return null;try{const u=new URL(value);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||/\/(?:backend-api|api\/auth|estuary|sandbox)(?:\/|$)/i.test(u.pathname))return null;if(/^(?:chatgpt\.com|chat\.openai\.com|claude\.ai)$/i.test(u.hostname)&&/^\/(?:api|edge-api|backend-api)(?:\/|$)/i.test(u.pathname))return null;if([...u.searchParams.keys()].some(k=>/(?:token|signature|credential|authorization|session|secret|password|^sig$|^key$|^policy$|^se$|^sp$|^sv$|^sr$|^scid$|^skt$|^ske$|^sks$|^skv$|^expires?$|^x-amz-|^x-goog-|^key-pair-id$)/i.test(k)))return null;if(/(?:token|signature|credential|authorization|session|secret|password|sig)=/i.test(u.hash))return null;return value;}catch{return null;}}
 function attachmentEvidence(a,r,metadataOnly){const matched=!!r&&(!r.resourceId||r.resourceId===a.resourceId)&&(!r.fileId||r.fileId===a.fileId);
  const path=!metadataOnly&&matched&&r.status==='saved'&&/^[a-f0-9]{64}$/.test(r.sha256||'')&&number(r.bytes)!==null?companionPath(r.localPath):null;
  const status=path?'saved':metadataOnly?'not_requested':matched&&states.has(r.status)&&r.status!=='saved'?r.status:'unavailable';
  return {status,representation:path?(representations.has(r.representation)?r.representation:'unknown'):'metadata_only',target:path?{type:'companion_file',...path,bytes:r.bytes,sha256:r.sha256}:null,warning:matched&&r.status==='saved'&&!path&&!metadataOnly?'A saved attachment has no verified portable target.':null};}
 function build(chat,{providerId,selection,attachmentResults=[],workspace=null,workspaceId=null,exportedAt=null,metadataOnly=false,allowEmpty=false}={}){
  if(!/^[a-z][a-z0-9_-]{0,63}$/.test(providerId||''))throw error('CSD_PROVIDER','Provider identity required.');
  const E=root.ChatArchiveExportSelection||(typeof require==='function'?require('./export-selection.js'):null),P=root.CAECSDMarkup||(typeof require==='function'?require('./csd-markup.js'):null);
  if(!E||!P)throw Error('CSD dependencies unavailable.');const p=allowEmpty&&selection==null?E.normalize(null):E.validate(chat,selection);
  const messages=[],sections=[],resourceLinks=[],represented=new Set(),warnings=[],ids=new Set(),byKey=new Map(),resources=new Map((chat.resources||[]).map(r=>[r.id,r]));
  for(const r of Array.isArray(attachmentResults)?attachmentResults:[]){if(!r||typeof r!=='object')continue;for(const key of new Set([r.key,...(Array.isArray(r.keys)?r.keys:[])].filter(x=>typeof x==='string'))){if(byKey.has(key)&&byKey.get(key)!==r)byKey.set(key,null);else byKey.set(key,r);}}
  function section(s){if(ids.has(s.id))throw error('CSD_ID','Duplicate document address.');ids.add(s.id);sections.push(s);return '#'+s.id;}
  const ref=(label,href,relationship)=>({type:'link',label,href,relationship});
  function attachment(a,m,index){
   if(typeof a?.key!=='string'||!a.key)throw error('CSD_RESOURCE','Attachment has no stable occurrence key.');
   if(a.resourceId)represented.add(a.resourceId);const name=str(a.name)||'Attachment',catalog=resources.get(a.resourceId),result=attachmentEvidence(a,byKey.get(a.key),metadataOnly),id=anchor('resource',JSON.stringify([m.id,a.key,index]));
   if(result.warning)warnings.push(result.warning);
   const href=section({id,type:'attachment',title:name,ownerMessageId:m.id,resourceId:str(a.resourceId),fileId:str(a.fileId),origin:str(a.origin),relationship:str(a.relationship),mimeType:str(a.mimeType),mediaClass:str(a.mediaClass),expectedBytes:number(a.sizeBytes),status:result.status,representation:result.representation,availableRepresentation:representations.has(catalog?.representation)?catalog.representation:null,target:result.target});
   return ref(name,href,'attachment');
  }
  function external(g,m,index){const id=anchor('media',JSON.stringify([m.id,index])),urls=new Set(),safe=u=>{const v=publicUrl(u);if(v)urls.add(v);return v;},list=x=>Array.isArray(x)?x.map(safe).filter(Boolean):[];
   const items=(Array.isArray(g.items)?g.items:[]).map(x=>({alt:str(x.alt),displayImageUrl:safe(x.displayImageUrl),thumbnailUrl:safe(x.thumbnailUrl),originalImageUrl:safe(x.originalImageUrl),sourcePageUrl:safe(x.sourcePageUrl),safeUrls:list(x.safeUrls)}));
   const href=section({id,type:'external_media',title:'External illustrations',ownerMessageId:m.id,status:['resolved','partial','unresolved'].includes(g.status)?g.status:'unresolved',items,safeUrls:list(g.safeUrls)});return {href,urls};
  }
  function content(m,files,media){
   function resolve(destination,image){
    let sandbox=null;try{if(destination.startsWith('sandbox:'))sandbox=decodeURIComponent(destination.slice(8));}catch{}
    if(sandbox){const matches=files.filter(x=>x.a.sandboxPath===sandbox);if(matches.length===1)return {href:matches[0].link.href,relationship:'attachment'};return {href:null,relationship:'unresolved'};}
    if(image){const matches=media.filter(x=>x.urls.has(destination));if(matches.length===1)return {href:matches[0].href,relationship:'external_media'};}
    const url=publicUrl(destination);return {href:url,relationship:url?'external':'unresolved'};
   }
   const leaf=(format,text)=>format==='markdown'?{type:'markdown',text,blocks:P.parse(text,resolve)}:{type:format,text};
   const parts=Array.isArray(m.structuredBlocks)&&m.structuredBlocks.length?m.structuredBlocks:[{type:'markdown',text:E.textOf(m)}],children=[];
   if(parts.some(b=>!b||typeof b.text!=='string'||!['markdown','native_document'].includes(b.type)||b.type==='native_document'&&(!kinds.has(b.kind)||!formats.has(b.format)))){warnings.push('An unsupported structured block was retained as compatibility Markdown.');return [leaf('markdown',E.textOf(m))];}
   for(const [i,b] of parts.entries()){if(b.type==='markdown'){if(b.text.length)children.push(leaf('markdown',b.text));continue;}const id=anchor('document',JSON.stringify([m.id,i])),title=str(b.title)||b.kind,href=section({id,type:'native_document',kind:b.kind,title,providerDocumentId:str(b.providerDocumentId),observationId:str(b.observationId)||m.id,ownerMessageId:m.id,contentType:str(b.contentType),children:[leaf(b.format,b.text)]});children.push(ref(title,href,'native_document'));}return children;
  }
  for(const m of E.selectedMessages(chat,p)){
   if(!roles.has(m.role)||!E.messageEligible(m,p)&&!(E.textEnabled(m,p)&&Number.isFinite(m.duration)&&m.duration>=0))continue;
   if(typeof m.id!=='string'||!m.id)throw error('CSD_ID','Message has no stable identity.');const id=anchor('message',m.id);if(ids.has(id))throw error('CSD_ID','Duplicate message address.');ids.add(id);
   const files=E.messageFiles(m,p).map((a,i)=>({a,link:attachment(a,m,i)})),media=E.textEnabled(m,p)?(Array.isArray(m.externalMedia)?m.externalMedia:[]).map((g,i)=>external(g,m,i)):[],children=E.textEnabled(m,p)?content(m,files,media):[];
   children.push(...files.map(x=>x.link),...media.map(x=>ref('External illustrations',x.href,'external_media')));
   messages.push({id,type:'message',messageId:m.id,sourceMessageId:str(m.sourceMessageId)||m.id,parentId:str(m.parentId),role:m.role,blockType:str(m.blockType),time:str(m.time),model:str(m.model),duration:Number.isFinite(m.duration)&&m.duration>=0?m.duration:null,children});
  }
  // A provider may expose conversation-scoped resources without a message
  // placement (e.g. an artifact component inventory). Do not discard these,
  // invent an owner, or include them in an unrelated message selection.
  const sourceOwners=new Map();for(const m of messages){const group=sourceOwners.get(m.sourceMessageId)||[];group.push(m);sourceOwners.set(m.sourceMessageId,group);}
  if(p.completeConversation)for(const r of resources.values()){
   if(!r||typeof r.id!=='string'||represented.has(r.id)||!Array.isArray(r.placements))continue;
   if(!(r.origin==='uploaded'?p.uploadedFiles:r.origin==='generated'?p.generatedFiles:p.uploadedFiles&&p.generatedFiles))continue;
   const placements=r.placements.filter(x=>x?.chatId===chat.id);if(!placements.length)continue;
   const ownerIds=[...new Set(placements.map(x=>x.messageId).filter(x=>typeof x==='string'))];
   if(ownerIds.length&&!ownerIds.some(id=>sourceOwners.has(id)))continue;
   const owner=ownerIds.length===1&&sourceOwners.get(ownerIds[0])?.length===1?sourceOwners.get(ownerIds[0])[0]:null;
   const name=str(r.name)||'Resource',id=anchor('catalog',r.id),href=section({id,type:'attachment',title:name,ownerMessageId:owner?.messageId||null,resourceId:r.id,fileId:str(r.fileId),origin:str(r.origin),relationship:'conversation_catalog',kind:str(r.kind),mimeType:str(r.mime),expectedBytes:number(r.size),componentCount:number(r.componentCount),status:metadataOnly?'not_requested':'unavailable',representation:'metadata_only',availableRepresentation:representations.has(r.representation)?r.representation:null,target:null});
   (owner?owner.children:resourceLinks).push(ref(name,href,'attachment'));
  }
  const coverage=chat.completeness||{};
  return {schema:SCHEMA,identity:{providerId,workspaceId:str(workspaceId),conversationId:chat.id,branchNode:str(chat.branchNode)},title:str(chat.title)||'Untitled chat',source:publicUrl(chat.source),workspace:str(workspace),projectId:str(chat.projectId),projectName:str(chat.projectName),gptId:str(chat.gptId),gptName:str(chat.gptName),archived:bool(chat.archived),archiveStateKnown:bool(chat.archiveStateKnown??chat.archiveObserved),projectMembershipKnown:bool(chat.projectMembershipKnown),created:str(chat.created),updated:str(chat.updated),exportedAt:str(exportedAt),selection:{completeConversation:p.completeConversation,categories:E.FIELDS.filter(k=>k!=='completeConversation'&&p[k]),messageIds:messages.map(m=>m.messageId)},completeness:{conversation:bool(coverage.conversation),resources:bool(coverage.resources),metadata:bool(coverage.metadata)},resourceCapture:metadataOnly?'metadata_only':'transfer_results',excludedCategories:[...new Set(['account_and_project_memory',...(Array.isArray(chat.excludedCategories)?chat.excludedCategories.filter(x=>['account_and_project_memory','memory_tool_payloads'].includes(x)):[])])],messages,sections,resourceLinks,warnings:[...new Set([...(Array.isArray(chat.warnings)?chat.warnings.filter(w=>typeof w==='string'):[]),...warnings])]};
 }
 const api=Object.freeze({SCHEMA,build,anchor,companionPath,publicUrl,attachmentEvidence});root.CAEStructuredDocument=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
