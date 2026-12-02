/* Migration-first onboarding. Read-only detection, local durable suspension,
 * explicit decisions stored in the scoped v2 archive. Never writes v1. */
(function(root){
'use strict';
const V=()=>root.ChatArchiveVault,S=()=>root.ChatArchiveManualStore,A=()=>root.ChatArchiveLegacyV1;
const key=a=>'cae.migration-session.v1.'+a,decisionPath=p=>p+'/.cae/onboarding.json';
const blocked=message=>Object.assign(Error(message),{code:'VAULT_ONBOARDING'});
const ready=s=>['new','v2','completed','fresh'].includes(s.state);
const get=async a=>(await chrome.storage.local.get(key(a)))[key(a)]||null;
const put=async s=>chrome.storage.local.set({[key(s.account)]:s});
let queue=Promise.resolve();
const serial=fn=>{const p=queue.catch(()=>{}).then(fn);queue=p.catch(()=>{});return p;};
function validSnapshot(x){
  return x?.schema==='cae.legacy-snapshot.v1'&&/^[a-f0-9]{64}$/.test(x.index)&&/^[a-f0-9]{64}$/.test(x.digest)&&Number.isSafeInteger(x.entries)&&x.entries>=0;
}
async function detect(dir,account){
  if(!dir||!V().storage.validAccount(account))return {state:'unknown',reason:'Verify workspace and Vault first.'};
  try{
    const reg=await V().registeredWorkspace(dir,account);
    if(reg){
      const d=await V().readJson(dir,decisionPath(reg.prefix));
      if(d){
        if(d.schema!=='cae.vault-onboarding.v1'||d.account_id!==account||d.prefix!==reg.prefix||!['fresh','completed'].includes(d.decision))
          throw Error('Invalid Vault onboarding decision.');
        return {state:d.decision,prefix:reg.prefix,snapshot:validSnapshot(d.source_snapshot)?d.source_snapshot:null,lastChanged:d.retained_changed===true};
      }
      // RC1/RC2 installations have receipts but no onboarding marker.
      try{
        const {dir:h}=await V().parentDirectory(dir,reg.prefix+'/.cae/migrations/placeholder',false);
        for await(const [name,entry] of h.entries()){
          if(entry.kind!=='file'||!/^[-a-f0-9]{36}\.json$/i.test(name))continue;
          const r=await V().readJson(dir,reg.prefix+'/.cae/migrations/'+name);
          if(r?.schema==='cae.legacy-import-report.v1'&&r.account_id===account&&r.target_prefix===reg.prefix&&
             r.job_id+'.json'===name&&r.complete===true&&Number.isSafeInteger(r.total)&&r.total>0&&r.processed===r.total)
            return {state:'completed',prefix:reg.prefix,snapshot:validSnapshot(r.source_snapshot)?r.source_snapshot:null};
        }
      }catch(e){if(e?.name!=='NotFoundError')throw e;}
    }
    const legacy=await A().probe(dir,account);
    return {state:legacy?(reg?'mixed':'legacy'):(reg?'v2':'new'),prefix:reg?.prefix||null};
  }catch(e){return {state:'unknown',reason:String(e.message||e)};}
}
async function inspect(dir,account,{compareIndex=false}={}){
  const d=await detect(dir,account),s=await get(account);
  // A completed/fresh decision authorizes ordinary v2 writes, but it does not
  // prove that v1 payload directories still exist. Keep that fact independent.
  let legacy_state=['legacy','mixed'].includes(d.state)?'present':d.state==='unknown'?'unknown':'absent';
  if(['completed','fresh'].includes(d.state)){
    const observation=compareIndex&&d.snapshot?{}:null;
    try{
      legacy_state=await A().probe(dir,account,observation)?'present':'absent';
      if(observation&&legacy_state==='present')d.indexChanged=observation.index!==d.snapshot.index;
    }
    catch{legacy_state='unknown';}
  }
  if(s){
    try{await V().verifySameDirectory(await S().directory(s.id),dir);}
    catch(e){return {state:'unknown',legacy_state:'unknown',reason:e.message,session:true};}
    return {...d,legacy_state,session:true,phase:s.phase,jobId:s.jobId||null,canRestore:ready(d)&&!s.jobId};
  }
  return {...d,legacy_state,session:false};
}
// Pure policy shared by Settings, the Tools card and regression fixtures.
function uiPolicy(o){
  const present=o?.legacy_state==='present',session=!!o?.session,decision=present&&['legacy','mixed'].includes(o.state);
  return {tools:present||session,review:present,offer:decision&&!session,
    prompt:!!o&&(decision||session||o.state==='unknown')};
}
async function assertAllowed(dir,account){
  if(await get(account))throw blocked('Vault migration is being prepared or resumed; ordinary writes are paused.');
  const d=await detect(dir,account);
  if(!ready(d))throw blocked(d.reason||'Legacy archive detected. Review or explicitly choose a fresh v2 archive in Settings.');
}
async function scope(o){
  if(!V().storage.validAccount(o?.accountId)||!Number.isInteger(o.tabId))throw blocked('Verified workspace required.');
  const rpc=root.ChatArchiveJobTransport.legacy().connect(o.tabId);
  try{if(!root.ChatArchiveProviders.verified(await rpc.call('status',{force:true}),o.accountId))throw blocked('Workspace changed.');}
  finally{rpc.close();}
  const dir=await V().restoreWorkspaceDirectory(o.accountId);
  if(!dir||!await V().hasPermission(dir,false))throw blocked('Reconnect the original Vault first.');
  return dir;
}
async function beginInner(o,dir){
  const account=o.accountId;let s=await get(account);
  if(await root.ChatArchiveManualJobs.hasActive())throw blocked('Finish or stop the accepted manual export first.');
  if(s){
    await V().verifySameDirectory(await S().directory(s.id),dir);
    if(s.jobId){const j=await S().get(s.jobId);if(j&&!['completed','completed_with_warnings','cancelled','failed'].includes(j.status))throw blocked('Resume the accepted migration instead.');}
    s.jobId=null;s.phase='preparing';
  }else{
    s={schema:'cae.migration-session.v1',id:crypto.randomUUID(),account,jobId:null,phase:'preparing'};
    await S().bind(s.id,dir);
  }
  // Persist the session BEFORE changing either controller. A worker restart
  // cannot lose the intent or replace the original enabled flags.
  await put(s);
  await root.ChatArchiveSync.suspendMigration(account,s.id);
  await root.ChatArchiveLibraryJobs.suspendMigration(account,s.id,dir);
  if(await root.ChatArchiveManualJobs.hasActive())throw blocked('A manual job was accepted during preparation; stop it before reviewing.');
  const lock=await V().acquireLock();await lock();
  await A().assertQuiet(dir);
  s.phase='review';await put(s);return s;
}
async function begin(o){return serial(async()=>{
  const dir=await scope(o);
  if(!await A().probe(dir,o.accountId))throw blocked('No verified legacy archive exists for this workspace.');
  await beginInner(o,dir);return inspect(dir,o.accountId);
});}
async function attach(dir,account,jobId){
  const s=await get(account);if(!s)return; // previously accepted RC2 jobs
  await V().verifySameDirectory(await S().directory(s.id),dir);
  if(s.phase!=='review')throw blocked('Prepare the migration before accepting it.');
  s.jobId=jobId;s.phase='importing';await put(s);
}
async function mark(dir,account,prefix,decision,snapshot=null){
  await V().writeFile(dir,decisionPath(prefix),JSON.stringify({schema:'cae.vault-onboarding.v1',account_id:account,prefix,decision,...(validSnapshot(snapshot)?{source_snapshot:snapshot}:{}),at:new Date().toISOString()},null,2)+'\n',{requireGuard:true,accountId:account});
}
// Save an explicit first observation, or the result against the existing baseline.
async function recordSnapshot(dir,account,expectedPrefix,snapshot,expectedDigest=null){
  if(!validSnapshot(snapshot))throw blocked('Incomplete legacy comparison.');
  const release=await V().acquireLock();let guard;
  try{
    guard=await V().acquireVaultGuard(dir,release,{workspaceId:account,operation:'preferences'});
    const d=await detect(dir,account);
    if(d.state!=='completed'||d.prefix!==expectedPrefix||await get(account))throw blocked('Migration state changed. Check again.');
    if(expectedDigest&&d.snapshot?.digest!==expectedDigest)throw blocked('The comparison point changed. Check again.');
    const changed=!!d.snapshot&&d.snapshot.digest!==snapshot.digest;
    if(d.snapshot&&!!d.lastChanged===changed)return d.snapshot;
    const path=decisionPath(d.prefix),previous=await V().readJson(dir,path);
    const marker=previous||{schema:'cae.vault-onboarding.v1',account_id:account,prefix:d.prefix,decision:'completed'};
    const baseline=d.snapshot||snapshot,now=new Date().toISOString();
    await V().writeFile(dir,path,JSON.stringify({...marker,source_snapshot:baseline,retained_changed:changed,
      last_compared_at:now,...(d.snapshot?{}:{first_observed_at:now})},null,2)+'\n',{requireGuard:true,accountId:account});
    return baseline;
  }finally{try{await guard?.();}finally{await release();}}
}
async function restoreInner(s,dir){
  await V().verifySameDirectory(await S().directory(s.id),dir);
  const d=await detect(dir,s.account);
  if(!ready(d))throw blocked('Migration has not completed; ordinary writes remain paused.');
  await A().assertQuiet(dir);
  if((await V().inspectWriterClaims(dir)).some(x=>!x.workspaceId||x.workspaceId===s.account))
    throw blocked('A writer claim still exists; review it before restoring monitoring.');
  s.phase='restoring';await put(s);
  await root.ChatArchiveSync.restoreMigration(s.account,s.id);
  await root.ChatArchiveLibraryJobs.restoreMigration(s.account,s.id);
  await chrome.storage.local.remove(key(s.account));
  await S().remove(s.id);
  root.ChatArchiveSync.wake(500);
  return inspect(dir,s.account);
}
async function recoverOne(account){
  const s=await get(account);if(!s)return null;
  let completed=false;
  if(s.jobId){
    const j=await S().get(s.jobId);
    completed=!!j&&['completed','completed_with_warnings'].includes(j.status);
    if(!completed)return null;
  }else if(!['fresh','restoring'].includes(s.phase))return null;
  const dir=await V().restoreWorkspaceDirectory(account);
  if(!dir||!await V().hasPermission(dir,false))return null;
  return restoreInner(s,dir);
}
async function recover(account){return serial(async()=>{
  if(account)return recoverOne(account);
  const all=await chrome.storage.local.get(null);
  for(const [k,s] of Object.entries(all))if(k.startsWith('cae.migration-session.v1.')&&s?.account)
    await recoverOne(s.account).catch(e=>console.warn('Migration monitoring remains paused:',e.message));
});}
// Restore the suspension before the controllers re-arm their alarms after an
// MV3 restart. Preparation may have stopped between the two controller saves.
async function startup(){return serial(async()=>{
  const all=await chrome.storage.local.get(null);
  for(const [k,s] of Object.entries(all)){
    if(!k.startsWith('cae.migration-session.v1.')||!s?.account)continue;
    try{
      const restored=await recoverOne(s.account);
      if(restored)continue;
      await root.ChatArchiveSync.suspendMigration(s.account,s.id);
      const dir=await S().directory(s.id);
      if(dir)await root.ChatArchiveLibraryJobs.suspendMigration(s.account,s.id,dir);
    }catch(e){console.warn('Migration suspension recovery requires attention:',e.message);}
  }
});}
async function cancel(o){return serial(async()=>{
  const dir=await scope(o),s=await get(o.accountId);
  if(!s)return inspect(dir,o.accountId);
  if(await root.ChatArchiveManualJobs.hasActive())throw blocked('Stop or finish the accepted migration first.');
  return restoreInner(s,dir);
});}
async function fresh(o){return serial(async()=>{
  const dir=await scope(o),account=o.accountId,d=await detect(dir,account);
  if(d.state==='unknown')throw blocked(d.reason||'Archive ownership is uncertain.');
  if(!['legacy','mixed'].includes(d.state))throw blocked('A legacy archive was not detected.');
  if(o.confirm!==true)throw blocked('Explicit confirmation required.');
  const s=await beginInner(o,dir);
  s.phase='fresh';await put(s);
  const release=await V().acquireLock();let guard;
  try{
    await A().assertQuiet(dir);
    guard=await V().acquireVaultGuard(dir,release,{workspaceId:account,operation:'legacy_import'});
    const prefix=await V().resolveWorkspacePrefix(dir,root.ChatArchivePaths.createLayout(o.display).prefix,account,o.identity);
    const store=await V().openStore(dir,{requireGuard:true});await store.useWorkspace(prefix,account,o.identity);
    await mark(dir,account,prefix,'fresh');
  }finally{try{await guard?.();}finally{release();}}
  return restoreInner(s,dir);
});}
root.ChatArchiveVaultOnboarding=Object.freeze({detect,inspect,uiPolicy,recordSnapshot,assertAllowed,begin,attach,mark,recover,startup,cancel,fresh,key});
})(globalThis);
