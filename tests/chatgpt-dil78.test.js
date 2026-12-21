'use strict';
const assert=require('node:assert/strict'),N=require('../providers/chatgpt/normalize');
const marker=q=>'\uE200image_group\uE202'+JSON.stringify({query:[q]})+'\uE201';
const text=marker('alpha')+' '+marker('beta');
const componentResults={},genui_components=[];
for(const [i,q] of ['alpha','beta'].entries()){
 genui_components.unshift({type:'async_image',component_resolution_id:q,start_index:i*100});
 componentResults[q]={componentName:'AsyncImage',status:'resolved',state:{images:[{title:q,image_search_query:q,
 content_url:'https://images.example/'+q,thumbnail_url:'https://images.example/t/'+q,original_content_url:'https://images.example/o/'+q,url:'https://example.org/'+q}]}};
}
const metadata={genui_components,model_dil_v2:{fallbackMarkdown:text,appData:{opGenui:{componentResults}}}};
function read(){const groups=[];N.rewriteReferences(text,{metadata},[],groups);return groups;}
assert.deepEqual(read().map(g=>g.items[0].sourcePageUrl),['https://example.org/alpha','https://example.org/beta']);
componentResults.alpha.state.images[0].image_search_query='wrong';
assert.deepEqual(read().map(g=>g.status),['unresolved','resolved']);
genui_components.pop();assert(read().every(g=>g.status==='unresolved'));
const node=(id,parent,role,body,metadata={})=>({id,parent,message:{author:{role},content:{content_type:'text',parts:[body]},metadata}});
for(const role of ['tool','assistant','user']){
 const raw={conversation_id:'fixture',current_node:'a',mapping:{q:node('q',null,'user','prompt'),t:node('t','q',role,'PROJECT_SECRET',{command:'context_stuff',is_visually_hidden_from_conversation:false}),a:node('a','t','assistant','answer')}};
 const chat=N.normalizeChat(raw);assert.equal(chat.messages.length,2);assert(!JSON.stringify(chat).includes('PROJECT_SECRET'));
}
console.log('PASS ordered AsyncImage, ambiguity and context isolation');
const review=require('../tools/chatgpt-page-review');
const page={conversation_id:'demo',messages:[{...node('x',null,'user','question').message,id:'x',metadata:{parent_id:'unseen'}},
 {...node('z',null,'assistant','secret').message,id:'z',metadata:{command:'context_stuff'}}],page_info:{has_next_page:true}};
const r=review(page);assert.equal(r.complete,false);assert.equal(r.unresolvedParents,1);assert.equal(r.messages.length,1);
assert.throws(()=>review({...page,messages:[page.messages[0],page.messages[0]]}),/Ambiguous/);
