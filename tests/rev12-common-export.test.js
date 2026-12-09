'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
require('../lib/normalize');require('../lib/paths');require('../lib/hash');require('../lib/zip');
const E=require('../lib/export-selection'),D=require('../lib/structured-document'),C=require('../lib/csd-core'),P=require('../lib/conversation-package'),M=require('../lib/markdown'),U=require('../ui/state');
const fixed='2026-12-09T00:00:00Z',source='$$E = mc^2$$\n\n$$\nx^2\n$$\n\nVisit https://example.org/doc?q=1#x, then (https://example.org/a(b)).\n\n'+String.fromCharCode(96)+'https://example.org/code'+String.fromCharCode(96)+'\n\n~~~txt\nhttps://example.org/fence\n~~~\n\n<img src="https://example.org/track">';
const bytes=Uint8Array.from([1,2,3]),r={id:'r',fileId:'f',representation:'original',requestable:true,size:3,mime:'application/octet-stream',placements:[{chatId:'conv',messageId:'a'}]},file={key:'file:f',fileId:'f',resourceId:'r',origin:'generated',name:'test.bin',sizeBytes:3,mimeType:r.mime};
const chat={id:'conv',title:'Shared export',branchNode:'a',messages:[{id:'q',role:'user',content:'Question'},{id:'a',role:'assistant',content:source,attachments:[file]}],resources:[r]};
function unpack(buf){const b=Buffer.from(buf),out={};for(let at=0;b.readUInt32LE(at)===0x04034b50;){const method=b.readUInt16LE(at+8),len=b.readUInt32LE(at+18),n=b.readUInt16LE(at+26),e=b.readUInt16LE(at+28),name=b.subarray(at+30,at+30+n).toString(),start=at+30+n+e;out[name]=method===8?zlib.inflateRawSync(b.subarray(start,start+len)):b.subarray(start,start+len);at=start+len;}return out;}
(async()=>{
 let verified=0;const read=()=>P.readVerified({id:chat.id,verify:async()=>{verified++;},read:async()=>chat});assert.equal(await read(),chat);assert.equal(verified,2);await assert.rejects(P.readVerified({id:'wrong',verify:async()=>{},read:async()=>chat}),/identity/);
 for(const providerId of ['chatgpt','claude','fixture']){
  const context={providerId,workspace:'QA',workspaceId:'scope',timeZone:'UTC',exportedAt:fixed},renderer=M.createRenderer({providerId,displayName:providerId,defaultSource:()=>'',mapSandboxLinks:s=>s}),selection={...E.DEFAULTS,completeConversation:false,conversationId:'conv',branchNode:'a',messageIds:['a'],snapshot_sha256:E.selectionFingerprint(chat,['a'])};
  const prepared=P.prepare(chat,{selection,context,documentFormat:'json'}),doc=D.parse(D.serialize(C.publicDocument(prepared.core)));
  const blocks=doc.messages[0].children[0].blocks;assert.equal(blocks.filter(b=>b.type==='math').length,2);assert.equal(doc.messages[0].children[0].text,source);
  assert.deepEqual(doc.references.map(x=>x.url),['https://example.org/doc?q=1#x','https://example.org/a(b)']);
  assert(!JSON.stringify(doc).includes('PRIVATE'));
  assert.throws(()=>P.prepare({...chat,messages:[chat.messages[0],{...chat.messages[1],content:'edited'}]},{selection,context}),/changed/i);
  const result=await P.build({chat,selection,documentContext:context,documentFormat:'json',markdownRenderer:renderer,read:async()=>({id:'r',representation:'original',mime:r.mime,bytes:3,base64:Buffer.from(bytes).toString('base64')}),valid:()=>true,filename:P.basename(chat)});
  const files=unpack(await result.blob.arrayBuffer());assert.deepEqual(Object.keys(files).sort(),['Shared export [conv].csd.json','attachments/Generated/test.bin','export-report.json'].sort());
  const receipt=JSON.parse(files['export-report.json']);assert.equal(receipt.schema,'cae.selected-export-report.v1');assert.equal(receipt.provider,providerId);assert.equal(receipt.counts.saved,1);assert.equal(receipt.stored_bytes,3);assert.deepEqual(files['attachments/Generated/test.bin'],Buffer.from(bytes));
  const captured=D.parse(files['Shared export [conv].csd.json'].toString());assert.equal(captured.revision.semanticSha256,doc.revision.semanticSha256);
  const rendered=P.finalize(prepared.core,result.results,{renderer,format:'html'}).output.text;assert(rendered.includes('href="https://example.org/a(b)"')&&rendered.includes('<pre class="math">$$E = mc^2$$</pre>'));
  assert(!rendered.includes('href="https://example.org/track"'));
 }
 assert.equal(P.batchReport({selectionCount:2,prepared:1,failed:1,partial:true}).schema,'cae.conversation-zip-report.v1');
 let close=0;assert.equal(await U.acceptedExport({surface:'panel',keepOpen:true,autoClose:true,close:async()=>close++}),'retained');assert.equal(await U.acceptedExport({surface:'panel',autoClose:false,close:async()=>close++}),'retained');assert.equal(close,0);assert.equal(await U.acceptedExport({surface:'panel',autoClose:true,close:async()=>close++}),'closed');assert.equal(close,1);assert.equal(await U.acceptedExport({surface:'panel',autoClose:true,close:async()=>{throw Error('unsupported');}}),'close_failed');
 const context=vm.createContext({CAEConversationPackage:P,URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL:()=>{}},setTimeout:()=>1,clearTimeout:()=>{},chrome:{downloads:{}},console});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../ui/tools-service.js'),'utf8'),context);
 const tool=context.CAEUIDiagnosticExport;let calls=0;for(const state of ['complete','in_progress','interrupted','unobservable']){
  const receipt=await tool.downloadBlob(new Blob(['fixture']),'file.zip',{api:{download:async()=>{calls++;return 123;},search:async()=>state==='unobservable'?[]:[{id:123,state}]}});
  assert.equal(receipt.id,123);assert.equal(receipt.state,state);assert(tool.downloadStatus(receipt).includes('#123'));
 }
 await assert.rejects(tool.downloadBlob(new Blob(['fixture']),'file.zip',{api:{download:async()=>{calls++;throw Error('Browser rejected');}}}),/rejected/);assert.equal(calls,5);
 console.log('PASS: common provider-substitutable export preparation/finalization, exact typed markup, reports, bytes, verified reads, selection freeze, retained view, and browser receipt semantics');
})().catch(e=>{console.error(e);process.exitCode=1;});
