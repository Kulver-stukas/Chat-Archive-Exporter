/* Exercise the actual query and command boundaries with installed adapters.
 * All injected IO is observable; writer/permission/job mutations are traps. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const base=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(base,p),'utf8');
const env=require('./provider-bootstrap').boot({window:{}}),R=env.ChatArchiveProviders;
vm.runInContext(read('providers/claude/storage-profile.js'),env,{filename:'providers/claude/storage-profile.js'});
vm.runInContext(read('lib/capability-runtime.js'),env,{filename:'lib/capability-runtime.js'});
const runtimeApi=env.CAECapabilityRuntime,plain=x=>JSON.parse(JSON.stringify(x));
const accounts={chatgpt:'private-account-15352',claude:'11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222'};
const profiles={chatgpt:env.ChatArchiveStorageProfile,claude:env.CAEProviderStorageProfiles.claude.profile};
const urls={chatgpt:'https://chatgpt.com/',claude:'https://claude.ai/'};
const allServices=Object.fromEntries([...new Set(Object.values(env.CAECapabilityCatalog.features).flatMap(f=>Array.from(f.services||[])))].map(k=>[k,true]));
let groups=0;
async function test(name,fn){try{await fn();groups++;}catch(e){e.message=name+': '+e.message;throw e;}}
function harness(id,settings={}){
 const descriptor=R.get(id),account=accounts[id],events=[],mutations=[];
 let verifies=0,restores=0,closed=0;
 const forbidden=name=>(...args)=>{mutations.push(name);throw Error('Forbidden query mutation: '+name);};
 const dir={name:'/private/fixture-root',isSameEntry:async other=>{events.push('same-entry');return other===dir;}},otherDir={name:'/private/replacement-root'};
 const writer={
  restoreWorkspaceDirectory:async a=>{assert.equal(a,account);restores++;events.push('restore');return settings.noRoot?null:settings.swapRoot&&restores>= (settings.swapRootAt||2)?otherDir:dir;},
  permissionState:async root=>{events.push('permission');if(settings.permissionError)throw settings.permissionError;assert.equal(root,settings.noRoot?null:dir);return {state:settings.noRoot?'no_handle':settings.permission||'granted'};},
  readJson:async(root,file)=>{assert.equal(root,dir);assert.equal(file,env.CAEVaultLayout.rootManifest,'query read conversation contents');events.push('root-manifest');if(settings.metadataError)throw settings.metadataError;return Object.hasOwn(settings,'manifest')?settings.manifest:{schema:'cae.vault.v2',schema_version:2};},
  registeredWorkspace:async(root,a)=>{assert.equal(root,dir);assert.equal(a,account);events.push('registration');if(settings.registrationError)throw settings.registrationError;return Object.hasOwn(settings,'registration')?settings.registration:{schema:'cae.workspace-registration.v2',provider_id:id,account_id:account,prefix:(id==='chatgpt'?'ChatGPT':'Claude')+'/Fixture'};},
  acquireVaultGuard:forbidden('acquireVaultGuard'),requestPermission:forbidden('requestPermission'),hasPermission:forbidden('hasPermission'),
  rememberWorkspaceDirectory:forbidden('rememberWorkspaceDirectory'),registerWorkspace:forbidden('registerWorkspace'),writeJson:forbidden('writeJson'),
  readIndex:forbidden('readIndex'),createWritable:forbidden('createWritable')
 };
 const getTab=async tabId=>{assert.equal(tabId,41);events.push('tab');return {id:tabId,url:settings.tabUrl||urls[id],discarded:settings.discarded===true};};
 const transport=provider=>{assert.equal(provider,id);return {verifyTab:async o=>{
  events.push('verify');verifies++;assert.equal(o.accountId,account);assert.equal(o.tabId,41);assert.equal(o.ensure,false,'query attempted bridge injection');assert.equal(o.forceStatus,true,'query trusted a cached session');assert.equal(o.timeout,8000);
  if(settings.verifyError&&verifies===(settings.failAt||1))throw settings.verifyError;
  const scope={observed:true,providerId:id,accountId:settings.wrongScopeAt===verifies?'other-account':account};
  if(settings.unverifiedAt===verifies)scope.observed=false;
  if(settings.wrongProviderAt===verifies)scope.providerId=id==='chatgpt'?'claude':'chatgpt';
  let ended=false;return {scope,rpc:{close(){assert.equal(ended,false,'RPC closed twice');ended=true;closed++;events.push('close');}}};
 }};};
 const host=runtimeApi.create({registry:R,getTab,transport,storage:d=>{assert.equal(d.id,id);return {profile:profiles[id],writer,legacy:id==='chatgpt'};},services:d=>{assert.equal(d.id,id);return settings.services||{...allServices};},now:()=> '2026-12-07T13:00:00.000Z'});
 return {descriptor,account,events,mutations,writer,dir,host,counts:()=>({verifies,restores,closed}),options:{provider:id,account,tabId:41,context_epoch:'private-foreground-epoch'}};
}

(async()=>{
 await test('read-only capability query verifies both installed providers and the original root',async()=>{
  for(const id of ['chatgpt','claude']){
   const h=harness(id),snapshot=await h.host.inspect(h.options);
   assert.equal(snapshot.schema,'cae.capability-snapshot.v1');assert.equal(snapshot.provider,id);assert.equal(snapshot.surface,'worker');
   assert.equal(snapshot.context.verified,true);assert.equal(snapshot.context.account_id,h.account);assert.equal(snapshot.context.context_epoch,h.options.context_epoch);
   assert.equal(snapshot.effective.features['inventory.chats'].readiness,'ready');assert.equal(snapshot.effective.features['monitor.chats'].readiness,'ready');
   assert.equal(snapshot.effective.features['vault.trash.chats'].readiness,'ready');
   assert.equal(snapshot.effective.features['vault.trash.files'].readiness==='ready',id==='chatgpt');
   assert.deepEqual(h.counts(),{verifies:2,restores:3,closed:2});assert.deepEqual(h.mutations,[]);
   assert(h.events.includes('root-manifest')&&h.events.includes('registration'),'query omitted physical root/workspace metadata');
   assert.equal(h.events.filter(x=>x==='root-manifest').length,1);assert.equal(h.events.filter(x=>x==='registration').length,1);
   assert.equal(h.events[0],'tab');assert.deepEqual(h.events.slice(-4),['verify','close','restore','same-entry']);
   const report=runtimeApi.report(snapshot,h.descriptor,{registry:R,ui:false}),serialized=JSON.stringify(report);
   assert.equal(report.schema,'cae.capability-report.v1');assert.equal(report.scope_verified,true);
   for(const secret of [h.account,h.dir.name,h.options.context_epoch,'account_id','context_epoch'])assert(!serialized.includes(secret),'support report leaked '+secret);
   assert(!Object.hasOwn(report.effective,'provider'),'support report unexpectedly expanded identity fields');
  }
 });

 await test('requested readiness, service and identity facts do not override trusted inspection',async()=>{
  const h=harness('claude',{permission:'prompt',services:{...allServices,trash:false}});
  const snapshot=await h.host.inspect({...h.options,verified:true,identity:{provider:'chatgpt',account_id:'forged-account'},context:{verified:true,provider:'chatgpt'},services:{trash:true,writer:true},storage:{bound:true,permission:'granted',rootCompatible:true,registered:true,localResourceTrash:true,maintenanceIdentity:true},effective:{features:{'vault.trash.files':{support:'implemented',readiness:'ready'}}},observations:{features:{'monitor.chats':{readiness:'ready'}}}});
  assert.equal(snapshot.context.provider,'claude');assert.equal(snapshot.context.account_id,h.account);
  assert.equal(snapshot.storage.permission,'prompt');assert.equal(snapshot.storage.localResourceTrash,false);
  assert.equal(snapshot.services.trash,false);assert.equal(snapshot.effective.features['monitor.chats'].readiness,'blocked');
  assert.notEqual(snapshot.effective.features['vault.trash.files'].readiness,'ready');assert.deepEqual(h.mutations,[]);
 });

 await test('invalid scope is refused before provider or filesystem reads',async()=>{
  for(const id of ['chatgpt','claude']){
   const h=harness(id);
   for(const invalid of [{account:'../../outside'},{tabId:'41'},{context_epoch:''},{context_epoch:-1},{provider:'missing-adapter'}]){
    await assert.rejects(h.host.inspect({...h.options,...invalid}),e=>e.code==='WORKSPACE_UNVERIFIED');
   }
   assert.deepEqual(h.events,[]);assert.deepEqual(h.mutations,[]);
  }
 });

 await test('mismatched or discarded tab cannot reuse client readiness',async()=>{
  for(const id of ['chatgpt','claude'])for(const patch of [{tabUrl:urls[id==='chatgpt'?'claude':'chatgpt']},{discarded:true}]){
   const h=harness(id,patch),snapshot=await h.host.inspect({...h.options,verified:true});
   assert.equal(snapshot.context.verified,false);assert.equal(snapshot.error.reason,'WAIT_TAB');
   assert.equal(snapshot.effective.features['inventory.chats'].readiness,'waiting');assert.equal(snapshot.effective.features['inventory.chats'].requires_action,false);assert.equal(snapshot.effective.account_id,null);
   assert.deepEqual(h.counts(),{verifies:0,restores:0,closed:0});assert.deepEqual(h.mutations,[]);
  }
 });

 await test('first and second verification close RPCs and invalidate account/provider changes',async()=>{
  for(const id of ['chatgpt','claude'])for(const point of [1,2])for(const field of ['wrongScopeAt','unverifiedAt','wrongProviderAt']){
   const h=harness(id,{[field]:point}),snapshot=await h.host.inspect(h.options);
   assert.equal(snapshot.context.verified,false);assert.equal(snapshot.error.reason,'WORKSPACE_CHANGED');
   assert.equal(snapshot.effective.features['monitor.chats'].readiness,'verification_required');
   assert.equal(h.counts().verifies,point);assert.equal(h.counts().closed,point);
   assert.equal(h.counts().restores,point===1?0:2);assert.deepEqual(h.mutations,[]);
  }
 });

 await test('physical root replacement and denied permission cannot report a writable capability',async()=>{
  for(const id of ['chatgpt','claude']){
   for(const swapRootAt of [2,3]){
    const h=harness(id,{swapRoot:true,swapRootAt}),snapshot=await h.host.inspect(h.options);
    assert.equal(snapshot.error.reason,'VAULT_CHANGED');assert.equal(snapshot.effective.features['export.vault'].readiness,'blocked');
    assert.equal(snapshot.effective.features['monitor.chats'].readiness,'blocked');
    assert.deepEqual(h.counts(),{verifies:swapRootAt-1,restores:swapRootAt,closed:swapRootAt-1});assert.deepEqual(h.mutations,[]);
   }
   for(const patch of [{permission:'denied'},{noRoot:true}]){
    const inaccessible=harness(id,patch),s=await inaccessible.host.inspect(inaccessible.options);
    assert.equal(s.context.verified,true);assert.equal(s.effective.features['export.vault'].readiness,'blocked');
    assert.equal(s.effective.features['conversation.read'].readiness,'ready');
    assert.deepEqual(inaccessible.mutations,[]);assert.equal(inaccessible.counts().verifies,2);assert.equal(inaccessible.counts().closed,2);
   }
  }
 });

 await test('physical Vault metadata rejects incompatible roots and foreign workspace registrations',async()=>{
  for(const id of ['chatgpt','claude']){
   for(const manifest of [{schema:'cae.vault.v1',schema_version:1},{schema:'cae.vault.v2',schema_version:3},{schema:'other-format',schema_version:2},null]){
    const h=harness(id,{manifest}),snapshot=await h.host.inspect(h.options);
    assert.notEqual(snapshot.storage.rootCompatible,true);assert.notEqual(snapshot.effective.features['export.vault'].readiness,'ready');
    assert.notEqual(snapshot.effective.features['monitor.chats'].readiness,'ready');assert.deepEqual(h.mutations,[]);
    if(manifest!==null){assert.equal(snapshot.storage.rootCompatible,false);assert.equal(snapshot.effective.features['export.vault'].reason,'VAULT_INCOMPATIBLE');}
   }
   const prefix=(id==='chatgpt'?'ChatGPT':'Claude')+'/Fixture';
   const valid={schema:'cae.workspace-registration.v2',provider_id:id,account_id:accounts[id],prefix};
   for(const registration of [null,{...valid,provider_id:id==='chatgpt'?'claude':'chatgpt'},{...valid,account_id:'other-private-account'},{...valid,prefix:'../Foreign'},{...valid,schema:'cae.workspace-registration.v3'}]){
    const h=harness(id,{registration}),snapshot=await h.host.inspect(h.options);
    assert.equal(snapshot.storage.rootCompatible,true);assert.notEqual(snapshot.storage.registered,true);
    for(const feature of ['monitor.chats','vault.trash.chats']){assert.equal(snapshot.effective.features[feature].readiness,'blocked');assert.equal(snapshot.effective.features[feature].reason,'VAULT_WORKSPACE_UNREGISTERED');}
    assert.deepEqual(h.mutations,[]);
    if(registration===null){assert.equal(snapshot.effective.features['conversation.read'].readiness,'ready');assert.equal(snapshot.effective.features['export.vault'].readiness,'ready','valid unregistered root cannot initialize an archive');}
   }
   const unreadable=harness(id,{metadataError:Error('PRIVATE_METADATA /private/root')}),snapshot=await unreadable.host.inspect(unreadable.options);
   assert.notEqual(snapshot.effective.features['export.vault'].readiness,'ready');assert.deepEqual(unreadable.mutations,[]);
   assert(!JSON.stringify(runtimeApi.report(snapshot,unreadable.descriptor,{registry:R,ui:false})).includes('PRIVATE_METADATA'));
  }
 });

 await test('provider and storage failures yield safe projections without raw error data',async()=>{
  const cases=[
   {verifyError:Object.assign(Error('PRIVATE_TOKEN account /private/root'),{httpStatus:403}),expected:'HTTP_403'},
   {verifyError:Object.assign(Error('PRIVATE_TOKEN account /private/root'),{code:'BRIDGE_UNAVAILABLE'}),expected:'BRIDGE_UNAVAILABLE'},
   {permissionError:Object.assign(Error('PRIVATE_TOKEN account /private/root'),{code:'raw_private_token'}),expected:'OBSERVATION_UNAVAILABLE'}
  ];
  for(const id of ['chatgpt','claude'])for(const fixture of cases){
   const h=harness(id,fixture),snapshot=await h.host.inspect(h.options),report=runtimeApi.report(snapshot,h.descriptor,{registry:R,ui:false});
   assert.equal(report.query_error,fixture.expected);assert.notEqual(snapshot.effective.features['monitor.chats'].readiness,'ready');
   if(fixture.expected==='BRIDGE_UNAVAILABLE'){
    assert.equal(snapshot.context.verified,false);assert.equal(snapshot.effective.account_id,null);
    assert.equal(snapshot.effective.features['monitor.chats'].readiness,'waiting');assert.equal(snapshot.effective.features['monitor.chats'].requires_action,false);
   }
   const text=JSON.stringify(report);for(const secret of ['PRIVATE_TOKEN','raw_private_token','/private/root',h.account,h.options.context_epoch])assert(!text.includes(secret));
   assert.equal(h.counts().closed,fixture.permissionError?1:0);assert.deepEqual(h.mutations,[]);
  }
 });

 await test('service registration is based on callable implementations and preserves incomplete provider coverage',async()=>{
  const original={};const set=(key,value)=>{original[key]=env[key];env[key]=value;};
  const f=()=>{throw Error('Service registration executed an operation.');};
  const writer={acquireVaultGuard:f,restoreWorkspaceDirectory:f,permissionState:f};
  try{
   set('ChatArchiveVault',writer);set('CAEProviderStorageProfiles',{claude:{profile:profiles.claude,writer:()=>writer}});
   set('ChatArchiveMarkdown',{createRenderer:f});set('CAECSDCore',{compile:f});set('ChatArchiveExportSelection',{validate:f});
   set('ChatArchiveManualJobs',{submit:f,downloadChanged:f});set('CAEWorkspaceSnapshot',{submit:f,review:f});
   set('ChatArchiveLibraryJobs',{monitor:f,inspect:f});set('CAECatalogJobs',{supports:id=>id==='claude',monitor:f,inspect:f});
   set('ChatArchiveTrashJobs',{review:f,submitFor:f,inspect:f});set('ChatArchiveVaultIntegrity',{scan:f,createForWriter:f});
   set('ChatArchiveVaultMaintenance',{build:f,run:f});set('ChatArchiveVaultImport',{plan:f,accept:f,runEntry:f});
   set('ChatArchiveWorkspaceActivity',{read:f,publish:f});set('CAECommonActivity',{supports:id=>['chatgpt','claude'].includes(id),inspect:f,record:f});set('ChatArchiveVaultDiagnostics',{reportFor:f});
   set('CAEPortablePreferences',{read:f,write:f});set('CAEUINavigation',{remember:f,restore:f});
   set('CAEConversationPackage',{build:f});set('ChatArchiveZip',{makeZip:f});set('CAEProviderTools',{attach:f});
   const ports={chatgpt:{enable:f,pause:f,inspect:f,hint:f},claude:{enable:f,pause:f,inspect:f,prepareDeletion:f,completeDeletion:f}};
   const options={registry:R,background:{port:id=>ports[id]}};
   const legacy=runtimeApi.servicesFor(R.get('chatgpt'),options),other=runtimeApi.servicesFor(R.get('claude'),options);
   for(const id of ['renderer','selection','workspace_export','writer','monitor','resource_monitor','chat_lifecycle','trash','integrity','diagnostics','navigation','activity'])assert.equal(legacy[id]&&other[id],true,id);
   assert.equal(legacy.download,true);assert.equal(other.download,true);
   for(const id of ['preferences','legacy_import','maintenance','resource_lifecycle']){assert.equal(legacy[id],true,id);assert.equal(other[id],false,id+' falsely claimed Claude implementation');}
   assert.equal(other.reconciliation,true);assert.equal(legacy.reconciliation,false);
   assert.equal(runtimeApi.servicesFor(R.get('claude'),{...options,ui:true}).download,true);
   assert.equal(runtimeApi.servicesFor(R.get('chatgpt'),{...options,ui:true}).reconciliation,false);
   for(const bindings of [{reconciliation:{review:true,refresh:true}},{reconciliation:{review:f}},{reconciliation:{refresh:f}}])assert.equal(runtimeApi.servicesFor(R.get('chatgpt'),{...options,ui:true,bindings}).reconciliation,false,'noncallable or partial UI binding enabled reconciliation');
   const bindings={reconciliation:{review:f,refresh:f}};
   assert.equal(runtimeApi.servicesFor(R.get('chatgpt'),{...options,ui:true,bindings}).reconciliation,true);
   const h=harness('chatgpt',{services:{...allServices,reconciliation:false}}),snapshot=await h.host.inspect(h.options);
   assert.notEqual(runtimeApi.report(snapshot,R.get('chatgpt'),{registry:R,ui:true}).effective.features['vault.reconciliation'].readiness,'ready');
   assert.equal(runtimeApi.report(snapshot,R.get('chatgpt'),{registry:R,ui:true,bindings}).effective.features['vault.reconciliation'].readiness,'ready');
   delete writer.acquireVaultGuard;assert.equal(runtimeApi.servicesFor(R.get('claude'),options).writer,false);
   delete env.ChatArchiveTrashJobs.submitFor;assert.equal(runtimeApi.servicesFor(R.get('chatgpt'),options).trash,false);
   delete ports.claude.inspect;assert.equal(runtimeApi.servicesFor(R.get('claude'),options).monitor,false);
  }finally{for(const [key,value]of Object.entries(original))env[key]=value;}
 });

 await test('fresh query verification defeats cached ChatGPT account identity without changing legacy transport defaults',async()=>{
  let currentAccount=accounts.chatgpt,requests=0,closes=0;const wires=[];
  const isolated=require('./provider-bootstrap').boot({window:{},AbortSignal,location:{origin:urls.chatgpt.slice(0,-1),pathname:'/'},fetch:async request=>{
   assert.equal(request,'/api/auth/session');requests++;return {ok:true,json:async()=>({accessToken:'PRIVATE_ACCESS_TOKEN',account:{id:currentAccount},user:{}})};
  }});
  vm.runInContext(read('providers/chatgpt/api.js'),isolated,{filename:'providers/chatgpt/api.js'});
  vm.runInContext(read('lib/capability-runtime.js'),isolated,{filename:'lib/capability-runtime.js'});
  const api=isolated.window.ChatArchiveApi,descriptor=isolated.ChatArchiveProviders.legacy;
  assert.equal((await api.status()).accountId,accounts.chatgpt);assert.equal(requests,1);
  currentAccount='other-private-account';
  assert.equal((await api.status()).accountId,accounts.chatgpt,'fixture failed to exercise actual session cache');assert.equal(requests,1);
  const io={get:async id=>({id,url:urls.chatgpt}),query:async()=>[],ensure:async()=>{throw Error('Read-only verification injected a bridge.');},connect:()=>({
   call:async(wire,args)=>{wires.push({wire,args:plain(args)});assert.equal(wire,'CAE_STATUS');return api.status(Boolean(args.force));},close:()=>{closes++;}
  })};
  const transport=isolated.ChatArchiveJobTransport.create(isolated.ChatArchiveJobProfile,io);
  const cached=await transport.verifyTab({tabId:41,accountId:accounts.chatgpt,ensure:false});cached.rpc.close();
  assert.deepEqual(wires.at(-1).args,{});assert.equal(requests,1,'legacy default verification behavior changed');
  await assert.rejects(transport.verifyTab({tabId:41,accountId:accounts.chatgpt,ensure:false,forceStatus:true}),e=>e.code==='WORKSPACE_CHANGED');
  assert.deepEqual(wires.at(-1).args,{force:true});assert.equal(requests,2);assert.equal(closes,2,'forced mismatch leaked RPC');
  currentAccount=accounts.chatgpt;
  const dir={isSameEntry:async other=>other===dir};
  const writer={restoreWorkspaceDirectory:async()=>dir,permissionState:async()=>{currentAccount='other-private-account';return {state:'granted'};},
   readJson:async(root,file)=>{assert.equal(root,dir);assert.equal(file,isolated.CAEVaultLayout.rootManifest);return {schema:'cae.vault.v2',schema_version:2};},
   registeredWorkspace:async(root,a)=>{assert.equal(root,dir);assert.equal(a,accounts.chatgpt);return {schema:'cae.workspace-registration.v2',provider_id:'chatgpt',account_id:a,prefix:'ChatGPT/Fixture'};}};
  const query=isolated.CAECapabilityRuntime.create({registry:isolated.ChatArchiveProviders,getTab:io.get,transport:()=>transport,storage:()=>({profile:isolated.ChatArchiveStorageProfile,writer}),services:()=>({...allServices}),now:()=> '2026-12-07T13:00:00.000Z'});
  const snapshot=await query.inspect({provider:'chatgpt',account:accounts.chatgpt,tabId:41,context_epoch:5});
  assert.equal(requests,4,'query did not independently refresh both session checks');assert.equal(closes,4);
  assert.deepEqual(wires.slice(-2).map(x=>x.args),[{force:true},{force:true}]);
  assert.equal(snapshot.context.verified,false);assert.equal(snapshot.error.reason,'WORKSPACE_CHANGED');
  assert.equal(snapshot.effective.features['monitor.chats'].readiness,'verification_required');
  assert(!JSON.stringify(isolated.CAECapabilityRuntime.report(snapshot,descriptor,{registry:isolated.ChatArchiveProviders,ui:false})).includes('PRIVATE_ACCESS_TOKEN'));
 });

 await test('background enable rejects unsupported modes before the installed port executes',async()=>{
  const calls=[],ports=['chatgpt','claude'].map(id=>({id,enable:o=>{calls.push([id,'enable',o]);return o;},pause:o=>{calls.push([id,'pause',o]);return o;},inspect:o=>{calls.push([id,'inspect',o]);return o;}}));
  const host=env.CAEBackgroundHostFactory.create({registry:R,ports,getTab:async()=>null});
  for(const bad of [{scope:'active',enrollment:'all'},{enrollment:'not_a_mode'},{enrollment:'tracked',sources:true},{scope:undefined,enrollment:'tracked'}]){
   await assert.rejects(host.command('claude','enable',{...bad,effective:{features:{'monitor.chats':{readiness:'ready'}}},services:{monitor:true}}),e=>e.code==='CAPABILITY_MODE_UNAVAILABLE');
  }
  assert.equal(calls.length,0);
  const oldClaude={account:accounts.claude,tabId:41,enrollment:'tracked_and_new'};
  assert.equal(await host.command('claude','enable',oldClaude),oldClaude);assert.equal(calls[0][2],oldClaude);assert.equal(Object.hasOwn(oldClaude,'scope'),false,'compatibility omission was rewritten');
  for(const scope of ['active','workspace'])for(const enrollment of ['tracked','tracked_and_new','all']){
   const choices={accountId:accounts.chatgpt,tabId:41,scope,enrollment,sources:true};
   assert.equal(await host.command('chatgpt','enable',choices),choices);assert.equal(calls.at(-1)[2],choices);
  }
  const pause={account:accounts.claude,scope:'active',enrollment:'previous_future_mode'};
  assert.equal(await host.command('claude','pause',pause),pause);
  assert.equal(await host.command('chatgpt','inspect',accounts.chatgpt),accounts.chatgpt);
 });

 await test('actual worker capability ingress is UI-only and sanitizes response errors',async()=>{
  const source=read('worker.js'),start=source.indexOf('function caeMessageContext(sender)'),end=source.indexOf("  if(message?.type==='CAE_CURRENT_WATCH')",start);
  assert(start>=0&&end>start,'worker capability ingress could not be located');
  const block=source.slice(start,end)+'\n return false;\n});',calls=[];let listener,queryError=null;
  const context={ChatArchiveProviders:R,chrome:{runtime:{id:'self',getURL:p=>'chrome-extension://self/'+p,onMessage:{addListener:fn=>{listener=fn;}}}},capabilityRuntime:{inspect:async options=>{calls.push(options);if(queryError)throw queryError;return {schema:'fixture-query-result'};}}};
  vm.runInNewContext(block,context,{filename:'worker-capability-ingress.js'});
  const message={type:'CAE_CAPABILITIES',options:{provider:'claude',account:accounts.claude,tabId:41,context_epoch:4}};
  for(const sender of [
   {id:'other',url:'chrome-extension://self/panel.html'},
   {id:'self',url:'chrome-extension://self/offscreen.html'},
   {id:'self',url:'https://untrusted.invalid/',tab:{id:41,url:'https://untrusted.invalid/'},frameId:0},
   ...['chatgpt','claude'].flatMap(id=>[0,1].map(frameId=>({id:'self',url:urls[id],tab:{id:41,url:urls[id]},frameId}))),
   {id:'self',tab:{id:41}},
  ])assert.equal(listener(message,sender,()=>{throw Error('Unauthorized query responded.');}),false);
  assert.equal(calls.length,0);
  const invoke=sender=>new Promise(resolve=>assert.equal(listener(message,sender,resolve),true));
  for(const page of ['panel.html','popup.html','options.html']){
   const response=await invoke({id:'self',url:'chrome-extension://self/'+page+'?tab=41#tools',tab:{id:82},frameId:0});
   assert.equal(response.ok,true);assert.equal(calls.at(-1),message.options);
  }
  assert.equal(listener({...message,target:'other'},{id:'self',url:'chrome-extension://self/panel.html'},()=>{}),false);
  queryError=Object.assign(Error('PRIVATE_TOKEN /private/account'),{code:'private_account_token'});
  const failed=await invoke({id:'self',url:'chrome-extension://self/panel.html'});
  assert.equal(failed.ok,false);assert.equal(failed.code,'CAPABILITY_QUERY_UNAVAILABLE');assert(!JSON.stringify(failed).includes('PRIVATE_TOKEN'));assert(!JSON.stringify(failed).includes('private_account_token'));
  queryError=Object.assign(Error('PRIVATE_TOKEN'),{code:'WORKSPACE_UNVERIFIED'});
  assert.equal((await invoke({id:'self',url:'chrome-extension://self/popup.html'})).code,'WORKSPACE_UNVERIFIED');
 });

 console.log(`PASS: ${groups} capability runtime groups, read-only verification, root/scope races, service facts, command modes and UI-only worker ingress`);
})().catch(e=>{console.error(e);process.exitCode=1;});
