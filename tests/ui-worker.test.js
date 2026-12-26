'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const event=()=>({f:[],addListener(fn){this.f.push(fn)},fire(...args){this.f.forEach(fn=>fn(...args))}});
const session={};let focusedTab=null;
let lastIntent=null,manual=null,library=[],background={workspaces:{}},icons=[],badges=[],colors=[],titles=[],opens=[],remote=0,widgetMessages=[];
let polling=false,pollState={enabled:true,status:'idle',alarmArmed:true,queue:0,counts:{}},pollAccount='claude-workspace',pollReads=0;
const chrome={runtime:{id:'ext',onMessage:event(),getURL:p=>'chrome-extension://ext/'+p},storage:{onChanged:event(),local:{get:async()=>({'cae.background.v2':background})},session:{get:async k=>({[k]:session[k]}),remove:async k=>{delete session[k];},set:async x=>{Object.assign(session,x);if(Object.keys(x).some(k=>k.startsWith('cae.ui.intent.'))){opens.push('intent');lastIntent=x;}}}},
 tabs:{get:async id=>({id,windowId:1,url:polling?'https://claude.ai/chat/aaaaaaaa-1111-2222-3333-444444444444':'https://chatgpt.com/c/aaaaaaaa-1111-2222-3333-444444444444'}),onUpdated:event(),onRemoved:event(),onActivated:event(),
  sendMessage:async (id,m)=>{widgetMessages.push(m.type);return {shown:m.type==='CAE_UI_WIDGET_SHOW'}},query:async query=>query.active&&focusedTab?[focusedTab]:[],create:async()=>{}},
 scripting:{executeScript:async()=>{}},windows:{update:async()=>{}},
 action:{setIcon:async x=>icons.push(x.path[16]),setTitle:async x=>titles.push(x.title),setBadgeText:async x=>badges.push(x.text),
  setBadgeBackgroundColor:async x=>colors.push(x.color),setBadgeTextColor:async()=>{}},sidePanel:{open:async()=>opens.push('open')}};
const ctx={chrome,globalThis:null,Map,Set,Date,console,setTimeout,clearTimeout,crypto:require('node:crypto').webcrypto,
 ChatArchiveManualJobs:{inspect:async()=>manual},ChatArchiveLibraryStore:{list:async()=>library,validId:()=>true},
 ChatArchiveSync:{inspect:async()=>({enabled:false,status:'idle'}),_state:()=>({workspaces:{}})},
 ChatArchiveLibraryJobs:{inspect:async()=>null},ChatArchiveTabBootstrap:{ensure:async()=>{}},
 ChatArchiveVault:{restoreWorkspaceDirectory:async()=>null},
 ChatArchivePaths:{createLayout:()=>({prefix:'ChatGPT/Workspace'})},
 ChatArchiveSyncSpool:{readMirror:async(account,prefix)=>({schema:'cae.background-mirror.v1',account,prefix,verified_at:'2026-11-18T17:00:00Z',chats:{'aaaaaaaa-1111-2222-3333-444444444444':{conversation_id:'aaaaaaaa-1111-2222-3333-444444444444',title:'Stored in Vault',path:prefix+'/stored.md'}},known:[]})},
 ChatArchiveSyncRPC:{connect:()=>({call:async()=>{remote++;return polling?{providerId:'claude',observed:true,accountId:pollAccount,display:'Claude fixture',currentId:'a'}:{observed:true,accountId:'workspace',display:'Workspace'}},close(){}})}};
