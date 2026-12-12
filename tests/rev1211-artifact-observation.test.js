'use strict';
const assert=require('node:assert/strict');
require('../lib/hash');require('../lib/markdown-primitives');require('../providers/chatgpt/markdown-profile');
const A=require('../contracts/artifact-observation'),O=require('../lib/conversation-observation'),G=require('../providers/chatgpt/normalize'),L=require('../providers/claude/normalize');
const id=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0'),cid=id(1),q=id(2),a=id(3),b=id(4),c=id(5),d=id(6),time='2026-12-12T12:00:00Z',workspace='fixture-workspace';
const rawNode=(id,parent,role,text)=>({id,parent,children:[],message:{author:{role},status:'finished_successfully',content:{content_type:'text',parts:[text]}}});
const rawG={conversation_id:cid,title:'Graph fixture',current_node:a,create_time:1797076800,update_time:1797076800,mapping:{[q]:rawNode(q,null,'user','Question'),[a]:rawNode(a,q,'assistant','Answer A'),[b]:rawNode(b,q,'assistant','Answer B'),[c]:rawNode(c,a,'user','Follow-up A'),[d]:rawNode(d,c,'assistant','A continuation')}};
const rawL={uuid:cid,is_temporary:false,is_archived:false,project_uuid:null,name:'Graph fixture',created_at:time,updated_at:time,current_leaf_message_uuid:a,chat_messages:Object.values(rawG.mapping).map(n=>({uuid:n.id,parent_message_uuid:n.parent,sender:n.message.author.role==='user'?'human':'assistant',content:[{type:'text',text:n.message.content.parts[0]}],stop_reason:n.message.author.role==='assistant'?'end_turn':null,created_at:time}))};
const clone=x=>JSON.parse(JSON.stringify(x));
function graphChecks(read,raw,change,reorder,damage){
 const path=read(raw,'selected_path'),whole=read(raw,'observed_graph');
 assert.equal(path.coverage.dialogue,true);assert.equal(path.coverage.graph,null);assert.equal(path.content.data.paths.length,1);assert.equal(whole.content.data.paths.length,3);assert.equal(whole.content.data.admittedGraphComplete,true);assert.equal(whole.coverage.graph,null);
 assert.deepEqual(O.project(whole).messages.map(m=>m.content),['Question','Answer A']);
 assert.deepEqual(O.project(whole,{leaf:b}).messages.map(m=>m.content),['Question','Answer B']);
 assert.deepEqual(O.project(whole,{leaf:d}).messages.map(m=>m.content),['Question','Answer A','Follow-up A','A continuation']);
 assert(!JSON.stringify(path).includes('Answer B'));assert(!JSON.stringify(O.project(whole)).includes('Answer B'));assert.equal(whole.elements.length,5,'shared prefix stored once');
 const changed=read(change(clone(raw)),'observed_graph');assert.notEqual(whole.revision.semanticSha256,changed.revision.semanticSha256);assert.deepEqual(O.project(whole),O.project(changed));assert.equal(read(reorder(clone(raw)),'observed_graph').revision.semanticSha256,whole.revision.semanticSha256);
 const bad=read(damage(clone(raw)),'observed_graph');assert.equal(bad.coverage.dialogue,true);assert.equal(bad.coverage.graph,false);assert(!bad.content.data.paths.some(p=>p.leaf===b));
 assert.deepEqual(A.parse(A.serialize(whole)),whole);assert.throws(()=>O.project(whole,{expectedIdentity:{...whole.identity,workspaceId:'other'}}),/scope changed/i);return whole;
}
const g=graphChecks((r,scope)=>G.observeConversation(r,cid,workspace,{scope}),rawG,r=>(r.mapping[b].message.content.parts=['B changed'],r),r=>(r.mapping=Object.fromEntries(Object.entries(r.mapping).reverse()),r),r=>(r.mapping[b].parent=id(99),r));
const l=graphChecks((r,scope)=>L.observeConversation(r,cid,workspace,id(90),{scope}),rawL,r=>(r.chat_messages.find(m=>m.uuid===b).content[0].text='B changed',r),r=>(r.chat_messages.reverse(),r),r=>(r.chat_messages.find(m=>m.uuid===b).parent_message_uuid=id(99),r));
assert.throws(()=>G.observeConversation({...rawG,current_node:null},cid,workspace),/active branch/i);
const broken=clone(rawG);broken.mapping[a].parent=id(99);assert.throws(()=>G.observeConversation(broken,cid,workspace),/missing ancestor/);
const pending=clone(rawG);pending.is_generating=true;assert.equal(G.observeConversation(pending,cid,workspace).coverage.dialogue,false);
const unsupported=clone(rawG);unsupported.mapping[a].message.content.content_type='unknown_visible';assert.equal(G.observeConversation(unsupported,cid,workspace).coverage.dialogue,false);
assert.throws(()=>L.observeConversation({...rawL,current_leaf_message_uuid:null},cid,workspace,id(90)),/active branch/i);
const cyc=clone(rawL);cyc.chat_messages.push({uuid:id(80),parent_message_uuid:id(81),sender:'human',content:[]},{uuid:id(81),parent_message_uuid:id(80),sender:'assistant',content:[]});assert.equal(L.observeConversation(cyc,cid,workspace,id(90),{scope:'observed_graph'}).coverage.graph,false);
const future={id:'future-note',type:'example.annotation',version:3,ownership:'provider',requiredFor:[],data:{body:'Opaque note',arbitrary:{nested:[1,2,'x']}}};
const extended=A.make({...g,providerUpdated:g.revision.providerUpdated,extensions:[future],relations:[...g.relations,{id:'future-link',type:'example.attached_note',version:2,requiredFor:[],from:g.elements[0].id,target:{kind:'local',elementId:future.id},data:{label:'Note'}}]});
assert.notEqual(extended.revision.semanticSha256,g.revision.semanticSha256);assert.deepEqual(O.project(extended),O.project(g));
const edited=A.editTitle(A.parse(A.serialize(extended)),'Renamed');assert.deepEqual(edited.extensions,extended.extensions);assert.deepEqual(edited.relations,extended.relations);assert.equal(A.parse(A.serialize(edited)).metadata.title,'Renamed');
assert.throws(()=>A.make({...extended,extensions:[],providerUpdated:null}),/Dangling/);
const required=A.make({...extended,providerUpdated:null,extensions:[{...future,requiredFor:['project_conversation']}]});assert.throws(()=>O.project(required),/Unsupported required/);
const different=A.make({identity:{providerId:'fixture',workspaceId:workspace,kind:'cae.image',artifactId:'image-1',namespace:null},content:{type:'cae.image',version:1,data:{label:'Image'}},coverage:Object.fromEntries(A.dimensions.map(k=>[k,null]))});
assert.equal(A.parse(A.serialize(different)).identity.kind,'cae.image');assert.throws(()=>O.project(different),/Unsupported conversation/);
const tamper=clone(extended);tamper.extensions[0].data.body='changed';assert.throws(()=>A.validate(tamper),/digest mismatch/);
require('../lib/export-selection');require('../lib/csd-markup');require('../lib/structured-document');require('../lib/csd-core');require('../lib/markdown');const P=require('../lib/conversation-package');
for(const doc of [g,l]){
 const prepared=P.prepareObservation(doc,{context:{providerId:doc.identity.providerId,workspaceId:workspace,conversationId:cid,workspace:'Fixture',timeZone:'UTC',exportedAt:time},documentFormat:'json'});
 const selected=JSON.stringify(prepared.core.document);assert(selected.includes('Answer A'));assert(!selected.includes('Answer B'));assert(!selected.includes('A continuation'));assert.equal(prepared.core.document.completeness.conversation,true);
}
console.log('PASS: raw two-provider graphs, inactive change, incomplete graph, selection isolation, typed extensions and scope');
