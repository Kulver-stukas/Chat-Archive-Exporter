'use strict';
const assert=require('node:assert/strict'),D=require('../lib/structured-document'),C=require('../lib/csd-core'),E=require('../lib/export-selection'),M=require('../lib/markdown'),P=require('../lib/markdown-primitives'),H=require('../lib/hash');
const file={key:'file:f',fileId:'f',resourceId:'r',origin:'generated',name:'Report.txt',sizeBytes:3,mimeType:'text/plain',sandboxPath:'/mnt/data/report.txt'};
const native=(text,observationId)=>({type:'native_document',kind:'artifact',providerDocumentId:'doc',observationId,title:'Document',format:'markdown',text});
const cite='[Same label](https://example.org/a?q=1#x) [Same label](https://example.org/b) [Again](https://example.org/a?q=1#x)';
const q={id:'q',role:'user',content:'Question'},a={id:'a',role:'assistant',content:'Before\n\nNative one\n\n'+cite,structuredBlocks:[{type:'markdown',text:'Before'},native('Native one','edit1'),{type:'markdown',text:cite}],attachments:[file]},a2={id:'a2',role:'assistant',content:'Follow-up',attachments:[{...file,key:'file:f-again'}],structuredBlocks:[{type:'markdown',text:'Follow-up'},native('Native two','edit2')]};
const chat={id:'conv',title:'Русский 🌐',source:'https://example.org/chat',branchNode:'a2',updated:'2026-12-09T00:00:00Z',messages:[q,a,{id:'t',role:'thinking',content:'Visible work log',sourceMessageId:'a2'},a2,{id:'only',role:'user',content:'',attachments:[{...file,key:'upload:f',origin:'uploaded'}]}],completeness:{conversation:true,resources:true,metadata:true},complete:true,raw:{secret:'MUST_NOT_EXPORT'},warnings:[]};
for(const providerId of ['chatgpt','claude','fixture']){
 const context={providerId,workspaceId:'scope',workspace:'Test',exportedAt:'2026-12-09T01:00:00Z',timeZone:'UTC',metadataOnly:true},renderer=M.createRenderer({providerId,displayName:providerId,defaultSource:()=>'',mapSandboxLinks:P.mapSandboxLinks});
 const core=C.compile(chat,context);assert.equal(core.schema,C.SCHEMA);assert(!core.compatibility);
 const json=D.serialize(C.publicDocument(core)),d=D.parse(json);assert.equal(d.semanticVersion,2);assert.equal(d.identity.providerId,providerId);assert(!json.includes('MUST_NOT_EXPORT'));
 assert.equal(d.communication.length,4);assert.equal(d.messages.at(-1).contentState,'resource_only');
 const docs=d.sections.filter(s=>s.type==='native_document');assert.equal(docs.length,2);assert.equal(docs[0].logicalId,docs[1].logicalId);assert.notEqual(docs[0].revisionId,docs[1].revisionId);
 const resources=d.sections.filter(s=>s.type==='attachment');assert.equal(resources.length,3);assert.equal(new Set(resources.map(s=>s.logicalId)).size,1);assert.equal(d.references.length,2);
 const links=d.relations.filter(r=>r.placement.kind==='inline');assert.equal(links.length,3);assert.equal(links[0].target,links[2].target);assert.notEqual(links[0].id,links[2].id);
 for(const r of d.relations){assert(D.resolve(d,r.from));if(r.state==='observed')assert(D.resolve(d,r.target));}
 for(const format of ['markdown','html','json'])assert.equal(C.renderPortable(d,format).text,C.render(core,renderer,format).text);
 const html=C.renderPortable(d,'html').text;assert(html.indexOf('Before')<html.indexOf('Visible work log')&&html.indexOf('Visible work log')<html.indexOf('Follow-up'));assert(!/<script\b|<img\b/.test(html));
 const changed=structuredClone(chat);changed.messages[1].structuredBlocks.unshift({type:'markdown',text:'Inserted'});changed.messages[1].content='Inserted\n\n'+changed.messages[1].content;
 const next=C.publicDocument(C.compile(changed,context));assert.equal(next.sections.find(s=>s.observationId==='edit1').id,docs[0].id);assert.notEqual(next.revision.semanticSha256,d.revision.semanticSha256);
 const recapture=C.publicDocument(C.compile(chat,{...context,exportedAt:'2026-12-10T00:00:00Z'}));assert.equal(recapture.revision.semanticSha256,d.revision.semanticSha256);
 const ready=C.withTransfers(core,[{key:file.key,keys:[file.key,'file:f-again'],resourceId:'r',fileId:'f',status:'saved',representation:'original',bytes:3,sha256:H.hex(new Uint8Array([1,2,3])),localPath:'attachments/Generated/Report.txt'}]);
 const verified=D.parse(D.serialize(ready.document));assert.equal(verified.revision.semanticSha256,d.revision.semanticSha256);assert.equal(verified.sections.filter(s=>s.target).length,2);assert(C.renderPortable(verified,'markdown').text.includes('attachments/Generated/Report.txt'));
 const selected=C.publicDocument(C.compile(chat,{...context,selection:{...E.DEFAULTS,completeConversation:false,conversationId:'conv',branchNode:'a2',messageIds:['a2']}}));assert.equal(selected.messages.length,1);assert(!JSON.stringify(selected).includes('Native one'));
 const invalid=structuredClone(d);invalid.messages[0].children[0].text='tampered';assert.throws(()=>D.validate(invalid),/SHA-256/);
 const bad=structuredClone(d);bad.relations[0].target='missing';assert.throws(()=>D.validate(bad),/relation/);
 assert.throws(()=>D.parse('{"schema":"unknown"}'),/Unsupported/);
}
const op={operationId:'op1',visibility:'user_visible',status:'blocked',language:'python',code:'print("unique blocked report")',outputs:[{kind:'error',text:'Usage limit'}]};
const activity={...chat,messages:[q,{id:'answer',role:'assistant',content:'ordinary code fence\n\n~~~python\nx=1\n~~~',visibleToolActivity:[op,{...op,operationId:'op2',status:'succeeded',outputs:[{kind:'stdout',text:'done'}]},{...op,operationId:'hidden',visibility:'hidden',code:'PRIVATE_TOOL'}]}],branchNode:'answer'};
const ad=C.publicDocument(C.compile(activity,{providerId:'fixture',timeZone:'UTC'}));assert.equal(ad.sections.filter(s=>s.type==='tool_activity').length,2);assert.equal(ad.capture.toolActivity,'partial');assert(!JSON.stringify(ad).includes('PRIVATE_TOOL'));assert(!ad.sections.some(s=>s.type==='attachment'));assert(C.renderPortable(D.parse(D.serialize(ad)),'markdown').text.includes('unique blocked report'));assert(C.renderPortable(ad,'html').text.includes('Usage limit'));
const excluded=C.publicDocument(C.compile(activity,{providerId:'fixture',selection:{...E.DEFAULTS,answers:false}}));assert(!JSON.stringify(excluded).includes('unique blocked report'));assert.equal(excluded.capture.toolActivity,'excluded');
const oldPublic={schema:D.SCHEMA,identity:{providerId:'fixture',conversationId:'old'},title:'Old',messages:[],sections:[],resourceLinks:[],warnings:[],excludedCategories:['account_and_project_memory']};assert.equal(D.validate(oldPublic).legacy,true);assert.throws(()=>C.renderPortable(oldPublic,'markdown'),/Legacy public CSD/);
const oldCore={schema:C.LEGACY_SCHEMA,document:oldPublic,compatibility:{archive:true,metadata:{id:'old',title:'Old'},records:[{address:'q',id:'q',role:'user',sourceText:'Old admitted source',attachments:[]}],selection:null,attachmentResults:[]}};
assert(C.isCore(oldCore));assert.equal(C.markdownView(oldCore).chat.messages[0].content,'Old admitted source');
console.log('PASS: self-contained public round trip for two providers + substitution; stable native/resource identities, distinct citation occurrences, observed order, selection isolation, companion evidence, semantic hash, visible tool activity and legacy limits');
