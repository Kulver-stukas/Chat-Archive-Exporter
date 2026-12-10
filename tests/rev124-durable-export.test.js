'use strict';
// Real common job engine, IDB checkpoints, normalized catalog resource transport,
// original byte hash, scope authorization and delivery receipt. Only browser /
// remote I/O is mocked. No provider-specific scheduler is substituted.
const assert=require('node:assert/strict'),{createEnvironment}=require('./manual-fixtures');
const S=require('../contracts/storage-status'),E=require('../lib/export-selection');
const account='11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222';
const bytes=Buffer.from([0,128,255]);
function setup(){const e=createEnvironment();e.tabProvider='claude';e.scopeAccount=account;e.downloadState='in_progress';const item=e.chat(1,'Claude durable'),id=item.id;
 const resource={id:'resource-1',kind:'Conversation file',name:'fixture.bin',fileId:'f-1',representation:'original',requestable:true,size:3,mime:'application/octet-stream',origin:'generated',placements:[{chatId:id,messageId:'a'}]};
 const chat={...item,source:'https://claude.ai/chat/'+id,projectId:'',providerId:'claude',branchNode:'a',complete:true,completeness:{conversation:true,resources:true,metadata:true},messages:[{id:'q',role:'user',textContent:'Question'},{id:'a',role:'assistant',textContent:'SELECTED ANSWER',attachments:[{key:'file:f-1',fileId:'f-1',resourceId:'resource-1',name:'fixture.bin',origin:'generated',messageId:'a',sizeBytes:3,mimeType:resource.mime}]}],resources:[resource]};
 e.normalizedChats.set(id,chat);e.resourcePayloads.set(resource.id,{id:resource.id,representation:'original',bytes:3,mime:resource.mime,base64:bytes.toString('base64')});
 const opts={...e.opts('job-claude-durable-12345',[item],'download','current'),provider:'claude',accountId:account,documentFormat:'json',exportSelection:{...E.DEFAULTS,completeConversation:false,conversationId:id,branchNode:'a',messageIds:['a'],snapshot_sha256:E.selectionFingerprint(chat,['a'])}};
 const inspect=()=>e.C.inspect(account,'claude'),drain=async()=>{for(let i=0;i<24;i++){await e.C.tick();const j=await inspect();if(!j.active||['download_pending','download_failed','delivery_uncertain','waiting_for_tab','storage_error','error'].includes(j.status))return j;e.advance(70000);}return inspect();};return {e,chat,item,resource,opts,inspect,drain};}
