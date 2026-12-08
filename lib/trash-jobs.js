/* Durable, local-only user-authorized Trash jobs. No provider calls. */
(function(root){
'use strict';
const S=root.ChatArchiveManualStore,KEY='cae.trash-jobs.v1',ALARM='cae-trash-jobs-v1';
// Older accepted records had an implicit ChatGPT scope. Read them in
// place; never infer a provider from an opaque account ID.
const legacy=()=>root.ChatArchiveVault.storage.providerId,providerOf=j=>j.provider||legacy();
function writer(provider){const V=provider===legacy()?root.ChatArchiveVault:root.CAEProviderStorageProfiles?.[provider]?.writer();if(!V||V.storage.providerId!==provider)throw Error('Trash provider unavailable.');return V;}
const terminal=new Set(['complete','completed_with_warnings','cancelled','review_required']);
const active=j=>!terminal.has(j.status),now=()=>Date.now(),iso=()=>new Date().toISOString();
const err=(code,message)=>Object.assign(Error(message),{code});
let serial=Promise.resolve(),timer=null,running=false;
const reviews=new Map(),REVIEW_TTL=5*60*1000;
function exclusive(fn){const p=serial.catch(()=>{}).then(fn);serial=p.catch(()=>{});return p;}
async function load(){const v=(await chrome.storage.local.get(KEY))[KEY];if(!v)return [];if(v.schema!==KEY||!Array.isArray(v.jobs))throw Error('Unsupported Trash queue. No operation executed.');return v.jobs;}
const completedAt=j=>Date.parse(j.finished_at||j.created_at)||0;
function markFinished(j,jobs){if(!active(j)&&!j.finished_at){j.finished_at=iso();j.finish_order=1+jobs.reduce((n,x)=>Math.max(n,x.finish_order||0),0);}}
async function save(jobs){const keep=jobs.filter(active),finished=jobs.filter(j=>!active(j)).sort((a,b)=>completedAt(a)-completedAt(b)||(a.finish_order||0)-(b.finish_order||0)||String(a.created_at).localeCompare(String(b.created_at))).slice(-30);await chrome.storage.local.set({[KEY]:{schema:KEY,jobs:[...keep,...finished]}});if(root.CAECommonActivity){const groups=new Map();for(const j of finished){const k=JSON.stringify([providerOf(j),j.account]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(view(j));}for(const [k,rows]of groups){const [provider,account]=JSON.parse(k);await root.CAECommonActivity.record(provider,account,'trash',rows,'common').catch(()=>{});}}}
function view(j){return {id:j.id,provider:providerOf(j),accountId:j.account,prefix:j.prefix,epoch:j.epoch,status:j.status,action:j.action,total:j.items.length,done:j.results.length,saved:j.results.filter(r=>r.status==='saved'||r.status==='deleted'||r.status==='recovered').length,failed:j.results.filter(r=>r.status==='failed').length,skipped:j.results.filter(r=>r.status==='skipped').length,pendingItems:active(j)?j.items.slice(j.results.length).map(x=>({kind:x.kind,id:x.id})):[],message:j.message,lastCode:j.lastCode||null,nextAttempt:j.next_at,active:active(j),results:j.results.map(r=>({...r})),createdAt:j.created_at,finishedAt:j.finished_at||null,finishOrder:j.finish_order||null};}
async function inspect(account,provider=legacy()){if(!writer(provider).storage.validAccount(account))throw Error('Invalid Trash scope.');return (await load()).filter(j=>providerOf(j)===provider&&j.account===account).map(view);}
async function ready(){try{return (await load()).some(j=>active(j)&&(j.next_at||0)<=now());}catch{return false;}}
function wake(delay=250){if(timer)return;timer=setTimeout(()=>{timer=null;tick().catch(console.warn);},delay);}
async function alarm(jobs){if(jobs.some(active)){if(!await chrome.alarms.get(ALARM))await chrome.alarms.create(ALARM,{periodInMinutes:1});}else await chrome.alarms.clear(ALARM);}
function selection(V,items,account,prefix,action){
  if(!Array.isArray(items)||!items.length||items.length>200)throw Error('Select 1–200 Trash entries.');
  const ids=new Set();return items.map(x=>{
    const chat=x?.kind==='chat',id=x?.id,path=x?.path;
    if(action==='move_restored'||action==='move_local'){
     if(!chat||typeof id!=='string'||!/^[A-Za-z0-9_-]{3,150}$/.test(id)||!V.validPath(path)||!path.startsWith(prefix+'/')||path.startsWith(prefix+'/Deleted/')||!V.logicalChatPath(prefix,path)||!Number.isSafeInteger(x.bytes)||x.bytes<=0||!/^[a-f0-9]{64}$/i.test(x.sha256||'')||(action==='move_restored'?!Number.isFinite(Date.parse(x.restored_at||'')):x.restored_at!==null)||ids.has('chat|'+id))throw Error('Invalid reviewed restored-chat evidence.');
     ids.add('chat|'+id);return {kind:'chat',id,path,bytes:x.bytes,sha256:x.sha256,restored_at:x.restored_at};
    }
    if(!chat&&V.storage.localResourceTrash===false)throw Error('Local file Restore/Purge is not yet verified for this storage profile.');
    if(!chat&&x?.kind!=='file'||typeof id!=='string'||id.length>1000||chat&&!/^[A-Za-z0-9_-]{3,150}$/.test(id)||!chat&&!id.startsWith(account+'|')||
      !V.validPath(path)||!path.startsWith(prefix+'/Deleted/'+(chat?'Chats/':'Files/'))||!Number.isSafeInteger(x.bytes)||x.bytes<0||!(/^[a-f0-9]{64}$/i.test(x.sha256||''))||!Number.isFinite(Date.parse(x.deleted_at||'')))throw Error('Invalid reviewed Trash evidence.');
    if(ids.has(x.kind+'|'+id))throw Error('Duplicate Trash identity.');ids.add(x.kind+'|'+id);
    return {kind:x.kind,id,path,bytes:x.bytes,sha256:x.sha256,deleted_at:x.deleted_at};
  }).sort((a,b)=>(a.kind+'|'+a.id).localeCompare(b.kind+'|'+b.id));
}
const userMove=a=>a==='move_restored'||a==='move_local';
const matches=(r,x,action)=>!!r&&r.path===x.path&&r.bytes===x.bytes&&r.sha256===x.sha256&&(action==='move'?x.kind==='chat'&&!r.deleted_observed_at&&!r.local_restore_at&&!r.purge_pending:userMove(action)?x.kind==='chat'&&!r.deleted_observed_at&&!r.purge_pending&&(r.local_restore_at||null)===x.restored_at:(x.kind==='chat'?r.deleted_observed_at:r.deleted_at)===x.deleted_at);
async function binding(j,dir=null){
  const V=writer(providerOf(j));dir ||= await S.directory(j.id);if((await V.permissionState(dir)).state!=='granted')throw err('WAIT_PERMISSION','Grant write access to the original Vault.');
  const remembered=await V.restoreWorkspaceDirectory(j.account);
  if((j.review_bound&&!remembered)||(remembered&&!(await dir.isSameEntry(remembered))))throw err('BINDING_CHANGED','Workspace Vault changed; review and submit again.');
  const reg=await V.registeredWorkspace(dir,j.account);if(!reg||reg.prefix!==j.prefix)throw err('BINDING_CHANGED','Workspace registration changed; review again.');
  const manifest=await V.readJson(dir,root.CAEVaultLayout.workspaceManifest(reg.prefix));
  const ledger=await V.readJson(dir,V.workspaceIndexPath(reg.prefix));
  if(ledger?.schema!==V.storage.workspaceSchema||ledger.account_id!==j.account||typeof ledger.created_at!=='string'||!manifest?.created_at)throw err('BINDING_CHANGED','Workspace epoch could not be verified.');
  const epoch=JSON.stringify([manifest.created_at,ledger.created_at]);
  if(j.epoch&&j.epoch!==epoch)throw err('BINDING_CHANGED','Workspace epoch changed; review again.');
  return {dir,reg,ledger,epoch};
}
async function submit(o,{bind=false}={}){const result=await exclusive(async()=>{
  const provider=o?.provider||legacy(),V=writer(provider);
  if(!S.validId(o?.requestId)||!V.storage.validAccount(o.accountId)||!V.storage.validPrefix(o.prefix)||!['restore','purge','move_restored','move_local'].includes(o.action)||(o.action==='purge'||userMove(o.action))&&o.confirmed!==true||userMove(o.action)&&!bind)throw Error('Verified explicit Trash request required.');
  const items=selection(V,o.items,o.accountId,o.prefix,o.action),jobs=await load(),previous=jobs.find(j=>j.id===o.requestId);if(previous){if(providerOf(previous)!==provider||previous.account!==o.accountId||previous.prefix!==o.prefix||previous.action!==o.action||JSON.stringify(previous.items)!==JSON.stringify(items)||(bind&&previous.epoch!==o.epoch))throw Error('Trash request identity conflict.');return view(previous);}
  const j={id:o.requestId,provider,account:o.accountId,prefix:o.prefix,action:o.action,items,review_bound:bind,status:'queued',results:[],created_at:iso(),next_at:0,message:'Accepted; waiting for the Vault writer.'};
  const pinned=bind?await V.restoreWorkspaceDirectory(j.account):null;
  if(bind){const r=reviews.get(o.reviewId);if(!pinned||!r||r.expires<=now()||r.provider!==provider||r.account!==j.account||r.prefix!==j.prefix||r.mode!==(userMove(o.action)?o.action:'trash'))throw Error('Review the connected Vault first.');if(o.epoch!==r.epoch)throw Error('Trash review epoch changed.');if(!(await pinned.isSameEntry(r.dir)))throw Error('Reviewed Vault changed; review again.');if(items.some(x=>!r.items.has(JSON.stringify(x))))throw Error('Trash selection changed; review again.');}
  const {dir,epoch,ledger}=await binding(j,pinned);if(bind&&o.epoch!==epoch)throw Error('Trash review epoch changed.');j.epoch=epoch;
  const resources=await V.readIndex(dir,j.prefix,j.account);
  for(const x of items)if(!matches(x.kind==='chat'?ledger.chats[x.id]:resources.sources[x.id],x,j.action))throw Error('Trash selection changed; review again.');
  const dup=jobs.find(k=>active(k)&&providerOf(k)===provider&&k.account===j.account&&k.prefix===j.prefix&&k.epoch===epoch&&k.action===j.action&&JSON.stringify(k.items)===JSON.stringify(items));
  if(dup){if(!bind)await S.clearPayload(j.id);else reviews.delete(o.reviewId);return view(dup);}
  if(jobs.some(k=>active(k)&&providerOf(k)===provider&&k.account===j.account&&k.prefix===j.prefix&&k.epoch===epoch&&k.items.slice(k.results.length).some(y=>items.some(x=>x.kind===y.kind&&x.id===y.id))))throw Error('A selected item already has a pending Trash operation. Wait for it to finish and refresh.');
  if(jobs.filter(active).length>=20)throw Error('Trash queue is full.');
  if(bind)await S.bind(j.id,dir);jobs.push(j);await alarm(jobs);await save(jobs);if(bind)reviews.delete(o.reviewId);return view(j);
 });wake();return result;}
// Internal admission for independently observed deletion. Deliberately not
// exposed in submitFor or any runtime message. Pin the reviewed physical
// Vault and exact canonical bytes; the worker queue owns all local mutation.
async function enqueueObservedMove({provider,account,dir,id,record,at}){
 const result=await exclusive(async()=>{
  const V=writer(provider);if(!V.storage.validAccount(account)||!dir||!/^[A-Za-z0-9_-]{3,150}$/.test(id)||!Number.isFinite(at)||at>now()||now()-at>10*60000)throw Error('Invalid deletion observation.');
  const reg=await V.registeredWorkspace(dir,account);if(!reg)return null;
  const j={id:crypto.randomUUID(),provider,account,prefix:reg.prefix,review_bound:true,action:'move',items:[],status:'queued',results:[],created_at:iso(),next_at:0,message:'Observed provider deletion; awaiting local Trash transfer.'};
  const b=await binding(j,dir);j.epoch=b.epoch;
  const x={kind:'chat',id,path:record?.path,bytes:record?.bytes,sha256:record?.sha256,deleted_at:null,observed_at:new Date(at).toISOString()};
  if(!V.validPath(x.path)||!V.logicalChatPath(j.prefix,x.path)||x.path.startsWith(j.prefix+'/Deleted/')||!Number.isSafeInteger(x.bytes)||x.bytes<0||!/^[a-f0-9]{64}$/i.test(x.sha256||'')||!matches(b.ledger.chats[id],x,'move'))return null;
  j.items=[x];const jobs=await load(),dup=jobs.find(k=>active(k)&&providerOf(k)===provider&&k.account===account&&k.prefix===j.prefix&&k.epoch===j.epoch&&k.action==='move'&&k.items.some(y=>y.id===id&&y.sha256===x.sha256&&y.path===x.path));
  if(dup)return view(dup);if(jobs.some(k=>active(k)&&providerOf(k)===provider&&k.account===account&&k.prefix===j.prefix&&k.epoch===j.epoch&&k.items.slice(k.results.length).some(y=>y.kind==='chat'&&y.id===id)))return null;if(jobs.filter(active).length>=20)throw Error('Trash queue is full.');
  await S.bind(j.id,dir);try{jobs.push(j);await alarm(jobs);await save(jobs);}catch(e){await S.clearPayload(j.id);throw e;}return view(j);
 });if(result)wake();return result;
}
async function cancel(account,id,provider=legacy()){if(!writer(provider).storage.validAccount(account))throw Error('Invalid Trash scope.');return exclusive(async()=>{const jobs=await load(),j=jobs.find(x=>x.id===id&&x.account===account&&providerOf(x)===provider);if(!j||!active(j))return j?view(j):null;j.status='cancelled';j.message='Cancelled remaining items; completed changes are retained.';markFinished(j,jobs);await save(jobs);await S.clearPayload(j.id);await alarm(jobs);return view(j);});}
// A worker restart after commit but before queue acknowledgement must not
// reapply an old selection. Correlate the exact job-bound committed receipt.
async function completedReceipt(j,x,dir,rec){
  const V=writer(providerOf(j)),report=await V.inspectTransactions(dir,j.account);
  if(!report.complete)return false;
  const candidates=report.transactions.filter(t=>t.job_id===j.id&&t.phase==='committed'&&t.key===x.id);
  if(j.action==='purge')return !rec&&!await V.lookupFile(dir,x.path)&&candidates.some(t=>t.kind==='purge_'+x.kind&&t.path===x.path&&t.previous?.bytes===x.bytes&&t.previous?.sha256===x.sha256&&t.intended===null);
  if(j.action==='move'||userMove(j.action)){
   if(!rec?.deleted_observed_at||rec.deletion_evidence!==(userMove(j.action)?'user_confirmed':'provider_flag')||rec.deleted_observed_at!==(userMove(j.action)?j.created_at:x.observed_at)||rec.path!==j.prefix+'/Deleted/Chats/'+x.path.slice(j.prefix.length+1)||await V.lookupFile(dir,x.path))return false;
   const matched=candidates.some(t=>t.kind==='chat'&&t.previous_path===x.path&&t.path===rec.path&&t.intended?.bytes===rec.bytes&&t.intended?.sha256===rec.sha256);
   const loc=matched&&await V.lookupFile(dir,rec.path);return !!loc&&await V.matchesChatFile(loc.handle,rec);
  }
  if(!rec||rec.deleted_at||rec.deleted_observed_at||!rec.local_restore_at||!rec.path||await V.lookupFile(dir,x.path))return false;
  const matched=candidates.some(t=>t.kind===(x.kind==='chat'?'chat':'source')&&t.previous_path===x.path&&t.path===rec.path&&t.intended?.bytes===rec.bytes&&t.intended?.sha256===rec.sha256);
  const loc=matched&&await V.lookupFile(dir,rec.path);return !!loc&&await V.matchesChatFile(loc.handle,rec);
}
// A provider inventory can restore a resource before an accepted manual
// request runs. Only exact indexed destination bytes and absence of the
// reviewed Trash copy establish that the requested state already exists.
// Never attribute the other operation's write to this job.
async function alreadyRestoredFile(V,j,x,dir,rec){
 if(j.action!=='restore'||x.kind!=='file'||!rec||rec.pending||rec.purge_pending||rec.deleted_at||rec.original_path||rec.bytes!==x.bytes||rec.sha256!==x.sha256)return false;
 const prefix=j.prefix+'/Deleted/Files/';
 if(!x.path.startsWith(prefix)||rec.path!==j.prefix+'/'+x.path.slice(prefix.length)||await V.lookupFile(dir,x.path))return false;
 const loc=await V.lookupFile(dir,rec.path);return !!loc&&await V.matchesChatFile(loc.handle,rec);
}
async function tick(){if(running)return;running=true;
  try{await exclusive(async()=>{
    const jobs=await load(),j=jobs.find(k=>active(k)&&(k.next_at||0)<=now());if(!j){await alarm(jobs);return;}
    const x=j.items[j.results.length];let unlock,release,V;
    try{
      if(!x){j.status=j.results.some(r=>r.status==='failed')?'completed_with_warnings':'complete';j.message='Trash operation completed.';return;}
      V=writer(providerOf(j));if(x.kind==='file'&&V.storage.localResourceTrash===false)throw Error('Local file Restore/Purge is not yet verified for this storage profile.');const b=await binding(j);
      unlock=await V.acquireLock(true,{rootHandle:b.dir,workspaceId:j.account});if(!unlock)throw err('VAULT_BUSY','Waiting for the Vault writer.');
      release=await V.acquireVaultGuard(b.dir,unlock,{workspaceId:j.account,operation:j.action==='purge'?'trash_purge':j.action==='restore'?'trash_restore':'trash_move',jobId:j.id,source:'trash_queue',trigger:j.action==='move'?'controller':'manual',queued:j.items.length-j.results.length});
      await binding(j);const v=await V.openStore(b.dir,{requireGuard:true,guardToken:unlock}),ledger=await v.useWorkspace(j.prefix,j.account);
      const record=x.kind==='chat'?ledger.chats[x.id]:v.index.sources[x.id];
      j.status='running';j.message='Processing selected Trash items.';await save(jobs);
      if(!matches(record,x,j.action)){
        if(await completedReceipt(j,x,b.dir,record))j.results.push({id:x.id,kind:x.kind,status:'recovered'});
        else if(await alreadyRestoredFile(V,j,x,b.dir,record))j.results.push({id:x.id,kind:x.kind,status:'skipped',reason:'Already restored; original path, size and hash verified. No additional write.'});
        else j.results.push({id:x.id,kind:x.kind,status:'failed',code:'SELECTION_CHANGED',reason:'Selection changed; no action performed. Refresh Trash and check the current local copy.'});
      }else{
        await V.writerStage?.('task_begin',{task:'trash_'+j.action},unlock);
        const result=j.action==='move'||userMove(j.action)?await v.trashChat(x.id,record,{at:userMove(j.action)?j.created_at:x.observed_at,evidence:userMove(j.action)?'user_confirmed':'provider_flag'}):j.action==='purge'?await v.purgeTrash(x.kind,x.id,record):x.kind==='chat'?await v.restoreChat(x.id,record):await v.restoreSource(x.id,record);
        if(!['deleted','saved','recovered'].includes(result.status))throw err('TRASH_CONFLICT',result.reason||'Trash conflict; preserved.');
        j.results.push({id:x.id,kind:x.kind,status:result.status});
      }
      j.attempts=0;j.next_at=0;j.lastCode=null;j.status='queued';j.message='Processed '+j.results.length+' of '+j.items.length+'.';
      if(j.results.length===j.items.length){j.status=j.results.some(r=>r.status==='failed')?'completed_with_warnings':'complete';const skipped=j.results.filter(r=>r.status==='skipped').length;j.message='Finished '+j.results.length+' selected items.'+(skipped?' '+skipped+' already restored (verified).':'');}
    }catch(e){
      j.lastCode=typeof e.code==='string'&&/^[A-Z_]{2,64}$/.test(e.code)?e.code:null;
      const transient=['VAULT_BUSY','VAULT_STALE','VAULT_GUARD_RELEASE','VAULT_GUARD_UNAVAILABLE','VAULT_ONBOARDING','WAIT_PERMISSION'].includes(e.code)||['NotAllowedError','SecurityError','NotReadableError','InvalidStateError','NoModificationAllowedError','TimeoutError'].includes(e.name);
      if(e.code==='BINDING_CHANGED'){j.status='review_required';j.message=e.message;}
      else if(transient){j.attempts=(j.attempts||0)+1;j.status='waiting';j.next_at=now()+Math.min(60000,2000*2**Math.min(j.attempts,5));j.message=e.code==='WAIT_PERMISSION'?'Reconnect the original Vault.':e.code==='VAULT_BUSY'?'Waiting for the Vault writer.':'Vault unavailable; accepted job retained for retry.';}
      else{j.results.push({id:x?.id,kind:x?.kind,status:'failed',reason:String(e.message||'Operation failed.').slice(0,300)});j.status=j.results.length===j.items.length?'completed_with_warnings':'queued';j.message='Item not completed; see Trash and Writer Transactions.';j.next_at=0;}
      if(release)await V.writerStage?.('task_failed',{task:'trash_'+j.action,error:e},unlock);
    }finally{
      try{await release?.();}catch(e){j.message+=' Writer claim requires review.';}finally{await unlock?.();}
      // Persist completion before retiring the bound handle. If interrupted,
      // only the same reviewed receipt can establish completed work on retry.
      markFinished(j,jobs);await save(jobs);if(!active(j))await S.clearPayload(j.id);await alarm(jobs);
    }
  });}finally{running=false;if(await ready())wake(300);}
}
async function startup(){const jobs=await load();await alarm(jobs);if(jobs.some(active))wake();}
// Local review does not rely on provider inventory or a live tab. Exact
// indexed evidence and epoch are rechecked again before admission and commit.
async function review(provider,account,{restored=false,localId=null}={}){
 const V=writer(provider);if(!V.storage.validAccount(account))throw Error('Invalid Trash scope.');
 const dir=await V.restoreWorkspaceDirectory(account);if(!dir||(await V.permissionState(dir)).state!=='granted')throw err('WAIT_PERMISSION','Reconnect the original Vault.');
 const reg=await V.registeredWorkspace(dir,account);if(!reg)return {provider,accountId:account,prefix:null,epoch:null,items:[]};
 const b=await binding({provider,account,prefix:reg.prefix},dir),resources=await V.readIndex(dir,reg.prefix,account);
 const I=root.CAELocalTrashIndex,projected=I.project(V,V.storage,account,reg.prefix,b.ledger,resources),mode=restored?'move_restored':localId!==null?'move_local':'trash',items=restored?projected.restored:localId!==null?projected.local.filter(x=>x.id===localId&&!x.restored_at):projected.items,invalid=projected.invalid;
 for(const [id,r] of reviews)if(r.expires<=now())reviews.delete(id);
 while(reviews.size>=32)reviews.delete(reviews.keys().next().value);
 const reviewId=crypto.randomUUID();reviews.set(reviewId,{provider,account,prefix:reg.prefix,epoch:b.epoch,dir,mode,expires:now()+REVIEW_TTL,items:new Set(items.map(item=>JSON.stringify(mode==='trash'?I.evidence(item):I.restoredEvidence(item))))});
 return {provider,accountId:account,prefix:reg.prefix,epoch:b.epoch,reviewId,items,invalid};
}
root.ChatArchiveTrashJobs={KEY,ALARM,inspect,submit,submitFor:o=>submit({...o,accountId:o.account},{bind:true}),enqueueObservedMove,review,reviewRestored:(provider,account)=>review(provider,account,{restored:true}),reviewLocal:(provider,account,id)=>{if(typeof id!=='string'||!/^[A-Za-z0-9_-]{3,150}$/.test(id))throw Error('Invalid local chat identity.');return review(provider,account,{localId:id});},cancel,ready,wake,tick,startup};
})(globalThis);
