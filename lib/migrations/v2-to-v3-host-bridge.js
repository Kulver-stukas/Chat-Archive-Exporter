/* Extension-page host. No worker queue, automatic binding or provider-specific endpoints. */
(function(root){
'use strict';
const {requireOK:ok,createV2ToV3Orchestrator}=root.CAERebuildProcess;
const A=root.CAEArtifactObservation,C=root.CAECSDArtifact,F=root.CAEVaultV3FSA,W=root.CAEWorkingVault;
const P=root.CAERebuildPlan,M=root.CAEV2Inventory;
const emptyCoverage=()=>Object.fromEntries(A.dimensions.map(k=>[k,null]));
async function separate(source,target){
 async function checkPair(a,b,code){
  ok(typeof a?.isSameEntry==='function'&&typeof a?.resolve==='function'&&typeof b?.resolve==='function','ROOT_UNVERIFIED');
  let same,ab,ba;
  try{[same,ab,ba]=await Promise.all([a.isSameEntry(b),a.resolve(b),b.resolve(a)])}
  catch{ok(false,'ROOT_UNVERIFIED')}
  ok(typeof same==='boolean'&&(ab===null||Array.isArray(ab))&&(ba===null||Array.isArray(ba)),'ROOT_UNVERIFIED');
  if(same||ab!==null||ba!==null){
   const relation=same?'same':ab!==null?'contains':'inside';
   throw Object.assign(Error(code),{code,relation});
  }
 }
 await checkPair(source,target,'ROOT_OVERLAP');
 for(const dir of await root.ChatArchiveManualStore.boundRoots()){
  await checkPair(target,dir,'TARGET_BOUND');await checkPair(source,dir,'SOURCE_BOUND');
 }
}
async function empty(dir){for await(const _ of dir.entries())ok(false,'TARGET_NOT_EMPTY')}
async function inventory(source,signal){
 await F.permission(source,'read');
 return (await M.scan(M.readPort(source),{signal,detail:true})).workspaces;
}
function gateway(provider,account){
 const job=root.CAEProviderJobProfiles[provider],transport=root.ChatArchiveJobTransport.forProvider(provider);
 const auth={accountId:account,timeout:120000,forceStatus:true};
 async function read(op,args){
  const {result,tabId}=await transport.readBound({...auth,recover:!auth.tabId},op,args);
  auth.tabId=tabId;return result;
 }
 async function verify(){
  const found=await transport.verifyTab({...auth,ensure:false});
  found.rpc.close();
 }
 return {read,verify,
  transfer:(x,guard)=>job.catalogBytes(x.row,x.route,transport,auth,guard)};
}
async function open({source,target,workspace,options,store,remote=gateway(workspace.provider,workspace.account),signal}){
 const {provider,account}=workspace,job=root.CAEProviderJobProfiles[provider],writer=job.writer();
 ok(writer.storage.validAccount(account),'SCOPE');
 const scope={providerId:provider,workspaceId:account,namespace:null};
 const id=(kind,artifactId)=>A.identity({...scope,kind,artifactId});
 const catalogId=id('cae.inventory.resources','workspace-resources');
 const ensure=async()=>{
  await F.permission(source,'read');await F.permission(target,'read');
  await separate(source,target);
 };
 await ensure();
 const roots=await Promise.all([source,target].map(h=>writer.physicalRootIdentity(h)));
 ok(roots.every(Boolean)&&roots[0]!==roots[1],'ROOT_ID');
 let rootId;
 const session=store.session(roots[1],()=>({rootId,roots,scope,options,selection:selection.slice()}));
 const saved=await session.load();
 if(saved){
  ok(A.digest([roots,scope])===A.digest([saved.roots,saved.scope]),'TARGET_OWNER');
  rootId=saved.rootId;
  await F.opened(scope,{development:true,dir:target,writer,rootId,check:ensure});
 }else await empty(target);
 let selection=saved?.selection||[];
 if(saved)ok(A.digest(options)===A.digest(saved.options),'OPTIONS_CHANGED');
 const alive=()=>ok(!signal.aborted,'STOPPED');
 async function discover(work){
  alive();
  const list=await remote.read('list');
  ok(Array.isArray(list?.items)&&(!list.scope||list.scope.accountId===account),'SCOPE');
  alive();
  const catalog=options.catalog?root.CAEResourceCatalog.snapshot(job,account,await remote.read('libraryInventory')):null;
  const files=catalog?W.catalogRows(catalog,job):new Map();
  let config=null;
  alive();
  if(options.config){
   const raw=await remote.read('workspaceSnapshot',{projectIds:null,includePersonalization:true,includeConfiguration:true});
   const profile=root.CAEConfigurationProfiles[provider];
   const model=profile.liveModel?profile.liveModel(raw,account):profile.configModel(raw,account,{saved:false});
   ok([model.accountDoc,model.workspaceDoc,model.schedulesDoc,...(model.projects||[]).flatMap(p=>[p.doc,p.display])]
    .every(d=>!d||d===true||d.account===account),'SCOPE');
   config={sections:W.configSections(model),evidence:model.identityEvidence?.length?A.digest(model.identityEvidence):null};
  }
  alive();
  return {workspace:work,roots,scope,catalog,files,config,compare:P.compare(work,{...list,items:job.monitorItem?list.items.map(x=>job.monitorItem(x)):list.items},files),revision:saved?.revision||0};
 }
 let view=await discover(workspace);
 const chatIndex=new Map(view.compare.chats.map(x=>[x.id,x]));
 const preview=choices=>{
  const candidate=P.plan(view,choices);
  if(saved)ok(candidate.fingerprint===saved.fingerprint,'STALE_PLAN');
  selection=candidate.operations.slice();return candidate;
 };
 async function fresh(){
  await ensure();
  const work=(await inventory(source,signal)).find(x=>x.provider===provider&&x.account===account);
  ok(work&&A.digest(work)===A.digest(workspace),'SOURCE_CHANGED');
  return work;
 }
 const discovery={
  async revalidate(plan){
   const next=await discover(await fresh());
   ok(P.plan(next,selection).fingerprint===plan.fingerprint,'STALE_PLAN');
   view=next;await remote.verify();
  },
  async finish(){await fresh();await remote.verify()}
 };
 const access={development:true,dir:target,writer,check:async()=>{
  await F.permission(source,'read');await F.permission(target,'readwrite');
 }};
 let port;
 async function prepareTarget(prior,check){
  await ensure();check();
  if(!prior){
   await empty(target);await remote.verify();check();
   rootId=(await F.initialize(access,scope)).root_id;
  }
  access.rootId=rootId;
  port=await root.CAEVaultV3Runtime.create().bind(scope,access);
 }
 const record=(identity,data,coverage=emptyCoverage(),metadata={},relations=[])=>C.encode(A.make({
  identity,content:{type:identity.kind,version:1,data},metadata,coverage,relations}));
 const stamp=()=>new Date().toISOString();
 async function capture(op,proofs,check){
  check();await remote.verify();check();
  if(op==='catalog')return [record(catalogId,view.catalog,{...emptyCoverage(),inventory:view.catalog.complete,metadata:false,originals:false},
    {title:'Library and Project Sources',source:'provider',saved:stamp()})];
  if(op==='config'){
   const {sections,evidence}=view.config;
   return [record(id('cae.configuration','saved-workspace'),{sections},{...emptyCoverage(),metadata:false},
    {title:'Configuration',source:'provider',coverage:'partial',saved:stamp(),...(evidence?{identityDigest:evidence}:{})})];
  }
  if(op.startsWith('chat/')){
   const chat=chatIndex.get(op.slice(5));ok(chat);
   const d=await remote.read('observation',{chat:{id:chat.id,updated:chat.updated},scope:'observed_graph',purpose:'graph',requireCurrent:false});
   root.CAEConversationObservation.validate(d,id('cae.conversation',chat.id));
   ok(d.content.data.scope==='observed_graph'&&d.content.data.activeEvidence==='provider','OBSERVATION_SCOPE');
   // Defer only a validated provider graph with a non-certified active dialogue.
   if(d.coverage.dialogue!==true){
    const gaps=d.extensions.filter(x=>x.type===A.FRAGMENT&&x.data.leaf===d.content.data.active&&x.data.fragment.disposition!=='excluded');
    keepPartial(chat.id,d);
    diagnostics.set(chat.id,gaps.length?'Unresolved source fragments · '+gaps.length:'Active dialogue or final turn unconfirmed');
   }
   if(d.coverage.dialogue!==true)return {defer:d.coverage.dialogue===false?'DIALOGUE_INCOMPLETE':'DIALOGUE_UNKNOWN'};
   return [C.encode(d)];
  }
  const x=view.files.get(op.slice(5)),catalog=proofs.get('catalog');
  ok(x&&!x.reason&&catalog);
  const data=root.CAEResourceCatalog.snapshot(job,account,await remote.read('libraryInventory'));
  const current=W.catalogRows(data,job).get(x.key);
  ok(current&&!current.reason&&current.signature===x.signature,'FILE_CHANGED');check();
  const bytes=await remote.transfer(current,async()=>{check();await access.check()});
  ok(bytes instanceof Uint8Array&&bytes.length<=x.route.cap&&(x.route.size===null||x.route.size===bytes.length),'SIZE');
  let raw='';
  for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const payload={bytes:bytes.length,sha256:F.sha(bytes)},blob=id('cae.storage.binary',payload.sha256);
  const member=W.memberFor({kind:'artifact',identity:catalogId,revisionId:catalog.records[0].revision,elementId:null},x);
  return [record(blob,{...payload,base64:btoa(raw)}),{member,payload}];
 }
 async function verifyOne(p){
  const head=await port.read(p.identity);
  ok(head.state==='verified'&&head.revision===p.revision&&A.textDigest(C.serialize(head.record))===p.sha256,'RECEIPT_CHANGED');
  if(p.identity.kind==='cae.inventory.original')ok((await port.resolve(head.record)).complete,'LINK');
  return head.record;
 }
 async function verify(op,p){
  ok(p.op===op&&p.records.length===(op.startsWith('file/')?2:1));
  for(const r of p.records)await verifyOne(r);
 }
 async function publish(op,staged,check){
  const proof={op,records:[]};
  if(op.startsWith('chat/'))root.CAEConversationObservation.validate(staged[0].artifact,id('cae.conversation',op.slice(5)));
  else if(op==='catalog')ok(A.sameIdentity(staged[0].artifact.identity,catalogId)&&A.digest(staged[0].artifact.content.data)===A.digest(view.catalog));
  else if(op==='config')ok(A.sameIdentity(staged[0].artifact.identity,id('cae.configuration','saved-workspace'))&&
   A.digest(staged[0].artifact.content.data.sections)===A.digest(view.config.sections));
  else{
   const x=view.files.get(op.slice(5)),m=staged[1]?.member;
   ok(x&&!x.reason&&m?.data.key===x.key&&m.data.signature===x.signature&&
    A.sameIdentity(m.target.identity,catalogId)&&A.sameIdentity(staged[0].artifact.identity,id('cae.storage.binary',staged[1].payload.sha256)));
  }
  const publishOne=async rec=>{
   check();await remote.verify();check();await access.check();
   let receipt=await port.verifyPublication(rec,null);
   if(!receipt){
    const result=await port.publish(rec,{expectedRevision:null,check,requireComplete:op.startsWith('file/')});
    ok(['saved','skipped'].includes(result.status),result.code||'PUBLISH');
    receipt=await port.verifyPublication(rec,null);
   }
   ok(receipt,'READBACK');
   const item={identity:rec.artifact.identity,...receipt};
   await verifyOne(item);proof.records.push(item);
  };
  await publishOne(staged[0]);
  if(op.startsWith('chat/'))proof.graph=staged[0].artifact.content.data.admittedGraphComplete===true;
  if(op.startsWith('file/')){
   const {member,payload}=staged[1],blob=proof.records[0];
   const link={id:'blob',type:'cae.attachment.blob',version:1,ownership:'provider',data:{sha256:payload.sha256},
    requiredFor:['verify','publish'],from:null,target:{kind:'artifact',identity:blob.identity,revisionId:blob.revision,elementId:null}};
   await publishOne(record(id('cae.inventory.original',A.digest(member)),payload,emptyCoverage(),{},[member,link]));
   proof.bytes=payload.bytes;proof.sha=payload.sha256;
  }
  return proof;
 }
 async function audit(proofs,pending){
  const expected=new Set(selection);
  ok([...proofs.keys()].every(k=>expected.has(k))&&(!pending||expected.has(pending)));
  await ensure();await F.opened(scope,access);
  const known=new Map();
  for(const p of proofs.values())for(const r of p.records)known.set(A.digest(r.identity),r.revision);
  if(pending){
   const staged=await session.staged({pending},pending);
   const key=A.digest(staged[0].artifact.identity);
   if(!known.has(key))known.set(key,null);
   if(staged[1])known.set(A.digest(id('cae.inventory.original',A.digest(staged[1].member))),null);
  }
  const dirs=await (await target.getDirectoryHandle('.cae')).getDirectoryHandle('records');
  for await(const [key,d] of dirs.entries()){
   ok(known.has(key)&&d.kind==='directory','FOREIGN_RECORD');
   const revision=known.get(key);
   if(revision){
    for await(const [name,h] of d.entries()){
     ok(['payloads','receipts'].includes(name)&&h.kind==='directory','FOREIGN_RECORD');
     for await(const [name2] of h.entries())ok(name2===(name==='payloads'?revision+'.csd.json':'00000001.json'),'FOREIGN_VERSION');
    }
   }
  }
 }
 const admit=fn=>root.CAEVaultAccess.bindingAdmission(async()=>{await ensure();return fn()});
 // Private, ephemeral text only. Never include this in a checkpoint or receipt.
 const diagnostics=new Map(),partial=new Map();
 let remainingChars=4000000;
 function keepPartial(id,d){
  const g=d.content.data,path=g.paths.find(p=>p.leaf===g.active);
  if(!path||!remainingChars)return;
  const index=new Map(d.elements.map(e=>[e.id,e]));
  const messages=[];
  for(const item of path.items){
   const m=index.get(item.elementId)?.data.variants.find(v=>v.id===item.variantId)?.value;
   if(!['assistant','user'].includes(m?.role))continue;
   const text=m.textContent||m.content;
   if(typeof text==='string'&&text.trim())messages.push({role:m.role,text});
  }
  if(!messages.length)return;
  const output=JSON.stringify({complete:false,scope:'active path only, missing content possible, no original files',messages},null,2);
  if(output.length<=remainingChars){partial.set(id,output);remainingChars-=output.length}
 }
 const commands={prepareTarget:(...args)=>admit(()=>prepareTarget(...args)),audit,capture,
  publish:(...args)=>admit(()=>publish(...args)),verify,reconcile:(proofs,deferred)=>{
   const result=P.reconcile(view,proofs,deferred);
   return {...result,retry:result.retry.map(x=>({...x,detail:diagnostics.get(x.id),partialText:partial.get(x.id)}))};
  }};
 let consumed=false;
 return {view,saved,preview,async execute(plan,update){
  ok(!consumed&&P.plan(view,selection).fingerprint===plan.fingerprint,'STALE_ACTION');consumed=true;
  const canonical=P.plan(view,selection);
  return root.navigator.locks.request('cae.rebuild.'+roots[1],{ifAvailable:true},lock=>{
   ok(lock,'BUSY');
   return createV2ToV3Orchestrator({
   discovery,commands,stateStore:session,uiProtocol:{update}
  }).run(canonical,signal);
  });
 }};
}
root.CAERebuildHost={open,inventory,separate};
})(globalThis);
