'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const elements={},nodes=[],node=()=>({append(...x){nodes.push(...x)},replaceChildren(){nodes.length=0}});
const output={name:'M',queryPermission:async()=>'granted'};
let row,scheduled=true;
const ctx={document:{getElementById:id=>elements[id]??=node(),createElement:node},
 ChatArchiveManualStore:{mirrors:async()=>[row],directory:async()=>({...row}),saveMirror:async r=>{row=r}},
 chrome:{alarms:{clear:async()=>{scheduled=false}},runtime:{sendMessage:async x=>ctx.CAEReadableMirror.command(x)}},
 navigator:{locks:{request:(k,f)=>f()}}};
vm.createContext(ctx);
vm.runInContext(read('lib/readable-mirror.js'),ctx);
const ui=read('ui/readable.js');
vm.runInContext(ui.slice(ui.indexOf('// Local controls')),ctx);
(async()=>{
 for(const provider of ['chatgpt','claude'])for(const state of ['current','checking']){
  scheduled=true;
  row={provider,account:'a',dir:output,output,targetId:'fixture',enabled:true,state,key:'mirror:'+JSON.stringify([provider,'a'])};
  await elements.listMirrors.onclick();
  await nodes.find(x=>x.textContent==='Disable').onclick();
  assert.equal(scheduled,false);assert.equal(row.enabled,false);assert.equal(row.state,'off');
  row.state=state; // AG data after reload
  await elements.listMirrors.onclick();
  assert(nodes.some(x=>x.textContent?.startsWith('off ·')));
  for(const label of ['Disable','Update now'])assert(nodes.find(x=>x.textContent===label).disabled);
 }
 console.log('PASS off persistence, old disabled records and controls on both providers');
})().catch(e=>{console.error(e);process.exitCode=1});
async function resumeTest(){
 const {F,newDir}=require('./fsa-v3-fixture');
 const realm={CAEVaultV3FSA:F};vm.createContext(realm);vm.runInContext(read('lib/readable-mirror.js'),realm);
 const output=newDir(),row={output,files:{}},save=async()=>{};
 const journal=realm.CAEReadableMirror.journal;
 const j=journal(row,save);await j.begin('a');
 for(let i=0;i<24;i++){
  const path='chat-'+i+'.md',bytes=F.encode('test '+i);
  await j.admit(path,null,bytes);
  (await output.getFileHandle(path,{create:true})).data=bytes;
  await j.page(i,{key:'k',paths:[path],hashes:{[path]:F.sha(bytes)}});
 }
 const resumed=journal(row,save);await resumed.begin('a');
 for(let i=0;i<24;i++){assert(resumed.cachedPage(i,'k'));await resumed.page(i)}
 await resumed.finish(save);assert.equal(Object.keys(row.files).length,24);
 const again=journal(row,save);await again.begin('b');
 assert(!again.cachedPage(0,'changed'));assert(again.cachedPage(0,'k'));
 output.children.get('chat-0.md').data=F.encode('private edit');
 await assert.rejects(journal(row,save).begin('c'),/LOCAL_EDIT/);
 console.log('PASS interrupted progress across three checkpoints, revision invalidation and local edits');
}
resumeTest().catch(e=>{console.error(e);process.exitCode=1});
