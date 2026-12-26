/* Authorized same-origin GETs only. Never request Memory, read credentials, or relay raw account responses. */
(function(root){'use strict';
 const N=root.CAEClaudeNormalize,uuid=N.uuid,fail=(msg,code='WORKSPACE_UNVERIFIED')=>{throw Object.assign(Error(msg),{code});};
 const diagnostics=root.CAEProviderDiagnostics?.forProvider('claude'),pathFor=(org,tail='')=>'/api/organizations/'+org+tail;
 // Stop all requests in this tab while scope of the server restriction is
 // unknown. The worker receives the original HTTP class and remaining delay.
 let cooldownUntil=0,cooldownStatus=null;
 const transient=status=>[429,502,503,504].includes(status);
 const propagate=e=>e.code==='API_COOLDOWN'||e.httpStatus===401||transient(e.httpStatus);
 function checkCooldown(){
  if(cooldownUntil>Date.now())throw Object.assign(Error('Claude API cooldown in progress.'),{code:'API_COOLDOWN',httpStatus:cooldownStatus,retryAfterMs:cooldownUntil-Date.now()});
 }
 function httpError(response){
  const error=Object.assign(Error('Claude API HTTP '+response.status),{httpStatus:response.status});
  if(transient(response.status)){
   const now=Date.now(),raw=response.headers.get('retry-after'),value=typeof raw==='string'?raw.trim():'';
   const delay=/^\d+$/.test(value)?Number(value)*1000:value?Date.parse(value)-now:NaN;
   const fallback=response.status===429?60000:5000,next=now+Math.max(fallback,Number.isFinite(delay)?delay:0);
   if(next>=cooldownUntil){cooldownUntil=next;cooldownStatus=response.status;}
   Object.assign(error,{code:'API_COOLDOWN',retryAfterMs:cooldownUntil-now});
  }
  return error;
 }
 const frameHeaders=Object.freeze({'X-Frame-CP':'go','X-Frame-Platform':'web','X-Frame-Surface':'chat'});
 function completeBody(res){
  if(res.status===206||res.headers.has?.('content-range')||/^bytes /i.test(res.headers.get('content-range')||''))fail('Partial response withheld.','INVALID_RESPONSE');
 }
 const request=path=>fetch(path,{credentials:'include',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000),headers:{Accept:'application/json',...(path.startsWith('/api/frame/')?frameHeaders:{})}});
 async function get(path){checkCooldown();const response=await (diagnostics?diagnostics.http(path,()=>request(path)):request(path));if(!response.ok)throw httpError(response);completeBody(response);if(!(response.headers.get('content-type')||'').includes('json'))fail('Claude returned non-JSON data.','INVALID_RESPONSE');return response.json();}
 function activeOrg(){
  const cookie=(document.cookie.match(/(?:^|;\s*)lastActiveOrg=([^;]*)/)||[])[1];let hint='';try{hint=decodeURIComponent(cookie||'');}catch{}
  const observed=performance.getEntriesByType('resource').map(e=>{try{const u=new URL(e.name);return u.origin===location.origin&&/^\/edge-api\/bootstrap\/[^/]+\/app_start$/.test(u.pathname)?u.pathname.split('/')[3]:null;}catch{return null;}}).filter(uuid).at(-1);
  if(uuid(hint)&&observed&&hint!==observed)fail('Claude organization is changing; retry after navigation.');return uuid(hint)?hint:observed||'';
 }
 async function status(){try{const org=activeOrg();if(!uuid(org))fail('Active Claude organization not verified. Open a signed-in Claude tab.');let account;
  try{account=await get('/api/account?parts=identity');}catch(e){if(![404,405].includes(e.httpStatus))throw e;}
  // Identity-only endpoint was observed in authenticated UAT. Retain known bootstrap fallback for older sessions.
  if(!account||!uuid(account.uuid)||!Array.isArray(account.memberships)){const boot=await get('/edge-api/bootstrap/'+org+'/app_start?statsig_hashing_algorithm=djb2&growthbook_format=sdk&cache_bust=1&include_system_prompts=false');account=boot?.account;}
  const s=N.scope(account,org);if(!s||activeOrg()!==org)fail('Claude account / organization is not verified.');diagnostics?.bind(s.accountId);const id=/^\/chat\/([a-f0-9-]{36})(?:\/|$)/i.exec(location.pathname)?.[1];return {...s,currentId:uuid(id)?id:'',title:document.title.replace(/\s*[-–|]\s*Claude\s*$/i,'')};
 }catch(e){diagnostics?.bind(null);throw e;}}
 async function checked(expected,fn,validate=null){const s=await status();if(expected!==s.accountId)fail('Claude workspace changed.','WORKSPACE_CHANGED');validate?.(s);const data=await fn(s);const after=await status();if(after.accountId!==s.accountId)fail('Claude workspace changed.','WORKSPACE_CHANGED');validate?.(after);return data;}
 const projectDetail=(base,id)=>get(base+'/projects/'+id+'?include_has_sync_sources=true&include_counts=false');
 const detailPath=(base,id)=>base+'/chat_conversations/'+id+'?tree=True&rendering_mode=messages&render_all_tools=true&include_inline_comparison=true&renders_source_card=true&consistency=strong&return_dangling_human_message=true';
 async function listEvidence(base,raw){const m=N.membership(raw);if(m.known&&typeof raw.is_archived==='boolean')return null;const states=typeof raw.is_archived==='boolean'?[raw.is_archived]:[false,true];let matches=[];for(const state of states){const rows=await pages(chatPath(base,state),'chat');matches.push(...rows.filter(r=>r.uuid===raw.uuid&&r.is_archived===state&&r.is_temporary===false));}return matches.length===1?matches[0]:null;}
 async function wiggle(base,id){const j=await get(base+'/conversations/'+id+'/wiggle/list-files?prefix=');if(j?.success!==true||!Array.isArray(j.files_metadata)||j.files_metadata.length>5000)fail('Conversation files unavailable.','INCOMPLETE_INVENTORY');const groups=new Map();for(const x of j.files_metadata){const path=x.path;if(typeof path!=='string'||path.length>500||!path.startsWith('/mnt/user-data/')||/[\\\x00-\x1f]/.test(path)||path.split('/').some(v=>v==='..'||v==='.'))continue;const m=/^\/mnt\/user-data\/outputs\/artifacts\/([^/]+)\//.exec(path),group=m?m[0]:path;let a=groups.get(group);if(!a){a={id:'wiggle:'+id+':'+await digest(group),name:N.label(m?'Artifact '+m[1]:path.split('/').at(-1)),kind:m?'Artifact components':'Conversation file',origin:m?'generated':'unknown',representation:'metadata_only',requestable:false,placements:[{chatId:id}],components:[]};groups.set(group,a);}a.components.push({path,size:nonnegative(x.size),mime:typeof x.content_type==='string'?x.content_type:null});}return [...groups.values()].map(a=>({...a,componentCount:a.components.length,
  // A standalone component has an observed media type. Do not assign that
  // type to a multi-file artifact or infer a downloadable original.
  ...(a.kind==='Conversation file'&&a.components.length===1&&a.components[0].mime?{mime:a.components[0].mime}:{}),
  size:a.components.every(f=>f.size!==null)?a.components.reduce((n,f)=>n+f.size,0):null}));}
 async function digest(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');}
 async function getChat(item,expected,purpose=null){if(!uuid(item?.id))fail('Invalid conversation ID.');return checked(expected,async s=>{const base=pathFor(s.organizationId),raw=await get(detailPath(base,item.id));if(raw?.uuid!==item.id||raw.is_temporary!==false)fail('Conversation identity changed.','INVALID_RESPONSE');let row=null;try{row=await listEvidence(base,raw);}catch(e){if(propagate(e))throw e;}const c=N.conversation(raw,item.id,s.organizationId,row);
  if(c.projectId){try{const p=await projectDetail(base,c.projectId);if(p?.uuid!==c.projectId)fail('Project identity changed.','INVALID_RESPONSE');c.projectName=N.label(p.name);}catch(e){if(propagate(e))throw e;c.projectName='N/A';c.warnings.push('Project name unavailable; project ID retained.');c.completeness.metadata=false;c.complete=false;}}
  try{const rows=await wiggle(base,item.id);N.correlateLocalResources(c,rows);c.resources.push(...N.correlateUploads(raw,c,rows));const missingUploads=!rows.length&&c.resources.some(r=>r.origin==='uploaded'&&r.id.startsWith('file:'));
   c.resourceInventoryComplete=!missingUploads;
   if(missingUploads)c.warnings.push('Empty file catalog despite observed uploads. File inventory remains incomplete.');
  }catch(e){if(propagate(e))throw e;c.resourceInventoryComplete=false;c.resourceReferencesComplete=false;c.completeness.resources=false;c.warnings.push('Conversation file catalog unavailable.');}if(c.resources.length)c.completeness.resources=false;c.complete=Object.values(c.completeness).every(Boolean);if(purpose==='download'||purpose==='archive'){for(const r of c.resources)if(r.observedOutput&&r.placements.filter(p=>p.messageId).length===1){
   r.representation='observed_output';r.requestable=true;r.leaf=c.branchNode;r.updated=c.updated;
   r.placements=r.placements.filter(p=>p.messageId);
  }
  if(purpose==='archive')c.normalizerVersion=root.ChatArchiveProviders?.get('claude')?.dialogueCaptureRevision;if(item.updated!=null)root.ChatArchiveProviderContracts.assertFreshRevision(c,item.updated);return N.observeSelected(raw,c,item.id,expected,purpose);}return c;});}
 async function readCurrent(item,expected){
  if(!uuid(item?.id))fail('Invalid conversation ID.');
  return checked(expected,async s=>N.current(await get(detailPath(pathFor(s.organizationId),item.id)),item.id,s.organizationId),
   s=>{if(s.currentId!==item.id)fail('Current conversation changed.','WORKSPACE_CHANGED');});
 }
 async function observeConversation(item,expected,options={}){
  const scope=options.scope??'selected_path',purpose=options.purpose??'graph';if(!uuid(item?.id)||!['selected_path','observed_graph'].includes(scope)||!['graph','current','download','archive'].includes(purpose)||purpose!=='graph'&&scope!=='selected_path')fail('Invalid observation request.','OBSERVATION_SCOPE');
  if(purpose==='download'||purpose==='archive'){
   if(options.requireCurrent===true&&((await status()).currentId!==item.id))fail('Current conversation changed.','WORKSPACE_CHANGED');
   const result=await getChat(item,expected,purpose);
   if(options.requireCurrent===true){const s=await status();if(s.currentId!==item.id||s.accountId!==expected)fail('Current conversation changed.','WORKSPACE_CHANGED');}
   return result;
  }
  return checked(expected,async s=>{const raw=await get(detailPath(pathFor(s.organizationId),item.id));if(item.updated!=null)root.ChatArchiveProviderContracts.assertFreshRevision({updated:raw?.updated_at},item.updated);return purpose==='current'?N.observeSelected(raw,N.current(raw,item.id,s.organizationId),item.id,expected,purpose):N.observeConversation(raw,item.id,expected,s.organizationId,{scope});},
   s=>{if((options.requireCurrent===true||purpose==='current')&&s.currentId!==item.id)fail('Current conversation changed.','WORKSPACE_CHANGED');});
 }
 async function pages(path,kind){let offset=0;const rows=[],ids=new Set();for(let i=0;i<100;i++){const j=await get(path+(path.includes('?')?'&':'?')+'limit=30&offset='+offset),more=kind==='chat'?j?.has_more:j?.pagination?.has_more;if(!Array.isArray(j?.data)||typeof more!=='boolean')fail('Inventory pagination shape changed.','INCOMPLETE_INVENTORY');for(const row of j.data){if(!uuid(row.uuid)||ids.has(row.uuid))fail('Repeated or invalid inventory ID.','INCOMPLETE_INVENTORY');ids.add(row.uuid);rows.push(row);}if(!more)return rows;if(!j.data.length)fail('Pagination returned an empty nonterminal page.','INCOMPLETE_INVENTORY');offset+=j.data.length;}fail('Inventory page bound reached.','INCOMPLETE_INVENTORY');}
 const activeProjects=base=>pages(base+'/projects_v2?order_by=latest_activity&is_archived=false&include_has_archived=true','project');
 const chatPath=(base,archived)=>base+'/chat_conversations_v2?archived='+archived+'&light_settings=true&short_summaries=true&consistency=eventual';
 async function listAll(_progress,expected){return checked(expected,async s=>{const base=pathFor(s.organizationId),rows=await pages(chatPath(base,false),'chat'),projects=await activeProjects(base),map=new Map(),warnings=[],coverage={activeChats:true,ownedActiveProjects:true,archivedChats:null,sharedProjects:null,archivedProjects:null};
  const add=(r,p)=>{if(r.is_temporary!==false)return;const evidence=N.membership(r),projectId=p?.uuid||evidence.id||'',prior=map.get(r.uuid);if(prior&&prior.projectMembershipKnown&&prior.projectId!==projectId&&(p||evidence.known)){warnings.push('Conflicting project membership; prior verified association retained.');coverage.ownedActiveProjects=false;return;}const actualProject=uuid(projectId)?projectId:prior?.projectId||'';map.set(r.uuid,{id:r.uuid,title:N.label(r.name),created:r.created_at??prior?.created??null,updated:r.updated_at,projectId:actualProject,projectMembershipKnown:!!p||evidence.known||prior?.projectMembershipKnown===true,project:N.label(p?.name||r.project?.name||prior?.project),archived:typeof r.is_archived==='boolean'?r.is_archived:prior?.archived??null});};
  if(rows.some(r=>r.is_archived===true))fail('Active chat query returned archived rows.','INCOMPLETE_INVENTORY');rows.forEach(r=>add(r));
  // Symmetric archive filter is a candidate until live UAT. Never count a contradictory response as coverage.
  try{const archived=await pages(chatPath(base,true),'chat');if(archived.some(r=>r.is_archived!==true||map.has(r.uuid)))fail('Archive filter not verified.','INCOMPLETE_INVENTORY');archived.forEach(r=>add(r));coverage.archivedChats=true;}catch(e){if(propagate(e))throw e;warnings.push('Archived chat query unavailable or unverified.');coverage.archivedChats=false;}
  for(const p of projects){try{for(const r of await pages(base+'/projects/'+p.uuid+'/conversations_v2','project'))add(r,p);}catch(e){if(propagate(e))throw e;coverage.ownedActiveProjects=false;warnings.push('One or more project inventories unavailable.');}}
  // Compare coverage only. Do not enroll archived or Harmony-only rows.
  try{
   const archived=await pages(base+'/projects_v2?is_archived=true','project');
   const ids=new Set(projects.map(p=>p.uuid));
   if(archived.some(p=>ids.has(p.uuid)||p.is_archived===false))fail('Archived query overlap.','INCOMPLETE_INVENTORY');
   coverage.archivedProjectCount=archived.length;
  }catch(e){if(propagate(e))throw e;warnings.push('Archived project inventory unverified.');}
  try{
   const harmony=await get(base+'/projects?include_harmony_projects=true&limit=100&creator_filter=is_creator&order_by=latest_activity');
   const comparison=Array.isArray(harmony)?harmony:harmony?.data;
   if(!Array.isArray(comparison)||comparison.some(p=>!uuid(p.uuid)))fail('Invalid comparison.','INCOMPLETE_INVENTORY');
   const known=new Set(projects.map(p=>p.uuid));
   coverage.harmonyOnlyFirstPage=new Set(comparison.filter(p=>!known.has(p.uuid)).map(p=>p.uuid)).size;
   if(coverage.harmonyOnlyFirstPage)warnings.push('Additional project references require review.');
  }catch(e){if(propagate(e))throw e;warnings.push('Classic project comparison unavailable.');}
  warnings.push('Shared and archived project inventory N/A; no deletion inference.');return {items:[...map.values()],projects:projects.map(p=>({id:p.uuid,name:N.label(p.name)})),complete:false,coverage,warnings:[...new Set(warnings)]};});}
 async function snapshot(expected){return checked(expected,async s=>{const base=pathFor(s.organizationId),projects=await activeProjects(base),items=[],warnings=[];let plan=s.plan;try{const org=await get(base);if(org?.uuid!==s.organizationId)fail('Organization identity changed.','WORKSPACE_CHANGED');plan=N.label(org.plan_display_name||org.plan_display_label||org.analytics_subscription_plan||plan);}catch(e){if(e.code==='WORKSPACE_CHANGED'||propagate(e))throw e;warnings.push('Organization plan unavailable.');}
  for(const p of projects){try{const d=await projectDetail(base,p.uuid);if(d?.uuid!==p.uuid)fail('Project identity changed.','INVALID_RESPONSE');items.push({id:p.uuid,name:N.label(d.name||p.name),instructions:typeof d.prompt_template==='string'?d.prompt_template:null,description:typeof d.description==='string'?d.description:null});}catch(e){if(propagate(e))throw e;items.push({id:p.uuid,name:N.label(p.name),instructions:null});warnings.push('One or more project instructions unavailable.');}}
  const personalization={};
  try{
   const profile=await get('/api/account_profile');
   for(const [key,limit] of [['conversation_preferences',131072],['work_function',512],['locale',128]]){
    const value=profile?.[key];
    if(typeof value==='string'&&value.length<=limit)personalization[key]=value;
   }
   if(!Object.hasOwn(personalization,'conversation_preferences'))warnings.push('Personal instructions unavailable.');
  }catch(e){if(propagate(e))throw e;warnings.push('Personal profile unavailable.');}
  let skills=[],skillsCoverage='unavailable';try{const result=await get(base+'/skills/list-skills');if(!Array.isArray(result?.skills)||result.skills.length>2000)fail('Skill inventory unavailable.','INCOMPLETE_INVENTORY');skills=result.skills.filter(x=>typeof x?.id==='string'&&/^[A-Za-z0-9_-]{1,180}$/.test(x.id)).map(x=>({id:x.id,name:N.label(x.display_name||x.name),creatorType:N.label(x.creator_type),enabled:typeof x.enabled==='boolean'?x.enabled:null,userInvocable:typeof x.user_invocable==='boolean'?x.user_invocable:null,updated:typeof x.updated_at==='string'?x.updated_at:null}));skillsCoverage=skills.length===result.skills.length?'observed_inventory':'partial';}catch(e){if(propagate(e))throw e;warnings.push('Skill inventory unavailable.');}return {account:[['User',s.userName],['Workspace',s.display],['Organization ID',s.organizationId],['Plan',plan],['Role',s.role],['Seat tier',s.seatTier]],projects:items,skills,personalization,coverage:{account:'partial',workspace:'partial',projects:'owned_active_only',personalization:Object.hasOwn(personalization,'conversation_preferences')?'observed_fields':'unavailable',schedules:'unavailable',skills:skillsCoverage,styles:'unavailable',connectedSources:'unavailable'},complete:false,warnings:[...new Set(warnings)]};});}
 const nonnegative=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 function projectFile(d,p,org){
  const fid=d.file_uuid??d.uuid;
  if(!uuid(fid)||d.file_uuid&&d.uuid&&d.uuid!==fid||d.project_uuid&&d.project_uuid!==p.uuid)
   fail('Project file identity changed.','INVALID_RESPONSE');
  const r=N.fileResource({...d,file_uuid:fid},{sender:'human'},null,org);
  return {...r,id:'project-file:'+fid,kind:'File',projectId:p.uuid,project:N.label(p.name),placements:[{projectId:p.uuid}]};
 }
 async function inventory(expected){return checked(expected,async s=>{const base=pathFor(s.organizationId),projects=await activeProjects(base),items=[],warnings=[];for(const p of projects){for(const [suffix,kind] of [['/docs?compact=true','Project document'],['/files','File']]){try{const list=await get(base+'/projects/'+p.uuid+suffix);if(!Array.isArray(list))fail('Project source inventory shape changed.','INCOMPLETE_INVENTORY');for(const d of list){if(kind==='File'){items.push(projectFile(d,p,s.organizationId));continue;}if(!uuid(d.uuid)||(d.project_uuid&&d.project_uuid!==p.uuid))fail('Invalid source identity.','INCOMPLETE_INVENTORY');items.push({id:(kind==='Project document'?'project-doc:':'project-file:')+d.uuid,fileId:d.uuid,name:N.label(d.file_name||d.name),kind,projectId:p.uuid,project:N.label(p.name),size:nonnegative(d.file_size_bytes),contentLength:nonnegative(d.content_length),estimatedTokens:nonnegative(d.estimated_token_count),origin:'uploaded',representation:kind==='Project document'?'extracted_text':'metadata_only',requestable:kind==='Project document',placements:[{projectId:p.uuid}]});}}catch(e){if(propagate(e))throw e;warnings.push('One or more project source inventories incomplete.');}}}const coverage={projectSources:'active',messageAttachments:'requires_chat_traversal',conversationFiles:'requires_chat_traversal',nativeArtifacts:'unavailable',legacyArtifacts:'unavailable'};
  try{const j=await get('/api/frame/artifacts?rel=all&limit=100&org='+s.organizationId);if(!Array.isArray(j?.artifacts))fail('Artifact inventory unavailable.','INCOMPLETE_INVENTORY');for(const a of j.artifacts){if(!uuid(a.id))continue;items.push({id:'native:'+a.id,fileId:a.id,name:N.label(a.title),kind:'Native '+N.label(a.type_title||a.kind),origin:'generated',representation:'metadata_only',requestable:false,created:a.created_at,updated:a.updated_at});}coverage.nativeArtifacts='first_page';}catch(e){if(propagate(e))throw e;warnings.push('Native artifact catalog unavailable.');}
  try{const j=await get(base+'/user_artifacts?limit=100&offset=0&include_latest_published_artifact_uuid=true');if(!Array.isArray(j?.artifacts))fail('Legacy artifact inventory unavailable.','INCOMPLETE_INVENTORY');for(const a of j.artifacts){const aid=a.uuid||a.id;if(uuid(aid))items.push({id:'legacy:'+aid,fileId:aid,name:N.label(a.title||a.name),kind:'Legacy Artifact',origin:'generated',representation:'metadata_only',requestable:false});}coverage.legacyArtifacts=j.next_cursor?'first_page':'observed_page';}catch(e){if(propagate(e))throw e;warnings.push('Legacy artifact catalog unavailable.');}
  warnings.push('Partial inventory: project sources, artifact catalogs and discovered chat files.');return {items,complete:false,coverage,warnings:[...new Set(warnings)]};});}
 const CAP=8*1024*1024;
 function encode(bytes){let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s);}
 function verifyMedia(data,mime){
  const has=(...sig)=>sig.every((v,i)=>data[i]===v);
  const png=has(137,80,78,71,13,10,26,10),pdf=has(37,80,68,70,45);
  if((mime==='image/png')!==png||(mime==='application/pdf')!==pdf)fail('Original signature mismatch.','INVALID_RESPONSE');
    if(mime==='application/zip'||mime?.startsWith('application/vnd.openxmlformats-')){
   if(!has(80,75,3,4)&&!has(80,75,5,6))fail('Invalid archive signature.','INVALID_RESPONSE');
  }
  if(mime?.startsWith('text/')||mime==='application/json'){
   let body;try{body=new TextDecoder('utf-8',{fatal:true}).decode(data);}catch{fail('Invalid UTF-8 resource.','INVALID_RESPONSE');}
   if(mime==='application/json'){try{JSON.parse(body);}catch{fail('Invalid JSON.','INVALID_RESPONSE');}}
   if(body.includes('\x00')||/^\s*(?:<!doctype html|<html[ >])/i.test(body)||mime==='text/csv'&&body&&!/[,;\t]/.test(body))
    fail('Conflicting text format.','INVALID_RESPONSE');
  }
 }
 async function binary(path,size,mime){checkCooldown();if(size===null||size>CAP)fail('Original exceeds the bounded transfer limit or size is unknown.','RESOURCE_LIMIT');const request=()=>fetch(path,{credentials:'include',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});const res=await (diagnostics?diagnostics.http(path,request):request());if(!res.ok)throw httpError(res);completeBody(res);const ct=(res.headers.get('content-type')||'').split(';')[0].toLowerCase(),declared=Number(res.headers.get('content-length'));if(!res.headers.has('content-encoding')&&res.headers.has('content-length')&&declared!==size)fail('Original size mismatch.','INVALID_RESPONSE');if(ct&&ct!==mime&&ct!=='application/octet-stream'&&ct!=='x-unknown')fail('Original media type mismatch.','INVALID_RESPONSE');const reader=res.body.getReader(),data=new Uint8Array(size);let n=0;try{while(true){const {done,value}=await reader.read();if(done)break;if(n+value.length>size)fail('Original exceeded declared size.','INVALID_RESPONSE');data.set(value,n);n+=value.length;}}finally{await reader.cancel().catch(()=>{});}if(n!==size)fail('Original size mismatch.','INVALID_RESPONSE');verifyMedia(data,mime);if(mime==='image/jpeg'&&!(data[0]===255&&data[1]===216&&data[2]===255)||mime==='image/png'&&!(data[0]===137&&data[1]===80&&data[2]===78&&data[3]===71)||mime==='image/gif'&&String.fromCharCode(...data.subarray(0,3))!=='GIF'||mime==='image/webp'&&String.fromCharCode(...data.subarray(8,12))!=='WEBP')fail('Original signature mismatch.','INVALID_RESPONSE');return data;}
 // Versioned HTML is inert archive data. Never forward the temporary
 // credential, response URLs, or historical viewer state to the worker.
 async function frameCopy(item,s,c,place){
  const id=item.fileId,version=item.version;
  if(!uuid(id)||typeof version!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(version)||
     !c.messages.some(m=>m.sourceMessageId===place.messageId&&m.structuredBlocks?.some(x=>x.type==='native_document'&&x.providerDocumentId===id&&x.nativeEvidence?.providerRevision===version&&x.observationId===item.observationId)))
    fail('Publication changed.','ATTACHMENT_CHANGED');
  checkCooldown();
  // Only look up history for the explicitly selected, revalidated
  // publication. An absent history route cannot authorize a latest fallback.
  let history;
  try{history=(await get('/api/frame/'+id+'?org='+s.organizationId)).history;}
  catch(e){if(![404,405].includes(e.httpStatus))throw e;}
  if(history!=null&&(!Array.isArray(history)||history.length>4096||
    history.filter(h=>(h?.ver??h)===version).length!==1))
   fail('Publication not uniquely identified in history.','ATTACHMENT_CHANGED');
  checkCooldown();
  const response=await fetch('/api/frame/'+id+'?org='+s.organizationId+'&ver='+encodeURIComponent(version),
   {credentials:'include',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000),headers:frameHeaders});
  if(!response.ok)throw httpError(response);
  completeBody(response);
  const info=await response.json();

  if(info.ver!==version||typeof info.assetToken!=='string'||!info.assetToken||info.assetToken.length>16384)
   fail('Exact Frame version unavailable.','ATTACHMENT_CHANGED');
  let source;
  try{source=await fetch('https://'+id+'.frame.claudeusercontent.com/_f/'+version+'/_src/index.html?__frame_t='+encodeURIComponent(info.assetToken),
   {mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});}
  catch{fail('Compiled Frame unavailable.','RESOURCE_UNAVAILABLE');}
  if(!source.ok)throw httpError(source);completeBody(source);
  if(!/^text\/html(?:;|$)/i.test(source.headers.get('content-type')||''))fail('Unexpected Frame format.','INVALID_RESPONSE');
  const reader=source.body.getReader(),bytes=new Uint8Array(CAP);let count=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;
   if(count+value.length>CAP)fail('Frame exceeds bounded transfer limit.','RESOURCE_LIMIT');
   bytes.set(value,count);count+=value.length;
  }}finally{await reader.cancel().catch(()=>{});}
  if(!count)fail('Empty Frame.','INVALID_RESPONSE');
  return bytes.slice(0,count);
 }
 async function lateRead(item,s,base){
  const place=item.placements?.[0];
  if(!uuid(place?.chatId)||!uuid(place.messageId)||item.representation==='compiled_html'&&s.currentId!==place.chatId)fail('Conversation changed.','ATTACHMENT_CHANGED');
  const raw=await get(detailPath(base,place.chatId)),c=N.conversation(raw,place.chatId,s.organizationId);
  if(raw.is_temporary!==false||raw.uuid!==place.chatId||c.branchNode!==item.leaf||!item.updated||Date.parse(c.updated)!==Date.parse(item.updated))
   fail('Saved branch or revision changed.','ATTACHMENT_CHANGED');
  let data,mime;
  if(item.representation==='compiled_html'){
   data=await frameCopy(item,s,c,place);mime='text/html';
  }else{
   const rows=await wiggle(base,c.id);N.correlateLocalResources(c,rows);
   const match=rows.find(x=>x.id===item.id&&x.observedOutput),path=match?.components?.[0]?.path;
   if(item.occurrence){
    const o=item.occurrence;
    if(o.conversationId!==place.chatId||o.messageId!==place.messageId||o.resourceId!==item.id)fail('Output occurrence changed.','ATTACHMENT_CHANGED');
    root.ChatArchiveProviderContracts.verifyResourceOccurrence(c,o,o);
   }
   if(!match||!path||match.components.length!==1||item.components&&path!==item.components[0]?.path||match.size!==item.size||match.mime!==item.mime||
      match.placements.filter(x=>x.messageId).length!==1||!match.placements.some(x=>x.messageId===place.messageId))
    fail('Output placement changed.','ATTACHMENT_CHANGED');
   mime=match.mime;data=await binary(base+'/conversations/'+c.id+'/wiggle/download-file?path='+encodeURIComponent(path),match.size,mime);
  }
  return {id:item.id,representation:item.representation,mime,bytes:data.length,base64:encode(data),
   ...(item.representation==='compiled_html'?{fileId:item.fileId,version:item.version,observationId:item.observationId}:{})};
 }
 async function resourceRead(item,expected){return checked(expected,async s=>{const base=pathFor(s.organizationId),fid=item?.fileId;if(['compiled_html','observed_output'].includes(item?.representation))return lateRead(item,s,base);if(!uuid(fid))fail('Invalid file identity.','INVALID_RESPONSE');let bytes,mime,representation;
  if(item.id==='file:'+fid||item.id==='attachment-text:'+fid){const place=item.placements?.find(x=>uuid(x.chatId)&&uuid(x.messageId)&&(!item.occurrence||x.chatId===item.occurrence.conversationId&&x.messageId===item.occurrence.messageId));if(!place)fail('Attachment placement unavailable.','INVALID_RESPONSE');const raw=await get(detailPath(base,place.chatId));if(raw?.uuid!==place.chatId||raw.is_temporary!==false)fail('Conversation identity changed.','INVALID_RESPONSE');const c=N.conversation(raw,place.chatId,s.organizationId);
  if(item.id==='file:'+fid&&item.representation==='original'&&c.resources.some(r=>r.id===item.id&&!r.requestable)){
   const rows=await wiggle(base,place.chatId);N.correlateLocalResources(c,rows);N.correlateUploads(raw,c,rows);
  }
  const match=c.resources.find(r=>r.id===item.id&&r.placements.some(p=>p.messageId===place.messageId));if(item.occurrence){const o=item.occurrence;if(o.conversationId!==place.chatId||o.messageId!==place.messageId||o.resourceId!==item.id||o.fileId!==fid)fail('Resource occurrence differs.','ATTACHMENT_CHANGED');root.ChatArchiveProviderContracts.verifyResourceOccurrence(c,o,o);}if(!match?.requestable||match.representation!==item.representation)fail('Resource no longer verified.','INVALID_RESPONSE');if(match.representation==='original'){if(item.size!==match.size||item.mime!==match.mime||item.components&&item.components[0]?.path!==match.components?.[0]?.path)fail('Resource metadata changed.','INVALID_RESPONSE');const upload=match.components?.[0]?.path;
   const parent=raw.chat_messages.find(m=>m.uuid===place.messageId);
   const fromV2=!parent?.files?.some(f=>f.file_uuid===fid)&&Array.isArray(parent?.files_v2)&&parent.files_v2.some(f=>f?.file_uuid===fid&&f.path===upload);
   const endpoint=fromV2&&upload?.startsWith('/mnt/user-data/uploads/')?base+'/conversations/'+place.chatId+'/wiggle/download-file?path='+encodeURIComponent(upload):base+'/files/'+fid+'/contents';
   bytes=await binary(endpoint,match.size,match.mime);mime=match.mime;representation='original';}else{const f=raw.chat_messages.find(m=>m.uuid===place.messageId)?.attachments?.find(a=>a.id===fid);if(typeof f?.extracted_content!=='string'||(!f.extracted_content.length&&f.file_size!==0))fail('Extracted text unavailable.','INVALID_RESPONSE');bytes=new TextEncoder().encode(f.extracted_content);mime='text/plain';representation='extracted_text';}}
  else if(item.id==='project-file:'+fid&&uuid(item.projectId)){
   const pid=item.projectId;
   const list=await get(base+'/projects/'+pid+'/files');
   const matches=Array.isArray(list)?list.filter(d=>(d.file_uuid??d.uuid)===fid):[];
   const r=matches.length===1&&projectFile(matches[0],{uuid:pid},s.organizationId);
   if(!r.requestable||r.size!==item.size||r.mime!==item.mime||item.representation!=='original'||!item.placements?.some(p=>p.projectId===pid))
    fail('Project source changed.','ATTACHMENT_CHANGED');
   bytes=await binary(base+'/files/'+fid+'/contents',r.size,r.mime);mime=r.mime;representation='original';
  }
  else if(item.id==='project-doc:'+fid&&uuid(item.projectId)){const rows=await get(base+'/projects/'+item.projectId+'/docs?compact=false');const f=Array.isArray(rows)?rows.find(x=>x.uuid===fid&&x.project_uuid===item.projectId):null;if(!f||typeof f.content!=='string'||(!f.content.length&&f.content_length!==0))fail('Project document content unavailable.','INVALID_RESPONSE');bytes=new TextEncoder().encode(f.content);mime='text/plain';representation='extracted_text';}
  else fail('Original representation unsupported.','INVALID_RESPONSE');if(bytes.length>CAP)fail('Resource exceeds bounded transfer limit.','RESOURCE_LIMIT');return {id:item.id,representation,mime,bytes:bytes.length,base64:encode(bytes)};});}
 root.CAEProviderReadApi={status,getChat,readCurrent,observeConversation,listAll,getWorkspaceSnapshot:snapshot,libraryInventory:inventory,resourceRead};
})(globalThis);
