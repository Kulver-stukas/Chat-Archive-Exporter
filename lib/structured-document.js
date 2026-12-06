/* Common Structured Document v1: provider-neutral, selected semantic tree.
 * No DOM, provider API, network, filesystem or presentation dependencies.
 * Markdown leaves are a transitional source representation, not safe HTML.
 */
(function(root){
  'use strict';
  const SCHEMA='cae.structured-document.v1';
  const roles=new Set(['user','assistant','thinking']);
  const kinds=new Set(['writing_block','research_report','canvas','artifact']);
  const formats=new Set(['markdown','text','source']);
  const states=new Set(['unavailable','failed','skipped','cancelled','saved']);
  const representations=new Set(['original','extracted_text','preview','metadata_only','unknown']);
  const str=v=>typeof v==='string'?v:null;
  const number=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  const error=(code,message)=>Object.assign(Error(message),{code});
  // Injective, ASCII-only fragment IDs independent of filename or title.
  const anchor=(prefix,key)=>prefix+'-'+Array.from(String(key),c=>c.codePointAt(0).toString(16).padStart(6,'0')).join('');
  function companionPath(path){
    if(typeof path!=='string'||path.length>2048||!path.startsWith('attachments/')||/[\\\x00-\x1f\x7f?#:]/.test(path))return null;
    const parts=path.split('/');
    if(parts.some(p=>!p||p==='.'||p==='..'))return null;
    try{return {path,href:parts.map(encodeURIComponent).join('/')};}catch{return null;}
  }
  function publicUrl(value){
    if(typeof value!=='string'||value.length>4096||/[\x00-\x20\x7f]/.test(value))return null;
    try{
      const u=new URL(value);
      if(!['http:','https:'].includes(u.protocol)||u.username||u.password||/\/(?:backend-api|api\/auth|estuary|sandbox)(?:\/|$)/i.test(u.pathname))return null;
      if([...u.searchParams.keys()].some(k=>/(?:token|signature|credential|authorization|session|secret|password|^sig$|^key$|^policy$|^se$|^sp$|^sv$|^expires?$|^x-amz-|^x-goog-)/i.test(k)))return null;
      if(/(?:token|signature|credential|authorization|session|secret|password|sig)=/i.test(u.hash))return null;
      return value;
    }catch{return null;}
  }
  function build(chat,{providerId,selection,attachmentResults=[],workspace=null,exportedAt=null}={}){
    if(!/^[a-z][a-z0-9_-]{0,63}$/.test(providerId||''))throw error('CSD_PROVIDER','Provider identity required.');
    const E=root.ChatArchiveExportSelection||(typeof require==='function'?require('./export-selection.js'):null);
    if(!E)throw Error('Export selection unavailable.');
    const p=E.validate(chat,selection);
    const messages=[],sections=[],warnings=[],ids=new Set(),byKey=new Map(),resources=new Map();
    // Caller must supply scope-bound transfer results, not provider URLs.
    for(const r of Array.isArray(attachmentResults)?attachmentResults:[]){
      if(!r||typeof r!=='object')continue;
      for(const key of new Set([r.key,...(Array.isArray(r.keys)?r.keys:[])].filter(x=>typeof x==='string'))){
        if(byKey.has(key)&&byKey.get(key)!==r)byKey.set(key,null);else byKey.set(key,r);
      }
    }
    function section(s){if(ids.has(s.id))throw error('CSD_ID','Duplicate document address.');ids.add(s.id);sections.push(s);return '#'+s.id;}
    function ref(label,href,relationship){return {type:'link',label,href,relationship};}
    function attachment(a){
      if(typeof a?.key!=='string'||!a.key)throw error('CSD_RESOURCE','Attachment has no stable occurrence key.');
      const name=str(a.name)||'Attachment',identity=[a.resourceId||null,a.fileId||null,a.origin||null];
      const previous=resources.get(a.key);
      if(previous){if(JSON.stringify(previous.identity)!==JSON.stringify(identity))throw error('CSD_RESOURCE','Conflicting attachment identity.');return ref(name,'#'+previous.id,'attachment');}
      const r=byKey.get(a.key);
      const matched=!!r&&(!r.resourceId||r.resourceId===a.resourceId)&&(!r.fileId||r.fileId===a.fileId);
      const path=matched&&r.status==='saved'&&/^[a-f0-9]{64}$/.test(r.sha256||'')&&number(r.bytes)!==null?companionPath(r.localPath):null;
      const status=path?'saved':matched&&states.has(r.status)&&r.status!=='saved'?r.status:'unavailable';
      const id=anchor('resource',a.key);
      const representation=path?(representations.has(r.representation)?r.representation:'unknown'):'metadata_only';
      if(matched&&r.status==='saved'&&!path)warnings.push('A saved attachment has no verified portable target.');
      const href=section({id,type:'attachment',title:name,resourceId:str(a.resourceId),fileId:str(a.fileId),origin:str(a.origin),
        mimeType:str(a.mimeType),mediaClass:str(a.mediaClass),expectedBytes:number(a.sizeBytes),status,representation,
        target:path?{type:'companion_file',...path,bytes:r.bytes,sha256:r.sha256}:null});
      resources.set(a.key,{id,identity});return ref(name,href,'attachment');
    }
    function content(m){
      const parts=Array.isArray(m.structuredBlocks)&&m.structuredBlocks.length?m.structuredBlocks:[{type:'markdown',text:E.textOf(m)}];
      const children=[];
      if(parts.some(b=>!b||typeof b.text!=='string'||!['markdown','native_document'].includes(b.type)||b.type==='native_document'&&(!kinds.has(b.kind)||!formats.has(b.format)))){
        warnings.push('An unsupported structured block was retained in its compatibility Markdown representation.');
        return [{type:'markdown',text:E.textOf(m)}];
      }
      for(const [i,b] of parts.entries()){
        if(b.type==='markdown'){if(b.text.length)children.push({type:'markdown',text:b.text});continue;}
        const id=anchor('document',JSON.stringify([m.id,i])),title=str(b.title)||b.kind;
        const href=section({id,type:'native_document',kind:b.kind,title,providerDocumentId:str(b.providerDocumentId),
          observationId:str(b.observationId)||m.id,ownerMessageId:m.id,contentType:str(b.contentType),
          children:[{type:b.format,text:b.text}]});
        children.push(ref(title,href,'native_document'));
      }
      return children;
    }
    for(const m of E.selectedMessages(chat,p)){
      if(!roles.has(m.role)||!E.messageEligible(m,p))continue;
      if(typeof m.id!=='string'||!m.id)throw error('CSD_ID','Message has no stable identity.');
      const id=anchor('message',m.id);
      if(ids.has(id))throw error('CSD_ID','Duplicate message address.');
      ids.add(id);
      const children=E.textEnabled(m,p)?content(m):[];
      for(const a of E.messageFiles(m,p))children.push(attachment(a));
      messages.push({id,type:'message',messageId:m.id,sourceMessageId:str(m.sourceMessageId)||m.id,role:m.role,
        blockType:str(m.blockType),time:str(m.time),model:str(m.model),duration:Number.isFinite(m.duration)&&m.duration>=0?m.duration:null,children});
    }
    const coverage=chat.completeness||{};
    return {schema:SCHEMA,identity:{providerId,conversationId:chat.id,branchNode:str(chat.branchNode)},title:str(chat.title)||'Untitled chat',
      source:publicUrl(chat.source),workspace:str(workspace),projectId:str(chat.projectId),projectName:str(chat.projectName),
      created:str(chat.created),updated:str(chat.updated),exportedAt:str(exportedAt),
      selection:{completeConversation:p.completeConversation,categories:E.FIELDS.filter(k=>k!=='completeConversation'&&p[k]),messageIds:messages.map(m=>m.messageId)},
      completeness:{conversation:typeof coverage.conversation==='boolean'?coverage.conversation:null,resources:typeof coverage.resources==='boolean'?coverage.resources:null,metadata:typeof coverage.metadata==='boolean'?coverage.metadata:null},
      messages,sections,warnings:[...new Set([...(Array.isArray(chat.warnings)?chat.warnings.filter(w=>typeof w==='string'):[]),...warnings])]};
  }
  const api=Object.freeze({SCHEMA,build,anchor,companionPath,publicUrl});
  root.CAEStructuredDocument=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
