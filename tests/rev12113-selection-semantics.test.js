'use strict';
// Reproduction of QA-0026A A04 using only invented provider fixtures.
const assert=require('node:assert/strict');
const G=require('../providers/chatgpt/normalize'),L=require('../providers/claude/normalize'),O=require('../lib/conversation-observation'),D=require('../lib/structured-document'),E=require('../lib/export-selection'),C=require('../lib/csd-core'),P=require('../lib/conversation-package'),H=require('../lib/csd-preview');
const id=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0'),cid=id(1),q1=id(2),a1=id(3),q2=id(4),a2=id(5),t2=id(6),org=id(90),workspace='fixture-workspace',time='2026-12-13T12:00:00Z';
const clone=x=>JSON.parse(JSON.stringify(x));
const hidden=id(7),sibling=id(8),labels=['FIXTURE_Q1','FIXTURE_A1','FIXTURE_Q2','FIXTURE_A2'];
function raw(p){
 if(p==='chatgpt'){
  const mapping={};const add=(id,parent,role,text,extra={})=>{mapping[id]={id,parent,children:[],message:{author:{role},status:'finished_successfully',create_time:1797163200,content:{content_type:'text',parts:[text]},...extra}};if(parent)mapping[parent].children.push(id);};
  add(q1,null,'user',labels[0]);add(a1,q1,'assistant',labels[1]);add(q2,a1,'user',labels[2]);add(a2,q2,'assistant',labels[3]);add(sibling,q2,'assistant','FIXTURE_SIBLING');
  return {conversation_id:cid,current_node:a2,title:'Turn fixture',create_time:1797163200,update_time:1797163200,mapping};
 }
 const m=(uuid,parent_message_uuid,sender,text)=>({uuid,parent_message_uuid,sender,content:[{type:'text',text}],created_at:time,...(sender==='assistant'?{stop_reason:'end_turn'}:{})});
 return {uuid:cid,current_leaf_message_uuid:a2,name:'Turn fixture',is_temporary:false,is_archived:false,project_uuid:null,created_at:time,updated_at:time,chat_messages:[m(q1,null,'human',labels[0]),m(a1,q1,'assistant',labels[1]),m(q2,a1,'human',labels[2]),m(a2,q2,'assistant',labels[3]),m(sibling,q2,'assistant','FIXTURE_SIBLING')]};
}
const ctx=p=>({providerId:p,workspaceId:workspace,conversationId:cid,workspace:'Fixture',timeZone:'UTC',exportedAt:time});
function observe(p,r,purpose='download'){
 if(p==='chatgpt'){const c=G.normalizeChat(r);if(purpose==='current')c.current={status:'complete',readOnly:true,branchSource:'provider'};return G.observeSelected(r,c,cid,workspace,purpose);}
 return L.observeSelected(r,purpose==='current'?L.current(r,cid,org):L.conversation(r,cid,org),cid,workspace,purpose);
}
const selection=(chat,ids,extra={})=>({...E.DEFAULTS,completeConversation:false,conversationId:chat.id,branchNode:chat.branchNode,messageIds:ids, ...extra});
const make=(p,obs,sel)=>P.prepareObservation(obs,{context:ctx(p),selection:sel,documentFormat:'json'}).core.document;
const view=d=>d.messages.map(m=>[m.messageId,m.turnOrder,m.promptState]);
function check(doc,expected,turnCount,omittedCount){
 assert.deepEqual(view(doc),expected);assert.deepEqual(D.parse(D.serialize(doc)),doc);
 const html=H.render(doc),md=C.renderPortable(doc).text;
 assert.equal((html.match(/class="turn"/g)||[]).length,turnCount);assert.deepEqual([...html.matchAll(/Turn (\d+)<\/p>/g)].map(m=>+m[1]),Array.from({length:turnCount},(_,i)=>i+1));
 assert.equal((html.match(/Prompt not included in this export\./g)||[]).length,omittedCount);assert.equal((md.match(/Prompt not included in this export\./g)||[]).length,omittedCount);
 assert(html.includes('<dt>Messages</dt><dd>'+expected.length+'</dd>'));assert.deepEqual([...html.matchAll(/Block (\d+)/g)].map(m=>+m[1]),Array.from({length:expected.length},(_,i)=>i+1));
 for(const m of doc.messages){assert(html.includes('id="'+m.id+'"')&&html.includes('href="#'+m.id+'"'));}
 return {html,md};
}
for(const p of ['chatgpt','claude']){
 const r=raw(p),obs=observe(p,r),chat=O.project(obs),cur=O.project(observe(p,r,'current'));
 assert.equal(chat.messages.find(m=>m.id===a2).parentId,q2);assert.equal(cur.messages.find(m=>m.id===a2).parentId,q2);
 const doc=make(p,obs,selection(chat,[q1,a2]));const {html,md}=check(doc,[[q1,0,'included'],[a2,1,'omitted']],2,1);
 for(const text of [html,md,D.serialize(doc)]){assert(text.includes(labels[0])&&text.includes(labels[3]));for(const x of [labels[1],labels[2],'FIXTURE_SIBLING'])assert(!text.includes(x));}
 assert.equal(doc.messages[1].parentId,q2);assert(doc.relations.some(x=>x.type==='parent'&&x.from===doc.messages[1].id&&x.state==='unresolved'));
 assert.equal(doc.completeness.conversation,null);assert.equal(doc.capture.complete,null);assert(P.decorateCapture(md,C.markdownView(doc).chat).includes('capture_complete: null'));
 check(make(p,obs,selection(chat,[a1,a2])),[[a1,0,'omitted'],[a2,1,'omitted']],2,2);
 check(make(p,obs,selection(chat,[a2])),[[a2,0,'omitted']],1,1);
 check(make(p,obs,selection(chat,[q2,a2])),[[q2,0,'included'],[a2,0,'included']],1,0);
 check(make(p,obs,{...E.DEFAULTS,questions:false,thinking:false,uploadedFiles:false,generatedFiles:false}),[[a1,0,'omitted'],[a2,1,'omitted']],2,2);
 // Reprojection cannot reinterpret A2 as Q1's response.
 const again=D.build(C.markdownView(doc).chat,{...ctx(p),selection:C.markdownView(doc).selection});assert.deepEqual(view(again),view(doc));
 const old=clone(doc);for(const m of old.messages){delete m.turnOrder;delete m.promptState;if(p==='chatgpt')m.parentId=null;}old.revision.semanticSha256=D.semanticHash(old);D.validate(old);
 assert.equal((H.render(old).match(/class="turn"/g)||[]).length,2);assert(H.render(old).includes('Prompt association not established.'));assert(C.renderPortable(old).text.includes('Prompt association not established.'));
 const malformed=clone(doc);malformed.messages[1].turnOrder=0;malformed.revision.semanticSha256=D.semanticHash(malformed);assert.throws(()=>D.validate(malformed),/projected turn membership/);
 // The fingerprint binds selected text to its turn and direct parent evidence.
 const fp=E.selectionFingerprint(chat,[a2]),changed=clone(chat);changed.messages.find(m=>m.id===a2).parentId=q1;assert.notEqual(E.selectionFingerprint(changed,[a2]),fp);
 const renamed=clone(chat);Object.assign(renamed.messages.find(m=>m.id===q2),{id:'different-prompt',sourceMessageId:'different-prompt'});assert.notEqual(E.selectionFingerprint(renamed,[a2]),fp);
 console.log(p,'QA-0026A A04 non-adjacent, answer-only, adjacent, category masks, parent relation, replay and stale selection PASS');
}
// An excluded work-log and a selected resource-only response must remain in
// the right turn, without leaking the unselected question or tool traffic.
const r=raw('chatgpt');r.mapping[t2]={id:t2,parent:q2,children:[a2],message:{author:{role:'assistant'},content:{content_type:'reasoning_recap',content:'Fixture work log'},metadata:{finished_duration_sec:3},create_time:1797163200}};r.mapping[a2].parent=t2;r.mapping[q2].children=[t2,sibling];
const withThinking=observe('chatgpt',r),ct=O.project(withThinking);
check(make('chatgpt',withThinking,selection(ct,[q1,t2,a2])),[[q1,0,'included'],[t2,1,'omitted'],[a2,1,'omitted']],2,1);
check(make('chatgpt',withThinking,selection(ct,[q1,t2,a2],{thinking:false})),[[q1,0,'included'],[a2,1,'omitted']],2,1);
const safe=raw('chatgpt');safe.mapping[hidden]={id:hidden,parent:q2,children:[a2],message:{author:{role:'assistant'},channel:'analysis',content:{content_type:'text',parts:['FIXTURE_PRIVATE']}}};safe.mapping[a2].parent=hidden;safe.mapping[q2].children=[hidden,sibling];const noHidden=observe('chatgpt',safe);assert(!JSON.stringify(noHidden).includes(hidden)&&!JSON.stringify(noHidden).includes('FIXTURE_PRIVATE'));assert(!O.project(noHidden).messages.find(m=>m.id===a2).parentId);
const fileChat={id:cid,branchNode:a2,title:'Files',messages:[{id:q1,role:'user',content:'Included question'},{id:a1,role:'assistant',content:'Excluded answer'},{id:q2,role:'user',content:'Excluded question'},{id:a2,role:'assistant',content:'',attachments:[{key:'file',fileId:'fixture-file',name:'resource.txt',origin:'generated'}]}]};
const files=D.build(fileChat,{...ctx('chatgpt'),selection:selection(fileChat,[q1,a2])});check(files,[[q1,0,'included'],[a2,1,'omitted']],2,1);assert.equal(files.messages[1].contentState,'resource_only');assert.equal(files.sections[0].ownerMessageId,a2);
for(const complete of [null,undefined,false,true]){const md=P.decorateCapture('---\ntitle: fixture\n---\n',{messages:[],complete});assert(md.includes('capture_complete: '+(complete==null?'null':complete)+'\n'));}
console.log('PASS: work-log/category isolation, no hidden parent leakage, resource-only turns and tri-state metadata');

