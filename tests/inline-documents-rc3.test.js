'use strict';
const assert=require('node:assert/strict');
const N=require('../providers/chatgpt/normalize.js');
const R=require('../lib/normalize.js');
const E=require('../lib/export-selection.js');
const nodes=[
  ['u1','user','Prompt 1'],
  ['a1','assistant','The completed report will appear in the Deep Research panel.',{chatgpt_sdk:{attribution_id:'connector_openai_deep_research'}}],
  ['r1','tool','service text',{chatgpt_sdk:{widget_state:JSON.stringify({status:'completed',report_message:{id:'research1',content:{parts:['# Report\n\nFull report content.']}}})}}],
  ['u2','user','Prompt 2'],
  ['a2','assistant','Here is the draft:\n:::writing{id="draft" variant="email" subject="Subject"}\nold draft\n:::',{writing_blocks:{draft:{content:'Current edited draft.'}}}],
  ['c1','assistant',JSON.stringify({name:'Notes',type:'document',content:'first line\nsecond line'}),{},'canmore.create_textdoc'],
  ['t1','tool','ok',{canvas:{textdoc_id:'doc1',title:'Notes'}}],
  ['a3','assistant','Canvas created.'],
  ['u3','user','Prompt 3'],
  ['c2','assistant',JSON.stringify({updates:[{pattern:'second line',replacement:'updated line'}]}),{},'canmore.update_textdoc'],
  ['t2','tool','ok',{canvas:{textdoc_id:'doc1'}}],
  ['a4','assistant','Canvas updated.'],
  ['u4','user','Prompt 4'],
  ['a5','assistant','Next response.']
];
const mapping={};
for(let i=0;i<nodes.length;i++){
  const [id,role,body,metadata,recipient]=nodes[i];
  mapping[id]={id,parent:i?nodes[i-1][0]:null,children:i<nodes.length-1?[nodes[i+1][0]]:[],message:{id,author:{role},recipient:recipient||'all',create_time:1700000000+i,content:{content_type:'text',parts:[body]},metadata:metadata||{}}};
}
mapping.branch={id:'branch',parent:'u1',children:[],message:{author:{role:'assistant'},content:{parts:['Alternate branch must not export.']}}};
const chat=N.normalizeChat({conversation_id:'test-conversation-id',title:'Test',current_node:'a5',mapping,is_archived:true},{archived:false});
assert.equal(chat.archived,true);
const md=R.renderMarkdown(chat,{exportedAt:'2026-01-01T00:00:00Z',timeZone:'UTC'});
assert(md.indexOf('Full report content.')>=0&&md.indexOf('Full report content.')<md.indexOf('Prompt 2'));
assert(md.indexOf('Current edited draft.')>md.indexOf('Prompt 2')&&md.indexOf('Current edited draft.')<md.indexOf('Prompt 3'));
assert(md.includes('**=== Research report ===**')&&md.includes('**=== End of research report ===**'));
assert(md.includes('first line\nsecond line')&&md.includes('first line\nupdated line'));
assert(md.indexOf('first line\nupdated line')<md.indexOf('Prompt 4'));
assert(!md.includes('old draft')&&!md.includes('service text')&&!md.includes('Alternate branch'));
const selective=R.renderMarkdown(chat,{exportSelection:{...E.DEFAULTS,completeConversation:false,conversationId:chat.id,branchNode:chat.branchNode,messageIds:['a2','a3']},exportedAt:'2026-01-01T00:00:00Z'});
assert(selective.includes('Current edited draft.')&&selective.includes('second line')&&!selective.includes('Full report content.'));
assert.equal(N.writingDocuments('~~~\n:::writing{id="draft"}\nold\n:::\n~~~',{metadata:{writing_blocks:{draft:{content:'new'}}}}),'~~~\n:::writing{id="draft"}\nold\n:::\n~~~');
console.log('PASS: selected-branch Deep Research, edited Writing block, acknowledged Canvas creation/update, full/selective rendering and archive state');
