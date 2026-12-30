'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),C=require('../lib/current-conversation.js'),E=require('../lib/export-selection.js');
const source=fs.readFileSync(require('node:path').join(__dirname,'../ui/provider-shell.js'),'utf8');
const start=source.indexOf('  function previewStatus('),end=source.indexOf('  function selectMessages(',start);
assert(start>0&&end>start,'Current UI fixture anchors');
let now=100000,sequence=0;const timers=new Map(),readCalls=[],uiText={},controls=[];
const fakeController={...C,create:o=>C.create({...o,now:()=>now,schedule:(fn,ms)=>{const id=++sequence;timers.set(id,{fn,at:now+ms});return id;},cancel:id=>timers.delete(id)})};
const runtime={id:'extension',sendMessage:async()=>({ok:true}),onMessage:{addListener(){},removeListener(){}}},document={visibilityState:'visible',addEventListener(){}};
require('../contracts/pages');require('../lib/page-controller');
const bind=new Function('globalController','root','chrome','document','window','E','readCalls','uiText','controls',String.raw`
 const d={id:'claude'},surface='panel';let scope={currentId:'chat',accountId:'account'},tab={id:1},epoch=1,mode='current',selectorOpen=false,working=false,selectionLoading=false,liveReading=false,currentMessages=null;
 const session={},store={get:async k=>({[k]:structuredClone(session[k])}),set:async o=>Object.assign(session,structuredClone(o))};
 const messageReview=E.createCurrentSelectionState(store,d.id),reviewBinding=()=>({accountId:scope?.accountId,conversationId:scope?.currentId});
 let chat=null,selectedMessages=new Set(),selectedMessageFiles=new Set(),selectionExclusions=E.emptyOverrides(),expanded=new Set(),prefs={...E.DEFAULTS,completeConversation:false},renders=0;
 const $=id=>({textContent:uiText[id]||''}),txt=(id,t)=>{uiText[id]=t;},show=()=>{},status=t=>{uiText.status=t;};
 const valid=(e,a)=>epoch===e&&scope.accountId===a,R={resolve:()=>d},activeTab=async()=>({id:tab.id,url:'https://claude.ai/chat/chat'}),binding=async()=>({...scope});
 const rpc=(tabId,type,fields)=>new Promise((resolve,reject)=>readCalls.push({tabId,type,fields,resolve,reject}));
 root.CAEPageController={tab:id=>globalController.reads((type,data)=>rpc(id,type,data))};
 function persistCurrentSelection(){return messageReview.save(reviewBinding(),chat,selectedMessages,selectedMessageFiles,selectionExclusions);}
 function renderMessages(){renders++;currentControls();}
 function currentControls(){controls.push({liveReading,selectionLoading});currentMessages?.schedule();}
 `+source.slice(start,end)+String.raw`
 return {loadMessages,current:currentMessages,get:()=>({chat,selectedMessages,expanded,renders,selectionLoading,liveReading}),
  changeAccount:a=>{scope.accountId=a;epoch++;currentMessages.schedule(0);},hide:()=>{document.visibilityState='hidden';currentMessages.schedule(0);},show:()=>{document.visibilityState='visible';currentMessages.schedule(0);},mode:m=>{mode=m;currentMessages.schedule(0);}};
`);
const ui=bind(CAEPageController,{CAECurrentConversation:fakeController},{runtime},document,{addEventListener(){}},E,readCalls,uiText,controls);
async function flush(){for(let i=0;i<8;i++)await Promise.resolve();}
async function advance(ms){now+=ms;for(const [id,t]of[...timers])if(t.at<=now){timers.delete(id);t.fn();}await flush();}
function reply(chat){readCalls.at(-1).resolve(chat);}
(async()=>{
 const load=ui.loadMessages();await flush();assert.equal(readCalls.length,1);assert.equal(readCalls[0].type,'CAE_GET_CURRENT_CHAT');
 reply({id:'chat',branchNode:null,messages:[],current:{status:'pending',readOnly:true},transient:true});await load;
 assert.equal(ui.get().chat.messages.length,0,'new empty conversation is displayed as waiting, not a failed archive');assert(uiText.messageSelectionStatus.includes('Waiting'));
 await advance(3000);assert.equal(readCalls.length,2,'Current polls a pending empty conversation independently');
 reply({id:'chat',branchNode:'q1',messages:[{id:'q1',role:'user',content:'Prompt'}],current:{status:'pending',readOnly:true},transient:true});await flush();
 assert.equal(ui.get().chat.messages.length,1,'prompt appears while no answer is available');ui.get().selectedMessages.add('q1');
 await advance(3000);assert.equal(readCalls.length,3);ui.get().expanded.add('q1');
 reply({id:'chat',branchNode:'a1',messages:[{id:'q1',role:'user',content:'Prompt'},{id:'a1',role:'assistant',content:'Answer'}],current:{status:'complete',readOnly:true},transient:false});await flush();
 assert(ui.get().selectedMessages.has('q1'));assert(!ui.get().selectedMessages.has('a1'),'new response is not implicitly selected');assert(ui.get().expanded.has('q1'),'in-flight user expansion retained');
 const before=ui.get().chat;await advance(3000);assert.equal(readCalls.length,4);ui.changeAccount('another');reply({id:'chat',messages:[{id:'foreign',role:'user',content:'Wrong account'}],current:{status:'complete'}});await flush();
 assert.equal(ui.get().chat,before,'late cross-account result cannot paint Current');
 ui.hide();const calls=readCalls.length;await advance(60000);assert.equal(readCalls.length,calls,'hidden provider Current makes no reads');
 ui.show();ui.mode('all');await advance(15000);assert.equal(readCalls.length,calls,'leaving Current stops read-only refresh');ui.current.dispose();
 console.log('PASS: Claude Current UI empty/pending/completed flow, selection retention and stale binding');
})().catch(e=>{console.error(e);ui.current.dispose();process.exitCode=1;});
