'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),{createEnvironment}=require('./manual-fixtures');
const S=require('../contracts/storage-status.js'),Status=require('../contracts/status.js');
const account='11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222';
const id=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const msg=(id,role,content)=>({id,role,content,textContent:content});
(async()=>{
 const e=createEnvironment(),b=e.box,A=b.CAEArchiveStoragePort,D=b.CAEArchiveJobDiagnostics;
 for(const provider of ['chatgpt','claude']){
  const V=b.CAEProviderJobProfiles[provider].writer(),renderer=b.CAEProviderJobProfiles[provider].renderer(),lock=await V.acquireLock(true,{rootHandle:e.root,workspaceId:account});let release;
  try{release=await V.acquireVaultGuard(e.root,lock,{workspaceId:account,operation:'manual_export'});const prefix=await V.resolveWorkspacePrefix(e.root,(provider==='claude'?'Claude':'ChatGPT')+'/Workspace_Fixture',account);const store=await V.openStore(e.root,{requireGuard:true,guardToken:lock});await store.useWorkspace(prefix,account);const port=A.vaultV2({provider,account,prefix,writer:V,store});
   const context=c=>({providerId:provider,workspaceId:account,conversationId:c.id,workspace:'Fixture',exportedAt:c.updated,timeZone:'UTC',legacyResourceReferences:true});
   const commit=(c,opts={})=>A.archiveObserved(port,A.capture(c,context(c)),{observation:c,renderer,allowPartialAppend:true,...opts});
   const record=async cid=>(await V.readWorkspaceIndex(e.root,prefix,account)).chats[cid];
   const read=async path=>(await (await V.lookupFile(e.root,path)).handle.getFile()).text();
   const txCount=async()=>{const t=await V.inspectTransactions(e.root,account);return Object.values(t.counts).reduce((a,v)=>a+v,0);};
   const metadata=async()=>Object.values((await V.readIndex(e.root,prefix,account)).metadata);
   let c={id:id(1),title:'Partial resources',created:'2026-11-01T00:00:00Z',updated:'2026-11-02T00:00:00Z',branchNode:'a1',source:provider==='claude'?'https://claude.ai/chat/'+id(1):'https://chatgpt.com/c/'+id(1),projectId:'',archived:false,archiveStateKnown:true,projectMembershipKnown:true,complete:false,completeness:{conversation:true,resources:false,metadata:true},resourceReferencesComplete:false,resourceInventoryComplete:true,coverageContract:1,messages:[msg('q1','user','Question'),msg('a1','assistant','Full answer')],resources:[],warnings:['Original unavailable']};
   assert.equal((await commit(c)).status,'saved');let prior=await record(c.id),body=await read(prior.path),count=await txCount();
   const coverage={},aggregate={},integrity=await V.sampleChatIntegrity(e.root,prefix,{[c.id]:prior},aggregate,coverage);assert.equal(integrity[c.id],'verified');assert.equal(aggregate[c.id],false);assert.equal(coverage[c.id].conversation,true);assert.equal(coverage[c.id].resources,false);
   assert.equal(S.chatKey({currency:'current',integrity:'verified',captureComplete:false,captureCoverage:coverage[c.id]}),'current');assert.match(S.coverageNote({integrity:'verified',captureComplete:false,captureCoverage:coverage[c.id]}),/Resources not fully archived/);
   for(let i=0;i<10;i++){const r=await commit({...c,warnings:['Original unavailable, repeated observation '+i]});assert.equal(r.status,'skipped');assert.equal(r.code,'VERIFIED_CURRENT');}
   assert.equal((await record(c.id)).sha256,prior.sha256);assert.equal(await read(prior.path),body);assert.equal(await txCount(),count);assert.equal((await metadata()).filter(x=>/PartialChats|PreservedCoverage/.test(x.path)).length,0);
   // Rendered export notes change and move to the end; the common CSD prefix
   // proof, not the rendered Markdown prefix, must recognize retained evidence.
   for(let i=2;i<=3;i++){c={...c,updated:'2026-11-0'+(i+1)+'T00:00:00Z',branchNode:'a'+i,messages:[...c.messages,msg('q'+i,'user','Question '+i),msg('a'+i,'assistant','Full answer '+i)],warnings:['Changed optional resource warning '+i]};const r=await commit(c);assert.equal(r.status,'saved',JSON.stringify(r));assert.equal(r.resourceEvidence?.priorContentPreserved,true);assert.match(await read((await record(c.id)).path),new RegExp('Full answer '+i));}
   assert.equal((await metadata()).filter(x=>/PartialChats|PreservedCoverage/.test(x.path)).length,0);
   // Same-revision enrichment (no original claim) is independent of dialogue.
   const beforeEnrichment=await read((await record(c.id)).path);c={...c,resourceReferencesComplete:true};const enrichment=await commit(c);assert.equal(enrichment.status,'saved');assert.equal(enrichment.priorRevisionRetained,true);assert.equal(await read(enrichment.priorRevisionPath),beforeEnrichment);prior=await record(c.id);body=await read(prior.path);assert.match(body,/capture_resource_references_complete: true/);assert.equal((await commit({...c,resourceReferencesComplete:false})).status,'skipped');assert.equal((await record(c.id)).sha256,prior.sha256);
   // Positively observed newer dialogue can advance if optional evidence is
   // no longer visible. Exact old bytes must survive; no stale branch merge.
   const legacy={...c,id:id(2),title:'Legacy partial',resourceReferencesComplete:false,coverageContract:0};assert.equal((await commit(legacy)).status,'saved');const old=await record(legacy.id),oldBody=await read(old.path);
   let next={...legacy,coverageContract:1,updated:'2026-11-07T00:00:00Z',branchNode:'a4',messages:[...legacy.messages,msg('q4','user','New'),msg('a4','assistant','New answer')]};const accepted=await commit(next);assert.equal(accepted.status,'saved',JSON.stringify(accepted));assert.equal(accepted.resourceEvidence.priorRevisionRetained,true);assert.equal(await read(accepted.resourceEvidence.priorRevisionPath),oldBody);assert.equal(digest(oldBody),old.sha256);
   assert.match(await read((await record(next.id)).path),/New answer/);const snapshots=(await metadata()).filter(x=>x.path.includes('/PreservedCoverage/'));assert.equal(snapshots.length,2);count=await txCount();assert.equal((await commit(next)).status,'skipped');assert.equal(await txCount(),count);
   // Previously visible thinking becomes unavailable in a positively newer
   // observation, even when resource references are reported complete.
   const t={...c,id:id(3),title:'Thinking hidden',messages:[msg('tq','user','Prompt'),msg('trace','thinking','Previously visible summary'),msg('ta','assistant','Answer')],resourceReferencesComplete:true};assert.equal((await commit(t)).status,'saved');const tr=await record(t.id),trace=await read(tr.path);assert.match(trace,/Previously visible summary/);const hidden={...t,updated:'2026-11-09T00:00:00Z',branchNode:'ta2',messages:[t.messages[0],t.messages[2],msg('tq2','user','More'),msg('ta2','assistant','New final answer')]};const hr=await commit(hidden);assert.equal(hr.status,'saved');assert.equal(await read(hr.resourceEvidence.priorRevisionPath),trace);assert.match(await read((await record(t.id)).path),/New final answer/);
   // Equal-time sibling, complete references, and exact replay of its candidate.
   const siblingBase={...c,id:id(4),title:'Equal-time branch',branchNode:'s1',complete:true,completeness:{conversation:true,resources:true,metadata:true},resourceReferencesComplete:true,resourceInventoryComplete:true,messages:[msg('sq','user','Shared question'),msg('s1','assistant','First sibling answer')]};
   assert.equal((await commit(siblingBase)).status,'saved');const sp=await record(siblingBase.id),sb=await read(sp.path);
   const sibling={...siblingBase,branchNode:'s2',messages:[siblingBase.messages[0],msg('s2','assistant','Second sibling answer')]};
   const sr=A.capture(sibling,context(sibling)),rt=await A.decodeCheckpoint(sr.identity,A.checkpoint(sr));
   const conflict=await A.archiveObserved(port,rt,{observation:sibling,renderer});assert.equal(conflict.code,'REVISION_ORDER_UNVERIFIED');assert.equal(conflict.candidateSaved,true);assert.equal(await read(sp.path),sb);assert.equal((await record(sibling.id)).sha256,sp.sha256);
   count=await txCount();assert.equal((await commit(sibling)).code,'REVISION_ORDER_UNVERIFIED');assert.equal(await txCount(),count);
   assert.equal((await commit({...siblingBase,resourceInventoryComplete:false})).status,'skipped');assert.equal(await read(sp.path),sb);
   const advanced={...sibling,updated:'2026-11-10T00:00:00Z'};const ar=await commit(advanced);assert.equal(ar.status,'saved');assert.equal(await read(ar.priorRevisionPath),sb);
   const now=await record(advanced.id),newBody=await read(now.path);const direct=await store.writeText(now.path,newBody.replace('Second sibling answer','Third sibling answer'),{kind:'chats',key:account+'|'+advanced.id,remoteChat:advanced,recovery:true});assert.equal(direct.code,'REVISION_ORDER_UNVERIFIED');assert.equal(await read(now.path),newBody);
   // Neither a truncated branch, older revision nor a local edit is waived.
   prior=await record(c.id);assert.equal((await commit({...c,completeness:{...c.completeness,conversation:false}})).code,'BRANCH_INCOMPLETE');assert.equal((await commit({...c,updated:'2026-11-01T00:00:00Z'})).code,'STALE_REVISION');assert.equal((await record(c.id)).sha256,prior.sha256);const file=(await V.lookupFile(e.root,prior.path)).handle,w=await file.createWritable();await w.write(body+'\nLocal annotation\n');await w.close();assert.equal((await commit(c)).code,'LOCAL_EDIT');assert.match(await read(prior.path),/Local annotation/);
   // Consecutively identical partial metadata is reused. Physical index/receipt counts stable.
   const name='_fixture_inventory.json',data='{"complete":false}\n';assert.equal((await A.snapshotMetadata(store,prefix,account,name,data,'job1')).status,'saved');count=await txCount();assert.equal((await A.snapshotMetadata(store,prefix,account,name,data,'job2')).status,'skipped');assert.equal(await txCount(),count);
   const report={};D.capture(report,A.capture(c,context(c)).core.document);const result=D.results(report);assert.equal(result.capture.dialogue_counts.complete,1);assert.equal(result.capture.resource_coverage_counts.incomplete,1);
   console.log('PASS common observed storage and independent dialogue evidence:',provider);
  }finally{await release?.();await lock();}
 }
 const p={currency:'current',integrity:'verified',captureComplete:false,captureCoverage:{conversation:true,resources:false}};
 assert.equal(S.chatKey(p),'current');assert.equal(S.chatKey({...p,captureCoverage:{conversation:false}}),'partial_update');assert.equal(S.chatKey({...p,captureCoverage:null}),'partial_update');assert.equal(S.chatKey({...p,currency:'outdated'}),'update_available');assert.equal(S.chatKey({...p,integrity:'modified'}),'local_edit');
 assert.equal(S.chatKey({currency:'current',integrity:'verified'}),'dialogue_unverified');assert.equal(S.chatKey({currency:'current',integrity:'verified',captureCoverage:{conversation:null}}),'dialogue_unverified');
 const legacy={enabled:true,status:'buffer_conflict',buffer:{pending:0,conflicts:1}};assert.equal(Status.fromLegacy(null,null,legacy).activity.code,'IDLE');assert.equal(Status.fromLegacy(null,null,{...legacy,status:'buffer_full'}).activity.code,'STOP');assert.equal(Status.fromLegacy(null,null,{...legacy,status:'error'}).activity.code,'ATT');assert.equal(Status.fromLegacy(null,null,{...legacy,enabled:false}).activity.code,'MAN');
 const poll={enabled:true,status:'idle',alarmArmed:true,activeCaptureConflicts:1,captureConflictDetails:[{id:'one',code:'LOCAL_EDIT'}],resourceActionRequired:0};assert.equal(Status.fromPolling(null,poll).activity.code,'IDLE');assert.equal(Status.fromPolling(null,{...poll,status:'running'}).activity.code,'REC');assert.equal(Status.fromPolling(null,{...poll,status:'waiting',lastCode:'VAULT_BUSY'}).activity.code,'WAIT');assert.equal(Status.fromPolling(null,{...poll,captureConflictDetails:[{id:'one',code:'CONFLICT'}]}).activity.code,'ATT');assert.equal(Status.fromPolling(null,{...poll,alarmArmed:false}).activity.code,'STOP');assert.equal(Status.withVaultAccess(Status.fromPolling(null,poll),'denied').activity.code,'ATT');
 console.log('PASS: current vs incomplete dialogue, resource-only limitations, exact no-op, preservation and nonblocking conflict status');
})().catch(e=>{console.error(e);process.exitCode=1;});
