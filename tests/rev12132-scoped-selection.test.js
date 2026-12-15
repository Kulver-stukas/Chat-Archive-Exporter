'use strict';
const assert=require('node:assert/strict');
const E=require('../lib/export-selection'),D=require('../lib/structured-document'),C=require('../lib/csd-core'),P=require('../lib/conversation-package'),O=require('../lib/conversation-observation');
require('../lib/hash');
const {createEnvironment}=require('./manual-fixtures');
const id='aaaaaaaa-1111-4222-8333-000000000001',at='2026-12-13T12:00:00Z',account='fixture-workspace';
const a=(key,fileId,name,origin,messageId,extra={})=>({key,fileId,name,origin,messageId,sizeBytes:3,mimeType:'text/plain',...extra});
function fixture(){return {id,title:'Independent selection',branchNode:'a2',updated:at,created:at,archived:false,archiveStateKnown:true,projectMembershipKnown:true,projectId:'',complete:false,completeness:{conversation:true,resources:false,metadata:true},resourceReferencesComplete:true,resourceInventoryComplete:true,warnings:[],messages:[
 {id:'q1',role:'user',content:'PROMPT',attachments:[a('same','file-one','duplicate.txt','uploaded','q1'),a('two','file-two','duplicate.txt','uploaded','q1')]},
 {id:'a1',role:'assistant',content:'ANSWER [download](sandbox:/mnt/data/private.txt) and [reference](https://example.org/ref)',attachments:[a('three',null,'private.txt','generated','a1',{sandboxPath:'/mnt/data/private.txt'}),a('four','file-four','image.png','generated','a1')]},
 {id:'q2',role:'user',content:'OTHER PROMPT',attachments:[a('same','file-one','duplicate.txt','uploaded','q2')]},
 {id:'a2',role:'assistant',content:'',textContent:'',attachments:[a('five','file-five','result.png','generated','a2')]}
 ]};}