// Exercise new live Download admission, durable staging and common rendering,
// not a renderer-only alternate route. Provider responses are synthetic.
(async()=>{
 const {createEnvironment}=require('./manual-fixtures');
 for(const p of ['chatgpt','claude'])for(const format of ['json','html','markdown']){
  const e=createEnvironment(),obs=observe(p,raw(p)),chat=O.project(obs),item={...e.chat(1),id:cid},sel=selection(chat,[q1,a2],{thinking:false,uploadedFiles:false,generatedFiles:false});
  e.tabProvider=p;e.scopeAccount=workspace;e.scopeCurrentId=cid;e.downloadState='in_progress';e.normalizedChats.set(cid,chat);e.observationOverride=()=>obs;
  const options={...e.opts('turn-selection-'+p+'-'+format,[item],'download','current'),provider:p,accountId:workspace,documentFormat:format,exportSelection:sel};
  const host=e.box.CAEArchiveJobs.create({registry:e.box.ChatArchiveProviders,manual:e.C,store:e.S});await host.command('export','submit',{...options,account:workspace});
  for(let i=0;i<24;i++){await e.C.tick();if((await e.C.inspect(workspace,p)).status==='download_pending')break;e.advance(70000);}
  const state=await e.C.inspect(workspace,p);assert.equal(state.status,'download_pending',JSON.stringify(state));
  const job=await e.S.get(options.requestId);assert.equal(job.capture_evidence[0].observation_sha256,obs.revision.semanticSha256);assert.equal(job.capture_evidence[0].capture_contract,'artifact_observation_v1');
  assert.equal(e.wireCalls.filter(x=>x.type==='CAE_OBSERVE_CONVERSATION').length,1);assert.equal(e.wireCalls.filter(x=>x.type==='CAE_GET_CHAT').length,0);assert.equal(e.root.children.size,0);
  const entry=await e.S.entry(options.requestId,'chat:'+cid);assert(entry);const text=await entry.blob.text();assert(text.includes(labels[0])&&text.includes(labels[3]));assert(!text.includes(labels[1])&&!text.includes(labels[2]));
  if(format==='json')assert.deepEqual(view(D.parse(text)),[[q1,0,'included'],[a2,1,'omitted']]);else assert(text.includes('Prompt not included in this export.'));
  if(format==='html')assert.equal((text.match(/class="turn"/g)||[]).length,2);if(format==='markdown'&&p==='claude')assert(text.includes('capture_complete: null'));
  console.log(p,format,'common Download selection PASS');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
