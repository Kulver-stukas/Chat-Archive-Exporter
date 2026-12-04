'use strict';
const assert=require('node:assert/strict');
const {createLibraryEnvironment,fid}=require('./library-job-fixtures');
(async()=>{
 const e=createLibraryEnvironment();
 const marker='\u3010123\u2020L3-L8\u3011',body='\u{1F4DA} Research '+marker+'\n';
 const citation={citation_format_type:'tether_v4',start_ix:[...body.slice(0,body.indexOf(marker))].length,end_ix:[...body.slice(0,body.indexOf(marker)+marker.length)].length,metadata:{title:'Example',url:'https://example.org/source'}};
 const N=e.box.ChatArchiveChatGPTNormalize;
 const input={attachment_content:body,widget_state:{status:'completed',report_message:{author:{role:'assistant'},content:{parts:[body]},metadata:{citations:[citation]}}}};
 const md=N.nativeResearchMarkdown(input);
 assert(md.includes('[Example](<https://example.org/source>)'),md);
 assert.throws(()=>N.nativeResearchMarkdown({...input,widget_state:{...input.widget_state,status:'running'}}),/Completed/);
 assert.throws(()=>N.nativeResearchMarkdown({...input,attachment_content:'wrong'}),/inconsistent/);
 e.rootRows=[e.node(1,'Denied.txt'),e.node(2,'Ordinary.txt'),e.node(3,'Research',{mime_type:'application/json',library_artifact_type:'deep_research_report',app_id:'chatgpt-deep-research',file_size_bytes:99})];
 e.blobs.set(fid(2),new TextEncoder().encode('abc'));e.blobs.set(fid(3),new TextEncoder().encode(md));
 e.assetMime[fid(3)]='text/markdown';
 e.assetErrors[fid(1)]=Object.assign(Error('Original HTTP 403'),{code:'SOURCE_HTTP',httpStatus:403});
 await e.start(false);await e.drainLib();
 const g=await e.guardedStore();try{
  const state=await e.L.monitor(e.account,true);assert.equal(state.enabled,true,'settings accepted without writer');
  assert.equal((await e.L.monitor(e.account,false)).enabled,false);
  assert.equal((await e.L.monitor(e.account,true)).enabled,true);
 }finally{await g.release();}
 e.reload();assert.equal((await e.L.inspect(e.account)).enabled,true,'policy survives worker restart');
 await e.L.submitArchive({accountId:e.account,ids:[1,2,3].map(n=>'file:'+fid(n)),tabId:1});
 const result=await e.drainLib();assert.equal(result.job.status,'complete',JSON.stringify(result.job));
 assert.deepEqual(result.report.results.map(x=>x.status),['failed','saved','saved']);
 assert.equal(result.report.results[0].http_status,403);assert.equal(result.enabled,true);
 const report=result.report.results[2];assert.equal(report.representation,'native_markdown');assert.match(report.local_path,/\.md$/);assert.equal(await e.read(report.local_path),md);
 assert.equal(report.bytes,Buffer.byteLength(md));
 assert(e.libCalls.some(c=>c.type==='CAE_ASSET_START'&&c.fileId===fid(3)&&c.resourceContext?.nativeLibraryId===e.rootRows[2].id));
 console.log('PASS: nonblocking durable Library settings, isolated 403, native report selection, citation positions, verified Markdown bytes');
})().catch(e=>{console.error(e);process.exitCode=1;});
