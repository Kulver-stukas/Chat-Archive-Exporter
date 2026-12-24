/* Independent decoder of observed Claude web response shapes. Never persist raw payloads. */
(function(root){'use strict';
 const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
 const zero='00000000-0000-4000-8000-000000000000',str=x=>typeof x==='string'?x:'',label=x=>str(x).replace(/[\r\n]+/g,' ').slice(0,300)||'N/A';
 const F=()=>root.CAEArtifactObservation||(typeof require==='function'?require('../../contracts/artifact-observation.js'):null);
 const excludedPart=b=>b&&typeof b==='object'&&(b.visibility!=null&&b.visibility!=='user_visible'||b.is_visually_hidden_from_conversation===true||['system','developer','memory','hidden','internal','analysis'].includes(b.type));
 const fail=msg=>{throw Object.assign(Error(msg),{code:'INCOMPLETE_CONTENT'});};
 function scope(account,org){
  if(!uuid(account?.uuid)||account.is_verified!==true||account.is_anonymous===true||!uuid(org))return null;
  const matches=(Array.isArray(account.memberships)?account.memberships:[]).filter(m=>m?.organization?.uuid===org);
  if(matches.length!==1)return null;
  const m=matches[0],o=m.organization;
  return {providerId:'claude',observed:true,accountId:account.uuid+'_'+org,organizationId:org,userId:account.uuid,userName:label(account.display_name||account.full_name),display:label(o.display_name||o.name),plan:label(o.plan_display_name||o.plan_display_label),role:label(m.role),seatTier:label(m.seat_tier)};
 }
 function membership(raw){
  const values=[];if(Object.hasOwn(raw,'project_uuid'))values.push(raw.project_uuid===null?'':uuid(raw.project_uuid)?raw.project_uuid:null);
  if(Object.hasOwn(raw,'project'))values.push(raw.project===null?'':uuid(raw.project?.uuid)?raw.project.uuid:null);
  return values.length&&values.every(v=>v!==null&&v===values[0])?{known:true,id:values[0]}:{known:false,id:'',conflict:values.length>0};
 }
 function placement(raw,row){const detail=membership(raw),listed=row&&row.uuid===raw.uuid&&Number.isFinite(Date.parse(row.updated_at))&&Date.parse(row.updated_at)===Date.parse(raw.updated_at)?membership(row):null;
  const disagreement=detail.conflict||listed?.conflict||detail.known&&listed?.known&&detail.id!==listed.id;
  const chosen=disagreement?{known:false,id:''}:detail.known?detail:listed?.known?listed:{known:false,id:''};
  const a=typeof raw.is_archived==='boolean'?raw.is_archived:null,b=listed&&typeof row.is_archived==='boolean'?row.is_archived:null;
  return {projectId:chosen.id,projectMembershipKnown:chosen.known,archiveStateKnown:!(a!==null&&b!==null&&a!==b)&&(a!==null||b!==null),archived:(a??b)===true};
 }
 // Exact path correlation is private to this normalized read. A local_resource
 // is an occurrence, not a stable provider object ID or authorization to fetch.
 const localRefs=new WeakMap();
 const localPath=x=>typeof x==='string'&&x.length<=500&&x.startsWith('/mnt/user-data/')&&!/[\\\x00-\x1f]/.test(x)&&x.split('/').slice(1).every(p=>p&&p!=='.'&&p!=='..');
 function correlateLocalResources(c,rows){
  const byPath=new Map();for(const r of rows){if(r.kind!=='Conversation file'||r.components?.length!==1)continue;const path=r.components[0].path,matches=byPath.get(path)||[];matches.push(r);byPath.set(path,matches);}
  for(const ref of localRefs.get(c)||[]){const matches=(byPath.get(ref.path)||[]).filter(r=>!ref.attachment.mimeType||!r.mime||ref.attachment.mimeType===r.mime);
   if(ref.ambiguous){c.resourceReferencesComplete=false;c.warnings.push('Output path shared across branches. Container bytes withheld.');continue;}
   if(matches.length!==1){c.resourceReferencesComplete=false;if(!c.warnings.includes('Local resource reference could not be correlated with scoped inventory.'))c.warnings.push('Local resource reference could not be correlated with scoped inventory.');continue;}
   const r=matches[0];r.origin='generated';if(!r.placements.some(p=>p.messageId===ref.attachment.messageId))r.placements.push({chatId:c.id,messageId:ref.attachment.messageId});ref.attachment.resourceId=r.id;
   if(ref.verified&&ref.path.startsWith('/mnt/user-data/outputs/')&&Number.isSafeInteger(r.size)&&r.size>=0&&[...mediaByExtension.values()].includes(r.mime)){
    r.observedOutput=true;
   }
  }
  localRefs.delete(c);
 }
 const nonnegative=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 const mediaByExtension=new Map(Object.entries({
  pdf:'application/pdf',csv:'text/csv',zip:'application/zip',txt:'text/plain',md:'text/markdown',
  png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',
  json:'application/json',css:'text/css',py:'text/x-python',js:'text/javascript',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'
 }));
 function media(f){
  const declared=str(f.media_type||f.mime_type).split(';')[0].trim().toLowerCase();
  return declared&&declared!=='application/octet-stream'?declared:mediaByExtension.get(str(f.file_name||f.name).split('.').pop().toLowerCase())||null;
 }
 function fileResource(f,m,chatId,org,attachment=false){const fid=attachment?f?.id:f?.file_uuid;if(!uuid(fid))return null;
  const size=nonnegative(attachment?f.file_size:f.size_bytes??f.file_size_bytes),mime=attachment?str(f.file_type)||null:media(f);
  const original=(!attachment&&uuid(org)&&!f.identityConflict&&(f.original_asset?.url==='/api/organizations/'+org+'/files/'+fid+'/contents'||
   f.original_asset==null&&['image','document','blob'].includes(f.file_kind)&&[...mediaByExtension.values()].includes(mime))&&size!==null&&!!mime);
  const extracted=attachment&&typeof f.extracted_content==='string'&&(f.extracted_content.length>0||size===0);
  return {...(f.identityConflict?{identityConflict:true}:{}),id:(attachment?'attachment-text:':'file:')+fid,fileId:fid,name:label(f.file_name||f.name),kind:attachment?'Chat attachment':'Chat file',origin:m.sender==='human'?'uploaded':'generated',size,mime,created:f.created_at||null,representation:original?'original':extracted?'extracted_text':'metadata_only',requestable:original||extracted,placements:[{chatId,messageId:m.uuid}]};
 }
 // RES-0019D. A preview URL cannot establish original bytes. Never infer a
 // container path from a display name or merge two occurrences by name.
 function messageFiles(m){
  const rows=new Map(),unknown=[];
  for(const f of [...(Array.isArray(m.files)?m.files:[]),...(Array.isArray(m.files_v2)?m.files_v2:[])]){
   if(!uuid(f?.file_uuid)){unknown.push(f);continue;}
   const old=rows.get(f.file_uuid);
   if(!old){rows.set(f.file_uuid,{...f});continue;}
   for(const key of ['file_kind','file_name','path','size_bytes','media_type','download_source']){
    if(old[key]!=null&&f[key]!=null&&old[key]!==f[key])old.identityConflict=true;
    old[key]??=f[key];
   }
   if(old.original_asset&&f.original_asset&&old.original_asset.url!==f.original_asset.url)old.identityConflict=true;
   old.original_asset??=f.original_asset;
  }
  return [...rows.values(),...unknown];
 }
 // RES-0014A. Only an exact path in this conversation links a VM row
 // to a message. Never use display name, size or a content hash as identity.
 function correlateUploads(raw,c,rows){
  const paths=new Map(),ids=new Map(),active=new Set(),kept=[];
  for(let id=raw.current_leaf_message_uuid,byId=new Map(raw.chat_messages.map(m=>[m.uuid,m]));byId.has(id)&&!active.has(id);id=byId.get(id).parent_message_uuid)active.add(id);
  for(const m of raw.chat_messages)for(const f of messageFiles(m)){
   if(!localPath(f?.path)||!f.path.startsWith('/mnt/user-data/uploads/'))continue;
   paths.set(f.path,paths.has(f.path)?null:{m,f});
   ids.set(f.file_uuid,(ids.get(f.file_uuid)||0)+1);
  }
  const counts=new Map();
  for(const row of rows)for(const x of row.components||[])counts.set(x.path,(counts.get(x.path)||0)+1);
  const occurrences=new Map(c.resources.flatMap(r=>r.placements.map(p=>[p.messageId+'|'+r.id,r])));
  function unresolved(){
   c.resourceReferencesComplete=false;c.completeness.resources=false;
   const warning='Upload placement unverified. Selected resource coverage is partial.';
   if(!c.warnings.includes(warning))c.warnings.push(warning);
  }
  for(const row of rows){
   const parts=row.components,path=parts?.[0]?.path;
   if(!path?.startsWith('/mnt/user-data/uploads/')||row.placements.some(p=>p.messageId)){kept.push(row);continue;}
   const link=paths.get(path);
   if(parts.length!==1||counts.get(path)!==1||!link||link.m.sender!=='human'||!uuid(link.f.file_uuid)||ids.get(link.f.file_uuid)!==1){
    unresolved();kept.push(row);continue;
   }
   const {m,f}=link;
   if(!active.has(m.uuid))continue;
   const r=occurrences.get(m.uuid+'|file:'+f.file_uuid);
   if(!r||r.identityConflict||r.size!==null&&r.size!==row.size||r.mime&&r.mime!==row.mime){
    unresolved();kept.push(row);continue;
   }
   if(!r.requestable&&(f.file_kind==='blob'||f.file_kind==='image'&&row.mime?.startsWith('image/'))&&f.original_asset==null&&nonnegative(row.size)!==null&&typeof row.mime==='string'&&/^[a-z0-9.+_-]+\/[a-z0-9.+_-]+$/i.test(row.mime)){
    Object.assign(r,{size:row.size,mime:row.mime,components:row.components,representation:'original',requestable:true});
    // Keep the preview occurrence immutable. Size and MIME learned during
    // acquisition belong to the resource, not the user's selection token.
   }
   if(!r.requestable){unresolved();kept.push(row);}
  }
  return kept;
 }
 function conversation(raw,expected,org=null,row=null){
  if(!uuid(expected)||raw?.uuid!==expected||raw.is_temporary!==false||!Array.isArray(raw.chat_messages)||!uuid(raw.current_leaf_message_uuid))fail('Conversation identity, eligibility or active branch unavailable.');
  const map=new Map(),warnings=new Set(),branch=[],completeness={conversation:true,resources:true,metadata:true},excluded=new Set(['account_and_project_memory']);
  const warn=(message,area='resources')=>{warnings.add(message);completeness[area]=false;};
  for(const m of raw.chat_messages){if(!uuid(m?.uuid)||map.has(m.uuid))fail('Invalid or duplicate message identity.');map.set(m.uuid,m);}
  let p=raw.current_leaf_message_uuid,seen=new Set();while(p&&p!==zero){if(seen.has(p)||!map.has(p))fail('Active branch has a cycle or missing ancestor.');seen.add(p);const m=map.get(p);branch.push(m);p=m.parent_message_uuid;if(p!==null&&p!==zero&&!uuid(p))fail('Invalid parent identity.');}
  if(!branch.length)fail('No active messages.');branch.reverse();const messages=[],artifacts=new Map(),resources=[],refs=[];const toolRows=branch.flatMap(m=>Array.isArray(m.content)?m.content:[]),toolIndex=new Map(),resultIndex=new Map();
  for(const [i,b] of toolRows.entries()){if(!b||excludedPart(b))continue;const use=b.type==='tool_use',result=b.type==='tool_result',key=use?b.id:result?b.tool_use_id:null;if(typeof key!=='string'||!key||key.length>512)continue;const idx=use?toolIndex:resultIndex;if(idx.has(key))idx.set(key,null);else idx.set(key,{part:b,index:i});}
  const pairedResult=b=>{const t=toolIndex.get(b.id),r=resultIndex.get(b.id);return t?.part===b&&r&&r.index>t.index&&r.part.is_error===false?r.part:null;};
  const token=x=>typeof x==='string'&&x.length>0&&x.length<=512&&!/[\x00-\x1f\x7f]/.test(x);
  const publicationEvidence=b=>{if(b?.type!=='tool_use'||b.name!=='Artifact'||!['publish','edit'].includes(b.input?.action))return null;const v=pairedResult(b)?.structured_content;return v&&token(v.artifact_id)&&token(v.version)?v:null;};
  // Branch-local publication replay. A path is not an artifact ID.
  // Admit only a completed creation followed by an explicit publication.
  // The container is mutable across branches. Never assign its current bytes
  // to a path also written or presented outside the selected branch.
  const foreignOutputs=new Set(),publications=new Set();
  for(const m of raw.chat_messages)for(const b of Array.isArray(m.content)?m.content:[]){
   if(!b||excludedPart(b))continue;
   if(seen.has(m.uuid)){
    if(publicationEvidence(b))publications.add(b.input.file_path);
   }else{
    if(b.type==='tool_use'&&b.name==='create_file')foreignOutputs.add(b.input?.path);
    if(b.type==='tool_result'&&Array.isArray(b.content))for(const x of b.content)
     if(x?.type==='local_resource')foreignOutputs.add(x.file_path);
   }
  }
  const buffers=new Map(),published=new Map(),versions=new Set();
  const output=x=>localPath(x)&&x.startsWith('/mnt/user-data/outputs/');
  const replay=(b,v)=>{
   const i=b.input,path=i.file_path,k=JSON.stringify([v.artifact_id,v.version]);
   const previous=published.get(v.artifact_id);published.delete(v.artifact_id);
   if(versions.has(k)||!output(path))return null;
   versions.add(k);
   const buffer=buffers.get(path);buffers.delete(path);
   if(!buffer||buffer.until>=toolIndex.get(b.id).index)return null;
   let text=buffer.text;
   if(i.action==='edit'){
    if(previous!==buffer||!Array.isArray(i.edits)||!i.edits.length||i.edits.length>128)return null;
    for(const e of i.edits){
     if(typeof e?.old_str!=='string'||!e.old_str||typeof e.new_str!=='string')return null;
     const at=text.indexOf(e.old_str);
     if(at<0||at!==text.lastIndexOf(e.old_str))return null;
     text=text.slice(0,at)+e.new_str+text.slice(at+e.old_str.length);
     if(text.length>1000000)return null;
    }
   }else if(buffer.bound)return null;
   const next={text,bound:true,until:resultIndex.get(b.id).index};
   buffers.set(path,next);published.set(v.artifact_id,next);
   return text;
  };
  const memoryTools=new Set(branch.flatMap(m=>Array.isArray(m.content)?m.content:[]).filter(b=>b?.type==='tool_use'&&['memory_read','memory_write','memory_search','memory_edit'].includes(b.name)).map(b=>b.id));
  const emit=(m,role,content,id,extra={})=>messages.push({id,sourceMessageId:m.uuid,parentId:m.parent_message_uuid,role,content,time:m.created_at,model:role==='user'?'':str(raw.model),...extra});
  for(const m of branch){if(!['human','assistant'].includes(m.sender)){warn('Unknown sender; message content unavailable.','conversation');continue;}const role=m.sender==='human'?'user':'assistant';if(m.truncated||m.sender==='assistant'&&!['end_turn','stop_sequence'].includes(m.stop_reason))warn('One or more responses ended before a complete answer was available.','conversation');
   const parts=Array.isArray(m.content)?m.content:[];let n=0,body=[],structured=[],localAttachments=[],sourceFragments=[];
   if(parts.length>20000)throw Object.assign(Error('Source part traversal limit.'),{code:'OBSERVATION_LIMIT'});
   const fragment=(b,i,reason='unsupported_part')=>{const f=F();let disposition='unresolved',value;
    if(excludedPart(b)){disposition='excluded';reason='policy_excluded';}
    else if(b?.type==='cae_fixture_visible_label'){reason=typeof b.label==='string'&&b.label.length>76?'size_limit':'not_admitted';if(b.visibility==='user_visible'&&Object.keys(b).every(k=>['type','visibility','label'].includes(k))&&f.fixtureLabel(b.label)){disposition='retained';reason='no_decoder';value=b.label;}}
    f.pushSourceFragment(sourceFragments,Array.isArray(i)?i:[i],disposition,reason,value);if(disposition!=='excluded'){completeness.conversation=false;add(f.FRAGMENT_NOTICE);}
   };
   const add=(text,part=null)=>{body.push(text);structured.push(part||{type:'markdown',text});};
   const flush=()=>{if(body.length){emit(m,role,body.join('\n\n'),m.uuid+(n?'_'+n:''),{...(structured.some(x=>x.type==='native_document')?{structuredBlocks:structured}:{}),...(sourceFragments.length?{sourceFragments}:{} )});n++;body=[];structured=[];sourceFragments=[];}};
   let nestedCount=0;
   function textPart(b,ordinal){if(++nestedCount>20000||ordinal.length>16)throw Object.assign(Error('Source part traversal limit.'),{code:'OBSERVATION_LIMIT'});
    if(!b||typeof b!=='object'||excludedPart(b)||b.type!=='text'){fragment(b,ordinal);return;}
    const children=Array.isArray(b.parts)?b.parts:Array.isArray(b.content)?b.content:null;
    if(children?.length){for(const [j,x]of children.entries())textPart(x,[...ordinal,j]);}
    else if(typeof b.text==='string')add(b.text);else fragment(b,ordinal,'invalid_part');
   }
   for(const [i,b] of parts.entries()){if(!b||typeof b!=='object'||excludedPart(b)){fragment(b,i,'invalid_part');continue;}if(b.type==='text'){textPart(b,[i]);if(Array.isArray(b.citations)&&b.citations.length){const refs=b.citations.map(c=>{const u=c?.url||c?.source?.url;return typeof u==='string'&&/^https?:\/\//i.test(u)&&!/[\s<>]/.test(u)&&!/[?&](?:token|sig|signature|access_token|x-amz-[^=]+|x-goog-[^=]+)=/i.test(u)?u:null;}).filter(Boolean);if(refs.length)add('Sources:\n'+[...new Set(refs)].map(u=>'- <'+u+'>').join('\n'));if(refs.length!==b.citations.length)warn('One or more citation targets unavailable.');}}
    else if(b.type==='thinking'||b.type==='redacted_thinking'){flush();const summaries=Array.isArray(b.summaries)?b.summaries.map(s=>str(s?.summary)).filter(Boolean):[];const t=summaries.length?'Provider-supplied thinking summary:\n'+summaries.join('\n\n'):'Thinking text unavailable / redacted.';emit(m,'thinking',t,m.uuid+'_thinking_'+n++);}
    else if(b.type==='tool_use'||b.type==='tool_result'){if(['memory_read','memory_write','memory_search','memory_edit'].includes(b.name)||memoryTools.has(b.tool_use_id)){excluded.add('memory_tool_payloads');continue;}const input=b.input;
     if(b.type==='tool_use'&&b.name==='create_file'&&output(input?.path)){
      buffers.delete(input.path);
      if(role==='assistant'&&pairedResult(b)&&typeof input.file_text==='string'&&input.file_text.length<=1000000)
      {
       buffers.set(input.path,{text:input.file_text,until:resultIndex.get(b.id).index});
       if((foreignOutputs.has(input.path)||!publications.has(input.path))&&token(b.id)&&/\.(md|txt|csv)$/i.test(input.path)){
        const text=input.file_text,title=label(input.path.split('/').pop());
        add(text,{type:'native_document',kind:'artifact',providerDocumentId:'create-'+b.id,title,
         format:/\.md$/i.test(title)?'markdown':'text',text,observationId:b.id,
         nativeEvidence:{providerRevision:null,representation:'observed_text',original:'not_implemented',reason:null}});
        continue;
       }
      }
     }else if(b.type==='tool_use'&&b.name!=='Artifact'&&b.name!=='present_files'&&b.name!=='view'){
      // Unknown mutators, including shell commands, invalidate replay.
      buffers.clear();published.clear();
     }
     if(b.type==='tool_use'&&b.name==='Artifact'&&input&&['publish','edit'].includes(input.action)){
      const v=publicationEvidence(b);
      if(!v){if(resultIndex.get(b.id)?.part.is_error!==true){buffers.clear();published.clear();}warn('Artifact publication has no uniquely paired successful identity and version.');continue;}
      const text=role==='assistant'?replay(b,v):null;
      if(text!==null){
       add(text,{type:'native_document',kind:'artifact',providerDocumentId:v.artifact_id,title:'Artifact',format:/\.md$/i.test(input.file_path)?'markdown':'text',text,observationId:b.id,nativeEvidence:{providerRevision:v.version,representation:'reconstructed_text',original:'not_requested',reason:null}});
       artifacts.delete(v.artifact_id);continue;
      }
      add(F().NATIVE_DOCUMENT_NOTICE,{type:'native_document',kind:'artifact',providerDocumentId:v.artifact_id,title:'Artifact',format:'text',text:null,observationId:b.id,nativeEvidence:{providerRevision:v.version,representation:'metadata_only',original:'not_implemented',reason:'RETRIEVAL_NOT_IMPLEMENTED'}});
      artifacts.delete(v.artifact_id);warnings.add('Artifact publication observed; exact-version body acquisition not implemented.');
     }
     else {const artifact=b.type==='tool_use'&&['artifacts','artifact','antArtifact'].includes(b.name)&&input&&typeof input==='object';if(artifact){if(!pairedResult(b)){warn('Artifact operation has no verified successful result.');continue;}const key=str(input.id),op=input.command||input.action,prior=artifacts.get(key);let value=null;if(key&&op==='create'&&!prior&&typeof input.content==='string')value=input.content;else if(key&&op==='rewrite'&&prior&&typeof input.content==='string')value=input.content;else if(key&&op==='update'&&prior&&typeof input.old_str==='string'&&input.old_str&&typeof input.new_str==='string'&&prior.content.split(input.old_str).length===2)value=prior.content.replace(input.old_str,()=>input.new_str);if(value!==null){const contentType=str(input.type)||prior?.contentType||null;artifacts.set(key,{content:value,contentType});const fence='`'.repeat(Math.max(3,1+(value.match(/`+/g)||[]).reduce((n,x)=>Math.max(n,x.length),0)));add('**Artifact: '+label(input.title||key)+' ('+op+')**\n\n'+fence+'\n'+value+'\n'+fence,{type:'native_document',kind:'artifact',providerDocumentId:key,title:label(input.title||key),format:['text/markdown','markdown'].includes(contentType)?'markdown':'source',contentType,text:value,observationId:b.id||m.uuid,nativeEvidence:{providerRevision:null,representation:op==='update'?'reconstructed_text':'observed_text',original:'not_implemented',reason:null}});}else {if(key){artifacts.delete(key);add(F().NATIVE_DOCUMENT_NOTICE,{type:'native_document',kind:'artifact',providerDocumentId:key,title:label(input.title||key),format:'text',text:null,observationId:b.id||m.uuid,nativeEvidence:{providerRevision:null,representation:'metadata_only',original:'not_implemented',reason:'UNSUPPORTED_REVISION'}});}warn('Artifact revision could not be reconstructed unambiguously; preceding revisions retained.');}}
     else if(b.type==='tool_use'){const t=b.display_content?.type==='text'?str(b.display_content.text):'';if(t)add('Tool activity: '+t);else warn('Tool activity has no verified text representation.');}else{
      const owner=toolIndex.get(b.tool_use_id)?.part;
      if(publicationEvidence(owner)&&pairedResult(owner)===b&&(!Array.isArray(b.content)||!b.content.length))continue;
      const items=Array.isArray(b.content)?b.content:[],locals=items.filter(x=>x?.type==='local_resource');
      if(locals.length&&b.is_error!==true){for(const x of locals){if(refs.length>=5000||!localPath(x.file_path)||typeof x.name!=='string'||!x.name.trim()||x.name.length>300){warn('Invalid local resource reference.');continue;}const mime=typeof x.mime_type==='string'&&/^[a-z0-9.+_-]+\/[a-z0-9.+_-]+$/i.test(x.mime_type)?x.mime_type:null;const attachment={key:m.uuid+'_local_'+localAttachments.length,messageId:m.uuid,origin:'generated',name:label(x.name),fileId:null,sizeBytes:null,mimeType:mime,mediaClass:mime?.startsWith('image/')?'image':'file',resourceId:null,relationship:'conversation_local_resource'};localAttachments.push(attachment);refs.push({path:x.file_path,attachment,ambiguous:foreignOutputs.has(x.file_path),verified:!foreignOutputs.has(x.file_path)&&owner?.name==='present_files'&&pairedResult(owner)===b});}
       warnings.add('Local resource references observed; original bytes not verified.');if(items.some(x=>!['local_resource','text'].includes(x?.type)))warn('Unrecognized tool result content.');
      }else if(items.length&&items.every(x=>x?.type==='text'))warnings.add('Text-only tool result omitted; no resource reference observed in that result.');else warn('Tool result omitted: no verified user-visible textual representation.');
     }}}
    else fragment(b,i);
   }
   if(!parts.length&&str(m.text))add(m.text);if(body.some(t=>/https:\/\/claude\.ai\/artifact\//.test(t)))warn('Native Claude document linked; original representation not yet resolved.');flush();
   // Retain incomplete coverage until every occurrence has independent evidence.
   if(Object.hasOwn(m,'files_v2')&&!Array.isArray(m.files_v2))warn('Unverified files_v2 references; resource coverage incomplete.');
   const files=[...messageFiles(m).map(f=>[f,false]),...(Array.isArray(m.attachments)?m.attachments:[]).map(f=>[f,true])];if(files.length){const attachments=files.map(([f,extracted],i)=>{const r=fileResource(f,m,expected,org,extracted);if(r){resources.push(r);if(!r.requestable)warn('Unverified file representation.');}else warn('File reference identity unavailable.');return {key:m.uuid+'_file_'+i,messageId:m.uuid,origin:role==='user'?'uploaded':'generated',name:label(f?.file_name||f?.name),fileId:r?.fileId||null,sizeBytes:r?.size??null,mimeType:r?.mime||null,mediaClass:r?.mime?.startsWith('image/')?'image':'file',resourceId:r?.id||null};});emit(m,role,'',m.uuid+'_files',{attachments});warnings.add('File references; archived representations are tracked in the resource catalog.');}
   if(localAttachments.length)emit(m,role,'',m.uuid+'_local_resources',{attachments:localAttachments});
   if(m.sync_sources?.length)warn('Connected source references are not archived in this Beta.');
   if(!messages.some(x=>x.sourceMessageId===m.uuid)&&!(parts.length&&parts.every(b=>excludedPart(b)||['tool_use','tool_result'].includes(b?.type)&&(['memory_read','memory_write','memory_search','memory_edit'].includes(b.name)||memoryTools.has(b.tool_use_id))))){warn('A message has no verified content representation.','conversation');emit(m,role,'[Content unavailable]',m.uuid);}
  }
  const place=placement(raw,row);if(!place.projectMembershipKnown||!place.archiveStateKnown)warn('Conversation placement metadata not verified.','metadata');const resourceReferencesComplete=completeness.resources;if(resources.length||refs.length)completeness.resources=false;const result={id:expected,title:label(raw.name),source:'https://claude.ai/chat/'+expected,created:raw.created_at,updated:raw.updated_at,...place,branchNode:raw.current_leaf_message_uuid,messages,resources,warnings:[...warnings],completeness,resourceReferencesComplete,excludedCategories:[...excluded],complete:Object.values(completeness).every(Boolean)};localRefs.set(result,refs);return result;
 }
 // Current is an explicitly read-only projection. A missing provider leaf is
 // usable only for a single connected pending chain; it is never archive proof.
 // With an observed leaf, only its unambiguous unfinished continuation may be
 // shown. Completed siblings/descendants cannot choose a different active branch.
 function current(raw,expected,org=null){
  if(!uuid(expected)||raw?.uuid!==expected||raw.is_temporary!==false||!Array.isArray(raw.chat_messages))fail('Conversation identity or eligibility unavailable.');
  const map=new Map(),children=new Map(),roots=[];
  for(const m of raw.chat_messages){
   if(!uuid(m?.uuid)||m.uuid===zero||map.has(m.uuid)||!['human','assistant'].includes(m.sender))fail('Invalid or duplicate current message identity.');
   const p=m.parent_message_uuid;if(p!==null&&p!==zero&&!uuid(p))fail('Invalid parent identity.');
   map.set(m.uuid,m);if(p===null||p===zero)roots.push(m);else{const a=children.get(p)||[];a.push(m);children.set(p,a);}
  }
  const checked=new Set();
  for(const m of map.values()){
   const seen=new Set();let p=m.uuid;
   while(p!==null&&p!==zero&&!checked.has(p)){if(seen.has(p)||!map.has(p))fail('Current branch has a cycle or missing ancestor.');seen.add(p);p=map.get(p).parent_message_uuid;}
   for(const id of seen)checked.add(id);
  }
  const declared=raw.current_leaf_message_uuid;
  if(declared!==undefined&&declared!==null&&declared!==''&&!uuid(declared))fail('Invalid current branch identity.');
  const completed=m=>m?.sender==='assistant'&&!m.truncated&&['end_turn','stop_sequence'].includes(m.stop_reason);
  let leaf=uuid(declared)?map.get(declared):null,pendingBranch=false;
  if(uuid(declared)&&!leaf)fail('Current branch has a missing ancestor.');
  if(!leaf&&map.size){
   if(roots.length!==1||[...children.values()].some(a=>a.length!==1))fail('Pending current branch is ambiguous.');
   leaf=roots[0];while(children.has(leaf.uuid))leaf=children.get(leaf.uuid)[0];
   if(completed(leaf))fail('Completed conversation has no verified active branch.');
   pendingBranch=true;
  }else if(leaf){
   while(children.has(leaf.uuid)){
    const next=children.get(leaf.uuid);
    if(next.length!==1)fail('Pending current continuation is ambiguous.');
    if(completed(next[0]))break;
    if(next[0].sender===leaf.sender)fail('Pending current continuation is ambiguous.');
    leaf=next[0];pendingBranch=true;
   }
  }
  const state=!leaf||leaf.sender==='human'?'pending':completed(leaf)?'complete':'streaming';
  const c=leaf?conversation({...raw,current_leaf_message_uuid:leaf.uuid},expected,org):{
   id:expected,title:label(raw.name),source:'https://claude.ai/chat/'+expected,created:raw.created_at,updated:raw.updated_at,
   ...placement(raw,null),branchNode:null,messages:[],resources:[],warnings:[],
   completeness:{conversation:false,resources:false,metadata:false},excludedCategories:['account_and_project_memory'],complete:false
  };
  if(state!=='complete'){c.completeness.conversation=false;c.complete=false;}
  // The lightweight Current request deliberately does not traverse inventories.
  c.completeness.resources=false;c.complete=false;c.resourceInventoryComplete=false;c.resourceReferencesComplete=false;
  c.current={status:state,readOnly:true,branchSource:pendingBranch?'pending_chain':'provider'};
  c.transient=state!=='complete';return c;
 }
 function observeConversation(raw,expected,workspaceId,org=null,{scope='selected_path'}={}){
  const O=root.CAEConversationObservation||(typeof require==='function'?require('../../lib/conversation-observation.js'):null);
  if(!uuid(expected)||raw?.uuid!==expected||raw.is_temporary!==false||!Array.isArray(raw.chat_messages)||!uuid(raw.current_leaf_message_uuid))fail('Conversation identity or active branch unavailable.');
  const topology=raw.chat_messages.map(m=>({id:uuid(m?.uuid)&&m.uuid!==zero?m.uuid:null,parentId:m?.parent_message_uuid===zero?null:m?.parent_message_uuid}));
  const map=new Map(raw.chat_messages.map(m=>[m.uuid,m]));
  return O.capture({identity:{providerId:'claude',workspaceId,kind:O.KIND,artifactId:expected,namespace:null},topology,active:raw.current_leaf_message_uuid,scope,decode:(leaf,ids)=>{
    const c=conversation({...raw,current_leaf_message_uuid:leaf},expected,org);
    if(map.get(leaf)?.sender!=='assistant'){c.completeness.conversation=false;c.complete=false;}
    return c;
   }});
 }
 function observeSelected(raw,chat,expected,workspaceId,purpose){
  const O=root.CAEConversationObservation||(typeof require==='function'?require('../../lib/conversation-observation.js'):null);
  if(raw?.uuid!==expected||raw.is_temporary!==false||!Array.isArray(raw.chat_messages))fail('Conversation identity or eligibility unavailable.');
  const activeEvidence=chat.branchNode===null?'empty_pending':chat.current?.branchSource==='pending_chain'?'pending_chain':'provider';
  if(purpose!=='current'&&chat.branchNode!==raw.current_leaf_message_uuid)fail('Active branch changed.');
  const topology=raw.chat_messages.map(m=>({id:uuid(m?.uuid)&&m.uuid!==zero?m.uuid:null,parentId:m?.parent_message_uuid===zero?null:m?.parent_message_uuid}));
  const ids=chat.branchNode===null?[]:O.selectPaths(topology,chat.branchNode,'selected_path').paths[0].nodes;
  const map=new Map(raw.chat_messages.map(m=>[m.uuid,m]));
  const leaf=map.get(chat.branchNode);if(leaf?.sender!=='assistant'||leaf?.truncated||!['end_turn','stop_sequence'].includes(leaf?.stop_reason)){chat.completeness.conversation=false;chat.complete=false;}
  return O.captureSelected({identity:{providerId:'claude',workspaceId,kind:O.KIND,artifactId:expected,namespace:null},chat,sourceIds:ids,purpose,activeEvidence});
 }
 root.CAEClaudeNormalize={uuid,scope,conversation,current,observeConversation,observeSelected,label,membership,placement,media,fileResource,correlateLocalResources,correlateUploads};
 if(typeof module!=='undefined')module.exports=root.CAEClaudeNormalize;
})(globalThis);
