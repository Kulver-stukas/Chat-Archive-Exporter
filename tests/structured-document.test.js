'use strict';
const assert=require('node:assert/strict'),E=require('../lib/export-selection'),C=require('../lib/structured-document');
const stamp='2026-12-05T00:00:00Z';
const attachment=(key,fileId,origin)=>({key,fileId,origin,name:'Same.pdf',sizeBytes:4,mimeType:'application/pdf'});
const chat={id:'chat1',branchNode:'a1',title:'Fixture',source:'https://example.org/chat?a=1#part',messages:[
  {id:'u1',role:'user',content:'Question',attachments:[attachment('u-file','file_1','uploaded')]},
  {id:'t1',role:'thinking',content:'Visible summary'},
  {id:'a1',role:'assistant',content:'Before\nFull document\nAfter',structuredBlocks:[
    {type:'markdown',text:'Before'},
    {type:'native_document',kind:'canvas',providerDocumentId:'doc1',observationId:'edit1',title:'Notes',format:'markdown',text:'Full document'},
    {type:'markdown',text:'After'}],attachments:[attachment('a-file','file_2','generated')]}
],raw:{secret:'FORBIDDEN_RAW'},warnings:[]};
const results=[
  {key:'u-file',status:'saved',localPath:'attachments/Uploaded/Same.pdf',bytes:4,sha256:'a'.repeat(64),representation:'original'},
  {key:'a-file',status:'saved',localPath:'attachments/Generated/Same.pdf',bytes:4,sha256:'b'.repeat(64),representation:'extracted_text'},
  {key:'unselected',status:'saved',localPath:'attachments/Hidden.pdf',bytes:4,sha256:'c'.repeat(64)}];
for(let mask=1;mask<32;mask++){
  const selection=Object.fromEntries(E.FIELDS.filter(k=>k!=='completeConversation').map((k,i)=>[k,!!(mask&(1<<i))]));
  const d=C.build(chat,{providerId:'chatgpt',selection,attachmentResults:results,exportedAt:stamp});
  const json=JSON.stringify(d);assert(!json.includes('FORBIDDEN_RAW'));assert(!json.includes('Hidden.pdf'));
  assert.equal(json.includes('Question'),selection.questions);
  assert.equal(json.includes('Visible summary'),selection.thinking);
  assert.equal(json.includes('Full document'),selection.answers);
  assert.equal(d.sections.filter(x=>x.type==='attachment').length,Number(selection.uploadedFiles)+Number(selection.generatedFiles));
  for(const m of d.messages)for(const child of m.children.filter(x=>x.type==='link'))assert(d.sections.some(x=>'#'+x.id===child.href));
}
const full=C.build(chat,{providerId:'chatgpt',attachmentResults:results});
assert.equal(full.sections.find(s=>s.type==='native_document').providerDocumentId,'doc1');
assert.equal(full.sections.find(s=>s.fileId==='file_2').representation,'extracted_text');
assert.equal(full.sections.find(s=>s.fileId==='file_1').target.href,'attachments/Uploaded/Same.pdf');
assert.equal(full.source,chat.source);
assert.equal(C.publicUrl('https://example.org/a?sig=SECRET'),null);
assert.equal(C.publicUrl('javascript:alert(1)'),null);
assert.equal(C.publicUrl('https://claude.ai/api/organizations/secret'),null);
assert.equal(C.companionPath('attachments/../secret'),null);
assert.equal(C.companionPath('attachments/with space.pdf').href,'attachments/with%20space.pdf');
const selected=C.build(chat,{providerId:'claude',selection:{...E.DEFAULTS,completeConversation:false,conversationId:chat.id,branchNode:chat.branchNode,messageIds:['a1']},attachmentResults:results});
assert.equal(selected.messages.length,1);assert(!JSON.stringify(selected).includes('Question'));
assert.equal(selected.sections.filter(s=>s.type==='attachment').length,1);
const bad=C.build(chat,{providerId:'chatgpt',attachmentResults:[{key:'u-file',status:'saved',localPath:'../secret',bytes:4,sha256:'a'.repeat(64)}]});
assert.equal(bad.sections.find(s=>s.fileId==='file_1').target,null);
assert.throws(()=>C.build(chat,{providerId:'chatgpt',selection:{completeConversation:false,conversationId:chat.id,branchNode:'wrong',messageIds:['u1']}}),/branch changed/);
const repeated=structuredClone(chat);repeated.messages[2].attachments.push(attachment('u-file','file_1','uploaded'));
const occurrences=C.build(repeated,{providerId:'chatgpt',metadataOnly:true,attachmentResults:results});
assert.equal(occurrences.sections.filter(s=>s.fileId==='file_1').length,2);
assert(occurrences.sections.filter(s=>s.type==='attachment').every(s=>s.status==='not_requested'&&s.target===null));
console.log('PASS: CSD 31 category masks, portable anchors, verified companion targets, resource occurrence identity');
