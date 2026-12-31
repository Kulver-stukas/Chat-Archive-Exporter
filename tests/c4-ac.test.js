'use strict';
// Exercise the actual ChatGPT renderer, view, tree, event and evidence chain.
// Supply only tab, transport, projection inputs and a minimal DOM.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const base=path.resolve(process.argv[2]||__dirname+'/..');
const source=fs.readFileSync(path.join(base,'panel.js'),'utf8');
const start=source.indexOf('  function refreshSelectionUi(){'),end=source.indexOf('  function showCachedChatList',start);
assert(start>=0&&end>start);
class Element{
 constructor(){this.dataset={};this.children=[];this.classList={toggle(){}}}
 replaceChildren(){this.children=[]}
 setAttribute(k,v){this[k]=v}
 contains(){return false}
 append(...items){this.children.push(...items)}
 addEventListener(name,cb){this[name]=cb}
 find(fn){if(fn(this))return this;for(const n of this.children){const found=n.find?.(fn);if(found)return found}}
}
const elements={},get=id=>elements[id]??=new Element();
globalThis.document={getElementById:get,createElement:()=>new Element()};
globalThis.CAEUIState={selection:()=>({})};
globalThis.CAEPageController={projects:()=>[],policy:()=>null};
globalThis.ChatArchiveSort={compareChats:()=>0};
for(const f of ['contracts/pages','contracts/storage-status','ui/tree','ui/archive-views','ui/page-views','ui/workspace-state'])require(path.join(base,f));
async function run(mode){
 const iso=n=>new Date(Date.UTC(2026,11,31)+n).toISOString(),accountId='workspace',id='controlled-001';
 const c={id,title:'T',updated:iso(mode==='changed'?90000:0),archived:false,containerObserved:true};
 const state={scope:{accountId,currentId:'another-chat'},listAccountId:accountId,listSource:'live_api',port:{},tab:{id:7},
  chats:[c],selected:new Set(),selectedProjects:new Set(),collapsed:new Set(),listComplete:false};
 const row={id,state:'verified',revision:'r',semantic:'a'.repeat(64),summary:{...c,updated:iso(3000),captureContract:'v'}};
 let calls=0,sessions=0,heads=0;
 const evidence=CAEWorkspaceState.evidence(async()=>{heads++;return {schema:'cae.chat-evidence.v1',rows:[row]}},()=>true);
 const env={state,globalThis,contextGeneration:1,historyUI:{...evidence,ready:()=>true},$:get,selectionReady:()=>true,
  openConfigurationProject(){},status(){},sourceTabId:mode==='options'?7:null,legacyDescriptor:{id:'chatgpt',dialogueCaptureRevision:'v'},
  providers:{resolve:()=>({id:'chatgpt'}),verified:s=>s.accountId===accountId},
  chrome:{tabs:{query:async()=>[{id:mode==='tab'?8:7}],get:async id=>({id})}},
  visibleWorkspaceChats:()=>state.chats,chatProjection:item=>evidence.project(item,{requiredCaptureContract:'v',container:{kind:'root',id:'all',label:'All'}}),
  readPage:{session:async()=>({accountId:++sessions===2&&mode==='account'?'other':accountId}),
   observation:async req=>{calls++;assert.deepEqual(JSON.parse(JSON.stringify(req)),{chat:{id},expectedAccountId:accountId,scope:'selected_path',purpose:'archive'});
    if(mode==='reload')state.chats=[c];
    return {revision:{providerUpdated:mode==='changed'?c.updated:row.summary.updated,semanticSha256:row.semantic}}}
  }};
 globalThis.CAEConversationObservation={readProjection:async o=>{
  assert.deepEqual([o.providerId,o.workspaceId,o.conversationId,o.purpose],['chatgpt',accountId,id,'archive']);
  return {observation:await o.read()};
 }};
 const target=get('groupList'),button=()=>target.find(n=>n.textContent==='Verify with provider');
 const check=()=>JSON.parse(target.find(n=>n.dataset.revisionCheck).dataset.revisionCheck);
 vm.runInNewContext(source.slice(start,end)+'\nfunction refreshSelectionUi(){}\nrenderChats()',env);
 await new Promise(r=>setImmediate(r));
 assert.equal(check().bits,'1001');assert.equal(calls+sessions,0);
 assert(button()&&!button().disabled,'Missing ChatGPT Verify with provider button');
 if(mode==='stale')env.contextGeneration++;
 if(mode==='cached')state.listSource='saved';
 const action=button().click();
 if(!['cached','stale'].includes(mode))assert(button().disabled);
 await action;
 const matched=['matched','options'].includes(mode);
 assert.equal(calls,['tab','cached','stale'].includes(mode)?0:1);
 assert.equal(heads,matched||mode==='changed'?2:1);
 assert.equal(check().bits,matched?'1010':'1001');
 if(matched){assert.equal(check().detail,'matched');assert(!button())}
 if(mode==='changed')assert.equal(check().detail,'changed');
 if(['tab','account','reload'].includes(mode))assert.equal(check().detail,'unknown');
 evidence.clear();
}
(async()=>{for(const mode of ['matched','changed','options','tab','cached','stale','account','reload'])await run(mode);
 console.log('PASS AC-88 ChatGPT panel to Verify button, active path, bits and stale context');
})().catch(e=>{console.error(e);process.exitCode=1});
