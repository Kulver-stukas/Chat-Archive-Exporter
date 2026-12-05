/* Independent decoder of observed Claude web response shapes. Never persist raw payloads. */
(function(root){'use strict';
 const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
 const zero='00000000-0000-4000-8000-000000000000',str=x=>typeof x==='string'?x:'',label=x=>str(x).replace(/[\r\n]+/g,' ').slice(0,300)||'N/A';
 const fail=msg=>{throw Object.assign(Error(msg),{code:'INCOMPLETE_CONTENT'});};
 function scope(account,org){
  if(!uuid(account?.uuid)||account.is_verified!==true||account.is_anonymous===true||!uuid(org))return null;
  const matches=(Array.isArray(account.memberships)?account.memberships:[]).filter(m=>m?.organization?.uuid===org);
  if(matches.length!==1)return null;
  const m=matches[0],o=m.organization;
  return {providerId:'claude',observed:true,accountId:account.uuid+'_'+org,organizationId:org,userId:account.uuid,userName:label(account.display_name||account.full_name),display:label(o.display_name||o.name),plan:label(o.plan_display_name||o.plan_display_label),role:label(m.role),seatTier:label(m.seat_tier)};
 }
 function conversation(raw,expected){
  if(!uuid(expected)||raw?.uuid!==expected||raw.is_temporary!==false||!Array.isArray(raw.chat_messages)||!uuid(raw.current_leaf_message_uuid))fail('Conversation identity, eligibility or active branch unavailable.');
  const map=new Map(),warnings=new Set(),branch=[],completeness={conversation:true,resources:true,metadata:true},excluded=new Set(['account_and_project_memory']);
  const warn=(message,area='resources')=>{warnings.add(message);completeness[area]=false;};
  for(const m of raw.chat_messages){if(!uuid(m?.uuid)||map.has(m.uuid))fail('Invalid or duplicate message identity.');map.set(m.uuid,m);}
  let p=raw.current_leaf_message_uuid,seen=new Set();while(p&&p!==zero){if(seen.has(p)||!map.has(p))fail('Active branch has a cycle or missing ancestor.');seen.add(p);const m=map.get(p);branch.push(m);p=m.parent_message_uuid;if(p!==null&&p!==zero&&!uuid(p))fail('Invalid parent identity.');}
  if(!branch.length)fail('No active messages.');branch.reverse();const messages=[],artifacts=new Map();const successfulTools=new Set(branch.flatMap(m=>Array.isArray(m.content)?m.content:[]).filter(b=>b.type==='tool_result'&&b.is_error===false&&typeof b.tool_use_id==='string').map(b=>b.tool_use_id));
  const memoryTools=new Set(branch.flatMap(m=>Array.isArray(m.content)?m.content:[]).filter(b=>b.type==='tool_use'&&['memory_read','memory_write','memory_search','memory_edit'].includes(b.name)).map(b=>b.id));
  const emit=(m,role,content,id,extra={})=>messages.push({id,sourceMessageId:m.uuid,parentId:m.parent_message_uuid,role,content,time:m.created_at,model:role==='user'?'':str(raw.model),...extra});
  for(const m of branch){if(!['human','assistant'].includes(m.sender)){warn('Unknown sender; message content unavailable.','conversation');continue;}const role=m.sender==='human'?'user':'assistant';if(m.truncated||m.sender==='assistant'&&!['end_turn','stop_sequence'].includes(m.stop_reason))warn('One or more responses ended before a complete answer was available.','conversation');
   const parts=Array.isArray(m.content)?m.content:[];let n=0,body=[];
   const flush=()=>{if(body.length){emit(m,role,body.join('\n\n'),m.uuid+(n?'_'+n:''));n++;body=[];}};
   for(const b of parts){if(b.type==='text'){if(typeof b.text!=='string')warn('Text block unavailable.','conversation');else body.push(b.text);if(Array.isArray(b.citations)&&b.citations.length){const refs=b.citations.map(c=>{const u=c?.url||c?.source?.url;return typeof u==='string'&&/^https?:\/\//i.test(u)&&!/[\s<>]/.test(u)&&!/[?&](?:token|sig|signature|access_token|x-amz-[^=]+|x-goog-[^=]+)=/i.test(u)?u:null;}).filter(Boolean);if(refs.length)body.push('Sources:\n'+[...new Set(refs)].map(u=>'- <'+u+'>').join('\n'));if(refs.length!==b.citations.length)warn('One or more citation targets unavailable.');}}
    else if(b.type==='thinking'||b.type==='redacted_thinking'){flush();const summaries=Array.isArray(b.summaries)?b.summaries.map(s=>str(s?.summary)).filter(Boolean):[];const t=summaries.length?'Provider-supplied thinking summary:\n'+summaries.join('\n\n'):'Thinking text unavailable / redacted.';emit(m,'thinking',t,m.uuid+'_thinking_'+n++);}
    else if(b.type==='tool_use'||b.type==='tool_result'){if(['memory_read','memory_write','memory_search','memory_edit'].includes(b.name)||memoryTools.has(b.tool_use_id)){excluded.add('memory_tool_payloads');continue;}const input=b.input;const artifact=b.type==='tool_use'&&['artifacts','artifact','antArtifact'].includes(b.name)&&input&&typeof input==='object';if(artifact){if(!successfulTools.has(b.id)){warn('Artifact operation has no verified successful result.');continue;}const key=str(input.id),op=input.command||input.action,prior=artifacts.get(key);let value=null;if(key&&op==='create'&&!prior&&typeof input.content==='string')value=input.content;else if(key&&op==='rewrite'&&prior&&typeof input.content==='string')value=input.content;else if(key&&op==='update'&&prior&&typeof input.old_str==='string'&&input.old_str&&typeof input.new_str==='string'&&prior.content.split(input.old_str).length===2)value=prior.content.replace(input.old_str,input.new_str);if(value!==null){artifacts.set(key,{content:value});const fence='`'.repeat(Math.max(3,1+(value.match(/`+/g)||[]).reduce((n,x)=>Math.max(n,x.length),0)));body.push('**Artifact: '+label(input.title||key)+' ('+op+')**\n\n'+fence+'\n'+value+'\n'+fence);}else warn('Artifact revision could not be reconstructed unambiguously; preceding revisions retained.');}
     else if(b.type==='tool_use'){const t=b.display_content?.type==='text'?str(b.display_content.text):'';if(t)body.push('Tool activity: '+t);else warn('Tool activity has no verified text representation.');}else warn('Tool result omitted: no verified user-visible textual representation.');}
    else warn('Unsupported content block.','resources');
   }
   if(!parts.length&&str(m.text))body.push(m.text);if(body.some(t=>/https:\/\/claude\.ai\/artifact\//.test(t)))warn('Native Claude document linked; original representation not yet resolved.');flush();
   const files=[...(Array.isArray(m.files)?m.files:[]),...(Array.isArray(m.attachments)?m.attachments:[])];if(files.length){const attachments=files.map((f,i)=>({key:m.uuid+'_file_'+i,messageId:m.uuid,origin:role==='user'?'uploaded':'generated',name:label(f.file_name||f.name),fileId:uuid(f.file_uuid)?f.file_uuid:null}));emit(m,role,'',m.uuid+'_files',{attachments});warn('File references only; original bytes not downloaded in this Beta.');}
   if(m.sync_sources?.length)warn('Connected source references are not archived in this Beta.');
   if(!messages.some(x=>x.sourceMessageId===m.uuid)&&!(parts.length&&parts.every(b=>['tool_use','tool_result'].includes(b.type)&&(['memory_read','memory_write','memory_search','memory_edit'].includes(b.name)||memoryTools.has(b.tool_use_id))))){warn('A message has no verified content representation.','conversation');emit(m,role,'[Content unavailable]',m.uuid);}
  }
  return {id:expected,title:label(raw.name),source:'https://claude.ai/chat/'+expected,created:raw.created_at,updated:raw.updated_at,projectId:uuid(raw.project_uuid)?raw.project_uuid:'',archived:raw.is_archived===true,archiveStateKnown:typeof raw.is_archived==='boolean',projectMembershipKnown:Object.hasOwn(raw,'project_uuid')&&(raw.project_uuid===null||uuid(raw.project_uuid)),branchNode:raw.current_leaf_message_uuid,messages,warnings:[...warnings],completeness,excludedCategories:[...excluded],complete:Object.values(completeness).every(Boolean)};
 }
 root.CAEClaudeNormalize={uuid,scope,conversation,label};
 if(typeof module!=='undefined')module.exports=root.CAEClaudeNormalize;
})(globalThis);
