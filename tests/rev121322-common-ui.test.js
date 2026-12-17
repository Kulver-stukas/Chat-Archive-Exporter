'use strict';
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),E=require('../lib/export-selection'),U=require('../ui/state'),A=require('../lib/vault-access'),{boot}=require('./provider-bootstrap'),{createEnvironment,Dir}=require('./manual-fixtures');
require('../lib/hash');
(async()=>{
 const registry=boot({}).ChatArchiveProviders,session={},storage={get:async k=>({[k]:structuredClone(session[k])}),set:async o=>Object.assign(session,structuredClone(o))};
 const chat={id:'chat-1',branchNode:'a1',messages:[{id:'q1',role:'user',content:'private fixture body',attachments:[{key:'one',fileId:'file-one',name:'secret.txt',origin:'uploaded',messageId:'q1'}]},{id:'a1',role:'assistant',content:'answer',attachments:[{key:'two',fileId:'file-two',name:'other.txt',origin:'generated',messageId:'a1'}]}]};
 const b={accountId:'workspace-one',conversationId:chat.id};
 for(const provider of ['chatgpt','claude']){
  const policy=U.monitorSettingsPolicy(registry.get(provider));assert(policy.chat&&policy.files&&policy.enrollments.includes('all'));assert(U.fileMonitorSettings({...policy,originals:false},{known:true,bound:true}).editable,'metadata independent of original capability');assert(!U.fileMonitorSettings({...policy,files:false},{bound:true}).editable);
  assert(U.fileMonitorSettings(policy,{bound:false,enabled:true}).editable,'can pause without grant');
  const c=E.createCurrentSelectionState(storage,provider),v=await c.restore(b,chat,{all:true}),file=E.choices(chat,E.DEFAULTS)[0].files[0].id;
  E.toggleChoice(v.selected,v.excluded.text,'q1',false);E.toggleChoice(v.files,v.excluded.files,file,false);
  E.changeChoices(chat,E.DEFAULTS,v.selected,v.files,'question',v.excluded);assert(!v.selected.has('q1'));
  E.changeChoices(chat,E.DEFAULTS,v.selected,v.files,'files',v.excluded);assert(!v.files.has(file));assert.equal(v.files.size,1);
  await c.save(b,chat,v.selected,v.files,v.excluded);
  const fresh=E.createCurrentSelectionState(storage,provider),restored=await fresh.restore(b,chat,{all:true});assert.deepEqual([...restored.files],[...v.files]);assert(restored.excluded.files.has(file));assert(restored.excluded.text.has('q1'));
  const append=structuredClone(chat);append.messages.push({id:'q2',role:'user',content:'new'});append.branchNode='q2';const appended=await fresh.restore(b,append,{all:true});assert(!appended.selected.has('q2'));assert(appended.files.size===1);
  const edited=structuredClone(chat);edited.branchNode='a2';edited.messages[1].id='a2';edited.messages[1].content='changed';const lost=await fresh.restore(b,edited,{all:true});assert.equal(lost.files.size,0);assert(fresh.pending(b));await fresh.save(b,edited,lost.selected,lost.files,lost.excluded);const review=E.createCurrentSelectionState(storage,provider);await review.restore(b,edited,{all:true});assert(review.pending(b));assert(!review.pending({...b,accountId:'other'}));
  const different=await review.restore({...b,accountId:'other'},edited,{all:true});assert(different.selected.size>0);
 }
 assert(!JSON.stringify(session).includes('private fixture body')&&!JSON.stringify(session).includes('secret.txt'));
 const idle=A.bindingStatus({monitor:{enabled:false,activeWriter:false,pendingWrites:true,queue:5,buffer:{pending:1,conflicts:1}},manual:null,library:null,trash:[]});assert(idle.allowed&&idle.retainOriginal);assert.equal(idle.retained.pending,1);
 for(const patch of [{monitor:{enabled:true}},{monitor:{enabled:false,activeWriter:true}},{library:{enabled:true}},{manual:{active:true,destination:'vault'}},{trash:[{active:true}]}])assert(!A.bindingStatus({monitor:{enabled:false},manual:null,library:null,trash:[],...patch}).allowed);
 assert(A.bindingStatus({monitor:{enabled:false},manual:{active:true,destination:'download'},trash:[]}).allowed);assert(!A.bindingStatus({monitor:null,trash:[]}).allowed);
 const e=createEnvironment(),V=e.box.ChatArchiveVault,other=new Dir(e.root.name);await V.rememberWorkspaceDirectory(e.account,e.root);
 const B=e.box.CAEVaultAccess,admit=fn=>fn();await B.disconnect(V,e.account,e.root,{assertIdle:async()=>idle,admit});assert.equal(await V.restorePausedDirectory(e.account),null);await V.rememberWorkspaceDirectory(e.account,e.root);await V.rememberPausedDirectory(e.account,e.root);await B.disconnect(V,e.account,e.root,{assertIdle:async()=>idle,admit});assert.equal(await V.restoreWorkspaceDirectory(e.account),null);assert(await (await V.restorePausedDirectory(e.account)).isSameEntry(e.root));
 await B.changeBinding(V,e.account,null,other,{assertIdle:async()=>idle,admit});assert(await (await V.restoreWorkspaceDirectory(e.account)).isSameEntry(other));await B.disconnect(V,e.account,other,{assertIdle:async()=>idle,admit});assert(await (await V.restorePausedDirectory(e.account)).isSameEntry(e.root));
 await V.rememberWorkspaceDirectory(e.account,e.root);const g=await e.guardedStore();
 try{const target=g.prefix+'/_control-test.json';await V.writeFile(e.root,target,'before');await V.writeFile(e.root,target,'after');const r=(await V.inspectTransactions(e.root,e.account)).transactions.find(x=>x.path===target&&x.previous);assert(r);const jp=e.box.CAEVaultLayout.journalDir(g.prefix)+'/tx-'+r.id+'.json',d=JSON.parse(await e.read(jp)),loc=await V.lookupFile(e.root,jp),write=async(h,x)=>{const w=await h.createWritable();await w.write(JSON.stringify(x));await w.close();};
  await write(loc.handle,{...d,phase:'prepared'});const first=await g.v.reconcileVerifiedReceipts();assert(first.reconciled.some(x=>x.id===r.id&&x.phase==='committed'));assert.equal(await e.read(target),'after');
  const unknown=randomUUID(),aborted=randomUUID(),parent=(await V.parentDirectory(e.root,jp)).dir;await write(await parent.getFileHandle('tx-'+unknown+'.json',{create:true}),{...d,id:unknown,phase:'prepared',previous:{bytes:1,sha256:'0'.repeat(64)},intended:{bytes:1,sha256:'1'.repeat(64)}});await write(await parent.getFileHandle('tx-'+aborted+'.json',{create:true}),{...d,id:aborted,phase:'prepared',previous:d.intended,intended:{bytes:1,sha256:'2'.repeat(64)}});
  const next=await g.v.reconcileVerifiedReceipts();assert(next.reconciled.some(x=>x.id===aborted&&x.phase==='aborted'));assert(!next.reconciled.some(x=>x.id===unknown));assert.equal(await e.read(target),'after');
 }finally{await g.release();}
 console.log('PASS common Current session, category exclusions, capability settings, parked Vault binding, exact control receipt recovery');
})().catch(e=>{console.error(e);process.exitCode=1;});
