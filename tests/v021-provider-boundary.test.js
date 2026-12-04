'use strict';
const assert=require('node:assert/strict');
const {createEnvironment,Dir}=require('./manual-fixtures');
const env=createEnvironment(),box=env.box,C=box.ChatArchiveProviderContracts,L=box.CAEVaultLayout,R=box.CAEResources;
const legacy=box.ChatArchiveProviders.legacy,account=env.account,id=env.chat(1).id;
const fake=C.defineProvider({id:'fixture',displayName:'Fixture',hostPatterns:['https://fixture.invalid/*'],matchesUrl:u=>typeof u==='string'&&u.startsWith('https://fixture.invalid/'),bridgeFiles:['fixture.js'],operations:['status','getChat'],capabilities:{conversations:true}});
const registry=C.createRegistry([legacy,fake],legacy.id);
const scope={accountId:account,observed:true,providerId:'fixture',display:'Workspace test'};
assert.equal(registry.bind('https://fixture.invalid/chat/'+id,scope).key,JSON.stringify(['fixture',account]));
assert.equal(registry.bind('https://fixture.invalid/chat/'+id,{accountId:account,observed:true}).reason,'unverified_scope');
assert.equal(registry.bind('https://fixture.invalid/chat/'+id,scope,{providerId:'chatgpt',accountId:account}).reason,'scope_changed');
assert.equal(registry.bind('https://chatgpt.com/c/'+id,scope).reason,'unverified_scope');
assert.equal(registry.bind('https://fixture.invalid/chat/'+id,{...scope,observed:'true'}).ok,false);
assert.equal(registry.bind('https://unsupported.invalid/',scope).reason,'unsupported_host');
assert.throws(()=>registry.clientFor('unknown',()=>({})),/Unknown provider/);
assert.throws(()=>L.workspaceRegistration('../fixture',account),/Invalid provider/);
assert.throws(()=>L.workspaceRegistration('fixture','../x'),/Invalid workspace/);
const pfx='Fixture/',fixtureStorage={providerId:'fixture',folderName:'Fixture',claimDir:L.providerClaimRoot('fixture'),workspaceSchema:'cae.chats.v2',indexSchema:'cae.resources.v2',
 validAccount:x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{3,120}$/.test(x),validPrefix:p=>typeof p==='string'&&/^Fixture\/Workspace_[a-zA-Z0-9_-]+$/.test(p),
 registrationPath:a=>L.workspaceRegistration('fixture',a),resourceIndexPath:L.resourceIndex,
 resourcePath:(p,k)=>p+({'chats':'/.cae/chats.json','library':'/_Library/_inventory.json'}[k]||'/.cae/'+k+'.json'),
 resourceKeys:a=>[R.key('fixture',a,'workspace_tree','archive')],workspaceSpec:a=>({label:'Same name',token:a,side:'prefix',prefix:'Workspace_',display_name:'Same name'}),
 containerSpec:()=>null,knownProjects:()=>[],sameChatRevision:(item,r)=>item.id===r.conversation_id&&item.updated===r.updated&&item.title===r.title,
 chatTimestamp:x=>Number.isFinite(Date.parse(x))?Date.parse(x):null,chatFingerprint:x=>JSON.stringify([x.id,x.updated]),projectFromHeader:()=>'',canonical:x=>String(x||''),isProject:()=>false,gptId:()=>'',maintenanceSourceIdentity:()=>null};
