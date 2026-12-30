'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function load(box,...files){
 vm.createContext(box);
 for(const file of ['contracts/pages.js',...files])vm.runInContext(fs.readFileSync(file,'utf8'),box,{filename:file});
 return box;
}
function view(){
 const element=()=>({style:{},dataset:{},children:[],classList:{toggle(){}},setAttribute(){},
  append(...kids){this.children.push(...kids);},replaceChildren(){this.children=[];},addEventListener(k,f){this[k]=f;}});
 const hint=element(),seen=[];
 const {CAEPageViews:v,CAEPageContract:c}=load({
  document:{createElement:element,getElementById:()=>hint},
  CAEUIMessageList:{render:m=>seen.push(m)},CAEArchiveViews:{chatList:m=>seen.push(m)}
 },'ui/page-views.js');
 assert.throws(()=>c.reads({}),/Missing page operation/);
 assert(Object.isFrozen(c.sections.librarySection));
 assert.equal(c.owner('catalogFetch'),'librarySection');
 for(const provider of ['chatgpt','claude','unregistered']){
  const m={provider,rows:[{localOnly:true}],incomplete:true};
  v.current(m);v.chats(m);assert.equal(seen.pop(),m);assert.equal(seen.pop(),m);
  assert.match(hint.textContent,/incomplete/);
  let ready=true,calls=0;
  const w=v.workspace({submitButton:element,downloadConfig(){calls++;}},()=>ready);
  const actions=c.sections.librarySection.map(workingVault=>({dataset:{workingVault}}));
  w.mount('librarySection',element(),actions,element());
  assert.throws(()=>w.mount('librarySection',element(),actions,element()),/duplicate/);
  w.showCatalog({token:'snapshot',rows:[{name:'<tag>',project:'p',key:'item'}]});
  const [,filter,,list]=w.catalogView.children,box=list.children[0].children[0];
  box.checked=true;box.change();assert(w.catalogReview.selected.has('item'));
  filter.value='unmatched';filter.input();assert.equal(w.catalogReview.selected.size,0);
  w.showLocal({token:'local',rows:[{kind:'chat',name:'T',key:'T'}]});
  assert.equal(w.selection.token,'local');w.clearLocal();assert.equal(w.selection,null);
  w.showConfig({sections:[{title:'x',body:'<b>plain text</b>'}]});
  const button=w.configView.children[0];
  button.click();ready=false;button.click();assert.equal(calls,1);
  assert.equal(w.configView.children[2].children[1].textContent,'<b>plain text</b>');
 }
}
async function controller(){
 const ports=[],sent=[];
 function connect(){
  const p={onMessage:{addListener:f=>p.reply=f},onDisconnect:{addListener:f=>p.lost=f},disconnect(){},postMessage:m=>p.msg=m};
  ports.push(p);return p;
 }
 let scope={accountId:'a',tabId:3,verified:true};
 const box=load({setTimeout,clearTimeout,chrome:{tabs:{connect},runtime:{sendMessage:o=>sent.push(o)},storage:{local:{get:async k=>({[k]:42})}}},
  ChatArchiveManualStore:{workingFolders(){},bind(){},clearPayload(){}},
  ChatArchiveSyncPolicy:{restrictionKey(){},restriction(){},editRule(){},intervals(){}},
  CAEUIState:{archiveCommand:async(k,a,o)=>({schema:'cae.monitoring-edit.v1',status:'saved',kind:o.edit.kind})}
 },'lib/page-controller.js');
 const C=box.CAEPageController,pipe=C.persistent(),a=pipe.open(3);
 const first=pipe.read.current({type:'bad',id:99});assert.equal(a.msg.type,'CAE_GET_CURRENT_CHAT');
 const b=pipe.open(4);await assert.rejects(first,/disconnected/);
 const next=pipe.read.inventory();a.reply({id:b.msg.id,result:'foreign'});b.reply({id:b.msg.id,result:'ok'});
 assert.equal(await next,'ok');pipe.close();
 const once=C.tab(9).current({expectedAccountId:'a'});const last=ports.at(-1);
 last.reply({id:1,progress:true});last.reply({id:1,result:42});assert.equal(await once,42);
 const p=C.policy();assert.equal(await p.read('sample'),42);
 await p.commit('claude','a',null,{kind:'filter'});
 box.CAEUIState.archiveCommand=async()=>({status:'saved'});await assert.rejects(p.commit('claude','a',null,{kind:'filter'}));
 const v=C.vault('chatgpt',()=>scope),o={provider:'chatgpt',account:'a',tabId:3,action:'open'};
 v.run(o);scope={...scope,accountId:'b'};
 assert.throws(()=>v.run(o),/Workspace changed/);assert.equal(sent.length,1);
}
view();controller().then(()=>console.log('PASS C4 isolated views, stale data, policy response, single ownership and workspace isolation')).catch(e=>{console.error(e);process.exitCode=1;});
