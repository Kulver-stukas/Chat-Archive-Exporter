/* Public CSD v1 envelope, semantic contract revision 2.
 * Ordered messages, normalized source representations, sections and typed
 * occurrence relations support offline rendering. No provider transport,
 * browser, Vault layout or private rendering sidecar. */
(function(root){'use strict';
 const SCHEMA='cae.structured-document.v1',roles=new Set(['user','assistant','thinking']),nativeKind=x=>typeof x==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(x),formats=new Set(['markdown','text','source']);
 const SEMANTIC_VERSION=2,MAX_JSON=48*1024*1024;
 const states=new Set(['unavailable','failed','skipped','cancelled','saved','not_requested']),representations=new Set(['original','observed_output','extracted_text','preview','metadata_only','unknown']);
 const str=v=>typeof v==='string'?v:null,number=v=>Number.isSafeInteger(v)&&v>=0?v:null,bool=v=>typeof v==='boolean'?v:null;
 const error=(code,message)=>Object.assign(Error(message),{code});
 const anchor=(prefix,key)=>prefix+'-'+Array.from(String(key),c=>c.codePointAt(0).toString(16).padStart(6,'0')).join('');
 const hashHelper=()=>root.ChatArchiveHash||(typeof require==='function'?require('./hash.js'):null);
 function canonical(value){
  if(Array.isArray(value))return '['+value.map(v=>canonical(v===undefined?null:v)).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  return JSON.stringify(value===undefined?null:value);
 }
 function digest(value){const H=hashHelper();if(!H)throw error('CSD_HASH','SHA-256 helper unavailable.');return H.hex(new TextEncoder().encode(canonical(value)));}
 const address=(kind,value)=>kind+'-'+digest(value);
 function nextOccurrence(counts,kind,key){const k=canonical([kind,key]),n=counts.get(k)||0;counts.set(k,n+1);return address(kind,[key,n]);}
 const stableString=(v,max=4096)=>typeof v==='string'&&v.length>0&&v.length<=max;
 const safeSourceReference=v=>typeof v==='string'&&v.startsWith('/mnt/data/')&&v.length<=2048&&!/[\\\x00-\x1f\x7f?#]/.test(v)&&v.split('/').slice(1).every(p=>p&&p!=='.'&&p!=='..')?v:null;
 const F=()=>root.CAEArtifactObservation||(typeof require==='function'?require('../contracts/artifact-observation.js'):null);
 const captureState=v=>v===true?'reported_complete':v===false?'partial':'unknown';
 const toolStates=new Set(['succeeded','failed','blocked','not_executed','unknown']);
 function toolObservation(v){
  if(v?.visibility!=='user_visible'||!stableString(v.operationId,512)||!toolStates.has(v.status)||typeof v.code!=='string'||v.code.length>8*1024*1024||!Array.isArray(v.outputs)||v.outputs.length>1000)return null;
  if(v.outputs.some(o=>!o||!['stdout','stderr','result','error'].includes(o.kind)||typeof o.text!=='string'||o.text.length>8*1024*1024))return null;
  return {operationId:v.operationId,visibility:'user_visible',status:v.status,language:str(v.language),toolLabel:str(v.toolLabel),code:v.code,outputs:v.outputs.map(o=>({kind:o.kind,text:o.text})),provenance:'normalized_visible_observation'};
 }
 function semanticHash(doc){
  const sections=doc.sections.map(s=>{if(s.type!=='attachment')return s;const {status,representation,target,...semantic}=s;return semantic;});
  return digest({semanticVersion:doc.semanticVersion,identity:doc.identity,title:doc.title,source:doc.source,projectId:doc.projectId,projectName:doc.projectName,gptId:doc.gptId,gptName:doc.gptName,archived:doc.archived,archiveStateKnown:doc.archiveStateKnown,projectMembershipKnown:doc.projectMembershipKnown,created:doc.created,updated:doc.updated,selection:doc.selection,completeness:doc.completeness,capture:doc.capture,excludedCategories:doc.excludedCategories,messages:doc.messages,sections,resourceLinks:doc.resourceLinks,communication:doc.communication,references:doc.references,relations:doc.relations});
 }
 // Public graph indexes the existing tree rather than duplicating content.
 function graph(doc){
  const refs=new Map(),relations=[],counts=new Map(),spanCounts=new Map(),addresses=new Set([...doc.messages,...doc.sections].map(x=>x.id));
  doc.id=address('conversation',[doc.identity.providerId,doc.identity.workspaceId,doc.identity.conversationId]);
  const sourceOwners=new Map(),messageById=new Map();for(const m of doc.messages){const group=sourceOwners.get(m.sourceMessageId)||[];group.push(m);sourceOwners.set(m.sourceMessageId,group);messageById.set(m.messageId,m);}
  function edge(from,type,href,placement,reason=null){
   let target=null,state='unresolved';
   if(typeof href==='string'&&href.startsWith('#')&&addresses.has(href.slice(1))){target=href.slice(1);state='observed';}
   else if(publicUrl(href)){if(!refs.has(href))refs.set(href,{id:address('reference',href),type:'external_reference',url:href});target=refs.get(href).id;state='observed';}
   relations.push({id:nextOccurrence(counts,'relation',[from,type,target,placement.kind]),from,type,target,state,placement,...(state==='unresolved'?{reason:reason||'target_unavailable'}:{})});
  }
  function spanList(items,owner,slot){
   if(!Array.isArray(items))return;
   for(const [i,x] of items.entries())if(x&&['link','image_reference'].includes(x.type)){
    x.id=nextOccurrence(spanCounts,'span',[owner,x.type,x.raw??x.label??'',x.href??null]);
    edge(x.id,x.relationship||'inline_reference',x.href,{kind:'inline',order:i,container:owner,slot});
   }
  }
  function blocks(items,owner){
   const local=new Map();
   for(const b of items||[]){
    b.id=nextOccurrence(local,'block',[owner,b.type,b.raw??b.text??'']);
    spanList(b.children,b.id,'children');
    for(const [j,item] of (b.items||[]).entries())spanList(item.children,b.id,'item:'+j);
    for(const [j,cell] of (b.header||[]).entries())spanList(cell,b.id,'header:'+j);
    for(const [j,row] of (b.rows||[]).entries())for(const [k,cell] of row.entries())spanList(cell,b.id,'cell:'+j+':'+k);
   }
  }
  function children(items,owner){
   const local=new Map();
   for(const [i,x] of (items||[]).entries()){
    x.id=nextOccurrence(local,'leaf',[owner,x.type,x.text??x.href??x.label??'']);
    if(x.type==='markdown')blocks(x.blocks,x.id);
    else if(x.type==='link')edge(x.id,x.relationship||'reference',x.href,{kind:'associated',order:i,container:owner});
   }
  }
  for(const m of doc.messages){
   children(m.children,m.id);
   if(m.parentId){const candidates=sourceOwners.get(m.parentId)||[],parent=messageById.get(m.parentId)||(candidates.length===1?candidates[0]:null);edge(m.id,'parent',parent?'#'+parent.id:null,{kind:'parent',order:m.order,container:m.id},'outside_selection_or_unobserved');}
   if(m.role==='thinking'){
    const matches=(sourceOwners.get(m.sourceMessageId)||[]).filter(x=>x.role==='assistant');
    edge(m.id,'work_log',matches.length===1?'#'+matches[0].id:null,{kind:'associated',order:m.order,container:m.id},'response_association_not_established');
   }
  }
  for(const s of doc.sections)children(s.children,s.id);
  children(doc.resourceLinks,doc.id);
  doc.communication=doc.messages.filter(x=>x.role==='user'||x.role==='assistant').map(x=>x.id);
  doc.references=[...refs.values()];doc.relations=relations;return doc;
 }
 function companionPath(path){if(typeof path!=='string'||path.length>2048||!path.startsWith('attachments/')||/[\\\x00-\x1f\x7f?#:]/.test(path))return null;const parts=path.split('/');if(parts.some(p=>!p||p==='.'||p==='..'))return null;try{const decoded=decodeURIComponent(path);if(/[\\\x00-\x1f\x7f?#:]/.test(decoded)||decoded.split('/').some(p=>!p||p==='.'||p==='..'))return null;return {path,href:parts.map(encodeURIComponent).join('/')};}catch{return null;}}
 function publicUrl(value){if(typeof value!=='string'||value.length>4096||/[\x00-\x20\x7f]/.test(value))return null;try{const u=new URL(value);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||/\/(?:backend-api|api\/auth|estuary|sandbox)(?:\/|$)/i.test(u.pathname))return null;if(/^(?:chatgpt\.com|chat\.openai\.com|claude\.ai)$/i.test(u.hostname)&&/^\/(?:api|edge-api|backend-api)(?:\/|$)/i.test(u.pathname))return null;if([...u.searchParams.keys()].some(k=>/(?:token|signature|credential|authorization|session|secret|password|^sig$|^key$|^policy$|^se$|^sp$|^sv$|^sr$|^scid$|^skt$|^ske$|^sks$|^skv$|^expires?$|^x-amz-|^x-goog-|^key-pair-id$)/i.test(k)))return null;if(/(?:token|signature|credential|authorization|session|secret|password|sig)=/i.test(u.hash))return null;return value;}catch{return null;}}
 function attachmentEvidence(a,r,metadataOnly){const matched=!!r&&(!r.resourceId||r.resourceId===a.resourceId)&&(!r.fileId||r.fileId===a.fileId);
  const path=!metadataOnly&&matched&&r.status==='saved'&&/^[a-f0-9]{64}$/.test(r.sha256||'')&&number(r.bytes)!==null?companionPath(r.localPath):null;
  const status=path?'saved':metadataOnly?'not_requested':matched&&states.has(r.status)&&r.status!=='saved'?r.status:'unavailable';
  return {status,representation:path?(representations.has(r.representation)?r.representation:'unknown'):'metadata_only',target:path?{type:'companion_file',...path,bytes:r.bytes,sha256:r.sha256}:null,warning:matched&&r.status==='saved'&&!path&&!metadataOnly?'A saved attachment has no verified portable target.':null};}
 function build(chat,{providerId,providerLabel=null,selection,attachmentResults=[],workspace=null,workspaceId=null,exportedAt=null,timeZone=null,defaultSource=null,metadataOnly=false,allowEmpty=false,archive=false,legacyResourceReferences=false}={}){
  if(!chat||!stableString(chat.id,512)||!Array.isArray(chat.messages))throw error('CSD_ID','Conversation identity required.');
  if(!/^[a-z][a-z0-9_-]{0,63}$/.test(providerId||''))throw error('CSD_PROVIDER','Provider identity required.');
  const E=root.ChatArchiveExportSelection||(typeof require==='function'?require('./export-selection.js'):null),P=root.CAECSDMarkup||(typeof require==='function'?require('./csd-markup.js'):null);
  if(!E||!P)throw Error('CSD dependencies unavailable.');const p=allowEmpty&&selection==null?E.normalize(null):E.validate(chat,selection);
  const messages=[],sections=[],resourceLinks=[],represented=new Set(),warnings=[],ids=new Set(),byKey=new Map(),resources=new Map((chat.resources||[]).map(r=>[r.id,r])),occurrences=new Map();
  const selected=E.selectedMessages(chat,p),visible=archive?selected:selected.filter(m=>E.textEnabled(m,p)||E.messageFiles(m,p).length);
  const visibleIds=new Set(visible.map(m=>m.id)),groupOrders=new Map();let groupOrder=0;
  const turnById=new Map(),turns=archive?null:E.projectTurns(chat,visible);
  const groups=archive?E.groups(chat):turns.flatMap(t=>E.groups({messages:t.items}));
  for(const group of groups){const admitted=group.filter(m=>visibleIds.has(m.id));if(admitted.length){for(const m of admitted)groupOrders.set(m.id,groupOrder);groupOrder++;}}
  if(turns)for(const t of turns)for(const m of t.items)turnById.set(m.id,{turnOrder:t.order,promptState:t.promptState});
  let observedToolCount=0,invalidToolCount=0;
  for(const r of Array.isArray(attachmentResults)?attachmentResults:[]){if(!r||typeof r!=='object')continue;for(const key of new Set([r.key,...(Array.isArray(r.keys)?r.keys:[])].filter(x=>typeof x==='string'))){if(byKey.has(key)&&byKey.get(key)!==r)byKey.set(key,null);else byKey.set(key,r);}}
  function section(s){
   if(ids.has(s.id))throw error('CSD_ID','Duplicate document address.');
   const key=s.type==='native_document'&&s.providerDocumentId?['native',s.kind,s.providerDocumentId]:s.type==='attachment'&&s.resourceId?['resource',s.resourceId]:s.type==='attachment'&&s.fileId?['file',s.fileId]:s.type==='tool_activity'?['operation',s.ownerMessageId,s.operation.operationId]:['occurrence',s.id];
   s.logicalId=address('object',[providerId,workspaceId,chat.id,key]);s.identityEvidence=key[0]==='occurrence'?'occurrence_only':'source_identity';
   s.revisionId=address('revision',[s.logicalId,s.type,s.observationId??null,s.type==='attachment'?[s.fileId,s.resourceId,s.expectedBytes,s.mimeType,s.availableRepresentation]:s.type==='tool_activity'?s.operation:s.type==='native_document'?s.children:s.items??s.safeUrls??null]);
   if(s.type==='native_document'&&s.nativeEvidence){const v=s.nativeEvidence;if(v.providerRevision!==null)s.revisionId=address('revision',[s.logicalId,'provider_revision',v.providerRevision]);else s.revisionId=address('revision',[s.logicalId,s.type,s.observationId,v,s.children]);}
   ids.add(s.id);sections.push(s);return '#'+s.id;
  }
  const ref=(label,href,relationship)=>({type:'link',label,href,relationship});
  function attachment(a,m,index){
   if(typeof a?.key!=='string'||!a.key)throw error('CSD_RESOURCE','Attachment has no stable occurrence key.');
   if(a.resourceId)represented.add(a.resourceId);const name=str(a.name)||'Attachment',catalog=resources.get(a.resourceId),result=attachmentEvidence(a,byKey.get(a.selectionKey||a.key),metadataOnly),id=nextOccurrence(occurrences,'resource',[m.id,a.key]);
   if(result.warning)warnings.push(result.warning);
   const href=section({id,type:'attachment',title:name,ownerMessageId:m.id,occurrenceKey:a.selectionKey||a.key,sourceReference:safeSourceReference(a.sandboxPath),resourceId:str(a.resourceId),fileId:str(a.fileId),origin:str(a.origin),relationship:str(a.relationship),mimeType:str(a.mimeType),mediaClass:str(a.mediaClass),expectedBytes:number(a.sizeBytes)??(a.relationship==='conversation_local_resource'&&catalog?.representation==='metadata_only'?number(catalog.size):null),status:result.status,representation:result.representation,availableRepresentation:representations.has(catalog?.representation)?catalog.representation:null,target:result.target});
   return ref(name,href,'attachment');
  }
  function external(g,m,index){const urls=new Set(),safe=u=>{const v=publicUrl(u);if(v)urls.add(v);return v;},list=x=>Array.isArray(x)?x.map(safe).filter(Boolean):[];
   const items=(Array.isArray(g.items)?g.items:[]).map(x=>({alt:str(x.alt),displayImageUrl:safe(x.displayImageUrl),thumbnailUrl:safe(x.thumbnailUrl),originalImageUrl:safe(x.originalImageUrl),sourcePageUrl:safe(x.sourcePageUrl),safeUrls:list(x.safeUrls)}));
   const id=nextOccurrence(occurrences,'media',[m.id,str(g.id),items,list(g.safeUrls)]),href=section({id,type:'external_media',title:'External illustrations',ownerMessageId:m.id,status:['resolved','partial','unresolved'].includes(g.status)?g.status:'unresolved',items,safeUrls:list(g.safeUrls)});return {href,urls};
  }
  function selectedSource(m,files,text){
   if(!p.attachmentIds)return text;
   const M=root.ChatArchiveMarkdownPrimitives||(typeof require==='function'?require('./markdown-primitives.js'):null);
   return M.mapSandboxLinks(text,ref=>files.some(x=>x.a.sandboxPath===ref.path)?ref.whole:ref.label);
  }
  function content(m,files,media){
   function resolve(destination,image){
    let sandbox=null;try{if(destination.startsWith('sandbox:'))sandbox=decodeURIComponent(destination.slice(8));}catch{}
    if(sandbox){const matches=files.filter(x=>x.a.sandboxPath===sandbox);if(matches.length===1)return {href:matches[0].link.href,relationship:'attachment'};return {href:null,relationship:'unresolved'};}
    if(image){const matches=media.filter(x=>x.urls.has(destination));if(matches.length===1)return {href:matches[0].href,relationship:'external_media'};}
    const url=publicUrl(destination);return {href:url,relationship:url?'external':'unresolved'};
   }
   const leaf=(format,text)=>{if(format!=='markdown')return {type:format,text};text=selectedSource(m,files,text);return {type:'markdown',text,blocks:P.parse(text,resolve)};};
   const parts=Array.isArray(m.structuredBlocks)&&m.structuredBlocks.length?m.structuredBlocks:[{type:'markdown',text:E.textOf(m)}],children=[];
   if(parts.some(b=>!b||!['markdown','native_document'].includes(b.type)||b.type==='markdown'&&typeof b.text!=='string'||b.type==='native_document'&&(!nativeKind(b.kind)||!formats.has(b.format)||b.nativeEvidence===undefined&&typeof b.text!=='string'))){warnings.push('An unsupported structured block was retained as compatibility Markdown.');return [leaf('markdown',E.textOf(m))];}
   for(const [i,b] of parts.entries()){
    if(b.type==='markdown'){if(b.text.length)children.push(leaf('markdown',b.text));continue;}
    const evidence=b.nativeEvidence===undefined?null:F().nativeDocumentEvidence(b.nativeEvidence),missing=evidence?.representation==='metadata_only';
    if(missing?b.text!==null:typeof b.text!=='string')throw error('CSD_SCHEMA','Native document representation/body mismatch.');
    if(evidence?.providerRevision!==null&&evidence?.providerRevision!==undefined&&!stableString(b.providerDocumentId,512))throw error('CSD_SCHEMA','Native revision requires source document identity.');
    const id=nextOccurrence(occurrences,'document',[m.id,b.kind,str(b.providerDocumentId),str(b.observationId)||address('source',[b.format,b.text])]),title=str(b.title)||b.kind;
    const href=section({id,type:'native_document',kind:b.kind,title,providerDocumentId:str(b.providerDocumentId),observationId:str(b.observationId)||m.id,ownerMessageId:m.id,contentType:str(b.contentType),...(evidence?{nativeEvidence:evidence}:{}),children:missing?[]:[leaf(b.format,b.text)]});
    if(missing)warnings.push(F().NATIVE_DOCUMENT_NOTICE);
    children.push(ref(title,href,'native_document'));
   }return children;
  }
  for(const m of visible){
   if(!roles.has(m.role))continue;
   if(E.textEnabled(m,p)&&Array.isArray(m.contentWarnings))warnings.push(...m.contentWarnings.filter(w=>typeof w==='string'&&w.length<=4096).slice(0,100));
   if(typeof m.id!=='string'||!m.id)throw error('CSD_ID','Message has no stable identity.');const id=anchor('message',m.id);if(ids.has(id))throw error('CSD_ID','Duplicate message address.');ids.add(id);
   const files=E.messageFiles(m,p).map((a,i)=>({a,link:attachment(a,m,i)})),media=E.textEnabled(m,p)?(Array.isArray(m.externalMedia)?m.externalMedia:[]).map((g,i)=>external(g,m,i)):[],children=E.textEnabled(m,p)?content(m,files,media):[];
   children.push(...files.map(x=>x.link),...media.map(x=>ref('External illustrations',x.href,'external_media')));
   if(E.textEnabled(m,p)&&m.role==='assistant')for(const value of Array.isArray(m.visibleToolActivity)?m.visibleToolActivity:[]){
    const operation=toolObservation(value);if(!operation){invalidToolCount++;continue;}
    const aid=nextOccurrence(occurrences,'operation',[m.id,operation.operationId]),href=section({id:aid,type:'tool_activity',title:operation.toolLabel||'Analysis / Tool activity',ownerMessageId:m.id,observationId:operation.operationId,operation});
    children.push(ref('Analysis / Tool activity',href,'tool_activity'));observedToolCount++;
   }
   const enabled=E.textEnabled(m,p),source=enabled?selectedSource(m,files,E.textOf(m)):'',leaves=children.filter(x=>x.type==='markdown'),base=leaves.length===1?leaves[0].text:leaves.length===0?'':null;
   const archiveText=archive&&enabled?(legacyResourceReferences&&m.attachments?.length?[m.content,...m.attachments.map(a=>'- File: '+String(a.name).replace(/[\r\n]/g,' ')+' (resource '+(a.resourceId||'unavailable')+')')].filter(Boolean).join('\n'):typeof m.content==='string'?m.content:source):source;
   const admitted=enabled&&m.sourceFragments!==undefined?F().validateSourceFragments(m.sourceFragments):[];
   // Public projections never disclose a policy-excluded fragment. The
   // optional typed source field is integrity-covered; old readers can skip it.
   const fragments=(archive?admitted:admitted.filter(f=>f.disposition!=='excluded')).map(f=>({id:address('fragment',[id,f.ordinal]),type:'cae.conversation.source_fragment',version:1,href:'#'+id,source:f}));
   const contentState=!enabled&&!files.length?'excluded':source.trim()||fragments.some(f=>f.source.disposition!=='excluded')||children.some(x=>['tool_activity','native_document'].includes(x.relationship))?'observed':files.length?'resource_only':'empty';
   messages.push({id,type:'message',messageId:m.id,sourceMessageId:str(m.sourceMessageId)||m.id,parentId:str(m.parentId),role:m.role,blockType:str(m.blockType),time:str(m.time),model:str(m.model),duration:Number.isFinite(m.duration)&&m.duration>=0?m.duration:null,order:messages.length,groupOrder:groupOrders.get(m.id)??messages.length,...(turnById.get(m.id)||{}),identityEvidence:m.identityEvidence==='legacy_local'?'legacy_local':m.sourceMessageId&&m.sourceMessageId!==m.id?'adapter_fragment':'source_or_adapter_id',contentState,archiveDisposition:m.selectionOnly?'selection_only':m.legacyOmitted?'omitted':'normal',...(fragments.length?{sourceFragments:fragments}:{}),...(enabled&&source!==base?{sourceText:source}:{}),...(archive&&archiveText!==source?{archiveText}:{}),children});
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
  const scopeReduced=!archive&&(!p.completeConversation||!p.questions||!p.answers||!p.thinking);
  const resourceReduced=!archive&&(scopeReduced||!p.uploadedFiles||!p.generatedFiles);
  const selectedGap=messages.some(m=>m.role!=='thinking'&&m.sourceFragments?.some(x=>x.source.disposition!=='excluded'));
  // Full-path coverage is not a certificate of a subset. On a restricted
  // projection report local known gaps, otherwise leave dialogue unestablished.
  const coverage={...(chat.completeness||{}),...(selectedGap?{conversation:false}:scopeReduced?{conversation:null}:{}),...(resourceReduced?{resources:null}:{})};
  const captureComplete=selectedGap?false:resourceReduced?null:bool(chat.complete);
   const requested=p.attachmentIds?{text:p.textMessageIds.length?(selectedGap?'partial':'complete'):'not_requested',textMessageIds:p.textMessageIds,attachmentIds:p.attachmentIds,sourceDialogue:bool(chat.completeness?.conversation)}:null;
  const observed=chat.observationCoverage;
  const dimensions=observed?{dialogue:bool(coverage.conversation),graph:null,references:resourceReduced?null:bool(observed.references),inventory:resourceReduced?null:bool(observed.inventory),originals:null,metadata:bool(coverage.metadata)}:null;
  if(invalidToolCount)warnings.push('One or more visible tool observations lacked supported evidence.');
  const toolCoverage=!p.answers?'excluded':invalidToolCount?'partial':observedToolCount?(chat.toolActivityCoverage==='reported_complete'?'reported_complete':'partial'):chat.toolActivityCoverage==='reported_complete'?'reported_complete':'unsupported';
  const zone=timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
  const doc={schema:SCHEMA,semanticVersion:SEMANTIC_VERSION,identity:{providerId,workspaceId:str(workspaceId),conversationId:chat.id,branchNode:str(chat.branchNode)},title:str(chat.title)||'Untitled chat',source:publicUrl(chat.source)||publicUrl(defaultSource),workspace:str(workspace),projectId:str(chat.projectId),projectName:str(chat.projectName),gptId:str(chat.gptId),gptName:str(chat.gptName),archived:bool(chat.archived),archiveStateKnown:bool(chat.archiveStateKnown??chat.archiveObserved),projectMembershipKnown:bool(chat.projectMembershipKnown),created:str(chat.created),updated:str(chat.updated),exportedAt:str(exportedAt),selection:{completeConversation:p.completeConversation,categories:E.FIELDS.filter(k=>k!=='completeConversation'&&p[k]),messageIds:messages.map(m=>m.messageId),...(requested?{requested}:{})},completeness:{conversation:bool(coverage.conversation),resources:bool(coverage.resources),metadata:bool(coverage.metadata)},resourceCapture:metadataOnly?'metadata_only':'transfer_results',excludedCategories:[...new Set(['account_and_project_memory',...(!scopeReduced&&Array.isArray(chat.excludedCategories)?chat.excludedCategories.filter(x=>['account_and_project_memory','memory_tool_payloads'].includes(x)):[])])],messages,sections,resourceLinks,warnings:[...new Set([...(Array.isArray(chat.warnings)?chat.warnings.filter(w=>typeof w==='string'&&!scopeReduced):[]),...warnings])],
   presentation:{mode:archive?'archive':'selected',providerLabel:str(providerLabel)||({chatgpt:'ChatGPT',claude:'Claude'}[providerId]||providerId),timeZone:zone},
   capture:{complete:captureComplete,...(dimensions?{dimensions}:{}),conversation:captureState(coverage.conversation),resources:captureState(coverage.resources),metadata:captureState(coverage.metadata),resourceReferencesComplete:resourceReduced?null:bool(chat.resourceReferencesComplete),resourceInventoryComplete:resourceReduced?null:bool(chat.resourceInventoryComplete),toolActivity:toolCoverage,normalizerVersion:str(chat.normalizerVersion)}};
  // Native publication coverage is independent of dialogue and file transfer.
  const native=nativeCoverage(sections);if(native)doc.capture.nativeDocuments=native;
  graph(doc);doc.revision={providerUpdated:doc.updated,branchNode:doc.identity.branchNode,capturedAt:doc.exportedAt,semanticSha256:semanticHash(doc),compiler:'cae.csd.semantic.v2'};return doc;
 }
 function nativeCoverage(sections){const rows=sections.filter(s=>s.type==='native_document');return rows.some(s=>s.nativeEvidence)?{observedPlacements:rows.length,metadataOnly:rows.filter(s=>s.nativeEvidence?.representation==='metadata_only').length,represented:rows.filter(s=>s.nativeEvidence?.representation!=='metadata_only').length,inventoryComplete:null,originalsVerified:null}:null;}
 function validate(doc,{verifyHash=true,legacy=true}={}){
  const fail=message=>{throw error('CSD_SCHEMA',message);};
  if(!doc||doc.schema!==SCHEMA||doc.semanticVersion!==undefined&&doc.semanticVersion!==SEMANTIC_VERSION||!legacy&&doc.semanticVersion!==SEMANTIC_VERSION)fail('Unsupported CSD schema or semantic version.');
  if(!doc.identity||!/^[a-z][a-z0-9_-]{0,63}$/.test(doc.identity.providerId||'')||!stableString(doc.identity.conversationId,512)||!Array.isArray(doc.messages)||!Array.isArray(doc.sections)||doc.messages.length>20000||doc.sections.length>100000)fail('Invalid document identity or collection bounds.');
  if(typeof doc.title!=='string'||!Array.isArray(doc.warnings)||!Array.isArray(doc.resourceLinks)||!Array.isArray(doc.excludedCategories)||!doc.excludedCategories.includes('account_and_project_memory'))fail('Invalid document metadata or exclusion policy.');
  const ids=new Map(),add=x=>{if(!x||typeof x.id!=='string'||!(/^[a-z]+-[0-9a-f]+$/.test(x.id))||ids.has(x.id))fail('Invalid or duplicate address.');ids.set(x.id,x);};
  for(const m of doc.messages){if(!roles.has(m.role)||!stableString(m.messageId,512)||!Array.isArray(m.children))fail('Invalid message.');add(m);}
  for(const s of doc.sections){if(!['native_document','attachment','external_media','tool_activity'].includes(s.type))fail('Unknown section type.');add(s);
   if(s.type==='attachment'&&s.target!==null&&s.target!==undefined){const t=s.target,p=companionPath(t.path);if(s.status!=='saved'||t.type!=='companion_file'||!p||t.href!==p.href||number(t.bytes)===null||!(/^[a-f0-9]{64}$/.test(t.sha256||'')))fail('Invalid companion evidence.');}
   if(s.type==='tool_activity'&&!toolObservation(s.operation))fail('Invalid visible tool observation.');
   if(s.type==='native_document'&&s.nativeEvidence!==undefined){
    const v=F().nativeDocumentEvidence(s.nativeEvidence);
    if(!nativeKind(s.kind)||!Array.isArray(s.children)||v.representation==='metadata_only'&&s.children.length!==0||v.representation!=='metadata_only'&&(s.children.length!==1||!formats.has(s.children[0]?.type)||typeof s.children[0]?.text!=='string')||v.providerRevision!==null&&(!stableString(s.providerDocumentId,512)||s.revisionId!==address('revision',[s.logicalId,'provider_revision',v.providerRevision])))fail('Invalid native document evidence or representation.');
   }
  }
  if(doc.semanticVersion===undefined)return {document:doc,addresses:ids,legacy:true};
  if(!doc.presentation||!['archive','selected'].includes(doc.presentation.mode)||typeof doc.presentation.providerLabel!=='string'||typeof doc.presentation.timeZone!=='string'||!doc.capture||!doc.revision||!doc.selection||!Array.isArray(doc.selection.categories)||!Array.isArray(doc.selection.messageIds)||!Array.isArray(doc.communication)||!Array.isArray(doc.references)||!Array.isArray(doc.relations))fail('Missing semantic contract fields.');
  if(doc.selection.requested!==undefined){const r=doc.selection.requested,byMessage=new Set(doc.messages.map(m=>m.messageId)),occurrences=doc.sections.filter(s=>s.type==='attachment'&&s.occurrenceKey).map(s=>s.occurrenceKey),seen=new Set(occurrences);
   if(doc.presentation.mode!=='selected'||doc.selection.completeConversation!==false||!r||!['complete','partial','not_requested'].includes(r.text)||![true,false,null].includes(r.sourceDialogue)||!Array.isArray(r.textMessageIds)||new Set(r.textMessageIds).size!==r.textMessageIds.length||r.textMessageIds.some(id=>!byMessage.has(id))||!Array.isArray(r.attachmentIds)||r.attachmentIds.some(x=>typeof x!=='string'||!/^[a-f0-9]{64}$/.test(x))||new Set(r.attachmentIds).size!==r.attachmentIds.length||seen.size!==occurrences.length||seen.size!==r.attachmentIds.length||r.attachmentIds.some(id=>!seen.has(id))||(r.text==='not_requested')!==!r.textMessageIds.length)fail('Invalid requested selection evidence.');
  }
  if(canonical(doc.capture.nativeDocuments??null)!==canonical(nativeCoverage(doc.sections)))fail('Invalid native document capture coverage.');
  if(doc.source!==null&&!publicUrl(doc.source))fail('Unsafe document source.');
  try{new Intl.DateTimeFormat('en-US',{timeZone:doc.presentation.timeZone});}catch{fail('Invalid presentation timezone.');}
  if(doc.id!==address('conversation',[doc.identity.providerId,doc.identity.workspaceId,doc.identity.conversationId]))fail('Invalid document address.');add(doc);
  if(doc.capture.dimensions!==undefined){const d=doc.capture.dimensions;if(!d||Object.keys(d).sort().join(',')!=='dialogue,graph,inventory,metadata,originals,references'||Object.values(d).some(x=>x!==null&&typeof x!=='boolean')||d.graph!==null||d.originals!==null||d.dialogue!==doc.completeness?.conversation||d.metadata!==doc.completeness?.metadata)fail('Invalid projection coverage.');}
  const explicitTurns=doc.messages.some(m=>m.turnOrder!==undefined||m.promptState!==undefined);let turn=null;
  const checkTurn=()=>{if(turn&&((turn.promptState==='included')!==turn.hasPrompt))fail('Invalid projected prompt state.');};
  const allMessages=new Set();for(const [i,m] of doc.messages.entries()){
   if(explicitTurns){if(!Number.isSafeInteger(m.turnOrder)||m.turnOrder<0||!['included','omitted','unobserved'].includes(m.promptState))fail('Invalid projected turn.');
    if(!turn||turn.order!==m.turnOrder){checkTurn();if(m.turnOrder!==(turn?turn.order+1:0))fail('Invalid projected turn order.');turn={order:m.turnOrder,promptState:m.promptState,hasPrompt:false,responseSeen:false};}
    if(turn.promptState!==m.promptState||m.role==='user'&&turn.responseSeen)fail('Invalid projected turn membership.');
    if(m.role==='user'){const source=m.sourceMessageId||m.messageId;if(turn.promptSource&&turn.promptSource!==source)fail('Distinct prompts cannot share a projected turn.');turn.promptSource=source;if(m.contentState!=='excluded')turn.hasPrompt=true;}else turn.responseSeen=true;
   }
   if(m.order!==i||!Number.isSafeInteger(m.groupOrder)||m.groupOrder<0||allMessages.has(m.messageId)||!['observed','resource_only','empty','excluded'].includes(m.contentState)||!['normal','omitted','selection_only'].includes(m.archiveDisposition))fail('Invalid message order or identity.');
   if(m.sourceFragments!==undefined){
    if(!Array.isArray(m.sourceFragments)||m.contentState==='excluded')fail('Invalid fragment projection.');
    F().validateSourceFragments(m.sourceFragments.map(f=>f.source));
    for(const f of m.sourceFragments){if(Object.keys(f).sort().join(',')!=='href,id,source,type,version'||f.type!=='cae.conversation.source_fragment'||f.version!==1||f.href!=='#'+m.id||f.id!==address('fragment',[m.id,f.source.ordinal]))fail('Invalid fragment address.');add(f);}
    if(m.role!=='thinking'&&F().hasSourceGap(m.sourceFragments.map(f=>f.source))&&doc.completeness?.conversation!==false)fail('Unresolved source cannot certify dialogue.');
   }
   allMessages.add(m.messageId);if(m.sourceText!==undefined&&typeof m.sourceText!=='string'||m.archiveText!==undefined&&typeof m.archiveText!=='string')fail('Invalid normalized source.');
  }checkTurn();
  if(canonical(doc.communication)!==canonical(doc.messages.filter(m=>m.role!=='thinking').map(m=>m.id))||canonical(doc.selection.messageIds)!==canonical(doc.messages.map(m=>m.messageId)))fail('Communication or selection sequence mismatch.');
  for(const s of doc.sections){if(!/^object-[a-f0-9]{64}$/.test(s.logicalId||'')||!/^revision-[a-f0-9]{64}$/.test(s.revisionId||'')||s.ownerMessageId!==null&&!allMessages.has(s.ownerMessageId))fail('Invalid object identity or placement.');}
  for(const r of doc.references){if(r.type!=='external_reference'||!publicUrl(r.url)||r.id!==address('reference',r.url))fail('Unsafe reference target.');add(r);}
  let nodes=0;function walk(x,depth=0){
   if(x==null||typeof x!=='object')return;if(depth>80||++nodes>2000000)fail('CSD structure budget exceeded.');
   if(Array.isArray(x)){for(const v of x)walk(v,depth+1);return;}
   if(x.id!==undefined)add(x);
   if(x.href!==undefined&&x.href!==null&&(typeof x.href!=='string'||!x.href.startsWith('#')&&!publicUrl(x.href)))fail('Unsafe typed link.');
   for(const [k,v] of Object.entries(x))if(k!=='id')walk(v,depth+1);
  }
  for(const m of doc.messages)walk(m.children);for(const s of doc.sections)walk(s.children);walk(doc.resourceLinks);
  const relationIds=new Set();for(const r of doc.relations){
   if(!r||!/^relation-[a-f0-9]{64}$/.test(r.id||'')||relationIds.has(r.id)||!ids.has(r.from)||typeof r.type!=='string'||!r.placement||!Number.isSafeInteger(r.placement.order)||r.state==='observed'&&!ids.has(r.target)||r.state==='unresolved'&&r.target!==null||!['observed','unresolved'].includes(r.state))fail('Invalid relation or dangling reference.');
   relationIds.add(r.id);
  }
  for(const x of ids.values())if(typeof x.href==='string'&&x.href.startsWith('#')&&!ids.has(x.href.slice(1)))fail('Dangling local link.');
  if(verifyHash&&doc.revision.semanticSha256!==semanticHash(doc))throw error('CSD_HASH','Semantic SHA-256 mismatch.');
  return {document:doc,addresses:ids,legacy:false};
 }
 function parse(json,options){if(typeof json!=='string'||json.length>MAX_JSON)throw error('CSD_LIMIT','CSD JSON exceeds the input budget.');let d;try{d=JSON.parse(json);}catch{throw error('CSD_SCHEMA','Invalid JSON.');}return validate(d,options).document;}
 function serialize(doc){validate(doc);const json=JSON.stringify(doc,null,2)+'\n';if(json.length>MAX_JSON)throw error('CSD_LIMIT','CSD JSON exceeds the output budget.');return json;}
 function resolve(doc,id){const v=validate(doc);return v.addresses.get(String(id).replace(/^#/,''))||null;}
 const api=Object.freeze({SCHEMA,SEMANTIC_VERSION,MAX_JSON,build,anchor,address,digest,canonical,semanticHash,companionPath,publicUrl,attachmentEvidence,toolObservation,validate,parse,serialize,resolve});root.CAEStructuredDocument=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
