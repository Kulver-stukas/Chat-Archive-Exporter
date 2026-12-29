'use strict';
// No LibraryStore, mirror, legacy directory lookup or workspace-snapshot job.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const event={addListener(){}};
async function exercise(provider) {
 let deliver,folderReads=0,inspections=0;
 const id=37,account='account-test',url=(provider==='claude'?'https://claude.ai/chat/':'https://chatgpt.com/c/')+'aaaaaaaa-1111-2222-3333-444444444444';
 const tab={id,url,windowId:2},sender={id:'ext',url,tab,frameId:0};
 const check=(p,a)=>{assert.equal(p,provider);assert.equal(a,account);};
 const chrome={
  runtime:{id:'ext',getURL:k=>'chrome-extension://ext/'+k,onMessage:{addListener(f){deliver=f;}}},
  storage:{local:{get:async()=>({})},session:{set:async()=>{}},onChanged:event},
  tabs:{get:async()=>tab,query:async()=>[],onRemoved:event,onUpdated:event,onActivated:event},
  windows:{onFocusChanged:event}
 };
 const writer={permissionState:async()=>({state:'granted'})};
 const ctx={chrome,setTimeout,clearTimeout,console,crypto:globalThis.crypto,
  ChatArchiveManualStore:{workingFolders:async(p,a)=>{check(p,a);folderReads++;return {dir:{name:'QA'}};}},
  CAEArchiveJobHost:{workingOnly:true,command:async(k,a,o)=>{
   check(o.provider,o.account);assert.equal(k,'library');assert.equal(a,'inspect');assert.equal(o.catalogV3,true);
   inspections++;return {catalogV3:true,enabled:false};
  }},
  ChatArchiveVault:writer,CAEProviderStorageProfiles:{claude:{writer:()=>writer}},
  ChatArchiveStorageProfile:{validAccount:k=>k===account},
  ChatArchiveManualJobs:{inspect:async(a,p)=>{if(a)check(p,a);return null;}},
  CAEBackgroundHost:{cached:async(p,a)=>{check(p,a);return {enabled:false,status:'paused'};}},
  ChatArchiveTabBootstrap:{ensure:async()=>({ok:true})},
  ChatArchiveSyncRPC:{connect:()=>({call:async()=>({providerId:provider,observed:true,accountId:account,display:'verified',currentId:'a'}),close(){}})}
 };
 vm.createContext(ctx);require('./provider-bootstrap').boot(ctx);
 for(const file of ['contracts/ui-strings.js','contracts/status.js','ui/state.js','ui/worker-ui.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),ctx);
 const send=(m,s)=>new Promise(resolve=>{if(deliver(m,s,resolve)!==true)resolve(null);});
 const ui={id:'ext',url:chrome.runtime.getURL('panel.html'),frameId:0};
 const b=await send({type:'CAE_UI_BIND',observed:true,display:'verified',accountId:account,tabId:id},ui);
 assert.equal(b?.ok,true,JSON.stringify(b));
 const r=await send({type:'CAE_UI_WIDGET_STATUS'},sender);
 assert.ok(r?.result?.verified,JSON.stringify(r));assert.equal(r.result.vaultPermission,'granted');
 assert.equal(folderReads,1);assert.equal(inspections,1);assert.equal(r.result.warning,'');
}
(async()=>{for(const id of ['chatgpt','claude'])await exercise(id);
 console.log('PASS W-88 widget and active-tab binding without legacy services');
})().catch(e=>{console.error(e);process.exitCode=1;});
