/* v0.1.6.6: durable manual export controller. The UI submits intent, never owns
 * execution. One accepted job per scope, sequential fair slices, no tokens.
 * Same-origin content scripts perform ALL authenticated provider requests. */
(function(root){
  'use strict';
  const S=root.ChatArchiveManualStore,P=root.ChatArchivePaths;
  const ALARM='cae-manual-exports-v2',STATUS='cae.manual-status.v2';
  if(!root.CAEManualQueue&&typeof require==='function')require('./manual-queue');
  const policy=root.CAEManualQueue,TERMINAL=policy.terminal,scheduler=policy.create();
  let yieldRequested=false;
  const WAIT_MS=60000,GAP=1400,MAX_CHAT=12*1024*1024,MAX_ACTIVE=8;
  let running=false,current=null,rpc=null;
  const runtime=root.CAEArchiveJobRuntime,queue=runtime.serial();
  const cancelledIds=new Set(),deliveryWakeIds=new Set();
  const providers=root.ChatArchiveProviders, isUrl=providers.isLegacyUrl;
  const typed=j=>j.dialogue_backend==='vault-v3-fsa';
  // Keep earlier jobs and all their payloads in the original store. Apply
  // the same eligibility predicate to admission, inspection, wake, delivery
  // reconciliation, explicit controls and history pruning.
  let workingOnly=true;
  function selectWorkingQueues(){workingOnly=true;}
  function eligible(j){
    if(!workingOnly)return true;
    if(!j||j.schema!=='cae.manual-job.v1'||!S.validId(j.id)||j.migration||
       !['current','all'].includes(j.mode)||!j.provider||!j.account)return false;
    if(typed(j)){try{return S.typedJob(j);}catch{return false;}}
    return j.destination==='download'&&j.dialogue_backend===undefined&&!j.typed_intent&&
      j.capture_contract==='artifact_observation_v1'&&(j.mode==='current'||j.batch_download===true)&&
      Array.isArray(j.items)&&j.items.every(x=>x&&x.localArchive!==true);
  }
  async function admitted(){return (await S.list()).filter(eligible);}
  async function parkedSummary(account,provider){
    const pending=(await S.list()).filter(j=>j&&scopeMatches(j,provider,account)&&!eligible(j)&&!TERMINAL.has(j.status));
    return {state:'retained',manual:pending.length,automaticReplay:false};
  }
  async function wakeWaiting(){
    const pending=await active();
    if(pending.some(j=>['queued','waiting_for_tab'].includes(j.status)&&!(j.blocked_until>Date.now())&&due(j)))wake(100);
  }
  const providerOf=j=>j.provider||providers.legacy.id;
  const profileOf=j=>root.CAEProviderJobProfiles?.[providerOf(j)];
  const storageOf=id=>root.CAEProviderJobProfiles?.[id]?.storage?.();
  const writerOf=j=>profileOf(j).writer();
  const rendererOf=j=>profileOf(j).renderer?.()||root.ChatArchiveMarkdown.createRenderer({providerId:providerOf(j),displayName:profileOf(j).descriptor.displayName,defaultSource:c=>c.source||null,mapSandboxLinks:s=>s});
  const scopeMatches=(j,provider,account)=>providerOf(j)===provider&&(account==null||j.account===account);
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const validAccount=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{3,120}$/.test(s);
  const error=(code,message)=>Object.assign(Error(message),{code});
  const clean=s=>String(s||'').replace(/https?:\/\/\S+/g,'[URL omitted]').slice(0,500);
  const clone=x=>JSON.parse(JSON.stringify(x));
  const iso=()=>new Date().toISOString();
  // Diagnostic metadata only, separate from the existing counters and payload.
  // Keep the accepted IDs when finish() discards the actual job selection.
  const AUDIT_DETAIL_LIMIT=512*1024;
  function ensureAudit(j){
    if(!j.audit)j.audit={schema:'cae.manual-chat-audit.v1',request_count:j.total_chats??j.items.length,
      accepted_count:j.total_chats??j.items.length,prior_processed:j.chat_index||0,outcome_counts:{},outcomes:[],detail_chars:0,details_omitted:0,last_index:(j.chat_index||0)-1};
    return j.audit;
  }
  function chatOutcome(j,item,planned,actual,result,reason='',code=null){
    if(!item?.id)return;
    const a=ensureAudit(j),index=j.chat_index||0;
    if(a.last_index>=index)return;
    a.last_index=index;a.outcome_counts[result]=(a.outcome_counts[result]||0)+1;
    const pending=a.inflight?.index===index&&a.inflight?.conversation_id===item.id?a.inflight:null;
    planned=planned||pending?.staged_path||pending?.planned_path||null;
    delete a.inflight;
    const row={index,conversation_id:item.id,project_id:item.projectId||null,gpt_id:item.gptId||null,
      planned_path:planned?String(planned).slice(0,2000):null,actual_path:actual?String(actual).slice(0,2000):null,
      result,reason:clean(reason)||null,...(typeof code==='string'&&/^[A-Z0-9_]{1,100}$/.test(code)?{code}:{}),at:iso()};
    const chars=JSON.stringify(row).length;
    if(a.detail_chars+chars<=AUDIT_DETAIL_LIMIT){a.outcomes.push(row);a.detail_chars+=chars;}
    else a.details_omitted++;
  }
  function classifyChatOutcome(r){
    if(r.status==='conflict')return 'conflict';
    if(r.status==='recovered')return 'recovered';
    if(r.status==='saved')return 'saved';
    if(r.code==='PROJECTION_UNCHANGED')return 'projection_unchanged';
    if(r.code==='VERIFIED_CURRENT'&&r.dialogueReceipt?.integrity==='verified')return 'verified_current';
    if(/untracked/i.test(r.reason||''))return 'untracked_preserved';
    if(/newer archive|newer Vault|older remote/i.test(r.reason||''))return 'newer_preserved';
    if(r.reason==='Unchanged.')return 'unchanged';
    return 'skipped_other';
  }
  function note(j,message,level='info'){
    j.logs ||= [];j.logs.push({at:iso(),level,message:clean(message)});j.logs=j.logs.slice(-100);j.message=clean(message);
    if(level==='warning'){j.warnings ||= [];const m=clean(message);if(!j.warnings.includes(m))j.warnings.push(m);j.warnings=j.warnings.slice(-400);}
  }
  function publicState(j){if(!j)return null;return {id:j.id,...(typed(j)?{typedVault:true}:{}),provider:providerOf(j),accountId:j.account,workspace:j.display,mode:j.mode,destination:j.destination,
    status:typed(j)&&j.originals_incomplete&&j.status==='completed'?'completed_with_warnings':j.status,phase:j.phase,lifecycle:policy.lifecycle(j),lane:policy.lane(j),
    actions:policy.actions(j),attempt:j.delivery_attempt||0,reason:j.lastCode||null,
    transferCounts:j.transferCounts||{},writerIssue:j.writerIssue||null,message:j.message||'',active:!TERMINAL.has(j.status),createdAt:j.created_at,updatedAt:j.updated_at,finishedAt:j.finished_at||null,
    totalChats:j.total_chats??j.items.length,chatsDone:j.chat_index,counts:j.counts,metadata:j.metadataCounts,
    sources:j.archive_counts|| (j.batch_download?{saved:(j.batch_attachment_counts?.saved||0)+(j.attachmentReport?.counts?.saved||0),skipped:(j.batch_attachment_counts?.skipped||0)+(j.attachmentReport?.counts?.skipped||0),failed:(j.batch_attachment_counts?.failed||0)+(j.attachmentReport?.counts?.failed||0)}:j.attachmentReport?.counts||j.sourceReport?.counts||null),sourcesDone:j.archive_processed??j.attachment_index??j.source_index??0,totalSources:j.archive_processed??j.total_attachments??j.attachmentJobs?.length??j.total_sources??j.sourceJobs?.length??0,
    selection:j.exportSelection?{...j.exportSelection,messageIds:undefined}:null,
    nextAttempt:j.next_at||0,filename:j.filename||null,downloadId:j.download_id??null,
    logs:j.logs||[],cancelRequested:!!j.cancel_requested,stagedBytes:j.staged_bytes||0,
    deliveryOutcome:j.delivery_outcome||null,captureContract:j.capture_contract||null,results:root.CAEArchiveJobDiagnostics.results(j)};}
  async function save(j){j.updated_at=iso();root.CAEArchiveJobDiagnostics.event(j);await S.put(j);const status=publicState(j),key=STATUS+'.'+providerOf(j)+'.'+j.account;await chrome.storage.local.set({[key]:status,...(providerOf(j)===providers.legacy.id?{[STATUS]:status}:{})});await root.CAECommonActivity?.record(providerOf(j),j.account,'manual',publicState(j),providerOf(j)===providers.legacy.id?'legacy':'common').catch(()=>{});}
  function browserSaveCancelled(reason){return /USER_CANCELLED|USER_CANCELED|user[\s_-]+cancel(?:ed|led)|cancel(?:ed|led)\s+by\s+(?:the\s+)?user/i.test(String(reason||''));}
  async function active(){return (await admitted()).filter(j=>!TERMINAL.has(j.status));}
  const needsWake=j=>policy.live(j)||j.status!=='typed_paused'&&j.status!=='backend_review'&&(j.cancel_requested||cancelledIds.has(j.id));
  async function hasActive(){return (await active()).some(needsWake);}
  async function projection(account,provider,preferred){
    const rows=(await admitted()).filter(j=>scopeMatches(j,provider,account));
    const rank=j=>j.id===current?.id?0:policy.live(j)?1:TERMINAL.has(j.status)?3:2;
    rows.sort((a,b)=>rank(a)-rank(b)||String(b.updated_at||b.created_at).localeCompare(String(a.updated_at||a.created_at))||a.id.localeCompare(b.id));
    const pending=rows.filter(j=>!TERMINAL.has(j.status));
    const recent=rows.filter(j=>TERMINAL.has(j.status)).slice(0,5);
    const choice=[...pending,...recent].find(j=>j.id===preferred)||rows[0];
    const primary=publicState(choice);
    if(!primary)return null;
    // Unscoped internal consumers get only the primary summary.
    if(account){
      primary.queue=[...pending,...recent].map(j=>({id:j.id,status:j.status,lifecycle:policy.lifecycle(j),
        destination:j.destination,mode:j.mode,createdAt:j.created_at,total:j.total_chats??j.items.length}));
      primary.activeCount=pending.filter(policy.live).length;
      primary.parkedCount=pending.length-primary.activeCount;
    }
    return primary;
  }
  async function inspect(account,provider=providers.legacy.id,preferred){return projection(account,provider,preferred);}
  async function list(account,provider,preferred){
    if(!account||!provider)throw Error('Manual list requires a workspace.');
    const job=await projection(account,provider,preferred);
    return {job,items:job?.queue||[]};
  }
  const timer=runtime.wakeTimer(()=>tick(),{mode:'first'});
  function wake(delay=300){timer.wake(delay);}
  const alarms=runtime.periodic({name:ALARM,needed:hasActive,onIdle:timer.cancel});
  const {normalizedItem,layout,addProject}=root.ChatArchiveJobProfile||{};
  function downloadItem(x){
    if(!x||typeof x.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(x.id))throw Error('Invalid selected chat ID.');
    return {id:x.id,title:String(x.title||'Untitled chat').slice(0,1000),...Object.fromEntries(['project','projectId','gptId','gptName','created','updated'].filter(k=>typeof x[k]==='string').map(k=>[k,x[k].slice(0,500)])),...(typeof x.archived==='boolean'?{archived:x.archived}:{}),...(x.containerObserved===true?{containerObserved:true}:{})};
  }
  async function submit(options){return queue(async()=>{
    const o=options||{},provider=o.provider??providers.legacy.id,profile=root.CAEProviderJobProfiles?.[provider],download=o.destination==='download',legacy=profile?.legacyVault===true;
    const descriptor=providers.get(provider),captureContract='artifact_observation_v1';
    if(!descriptor||!profile||download&&(!root.ChatArchiveProviderContracts.validAccountKey(o.accountId)||!descriptor.operations.includes('observeConversation')||!profile.wire?.observation||!['current','all'].includes(o.mode))||!download&&(!legacy||!storageOf(provider)?.validAccount(o.accountId)))throw Error('Invalid provider export scope.');
    const permittedModes=['current','all'];
    if(!S.validId(o.requestId)||!Number.isInteger(o.tabId)||
       !permittedModes.includes(o.mode)||!['vault','download'].includes(o.destination))throw Error('Invalid manual export request.');
    if(workingOnly&&(!download||!['all','current'].includes(o.mode)||o.items?.some(x=>x?.localArchive)))throw Error('Earlier Vault operations are unavailable.');
    const existing=await S.get(o.requestId);if(existing&&!download){if(!eligible(existing)||!scopeMatches(existing,provider,o.accountId))throw Error('Manual job scope mismatch.');return publicState(existing);}
    const pending=await active();
    if(!download&&pending.length>=MAX_ACTIVE)throw Error('Too many accepted manual jobs. Finish or stop one first.');
    const forceRefresh=o.forceRefresh===true;
    let input=o.items;


    if(forceRefresh&&(o.mode!=='all'||o.destination!=='vault'))throw Error('Content recheck requires a Vault chat export.');

    if(!Array.isArray(input)||input.length>10000)throw Error('Too many selected conversations.');
    const items=[...new Map(input.map(x=>{const v=download?downloadItem(x):normalizedItem(x);return [v.id,v];})).values()];
    if(o.selectionCount!=null&&(!Number.isSafeInteger(o.selectionCount)||o.selectionCount!==items.length))
      throw Error('Accepted chat count does not match the UI selection. Refresh the list and select again.');
    if(o.mode==='current'&&items.length!==1)throw Error('Current-chat export needs exactly one conversation.');
    const documentFormat=root.CAECSDCore.format(o.documentFormat);
    if(documentFormat!=='markdown'&&(o.destination!=='download'||!['current','all'].includes(o.mode)))throw Error('Document format is available for conversation downloads only.');
    let exportSelection=null;
    if(o.exportSelection!=null){
      if(o.mode!=='current'||o.destination!=='download')throw Error('Selective export is available for current-chat downloads only.');
      exportSelection=root.ChatArchiveExportSelection.normalize(o.exportSelection);
      if(exportSelection.conversationId!==items[0].id)throw Error('Export selection belongs to another conversation.');
      if(!['questions','answers','thinking','uploadedFiles','generatedFiles'].some(k=>exportSelection[k]))throw Error('Select at least one content category.');
    }
    if(download&&o.mode==='current'&&!exportSelection)exportSelection=root.ChatArchiveExportSelection.normalize({conversationId:items[0].id});
    let intentKey;
    if(download){
      const intent=[o.mode,documentFormat,items.map(i=>i.id),exportSelection,
        o.mode==='all'?root.ChatArchiveExportSelection.preferences(o.batchPreferences):null];
      intentKey=root.ChatArchiveHash.hex(new TextEncoder().encode(JSON.stringify(intent)));
      if(existing){
        if(!eligible(existing)||!scopeMatches(existing,provider,o.accountId)||existing.intentKey!==intentKey)
          throw Error('Manual job scope or selection mismatch.');
        return publicState(existing);
      }
      policy.admit(pending,{provider,account:o.accountId,items,destination:o.destination},MAX_ACTIVE);
    }
    const tab=await chrome.tabs.get(o.tabId);if(!profile.matches(tab?.url,{})||tab.discarded)throw Error('A live provider tab is required to accept the export.');
    if(download){const bound=await root.ChatArchiveJobTransport.forProvider(provider).verifyTab({tabId:o.tabId,accountId:o.accountId,forceStatus:true});try{if(o.mode==='current'&&bound.scope.currentId!==items[0].id)throw Error('Current conversation changed.');}finally{bound.rpc.close();}}
    const projects=(!download&&Array.isArray(o.projects)?o.projects:[]).slice(0,2000).filter(x=>/^g-p-[a-f0-9]{32}/i.test(x?.id||''))
      .map(x=>({id:P.canonical(x.id),name:String(x.name||'').slice(0,500)}));
    const batchDownload=o.mode==='all'&&o.destination==='download';
    if(batchDownload&&!items.length)throw Error('Select at least one conversation for ZIP download.');
    const selectedProjectIds=(Array.isArray(o.selectedProjectIds)&&!download?o.selectedProjectIds:[])
      .map(P.canonical).filter(P.isProject).filter(id=>projects.some(p=>p.id===id));
    if(!items.length&&
       o.mode!=='configuration'&&!(o.mode==='all'&&selectedProjectIds.length))
      throw Error('Select at least one conversation or an empty Project.');
    const display=String(o.display||'Workspace '+o.accountId.slice(0,8)).slice(0,500),prefix=download?'.cae/export/'+P.safe(provider,50):P.createLayout(display).prefix;
    const j={schema:'cae.manual-job.v1',id:o.requestId,provider,providerLabel:profile.descriptor.displayName,account:o.accountId,display,prefix,...(download?{intentKey}:{}),identity:o.identity||null,
      tab_id:o.tabId,window_id:tab.windowId,mode:o.mode,destination:o.destination,force_refresh:forceRefresh,
      fullWorkspace:o.mode==='configuration'||o.mode==='all'&&o.destination==='vault'&&o.fullWorkspace===true,items,projects,folders:{},
      observedGpts:download?[]:[...new Map(items.filter(x=>P.isGPT(x.gptId)).map(x=>[x.gptId,
        {id:x.gptId,name:x.gptName||''}])).values()],
      projectIds:download?[]:[...new Set([...items.map(x=>x.projectId),...selectedProjectIds].filter(P.isProject))],
      ...(download?{capture_contract:captureContract}:{
      }),
      phase:o.mode==='configuration'?'context':'chats',status:'queued',created_at:iso(),chat_index:0,source_index:0,metadata_index:0,
      counts:{saved:0,skipped:0,failed:0,conflict:0},metadataCounts:{saved:0,skipped:0,failed:0,conflict:0},
      warnings:[],logs:[],staged_bytes:0,source_budget_used:0,next_at:0,
      ...(exportSelection?{exportSelection,accepted_message_ids:exportSelection.messageIds||[]}: {}),
      ...(documentFormat!=='markdown'?{documentFormat}:{}),
      ...(batchDownload?{batch_download:true,batch_preferences:{...root.ChatArchiveExportSelection.preferences(o.batchPreferences),completeConversation:true},
        batch_attachment_counts:{},batch_attachment_bytes:0,attachment_budget_used:0}: {})};
    const audit=ensureAudit(j);audit.request_count=o.selectionCount??items.length;audit.list_count=Number.isSafeInteger(o.listCount)?o.listCount:null;
    audit.accepted_count=items.length;audit.selected_project_ids=[...new Set(selectedProjectIds)];
    note(j,'Manual export accepted: '+items.length+' chat(s), '+selectedProjectIds.length+' explicitly selected empty project(s). The panel may be closed.');
    await save(j);
    if(current)yieldRequested=true;await alarms();wake();return publicState(j);
  });}
  // C1. Current and Chats share one durable lane on initialized Working
  // Vault roots. Do not infer a new destination from a legacy binding.
  async function submitTyped(input,dir){const o=structuredClone(input);return queue(async()=>{
    const provider=o?.provider,profile=provider&&profileOf({provider}),identity=o?.identity;
    if(o?.development!==true||!S.validId(o.requestId)||!profile?.wire?.observation||!Number.isInteger(o.tabId)||
      identity?.providerId!==provider||identity.namespace!==null||identity.kind!=='cae.conversation'||!storageOf(provider)?.validAccount(identity.workspaceId))
      throw error('INVALID_STORAGE_CONTRACT','Explicit typed development job required.');
    const batch=o.identities!==undefined;
    if(batch&&(!Array.isArray(o.identities)||!o.identities.length||o.identities.length>30||!o.rootId||
       o.selection!==undefined||o.identities.some(i=>i.providerId!==provider||i.workspaceId!==identity.workspaceId||
        i.kind!=='cae.conversation'||i.namespace!==null||!/^[a-zA-Z0-9_-]{8,120}$/.test(i.artifactId))||
       o.identities[0].artifactId!==identity.artifactId)||!batch&&o.selection?.activeAtCapture)
      throw error('INVALID_STORAGE_CONTRACT','Invalid Working Vault selection.');
    const accepted=await active();
    const blocker=accepted.find(j=>j.migration||j.destination==='vault'&&scopeMatches(j,provider,identity.workspaceId));
    if(blocker)throw Error('Open Monitor for '+(typed(blocker)?'Working Vault':'manual')+' job '+blocker.id+' ('+blocker.status+'). '+(blocker.message||''));
    policy.admit(accepted,{provider,account:identity.workspaceId,destination:'vault',items:(o.identities||[identity]).map(i=>({id:i.artifactId}))},MAX_ACTIVE);
    if(await S.get(o.requestId))throw Error('An accepted job already exists.');
    const tab=await root.ChatArchiveJobTransport.forProvider(provider).verifyTab({tabId:o.tabId,accountId:identity.workspaceId,forceStatus:true});
    try{if(!batch&&tab.scope.currentId!==identity.artifactId)throw error('SELECTION_CHANGED','Current conversation changed.');}finally{tab.rpc.close();}
    const writer=profile.writer(),rt=root.CAEVaultV3Runtime.create();
    const access={development:true,dir,writer,rootId:o.rootId,check:async()=>{}};
    const roster=batch?await rt.pinBatch(o.requestId,o.identities,access,o.uploads,o.archive):null;
    const intent=batch?roster.intents[0]:await rt.pinDialogue(o.requestId,identity,o.selection,access);
    if(o.rootId&&intent.rootId!==o.rootId)throw error('V3_ROOT_CHANGED','Working Vault changed.');
    const items=(batch?o.identities:[identity]).map(i=>({id:i.artifactId,title:'Typed dialogue'}));
    const j={schema:'cae.manual-job.v1',id:o.requestId,provider,providerLabel:profile.descriptor.displayName,account:identity.workspaceId,display:String(o.display||identity.workspaceId).slice(0,500),
      tab_id:o.tabId,mode:batch?'all':'current',destination:'vault',dialogue_backend:'vault-v3-fsa',typed_intent:intent,typed_pending:null,
      ...(batch?{typed_batch:roster,typed_receipts:[]}:{}),items,total_chats:items.length,phase:'chats',status:'queued',created_at:iso(),updated_at:iso(),chat_index:0,
      counts:{saved:0,skipped:0,failed:0,conflict:0},metadataCounts:{},warnings:[],logs:[],staged_bytes:0,next_at:0};
    await S.acceptTyped(j,dir);await chrome.runtime.sendMessage({target:'cae-manual-output',type:'CAE_MANUAL_HOLD',jobId:j.id}).catch(()=>{});
    if(current)yieldRequested=true;await alarms();wake();return publicState(j);
  });}
  async function readOriginal(j,r,guard){
    const chatId=j.typed_intent.identity.artifactId;
    if(!r.stream){
      if(!profileOf(j).wire.resourceRead)throw error('ATTACHMENT_UNAVAILABLE','Original retrieval unavailable.');
      return call(j,'resourceRead',{resource:r},guard);
    }
    const a={...r.stream,conversationId:chatId,occurrence:r.occurrence,localPath:'attachments/upload'};
    const transport={start:opts=>call(j,'attachmentStart',opts,guard),
      read:()=>request(j,'sourceRead'),close:()=>closeSource(j)};
    const {blob,result}=await root.ChatArchiveManualAttachments.receive(a,{transport,maxBytes:16*1024*1024,
      cancelled:()=>!!j.cancel_requested||cancelledIds.has(j.id)});
    if(result.sizeMatches!==true)throw error('ATTACHMENT_CHANGED','Original size changed.');
    const scope=await request(j,'status',{force:true});
    const tab=await chrome.tabs.get(j.tab_id).catch(()=>null);
    if(!profileOf(j).verified(scope,j.account)||!tab||tab.discarded||!profileOf(j).matches(tab.url,{}))
      throw error('WAIT_TAB','Return to the original workspace.');
    const bytes=new Uint8Array(await blob.arrayBuffer());let raw='';
    for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return {id:r.id,representation:'original',mime:r.mime,bytes:bytes.length,base64:btoa(raw)};
  }
  async function stepTyped(j){
    // This branch is deliberately before any legacy lock, openStore, prefix
    // or provider read. The typed backend owns the common guarded commit.
    if(j.cancel_requested||await S.cancelled(j.id)){
      j.status='typed_paused';j.next_at=Number.MAX_SAFE_INTEGER;note(j,'Typed task paused; accepted handle and checkpoint retained. Retry to resume.');await save(j);return;
    }
    try{
      const rt=root.CAEVaultV3Runtime.create(),writer=writerOf(j);
      await rt.executeStoredDialogue(j.id,writer,selection=>call(j,'observation',{chat:{id:j.typed_intent.identity.artifactId},scope:selection.scope,purpose:selection.scope==='selected_path'?'archive':'graph',requireCurrent:!j.typed_batch}),
       {readOriginal:(r,guard)=>readOriginal(j,r,guard)});
      Object.assign(j,await S.get(j.id));j.typedBusy=0;j.writerIssue=null;
      if(j.status!=='completed'){
        // Use the existing fair scheduler. call() enforces the inter-read gap.
        j.last_request_at=Date.now();
        await save(j);return;
      }
      await save(j);await S.clearPayload(j.id);cancelledIds.delete(j.id);
      await chrome.runtime.sendMessage({target:'cae-manual-output',type:'CAE_MANUAL_RELEASE',jobId:j.id}).catch(()=>{});
    }catch(e){
      Object.assign(j,await S.get(j.id));
      if(j.status==='completed')return; // acknowledgement is already durable
      if(e.code==='CANCELLED'||await S.cancelled(j.id)){j.cancel_requested=true;j.status='typed_paused';j.next_at=Number.MAX_SAFE_INTEGER;note(j,'Typed task paused; checkpoint retained.');await save(j);}
      else if(e.code==='VAULT_CLAIM_REVIEW'||(e.code==='VAULT_BUSY'&&(j.typedBusy=(j.typedBusy||0)+1)>=3)){
        j.status='storage_error';j.next_at=Number.MAX_SAFE_INTEGER;j.writerIssue='review';
        note(j,'Writer blocked. Check Vault claims in Tools and retry this checkpoint after other writers stop.','warning');await save(j);
      }
      else if(['WAIT_TAB','WAIT_PERMISSION','VAULT_PERMISSION_REQUIRED','VAULT_BUSY','API_COOLDOWN','AUTH_REQUIRED'].includes(e.code)||[401,403,429,502,503,504].includes(e.httpStatus))await onError(j,e);
      else {j.status='storage_error';j.next_at=Number.MAX_SAFE_INTEGER;note(j,clean(e.message)+'; typed checkpoint retained.','warning');await save(j);}
    }
  }
  async function quick(tabId){
    if(!Number.isInteger(tabId))throw Error('Activate a ChatGPT conversation.');
    const tab=await chrome.tabs.get(tabId);
    if(!isUrl(tab?.url)||tab.discarded)throw Error('A live ChatGPT conversation is required.');
    await root.ChatArchiveTabBootstrap?.ensure?.(tabId).catch(()=>{});
    const r=root.ChatArchiveJobTransport.legacy().connect(tabId,25000);
    try {
      const scope=await r.call('status',{force:true});
      if(!providers.verified(scope)||!validAccount(scope.accountId)||!scope.currentId)throw Error('Open a conversation in a verified ChatGPT workspace.');
      const prefs=await root.ChatArchiveExportPreferences?.get?.();
      if(prefs?.completeConversation===false)throw Error('Choose messages in the side panel using Download MD.');
      return await submit({requestId:crypto.randomUUID(),accountId:scope.accountId,display:scope.display,tabId,
        mode:'current',destination:'download',items:[{id:scope.currentId,title:'Current chat'}],projects:[],
        ...(prefs?{exportSelection:{...prefs,conversationId:scope.currentId}}:{})});
    }finally{r.close();}
  }
  async function finish(j,status){j.status=status;j.finished_at=iso();j.next_at=0;await save(j);
    // Never touch the v0.1.6.5 background-capture buffer.
    await S.clearPayload(j.id);cancelledIds.delete(j.id);deliveryWakeIds.delete(j.id);j.staged_bytes=0;
    const audit=ensureAudit(j);if(!audit.selected_ids)audit.selected_ids=j.items.map(x=>x.id);
    j.total_chats=j.total_chats??j.items.length;j.total_sources=j.sourceJobs?.length||0;j.items=[];
    delete j.context;delete j.sourceJobs;delete j.object_url;delete j.folders;delete j.projects;delete j.projectIds;
    j.total_attachments=j.attachmentJobs?.length??j.total_attachments;
    delete j.attachmentJobs;delete j.selection_snapshot;delete j.active_selection;
    if(j.attachmentReport)j.attachmentReport={counts:j.attachmentReport.counts,received_bytes:j.attachmentReport.received_bytes,stored_bytes:j.attachmentReport.stored_bytes};
    if(j.exportSelection)j.exportSelection={...j.exportSelection,messageIds:undefined};
    if(j.sourceReport)j.sourceReport={counts:j.sourceReport.counts,received_bytes:j.sourceReport.received_bytes,stored_bytes:j.sourceReport.stored_bytes};
    await save(j);
    await chrome.runtime.sendMessage({target:'cae-manual-output',type:'CAE_MANUAL_RELEASE',jobId:j.id}).catch(()=>{});
    const old=(await admitted()).filter(x=>scopeMatches(x,providerOf(j),j.account)&&TERMINAL.has(x.status)).sort((a,b)=>b.created_at.localeCompare(a.created_at));
    for(const x of old.slice(8))await S.remove(x.id);
    const retained=(await admitted()).filter(x=>TERMINAL.has(x.status)).sort((a,b)=>b.created_at.localeCompare(a.created_at));for(const x of retained.slice(64))await S.remove(x.id);
  }
  async function completeUnsavedBrowserDownload(j){
    // The selected chat(s) were prepared, but Chrome did not write a file.
    // This is terminal, unlike an external transfer error or uncertain state.
    j.delivery_outcome='user_cancelled_save';
    note(j,'Browser Save was canceled by the user. No download saved; temporary export data discarded.');
    await finish(j,'completed_not_saved');
  }
  async function cancel(id,provider=providers.legacy.id,account){return queue(async()=>{
    if(!S.validId(id))throw Error('Invalid job ID.');
    const j=current?.id===id?current:await S.get(id);
    if(!j||!eligible(j)||!scopeMatches(j,provider,account))throw Error('Manual job scope mismatch.');
    if(TERMINAL.has(j.status)||j.status==='typed_paused')return publicState(j);
    if(!policy.actions(j).includes('cancel')&&!j.cancel_requested)throw Error('Review this job before stopping it.');
    await S.requestCancel(id);
    if(TERMINAL.has(j.status)){await S.clearPayload(id);return publicState(j);}
    cancelledIds.add(id);j.cancel_requested=true;
    if(deliveryStatus(j))j.abort_delivery=true;
    if(current?.id===id)scheduler.abort(id);
    else if(!typed(j))await save(j);
    if(j.download_id!=null){deliveryWakeIds.add(id);await chrome.downloads.cancel(j.download_id).catch(()=>{});}
    await alarms();wake(100);return publicState(j);
  });}
  async function dismiss(id,provider,account){return queue(async()=>{
    const j=await S.get(id);
    if(!account||!provider||!j||!eligible(j)||!scopeMatches(j,provider,account)||current?.id===id||
       !policy.actions(j).includes('dismiss'))throw Error('This job cannot be discarded.');
    note(j,'Discarded the staged download without delivery.');
    await finish(j,'cancelled');await alarms();return publicState(j);
  });}
  async function resume(account,provider=providers.legacy.id){return queue(async()=>{const jobs=await active();for(const j of jobs){
    if(!scopeMatches(j,provider,account))continue;
    // Passive tab/permission recovery does not override deliberate retry waits,
    // storage errors, authorization backoff or an uncertain browser delivery.
    if(current?.id===j.id||typed(j)&&j.status==='queued')continue;
    if(['queued','waiting_for_tab','permission_required'].includes(j.status)&&!(j.blocked_until>Date.now())){j.next_at=0;await save(j);}
  }wake(100);return inspect(account,provider);});}
  async function retry(id,provider=providers.legacy.id,account,expected){return queue(async()=>{const j=await S.get(id);if(!j||!eligible(j)||!scopeMatches(j,provider,account)||TERMINAL.has(j.status))throw Error('No pending manual job.');
    if(current?.id===id||expected&&(j.status!==expected.status||(j.delivery_attempt||0)!==expected.attempt))
      throw Error('Job changed. Refresh Monitor.');
    if(j.status==='backend_review'||!policy.actions(j).includes('retry')&&!(typed(j)&&j.status==='queued'))
      throw Error('No pending manual job.');
    if(workingOnly)policy.admit(await active(),j,MAX_ACTIVE,true);
    if(typed(j)&&j.status==='queued'){wake();return publicState(j);}
    if(typed(j)&&['typed_paused','storage_error'].includes(j.status)){const resumed=await S.resumeTyped(id);resumed.typedBusy=0;resumed.writerIssue=null;cancelledIds.delete(id);await save(resumed);await alarms();wake();return publicState(resumed);}
    if(j.status==='delivery_uncertain'||j.status==='download_failed'){
      j.download_id=null;j.object_url=null;j.delivery_outcome=null;j.delivery_attempt=(j.delivery_attempt||0)+1;j.status='queued';j.phase='deliver';
    }else if(['storage_error','error'].includes(j.status)){j.status='queued';}
    if(j.status!=='cooldown')j.next_at=0;await save(j);await alarms();wake();return publicState(j);
  });}
  function closeSource(j){
    if(!rpc||stopped(j))return Promise.resolve();
    const port=rpc;
    return scheduler.read(j,()=>port.call('sourceClose'),()=>port.close(),5000);
  }
  function stopped(j){return j.cancel_requested||cancelledIds.has(j.id);}
  async function connect(j){
    let pending;
    const found=await scheduler.read(j,async valid=>{
      const check=()=>{if(!valid()||stopped(j))throw error('CANCELLED','Stopped by the user.');};
      const tab=await root.ChatArchiveJobTransport.forProvider(providerOf(j)).findVerified({
        tabId:j.tab_id,accountId:j.account,timeout:40000,includeBackground:true,checkpoint:check,
        onConnect:port=>{pending=port;},
        retryable:e=>e.code==='API_COOLDOWN'||e.httpStatus===429});
      if(!valid()||stopped(j)){tab.rpc.close();throw error('CANCELLED','Stopped by user.');}
      return tab;
    },()=>pending?.close());
    j.tab_id=found.tabId;return found.rpc;
  }
  async function request(j,type,options){
    if(stopped(j))throw error('CANCELLED','Stopped by user.');
    const port=rpc;
    const remaining=j.transferUntil?j.transferUntil-Date.now():40000;
    if(remaining<=0)throw error('TRANSFER_TIMEOUT','Manual transfer deadline reached.');
    const value=await scheduler.read(j,()=>port.call(type,options),()=>port.close(),Math.min(40000,remaining));
    if(stopped(j))throw error('CANCELLED','Stopped by user.');
    return value;
  }
  const lastRead=new Map();
  async function call(j,type,params={},beforeRead=null){
    const d=profileOf(j).networkState?.();if(d?.cooldown_until>Date.now())throw Object.assign(error('API_COOLDOWN','Background API cooldown is active.'),{retryAfterMs:d.cooldown_until-Date.now()});
    const delta=Date.now()-Math.max(j.last_request_at||0,lastRead.get(providerOf(j))||0);if(delta<GAP)await sleep(GAP-delta);
    if(j.cancel_requested)throw error('CANCELLED','Stopped by the user.');
    if(!rpc)rpc=await connect(j);
    if(beforeRead)await beforeRead();
    j.last_request_at=Date.now();lastRead.set(providerOf(j),j.last_request_at);const value=await request(j,type,{...params,expectedAccountId:j.account});
    if(workingOnly||!profileOf(j).legacyVault||type==='observation'){const scope=await request(j,'status'),tab=await chrome.tabs.get(j.tab_id).catch(()=>null),p=profileOf(j);if(!p.verified(scope,j.account)||!tab||tab.discarded||!p.matches(tab.url,{}))throw error('WAIT_TAB','Return to the original workspace.');}
    return value;
  }
  const selectionFor=j=>j.batch_download?j.active_selection:j.exportSelection;
  const selectionItem=j=>j.items[j.batch_download?j.chat_index:0];
  const selectionBase=j=>j.selection_base||j.prefix;
  const attachmentKey=j=>'attachment:'+(j.batch_download?selectionItem(j).id+':':'')+j.attachment_index;
  async function stepSelectedChat(j){
    const item=selectionItem(j);if(!item){j.phase='deliver';return;}
    if(j.batch_download&&j.selection_snapshot)throw error('SELECTION_INVALID','Previous conversation checkpoint was not finalized.');
    j.message='Preparing the selected conversation.';await save(j);
    // Only accepted historical jobs may finish via their earlier capture contract.
    const observed=j.capture_contract==='artifact_observation_v1'?await root.CAEConversationObservation.readProjection({providerId:providerOf(j),workspaceId:j.account,conversationId:item.id,purpose:'download',read:()=>call(j,'observation',{chat:item,scope:'selected_path',purpose:'download'})}):null;
    const chat=observed?observed.chat:await call(j,'chat',{chat:item});
    if(chat.id!==item.id)throw error('SELECTION_INVALID','Conversation identity changed. Reopen the message selector.');
    const format=root.CAECSDCore.format(j.documentFormat);
    if(new Blob([JSON.stringify(chat)]).size>MAX_CHAT)throw error('CHAT_LIMIT','Conversation exceeds the 12 MiB selection staging limit.');
    const options={expectedId:item.id,selection:j.batch_download?{...j.batch_preferences,conversationId:chat.id}:j.exportSelection,context:{providerId:providerOf(j),workspace:j.display,workspaceId:j.account,conversationId:item.id,exportedAt:j.created_at},documentFormat:format,compatibilityOnly:format==='markdown'};
    const prepared=observed?root.CAEConversationPackage.prepareObservation(observed.observation,{...options,metadataOnly:null}):root.CAEConversationPackage.prepare(chat,options),chosen=prepared.selection,core=prepared.core;
    if(j.batch_download)j.active_selection=chosen;else j.exportSelection=chosen;
    j.attachmentJobs=root.ChatArchiveManualAttachments.plan(chat,chosen,prepared.files,profileOf(j).exportResources||'none',{requireOccurrence:!!observed});
    const snapshot=new Blob([JSON.stringify(core)],{type:'application/json'});
    if(snapshot.size>48*1024*1024)throw error('CHAT_LIMIT','CSD checkpoint exceeds the 48 MiB limit.');
    j.attachment_index=0;if(!j.batch_download)j.attachment_budget_used=0;
    j.attachmentReport={counts:{saved:0,unavailable:0,failed:0,skipped:0,cancelled:0},received_bytes:0,stored_bytes:0,results:[]};
    const basename=root.CAEConversationPackage.basename(chat);
    j.selection_path=basename+root.CAECSDCore.FORMATS[format].extension;
    j.selection_base=j.batch_download?j.prefix+'/Chats/'+basename:j.prefix;
    j.selection_finalized=false;
    j.selection_snapshot=true;j.phase='attachments';
    // This internal checkpoint is never an output member. It fixes the selected
    // branch and content before a worker suspension or a global setting change.
    const snapshotHash=ChatArchiveHash.hex(new Uint8Array(await snapshot.arrayBuffer()));
    root.CAEArchiveJobDiagnostics.capture(j,core.document,observed?.observation);
    try{await S.stage(j,'selection-snapshot',j.prefix+'/_selection_snapshot.json',snapshot,{internal:true,store:false,sha256:snapshotHash});}
    catch(e){
      // A stage failure after the atomic IDB commit must not reset the
      // selected conversation and fetch a new branch on retry.
      const durable=await S.entry(j.id,'selection-snapshot');
      if(durable){
        if(!durable.internal||durable.sha256!==snapshotHash||
           ChatArchiveHash.hex(new Uint8Array(await durable.blob.arrayBuffer()))!==snapshotHash)
          throw error('STAGED_CHECKSUM','Selected conversation checkpoint checksum mismatch. Start the export again.');
        throw e;
      }
      j.phase='chats';delete j.selection_snapshot;delete j.attachmentJobs;delete j.attachmentReport;delete j.active_selection;throw e;
    }
  }
  async function stepAttachment(j){
    const a=j.attachmentJobs[j.attachment_index];
    if(!a){j.phase='selected_markdown';return;}
    const A=root.ChatArchiveManualAttachments,key=attachmentKey(j);
    const cached=await S.entry(j.id,key);let result;
    if(cached){
      if(ChatArchiveHash.hex(new Uint8Array(await cached.blob.arrayBuffer()))!==cached.sha256)
        throw error('STAGED_CHECKSUM','Prepared attachment checksum mismatch. Stop and export again.');
      result=cached.attachmentResult;
      if(!result||result.key!==a.key)throw error('STAGED_CHECKSUM','Prepared attachment identity mismatch.');
    }else{
      const cap=Math.max(0,Math.min(A.limits(profileOf(j).exportResources).maxFileBytes,A.LIMITS.maxTotalBytes-(j.attachment_budget_used||0),
        S.MAX_BYTES-S.REPORT_RESERVE-(j.staged_bytes||0)-1024*1024));
      const reservation=!a.catalogOnly&&(a.fileId||a.sandboxPath||a.resource)&&(!Number.isFinite(a.sizeBytes)||a.sizeBytes<=cap)?cap:0;
      j.attachment_budget_used+=reservation;
      j.message='Attachments '+(j.attachment_index+1)+'/'+j.attachmentJobs.length+': '+a.name;await save(j);
      const transport={start:opts=>call(j,'attachmentStart',opts),read:()=>request(j,'sourceRead'),
        close:()=>closeSource(j)};
      let received=0,downloaded=null;
      try{
        downloaded=await A.receive(a,{transport,readResource:profileOf(j).exportResources==='catalog'?r=>call(j,'resourceRead',{resource:r}):null,maxBytes:cap,cancelled:()=>!!j.cancel_requested||cancelledIds.has(j.id),
          reservedPaths:[...j.attachmentJobs.map(x=>x.localPath),...j.attachmentReport.results.map(x=>x.localPath).filter(Boolean)]});
        received=downloaded.result.bytes;result=downloaded.result;
      }catch(e){
        received=Number(e.receivedBytes)||0;
        // A disconnected tab or authorization wait keeps this exact file pending.
        // Bytes spent on failed attempts still consume the durable transfer budget.
        j.attachment_budget_used=Math.max(0,j.attachment_budget_used-reservation+received);
        j.attachmentReport.received_bytes+=received;
        if(['TRANSFER_TIMEOUT','TIMEOUT'].includes(e.code)){
          j.lastCode='TRANSFER_TIMEOUT';j.status='error';j.next_at=Number.MAX_SAFE_INTEGER;
          throw error('TRANSFER_TIMEOUT','Attachment timed out. Retry from this file.');
        }
        const unavailable=['ATTACHMENT_UNAVAILABLE','ATTACHMENT_NOT_FOUND'].includes(e.code);
        if(!unavailable&&(['API_COOLDOWN','AUTH_REQUIRED','WORKSPACE_CHANGED','WAIT_TAB'].includes(e.code)||
          [401,403,429,502,503,504].includes(e.httpStatus)||
          /disconnected|connection closed|receiving end|context invalidated/i.test(e.message||''))){
          if(e.code==='WORKSPACE_CHANGED')e=error('WAIT_TAB','Return to the original workspace to continue the selected export.');
          throw e;
        }
        const status=e.code==='CANCELLED'?'cancelled':['ATTACHMENT_LIMIT','SOURCE_LIMIT','ZIP_LIMIT'].includes(e.code)?'skipped':
          ['ATTACHMENT_UNAVAILABLE','ATTACHMENT_NOT_FOUND'].includes(e.code)||[404,410].includes(e.httpStatus)?'unavailable':'failed';
        result=A.result(a,{status,error:clean(e.message),errorCode:a.catalogOnly?'CATALOG_ONLY_UNVERIFIED':typeof e.code==='string'?e.code:'ATTACHMENT_ERROR',
          httpStatus:e.httpStatus||null,receivedBytes:received});
      }
      if(downloaded){
        if(stopped(j))throw error('CANCELLED','Stopped by user.');
        j.attachment_budget_used=Math.max(0,j.attachment_budget_used-reservation+received);
        j.attachmentReport.received_bytes+=received;
        await S.stage(j,key,selectionBase(j)+'/'+result.localPath,downloaded.blob,{sha256:result.sha256,attachmentResult:result,store:true});
      }
    }
    const category=['SOURCE_NETWORK','SOURCE_HTTP','ATTACHMENT_INVALID_CONTENT','SOURCE_STREAM_INVALID','ATTACHMENT_NOT_FOUND','ATTACHMENT_UNAVAILABLE'].includes(result.errorCode)?result.errorCode:result.status;
    j.transferCounts ||= {};j.transferCounts[category]=(j.transferCounts[category]||0)+1;
    j.attachmentReport.results.push(result);
    j.attachmentReport.counts[result.status]=(j.attachmentReport.counts[result.status]||0)+1;
    if(result.status==='saved')j.attachmentReport.stored_bytes+=result.bytes;
    if(result.status!=='saved'||result.warning)note(j,'ATTACHMENT '+result.status+': '+a.name+' - '+(result.error||result.warning||'Original unavailable.'),'warning');
    j.attachment_index++;
  }
  async function stepSelectedMarkdown(j){
    const snapshot=await S.entry(j.id,'selection-snapshot');
    if(!snapshot?.internal)throw error('SELECTION_INVALID','Selected conversation checkpoint is missing. Start the export again.');
    if(ChatArchiveHash.hex(new Uint8Array(await snapshot.blob.arrayBuffer()))!==snapshot.sha256)
      throw error('STAGED_CHECKSUM','Selected conversation checkpoint checksum mismatch. Start the export again.');
    const saved=JSON.parse(await snapshot.blob.text()),A=root.ChatArchiveManualAttachments,C=root.CAECSDCore,format=C.format(j.documentFormat);
    // Jobs accepted before rev.6 retain their old durable normalized checkpoint.
    const core=C.isCore(saved)?saved:C.compile(saved,{providerId:providerOf(j),workspace:j.display,workspaceId:j.account,exportedAt:j.created_at,selection:selectionFor(j),compatibilityOnly:format==='markdown'});
    const chat=C.markdownView(core).chat;
    if(chat.id!==selectionItem(j).id)throw error('SELECTION_INVALID','Checkpoint conversation identity changed.');
    const results=[...j.attachmentReport.results];
    for(const a of j.attachmentJobs.slice(j.attachment_index))results.push(A.result(a,{status:'cancelled',error:'Stopped before this original was prepared.'}));
    j.attachmentReport.counts=Object.fromEntries(Object.keys(j.attachmentReport.counts).map(k=>[k,results.filter(r=>r.status===k).length]));
    const rendered=root.CAEConversationPackage.finalize(core,results.map(r=>r.status==='saved'?{...r,representation:r.representation||'original'}:r),{renderer:rendererOf(j),format,decorate:profileOf(j).captureMetadata?root.CAEConversationPackage.decorateCapture:null,selection:selectionFor(j),metadataOnly:!j.attachmentJobs.length,info:{workspace:j.display,exportedAt:j.created_at}}).output;
    const blob=new Blob([rendered.text],{type:rendered.mime});
    if(blob.size>(format==='markdown'?MAX_CHAT:48*1024*1024))throw error('CHAT_LIMIT','Selected document exceeds the export size limit.');
    await S.stage(j,'chat:'+chat.id,selectionBase(j)+'/'+j.selection_path,blob,{store:false,sha256:ChatArchiveHash.hex(new Uint8Array(await blob.arrayBuffer()))});
    if(chat.requestedSelection){j.requested_selection_result=root.CAEConversationPackage.requestedCoverage(chat,results);j.package_partial=j.requested_selection_result.text==='partial'||j.requested_selection_result.files==='partial';}
    if(j.attachmentJobs.length||j.selection_partial){
      const report=root.CAEConversationPackage.selectedReport({chat,provider:providerOf(j),workspace:j.display,createdAt:j.created_at,selection:selectionFor(j),partial:j.requested_selection_result?.text==='partial',cancelRequested:!!j.cancel_requested,limits:A.limits(profileOf(j).exportResources),results,receivedBytes:j.attachmentReport.received_bytes,storedBytes:j.attachmentReport.stored_bytes});
      if(!j.batch_download)j.package_partial=report.partial;
      const reportBlob=new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'});
      await S.stage(j,j.batch_download?'selection-report:'+chat.id:'selection-report',selectionBase(j)+'/export-report.json',reportBlob,{store:false,
        sha256:ChatArchiveHash.hex(new Uint8Array(await reportBlob.arrayBuffer()))});
    }
    for(const warning of chat.warnings||[])note(j,warning,'warning');
    j.selection_finalized=true;
    chatOutcome(j,selectionItem(j),selectionBase(j)+'/'+j.selection_path,null,'prepared','Selected '+C.FORMATS[format].label+' prepared for browser delivery.');
    if(j.batch_download){
      for(const [k,n] of Object.entries(j.attachmentReport.counts))j.batch_attachment_counts[k]=(j.batch_attachment_counts[k]||0)+n;
      j.batch_attachment_bytes+=j.attachmentReport.stored_bytes||0;const coverage=root.CAEConversationPackage.captureStatus(chat);j.batch_capture_counts ||= {};j.batch_capture_counts[coverage]=(j.batch_capture_counts[coverage]||0)+1;
      j.chat_index++;j.counts.saved++;j.phase=j.cancel_requested?'deliver':'chats';
      delete j.active_selection;delete j.attachmentJobs;delete j.attachmentReport;delete j.selection_snapshot;delete j.selection_base;
      j.attachment_index=0;j.selection_partial=false;
      await save(j);await S.dropEntry(j,'selection-snapshot');
    }else{
      if(j.cancel_requested)j.cancel_report_written=true;
      j.chat_index=1;j.counts.saved=1;j.phase='deliver';
    }
  }
  async function stepChat(j,v){
    if(j.exportSelection||j.batch_download)return stepSelectedChat(j);
    if(workingOnly)throw Error('Unsupported download selection.');
  }
  async function observeDownload(j){
    if(j.status==='delivery_uncertain'||j.status==='download_failed')return;
    let rows=[];
    if(j.download_id!=null)rows=await chrome.downloads.search({id:j.download_id});
    else if(j.object_url)rows=await chrome.downloads.search({url:j.object_url});
    const d=rows[0],observation=root.CAEConversationPackage.downloadObservation(d);
    if(!d){j.status='delivery_uncertain';j.delivery_outcome='delivery_uncertain';note(j,'Download delivery could not be verified. Use Retry delivery only after checking browser downloads.','warning');await save(j);return;}
    j.download_id=d.id;
    if(observation==='complete'){
      j.delivery_outcome='download_completed';
      note(j,j.cancel_requested?'Download completed after Stop request.':'Download completed.');
      await finish(j,j.cancel_requested?'cancelled':j.warnings.length||j.counts.failed||j.sourceReport?.counts?.failed?'completed_with_warnings':'completed');
    }else if(observation==='interrupted'){
      j.delivery_outcome='download_interrupted';
      if(j.cancel_requested){await finish(j,'cancelled');return;}
      if(j.destination==='download'&&browserSaveCancelled(d.error)){await completeUnsavedBrowserDownload(j);return;}
      j.status='download_failed';note(j,'Browser download interrupted: '+(d.error||'unknown')+'. Staged bytes retained; use Retry delivery.','warning');await save(j);
    }else {j.status='download_pending';j.next_at=Date.now()+WAIT_MS;await save(j);}
  }
  async function deliver(j){
    if(j.download_id!=null||j.status==='download_starting'||j.status==='download_pending')return observeDownload(j);
    if(j.batch_download&&!j.counts.saved){note(j,'No selected conversation could be prepared.','warning');await finish(j,j.cancel_requested?'cancelled':'failed');return;}
    if(j.batch_download&&!j.batch_report_staged){
      const summary=root.CAEConversationPackage.batchReport({selectionCount:j.items.length,prepared:j.counts.saved,failed:j.counts.failed,partial:j.chat_index<j.items.length||j.counts.saved!==j.items.length||!!j.counts.failed||Object.entries(j.batch_attachment_counts).some(([k,n])=>k!=='saved'&&n>0),cancelRequested:!!j.cancel_requested,attachmentCounts:j.batch_attachment_counts,attachmentBytes:j.batch_attachment_bytes,localPrepared:j.audit?.outcome_counts?.prepared_local||0,captureCounts:j.batch_capture_counts});
      j.package_partial=summary.partial;
      const blob=new Blob([JSON.stringify(summary,null,2)+'\n'],{type:'application/json'});
      await S.stage(j,'batch-report',j.prefix+'/export-report.json',blob,{sha256:ChatArchiveHash.hex(new Uint8Array(await blob.arrayBuffer())),store:false});
      j.batch_report_staged=true;await save(j);
    }
    if(!j.staged_bytes){note(j,'No file was prepared for download.');await finish(j,j.cancel_requested?'cancelled':'failed');return;}
    await ChatArchiveVaultContext.ensure();
    const reply=await chrome.runtime.sendMessage({target:'cae-manual-output',type:'CAE_MANUAL_PREPARE',jobId:j.id});
    if(!reply?.ok)throw Error(reply?.error||'Offscreen download preparation failed.');
    const u=new URL(reply.result.url);if(u.protocol!=='blob:'||!u.href.startsWith('blob:'+chrome.runtime.getURL('')))throw Error('Unexpected download object URL.');
    j.object_url=reply.result.url;j.filename=reply.result.filename;j.status='download_starting';await save(j);
    // Persist intent BEFORE Chrome accepts the download. Startup reconciles the
    // recorded URL with download history instead of blindly creating a duplicate.
    try{j.download_id=await chrome.downloads.download({url:j.object_url,filename:j.filename,saveAs:false,conflictAction:'uniquify'});}
    catch(e){
      if(j.cancel_requested){await finish(j,'cancelled');return;}
      if(browserSaveCancelled(e?.message||e)){await completeUnsavedBrowserDownload(j);return;}
      j.status='download_failed';note(j,'Browser did not accept the download: '+e.message,'warning');await save(j);return;
    }
    j.status='download_pending';j.next_at=Date.now()+WAIT_MS;await save(j);await observeDownload(j);
  }
  async function onError(j,e){
    if(e.code==='TRANSFER_TIMEOUT'&&!stopped(j)){
      j.lastCode=e.code;j.status=typed(j)?'storage_error':'error';j.next_at=Number.MAX_SAFE_INTEGER;
      note(j,'Transfer stalled. Retry the retained checkpoint.','warning');await save(j);return;
    }
    if(j.audit?.inflight&&j.phase==='chats'){
      j.audit.inflight.last_error=clean(e.message);j.audit.inflight.error_code=clean(e.code||e.name);
      j.audit.inflight.error_at=iso();
    }
    if(j.batch_download&&j.phase==='chats'&&['EMPTY_SELECTION','INVALID_SELECTION','SELECTION_INVALID','CHAT_LIMIT','LOCAL_ARCHIVE_UNAVAILABLE','OBSERVATION_INVALID','OBSERVATION_SCOPE','OBSERVATION_VERSION','OBSERVATION_HASH','OBSERVATION_UNSUPPORTED','OBSERVATION_LIMIT','INCOMPLETE_CONTENT'].includes(e.code)){
      chatOutcome(j,j.items[j.chat_index],null,null,'failed',e.message);note(j,e.message,'warning');j.counts.failed++;j.chat_index++;j.status='queued';j.next_at=0;await save(j);return;
    }
    if(j.batch_download&&e.code==='STAGED_CHECKSUM'){
      note(j,clean(e.message),'warning');await finish(j,j.cancel_requested?'cancelled':'failed');return;
    }
    if(j.exportSelection&&(['INVALID_SELECTION','EMPTY_SELECTION','SELECTION_CHANGED','SELECTION_INVALID','SELECTION_STALE','SELECTION_EMPTY','CHAT_LIMIT','STAGED_CHECKSUM','OBSERVATION_INVALID','OBSERVATION_SCOPE','OBSERVATION_VERSION','OBSERVATION_HASH','OBSERVATION_UNSUPPORTED','OBSERVATION_LIMIT','INCOMPLETE_CONTENT'].includes(e.code)||String(e.code||'').startsWith('EXPORT_SELECTION'))){
      note(j,clean(e.message),'warning');await finish(j,j.cancel_requested?'cancelled':'failed');return;
    }
    if(j.cancel_requested||e.code==='CANCELLED'){
      if(j.phase==='deliver'){note(j,'Stopped; partial delivery did not finish: '+clean(e.message),'warning');await finish(j,'cancelled');}
      else {j.status='queued';j.next_at=0;await save(j);}
      return;
    }
    j.writerIssue=e.code==='VAULT_BUSY'?(e.claimReview?'review':'busy'):['VAULT_GUARD_UNAVAILABLE','VAULT_GUARD_RELEASE'].includes(e.code)?'review':null;
    const recoverable=['WAIT_TAB','WAIT_PERMISSION','VAULT_PERMISSION_REQUIRED','VAULT_BUSY','VAULT_STALE','API_COOLDOWN','AUTH_REQUIRED'].includes(e.code)||
      ['NotAllowedError','SecurityError'].includes(e.name)||[401,403,429,502,503,504].includes(e.httpStatus)||
      /disconnected|connection closed|receiving end|context invalidated/i.test(e.message||'');
    if(!recoverable)j.attempts=(j.attempts||0)+1;
    if(['WAIT_TAB','WORKSPACE_CHANGED','WORKSPACE_UNVERIFIED','BRIDGE_UNAVAILABLE'].includes(e.code)||/disconnected|connection closed|receiving end|context invalidated/i.test(e.message||'')){j.status='waiting_for_tab';j.next_at=Date.now()+WAIT_MS;j.message=e.message;}
    else if(['VAULT_BUSY','VAULT_STALE'].includes(e.code)){j.status='queued';j.next_at=Date.now()+(e.claimReview?WAIT_MS:3000+Math.floor(Math.random()*3000));j.message=clean(e.message);}
    else if(['WAIT_PERMISSION','VAULT_PERMISSION_REQUIRED'].includes(e.code)||['NotAllowedError','SecurityError'].includes(e.name)){j.status='permission_required';j.next_at=Date.now()+WAIT_MS;j.message=clean(e.message);}
    else if(e.code==='API_COOLDOWN'||[429,502,503,504].includes(e.httpStatus)){
      const delay=Math.max(60000,Number(e.retryAfterMs)||60000)+1500;
      j.status='cooldown';j.blocked_until=Date.now()+delay;j.next_at=j.blocked_until;
      note(j,'API cooldown; this job will resume after '+new Date(j.next_at).toISOString()+'.','warning');
      await profileOf(j).deferNetwork?.(j.next_at);
    }else if(e.code==='AUTH_REQUIRED'||[401,403].includes(e.httpStatus)){
      j.status='authorization_required';j.next_at=Date.now()+5*WAIT_MS;note(j,'Provider authorization is required; job retained.','warning');
    }else if(
      e.code==='VAULT_ONBOARDING'||j.batch_download&&j.phase==='selected_markdown'&&e.code==='CHAT_LIMIT'){
      j.status='storage_error';j.next_at=Number.MAX_SAFE_INTEGER;note(j,clean(e.message)+'; item checkpoint retained. Retry or stop.','warning');
    }else if(e.code==='CHAT_LIMIT'){
      chatOutcome(j,j.items[j.chat_index],null,null,'failed',e.message);
      note(j,clean(e.message)+'; this chat was not exported.','warning');j.counts.failed++;j.chat_index++;j.status='queued';j.next_at=0;j.attempts=0;
    }else if(['VAULT_GUARD_UNAVAILABLE','VAULT_GUARD_RELEASE','VAULT_JOURNAL','VAULT_DISK_VERIFY','INVALID_STORAGE_CONTRACT','DIALOGUE_ACK_FAILED','STAGED_CHECKSUM'].includes(e.code)){
      j.status='storage_error';j.next_at=Number.MAX_SAFE_INTEGER;note(j,clean(e.message)+'; writer stopped. Inspect Vault and retry explicitly.','warning');
    }else if(e.name==='QuotaExceededError'||e.code==='ZIP_LIMIT'){
      j.status='storage_error';j.next_at=Number.MAX_SAFE_INTEGER;note(j,'Staging storage limit/error; no background captures removed. Stop or retry a smaller selection.','warning');
    }else if(j.phase==='chats'&&j.pending_dialogue&&j.attempts>=3){
      j.status='storage_error';j.next_at=Number.MAX_SAFE_INTEGER;
      note(j,'Pending dialogue retained after repeated failure. Retry or stop.','warning');
    }else if(j.attempts<3){j.status='retry_wait';j.next_at=Date.now()+Math.min(300000,10000*2**j.attempts);note(j,clean(e.message)+'; step retained for retry.','warning');}
    else {
      note(j,clean(e.message)+'; item failed.','warning');
      if(j.exportSelection&&j.phase==='chats'){
        chatOutcome(j,j.items[j.chat_index],null,null,'failed',e.message);
        j.counts.failed++;await finish(j,'failed');return;
      }
      if(j.phase==='chats'){chatOutcome(j,j.items[j.chat_index],null,null,'failed',e.message);j.counts.failed++;j.chat_index++;j.status='queued';j.next_at=0;j.attempts=0;}
      else if(j.phase==='metadata'){j.metadataCounts.failed++;j.metadata_index++;j.status='queued';j.next_at=0;j.attempts=0;}
      else {j.status='error';j.next_at=Number.MAX_SAFE_INTEGER;}
    }
    await save(j);
  }
  const deliveryStatus=j=>['download_pending','download_starting'].includes(j.status);
  function due(j,now=Date.now()){
    if(!needsWake(j))return false;
    if(j.status==='download_pending')return deliveryWakeIds.has(j.id)||!(j.next_at>now);
    return stopped(j)||deliveryWakeIds.has(j.id)||j.status==='download_starting'||!(j.next_at>now)&&!(j.blocked_until>now);
  }
  function networkBlocked(j){
    if(typed(j)&&j.typed_pending&&!j.typed_intent?.selection?.uploads&&!j.typed_intent?.selection?.archive)return false;
    return !stopped(j)&&!deliveryStatus(j)&&!['deliver','selected_markdown'].includes(j.phase)&&profileOf(j)?.networkBusy?.();
  }
  async function pick(){
    const jobs=await active();
    for(const row of jobs)if(!row.cancel_requested&&await S.cancelled(row.id))cancelledIds.add(row.id);
    const ready=jobs.filter(j=>due(j)&&!networkBlocked(j));
    const j=scheduler.pick(ready,row=>stopped(row)||deliveryWakeIds.has(row.id)||deliveryStatus(row));
    if(!j)return null;
    deliveryWakeIds.delete(j.id);current=j;yieldRequested=false;
    return j;
  }
  async function tick(){
    if(running)return;
    running=true;let unlock=null,shared=null;
    try{
      const j=await queue(pick);if(!j)return;
      j.cancel_requested ||= cancelledIds.has(j.id)||!!(await S.cancelled(j.id));
      if(j.cancel_requested&&['delivery_uncertain','download_failed'].includes(j.status)){
        note(j,'Stopped after uncertain/interrupted delivery. No additional download was started.');
        await finish(j,'cancelled');return;
      }
      if(j.status==='download_starting'||j.status==='download_pending'){
        await observeDownload(j);
        if(j.abort_delivery&&j.status==='download_pending'&&j.download_id!=null)
          await chrome.downloads.cancel(j.download_id).catch(()=>{});
        return;
      }
      if(['download_failed','delivery_uncertain','storage_error','error'].includes(j.status)&&!j.cancel_requested)return;
      if(j.next_at>Date.now()&&!j.cancel_requested)return;
      if(j.blocked_until>Date.now()&&!j.cancel_requested){j.status='cooldown';j.next_at=j.blocked_until;await save(j);return;}
      if(typed(j)){await stepTyped(j);return;}
      let v=null,dir=null;
      j.writerIssue=null;j.status='running';j.next_at=0;j.lastCode=null;await save(j);
      let steps=0;
      await runtime.runSlice({maxSteps:4,maxMs:22000,step:async()=>{if(TERMINAL.has(j.status)||steps++&&yieldRequested&&!stopped(j))return false;
        j.cancel_requested ||= cancelledIds.has(j.id);
        if(j.cancel_requested){
          if(j.destination==='vault'){await finish(j,'cancelled');return false;}
          note(j,'Stopped by the user; delivering the prepared subset only.','warning');
          if(j.exportSelection){
            if(!j.selection_snapshot){await finish(j,'cancelled');return false;}
            j.selection_partial=true;j.phase=j.selection_finalized&&j.cancel_report_written?'deliver':'selected_markdown';
          }else if(j.batch_download&&j.selection_snapshot){
            j.selection_partial=true;j.phase='selected_markdown';
          }else{
          // No more provider calls after Stop. A partial ZIP includes an explicit report.
          if(j.mode==='all'&&!j.cancel_report_written){
            const text='# Partial export\n\nStopped by the user. This is not a full workspace archive.\n\n'+
              '- Chats selected: '+j.items.length+'\n- Chats prepared: '+j.counts.saved+
              '\n- Chats not processed: '+Math.max(0,j.items.length-j.chat_index)+
              '\n- Chat failures: '+j.counts.failed+
              '\n- Sources prepared: '+(j.sourceReport?.counts?.saved||0)+
              '\n- Sources not processed: '+Math.max(0,(j.sourceJobs?.length||0)-j.source_index)+
              '\n\nOnly files already prepared are included. Unreceived Sources and project metadata may be absent.\n';
            try{const blob=new Blob([text]);await S.stage(j,'partial-report',j.prefix+'/_archive_report.md',blob,{store:false,sha256:ChatArchiveHash.hex(new Uint8Array(await blob.arrayBuffer()))});}
            catch(e){note(j,'Partial report could not be staged; the partial filename still identifies this subset.','warning');}
            j.cancel_report_written=true;
          }
          j.phase='deliver';
          }
        }
        return runtime.runPhase({job:j,
          execute:async phase=>{if(phase==='chats')await stepChat(j,v);
          else if(phase==='attachments'){
            Object.defineProperty(j,'transferUntil',{value:Date.now()+150000,configurable:true});
            try{await stepAttachment(j);}finally{delete j.transferUntil;}
          }
          else if(phase==='selected_markdown')await stepSelectedMarkdown(j);
          else if(phase==='deliver'){await deliver(j);return false;}
          else throw Error('Unknown manual export phase.');},
          success:async(phase,elapsed,result)=>{
            if(result===false)return;
            j.attempts=0;await save(j);
          },
          failure:async(e,phase)=>{
            await onError(j,e);
          }});
      }});
    }catch(e){if(current)await onError(current,e).catch(console.warn);else console.warn(e);}
    finally{
      rpc?.close();rpc=null;try{await shared?.();}catch(e){console.warn(e.message);}finally{await unlock?.();}const completed=current;current=null;running=false;
      await alarms();const jobs=await active();if(jobs.some(j=>due(j)&&!networkBlocked(j)))wake(500);else if(jobs.some(j=>due(j)&&networkBlocked(j)))wake(2000);
    }
  }
  async function startup(){
    for(const j of await admitted()){
      if(TERMINAL.has(j.status)){await S.clearPayload(j.id);continue;}
      if(j.mode==='all'&&j.destination==='download'&&!j.batch_download&&j.download_id==null&&!['download_starting','download_pending','delivery_uncertain'].includes(j.status)){
        note(j,'Previous ZIP job used obsolete workspace export scope. Start a new Chats download.','warning');await finish(j,'cancelled');continue;
      }
      // Migrate rev.4 pending Save-dialog cancellations after extension update.
      // Match the CURRENT failure text, not old log entries from a prior retry.
      if(j.destination==='download'&&j.status==='download_failed'&&browserSaveCancelled(j.message)){
        if(j.cancel_requested)await finish(j,'cancelled');
        else await completeUnsavedBrowserDownload(j);
      }
    }
    for(const j of await active())if(await S.cancelled(j.id))cancelledIds.add(j.id);
    await alarms();const jobs=(await active()).filter(needsWake);
    if(jobs.length){
      await root.ChatArchiveVaultContext?.ensure?.();
      for(const j of jobs)if(j.destination==='vault')
        await chrome.runtime.sendMessage({target:'cae-manual-output',type:'CAE_MANUAL_HOLD',jobId:j.id}).catch(()=>{});
      wake(300);
    }
  }
  async function downloadChanged(delta){if(!delta?.state)return;for(const j of await active())if(j.download_id===delta.id){
    deliveryWakeIds.add(j.id);if(running){wake(300);return;}await tick();
  }}
  root.ChatArchiveManualJobs={ALARM,STATUS,selectWorkingQueues,parkedSummary,wakeWaiting,submit,submitTyped,quick,inspect,list,
    cancel,dismiss,resume,retry,tick,startup,wake,hasActive,downloadChanged,
    isRunning:()=>running,publicState};
})(globalThis);