const V=box.ChatArchiveVault;
assert.throws(()=>V.createForProfile(fixtureStorage),/Explicit onboarding/);
assert.throws(()=>V.createForProfile({...fixtureStorage,folderName:'ChatGPT'},{assertAllowed:async()=>{}}),/overlaps legacy/);
const F=V.createForProfile(fixtureStorage,{assertAllowed:async()=>{},paths:box.ChatArchivePaths});
const renderer=box.ChatArchiveMarkdown.createRenderer({providerId:'fixture',displayName:'Fixture',defaultSource:c=>'https://fixture.invalid/chat/'+c.id,mapSandboxLinks:s=>s});
const chat={id,title:'Identical title',created:'2026-11-01T00:00:00Z',updated:'2026-11-02T00:00:00Z',messages:[{id:'prompt-1',role:'user',content:'Prompt',time:'2026-11-01T00:00:00Z'},{id:'response-1',role:'assistant',content:'Fixture answer'}]};
const md=renderer.renderMarkdown(chat,{workspace:'Same name',exportedAt:'2026-11-12T02:00:00Z',timeZone:'UTC'});
async function guarded(writer,root,account,preferred,fn){const lock=await writer.acquireLock(true);assert(lock);let release;try{release=await writer.acquireVaultGuard(root,lock,{workspaceId:account,operation:'manual_export'});const prefix=await writer.resolveWorkspacePrefix(root,preferred,account);const store=await writer.openStore(root,{requireGuard:true});await store.useWorkspace(prefix,account);return await fn(store,prefix);}finally{try{await release?.();}finally{await lock();}}}
(async()=>{
 const root=new Dir();const key=account+'|'+id;
 let cp,fp,cpPath,fpPath;
 await guarded(V,root,account,'ChatGPT/Same name',async(s,p)=>{cp=p;cpPath=p+'/_Unassigned/Identical title ['+id+'].md';assert.equal((await s.writeText(cpPath,md.replace('provider: fixture','provider: chatgpt').replace('Fixture answer','ChatGPT answer'),{kind:'chats',key,remoteChat:chat})).status,'saved');});
 await guarded(F,root,account,pfx+'Workspace_Same',async(s,p)=>{fp=p;fpPath=p+'/_Unassigned/Identical title ['+id+'].md';await assert.rejects(()=>s.writeText(fpPath,md.replace('provider: fixture','provider: chatgpt'),{kind:'chats',key}),/invalid conversation header/);await assert.rejects(()=>s.writeText(cpPath,md,{kind:'chats',key}),/Unsafe Vault path|outside/);assert.equal((await s.writeText(fpPath,md,{kind:'chats',key,remoteChat:chat})).status,'saved');
  const job={key:'library:original-1',fileId:'original-1',name:'Original.bin',path:p+'/_Library/Original.bin',expectedBytes:5};const bytes=new Uint8Array([0,1,2,3,4]),d=await s.decideSource(job,account),t=await s.beginSource(d,job);await t.stream.write(bytes);await s.stageSourceCommit(job,d,box.ChatArchiveHash.hex(bytes),bytes.length);await t.stream.close();await s.completeSource(job,d,t,box.ChatArchiveHash.hex(bytes),bytes.length);assert.equal(s.getSourceIndex(account+'|'+job.key).bytes,5);
 });
 assert(cp.startsWith('ChatGPT/')&&fp.startsWith('Fixture/')&&cp!==fp);
 assert.equal((await V.registeredWorkspace(root,account)).prefix,cp);assert.equal((await F.registeredWorkspace(root,account)).prefix,fp);
 const cText=await (await (await V.lookupFile(root,cpPath)).handle.getFile()).text();const fText=await (await (await F.lookupFile(root,fpPath)).handle.getFile()).text();assert(cText.includes('ChatGPT answer')&&fText.includes('Fixture answer')&&!fText.includes('ChatGPT answer'));
 assert.equal((await V.readJson(root,cp+'/.cae/chats.json')).chats[id].path,cpPath);assert.equal((await F.readJson(root,fp+'/.cae/chats.json')).chats[id].path,fpPath);
 assert.equal((await V.inspectTransactions(root,account)).counts.unresolved,0);assert.equal((await F.inspectTransactions(root,account)).counts.unresolved,0);
 assert(!(await V.inspectTransactions(root,account)).transactions.some(x=>x.path.startsWith('Fixture/')));
 assert.equal((await F.readIndex(root,fp,account)).sources[account+'|library:original-1'].bytes,5);
 console.log('PASS: provider-qualified scope, safe namespaces, identical IDs in actual common writer and Markdown, original bytes and scoped receipts');
})().catch(e=>{console.error(e);process.exitCode=1;});
