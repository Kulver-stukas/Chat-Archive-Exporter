'use strict';
// Shared deterministic provider-normalized observations.
require('../lib/hash');
const C=require('../lib/csd-artifact'),G=require('../providers/chatgpt/normalize'),L=require('../providers/claude/normalize');
const gid=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0'),cid=gid(1),q=gid(2),a=gid(3),b=gid(4),c=gid(5),e=gid(6),workspace='fixture-workspace',time='2026-12-12T12:00:00Z';
const node=(id,parent,role,text)=>({id,parent,children:[],message:{author:{role},status:'finished_successfully',content:{content_type:'text',parts:[text]}}});
function rawGraph(text='Answer A',append=false){const mapping={[q]:node(q,null,'user','Question'),[a]:node(a,q,'assistant',text),[b]:node(b,q,'assistant','PRIVATE SIBLING')};
 if(append){mapping[c]=node(c,a,'user','Follow-up');mapping[e]=node(e,c,'assistant','New answer');}
 return {conversation_id:cid,title:'Fixture',current_node:append?e:a,create_time:1797076800,update_time:append?1797076801:1797076800,mapping};
}
function capture(provider,text,append,{browserScope=false,updatedAt=time,unknownRefs=false}={}){const g=rawGraph(text,append);if(provider==='chatgpt')return C.encode(G.observeConversation(g,cid,workspace,{scope:'observed_graph'}));
 const l={uuid:cid,is_temporary:false,is_archived:false,project_uuid:null,name:'Fixture',created_at:time,updated_at:updatedAt,current_leaf_message_uuid:g.current_node,chat_messages:Object.values(g.mapping).map(n=>({uuid:n.id,parent_message_uuid:n.parent,sender:n.message.author.role==='user'?'human':'assistant',content:[{type:'text',text:n.message.content.parts[0]}],stop_reason:n.message.author.role==='assistant'?'end_turn':null,created_at:time}))};
 if(unknownRefs)l.chat_messages.find(m=>m.uuid===g.current_node).files_v2=[{name:'Unverified fixture attachment'}];
 return C.encode(L.observeConversation(l,cid,browserScope?gid(80)+'_'+gid(90):workspace,gid(90),{scope:'observed_graph'}));
}
// Actual archive-purpose normalization with explicit placement evidence.
function captureArchive(provider,{cid=gid(1),upload=null,browserScope=false,append=false,updatedAt=time}={}){
 const g=rawGraph('Answer A',append);g.gizmo_id=null;g.is_archived=false;g.conversation_id=cid;if(upload)g.mapping[q].message.metadata={attachments:[upload]};
 if(provider==='chatgpt'){const chat=G.normalizeChat(g);chat.projectMembershipKnown=true;chat.archiveStateKnown=true;chat.normalizerVersion='fixture-capture-v1';return C.encode(G.observeSelected(g,chat,cid,workspace,'archive'));}
 const l={uuid:cid,is_temporary:false,is_archived:false,project_uuid:null,name:'Fixture',created_at:time,updated_at:updatedAt,current_leaf_message_uuid:g.current_node,chat_messages:Object.values(g.mapping).map(n=>({uuid:n.id,parent_message_uuid:n.parent,sender:n.message.author.role==='user'?'human':'assistant',content:[{type:'text',text:n.message.content.parts[0]}],stop_reason:n.message.author.role==='assistant'?'end_turn':null,created_at:time}))};
 const chat=L.conversation(l,cid,gid(90));chat.normalizerVersion='fixture-capture-v1';return C.encode(L.observeSelected(l,chat,cid,browserScope?gid(80)+'_'+gid(90):workspace,'archive'));
}
module.exports=Object.freeze({capture,captureArchive,time});
