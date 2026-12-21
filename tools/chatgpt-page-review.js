'use strict';
// Read-only local diagnostic. Never supply array order as canonical parentage.
const fs=require('node:fs'),N=require('../providers/chatgpt/normalize');
function review(raw){
 if(raw.mapping){
  const chat=N.normalizeChat(raw);
  return {kind:'selected_path',messages:chat.messages};
 }
 if(!Array.isArray(raw.messages)||!raw.page_info||!raw.conversation_id)throw Error('Unsupported conversation structure.');
 const ids=new Set(),messages=[];
 for(const m of raw.messages){
  if(!m?.id||typeof m.id!=='string'||ids.has(m.id))throw Error('Ambiguous message identity.');
  ids.add(m.id);
  if(!['user','assistant'].includes(m.author?.role)||m.metadata?.is_visually_hidden_from_conversation||
     m.metadata?.command==='context_stuff'||m.recipient&&m.recipient!=='all'||
     !['text','multimodal_text'].includes(m.content?.content_type)||
     [m.channel,m.metadata?.channel,m.author?.metadata?.channel].some(x=>x&&x!=='final'))continue;
  const body=N.payloadText(m),externalMedia=[],warnings=[];
  if(body)messages.push({role:m.author.role,text:N.rewriteReferences(body,m,warnings,externalMedia),externalMedia,warnings});
 }
 const parents=raw.messages.map(m=>m.metadata?.parent_id).filter(Boolean);
 return {kind:'page_only',complete:false,hasPrevious:raw.page_info.has_previous_page,hasNext:raw.page_info.has_next_page,
  unresolvedParents:parents.filter(id=>!ids.has(id)).length,messages};
}
if(require.main===module){
 const result=review(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
 if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(result,null,2),{flag:'wx',mode:0o600});
 const groups=result.messages.flatMap(m=>m.externalMedia||[]);
 console.log({kind:result.kind,messages:result.messages.length,unresolvedParents:result.unresolvedParents,groups:groups.length,resolved:groups.filter(g=>g.status==='resolved').length});
}
module.exports=review;
