'use strict';
// Exercise the real shared message list and provider Current callbacks, not a
// substitute renderer. Each read returns an independent API snapshot object.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const E=require('../lib/export-selection.js'),C=require('../lib/current-conversation.js');
require('../lib/hash.js');require('../contracts/pages');require('../ui/page-views');
const A=require('../ui/archive-views.js');
const source=fs.readFileSync(path.join(__dirname,'../ui/provider-shell.js'),'utf8');
const a=source.indexOf('  function save(blob,name)'),b=source.indexOf('  async function readCurrentPreview',a);
const c=source.indexOf('  function selectMessages('),d=source.indexOf('  async function submitDownload(',c);
const e=source.indexOf('  async function downloadSelected('),f=source.indexOf('  async function bulk(',e);
assert(a>=0&&b>a&&c>=0&&d>c&&e>=0&&f>e,'Current UI fixture anchors');
class Element {
 constructor(tag){this.tag=tag;this.dataset={};this.children=[];this.listeners={};this.textContent='';this.scrollTop=0;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 setAttribute(){}
 addEventListener(name,fn){(this.listeners[name]||=[]).push(fn);}
 fire(name){for(const fn of this.listeners[name]||[])fn();}
}
const list=new Element('list'),nodes={messageRows:list},labels={},submissions=[];
const document={createElement:tag=>new Element(tag),scrollingElement:null,activeElement:null};
globalThis.document=document;require('../ui/message-list.js');
const bind=new Function('root','A','E','nodes','labels','submissions',String.raw`
 const d={id:'claude'},status=()=>{},epoch=0,session={},chrome={storage:{session:{get:async k=>({[k]:structuredClone(session[k])}),set:async o=>Object.assign(session,structuredClone(o))}}};
 let scope={currentId:'chat',accountId:'workspace-a'},chat=null,selectedMessages=new Set(),selectedMessageFiles=new Set(),selectionExclusions=E.emptyOverrides(),expanded=new Set(),selectorOpen=true,selectionLoading=false,working=false,prefs={...E.DEFAULTS,completeConversation:false,thinking:false,uploadedFiles:false,generatedFiles:false};
 const $=id=>nodes[id]||=( {textContent:''} ),txt=(id,t)=>{labels[id]=t;$(id).textContent=t;},enable=(id,on)=>{labels[id+'Enabled']=on;},show=()=>{};
 function currentControls(){if(chat)updateMessageCount();}
 function submitDownload(mode,items,intent){submissions.push({mode,items,intent});}
 `+source.slice(a,b)+source.slice(c,d)+source.slice(e,f)+String.raw`
 return {acceptMessages,selectMessages,downloadSelected,renderMessages,get:()=>({chat,selectedMessages,expanded}),setPrefs:patch=>{prefs={...prefs,...patch};renderMessages();},reset:()=>{scope=null;chat=null;selectedMessages.clear();nodes.messageRows.replaceChildren();},bind:()=>{scope={currentId:'chat',accountId:'workspace-a'};}};
 `);
const ui=bind(globalThis,{...A,downloadLabels(){}},E,nodes,labels,submissions);
const fixture={id:'chat',title:'Fixture',branchNode:'a2',current:{status:'complete'},messages:[
 {id:'q1',role:'user',content:'Q1'},
 {id:'a1',role:'assistant',content:'A1'},
 {id:'q2',role:'user',content:'Q2'},
 {id:'t2',role:'thinking',content:'Visible thinking summary'},
 {id:'a2',role:'assistant',content:'A2'}]};
const clone=x=>JSON.parse(JSON.stringify(x)),checkbox=i=>list.children[i].children[0],detail=i=>list.children[i].children[1];
function change(box,checked){box.checked=checked;box.fire('change');}
function count(n,total=4){assert.equal(labels.messageSelectedCount,n+' text row(s) · 0 file reference(s) selected');assert.equal(labels.downloadMessagesEnabled,n>0);}
(async()=>{
 await ui.acceptMessages(clone(fixture),{initial:true});count(4);
 ui.selectMessages('none');count(0);
 change(checkbox(0),true);change(checkbox(2),true);change(checkbox(3),true);count(3);
 const originalChat=ui.get().chat,originalRow=checkbox(0);
 await ui.acceptMessages(clone(fixture));
 assert.notEqual(ui.get().chat,originalChat,'independent verified snapshot');
 assert.equal(checkbox(0),originalRow,'unchanged content does not replace visible rows');
 change(originalRow,false);count(2);
 assert.deepEqual([...ui.get().selectedMessages],['q2','t2']);
 await ui.downloadSelected();
 assert.deepEqual(submissions.at(-1).intent.messageIds,['q2','a2'],'only requested text IDs are submitted; Thinking is disabled');
 detail(0).open=true;detail(0).fire('toggle');assert(ui.get().expanded.has('q1'),'expansion writes to the active set after equal refresh');
 // A later shortcut re-renders the rows. Detached handlers cannot mutate the
 // new generation even when the chat object has not been replaced.
 ui.selectMessages('answer');count(2);assert(detail(0).open,'expanded state survives re-render');
 change(originalRow,true);count(2);assert(!ui.get().selectedMessages.has('q1'));
 await ui.acceptMessages(clone(fixture));change(checkbox(1),false);count(1);
 await ui.downloadSelected();assert.deepEqual(submissions.at(-1).intent.messageIds,['a2']);
 // Disabled rows may retain intent for later preference changes but must not
 // enter the submitted ID projection while visually excluded.
 ui.selectMessages('all');ui.setPrefs({questions:false});count(2,2);
 assert.equal(checkbox(0).checked,false);assert.equal(checkbox(0).disabled,true);
 await ui.downloadSelected();assert.deepEqual(submissions.at(-1).intent.messageIds,['a1','a2']);
 ui.setPrefs({questions:true});
 const detached=checkbox(2),changed=clone(fixture);changed.messages[2].content='Edited Q2';
 await ui.acceptMessages(changed);assert.notEqual(checkbox(2),detached);assert(!ui.get().selectedMessages.has('q2'));
 change(detached,true);assert(!ui.get().selectedMessages.has('q2'));
 const obsolete=checkbox(0);ui.reset();change(obsolete,true);assert.equal(ui.get().selectedMessages.size,0);
 ui.bind();await ui.acceptMessages(clone(fixture),{initial:true});ui.selectMessages('none');change(obsolete,true);count(0);
 change(checkbox(2),true);count(1);
 console.log('PASS: real Current row handlers after equal snapshot, expansion, stale DOM, category projection and submitted IDs');
})().catch(err=>{console.error(err);process.exitCode=1;});