ctx.globalThis=ctx;vm.createContext(ctx);require('./provider-bootstrap').boot(ctx);
for(const f of ['ui-strings.js','status.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../contracts',f),'utf8'),ctx);
for(const f of ['state.js','chat-list-cache.js','worker-ui.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../ui',f),'utf8'),ctx);
const wait=()=>new Promise(r=>setTimeout(r,250));
const send=(m,sender)=>new Promise(resolve=>{const ret=chrome.runtime.onMessage.f[0](m,sender,resolve);if(ret!==true)resolve(null);});
(async()=>{
 await wait();assert(icons.at(-1).includes('base'));assert.equal(badges.at(-1),'MAN');assert.equal(colors.at(-1),'#58636b');assert.equal(remote,0);
 background={workspaces:{w:{enabled:true,status:'idle'}}};chrome.storage.onChanged.fire({'cae.background.v2':{}},'local');await wait();assert.equal(badges.at(-1),'IDLE');assert.equal(colors.at(-1),'#227e49');assert(icons.at(-1).includes('idle'));assert.equal(remote,0);
 library=[{job:{status:'running'},enabled:true}];chrome.storage.onChanged.fire({'cae.library-status.v2':{}},'local');await wait();assert.equal(badges.at(-1),'REC');assert.equal(colors.at(-1),'#bd3030');
 library=[];manual={active:true,status:'permission_required'};chrome.storage.onChanged.fire({'cae.manual-status.v2':{}},'local');await wait();assert.equal(badges.at(-1),'ATT');
 background={workspaces:{w:{enabled:true,status:'manual_export',writerIssue:'busy',buffer:{pending:1}}}};manual=null;chrome.storage.onChanged.fire({'cae.background.v2':{}},'local');await wait();assert.equal(badges.at(-1),'WAIT');assert(icons.at(-1).includes('attention'));
 background={workspaces:{w:{enabled:true,status:'idle'}}};
 manual={accountId:'workspace',active:true,status:'download_failed',message:'Browser download interrupted: USER_CANCELED. Staged bytes retained.'};
 chrome.storage.onChanged.fire({'cae.manual-status.v2':{}},'local');await wait();assert.equal(badges.at(-1),'IDLE','explicit Save cancellation must not set an error badge');
 manual={accountId:'workspace',destination:'download',active:false,status:'completed_not_saved',deliveryOutcome:'user_cancelled_save',message:'Browser Save was canceled by the user.'};
 chrome.storage.onChanged.fire({'cae.manual-status.v2':{}},'local');await wait();assert.equal(badges.at(-1),'IDLE');
 assert.equal(await send({type:'CAE_UI_WIDGET_BIND'},{id:'evil',tab:{id:11,url:'https://chatgpt.com/'},frameId:0}),null);
 assert.equal(await send({type:'CAE_UI_WIDGET_BIND'},{id:'ext',tab:{id:11,url:'https://example.com/'},frameId:0}),null);
 const sender={id:'ext',url:'https://chatgpt.com/c/aaaaaaaa-1111-2222-3333-444444444444',tab:{id:11,windowId:1,url:'https://chatgpt.com/c/aaaaaaaa-1111-2222-3333-444444444444'},frameId:0};
 const ui={id:'ext',url:'chrome-extension://ext/options.html?tab=11#tools',tab:{id:12,url:'chrome-extension://ext/options.html'},frameId:0};
 assert.equal((await send({type:'CAE_UI_WIDGET_STATUS'},sender)).result.verified,true,'missing binding is recovered on demand');assert.equal(remote,1);
 // Failure of Vault access must not erase a previously verified workspace.
 ctx.ChatArchiveVault.restoreWorkspaceDirectory=async()=>({name:'Test Vault'});
 ctx.ChatArchiveVault.permissionState=async()=>{throw Error('Permission backend unavailable');};
 const unavailable=(await send({type:'CAE_UI_WIDGET_STATUS'},sender)).result;
 assert.equal(unavailable.verified,true);assert.equal(unavailable.workspace,'Workspace');
 assert.equal(unavailable.vaultPermission,'unknown');assert(unavailable.warning.includes('Vault'));
 ctx.ChatArchiveVault.restoreWorkspaceDirectory=async()=>null;
 const originalInspect=ctx.ChatArchiveLibraryJobs.inspect;
 ctx.ChatArchiveLibraryJobs.inspect=async()=>{throw Error('Library state unavailable');};
 const partial=(await send({type:'CAE_UI_WIDGET_STATUS'},sender)).result;
 assert.equal(partial.verified,true);assert.equal(partial.librarySummary,'Unknown');
 assert.equal(partial.monitoring,null);assert.equal(partial.badge,null,'unknown monitoring cannot claim manual-only');
 ctx.ChatArchiveLibraryJobs.inspect=originalInspect;
 const initial=(await send({type:'CAE_UI_WIDGET_BIND'},sender)).result;
 assert(initial.verified);assert(initial.manualSummary.includes('Prepared, not saved'));assert(Array.isArray(initial.logs.manual));assert.equal(remote,1);
 for(let n=0;n<4;n++)await send({type:'CAE_UI_WIDGET_STATUS'},sender);assert.equal(remote,1,'cached state requests must not query provider');
 // Another monitored Vault must not paint this verified manual-only workspace green.
 focusedTab=sender.tab;chrome.tabs.onActivated.fire({tabId:11});await wait();
 assert.equal(badges.at(-1),'MAN');assert.equal(colors.at(-1),'#58636b');
 assert(titles.at(-1).includes('Current workspace'));assert.equal(remote,1);
 library=[{account_id:'workspace',enabled:true}];chrome.storage.onChanged.fire({'cae.library-status.v2':{}},'local');await wait();
 assert.equal(badges.at(-1),'IDLE');assert.equal(colors.at(-1),'#227e49');
 library=[];chrome.storage.onChanged.fire({'cae.library-status.v2':{}},'local');await wait();
 assert.equal(badges.at(-1),'MAN');assert(icons.at(-1).includes('base'));assert.equal(remote,1);
 // With no binding in memory, a matching session observation can paint the toolbar only.
 focusedTab={...sender.tab,id:19};session['cae.ui.badge-scope.19']={accountId:'workspace',url:focusedTab.url,at:Date.now()};
 chrome.tabs.onActivated.fire({tabId:19});await wait();assert.equal(badges.at(-1),'MAN');
 chrome.tabs.onUpdated.fire(19,{status:'loading'});await wait();
 assert.equal(badges.at(-1),'IDLE');assert(titles.at(-1).includes('All workspaces'));
 focusedTab=null;
 const nativeNow=Date.now;try{Date.now=()=>nativeNow()+6*60_000;
   const afterFiveMinutes=(await send({type:'CAE_UI_WIDGET_STATUS'},sender)).result;
   assert(afterFiveMinutes.verified);assert.equal(remote,2,'expired scope binding must be reverified without Popup');
 }finally{Date.now=nativeNow;}
 const stored=(await send({type:'CAE_UI_CHAT_CACHE',accountId:'workspace',display:'Workspace'},ui)).result;
 assert.equal(stored.items[0].title,'Stored in Vault');assert.equal(stored.source,'Vault mirror');
 assert.equal(await send({type:'CAE_UI_CHAT_CACHE',accountId:'workspace',display:'Workspace'},sender),null,'page cannot access arbitrary workspace cache');
 const V=ctx.ChatArchiveVault,dir={name:'Test Vault',isSameEntry:async d=>d===dir};
 V.restoreWorkspaceDirectory=async()=>dir;V.permissionState=async()=>({state:'granted'});V.resolveWorkspacePrefix=async()=> 'ChatGPT/Workspace';V.workspaceIndexPath=p=>p+'/.cae/chats.json';V.deadline=async p=>p;
 const id='aaaaaaaa-1111-2222-3333-444444444444';V.readJson=async()=>({schema:'cae.chats.v2',account_id:'workspace',chats:{[id]:{conversation_id:id,path:'ChatGPT/Workspace/stored.md',title:'Disk saved',updated_ms:Date.parse('2026-11-18T12:00:00Z'),sha256:'a'.repeat(64),bytes:128}}});
 const disk=(await send({type:'CAE_UI_CHAT_CACHE',accountId:'workspace',display:'Workspace'},ui)).result;assert.equal(disk.source,'Vault workspace index');assert.equal(disk.vault.records[id].title,'Disk saved');
 dir.isSameEntry=async()=>false;const changed=(await send({type:'CAE_UI_CHAT_CACHE',accountId:'workspace',display:'Workspace'},ui)).result;assert.equal(changed.vault,null,'changed binding cannot attest current archive');
 V.restoreWorkspaceDirectory=async()=>null;
 await send({type:'CAE_UI_OPEN_PANEL',mode:'library'},sender);assert.deepEqual(opens,['intent','open']);
 await send({type:'CAE_UI_OPEN_PANEL',mode:'settings'},sender);assert.equal(lastIntent['cae.ui.intent.1'].mode,'settings');assert.deepEqual(opens,['intent','open','intent','open']);
 await send({type:'CAE_UI_TOGGLE_WIDGET',tabId:11},ui);assert(widgetMessages.includes('CAE_UI_WIDGET_TOGGLE'));
 chrome.tabs.onUpdated.fire(11,{url:'https://chatgpt.com/'});assert.equal((await send({type:'CAE_UI_WIDGET_STATUS'},sender)).result.verified,true,'after a binding reset, STATUS alone restores it');assert.equal(remote,3);
 // Same widget and toolbar must project the polling port, never legacy aggregate state.
 polling=true;const claude={id:'ext',url:'https://claude.ai/chat/aaaaaaaa-1111-2222-3333-444444444444',frameId:0,tab:{id:22,windowId:1,url:'https://claude.ai/chat/aaaaaaaa-1111-2222-3333-444444444444'}};
 ctx.CAEBackgroundHost={port:p=>p==='claude'?{inspectCached:async a=>{assert.equal(a,pollAccount);pollReads++;return pollState;}}:null};
 ctx.CAEWorkspaceSnapshot={cachedInspect:async(p,a)=>{assert.equal(p,'claude');assert.equal(a,pollAccount);return null;}};
 let permission='granted';ctx.CAEProviderStorageProfiles={claude:{writer:()=>({restoreWorkspaceDirectory:async a=>{assert.equal(a,pollAccount);return {name:'Claude Vault'};},permissionState:async()=>({state:permission})})}};
 focusedTab=claude.tab;const cv=(await send({type:'CAE_UI_WIDGET_STATUS'},claude)).result;assert(cv.verified);assert.equal(cv.workspace,'Claude fixture');assert.equal(cv.badge,'IDLE');assert.equal(cv.vaultPermission,'granted');
 await wait();assert.equal(badges.at(-1),'IDLE');assert(titles.at(-1).includes('Claude'));
 // The saved idle state is not authority for an actual revoked directory grant.
 permission='prompt';chrome.storage.onChanged.fire({'cae.ui.vault-access.v1':{}},'local');await wait();assert.equal(badges.at(-1),'ATT');assert.equal((await send({type:'CAE_UI_WIDGET_STATUS'},claude)).result.badge,'ATT');permission='granted';chrome.storage.onChanged.fire({'cae.ui.vault-access.v1':{}},'local');await wait();assert.equal(badges.at(-1),'IDLE');
 pollState={...pollState,status:'running'};chrome.storage.onChanged.fire({'cae.background-monitor.v1.fixture':{}},'local');await wait();assert.equal(badges.at(-1),'REC');
 pollState={...pollState,status:'waiting',lastCode:'VAULT_BUSY'};chrome.storage.onChanged.fire({'cae.background-monitor.v1.fixture':{}},'local');await wait();assert.equal(badges.at(-1),'WAIT');
 pollState={...pollState,status:'waiting',lastCode:'WAIT_TAB'};chrome.storage.onChanged.fire({'cae.background-monitor.v1.fixture':{}},'local');await wait();assert.equal(badges.at(-1),'WAIT');
 pollState={...pollState,enabled:false,status:'paused'};chrome.storage.onChanged.fire({'cae.background-monitor.v1.fixture':{}},'local');await wait();assert.equal(badges.at(-1),'MAN','Claude pause must not display ChatGPT enabled state');
 ctx.CAECatalogJobs={supports:p=>p==='claude',inspect:async o=>{assert.equal(o.account,pollAccount);return {enabled:true,job:{status:'complete',active:false,detail:'Partial catalog saved'},events:[{message:'Observed 4 metadata records'}]};}};chrome.storage.onChanged.fire({'cae.catalog-job.v1.fixture':{}},'local');await wait();assert.equal(badges.at(-1),'IDLE');const lib=(await send({type:'CAE_UI_WIDGET_STATUS'},claude)).result;assert(lib.librarySummary.includes('Partial catalog saved'));assert(lib.logs.inventory.some(x=>x.includes('Observed 4')));
 assert.equal(await send({type:'CAE_UI_CHAT_CACHE',accountId:'workspace'},claude),null);assert(pollReads>0);
 const event={type:'CAE_UI_WIDGET_EVENT',action:'open',mode:'library',providerId:'chatgpt',windowId:99};
 await send(event,claude);
 assert.equal(lastIntent['cae.ui.intent.1'].providerId,'claude');
 assert.equal(lastIntent['cae.ui.intent.1'].windowId,1);
 assert.equal(lastIntent['cae.ui.intent.1'].mode,'library');
 const openedCount=opens.length;
 await send({...event,action:'dismiss'},claude);
 await send({...event,mode:'invalid'},claude);
 await send(event,{...claude,frameId:1});
 assert.equal(opens.length,openedCount);
 await send({type:'CAE_UI_OPEN_PANEL',mode:'monitor'},claude);assert.equal(lastIntent['cae.ui.intent.1'].providerId,'claude');assert.equal(lastIntent['cae.ui.intent.1'].windowId,1);assert.equal(lastIntent['cae.ui.intent.1'].mode,'monitor');
 await send({type:'CAE_UI_SHOW_WIDGET',tabId:22},ui);assert(widgetMessages.includes('CAE_UI_WIDGET_SHOW'));
 console.log('PASS: UI worker rebinds after worker/cache loss, native REC/IDLE badges, canceled Save neutrality, scoped sanitized monitor status, widget toggle, no core writes');
})().catch(e=>{console.error(e);process.exitCode=1});
