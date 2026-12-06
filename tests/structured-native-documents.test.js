'use strict';
const assert=require('node:assert/strict'),N=require('../providers/chatgpt/normalize'),A=require('../providers/claude/normalize'),C=require('../lib/structured-document');
const rows=[['u','user','Question'],['a','assistant','Before\n:::writing{id="draft" subject="Subject"}\nold\n:::\nAfter',{writing_blocks:{draft:{content:'Edited'}}}],['c','assistant',JSON.stringify({name:'Canvas',type:'document',content:'Canvas body'}),{},'canmore.create_textdoc'],['t','tool','OK',{canvas:{textdoc_id:'canvas1'}}],['r','assistant','Research finished',{chatgpt_sdk:{attribution_id:'connector_openai_deep_research'}}],['rt','tool','Service',{chatgpt_sdk:{widget_state:JSON.stringify({status:'completed',report_message:{id:'report1',content:{parts:['# Report\n\nReport body']}}})}}]];
const mapping=Object.fromEntries(rows.map(([id,role,body,metadata,recipient],i)=>[id,{id,parent:i?rows[i-1][0]:null,children:i===rows.length-1?[]:[rows[i+1][0]],message:{id,author:{role},recipient:recipient||'all',create_time:1700000000+i,metadata:metadata||{},content:{content_type:'text',parts:[body]}}}]));
const g=N.normalizeChat({conversation_id:'g',title:'Test',current_node:'rt',mapping});
const dg=C.build(g,{providerId:'chatgpt'}),writing=dg.sections.find(s=>s.kind==='writing_block');
assert.equal(writing.children[0].text,'Edited');assert.equal(writing.providerDocumentId,'draft');assert(!JSON.stringify(dg).includes('old'));
assert.deepEqual(dg.messages[1].children.map(b=>b.type),['markdown','link','markdown']);
assert.equal(dg.sections.find(s=>s.kind==='canvas').children[0].text,'Canvas body');assert.equal(dg.sections.find(s=>s.kind==='research_report').providerDocumentId,'report1');
const id=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0');
const raw={uuid:id(1),is_temporary:false,current_leaf_message_uuid:id(3),chat_messages:[
  {uuid:id(2),parent_message_uuid:null,sender:'human',content:[{type:'text',text:'Question'}]},
  {uuid:id(3),parent_message_uuid:id(2),sender:'assistant',stop_reason:'end_turn',content:[
    {type:'text',text:'Before'},
    {type:'tool_use',name:'artifacts',id:'create',input:{id:'doc',command:'create',type:'text/markdown',content:'Original'}},
    {type:'tool_result',tool_use_id:'create',is_error:false},
    {type:'tool_use',name:'artifacts',id:'update',input:{id:'doc',command:'update',old_str:'Original',new_str:'Revised'}},
    {type:'tool_result',tool_use_id:'update',is_error:false},
    {type:'text',text:'After'}]}]};
const a=A.conversation(raw,id(1)),da=C.build(a,{providerId:'claude'}),docs=da.sections.filter(x=>x.type==='native_document');
assert.equal(docs.length,2);assert.equal(docs[0].providerDocumentId,docs[1].providerDocumentId);assert.notEqual(docs[0].id,docs[1].id);
assert.equal(docs[0].children[0].text,'Original');assert.equal(docs[1].children[0].text,'Revised');assert(docs.every(x=>x.children[0].type==='markdown'));
console.log('PASS: CSD native writing, Canvas, Deep Research and Artifact observations');
