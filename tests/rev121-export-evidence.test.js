'use strict';
const assert=require('node:assert/strict'),zlib=require('node:zlib');
require('../lib/normalize');require('../lib/paths');require('../lib/hash');require('../lib/zip');
const E=require('../lib/export-selection'),D=require('../lib/structured-document'),C=require('../lib/csd-core'),P=require('../lib/conversation-package'),M=require('../lib/markdown'),A=require('../lib/manual-attachments'),T=require('../lib/csd-markup'),F=require('../lib/markdown-primitives'),N=require('../providers/chatgpt/normalize');
const source=['\\[E=mc^2\\]','\\[','\\begin{aligned}','a&=b \\\\','c&=d','\\end{aligned}','\\]','','Inline \\(x+1\\).','', '~~~text','\\[literal\\]','~~~'].join('\n');
const context={providerId:'claude',workspaceId:'scope',workspace:'QA',exportedAt:'2026-12-10T00:00:00Z',timeZone:'UTC'};
const r=(id,origin,placements)=>({id,name:id+'.png',origin,size:20,mime:'image/png',representation:'metadata_only',requestable:false,placements});
const chat={id:'conv',title:'Evidence fixture',branchNode:'a',messages:[{id:'q',role:'user',content:'Question'},{id:'a',role:'assistant',content:source}],completeness:{conversation:true,resources:false,metadata:true},resourceReferencesComplete:false,resourceInventoryComplete:true,resources:[r('known','unknown',[{chatId:'conv'}]),r('owned','generated',[{chatId:'conv',messageId:'a'}]),r('other','uploaded',[{chatId:'other'}]),r('other-branch','generated',[{chatId:'conv',messageId:'outside'}])]};
function unpack(buf){const b=Buffer.from(buf),out={};for(let at=0;b.readUInt32LE(at)===0x04034b50;){const method=b.readUInt16LE(at+8),len=b.readUInt32LE(at+18),n=b.readUInt16LE(at+26),e=b.readUInt16LE(at+28),name=b.subarray(at+30,at+30+n).toString(),start=at+30+n+e;out[name]=method===8?zlib.inflateRawSync(b.subarray(start,start+len)):b.subarray(start,start+len);at=start+len;}return out;}
(async()=>{
 const parsed=T.parse(source);assert.equal(parsed.filter(b=>b.type==='math').length,2);assert.equal(parsed.find(b=>b.type==='paragraph').children.find(x=>x.type==='inline_math').text,'x+1');assert.equal(parsed.find(b=>b.type==='code').text,'\\[literal\\]');
 assert.equal(T.parse('\\[\nmissing end')[0].closed,false);
 assert(F.markdownMath(source).includes('$$\nE=mc^2\n$$'));assert(F.markdownMath(source).includes('Inline $x+1$.'));assert(F.markdownMath(source).includes('~~~text\n\\[literal\\]\n~~~'));
 const tick=String.fromCharCode(96);assert.equal(F.markdownMath(tick+'\\(literal\\)'+tick),tick+'\\(literal\\)'+tick);
 const url='https://example.org/qa',marker='\uE200url\uE202'+url+'\uE202https\\://example.org/qa\uE201';
 assert.equal(N.rewriteReferences(marker,{}),'['+url+'](<'+url+'>)');
 for(const providerId of ['chatgpt','claude','fixture']){
  const ctx={...context,providerId},renderer=M.createRenderer({providerId,displayName:providerId,defaultSource:()=>'',mapSandboxLinks:F.mapSandboxLinks});
  const selected=P.prepare(chat,{context:ctx,selection:E.DEFAULTS});assert.deepEqual(selected.files.map(a=>a.resourceId),['known','owned']);
  assert(selected.files.every(a=>a.catalogOnly));const original=D.parse(D.serialize(selected.core.document));
  const plan=A.plan(chat,E.DEFAULTS,selected.files);let starts=0;
  for(const a of plan)await assert.rejects(A.receive(a,{transport:{start:async()=>starts++,close:async()=>{}},maxBytes:1024}),e=>e.code==='ATTACHMENT_UNAVAILABLE');
  assert.equal(starts,0);
  const result=await P.build({chat,selection:E.DEFAULTS,documentContext:ctx,documentFormat:'json',markdownRenderer:renderer,read:async()=>{throw Error('No speculative retrieval');},valid:()=>true,filename:'Evidence'});
  assert.equal(result.failed,2);assert(result.results.every(a=>a.status==='unavailable'&&a.code==='CATALOG_ONLY_UNVERIFIED'));
  const files=unpack(await result.blob.arrayBuffer());assert.deepEqual(Object.keys(files).sort(),['Evidence.csd.json','export-report.json']);
  const receipt=JSON.parse(files['export-report.json']);assert.equal(receipt.partial,true);assert.deepEqual(receipt.counts,{saved:0,unavailable:2,failed:0,skipped:0,cancelled:0});assert.equal(receipt.resource_coverage.inventory_complete,true);assert.equal(receipt.resource_coverage.references_complete,false);
  const d=D.parse(files['Evidence.csd.json'].toString());assert.equal(d.resourceCapture,'transfer_results');assert.equal(d.revision.semanticSha256,original.revision.semanticSha256);assert(d.sections.every(s=>s.status==='unavailable'&&!s.target));assert(!JSON.stringify(d).includes('other-branch'));
  const md=C.renderPortable(d,'markdown').text;assert(md.includes('Conversation resource inventory')&&md.includes('known.png')&&md.includes('original not verified')&&md.includes('$$\nE=mc^2\n$$'));assert(!md.includes('attachments/Generated/known.png'));
  assert.equal(P.prepare(chat,{context:ctx,selection:{...E.DEFAULTS,uploadedFiles:false}}).files.length,1);
  assert.equal(P.prepare(chat,{context:ctx,selection:{...E.DEFAULTS,generatedFiles:false,uploadedFiles:false}}).files.length,0);
  assert.equal(P.prepare(chat,{context:ctx,selection:{...E.DEFAULTS,completeConversation:false,conversationId:'conv',branchNode:'a',messageIds:['a']}}).files.length,0);
  const meta=P.prepare(chat,{context:ctx,selection:E.DEFAULTS,metadataOnly:true}).core.document;assert(meta.sections.every(s=>s.status==='not_requested'));assert.equal(meta.revision.semanticSha256,d.revision.semanticSha256);
 }
 assert.deepEqual(P.batchReport({selectionCount:1,prepared:1,failed:0}).attachment_counts,{saved:0,unavailable:0,failed:0,skipped:0,cancelled:0});
 console.log('PASS: catalog-only evidence and no speculative reads; common selection and reports, portable semantic hash, TeX source and presentation, URL label repair');
})().catch(e=>{console.error(e);process.exitCode=1;});
