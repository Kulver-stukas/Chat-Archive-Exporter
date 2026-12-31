'use strict';
const assert=require('node:assert/strict');
require('../lib/hash');
require('../lib/csd-artifact');
const G=require('../providers/chatgpt/normalize');
const id='aaaaaaaa-1111-4222-8333-000000000001',q=id+'1',a=id+'2';
const voice={content_type:'real_time_user_audio_video_asset_pointer',audio_asset_pointer:{content_type:'audio_asset_pointer',asset_pointer:'sediment://file_testvoice',size_bytes:100},frames_asset_pointers:[]};
const text=text=>({content_type:'audio_transcription',text});
const node=(id,parent,role,parts)=>({id,parent,children:[],message:{id,author:{role},status:'finished_successfully',content:{content_type:'multimodal_text',parts}}});
function read(parts){
 const raw={conversation_id:id,create_time:1797076800,update_time:1797076801,current_node:a,mapping:{[q]:node(q,null,'user',parts),[a]:node(a,q,'assistant',[text('Voice answer')])}};
 raw.mapping[q].children=[a];
 const chat=G.normalizeChat(raw);
 Object.assign(chat,{archiveStateKnown:true,projectMembershipKnown:true,normalizerVersion:'fixture-v1'});
 for(const purpose of ['download','archive']){
  const selected=G.observeSelected(raw,chat,id,'fixture-workspace',purpose);
  assert.equal(selected.coverage.dialogue,G.observeConversation(raw,id,'fixture-workspace').coverage.dialogue);
 }
 return G.observeConversation(raw,id,'fixture-workspace',{scope:'observed_graph'});
}
const d=read([voice,text('Voice question')]);
assert.equal(d.coverage.dialogue,true);
assert.equal(d.coverage.originals,null);
assert.equal(d.content.data.admittedGraphComplete,true);
const messages=d.elements.map(x=>x.data.variants[0].value);
assert.match(JSON.stringify(messages),/Voice answer/);
assert.match(JSON.stringify(messages),/Voice question/);
assert.deepEqual(messages.flatMap(m=>m.attachments||[]).map(x=>x.mediaClass),['audio']);
for(const parts of [[voice],[voice,text(' ')],[voice,text('ok'),{content_type:'future_unknown'}],[{...voice,frames_asset_pointers:[{}]},text('ok')]])
 assert.equal(read(parts).coverage.dialogue,false);
console.log('PASS voice transcript, audio reference, incomplete and video controls');
const api=require('fs').readFileSync(require.resolve('../providers/chatgpt/api.js'),'utf8');
const guard=require('vm').runInNewContext('('+api.slice(api.indexOf('  function requireConversationTree'),api.indexOf('  async function getChat('))+')');
for(const k of ['has_previous_page','has_next_page'])assert.throws(()=>guard({messages:[],page_info:{[k]:true}}),{code:'CONVERSATION_PAGED'});
assert.throws(()=>guard({messages:[]}),{code:'GRAPH_UNAVAILABLE'});
guard({mapping:{}});
require('../ui/workspace-state');
(async()=>{
 const t={id,title:'T',updated:'2026-12-30T00:00:00Z',projectId:'',archived:false,containerObserved:true};
 const ev=CAEWorkspaceState.evidence(async()=>({schema:'cae.chat-evidence.v1',rows:[{id,state:'verified',revision:'r',summary:{...t,captureContract:null},coverage:{dialogue:true,graph:true}}]}),()=>true);
 await new Promise(resolve=>ev.observe([t],true,resolve));
 const p=ev.project(t,{requiredCaptureContract:'v'});
 assert.equal(p.captureCoverage.conversation,true);
 assert.equal(p.captureCoverage.graph,true);
 assert.equal(p.checks.contract,0);
 console.log('PASS pagination guard and migrated graph without selected path contract');
})();