(async()=>{
 let {e,chat,opts,inspect,drain}=setup();await e.submit(opts);assert.equal((await inspect()).provider,'claude');assert.equal(await e.C.inspect(e.account),null);
 await assert.rejects(e.C.cancel(opts.requestId,'chatgpt',account),/scope/);await assert.rejects(e.C.retry(opts.requestId,'claude','wrong'),/pending/);
 await assert.rejects(e.C.submit({...opts,accountId:account.replace('11111111','33333333')}),/scope/);
 // Simulate termination immediately after the atomic resource checkpoint.
 const stage=e.S.stage;let interrupted=false;e.S.stage=async(...args)=>{const r=await stage(...args);if(args[1]==='attachment:0'&&!interrupted){interrupted=true;throw Error('Simulated worker suspension after stage');}return r;};
 await e.C.tick();assert.equal((await inspect()).status,'retry_wait');assert(await e.S.entry(opts.requestId,'attachment:0'));
 e.normalizedChats.set(chat.id,{...chat,messages:[chat.messages[0],{...chat.messages[1],textContent:'CHANGED AFTER CAPTURE'}]});e.reload();e.advance(70000);let j=await drain();assert.equal(j.status,'download_pending',JSON.stringify(j));
 assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT').length,1);assert.equal(e.calls.filter(x=>x.type==='CAE_RESOURCE_READ').length,1);
 const entry=await e.S.entry(opts.requestId,'attachment:0');assert.deepEqual(Buffer.from(await entry.blob.arrayBuffer()),bytes);assert.equal(entry.attachmentResult.representation,'original');
 const doc=e.box.CAEStructuredDocument.parse(await(await e.S.entry(opts.requestId,'chat:'+chat.id)).blob.text());assert.equal(doc.identity.providerId,'claude');assert.equal(doc.identity.workspaceId,account);assert.equal(doc.messages.length,1);assert(doc.messages[0].children[0].text.includes('SELECTED ANSWER'));
 const report=JSON.parse(await(await e.S.entry(opts.requestId,'selection-report')).blob.text());assert.equal(report.provider,'claude');assert.equal(report.counts.saved,1);assert.equal(report.stored_bytes,3);assert.equal(e.downloads.length,1);
 e.reload();await e.C.startup();await e.C.tick();assert.equal(e.downloads.length,1);e.downloads[0].state='interrupted';await e.C.downloadChanged({id:1,state:{current:'interrupted'}});assert.equal((await inspect()).status,'download_failed');await e.C.retry(opts.requestId,'claude',account);j=await drain();assert.equal(j.status,'download_pending');assert.equal(e.downloads.length,2);assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT').length,1);e.downloads[1].state='complete';await e.C.downloadChanged({id:2,state:{current:'complete'}});assert.equal((await inspect()).deliveryOutcome,'download_completed');assert.equal((await e.S.entries(opts.requestId)).length,0);
 const diag=await e.box.CAEArchiveJobDiagnostics.inspect({provider:'claude',account,store:e.S,legacyProvider:'chatgpt',version:'0.2.2.40'});const traced=diag.jobs.find(x=>x.operation_id===opts.requestId);assert.equal(traced.delivery,'download_completed');assert.equal(traced.capture_evidence.length,1);assert(traced.transition_history.some(x=>x.status==='download_failed'));assert(traced.transition_history.some(x=>x.download_id===1));assert(traced.transition_history.some(x=>x.download_id===2));
 // No provider content read if scope changes before first capture.
 ({e,opts,inspect,drain}=setup());await e.submit(opts);e.scopeAccount='different';j=await drain();assert.equal(j.status,'waiting_for_tab');assert.equal(e.calls.filter(x=>x.type==='CAE_GET_CHAT').length,0);await e.C.cancel(opts.requestId,'claude',account);assert.equal((await drain()).status,'cancelled');assert.equal(e.downloads.length,0);
 // Batch capture coverage and unavailable resources remain independent.
 let f=setup();({e,opts,inspect,drain}=f);const second=e.chat(2,'Second conversation');e.normalizedChats.set(second.id,{...f.chat,id:second.id,title:second.title,complete:false,completeness:{conversation:true,resources:false,metadata:true},messages:[{id:'q2',role:'user',textContent:'SECOND'}],resources:[]});delete opts.exportSelection;opts.mode='all';opts.items.push(second);opts.documentFormat='markdown';await e.submit(opts);j=await drain();assert.equal(j.status,'download_pending',JSON.stringify(j));const batch=JSON.parse(await(await e.S.entry(opts.requestId,'batch-report')).blob.text());assert.equal(batch.selection_count,2);assert.equal(batch.prepared,2);assert.deepEqual(batch.capture_counts,{complete:1,incomplete:1,unknown:0});assert.equal(batch.browser_delivery,'not_yet_observed');assert.equal(batch.delivery_preparation_complete,true);
 // One archive record supplies either the existing v2 Markdown or a JSON projection.
 const core=e.box.CAECSDCore,record=core.archiveRecord(f.chat,{providerId:'claude',workspaceId:account,workspace:'Workspace test',exportedAt:'2026-12-10T12:00:00Z'});
 const renderer=e.box.CAEProviderJobProfiles.claude.renderer(),info={workspace:'Workspace test'};
 const projected=core.projectArchive(record,renderer,'markdown',info);
 assert.equal(projected.text,renderer.renderDocument(record.core,info));
 const json=core.projectArchive(record,null,'json');const portable=e.box.CAEStructuredDocument.parse(json.text);
 assert.equal(portable.identity.providerId,'claude');assert.equal(portable.identity.conversationId,f.chat.id);assert.equal(portable.revision.semanticSha256,record.revision.semanticSha256);
 // The same catalog owns status labels, codes and tones for both lists.
 assert.equal(S.chatKey({currency:'current',integrity:'modified'}),'local_edit');assert.equal(S.chatKey({currency:'current',integrity:'verified',captureComplete:false}),'partial_update');assert.equal(S.chatKey({currency:'current',integrity:'unverified'}),'unchecked');assert.equal(S.fileKey({local:'missing',eligible:true}),'file_missing');assert.equal(S.get('file_missing').tone,'danger');assert.equal(S.get('saved').tone,'success');assert.equal(S.fileKey({local:'indexed',conflict:true}),'conflict');
 console.log('PASS: Claude durable selection, original checkpoint resume, retry and delivery reconciliation, strict provider/workspace scope, partial batch coverage, common status catalog');
})().catch(e=>{console.error(e);process.exitCode=1;});
