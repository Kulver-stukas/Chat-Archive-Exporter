'use strict';
const assert=require('node:assert/strict'),G=require('../providers/chatgpt/normalize'),C=require('../lib/csd-core'),O=require('../lib/conversation-observation'),L=require('../providers/chatgpt/library-inventory'),R=require('../lib/resource-catalog');
const node=(id,parent,role,body,metadata={})=>({id,parent,message:{id,author:{role},content:{content_type:'text',parts:[body]},metadata}});
const source='Before\n<svg viewBox="0 0 10 10"><rect/></svg>\nAfter';
const raw={conversation_id:'fixture',current_node:'a',mapping:{q:node('q',null,'user','question'),a:node('a','q','assistant',source,{model_dil_v2:{code:'box',constants:{a:1},fallbackMarkdown:'Before\nAfter',appData:{secret:'DO_NOT_STORE'}}})}};
const chat=G.normalizeChat(raw),ctx={providerId:'chatgpt',workspaceId:'verified',conversationId:chat.id};
assert.match(chat.messages[1].content,/Before[\s\S]+inline SVG[\s\S]+After/);
const obs=O.captureSelected({identity:{providerId:'chatgpt',workspaceId:'verified',kind:O.KIND,artifactId:chat.id,namespace:null},chat,sourceIds:['q','a'],purpose:'download'});
const core=C.compileObservation(obs,ctx),doc=C.publicDocument(core);
assert(doc.sections.some(x=>x.kind==='dil_v2'&&JSON.stringify(x).includes('viewBox')));
assert(!JSON.stringify(obs).includes('DO_NOT_STORE'));
delete raw.mapping.a.message.metadata.model_dil_v2.fallbackMarkdown;
assert.match(G.normalizeChat(raw).messages[1].content,/Before[\s\S]+After/);
raw.mapping.a.message.content.parts=['~~~svg\n'+source+'\n~~~'];delete raw.mapping.a.message.metadata.model_dil_v2.code;
assert(!G.normalizeChat(raw).messages[1].structuredBlocks);
const row={id:'x',name:'one',kind:'file',representation:'original',account_id:'one'};
for(const other of [{...row,account_id:'two'},{...row,account_id:undefined},{...row,workspaceId:'other'}]){
 for(const rows of [[row,other],[other,row]])assert.throws(()=>R.merge(rows),/Mixed/);
}
assert.equal(R.merge([row,row]).length,1);
assert.throws(()=>R.mergeScoped('claude','two',[row]));
assert.equal(R.mergeScoped('claude','one',[row])[0].accountId,'one');
for(const reversed of [true,false]){
 const items=['a','b'].map(id=>({id,file_id:'file_'+id,library_locations:[{library_id:'lib_'+id}]}));
 const cat={items:reversed?items.reverse():items,summary:{}};
 L.linkCatalog(cat,[{project_id:'p',file_id:'file_a',library_file_id:'lib_b'}]);
 assert.equal(cat.project_source_refs.matched,0);assert(cat.project_source_refs.unmatched[0].identityConflict);
 assert.equal(cat.items.length,2);
}
console.log('PASS DIL source, fenced negative, alias and account isolation');
