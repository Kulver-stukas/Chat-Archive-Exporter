'use strict';
const assert=require('node:assert/strict');
const G=require('../providers/chatgpt/normalize'),L=require('../providers/claude/normalize'),A=require('../contracts/artifact-observation'),O=require('../lib/conversation-observation'),X=require('../lib/csd-artifact'),D=require('../lib/structured-document'),C=require('../lib/csd-core'),E=require('../lib/export-selection'),P=require('../lib/conversation-package'),H=require('../lib/csd-preview');
const id=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0'),cid=id(1),q=id(2),a=id(3),s=id(4),org=id(90),workspace='fixture-workspace',time='2026-12-12T12:00:00Z';
const clone=x=>JSON.parse(JSON.stringify(x));
const makeText=(p,text)=>p==='chatgpt'?text:{type:'text',text};
const block=(p,type,fields={})=>({[p==='chatgpt'?'content_type':'type']:type,...fields});
function raw(p,parts,sibling=[makeText(p,'Unselected sibling')]){
 if(p==='chatgpt'){
  const node=(id,parent,role,parts)=>({id,parent,children:id===q?[a,s]:[],message:{author:{role},status:'finished_successfully',content:{content_type:role==='user'?'text':'multimodal_text',parts}}});
  return {conversation_id:cid,current_node:a,title:'Capture fixture',create_time:1797076800,update_time:1797076800,mapping:{[q]:node(q,null,'user',['Question']),[a]:node(a,q,'assistant',parts),[s]:node(s,q,'assistant',sibling)}};
 }
 return {uuid:cid,current_leaf_message_uuid:a,name:'Capture fixture',is_temporary:false,is_archived:false,project_uuid:null,created_at:time,updated_at:time,chat_messages:[{uuid:q,parent_message_uuid:null,sender:'human',content:[{type:'text',text:'Question'}],created_at:time},{uuid:a,parent_message_uuid:q,sender:'assistant',content:parts,stop_reason:'end_turn',created_at:time},{uuid:s,parent_message_uuid:q,sender:'assistant',content:sibling,stop_reason:'end_turn',created_at:time}]};
}
function observe(p,r,purpose='download'){
 if(p==='chatgpt'){const c=G.normalizeChat(r);if(purpose==='current')c.current={status:'complete',readOnly:true,branchSource:'provider'};return G.observeSelected(r,c,cid,workspace,purpose);}
 return L.observeSelected(r,purpose==='current'?L.current(r,cid,org):L.conversation(r,cid,org),cid,workspace,purpose);
}
const graph=(p,r)=>p==='chatgpt'?G.observeConversation(r,cid,workspace,{scope:'observed_graph'}):L.observeConversation(r,cid,workspace,org,{scope:'observed_graph'});
const ctx=p=>({providerId:p,workspaceId:workspace,conversationId:cid,workspace:'Fixture',timeZone:'UTC',exportedAt:time});
const render=(obs,p,selection)=>{const prepared=P.prepareObservation(obs,{context:ctx(p),selection,documentFormat:'json'}),d=prepared.core.document;return {d,json:D.serialize(d),html:H.render(d),md:C.renderPortable(d).text};};
const card=(p,v)=>block(p,'future_card',{items:[{label:v}]});
const parts=(p,x)=>[makeText(p,'before'),...(x?[x]:[]),makeText(p,'after')];
function htmlFixture(p){return D.build({id:cid,title:'HTML fixture',branchNode:a,messages:[{id:q,role:'user',content:'Prompt'},{id:s,role:'thinking',content:'Excluded'},{id:a,role:'assistant',content:'Answer'}]},{...ctx(p),selection:{thinking:false}});}
if(process.argv.includes('--baseline')){
 for(const p of ['chatgpt','claude']){
  const [x,y,plain]=['CARD_A','CARD_B',null].map(v=>observe(p,raw(p,parts(p,v?card(p,v):null))));
  const html=H.render(htmlFixture(p));
  assert.equal(x.coverage.dialogue,p==='chatgpt');assert.equal(x.revision.semanticSha256,y.revision.semanticSha256);
  assert.equal(JSON.stringify(x)===JSON.stringify(plain),p==='chatgpt');assert(!JSON.stringify(x).includes('CARD_A'));
  assert(html.includes('<dt>Messages</dt><dd>3</dd>'));assert(html.includes('Block 1')&&html.includes('Block 3'));
  console.log(p,JSON.stringify({dialogue:x.coverage.dialogue,answer:O.project(x).messages.at(-1).content,sameAsPlain:JSON.stringify(x)===JSON.stringify(plain),sameSemantic:x.revision.semanticSha256===y.revision.semanticSha256,htmlMessages:3,htmlBlocks:[1,3]}));
 }
 process.exit(0);
}
const retained=(p,label)=>block(p,'cae_fixture_visible_label',{visibility:'user_visible',label});
const answer=o=>O.project(o).messages.find(m=>m.role==='assistant');
const labelA='CAE_FIXTURE_A',labelB='CAE_FIXTURE_B';
const marker=A.FRAGMENT_NOTICE;
for(const p of ['chatgpt','claude']){
 const [x,y,plain]=['CARD_A','CARD_B',null].map(v=>observe(p,raw(p,parts(p,v?card(p,v):null))));
 assert.equal(x.coverage.dialogue,false);assert.equal(x.revision.semanticSha256,y.revision.semanticSha256);assert.notEqual(x.revision.semanticSha256,plain.revision.semanticSha256);
 const m=answer(x);assert(m.content.indexOf('before')<m.content.indexOf(marker)&&m.content.indexOf(marker)<m.content.indexOf('after'));assert.deepEqual(m.sourceFragments,[A.sourceFragment([1],'unresolved','unsupported_part')]);
 const only=observe(p,raw(p,[card(p,'CARD_ONLY')]));assert.equal(only.coverage.dialogue,false);assert(answer(only).content.includes(marker));
 assert(!JSON.stringify(x).includes('CARD_A'));console.log(p,'N01 PASS');
 const samples=[labelA,labelB].map(v=>observe(p,raw(p,parts(p,retained(p,v)))));
 assert.equal(answer(samples[0]).content,answer(samples[1]).content);assert.notEqual(samples[0].revision.semanticSha256,samples[1].revision.semanticSha256);
 const a0=answer(samples[0]);assert.equal(a0.sourceFragments[0].representation.label,labelA);assert.equal(a0.sourceFragments[0].ordinal[0],1);
 const repeated=observe(p,raw(p,[block(p,'text',{text:'',parts:[makeText(p,'first'),retained(p,labelA),retained(p,labelB),makeText(p,'last')].map(v=>p==='claude'&&typeof v==='string'?{type:'text',text:v}:v)})]));
 assert.deepEqual(answer(repeated).sourceFragments.map(f=>f.ordinal),[[0,1],[0,2]]);assert.deepEqual(answer(repeated).sourceFragments.map(f=>f.representation.label),[labelA,labelB]);
 assert(answer(repeated).content.includes('first')&&answer(repeated).content.includes('last'));
 const saved=X.parse(X.serialize(X.encode(repeated)));assert.deepEqual(X.project(saved).messages.find(m=>m.role==='assistant').sourceFragments,answer(repeated).sourceFragments);
 const rs=render(samples[0],p),rt=render(samples[1],p);assert.equal(rs.md,rt.md);assert.notEqual(rs.d.revision.semanticSha256,rt.d.revision.semanticSha256);
 const fr=rs.d.messages.find(m=>m.role==='assistant').sourceFragments[0];assert.equal(fr.source.representation.label,labelA);assert.equal(fr.href,'#'+rs.d.messages.find(m=>m.role==='assistant').id);assert.deepEqual(D.parse(rs.json),rs.d);console.log(p,'N02 PASS');
 const unsafe=v=>[block(p,'future_card',{text:v,items:[{label:v}],asset_pointer:'file-service://'+v}),block(p,'text',{visibility:'hidden',text:v}),block(p,'cae_fixture_visible_label',{visibility:'user_visible',label:labelA,private:v}),retained(p,'CAE_FIXTURE_'+v.repeat(100))];
 const u=observe(p,raw(p,unsafe('PRIVATE_ALPHA'))),v=observe(p,raw(p,unsafe('PRIVATE_BETA')));assert.equal(u.revision.semanticSha256,v.revision.semanticSha256);
 for(const o of [u,v]){const r=render(o,p);for(const t of [JSON.stringify(o),r.json,r.md,r.html]){assert(!t.includes('PRIVATE_ALPHA')&&!t.includes('PRIVATE_BETA')&&!t.includes(labelA));}assert.equal(o.coverage.dialogue,false);}
 assert.throws(()=>observe(p,raw(p,Array.from({length:257},()=>card(p,'X')))),e=>e.code==='OBSERVATION_LIMIT');
 const forged=clone(samples[0]);forged.extensions.find(e=>e.type===A.FRAGMENT).data.fragment.representation.extra='PRIVATE_ALPHA';assert.throws(()=>A.make({...forged,providerUpdated:forged.revision.providerUpdated}),/Unadmitted source representation/);console.log(p,'N03 PASS');
 const current=observe(p,raw(p,parts(p,retained(p,labelA))),'current');assert.deepEqual(answer(current).sourceFragments,a0.sourceFragments);assert.equal(answer(current).content,a0.content);
 const selection={completeConversation:false,conversationId:cid,branchNode:a,messageIds:[q]};
 const hidden=render(samples[0],p,selection),normal=render(plain,p,selection);
 for(const r of [hidden,normal]){assert(!r.json.includes(labelA)&&!r.md.includes(marker)&&!r.html.includes(marker));assert.equal(r.d.messages.length,1);assert.equal(r.d.completeness.conversation,null);}
 assert.deepEqual(hidden.d.messages,normal.d.messages);assert.equal(hidden.html,normal.html);assert.equal(hidden.md,normal.md);
 const g1=graph(p,raw(p,parts(p,retained(p,labelA)),[retained(p,'CAE_FIXTURE_SIBLING_A')])),g2=graph(p,raw(p,parts(p,retained(p,labelA)),[retained(p,'CAE_FIXTURE_SIBLING_B')]));
 assert.notEqual(g1.revision.semanticSha256,g2.revision.semanticSha256);assert.equal(render(g1,p).json,render(g2,p).json);assert(!render(g1,p).json.includes('CAE_FIXTURE_SIBLING_A'));
 assert.notEqual(E.selectionFingerprint(O.project(samples[0]),[a0.id]),E.selectionFingerprint(O.project(samples[1]),[a0.id]));
 const legacy=htmlFixture(p),full=D.build({id:cid,title:'HTML fixture',branchNode:a,messages:[{id:q,role:'user',content:'Prompt'},{id:s,role:'thinking',content:'Excluded'},{id:a,role:'assistant',content:'Answer'}]},{...ctx(p)});
 for(const mask of [[1],[0],[2],[0,1],[1,2]]){const d=clone(full);for(const j of mask)d.messages[j].contentState='excluded';const h=H.render(d),count=3-mask.length;assert(h.includes('<dt>Messages</dt><dd>'+count+'</dd>'));assert.deepEqual([...h.matchAll(/Block (\d+)/g)].map(m=>+m[1]),Array.from({length:count},(_,i)=>i+1));for(const j of mask)assert(!h.includes('id="'+d.messages[j].id+'"')&&!h.includes('href="#'+d.messages[j].id+'"'));}
 assert(H.render(legacy).includes('<dt>Messages</dt><dd>2</dd>'));assert(!H.render(legacy).includes('Block 3'));console.log(p,'N04 PASS');
 const before=X.serialize(saved),edited=X.editTitle(saved,'Edited',()=>false);assert.deepEqual(edited.artifact.extensions,saved.artifact.extensions);assert.deepEqual(edited.artifact.relations,saved.artifact.relations);
 const decoded=X.project(X.parse(X.serialize(edited))).messages.find(m=>m.role==='assistant').sourceFragments.map(f=>{assert.equal(f.representation.type,'cae.fixture.visible_label');assert.equal(f.representation.version,1);return f.representation.label;});assert.deepEqual(decoded,[labelA,labelB]);assert.equal(X.serialize(saved),before);console.log(p,'N05 PASS');
 if(process.env.CAE_FIDELITY_EVIDENCE){const fs=require('fs'),dir=process.env.CAE_FIDELITY_EVIDENCE;fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(dir+'/'+p+'-artifact.json',before);fs.writeFileSync(dir+'/'+p+'-selected.json',rs.json);}
}
assert.equal(P.captureStatus({complete:true,completeness:{conversation:true,resources:null,metadata:true}}),'unknown');assert.equal(P.captureStatus({complete:true,completeness:{conversation:false,resources:true,metadata:true}}),'incomplete');
console.log('PASS: source fidelity, independent coverage, scoped projection, legacy HTML counters and offline decode');
// Both registered production providers through the common durable Download
// controller, using sanitized adapter outputs instead of live HTTP transport.
(async()=>{
 const {createEnvironment}=require('./manual-fixtures');
 for(const p of ['chatgpt','claude']){
  const e=createEnvironment(),item={...e.chat(1),id:cid},observation=observe(p,raw(p,parts(p,retained(p,labelA))));
  e.tabProvider=p;e.scopeAccount=workspace;e.scopeCurrentId=cid;e.downloadState='in_progress';e.normalizedChats.set(cid,O.project(observation));e.observationOverride=()=>observation;
  const options={...e.opts('fidelity-download-'+p,[item],'download','current'),provider:p,accountId:workspace,documentFormat:'json'};
  const host=e.box.CAEArchiveJobs.create({registry:e.box.ChatArchiveProviders,manual:e.C,store:e.S});
  await host.command('export','submit',{...options,account:workspace});
  for(let i=0;i<24;i++){await e.C.tick();if((await e.C.inspect(workspace,p)).status==='download_pending')break;e.advance(70000);}
  const state=await e.C.inspect(workspace,p);assert.equal(state.status,'download_pending',JSON.stringify(state));
  const job=await e.S.get(options.requestId);assert.equal(job.capture_evidence[0].observation_sha256,observation.revision.semanticSha256);assert.equal(job.capture_evidence[0].capture_contract,'artifact_observation_v1');
  assert.equal(e.wireCalls.filter(x=>x.type==='CAE_OBSERVE_CONVERSATION').length,1);assert.equal(e.wireCalls.filter(x=>x.type==='CAE_GET_CHAT').length,0);assert.equal(e.root.children.size,0);
  const out=await e.S.entry(options.requestId,'chat:'+cid);assert(out);const doc=D.parse(await out.blob.text());assert.equal(doc.completeness.conversation,false);assert.equal(doc.messages.find(m=>m.role==='assistant').sourceFragments[0].source.representation.label,labelA);
  console.log(p,'common Download route PASS');
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