const chat=fixture(),rows=E.choices(chat,E.DEFAULTS),pick=(text,files,c=chat)=>E.choiceProjection(c,E.DEFAULTS,new Set(text),new Set(files)).intent;
assert.equal(rows[3].textIds.length,0);assert.equal(rows[0].files.length,2);assert.notEqual(rows[0].files[0].id,rows[2].files[0].id);
assert.equal(E.attachmentId(chat.messages[0],{...chat.messages[0].attachments[0],relationship:'conversation_local_resource',resourceId:null}),E.attachmentId(chat.messages[0],{...chat.messages[0].attachments[0],relationship:'conversation_local_resource',resourceId:'catalog-enrichment'}));
const onlyText=pick(['q1','a1'],[]),one=pick([], [rows[0].files[1].id]),mix=pick(['a1'],[rows[0].files[1].id]),shared=pick([], [rows[0].files[0].id,rows[2].files[0].id]);
assert.equal(E.attachments(chat,onlyText).length,0);assert.deepEqual(E.attachments(chat,one).map(x=>x.fileId),['file-two']);assert.equal(E.attachments(chat,shared).length,1);assert.equal(E.attachments(chat,shared)[0].keys.length,2);
assert.throws(()=>E.validate(chat,{...one,attachmentIds:[rows[2].files[0].id]}),/Selected content or file occurrence/);
const changed=structuredClone(chat);changed.messages[0].attachments[1].fileId='changed';assert.throws(()=>E.validate(changed,one),/Selected message content changed/);
for(const providerId of ['chatgpt','claude']){
 const context={providerId,workspaceId:account,conversationId:id,workspace:'Fixture',timeZone:'UTC',exportedAt:at};
 const obs=O.captureSelected({identity:{providerId,workspaceId:account,kind:O.KIND,artifactId:id,namespace:null},chat,sourceIds:chat.messages.map(m=>m.id),purpose:'download'}),view=O.project(obs);
 for(const sel of [onlyText,one,mix,shared,pick([],[rows[3].files[0].id])]){
  const prepared=P.prepareObservation(obs,{context,selection:sel,metadataOnly:false}),doc=prepared.core.document;D.validate(doc);assert.deepEqual(D.parse(D.serialize(doc)),doc);
  const chosen=E.attachments(view,sel);assert.equal(doc.sections.filter(s=>s.type==='attachment').length,sel.attachmentIds.length);assert.deepEqual(doc.selection.requested.attachmentIds,sel.attachmentIds);
  const results=chosen.map((x,i)=>({key:x.key,keys:x.keys,fileId:x.fileId,status:'saved',representation:'original',bytes:3,sha256:'a'.repeat(64),localPath:'attachments/Generated/chosen-'+i+'.txt'}));
  const finalized=C.withTransfers(prepared.core,results),v=C.markdownView(finalized).chat;D.validate(finalized.document);
  const r=P.selectedReport({chat:v,provider:providerId,selection:sel,results});assert.equal(r.partial,false);assert.equal(r.requested_coverage.outcome,'complete');
  if(sel.attachmentIds.length){assert.equal(P.requestedCoverage(v,[]).files,'partial');assert.equal(P.requestedCoverage(v,results.map(x=>({...x,representation:'extracted_text'}))).files,'partial');}
  const text=C.renderPortable(finalized.document).text,html=C.renderPortable(finalized.document,'html').text,json=D.serialize(finalized.document);
  for(const s of [text,html,json]){if(sel===onlyText){assert(!s.includes('sandbox:/mnt/data/private.txt'));assert(!s.includes('image.png'));assert(s.includes('https://example.org/ref'));}if(sel===one){assert(!s.includes('PROMPT'));assert(!s.includes('file-one'));assert(!s.includes('ANSWER'));}if(sel===mix)assert(!s.includes('PROMPT')&&s.includes('ANSWER'));}
 }
}
// Common UI action and stable choices: deselection does not get reset by a category mask or ordinary append.
const state=E.initialChoices(chat,true);E.changeChoices(chat,E.DEFAULTS,state.text,state.files,'files');assert.equal(state.text.size,0);assert.equal(state.files.size,6);state.files.delete(rows[0].files[0].id);
const after=structuredClone(chat);after.messages.push({id:'q3',role:'user',content:'New'});after.branchNode='q3';const kept=E.reconcileChoices(chat,after,state.text,state.files,new Set());assert.equal(kept.files.size,5);assert(!kept.files.has(rows[0].files[0].id));
// True common manual-job admission/staging for both providers, explicit file-only or text-only choice, no Vault writes.
(async()=>{for(const provider of ['chatgpt','claude'])for(const kind of ['text','file']){
 const e=createEnvironment(),src=fixture();src.resources=[{id:'res-two',fileId:'file-two',name:'duplicate.txt',kind:'file',origin:'uploaded',size:3,mime:'text/plain',representation:'original',requestable:true,placements:[{chatId:id,messageId:'q1'}]}];src.messages[0].attachments[1].resourceId='res-two';
 const obs=O.captureSelected({identity:{providerId:provider,workspaceId:account,kind:O.KIND,artifactId:id,namespace:null},chat:src,sourceIds:src.messages.map(m=>m.id),purpose:'download'}),v=O.project(obs);const sel=kind==='text'?pick(['q1','a1'],[],v):pick([],[E.choices(v,E.DEFAULTS)[0].files[1].id],v);
 e.tabProvider=provider;e.scopeAccount=account;e.scopeCurrentId=id;e.downloadState='in_progress';e.normalizedChats.set(id,v);e.observationOverride=()=>obs;e.blobs.set('file-two',Uint8Array.from([1,2,3]));
 const item={...e.chat(1),id},options={...e.opts('scope-'+provider+'-'+kind+'-001',[item],'download','current'),provider,accountId:account,documentFormat:'json',exportSelection:sel};
 const host=e.box.CAEArchiveJobs.create({registry:e.box.ChatArchiveProviders,manual:e.C,store:e.S});await host.command('export','submit',{...options,account});
 // Changing caller-owned arrays after admission must not alter the accepted job.
 sel.textMessageIds.splice(0);sel.attachmentIds.splice(0);sel.messageIds.splice(0);
 for(let i=0;i<24;i++){await e.C.tick();if((await e.C.inspect(account,provider)).status==='download_pending')break;e.advance(70000);}
 const st=await e.C.inspect(account,provider);assert.equal(st.status,'download_pending',JSON.stringify(st));const job=await e.S.get(options.requestId),entry=await e.S.entry(options.requestId,'chat:'+id);assert(entry);const out=D.parse(await entry.blob.text());assert.equal(e.root.children.size,0);
 if(kind==='text'){assert.equal(job.attachmentJobs.length,0);assert.equal(out.sections.filter(x=>x.type==='attachment').length,0);assert.equal(job.requested_selection_result.text,'complete');assert.equal(job.requested_selection_result.files,'not_requested');assert.equal(job.package_partial,false);}
 else {assert.equal(job.attachmentJobs.length,1);assert.equal(job.attachmentJobs[0].fileId,'file-two');assert(!JSON.stringify(out).includes('PROMPT'));assert.equal(out.sections.filter(x=>x.type==='attachment').length,1);}
 assert.equal(e.wireCalls.filter(x=>x.type==='CAE_OBSERVE_CONVERSATION').length,1);console.log('PASS common job',provider,kind);
 }console.log('PASS: independent per-occurrence selection, CSD/MD/HTML, text/attachment scope, deduplication, stale choices and durable admission');})().catch(e=>{console.error(e);process.exitCode=1;});
