/* Explicit legacy archive import. Adapter owns old provider layout and identity.
 * Read-only plan; all active writes use Common Vault Writer. No legacy deletion. */
(function(root){
'use strict';
const V=()=>root.ChatArchiveVault,A=()=>root.ChatArchiveLegacyV1,H=()=>root.ChatArchiveHash;
const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/i.test(x);
const equal=(x,y)=>x&&y&&x.bytes===y.bytes&&x.sha256===y.sha256;
const enc=x=>new TextEncoder().encode(x);
async function fileAt(dir,path){
  const f=await V().lookupFile(dir,path);return f?await f.handle.getFile():null;
}
async function observed(dir,path,bytes,sha256,reviewed=null){
  const file=await fileAt(dir,path);
  if(!file)return {status:'missing',file:null};
  if(!Number.isSafeInteger(bytes)||!validHash(sha256))return {status:'unverified',file};
  if(file.size!==bytes)return {status:'size_mismatch',file};
  const digest=reviewed&&Number.isFinite(file.lastModified)&&file.lastModified===reviewed.modified&&file.size===reviewed.bytes?reviewed.digest:await V().digestStream(file);
  return {status:digest===sha256?'verified':'hash_mismatch',file};
}
async function currentRecord(dir,record,prefix){
  if(!record||record.pending||record.deleted_at||!V().validPath(record.path)||!record.path.startsWith(prefix+'/'))return false;
  return (await observed(dir,record.path,record.bytes,record.sha256)).status==='verified';
}
async function plan(dir,{accountId,display,identity,liveChats=[],projects=[],check=()=>{},progress=()=>{}}){
  check();
  const raw=await A().inventory(dir,accountId,{check,progress});
  let legacyQuiet=true;try{await A().assertQuiet(dir);}catch(e){legacyQuiet=false;raw.issues.push({code:'legacy_writer_claim',reason:e.message});}
  const reviewed=new Map();
  let sourceSnapshot=null;
  if(legacyQuiet){
    try{sourceSnapshot=await A().retainedSnapshot(dir,accountId,{check,progress,onFile:(path,evidence)=>reviewed.set(path,evidence)});}
    catch(e){reviewed.clear();check();raw.issues.push({code:'legacy_snapshot_unavailable',reason:String(e.message||e)});}
  }
  const prefix=await V().resolveWorkspacePrefix(dir,root.ChatArchivePaths.createLayout(display).prefix,accountId,identity);
  const registered=await V().registeredWorkspace(dir,accountId),ctx={accountId,display,prefix,projects};
  const registry=registered?(await V().readJson(dir,prefix+'/.cae/containers.json'))?.items||[]:[];
  const resources=registered?await V().readIndex(dir,prefix,accountId):{sources:{}};
  const ledger=registered?(await V().readJson(dir,V().workspaceIndexPath(prefix)))?.chats||{}:{};
  const live=new Map(liveChats.map(x=>[x.id,x])),entries=[],counts={reuse_originals:0,reuse_bytes:0,refresh_chats:0,copy_chats:0,already_v2:0,retained:0,unindexed:raw.unindexed};
  for(const row of raw.candidates){
    check();if(entries.length>=10000)throw Error('Import plan exceeds 10,000 indexed records.');
    let ev={status:'unverified'},action='retain_legacy',item=null,target=null,reason=null;
    try{ev=await observed(dir,row.source,row.bytes,row.sha256,reviewed.get(row.source));}catch(e){ev={status:'read_error'};}
    if(row.kind==='resource'){
      const prior=resources.sources?.[accountId+'|'+row.id];
      if(await currentRecord(dir,prior,prefix)){action='verify_or_reuse';counts.already_v2++;}
      else if(ev.status==='verified'&&(!row.pending||row.ready_to_commit)){
        action='reuse_original';counts.reuse_originals++;counts.reuse_bytes+=row.bytes;
      }else reason=row.pending&&!row.ready_to_commit?'legacy pending transfer has no verified commit checkpoint':ev.status;
    }else{
      let header=null;try{if(ev.file)header=await V().readChatHeader(ev.file);}catch{}
      item=A().chatItem(row,header,live.get(row.id));
      if(live.has(row.id)&&item){action='refresh_chat';counts.refresh_chats++;}
      else if(item&&!row.ambiguous&&ev.status==='verified'){
        if(await currentRecord(dir,ledger[row.id],prefix)){action='verify_or_copy_chat';counts.already_v2++;}
        else{action='copy_chat';counts.copy_chats++;}
      }else reason=row.ambiguous?'ambiguous legacy chat claim':!item?'legacy header identity unavailable':ev.status;
    }
    if(action!=='retain_legacy'){
      try{target=A().target(row,item,ctx,registry);if(!V().validPath(target)||!target.startsWith(prefix+'/'))throw Error('Unsafe target');}
      catch{action='retain_legacy';reason='target path unavailable';}
    }
    if(row.ambiguous){action='retain_legacy';reason='Ambiguous legacy identity or physical placement.';}
    if(action==='retain_legacy')counts.retained++;
    entries.push({...row,item,source_status:ev.status,action,target,reason});
    if(entries.length%20===0)progress('Verified '+entries.length+'/'+raw.candidates.length+' legacy index records');
  }
  counts.reuse_originals=entries.filter(e=>e.action==='reuse_original').length;
  counts.reuse_bytes=entries.filter(e=>e.action==='reuse_original').reduce((n,e)=>n+e.bytes,0);
  counts.refresh_chats=entries.filter(e=>e.action==='refresh_chat').length;
  counts.copy_chats=entries.filter(e=>e.action==='copy_chat').length;
  counts.already_v2=entries.filter(e=>e.action.startsWith('verify_or_')).length;
  const librarySource=await A().librarySnapshot(dir,accountId,raw.source_prefixes);
  const library={status:librarySource.status,...(librarySource.packet?{record:librarySource.record,items:librarySource.packet.catalog.items.length,baseline_at:librarySource.packet.baseline_at}:{})};
  const claims=await V().inspectWriterClaims(dir);
  const blocked=claims.some(r=>r.workspaceId===accountId||!r.workspaceId||r.bucket==='$registration');
  return {schema:'cae.legacy-import-plan.v1',provider:A().providerId,account_id:accountId,created_at:new Date().toISOString(),
    target_prefix:prefix,source_prefixes:raw.source_prefixes,source_snapshot:sourceSnapshot,live_count:live.size,projects,counts,entries,issues:raw.issues,
    settings:raw.settings,library,execution_enabled:legacyQuiet&&!blocked&&(entries.some(e=>e.action!=='retain_legacy')||library.status==='verified'),
    writer_claims:V().writerClaimSummary(claims,accountId),cleanup_enabled:false};
}
function accept(p,accountId){
  if(p?.schema!=='cae.legacy-import-plan.v1'||p.provider!==A().providerId||p.account_id!==accountId||!p.execution_enabled||p.cleanup_enabled!==false||
     !Array.isArray(p.entries)||p.entries.length>10000||!V().storage.validPrefix(p.target_prefix)||JSON.stringify(p).length>12*1024*1024)
    throw Error('Review the current legacy archive before starting import.');
  const rows=p.entries.filter(e=>['reuse_original','verify_or_reuse','refresh_chat','copy_chat','verify_or_copy_chat'].includes(e.action));
  if(!rows.length&&p.library?.status!=='verified')throw Error('No eligible legacy records to import.');
  const ids=new Set();
  for(const row of rows){
    if(!['resource','chat'].includes(row.kind)||typeof row.id!=='string'||ids.has(row.kind+':'+row.id)||!V().validPath(row.source)||!validHash(row.record_token)||
       row.ambiguous||row.kind==='chat'&&(row.item?.id!==row.id||!['refresh_chat','copy_chat','verify_or_copy_chat'].includes(row.action))||
       row.kind==='resource'&&!['reuse_original','verify_or_reuse'].includes(row.action))
      throw Error('Invalid or duplicate import record.');
    ids.add(row.kind+':'+row.id);
  }
  return {...p,entries:rows};
}
function outcome(row,status,extra={}){return {kind:row.kind,id:row.id,source:row.source,status,...extra};}
function errorText(e){return String(e?.message||e).replace(/https?:\/\/\S+/g,'[URL omitted]').slice(0,400);}
async function runEntry(dir,store,row,ctx,{requestChat,check=()=>{}}={}){
  check();await A().assertQuiet(dir);
  let rebuilt;
  try{rebuilt=await A().confirm(dir,row,ctx.accountId);}
  catch(e){return outcome(row,'retained_legacy',{reason:errorText(e)});}
  const priorLedger=await store.useWorkspace(ctx.prefix,ctx.accountId,ctx.identity);
  if(row.kind==='resource'){
    const key=ctx.accountId+'|'+rebuilt.job.key;let prior=store.getSourceIndex(key);
    if(await currentRecord(dir,prior,ctx.prefix))return outcome(row,'already_v2',{target:prior.path,bytes:prior.bytes,sha256:prior.sha256});
    let source;
    try{source=await observed(dir,rebuilt.source,rebuilt.bytes,rebuilt.sha256);}catch(e){return outcome(row,'retained_legacy',{reason:errorText(e)});}
    if(source.status!=='verified'||rebuilt.pending&&!rebuilt.ready_to_commit)return outcome(row,'retained_legacy',{reason:'Legacy original '+source.status+' or incomplete.'});
    // A valid active v2 revision always wins. A missing/divergent v2 original
    // can be repaired only from the exact hash already recorded by v2.
    if(prior&&!prior.pending&&!equal(prior,rebuilt))return outcome(row,'retained_legacy',{reason:'Different v2 revision retained; provider refresh required.',target:prior.path});
    const reg=await store.registerContainers(A().specs({...rebuilt,project_name:row.project_name},null,ctx));
    const job={...rebuilt.job,path:A().target({...rebuilt,project_name:row.project_name},null,ctx,reg)};
    if(prior?.pending){
      const staged=prior.ready_to_commit&&equal(prior,rebuilt)&&prior.remote_fingerprint===V().sourceFingerprint(job);
      const verified=staged&&(await observed(dir,prior.path,rebuilt.bytes,rebuilt.sha256)).status==='verified';
      if(!verified){
        if(!await store.retryEmptyLegacyCopy(job,ctx.accountId))return outcome(row,'pending_review',{reason:'Unverified interrupted v2 transfer retained for Maintenance.',target:prior.path});
        prior=store.getSourceIndex(key);
      }
    }
    if(!prior&&await V().lookupFile(dir,job.path)&&!Object.values(store.index.sources||{}).some(r=>r.path===job.path))
      return outcome(row,'retained_legacy',{reason:'Unindexed destination retained; review before import.',target:job.path});
    const decision=await store.decideSource(job,ctx.accountId);
    if(decision.action!=='download'){
      const saved=store.getSourceIndex(key);
      if(await currentRecord(dir,saved,ctx.prefix))return outcome(row,'already_v2',{target:saved.path,bytes:saved.bytes,sha256:saved.sha256});
      return outcome(row,'retained_legacy',{reason:decision.reason||'Source preflight refused.',target:decision.path});
    }
    let target=null,reader=null;
    try{
      target=await store.beginSource(decision,job);
      reader=source.file.stream().getReader();let bytes=0;const digest=new (H().Sha256)();
      while(true){check();const part=await reader.read();if(part.done)break;
        const chunk=part.value;bytes+=chunk.byteLength;if(bytes>rebuilt.bytes)throw Error('Legacy original changed during copy.');
        digest.update(chunk);await target.stream.write(chunk);
      }
      const sha256=digest.hex();
      if(bytes!==rebuilt.bytes||sha256!==rebuilt.sha256)throw Error('Legacy original checksum changed during copy.');
      check();
      await store.stageSourceCommit(job,decision,sha256,bytes);await target.stream.close();
      await store.completeSource(job,decision,target,sha256,bytes);
      return outcome(row,'copied_original',{target:decision.path,bytes,sha256,network_original_requests:0});
    }catch(e){if(target)await store.abortSource(target);throw e;}
    finally{try{await reader?.cancel();}catch{}}
  }
  const prior=priorLedger.chats[row.id],item=row.item;
  if(row.action==='refresh_chat'){
    try{
      check();const chat=await requestChat(item);
      if(chat?.id!==row.id)throw Error('Provider conversation identity mismatch.');
      const first=A().freshChat(item,chat,ctx,prior?.exported),reg=await store.registerContainers(A().specs(rebuilt,first.item,ctx));
      const target=A().target(rebuilt,first.item,ctx,reg);
      if(prior?.updated_ms!=null&&(V().chatTimestamp(chat.updated)==null||V().chatTimestamp(chat.updated)<prior.updated_ms))
        return outcome(row,'newer_v2_preserved',{target:prior.path});
      if(prior&&prior.path===target&&prior.sha256===H().hex(enc(first.text))&&await currentRecord(dir,prior,ctx.prefix))
        return outcome(row,'already_v2',{target,bytes:prior.bytes,sha256:prior.sha256});
      const fresh=A().freshChat(item,chat,{...ctx,registry:reg});
      const result=await store.writeText(target,fresh.text,{kind:'chats',key:ctx.accountId+'|'+row.id,remoteChat:fresh.item});
      return outcome(row,result.status==='saved'?'refreshed_chat':result.status==='recovered'?'already_v2':'retained_legacy',
        {target:result.path,sha256:result.sha256||null,reason:result.reason||null,network_original_requests:0});
    }catch(e){
      if(![404,410].includes(e.httpStatus)&&!['CHAT_NOT_FOUND','CONVERSATION_NOT_FOUND'].includes(e.code))throw e;
      // Remote access failed for this conversation, not for the workspace:
      // fall back only to an independently verified historical copy.
    }
  }
  if(await currentRecord(dir,prior,ctx.prefix))return outcome(row,'already_v2',{target:prior.path,bytes:prior.bytes,sha256:prior.sha256});
  if(prior&&!equal(prior,rebuilt))return outcome(row,'retained_legacy',{reason:'Existing v2 revision differs; legacy cannot replace it.',target:prior.path});
  let source;
  try{source=await observed(dir,rebuilt.source,rebuilt.bytes,rebuilt.sha256);}catch(e){return outcome(row,'retained_legacy',{reason:errorText(e)});}
  if(source.status!=='verified'||row.ambiguous)return outcome(row,'retained_legacy',{reason:'Historical Markdown is not independently verified.'});
  const header=await V().readChatHeader(source.file),old=A().chatItem({...rebuilt,item:{...rebuilt.item,project:row.item?.project||''}},header,null);
  if(!old||source.file.size>12*1024*1024)return outcome(row,'retained_legacy',{reason:'Legacy Markdown identity/size unavailable.'});
  const text=await source.file.text();
  if(H().hex(enc(text))!==rebuilt.sha256)return outcome(row,'retained_legacy',{reason:'Legacy Markdown cannot round-trip as UTF-8.'});
  const reg=await store.registerContainers(A().specs(rebuilt,old,ctx)),target=A().target(rebuilt,old,ctx,reg);
  const result=await store.writeText(target,text,{kind:'chats',key:ctx.accountId+'|'+row.id,remoteChat:old});
  return outcome(row,result.status==='saved'?'copied_chat':result.status==='recovered'?'already_v2':'retained_legacy',
    {target:result.path,bytes:rebuilt.bytes,sha256:result.sha256||null,reason:result.reason||null,network_original_requests:0});
}
// Rebuild the local view of the verified v1 catalog. Provider metadata and
// its original enrollment cutoff are historical evidence, not a new scan.
// Archive receipts and local paths are derived exclusively from committed v2.
async function restoreLibrary(dir,store,plan,ctx){
  const account=ctx.accountId,prefix=ctx.prefix,path=V().storage.resourcePath(prefix,'library'),key=account+'|library:inventory';
  const existing=await fileAt(dir,path),indexed=store.index.metadata?.[key];
  if(existing&&indexed?.path===path&&existing.size===indexed.bytes&&await V().digestStream(existing)===indexed.sha256){
    let packet;try{packet=JSON.parse(await existing.text());}catch{return {status:'target_conflict'};}
    return A().validLibraryPacket(packet,account)?{status:'existing_v2_preserved',items:packet.catalog.items.length}:{status:'target_conflict'};
  }
  // A divergent/missing indexed v2 catalog may be a newer user archive.
  if(indexed)return {status:'target_conflict'};
  if(plan?.library&&plan.library.status!=='verified')return {status:existing?'target_conflict':plan.library.status};
  const source=await A().librarySnapshot(dir,account,plan?.source_prefixes||null);
  if(source.status!=='verified')return {status:existing?'target_conflict':source.status};
  if(plan?.library?.status==='verified'&&
     (plan.library.record?.path!==source.record.path||!equal(plan.library.record,source.record)))return {status:'legacy_changed'};
  const packet=source.packet,catalog=packet.catalog,I=root.ChatArchiveLibraryInventory,P=root.ChatArchiveLibraryPolicy;
  const records=new Map(),wanted=new Set(catalog.items.map(x=>x.file_id).filter(I.goodFile)),verifiedSources=[],checks=new Map();
  for(const [k,r] of Object.entries(store.index.sources||{})){
    if(!wanted.has(r?.file_id)||r.deleted_at||r.pending||!V().validPath(r.path)||!r.path.startsWith(prefix+'/'))continue;
    const project=r.project_id||null;
    if(k!==account+'|'+(project?project+':'+r.file_id:'library:'+r.file_id))continue;
    const row={...r,project_id:project};
    let ev=checks.get(r.path);
    if(!ev){ev=await observed(dir,r.path,r.bytes,r.sha256);checks.set(r.path,ev);}
    row.verified=ev.status==='verified';row.verification=ev.status;
    if(ev.status==='hash_mismatch')row.lastModified=ev.file.lastModified;
    const list=records.get(r.file_id)||[];list.push(row);records.set(r.file_id,list);
    if(project&&row.verified)verifiedSources.push({file_id:r.file_id,project_id:project,verified:true});
  }
  let archived=0,unverified=0;
  for(const item of catalog.items){
    const wasArchived=['saved','already_archived'].includes(item.archive?.status);
    delete item.archive;delete item.local_archive;
    const rows=records.get(item.file_id)||[],own=rows.find(r=>!r.project_id),best=own?.verified?own:rows.find(r=>r.verified);
    if(best){
      item.archive={id:item.id,file_id:item.file_id,name:item.name,status:'already_archived',local_path:best.path,
        bytes:best.bytes,sha256:best.sha256,reason:'Verified committed original in Vault v2.'};
      item.local_archive={state:'present',path:best.path};archived++;
    }else if(own||wasArchived){
      const state=own?.verification||'not_indexed';
      item.local_archive={state,...(own?{path:own.path}:{}),
        ...(state==='hash_mismatch'?{expected_sha256:own.sha256,observed_last_modified:own.lastModified}:{})};
      item.archive={id:item.id,file_id:item.file_id,name:item.name,status:'not_migrated',reason:'No verified v2 original.'};
      unverified++;
    }
  }
  P.decorate(catalog,catalog.project_references,verifiedSources);
  catalog.summary={...P.summarize(catalog.items),folders:catalog.folders.length,message_references:catalog.message_references.length};
  // Deterministic packet for a retry between payload and index commit; retain
  // the old captured_at and cutoff. No provider list/original calls are made.
  const next={schema:'cae.library-vault.v1',account_id:account,baseline_at:packet.baseline_at,
    saved_at:packet.saved_at||catalog.captured_at||packet.baseline_at,commit_id:'legacy-import-'+source.record.sha256,
    migration:{schema:'cae.library-import.v1',source_sha256:source.record.sha256},catalog};
  const text=JSON.stringify(next,null,2)+'\n';
  if(existing&&await V().digestStream(existing)!==H().hex(enc(text)))return {status:'target_conflict'};
  const written=await store.writeText(path,text,{kind:'metadata',key,recovery:true});
  if(!['saved','recovered','skipped'].includes(written.status)||written.status==='skipped'&&written.reason!=='Unchanged.')throw Error('Migrated Library catalog was not committed.');
  return {status:'imported',items:catalog.items.length,archived,unverified,baseline_at:packet.baseline_at,path,network_original_requests:0};
}
// Upgrade repair for a migration already accepted and completed by RC1-RC3.
// No fresh-v2 choice, unregistered workspace or existing v2 index is adopted.
async function recoverLibrary(dir,ctx,tabId){
  const O=root.ChatArchiveVaultOnboarding;
  if(!O||!Number.isInteger(tabId))return null;
  const d=await O.inspect(dir,ctx.accountId);
  if(d.state!=='completed'||d.session||d.prefix!==ctx.prefix)return null;
  const target=V().storage.resourcePath(ctx.prefix,'library');
  const index=await V().readIndex(dir,ctx.prefix,ctx.accountId);
  if(index.metadata?.[ctx.accountId+'|library:inventory'])return null;
  const existing=await V().readJson(dir,target);
  // Only retry our own deterministic packet if its payload was written
  // before the index commit. Never claim an arbitrary unindexed v2 catalog.
  if(existing&&existing.migration?.schema!=='cae.library-import.v1')return null;
  const source=await A().librarySnapshot(dir,ctx.accountId);
  if(source.status!=='verified')return null;
  const rpc=root.ChatArchiveJobTransport.legacy().connect(tabId);
  try{if(!root.ChatArchiveProviders.verified(await rpc.call('status',{force:true}),ctx.accountId))throw Error('Workspace changed before Library migration recovery.');}
  finally{rpc.close();}
  const release=await V().acquireLock(true);if(!release)return null;
  let guard;
  try{
    await A().assertQuiet(dir);
    guard=await V().acquireVaultGuard(dir,release,{workspaceId:ctx.accountId,operation:'library'});
    const state=await O.inspect(dir,ctx.accountId);
    if(state.state!=='completed'||state.session||state.prefix!==ctx.prefix)return null;
    const store=await V().openStore(dir,{requireGuard:true});await store.useWorkspace(ctx.prefix,ctx.accountId,ctx.identity);
    return await restoreLibrary(dir,store,{library:{status:'verified',record:source.record}},ctx);
  }finally{try{await guard?.();}finally{release();}}
}
async function restorePreferences(dir,plan,ctx){
  const target=V().storage.resourcePath(ctx.prefix,'preferences');
  if(await V().lookupFile(dir,target))return 'existing_v2_preserved';
  const safe=await A().preferences(dir,plan.settings,ctx.accountId);
  if(!safe)return 'defaults_preserved';
  await V().writeFile(dir,target,JSON.stringify(safe,null,2)+'\n',{requireGuard:true,accountId:ctx.accountId});
  return 'imported_preferences';
}
root.ChatArchiveVaultImport=Object.freeze({plan,accept,runEntry,restorePreferences,restoreLibrary,recoverLibrary});
})(globalThis);
