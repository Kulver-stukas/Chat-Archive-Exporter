'use strict';
const assert=require('node:assert/strict'),C=require('../lib/csd-core'),D=require('../lib/structured-document'),E=require('../lib/export-selection'),P=require('../lib/csd-preview'),M=require('../lib/markdown'),H=require('../lib/hash');
const source=String.raw`Escaped\: punctuation\. and $\frac{1}{2}$

$$
\alpha+\beta=1
$$

`+'```js\n'+String.raw`const x = '\.';`+'\n```';
const chat={id:'chat',title:'CSD fixture',source:'https://example.org/chat',branchNode:'a2',messages:[{id:'q',role:'user',content:'Prompt'},{id:'t',role:'thinking',content:'Provider summary'},{id:'a',role:'assistant',content:source,attachments:[{key:'f',fileId:'file1',resourceId:'r1',name:'Report.pdf',origin:'generated',sizeBytes:3}],structuredBlocks:[{type:'markdown',text:source},{type:'native_document',kind:'artifact',title:'Notes',format:'markdown',text:'Native content',providerDocumentId:'doc1'}]},{id:'q2',role:'user',content:'UNSELECTED PROMPT'},{id:'a2',role:'assistant',content:'UNSELECTED ANSWER'}],resources:[],raw:{secret:'RAW NOT EXPORTED'},warnings:[]};
for(const providerId of ['chatgpt','claude']){
 const context={providerId,workspace:'Test',workspaceId:'verified-workspace',exportedAt:'2026-12-06T00:00:00Z',metadataOnly:true},renderer=M.createRenderer({providerId,displayName:providerId,defaultSource:()=>'',mapSandboxLinks:s=>s});
 let core=C.compile(chat,context);assert.deepEqual(C.publicDocument(core),D.build(chat,context));assert.deepEqual(JSON.parse(C.render(core,renderer,'json').text),D.build(chat,context));assert(!JSON.stringify(core).includes('RAW NOT EXPORTED'));
 core=JSON.parse(JSON.stringify(core));const selected={...E.DEFAULTS,conversationId:'chat',branchNode:'a2',completeConversation:false,messageIds:['q','t','a']};core=C.compile(chat,{...context,selection:selected});assert.equal(C.publicDocument(core).messages.length,3);assert(!JSON.stringify(core).includes('UNSELECTED'));
 const md=C.render(core,renderer,'markdown').text;assert(md.includes(source)&&!md.includes('UNSELECTED'));
 const html=C.render(core,renderer,'html').text;assert.equal((html.match(/<article class="turn">/g)||[]).length,1);assert(html.includes('<details class="thinking">')&&html.includes('Provider summary')&&html.includes('Native content'));assert(html.includes('Escaped: punctuation.')&&html.includes(String.raw`\frac{1}{2}`));assert(html.includes(String.raw`\.`));assert(!html.includes('UNSELECTED')&&!html.includes('<script'));
 for(const [,href]of html.matchAll(/href="#([^"]+)"/g))assert(html.includes('id="'+href+'"'));
 const row={key:'f',fileId:'file1',resourceId:'r1',status:'saved',representation:'original',bytes:3,sha256:H.hex(new Uint8Array([1,2,3])),localPath:'attachments/Generated/Report.pdf'};
 let ready=C.withTransfers(core,[row]);let a=C.publicDocument(ready).sections.find(s=>s.type==='attachment');assert.equal(a.status,'saved');assert.equal(a.target.path,row.localPath);assert.equal(a.target.sha256,row.sha256);assert(P.render(ready.document).includes('href="attachments/Generated/Report.pdf"'));
 ready=C.withTransfers(core,[{...row,resourceId:'wrong'}]);assert.equal(ready.document.sections.find(s=>s.type==='attachment').target,null);
 assert.throws(()=>C.compile({...chat,readOnly:true},context),/verified/);assert.throws(()=>C.render(core,renderer,'pdf'),/Unsupported/);assert.throws(()=>C.compile(chat,{...context,selection:{...selected,branchNode:'wrong'}}),/branch changed/);
}
console.log('PASS: both providers, exact public CSD v1, internal round trip, selected-content isolation, grouped inert HTML, verified companion evidence, unchanged math/code, read-only and branch guards');
