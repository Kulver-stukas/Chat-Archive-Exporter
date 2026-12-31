'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const base=path.resolve(__dirname,'..');
const {createFakeIndexedDB}=require('./fake-idb');
let mtime=0;
class Missing extends Error{constructor(){super('Missing');this.name='NotFoundError';}}
class FH{
 constructor(name){this.kind='file';this.name=name;this.bytes=new Uint8Array();this.mtime=++mtime;}
 async getFile(){const b=new Blob([this.bytes]);b.lastModified=this.mtime;return b;}
 async isSameEntry(x){return x===this;}
 async createWritable(){const chunks=[],that=this;return {
   write:async x=>chunks.push(typeof x==='string'?new TextEncoder().encode(x):new Uint8Array(x)),
   close:async()=>{const out=new Uint8Array(chunks.reduce((n,x)=>n+x.length,0));let off=0;for(const x of chunks){out.set(x,off);off+=x.length;}that.bytes=out;that.mtime=++mtime;},
   abort:async()=>{}
 };}
}
class Dir{
 constructor(name='Vault'){this.kind='directory';this.name=name;this.children=new Map();this.granted=true;}
 async *entries(){yield* this.children.entries();}
 async getDirectoryHandle(name,opt={}){if(!this.children.has(name)){if(!opt.create)throw new Missing();this.children.set(name,new Dir(name));}return this.children.get(name);}
 async getFileHandle(name,opt={}){if(!this.children.has(name)){if(!opt.create)throw new Missing();this.children.set(name,new FH(name));}return this.children.get(name);}
 async removeEntry(name){if(!this.children.delete(name))throw new Missing();}
 async queryPermission(){return this.granted?'granted':'prompt';}
 async isSameEntry(x){return x===this;}
}
function createEnvironment({sessionRecovery=false,synthetic=false,working=false}={}){
 const fake=createFakeIndexedDB(),handles=new Map(),root=new Dir(),storage={},session={},calls=[],wireCalls=[],alarms=new Map(),downloads=[];
 let now=Date.parse('2026-11-12T02:00:00Z'),box,controller,err=null;
 const account='workspace-one',pid='g-p-11111111111111111111111111111111';
 const chat=(n,title='Chat '+n)=>({id:`aaaaaaaa-1111-2222-3333-${String(n).padStart(12,'0')}`,title,
   created:'2026-11-01T12:00:00Z',updated:'2026-11-02T12:00:00Z',projectId:pid,project:'Project test'});
 const env={root,handles,storage,session,calls,wireCalls,downloads,account,pid,chat,context:null,tabAvailable:true,scopeAccount:account,tabProvider:synthetic?'fixture':'chatgpt',scopeCurrentId:chat(1).id,resourcePayloads:new Map(),
   blobs:new Map(),remote:new Map(),normalizedChats:new Map(),downloadState:'complete',prepareCalls:0,syncState:{workspaces:{},cooldown_until:0}};
 const chrome={storage:{local:{get:async k=>({[k]:structuredClone(storage[k])}),set:async x=>Object.assign(storage,structuredClone(x))},...(sessionRecovery?{session:{get:async k=>({[k]:env.sessionRead?env.sessionRead(structuredClone(session[k])):structuredClone(session[k])}),set:async x=>Object.assign(session,structuredClone(x)),remove:async k=>{delete session[k];}}}:{})},
  alarms:{get:async n=>alarms.get(n),create:async(n,x)=>alarms.set(n,x),clear:async n=>alarms.delete(n)},
  tabs:{get:async id=>{if(!env.tabAvailable)throw Error('Missing');return {id,url:env.tabProvider==='fixture'?'https://fixture.example/chat/'+env.scopeCurrentId:env.tabProvider==='claude'?'https://claude.ai/chat/'+env.scopeCurrentId:'https://chatgpt.com/c/'+env.scopeCurrentId,active:true,windowId:1};},query:async()=>[]},
  runtime:{id:'test',getURL:p=>'chrome-extension://test/'+p,sendMessage:async m=>{
    if(m.type==='CAE_MANUAL_PREPARE'){env.prepareCalls++;const j=await box.ChatArchiveManualStore.get(m.jobId);
      return {ok:true,result:{url:'blob:chrome-extension://test/'+m.jobId+'-'+env.prepareCalls,filename:j.mode==='current'?'chat.md':'export.zip'}};
    }return {ok:true,result:{held:true}};
  }},
  downloads:{download:async o=>{const d={id:downloads.length+1,url:o.url,state:env.downloadState,...o};downloads.push(d);return d.id;},
    search:async o=>downloads.filter(x=>(o.id==null||x.id===o.id)&&(!o.url||x.url===o.url)),
    cancel:async id=>{const d=downloads.find(x=>x.id===id);if(d)d.state='interrupted';}}
 };
 const locks=require('./fake-web-locks').createFakeWebLocks();
 env.reload=()=>{
   const FakeDate=class extends Date{constructor(...x){super(...(x.length?x:[now]));}static now(){return now;}};
   box={console,Blob,Response,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,URL,AbortController,WritableStream,
     structuredClone,atob,btoa,Date:FakeDate,Map,Set,Promise,chrome,crypto:require('node:crypto').webcrypto,
     indexedDB:fake.indexedDB,IDBKeyRange:fake.IDBKeyRange,navigator:{locks},
     setTimeout:(fn,ms)=>{if(ms>800&&ms<=1400){now+=ms;queueMicrotask(fn);}return 1;},clearTimeout(){}};
   vm.createContext(box);require('./provider-bootstrap').boot(box);
   for(const f of ['export-selection','export-preferences','normalize','hash','paths','meta','sources','vault','vault-transfer','manual-store','manual-queue','manual-attachments','resource-catalog'])vm.runInContext(fs.readFileSync(path.join(base,'lib/'+f+'.js'),'utf8'),box);
   vm.runInContext(fs.readFileSync(path.join(base,'providers/claude/storage-profile.js'),'utf8'),box);
   box.ChatArchiveManualStore.bind=async(k,h)=>handles.set(k,h);
   box.ChatArchiveManualStore.directory=async k=>handles.get(k)||null;
   box.ChatArchiveVaultContext={ensure:async()=>true,reconcile:async()=>true};
   box.ChatArchiveSync={isRunning:()=>false,_state:()=>env.syncState,wake(){},deferNetwork:async u=>{env.syncState.cooldown_until=u;}};
   box.ChatArchiveSyncRPC={connect:()=>{let source=null,done=false;return {close(){},async call(type,o={}){
     wireCalls.push({type,...structuredClone(o)});
     // Existing fault-injection tests use a logical body-read event. Retain it
     // while recording exact transport operations separately for contract tests.
     const logical=type==='CAE_OBSERVE_CONVERSATION'?'CAE_GET_CHAT':type;
     calls.push({type:logical,...structuredClone(o)});
     if(type==='CAE_STATUS')return {accountId:env.scopeAccount,observed:true,providerId:env.tabProvider,currentId:env.scopeCurrentId};
     if(err){const e=err;err=null;throw e;}
     if(env.onCall)await env.onCall(logical,o);
     if(type==='CAE_GET_CHAT'||type==='CAE_OBSERVE_CONVERSATION'){
       const supplied=env.normalizedChats.get(o.chat.id);
       const x=env.remote.get(o.chat.id)||o.chat;
       const value=supplied?structuredClone(supplied):{id:x.id,title:x.title,created:x.created,updated:x.updated,source:'https://chatgpt.com/c/'+x.id,projectId:x.projectId,projectName:x.project,
         messages:[{role:'user',content:'Prompt',time:x.created,text:'Prompt',blocks:[{type:'text',text:'Prompt'}],created:x.created},
                   {role:'assistant',content:x.body||'Response',time:x.updated,text:x.body||'Response',blocks:[{type:'text',text:x.body||'Response'}],created:x.updated}],warnings:[]};
       if(type==='CAE_GET_CHAT')return value;
       value.messages=value.messages.map((m,i)=>({...m,id:m.id||'fixture-message-'+i,content:typeof m.content==='string'?m.content:m.textContent||''}));
       value.branchNode=value.branchNode||value.messages.at(-1)?.id;
       const sourceIds=[...new Set([...value.messages.map(m=>m.sourceMessageId||m.id),value.branchNode])];
       const O=box.CAEConversationObservation;
       const observed=O.captureSelected({identity:{providerId:env.tabProvider,workspaceId:env.scopeAccount,kind:O.KIND,artifactId:value.id,namespace:null},chat:value,sourceIds,purpose:o.purpose});
       return env.observationOverride?env.observationOverride(observed):observed;
     }
     if(type==='CAE_RESOURCE_READ'){const r=env.resourcePayloads.get(o.resource.id);if(!r)throw Object.assign(Error('Unavailable original'),{httpStatus:404});return structuredClone(r);}
     if(type==='CAE_CONTEXT')return structuredClone(env.context||{captured_at:'2026-11-12T02:00:00Z',projects:[],projects_complete:true,personalization:null,warnings:[]});
     if(type==='CAE_SOURCE_START'||type==='CAE_ATTACHMENT_START'){
       source=env.blobs.get(o.fileId||o.attachment?.fileId||o.attachment?.sandboxPath);done=false;
       if(!source)throw Object.assign(Error('Source HTTP 404'),{httpStatus:404,code:'SOURCE_HTTP'});
       return {contentType:'application/octet-stream'};
     }
     if(type==='CAE_SOURCE_READ'){if(done)return {done:true,totalBytes:source.length};done=true;return {done:false,byteLength:source.length,base64:Buffer.from(source).toString('base64')};}
     if(type==='CAE_SOURCE_CLOSE')return {closed:true};
     throw Error('Unexpected RPC '+type);
   }}}};
   if(synthetic){
     const C=box.ChatArchiveProviderContracts,prior=box.ChatArchiveProviders;
     const descriptor={id:'fixture',displayName:'Fixture',matchesUrl:url=>url?.startsWith('https://fixture.example/'),hostPatterns:['https://fixture.example/*'],bridgeFiles:[],operations:['status','observeConversation']};
     box.ChatArchiveProviders=C.createRegistry([...prior.list(),descriptor],prior.legacy.id);
     const d=box.ChatArchiveProviders.get('fixture');
     box.CAEProviderJobProfiles={fixture:{descriptor:d,matches:d.matchesUrl,verified:(s,a)=>C.verifiedScope(s,'fixture',a),wire:{status:'CAE_STATUS',observation:'CAE_OBSERVE_CONVERSATION'},exportResources:'none'}};
     box.ChatArchiveVault=undefined;box.ChatArchiveStorageProfile=undefined;box.CAEProviderStorageProfiles={};box.ChatArchiveJobProfile=undefined;
   }
   vm.runInContext(fs.readFileSync(path.join(base,working?'lib/manual-jobs.js':'tests/history/manual-jobs.js'),'utf8'),box);
   controller=box.ChatArchiveManualJobs;env.box=box;env.C=controller;env.S=box.ChatArchiveManualStore;
   return controller;
 };
 env.failNext=e=>{err=e;};env.advance=ms=>{now+=ms;};
 env.opts=(id,items=[chat(1)],destination='vault',mode='all')=>({requestId:id,items,destination,mode,accountId:account,display:'Workspace test',tabId:1,projects:[{id:pid,name:'Project test'}],fullWorkspace:false});
 env.submit=async opts=>{await env.S.bind(opts.requestId,root);return controller.submit(opts);};
 env.drain=async(limit=20)=>{for(let i=0;i<limit;i++){await controller.tick();const j=await controller.inspect();if(!j?.active)return j;
     if(['permission_required','workspace_changed','waiting_for_tab','download_pending','download_failed','delivery_uncertain','error','storage_error','authorization_required','cooldown'].includes(j.status))return j;
     now+=3000;
   }return controller.inspect();};
 env.read=async p=>{const loc=await box.ChatArchiveVault.lookupFile(root,p);if(!loc)throw Error('Missing fixture file: '+p);return (await loc.handle.getFile()).text();};
 env.workspacePrefix=async(accountId=env.account)=>{
   const r=await box.ChatArchiveVault.registeredWorkspace(root,accountId);
   if(!r)throw Error('Fixture workspace not initialized: '+accountId);
   return r.prefix;
 };
 env.workspacePath=async rel=>(await env.workspacePrefix())+'/'+rel;
 env.containerPath=async(type,id)=>{
   const p=await env.workspacePrefix(),registry=await box.ChatArchiveVault.readJson(root,p+'/.cae/containers.json');
   const row=registry.items.find(x=>x.type===type&&x.id===id);
   if(!row)throw Error('Fixture container not registered: '+id);
   return p+'/'+row.directory;
 };
 env.guardedStore=async(accountId=env.account)=>{
   const V=box.ChatArchiveVault,lock=await V.acquireLock(true);
   if(!lock)throw Error('Fixture writer unavailable.');
   let shared;
   try{
     shared=await V.acquireVaultGuard(root,lock,{workspaceId:accountId,operation:'manual_export'});
     const prefix=await V.resolveWorkspacePrefix(root,'ChatGPT/Workspace test',accountId);
     const v=await V.openStore(root,{requireGuard:true});await v.useWorkspace(prefix,accountId);
     return {v,prefix,release:async()=>{try{await shared();}finally{await lock();}}};
   }catch(e){try{await shared?.();}finally{await lock();}throw e;}
 };
 env.reload();return env;
}
module.exports={createEnvironment,Dir};
