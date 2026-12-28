/* Durable explicit manual snapshot jobs for provider profiles. No background discovery.
 * Jobs store normalized inventory IDs and outcomes; the pinned handle is in the
 * existing manual handle store. One network item at a time, short guarded commit.
 */
(function(root){'use strict';
 const KEY='cae.workspace-snapshot.v1.',ALARM='cae-workspace-snapshot-v1',R=root.ChatArchiveProviders,S=root.ChatArchiveManualStore;
 const active=new Set(['queued','running','waiting','paused']);
 const key=(p,a)=>KEY+p+'.'+a,iso=()=>new Date().toISOString(),fail=(message,code)=>Object.assign(Error(message),{code});
 const idOk=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{8,120}$/.test(x);
 const profile=p=>root.CAEProviderStorageProfiles?.[p];
 const safeCode=e=>['WORKSPACE_CHANGED','WAIT_TAB','BRIDGE_UNAVAILABLE','TIMEOUT','VAULT_BUSY','VAULT_STALE','VAULT_PERMISSION_REQUIRED','VAULT_GUARD_UNAVAILABLE','VAULT_GUARD_RELEASE','INCOMPLETE_CONTENT','INCOMPLETE_INVENTORY','RESOURCE_LIMIT','INVALID_RESPONSE','LOCAL_EDIT','RESOURCE_DOWNGRADE','PLACEMENT_UNVERIFIED','BRANCH_INCOMPLETE','UNSUPPORTED_FILENAME','API_COOLDOWN','WORKSPACE_UNVERIFIED','RESOURCE_REVISION_CHANGED','LIFECYCLE_REVIEW','STAGED_CHECKSUM','DIALOGUE_ACK_FAILED','VAULT_DISK_VERIFY','INVALID_STORAGE_CONTRACT'].includes(e?.code)?e.code:Number.isInteger(e?.httpStatus)?'HTTP_'+e.httpStatus:'UNAVAILABLE';
 const C=()=>root.CAEResourceCatalog,CATALOG='_Library/_resource_catalog.json',LIMIT=8*1024*1024,BUDGET=512*1024*1024;
 let running=false;
 const runtime=root.CAEArchiveJobRuntime,queue=runtime.serial();
 const reviews=new Map();
 const timer=runtime.wakeTimer(()=>tick(),{mode:'first'});
 function kick(){if(!running)timer.wake(150);}

 function writer(p){const f=profile(p)||root.CAEProviderJobProfiles?.[p];if(!f)throw Error('Vault provider unavailable.');return f.writer();}
 async function read(p,a){return (await chrome.storage.local.get(key(p,a)))[key(p,a)]||null;}
 async function save(j){j.updated_at=iso();root.CAEArchiveJobDiagnostics.event(j);if(new TextEncoder().encode(JSON.stringify(j)).length>2*1024*1024)throw Error('Snapshot metadata bound exceeded.');await chrome.storage.local.set({[key(j.provider,j.account)]:j});await root.CAECommonActivity?.record(j.provider,j.account,'manual',summary(j),'snapshot').catch(()=>{});}
 async function jobs(){return Object.entries(await chrome.storage.local.get(null)).filter(([k,v])=>k.startsWith(KEY)&&v?.schema==='cae.workspace-snapshot-job.v1').map(([,v])=>v);}
 function summary(j){if(!j)return null;const {id,provider,status,kind,phase,cursor,total,counts,coverage,lastCode,created_at,updated_at,outcomes,finished_at,resourceCounts,resourceCursor,resourceIds,stepStats,detailsOmitted}=j;return {schema:'cae.workspace-snapshot-report.v1',exporter_version:root.chrome?.runtime?.getManifest?.()?.version||null,exporter_revision:root.chrome?.runtime?.getManifest?.()?.version_name||null,id,provider,status,kind,phase,cursor,total,counts,coverage,lastCode,created_at,updated_at,finished_at,resourceCounts:resourceCounts||{},resourceCursor:resourceCursor||0,resourceTotal:resourceIds?.length||0,stepStats:stepStats||{},detailsOmitted:detailsOmitted||0,outcomes,results:root.CAEArchiveJobDiagnostics.results(j)};}
 const transport=j=>root.ChatArchiveJobTransport.forProvider(j.provider);
 async function verify(j){return transport(j).verifyTab({tabId:j.tabId,accountId:j.account,timeout:120000});}
 async function fetchBound(j,type,args={}){const result=await transport(j).readBound({tabId:j.tabId,accountId:j.account,timeout:120000,recover:j.background===true||!!j.schema},type,args);j.tabId=result.tabId;return result;}
 async function guarded(j,dir,fn){const V=writer(j.provider),permission=await V.permissionState(dir);await root.ChatArchiveVaultDiagnostics?.appendFor(j.provider,j.account,'snapshot_commit_access',{worker:permission.state}).catch(()=>{});if(permission.state!=='granted')throw fail('Original Vault permission required.','VAULT_PERMISSION_REQUIRED');const lock=await V.acquireLock(true,{rootHandle:dir,workspaceId:j.account});if(!lock)throw Object.assign(fail('Writer busy.','VAULT_BUSY'),{busySource:'local_lock'});let release;try{release=await V.acquireVaultGuard(dir,lock,{workspaceId:j.account,jobId:j.id,operation:j.catalogJob?'library':j.background?'background_update':'manual_export',trigger:j.background?'alarm':'manual',source:j.catalogJob?'catalog_jobs':j.background?'provider_monitor':'workspace_snapshot'}).catch(e=>{if(e.code==='VAULT_BUSY')e.busySource=e.claimReview?'persistent_claim':'vault_guard';throw e;});const {rpc,scope}=await verify(j);rpc.close();if(j.background)j.check();try{await V.verifySameDirectory(dir,await V.restoreWorkspaceDirectory(j.account));}catch(e){throw fail('Original Vault binding changed or is unavailable.','VAULT_STALE');}if(j.background)j.check();const identity={account_id:j.account,display_name:scope.display,workspace_name:scope.display,user_name:scope.userName};const prefix=await V.resolveWorkspacePrefix(dir,V.storage.folderName+'/Workspace_'+j.account.slice(0,8),j.account,identity);const store=await V.openStore(dir,{requireGuard:true,guardToken:lock});await store.useWorkspace(prefix,j.account,identity);return await fn(store,prefix,V,scope);}finally{try{await release?.();}finally{await lock();}}}
 function note(j,id,status,code=null,kind='chat'){j.counts[status]=(j.counts[status]||0)+1;root.CAEArchiveJobDiagnostics.recordOutcome(j,{kind,status});if(j.outcomes.length<2000)j.outcomes.push({id,kind,status,code});else j.detailsOmitted=(j.detailsOmitted||0)+1;}
 const systemic=e=>['WAIT_TAB','WORKSPACE_CHANGED','VAULT_BUSY','VAULT_STALE','VAULT_PERMISSION_REQUIRED','VAULT_GUARD_UNAVAILABLE','VAULT_GUARD_RELEASE','API_COOLDOWN','VAULT_DISK_VERIFY','VAULT_JOURNAL','DIALOGUE_ACK_FAILED','INVALID_STORAGE_CONTRACT','WORKSPACE_UNVERIFIED','BRIDGE_UNAVAILABLE'].includes(e?.code)||[401,429].includes(e?.httpStatus)||['NotAllowedError','SecurityError','QuotaExceededError','NotReadableError','InvalidStateError','NoModificationAllowedError'].includes(e?.name);
 const text=(x)=>JSON.stringify(x,null,2)+'\n';
 const metadata=(...args)=>root.CAEArchiveStoragePort.snapshotMetadata(...args);
 // RETIRE IN C (R06). Keep the indexed receipt and body guard together until C3 cold recovery.
 async function readCatalog(V,dir,prefix,account,index){const rec=index.metadata[account+'|snapshot:'+CATALOG];if(!rec)return [];if(rec.path!==prefix+'/'+CATALOG)throw fail('Catalog path mismatch.','VAULT_STALE');const f=await V.lookupFile(dir,rec.path);if(!f)throw fail('Catalog missing.','VAULT_STALE');const bytes=await f.handle.getFile();if(bytes.size>C().MAX_BYTES||bytes.size!==rec.bytes||await V.digestStream(bytes)!==rec.sha256)throw fail('Local resource catalog differs from verified bytes.','LOCAL_EDIT');const data=JSON.parse(await bytes.text());if(data.schema!=='cae.resource-catalog.v1'||data.provider!==V.storage.providerId||!Array.isArray(data.items))throw fail('Invalid catalog.','VAULT_STALE');for(const row of data.items)C().checkScope(V.storage.providerId,account,row);return C().merge(data.items);}
 async function catalogMerge(j,store,prefix,V,rows,{allowEmpty=false}={}){if(!rows?.length&&!allowEmpty)return [];for(const row of rows||[])C().checkScope(j.provider,j.account,row);const old=await readCatalog(V,store.rootHandle,prefix,j.account,store.index),merged=C().merge(old,rows),packet=C().packet(j.provider,merged,{discovery:'observed_chat_and_provider_resources',retainsPrior:true});const body=text(packet);if(new TextEncoder().encode(body).length>C().MAX_BYTES)throw fail('Catalog byte bound exceeded.','RESOURCE_LIMIT');if(j.catalogJob)j.check();const r=await metadata(store,prefix,j.account,CATALOG,body);if(r.status==='conflict')throw fail('Resource catalog edited locally.','LOCAL_EDIT');return merged;}
 function queueResources(j,rows){const ids=new Set(j.resourceIds||[]);for(const r of rows||[])if(r?.requestable===true&&!r.identityConflict&&C().clean(r))ids.add(r.id);if(ids.size>10000)throw fail('Resource inventory exceeds limit.','RESOURCE_LIMIT');j.resourceIds=[...ids];}
 async function readState(j,dir,{resources=true,chats=true}={}){const V=writer(j.provider),reg=await V.registeredWorkspace(dir,j.account);if(!reg)return {V,reg:null,items:[],index:null,chats:{}};const index=await V.readIndex(dir,reg.prefix,j.account);return {V,reg,index,items:resources?await readCatalog(V,dir,reg.prefix,j.account,index):[],chats:chats?(await V.readWorkspaceIndex(dir,reg.prefix,j.account)).chats:{}};}
 async function resourceCommit(j,dir,id){const st=await readState(j,dir),r=st.items.find(x=>x.id===id);if(!r?.requestable||r.identityConflict)return {status:'unavailable',code:'INVALID_RESPONSE'};const before=st.index.sources[j.account+'|resource:'+id];
  if(before&&!before.pending&&!before.deleted_at&&!before.local_restore_at&&!before.purge_pending&&r.representation==='original'&&before.bytes===r.size&&before.source_identity===id){const f=await st.V.lookupFile(dir,before.path);if(f&&await st.V.digestStream(await f.handle.getFile())===before.sha256)return {status:'skipped',bytes:before.bytes};}
  // Reserve before transfer; interruption does not reset the job-wide budget.
  const reserve=r.representation==='original'?r.size:LIMIT;if(!Number.isSafeInteger(reserve)||reserve<0||reserve>LIMIT||(j.resourceBudgetUsed||0)+reserve>BUDGET)return {status:'unavailable',code:'RESOURCE_LIMIT'};j.resourceBudgetUsed=(j.resourceBudgetUsed||0)+reserve;await save(j);
  const {result:d}=await fetchBound(j,'resourceRead',{resource:r});
  C().checkScope(j.provider,j.account,d);
  const bytes=C().payload(r,d,LIMIT),hash=root.ChatArchiveHash.hex(bytes);j.resourceBudgetUsed-=reserve-bytes.length;
  return guarded(j,dir,async(store,prefix,V)=>{const now=(await readCatalog(V,dir,prefix,j.account,store.index)).find(x=>x.id===id);if(!C().sameTransfer(r,now))throw fail('Resource inventory changed.','VAULT_STALE');const prior=store.getSourceIndex(j.account+'|resource:'+id);
   if(prior?.deleted_at||prior?.local_restore_at||prior?.purge_pending)return {status:'conflict',code:'LIFECYCLE_REVIEW'};
   if(prior&&!prior.pending){const f=await V.lookupFile(dir,prior.path);if(f){const actual=await V.digestStream(await f.handle.getFile());if(actual!==prior.sha256)return {status:'conflict',code:'LOCAL_EDIT'};if(actual===hash)return {status:'skipped',bytes:bytes.length};return {status:'conflict',code:'RESOURCE_REVISION_CHANGED'};}}
   const P=root.ChatArchivePaths,original=r.representation==='original',name=P.sourceFilename(original?r.name:r.name+'.extracted.txt',r.fileId,d.mime);let parent=prefix+'/_Library/'+(original?'Originals':'Extracted')+'/'+P.safe(id.replace(/:/g,'_'),110);if(r.projectId){const spec=V.storage.containerSpec('project',r.projectId,r.project);if(!spec)throw fail('Invalid project resource placement.','INVALID_RESPONSE');await store.registerContainers([spec]);parent=prefix+'/'+store.containerRows.find(x=>x.type==='project'&&x.id===r.projectId).directory+'/Sources/'+P.safe(id.replace(/:/g,'_'),110);}const job={key:'resource:'+id,fileId:r.fileId,projectId:r.projectId||null,path:parent+'/'+name,name:r.name,expectedBytes:bytes.length,sourceLocation:r.representation+':'+hash,category:r.kind,sourceIdentity:id};
   const decision=await store.decideSource(job,j.account);if(decision.action!=='download')return {status:decision.status||'skipped',bytes:decision.downloadedBytes||0};if(decision.prior_record&&decision.before)return {status:'conflict',code:'LOCAL_EDIT'};let target;try{target=await store.beginSource(decision,job);await target.stream.write(bytes);await store.stageSourceCommit(job,decision,hash,bytes.length);await target.stream.close();await store.completeSource(job,decision,target,hash,bytes.length);return {status:'saved',bytes:bytes.length};}catch(e){if(target&&!target.closed)await store.abortSource(target).catch(()=>{});throw e;}});}
 // Immutable logical conversation observation. The detached checkpoint contains
 // the public CSD and bounded, allowlisted catalog/placement evidence, not a
 // second provider payload or physical projection. Resume re-verifies scope.
 const A=()=>root.CAEArchiveStoragePort;
 const canAppendPartial=(...args)=>A().canAppendPartial(...args); // historical test/compatibility surface
 const dialogueItem=(j,item)=>root.CAEDialogueStorage.item({operationId:j.id,backend:j.dialogue_backend,
   providerId:j.provider,workspaceId:j.account,conversationId:item.id});
 const observationKey=item=>'observation:'+item.id;
 function evidenceHash(value){return root.ChatArchiveHash.hex(new TextEncoder().encode(JSON.stringify(value)));}
 async function prepareObservation(j,item){
  const typed=!!root.ChatArchiveProviders?.get(j.provider)?.dialogueCaptureRevision&&(j.background||j.captureObservation===true);
  const {result,scope}=await fetchBound(j,typed?'observation':'chat',typed?{chat:{id:item.id,...(j.background?{updated:item.updated}:{})},scope:'selected_path',purpose:'archive'}:{chat:{id:item.id}}),providerReadAt=Date.now();
  const c=typed?(await root.CAEConversationObservation.readProjection({providerId:j.provider,workspaceId:j.account,conversationId:item.id,purpose:'archive',read:()=>result})).chat:result;
  if(c?.current?.readOnly===true||c?.transient===true||c?.id!==item.id||!Array.isArray(c.messages)||!Number.isFinite(Date.parse(c.updated)))throw fail('Invalid normalized conversation.','INCOMPLETE_CONTENT');
  if(j.background){j.check();if(c.completeness?.conversation!==true||c.messages.at(-1)?.role!=='assistant'||c.archiveStateKnown!==true||c.projectMembershipKnown!==true||Date.parse(c.updated)!==Date.parse(item.updated)||String(c.projectId||'')!==String(item.projectId||'')||c.archived!==item.archived||c.title!==item.title)return {outcome:{status:'deferred',code:'REVISION_OR_COMPLETENESS_UNVERIFIED'}};}
  if(c.archiveStateKnown!==true||c.projectMembershipKnown!==true){c.completeness={...c.completeness,metadata:false};c.complete=false;}
  const record=A().capture(c,{conversationId:c.id,providerId:j.provider,workspace:scope.display,workspaceId:j.account,exportedAt:c.updated||iso(),legacyResourceReferences:true});
  const observed=Object.fromEntries(['id','title','updated','created','projectId','projectName','archived','archiveStateKnown','projectMembershipKnown','complete','resourceReferencesComplete','resourceInventoryComplete'].filter(k=>['string','boolean','number'].includes(typeof c[k])).map(k=>[k,c[k]]));
  observed.coverageContract=1;observed.completeness=Object.fromEntries(['conversation','resources','metadata'].filter(k=>typeof c.completeness?.[k]==='boolean').map(k=>[k,c.completeness[k]]));observed.excludedCategories=Array.isArray(c.excludedCategories)?c.excludedCategories.filter(x=>x==='account_and_project_memory'):[];observed.resources=C().merge(c.resources||[]);observed.placementProjectName=typeof item.project==='string'?item.project.slice(0,500):null;observed.providerReadAt=providerReadAt;
  if(new TextEncoder().encode(JSON.stringify(observed)).length>C().MAX_BYTES)throw fail('Observation evidence exceeds limit.','RESOURCE_LIMIT');
  if(record.core.document.completeness.conversation===false){
    observed.completeness.conversation=false;observed.complete=false;
  }
  return {record,observed};
 }
 async function commitObservation(j,dir,item,record,c,publish){
  return guarded(j,dir,async(store,prefix,V)=>{
    const access={prefix,writer:V,store};
    const binding=publish?null:await dialogueItem(j,item).bind(access);
    if(!j.background&&c.resources?.length){try{const merged=await catalogMerge(j,store,prefix,V,c.resources),wanted=new Set(c.resources.map(r=>r.id));queueResources(j,merged.filter(r=>wanted.has(r.id)));}catch(e){if(systemic(e))throw e;j.resourceCounts ||= {};j.resourceCounts.inventory_conflict=(j.resourceCounts.inventory_conflict||0)+1;if(j.outcomes.length<2000)j.outcomes.push({id:c.id,kind:'resource_inventory',status:'conflict',code:safeCode(e)});else j.detailsOmitted=(j.detailsOmitted||0)+1;}}
    const renderer=root.CAEProviderJobProfiles[j.provider].renderer();
    if(!j.background)root.CAEArchiveJobDiagnostics.capture(j,record.core.document);
    const verifyWrite=async()=>{if(j.background){j.check();await V.verifySameDirectory(dir,await V.restoreWorkspaceDirectory(j.account));const verified=await verify(j);verified.rpc.close();j.check();}};
    const options={renderer,background:j.background===true,allowPartialAppend:root.CAEProviderJobProfiles[j.provider].allowPartialAppend===true,check:()=>{if(j.background)j.check();},beforeCandidate:verifyWrite,beforeCommit:async()=>{if(j.background){j.check();if(c.resources?.length)await catalogMerge(j,store,prefix,V,c.resources);await verifyWrite();}}};
    return publish?publish(access,options):binding.publish({kind:'observation',record,observation:c},options);
  });
 }
 async function chatCommit(j,dir,item){const next=await prepareObservation(j,item);return next.outcome||commitObservation(j,dir,item,next.record,next.observed);}
 async function archiveChatStep(j,dir,item){
  const k=observationKey(item);
  await dialogueItem(j,item).execute({
   selection:{entryId:k,version:j.dialogue_command,pending:j.pending_dialogue,mode:j.kind==='current'?'current':'selected',index:j.cursor,branchNode:j.requested_branch},
   load:()=>S.entry(j.id,k),
   async prepare(){
    const next=await prepareObservation(j,item);
    if(next.outcome)return next;
    return {record:next.record,metadata:{observed:next.observed,observation_sha256:evidenceHash(next.observed)}};
   },
   captureFailure(e){
    if(systemic(e)||e.code==='STAGED_CHECKSUM')throw e;
    return {status:'failed',code:safeCode(e)};
   },
   async stage({blob,details,record}){
    const saved=await S.stageObservation(j.id,k,blob,details);
    j.pending_dialogue=details.dialogue_intent?.checksum;
    j.staged_bytes=blob.size;root.CAEArchiveJobDiagnostics.capture(j,record.core.document);
    await save(j);return saved;
   },
   withBinding:(publish,record,c,saved)=>{
    j.staged_bytes=saved.blob.size;
    return commitObservation(j,dir,item,record,c,publish);
   },
   async acknowledge(r){
    const next={...j,counts:{...j.counts},outcomes:[...j.outcomes]};
    if(r.dialogueReceipt)next.last_dialogue_receipt=r.dialogueReceipt;
    note(next,item.id,r.status,A().outcomeCode(r));
    const row=next.outcomes.at(-1);
    if(row?.id===item.id){
     if(r.candidateSaved)Object.assign(row,{candidateSaved:true,candidatePath:r.candidatePath});
     if(r.resourceEvidence)row.resourceEvidence=r.resourceEvidence;
    }
    if(r.partial)next.counts.partial=(next.counts.partial||0)+1;
    delete next.pending_dialogue;next.cursor++;next.staged_bytes=0;await save(next);Object.assign(j,next);delete j.pending_dialogue;
   },
   release:()=>S.dropObservation(j.id,k)
  });
 }
 async function process(j){if(j.dialogue_backend!==undefined&&j.dialogue_backend!==root.CAEDialogueStorage.active)throw fail('Unregistered snapshot backend; original job retained.','INVALID_STORAGE_CONTRACT');const dir=await S.directory(j.id);if(!dir)throw fail('Accepted Vault handle unavailable.','VAULT_PERMISSION_REQUIRED');if(j.phase==='inventory'){
   const {result:v}=await fetchBound(j,'list');if(!Array.isArray(v?.items)||v.items.length>10000||!v.items.every(x=>idOk(x.id)))throw fail('Inventory unavailable or exceeds limit.','INCOMPLETE_INVENTORY');const rows=[...new Map(v.items.map(x=>[x.id,{id:x.id,project:x.project||null}])).values()];
   await guarded(j,dir,async(store,prefix)=>{const r=await metadata(store,prefix,j.account,'_workspace_inventory.json',text({provider:j.provider,coverage:v.coverage,complete:v.complete===true,items:v.items,projects:v.projects,warnings:v.warnings}),v.complete===true?null:j.id);if(r.status==='conflict')note(j,'inventory','conflict','LOCAL_EDIT','inventory');});j.items=rows;j.total=rows.length;j.coverage={chats:v.coverage||null,inventoryComplete:v.complete===true};j.phase='chats';await save(j);return;}
  if(j.phase==='chats'){
    if(j.cursor>=j.items.length){j.phase=j.kind==='snapshot'?'configuration':'resources';await save(j);return;}
    await archiveChatStep(j,dir,j.items[j.cursor]);return;}
  if(j.phase==='configuration'){
    try{const {result:c}=await fetchBound(j,'workspaceSnapshot');if(!Array.isArray(c?.account)||!Array.isArray(c.projects))throw Error('Invalid configuration');
    C().checkScope(j.provider,j.account,c);
    C().checkScope(j.provider,j.account,c.active_scope);
    const projectIds=new Set();
    for(const row of c.projects){
     C().checkScope(j.provider,j.account,row);
     if(!profile(j.provider).profile.isProject(row.id)||projectIds.has(row.id))throw Error('Invalid or duplicate project identity.');
     projectIds.add(row.id);
    }
    await guarded(j,dir,async(store,prefix,V)=>{const projects=c.projects.filter(p=>V.storage.isProject(p.id));await store.registerContainers(projects.map(p=>V.storage.containerSpec('project',p.id,p.name)));const configuration={schema:'cae.provider-configuration.v1',provider_id:j.provider,active_scope:{account_id:j.account},complete:c.complete===true,coverage:c.coverage||null,account:c.account,personalization:c.personalization||null,projects:{items:projects},skills:Array.isArray(c.skills)?c.skills:[],warnings:c.warnings||[]};const r=await metadata(store,prefix,j.account,'_workspace_configuration.json',text(configuration),c.complete===true?null:j.id);note(j,'configuration',r.status,null,'configuration');for(const p of projects){const folder=store.containerRows.find(x=>x.id===p.id&&x.type==='project').directory;const r=await metadata(store,prefix,j.account,folder+'/_project.md',['---','provider: '+j.provider,'project_id: '+JSON.stringify(p.id),'---','','# '+String(p.name).replace(/[\r\n]+/g,' '),'','## Description','',p.description??'N/A','','## Instructions','',p.instructions??'N/A',''].join('\n'),p.instructions==null?j.id:null);if(r.status==='conflict')note(j,p.id,'conflict','LOCAL_EDIT','project_metadata');}});j.coverage.configuration=c.complete===true?'complete':'partial';}catch(e){if(systemic(e))throw e;note(j,'configuration','failed',safeCode(e),'configuration');j.coverage.configuration='unavailable';}j.phase='sources';await save(j);return;}
  if(j.phase==='sources'){
    try{const {result:v}=await fetchBound(j,'libraryInventory');if(!Array.isArray(v?.items))throw Error('Invalid source inventory');await guarded(j,dir,async(store,prefix,V)=>{const merged=await catalogMerge(j,store,prefix,V,v.items);const wanted=new Set(v.items.map(r=>r.id));if(j.kind!=='configuration')queueResources(j,merged.filter(r=>wanted.has(r.id)));const groups=new Map();for(const f of v.items){if(!V.storage.isProject(f.projectId)||!idOk(f.fileId||f.id))continue;const list=groups.get(f.projectId)||[];list.push({...f,archive_representation:'metadata_only',original_status:'unavailable'});groups.set(f.projectId,list);}const r=await metadata(store,prefix,j.account,'_Library/_inventory.json',text({provider:j.provider,complete:v.complete===true,items:v.items,warnings:v.warnings,original_status:'unavailable'}),v.complete===true?null:j.id);note(j,'source-inventory',r.status,null,'source_inventory');for(const [id,items]of groups){await store.registerContainers([V.storage.containerSpec('project',id,items[0].project)]);const folder=store.containerRows.find(x=>x.id===id&&x.type==='project').directory;const r=await metadata(store,prefix,j.account,folder+'/_sources.md',['# Project Sources','','Original files: N/A. Inventory metadata only.','',...items.map(x=>'- '+x.name+' ['+x.id+'] · '+x.kind+' · content length '+(x.contentLength??'N/A')),''].join('\n'),v.complete===true?null:j.id);if(r.status==='conflict')note(j,id,'conflict','LOCAL_EDIT','project_sources');}});j.coverage.sources='partial';j.coverage.resourceInventory=v.coverage||null;}catch(e){if(systemic(e))throw e;note(j,'sources','failed',safeCode(e),'source_inventory');j.coverage.sources='unavailable';}j.phase=j.kind==='configuration'?'report':'resources';await save(j);return;}
  if(j.phase==='resource_inventory'){await guarded(j,dir,async(store,prefix,V)=>{const merged=await catalogMerge(j,store,prefix,V,j.resourceItems||[]);const ids=new Set((j.resourceItems||[]).map(r=>r.id));queueResources(j,merged.filter(r=>ids.has(r.id)));});delete j.resourceItems;j.phase='resources';await save(j);return;}
  if(j.phase==='resources'){j.resourceCursor ||= 0;j.resourceCounts ||= {};const id=(j.resourceIds||[])[j.resourceCursor];if(!id){j.phase='report';await save(j);return;}let r;try{r=await resourceCommit(j,dir,id);}catch(e){if(systemic(e))throw e;r={status:'failed',code:safeCode(e)};}j.resourceCounts[r.status]=(j.resourceCounts[r.status]||0)+1;if(j.outcomes.length<2000)j.outcomes.push({id,kind:'resource',status:r.status,code:r.code||null,bytes:r.bytes||0});else j.detailsOmitted=(j.detailsOmitted||0)+1;j.resourceCursor++;await save(j);return;}
  if(j.phase==='report'){const final=(j.counts.failed||j.counts.conflict||j.counts.partial||j.resourceCounts?.failed||j.resourceCounts?.unavailable||j.resourceCounts?.conflict||j.resourceCounts?.inventory_conflict||j.kind==='snapshot'||j.kind==='configuration')?'completed_with_warnings':'completed';j.finished_at ||= iso();await save(j);await guarded(j,dir,async(store,prefix,V)=>{try{const rows=await readCatalog(V,dir,prefix,j.account,store.index);j.coverage.catalog={complete:false,discovered:rows.length,requestable:rows.filter(r=>r.requestable).length,metadataOnly:rows.filter(r=>r.representation==='metadata_only').length,identityConflicts:rows.filter(r=>r.identityConflict).length,indexed:rows.filter(r=>{const s=store.index.sources[j.account+'|resource:'+r.id];return s&&!s.pending&&!s.deleted_at;}).length};}catch(e){if(systemic(e))throw e;j.coverage.catalog={complete:false,status:'unavailable',code:safeCode(e)};}const r=await metadata(store,prefix,j.account,'_snapshot_report_'+j.id+'.json',text(summary({...j,status:final,phase:'done',finished_at:j.finished_at})));if(r.status==='conflict')throw fail('Snapshot report conflict.','VAULT_STALE');});j.status=final;j.phase='done';j.finished_at ||= iso();await save(j);await S.clearPayload(j.id).catch(()=>{});}
 }
 async function tick(){if(running)return;running=true;try{await runtime.runSlice({maxSteps:8,maxMs:25000,step:()=>queue(async()=>{
  const list=runtime.dueRows(await jobs(),{eligible:j=>['queued','running','waiting'].includes(j.status),deadline:j=>j.retryAt||0,order:(a,b)=>a.updated_at.localeCompare(b.updated_at)}),j=list[0];if(!j)return false;j.status='running';await save(j);
  await runtime.runPhase({job:j,execute:()=>process(j),success:async(step,elapsed)=>{j.stepStats ||= {};const stat=j.stepStats[step]||{count:0,totalMs:0,maxMs:0};stat.count++;stat.totalMs+=elapsed;stat.maxMs=Math.max(stat.maxMs,elapsed);j.stepStats[step]=stat;j.lastCode=null;j.retryAt=null;j.retries=0;if(j.status==='running')j.status='queued';await save(j);},failure:async e=>{j.lastCode=safeCode(e);j.retries=(j.retries||0)+1;j.status=j.retries>=3?'paused':'waiting';j.retryAt=Date.now()+runtime.retryDelay(e);await save(j);}});return true;
 })});}finally{running=false;await arm();}}


 const armAlarm=runtime.periodic({name:ALARM,needed:async()=>(await jobs()).some(j=>['queued','running','waiting'].includes(j.status)),onIdle:timer.cancel});
 async function arm(){await armAlarm();if((await jobs()).some(j=>['queued','running','waiting'].includes(j.status)&&(!j.retryAt||j.retryAt<=Date.now())))kick();}
 async function submit(o){return queue(async()=>{if(!profile(o?.provider)?.profile.validAccount(o.account)||!Number.isInteger(o.tabId)||!['current','selected','snapshot','configuration','resources'].includes(o.kind))throw Error('Invalid snapshot intent');const old=await read(o.provider,o.account);if(old&&active.has(old.status))throw Error('A manual snapshot is already active. Use Monitor.');const j={schema:'cae.workspace-snapshot-job.v1',id:crypto.randomUUID(),dialogue_backend:root.CAEDialogueStorage.active,dialogue_command:1,captureObservation:!!root.ChatArchiveProviders?.get(o.provider)?.dialogueCaptureRevision,
  ...(o.kind==='current'&&o.branchNode!=null?{requested_branch:root.ChatArchiveExportSelection.normalize({branchNode:o.branchNode}).branchNode}:{}),provider:o.provider,account:o.account,tabId:o.tabId,kind:o.kind,status:'queued',phase:o.kind==='snapshot'?'inventory':o.kind==='configuration'?'configuration':o.kind==='resources'?'resource_inventory':'chats',created_at:iso(),updated_at:iso(),items:[],cursor:0,total:0,counts:{saved:0,skipped:0,recovered:0,partial:0,conflict:0,failed:0},coverage:{},outcomes:[],resourceIds:[],resourceCursor:0,resourceCounts:{}};const {rpc,scope}=await verify(j);rpc.close();const ids=o.kind==='current'?[scope.currentId]:o.kind==='selected'?o.ids:[];if(!Array.isArray(ids)||ids.length>10000||ids.some(x=>!idOk(x))||['current','selected'].includes(o.kind)&&!ids.length)throw Error('Invalid chat selection');if(o.kind==='current'&&o.currentId!==scope.currentId)throw Error('Current conversation changed');j.items=[...new Set(ids)].map(id=>({id}));j.total=j.items.length;if(o.kind==='resources'){if(!Array.isArray(o.resourceItems)||!o.resourceItems.length||o.resourceItems.length>500)throw Error('Select 1-500 resources.');j.resourceItems=C().selected(j.provider,j.account,o.resourceItems);}const V=writer(j.provider),dir=await V.restoreWorkspaceDirectory(j.account);if(!dir||!await V.hasPermission(dir,false))throw fail('Select or reconnect the Vault first.','VAULT_PERMISSION_REQUIRED');
  // RETIRE IN C (R03). Compare the clicked handle with the registered root
  // after provider verification. Older callers have no transient intent.
  if(o.bindingIntent!==undefined){
   if(!/^intent-[0-9a-f-]{36}$/.test(o.bindingIntent))throw Error('Invalid Vault binding intent.');
   const original=await S.directory(o.bindingIntent);
   if(!original)throw Error('Original Vault binding unavailable.');
   await V.verifySameDirectory(original,dir);
  }
  await S.bind(j.id,dir);try{await save(j);}catch(e){await S.clearPayload(j.id);throw e;}await arm();return summary(j);});}
 async function command(action,o){if(!profile(o?.provider)?.profile.validAccount(o.account))throw Error('Invalid snapshot scope');const {rpc}=await verify({provider:o.provider,account:o.account,tabId:o.tabId});rpc.close();if(action==='inspect')return summary(await read(o.provider,o.account));return queue(async()=>{const j=await read(o.provider,o.account);if(!j||j.id!==o.jobId||!active.has(j.status))throw Error('Job no longer active');if(action==='cancel'){j.status='cancelled';j.finished_at=iso();await save(j);await S.clearPayload(j.id).catch(()=>{});}else if(action==='resume'){// Reconnect may use a new verified tab, but never a new workspace or Vault.
    j.tabId=o.tabId;if(j.retryAt>Date.now()&&['API_COOLDOWN','HTTP_429'].includes(j.lastCode)){j.status='waiting';}else{j.status='queued';j.retryAt=null;j.retries=0;}await save(j);await arm();}return summary(j);});}
 // Refresh the accepted job's pinned handle, not its selection or cursor.
 async function accessReady(o){if(!profile(o?.provider)?.profile.validAccount(o.account))throw Error('Invalid snapshot scope');const {rpc}=await verify(o);rpc.close();return queue(async()=>{
  const j=await read(o.provider,o.account);if(!j||!active.has(j.status))return summary(j);
  const V=writer(o.provider),dir=o.expectedDir?await root.CAEVaultAccess.boundGranted(V,o.account,o.expectedDir):await V.restoreWorkspaceDirectory(o.account);await root.CAEVaultAccess.refreshPinned(V,S,j.id,dir);
  j.tabId=o.tabId;if(root.CAEVaultAccess.permissionFailure(j.lastCode)&&['waiting','paused'].includes(j.status)){j.status='queued';j.retryAt=null;j.retries=0;j.lastCode=null;}
  await save(j);await arm();return summary(j);
 });}
 async function scopeDir(o){const {rpc}=await verify(o);rpc.close();const V=writer(o.provider),dir=await V.restoreWorkspaceDirectory(o.account);if(!dir||!await V.hasPermission(dir,false))throw fail('Reconnect Vault.','VAULT_PERMISSION_REQUIRED');return {V,dir};}
 // Read-only projection of the registered workspace. No API listing and no
 // archive writes: partial snapshots are labelled, not treated as live truth.
 async function savedMetadata(st,dir,o,name){if(!st.reg||!st.index)return null;const prefix=st.reg.prefix,base=o.account+'|snapshot:',records=Object.entries(st.index.metadata||{}).filter(([k,r])=>k.startsWith(base)&&r&&!r.pending&&(k===base+name||new RegExp('^_Snapshots/[A-Za-z0-9_-]+/'+name.replace(/[.]/g,'\\.')+'$').test(k.slice(base.length)))&&r.path===prefix+'/'+k.slice(base.length)&&Number.isSafeInteger(r.bytes)&&r.bytes>=0&&r.bytes<=8*1024*1024&&/^[a-f0-9]{64}$/.test(r.sha256||''));
   const found=[];records.sort((a,b)=>(Date.parse(b[1].saved_at)||0)-(Date.parse(a[1].saved_at)||0));const candidates=records.slice(0,8);const canonical=records.find(([k])=>k===base+name);if(canonical&&!candidates.includes(canonical))candidates.push(canonical);for(const [k,r]of candidates){const loc=await st.V.lookupFile(dir,r.path);if(!loc)continue;const f=await loc.handle.getFile();if(f.size!==r.bytes||await st.V.digestStream(f)!==r.sha256)continue;try{const data=JSON.parse(await f.text());const savedAt=Number.isFinite(Date.parse(r.saved_at))?Date.parse(r.saved_at):f.lastModified||0;found.push({data,savedAt,partial:k!==base+name});}catch{}}
   return found.sort((a,b)=>b.savedAt-a.savedAt)[0]||null;}
 async function catalog(o){const view=o.view||'all';if(!['all','chats','files','configuration'].includes(view))throw Error('Invalid catalog view.');const wantChats=view==='all'||view==='chats',wantFiles=view==='all'||view==='files'||view==='configuration',wantConfig=view==='all'||view==='configuration';const {dir}=await scopeDir(o),st=await readState(o,dir,{resources:wantFiles,chats:false});let inventory=null,configuration=null,projects=[];if(st.reg){if(wantChats){try{const r=await st.V.readJson(dir,root.CAEVaultLayout.containerIndex(st.reg.prefix));if(r?.schema==='cae.containers.v2'&&r.account_id===o.account&&Array.isArray(r.items))projects=st.V.storage.knownProjects(r.items,st.reg.prefix).map(({id,name})=>({id,name}));}catch{}try{const r=await savedMetadata(st,dir,o,'_workspace_inventory.json');if(r?.data.provider===o.provider&&Array.isArray(r.data.items)&&r.data.items.length<=10000&&Array.isArray(r.data.projects))inventory={...r.data,savedAt:r.savedAt,complete:false};}catch{}}if(wantConfig)try{const r=await savedMetadata(st,dir,o,'_workspace_configuration.json');const d=r?.data;if(d?.schema==='cae.provider-configuration.v1'&&d.provider_id===o.provider&&d.active_scope?.account_id===o.account&&Array.isArray(d.account)&&Array.isArray(d.projects?.items))configuration={account:d.account,personalization:d.personalization||null,projects:d.projects.items,skills:d.skills||[],coverage:d.coverage,warnings:d.warnings||[],complete:d.complete===true,savedAt:r.savedAt};}catch{}}
   const items=[];for(const r of st.items){if(view==='configuration'&&!r.projectId)continue;const rec=st.index.sources[o.account+'|resource:'+r.id];let archiveStatus=rec?.deleted_at?'trash':rec?.pending?'pending':rec?'unverified':'not_saved';if(rec&&!rec.deleted_at&&!rec.pending&&typeof rec.path==='string'&&rec.path.startsWith(st.reg.prefix+'/')&&rec.source_identity===r.id&&Number.isSafeInteger(rec.bytes)&&rec.bytes>=0){try{const loc=await st.V.lookupFile(dir,rec.path);archiveStatus=!loc?'missing':(await loc.handle.getFile()).size===rec.bytes?'indexed':'size_mismatch';}catch{archiveStatus='unverified';}}items.push({...r,archiveStatus});}
   const {rows}=wantChats&&st.reg
    ?await root.CAEDialogueStorage.enumerate({providerId:o.provider,workspaceId:o.account,
      access:{writer:st.V,dir,prefix:st.reg.prefix}})
    :{rows:{}};
   const {rpc}=await verify(o);rpc.close();await st.V.verifySameDirectory(dir,await st.V.restoreWorkspaceDirectory(o.account));return {registered:!!st.reg,inventory,configuration,projects,items,chats:rows||{}};}
 // The project inventory may be partial. Absence requires BOTH chat lists.
 function chatInventory(inv){
  const covered=inv?.coverage?inv.coverage.activeChats===true&&inv.coverage.archivedChats===true:inv?.complete===true;
  if(!covered||!Array.isArray(inv.items)||inv.items.some(x=>typeof x?.id!=='string'||!x.id))
   throw fail('Complete active and archived chat lists required.','INCOMPLETE_INVENTORY');
  return new Set(inv.items.map(x=>x.id));
 }
 async function review(o){const {dir}=await scopeDir(o);const st=await readState(o,dir),{result:inv}=await fetchBound(o,'list');const live=chatInventory(inv),missing=Object.entries(st.chats).filter(([id,r])=>!live.has(id)&&!r.deleted_observed_at&&!r.purge_pending),trash=Object.entries(st.chats).filter(([,r])=>r.deleted_observed_at&&!r.purge_pending);const id=crypto.randomUUID(),k=key(o.provider,o.account);if(reviews.size>=32&&!reviews.has(k))reviews.delete(reviews.keys().next().value);reviews.set(k,{id,dir,expires:Date.now()+5*60*1000,missing:new Map(missing),trash:new Map(trash)});const row=([id,r])=>({id,title:r.title,path:r.path,updated:r.updated});return {reviewId:id,coverage:inv.coverage||null,missing:missing.map(row),trash:trash.map(row),recheckIds:Object.keys(st.chats).filter(id=>live.has(id)&&!st.chats[id].deleted_observed_at&&!st.chats[id].local_restore_at&&!st.chats[id].purge_pending),liveCount:live.size};}
 async function lifecycle(o,restore){return queue(async()=>{const {dir,V}=await scopeDir(o),k=key(o.provider,o.account),r=reviews.get(k);if(!r||r.id!==o.reviewId||r.expires<Date.now()||o.confirmed!==true||!Array.isArray(o.ids)||!o.ids.length||o.ids.length>10||new Set(o.ids).size!==o.ids.length)throw Error('Review and confirm this exact selection first.');await V.verifySameDirectory(dir,r.dir);const old=await read(o.provider,o.account);if(old&&active.has(old.status))throw Error('Wait for or stop the active job.');const rows=restore?r.trash:r.missing;for(const id of o.ids)if(!rows.has(id))throw Error('Selection changed.');if(!restore){const {result:inv}=await fetchBound(o,'list');const live=chatInventory(inv);if(o.ids.some(id=>live.has(id)))throw Error('A selected chat is present in provider inventory.');}
  await V.verifySameDirectory(dir,await V.restoreWorkspaceDirectory(o.account));
  if(reviews.get(k)!==r||r.expires<=Date.now())throw Error('Review expired or replaced.');
  reviews.delete(k);const results=[];for(const id of o.ids){const j={...o,id:crypto.randomUUID()};const result=await guarded(j,dir,(store)=>restore?store.restoreChat(id,rows.get(id)):store.trashChat(id,rows.get(id),{evidence:'user_confirmed',at:iso()}));results.push({id,status:result?.status||'saved'});}return {results};});}
 // Shared capture service for the polling controller. Serialized with manual
 // snapshots; a monitoring cycle never replaces a manual job or its report.
 async function monitorIndex(o,dir,check=()=>{},options={}){const V=writer(o.provider);if(o.dialogue_backend==='vault-v3-fsa')return root.CAEVaultV3Runtime.create().monitorIndex(o,dir,V,check,options);if(o.dialogue_backend!==undefined&&o.dialogue_backend!==root.CAEDialogueStorage.active)throw fail('Unregistered monitor backend.','INVALID_STORAGE_CONTRACT');const permission=await V.permissionState(dir);await root.ChatArchiveVaultDiagnostics?.appendFor(o.provider,o.account,'background_monitor_access',{worker:permission.state}).catch(()=>{});if(permission.state!=='granted')throw fail('Original Vault permission required.','VAULT_PERMISSION_REQUIRED');await V.verifySameDirectory(dir,await V.restoreWorkspaceDirectory(o.account));const st=await readState(o,dir,{resources:false});return st.chats;}
 // Local inspection does not fetch a conversation, mutate the index, or acquire
 // a writer. Ignore any record which changed during the inventory request.
 async function monitorLocal(o,dir,records,ids,check){
  if(o.dialogue_backend==='vault-v3-fsa')return root.CAEVaultV3Runtime.create().monitorLocal(o,dir,writer(o.provider),records,ids,check);
  if(o.dialogue_backend!==undefined&&o.dialogue_backend!==root.CAEDialogueStorage.active)throw fail('Unregistered monitor backend.','INVALID_STORAGE_CONTRACT');
  return root.CAEDialogueStorage.checkLocal({providerId:o.provider,workspaceId:o.account,access:{writer:writer(o.provider),dir,records,ids,check,systemic}});
 }
 async function monitorCapture(o,dir,item,check,accepted){return queue(async()=>{check();const old=root.CAEArchiveJobHost?.workingOnly&&o.dialogue_backend==='vault-v3-fsa'?null:await read(o.provider,o.account);if(old&&active.has(old.status))throw Object.assign(fail('Manual snapshot active.','VAULT_BUSY'),{busySource:'manual_snapshot'});const V=writer(o.provider);
  if(o.dialogue_backend==='vault-v3-fsa')return root.CAEVaultV3Runtime.create().executeMonitorCapture(o,dir,V,item,async selection=>{check();const j={...o,background:true};const {result,tabId}=await fetchBound(j,'observation',{chat:{id:item.id,updated:item.updated},scope:selection.scope,purpose:'archive'});o.tabId=tabId;check();return result;},{check,accepted});
  if(o.dialogue_backend!==undefined&&o.dialogue_backend!==root.CAEDialogueStorage.active)throw fail('Unregistered monitor backend.','INVALID_STORAGE_CONTRACT');
  await V.verifySameDirectory(dir,await V.restoreWorkspaceDirectory(o.account));check();return chatCommit({...o,id:crypto.randomUUID(),dialogue_backend:root.CAEDialogueStorage.active,background:true,check},dir,item);});}
 // A drain is a local-only replay under the same admission as regular capture.
 async function monitorDrain(o,dir,item,check){return queue.tryRun(async()=>{
  check();if(o.dialogue_backend!=='vault-v3-fsa')throw fail('Typed local drain unavailable.','INVALID_STORAGE_CONTRACT');
  const old=root.CAEArchiveJobHost?.workingOnly&&o.dialogue_backend==='vault-v3-fsa'?null:await read(o.provider,o.account);if(old&&active.has(old.status))throw Object.assign(fail('Manual snapshot active.','VAULT_BUSY'),{busySource:'manual_snapshot'});
  return root.CAEVaultV3Runtime.create().drainMonitorCapture(o,dir,writer(o.provider),item,check);
 });}
 async function inventoryCapture(o,dir,check){return queue(async()=>{check();const old=await read(o.provider,o.account);if(old&&active.has(old.status))throw Object.assign(fail('Manual snapshot active.','VAULT_BUSY'),{busySource:'manual_snapshot'});const V=writer(o.provider);if(!dir||!await V.hasPermission(dir,false))throw fail('Original Vault permission required.','VAULT_PERMISSION_REQUIRED');await V.verifySameDirectory(dir,await V.restoreWorkspaceDirectory(o.account));const j={...o,id:crypto.randomUUID(),background:true,catalogJob:true,check};const {result:r}=await fetchBound(j,'libraryInventory');check();if(!Array.isArray(r?.items)||r.items.length>C().MAX_ITEMS||!r.coverage||typeof r.coverage!=='object')throw fail('Resource inventory unavailable.','INCOMPLETE_INVENTORY');const rows=C().merge(r.items);if(r.items.length&&!rows.length)throw fail('Resource inventory invalid.','INVALID_RESPONSE');const coverage=Object.fromEntries(Object.entries(r.coverage).filter(([k,v])=>/^[a-zA-Z0-9_]{1,60}$/.test(k)&&typeof v==='string'&&/^[a-zA-Z0-9_]{1,80}$/.test(v)).slice(0,30));if(!Object.values(coverage).some(v=>!['unavailable','requires_chat_traversal','unknown'].includes(v)))throw fail('No observed inventory coverage.','INCOMPLETE_INVENTORY');return guarded(j,dir,async(store,prefix,v)=>{check();const merged=await catalogMerge(j,store,prefix,v,rows,{allowEmpty:true});return {observed:rows.length,retained:merged.length,coverage};});});}
 root.CAEWorkspaceSnapshot={monitorRecord:(o,dir,id,check)=>root.CAEVaultV3Runtime.create().monitorRecord(o,dir,writer(o.provider),id,check),diagnosticJob:read,canAppendPartial,inventoryCapture,monitorIndex,monitorLocal,monitorCapture,monitorDrain,cachedInspect:async(p,a)=>{if(!profile(p)?.profile.validAccount(a))throw Error('Invalid snapshot scope');return summary(await read(p,a));},ALARM,submit,accessReady,catalog,review,trash:o=>lifecycle(o,false),restore:o=>lifecycle(o,true),inspect:o=>command('inspect',o),cancel:o=>command('cancel',o),resume:o=>command('resume',o),tick,startup:arm,writer};
})(globalThis);
