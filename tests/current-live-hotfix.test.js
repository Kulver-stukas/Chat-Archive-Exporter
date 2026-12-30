'use strict';
const fs=require('node:fs'),path=require('node:path'),C=require('../lib/current-conversation.js');
const code=Object.fromEntries(['panel.js','lib/export-selection.js'].map(p=>[p,fs.readFileSync(path.join(__dirname,'..',p),'utf8')]));

async function runUI(code){
  let n=0;const ok=(v,m)=>{if(!v)throw Error('FAIL: '+m);n++;};
  const mod={exports:{}};new Function('globalThis','module',code['lib/export-selection.js'])({},mod);const E=mod.exports;
  const src=code['panel.js'],start=src.indexOf('  function stopLiveMessages()'),end=src.indexOf('  function maybeAutoLoadMessages()',start);
  if(start<0||end<0)throw Error('Panel fixture anchors changed');
  // Bind the actual live selector implementation in an isolated UI closure.
  const bind=new Function('E','document','state','setTimeout','clearTimeout','globalThis','chrome','window',String.raw`let messageSelection=null,messageLiveRunning=false,messageExportFrozen=false,messageSelectionLoading=false,exportPrefsReady=true,exportPrefsPending=0,contextGeneration=0;
    const messageReview=E.createCurrentSelectionState(null,'chatgpt');const persistCurrentSelection=()=>{};const MESSAGE_LIVE_MS=15000;let visible=true,renders=0,status='',request=null,calls=0;
    const binding={accountId:'account',conversationId:'chat',tabId:1};
    const selectorVisible=()=>visible,selectionBinding=()=>binding,sameSelectionBinding=(a,b=binding)=>!!a&&a.accountId===b.accountId&&a.conversationId===b.conversationId&&a.tabId===b.tabId;
    const call=()=>{calls++;return new Promise((resolve,reject)=>{request={resolve,reject};});};
    const readPage={current:call};
    const renderMessageSelection=()=>{renders++;};const messageStatus=x=>{status=x||'';};const refreshButtons=()=>scheduleLiveMessages();
    `+src.slice(start,end)+String.raw`
    return {setChat:chat=>{messageSelection={...binding,item:{id:'chat'},chat,selected:new Set(['a1']),selectedFiles:new Set(),expanded:new Set(['a1']),excluded:E.emptyOverrides()};},
      refreshLiveMessages,stopLiveMessages,get:()=>({selection:messageSelection,renders,status,calls,request,running:messageLiveRunning}),
      freeze:()=>{messageExportFrozen=true;stopLiveMessages();},unfreeze:()=>{messageExportFrozen=false;},visible:v=>{visible=v;}};
    `);
  const doc={visibilityState:'visible'},state={busy:false,currentContextPending:false,connecting:null,port:{}};
  const ui=bind(E,doc,state,()=>1,()=>{},{CAECurrentConversation:{...C,create:o=>C.create({...o,schedule:()=>1,cancel:()=>{},now:()=>100000})}},{runtime:{id:'fixture',sendMessage:async()=>({ok:true})}},{addEventListener(){}});
  const chat={id:'chat',branchNode:'a1',messages:[{id:'q1',role:'user',content:'Q'},{id:'a1',role:'assistant',content:'A'}]};
  const next={...chat,branchNode:'a2',messages:[...chat.messages,{id:'q2',role:'user',content:'New'},{id:'a2',role:'assistant',content:'New A'}]};
  ui.setChat(chat);const pending=ui.refreshLiveMessages();const duplicate=ui.refreshLiveMessages();
  ok(ui.get().calls===1,'one live request at a time');await duplicate;
  ui.get().selection.selected.add('q1');ui.get().request.resolve(next);await pending;
  ok(ui.get().selection.selected.has('q1')&&ui.get().selection.selected.has('a1')&&!ui.get().selection.selected.has('q2')&&!ui.get().selection.selected.has('a2'),'in-flight user changes retained; appended rows unchecked');
  ok(ui.get().renders===1,'changed list rendered once');
  const late=ui.refreshLiveMessages();ui.freeze();ui.get().request.resolve({...next,branchNode:'a3'});await late;
  ok(ui.get().selection.chat.branchNode==='a2'&&ui.get().renders===1,'late response ignored after Download freeze');
  ui.unfreeze();doc.visibilityState='hidden';await ui.refreshLiveMessages();ok(ui.get().calls===2,'hidden selector does not fetch');
  doc.visibilityState='visible';const error=ui.refreshLiveMessages();ui.get().request.reject(Error('offline'));await error;
  ok(ui.get().selection.chat.branchNode==='a2'&&ui.get().status.includes('retained'),'transient refresh failure keeps selection');
  ui.visible(false);await ui.refreshLiveMessages();ok(ui.get().calls===3,'leaving Current stops fetches');
  return n;
}

runUI(code).then(n=>console.log('PASS: Current live selection '+n+' checks')).catch(e=>{console.error(e);process.exitCode=1;});
