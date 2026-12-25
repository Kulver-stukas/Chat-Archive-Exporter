/* Common Writer Coordinator, extracted from the v2 writer in rev.10.2.
 * Scoped local locks and shared compatibility barrier; v2 claims and
 * explicit recovery remain. Storage verifies root identity and owns indexes. */
(function(root){'use strict';
  const UUID='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
  const validUUID=x=>typeof x==='string'&&new RegExp('^'+UUID+'$').test(x);
  const DB_NAME = 'cae-vault-handles';
  const DB_STORE = 'settings';
  // Read-only browser APIs can fail to settle (observed in Edge).
  // Do not apply these deadlines to archive file writes or user permission dialogs.
  function deadline(promise,ms,label='Browser operation') {
    let timer;
    return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Object.assign(Error(label+' timed out.'),{name:'TimeoutError',code:'TIMEOUT'})),ms);
    })]).finally(()=>clearTimeout(timer));
  }
  function openDB() {
    if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable.'));
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE); };
      let abandoned=false;
      const timer=setTimeout(()=>{abandoned=true;reject(Object.assign(Error('Vault IndexedDB open timed out.'),{name:'TimeoutError',code:'TIMEOUT'}));},5000);
      req.onblocked=()=>{clearTimeout(timer);abandoned=true;reject(Object.assign(new Error('Vault directory database is blocked. Close obsolete extension pages and retry.'),{name:'BlockedError',code:'IDB_BLOCKED'}));};
      req.onsuccess = () => {clearTimeout(timer);if(abandoned){req.result.close();return;}req.result.onversionchange=()=>req.result.close();resolve(req.result);};
      req.onerror = () => {clearTimeout(timer);reject(req.error || new Error('Could not open Vault directory settings.'));};
    });
  }
  async function transact(mode, work) {
    const db = await openDB();
    try {
      const pending=new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, mode);
        let value;
        const req = work(tx.objectStore(DB_STORE));
        req.onsuccess = () => { value = req.result; };
        req.onerror = () => reject(req.error || new Error('Vault directory settings read/write failed.'));
        tx.oncomplete = () => resolve(value);
        tx.onerror = () => reject(tx.error || new Error('Vault directory settings transaction failed.'));
        tx.onabort = () => reject(tx.error || new Error('Vault directory settings transaction aborted.'));
      });
      return await (mode==='readonly'?deadline(pending,5000,'Vault IndexedDB read'):pending);
    } finally { db.close(); }
  }
  // Browser-local root identity, using native directory handles, not names.
  // Existing settings DB; no change to the disk layout or Vault schema.
  const ROOT_IDS='cae.vault-root-identities.v1';
  async function rootIdentity(dir){
    if(!dir||typeof dir.isSameEntry!=='function'||typeof indexedDB==='undefined'||!root.navigator?.locks)return null;
    try{return await root.navigator.locks.request('cae-vault-root-identities',{mode:'exclusive'},async()=>{
      const saved=await transact('readonly',s=>s.get(ROOT_IDS)),rows=saved===undefined||saved===null?[]:saved;
      if(!Array.isArray(rows)||rows.length>256||rows.some(r=>!r||!validUUID(r.key)||typeof r.handle?.isSameEntry!=='function')||new Set(rows.map(r=>r.key)).size!==rows.length)return null;
      let key=null;const until=Date.now()+5000;
      for(const row of rows){const remaining=until-Date.now();if(remaining<=0)return null;const same=await deadline(dir.isSameEntry(row.handle),remaining,'Vault root identity');if(typeof same!=='boolean')return null;if(same){if(key!==null)return null;key=row.key;}}
      if(key)return key;
      if(rows.length>=256)return null;
      key=root.crypto.randomUUID();if(!validUUID(key))return null;
      await transact('readwrite',s=>s.put([...rows,{key,handle:dir}],ROOT_IDS));
      return key;
    });}catch{return null;} // conservative global exclusive fallback
  }
 function create({storage,registrationClaimDir,parentDirectory,isMissing,deadline,assertAllowed,localAccountKey,rootIdentity=async()=>null}){
  if(!storage||typeof registrationClaimDir!=='string'||![parentDirectory,isMissing,deadline,assertAllowed,localAccountKey].every(x=>typeof x==='function'))throw Error('Writer Coordinator dependencies required.');
  const states=new Map(),owners=new WeakMap(),scopedTraces=new WeakSet();
  const GLOBAL='cae-vault-writer',ROOT='cae-vault-root:',WORKSPACE='cae-vault-workspace:',REGISTRY='cae-vault-registry:';
  // Old exclusive callers and new shared admissions intersect at GLOBAL.
  function hold(name,mode,ifAvailable){
    if(!root.navigator?.locks)throw Error('Web Locks unavailable; concurrent Vault writes are unsafe.');
    let finish;const held=new Promise(resolve=>{finish=resolve;});
    return new Promise((resolve,reject)=>{
      let request;request=root.navigator.locks.request(name,{mode,ifAvailable},async lock=>{
        if(!lock){resolve(null);return;}
        resolve(async()=>{finish();await request;});await held;
      });request.catch(reject);
    });
  }
  async function acquireLock(ifAvailable=false,scope=null){
    if(scope)scope=Object.freeze({...scope});
    if(scope&&(!scope.rootHandle||scope.maintenance===true&&scope.workspaceId!=null||scope.maintenance!==true&&!storage.validAccount(scope.workspaceId)))
      throw guardError('VAULT_GUARD_UNAVAILABLE','A verified root and workspace are required for scoped admission.');
    const key=scope?await rootIdentity(scope.rootHandle):null;
    if(key!==null&&!validUUID(key))throw guardError('VAULT_GUARD_UNAVAILABLE','Invalid local root identity.');
    const releases=[];let state=null;
    async function take(name,mode){const release=await hold(name,mode,ifAvailable);if(!release)return false;releases.push(release);return true;}
    async function drain(){let error;while(releases.length)try{await releases.pop()();}catch(e){error ||= e;}if(error)throw error;}
    try{
      if(!await take(GLOBAL,key?'shared':'exclusive'))return null;
      if(key){
        if(!await take(ROOT+key,scope.maintenance===true?'exclusive':'shared'))return null;
        if(scope.maintenance!==true&&!await take(WORKSPACE+JSON.stringify([key,storage.providerId,scope.workspaceId]),'exclusive'))return null;
      }
      const entry={active:true,shared:false,scope:scope?Object.freeze({...scope}):null,rootKey:key,guard:null};
      entry.token=async()=>{if(entry.active){entry.active=false;states.delete(entry.token);entry.draining=drain();}await entry.draining;};
      state=entry;states.set(entry.token,entry);return entry.token;
    }finally{if(!state)await drain();}
  }
  function currentGuard(token){
    if(token!==undefined&&token!==null){const state=states.get(token);return state?.active&&state.shared?state.guard:null;}
    // Only legacy unscoped exclusive callers may use implicit lookup.
    for(const state of states.values())if(state.active&&!state.scope&&state.shared)return state.guard;
    return null;
  }
  function requireWriter(token,rootHandle,workspaceId,maintenance=false){
    const state=states.get(token),scope=state?.scope;
    if(!state?.active||state.shared||scope&&(scope.rootHandle!==rootHandle||!!scope.maintenance!==maintenance||!maintenance&&scope.workspaceId!==workspaceId))
      throw guardError('VAULT_GUARD_UNAVAILABLE','The local writer token does not authorize this root and workspace.');
    return state;
  }
  // Keep the legacy directory/name prefix so rev.8 still detects new claims.
  // Identity in the filename is available even if the browser stops before
  // metadata is written. Never steal another installation's claim by age.
  const CLAIM_DIR=storage.claimDir,INSTALL_KEY='cae.vault-installation-id.v1';
  const newClaim=new RegExp('^writer-('+UUID+')-('+UUID+')\\.lock$');
  const anyClaim=/^writer-.*\.lock$/i;
  const safeClaim=/^writer-[a-zA-Z0-9_-]{1,180}\.lock$/;
  const guardError=(code,message)=>Object.assign(Error(message),{code});
  const TRACE_SETTING='cae.writer-diagnostics.enabled.v1',TRACE_PREFIX='cae.writer-diagnostics.v1.';
  const traceWord=x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,100}$/.test(x)?x:null;
  const TRACE_SOURCES={background_update:'lib/sync.js:runWorkspace',enable_monitoring:'lib/sync.js:enable',pause_monitoring:'lib/sync.js:pause',manual_export:'lib/manual-jobs.js:tick',legacy_import:'lib/manual-jobs.js:tick',library:'lib/library-vault.js:withVault',preferences:'lib/portable-preferences.js',activity_receipt:'lib/workspace-activity.js'};
  const traceGeneration=root.crypto?.randomUUID?.()||null;
  function traceKey(account){return TRACE_PREFIX+localAccountKey(account);}
  async function traceEnabled(){try{return (await deadline(root.chrome.storage.local.get(TRACE_SETTING),1500,'Writer diagnostics setting'))[TRACE_SETTING]===true;}catch{return false;}}
  async function traceStart(account,op,details,localScope){
    if(!storage.validAccount(account)||!await traceEnabled())return null;
    const trigger=['alarm','foreground','manual','recovery','controller'].includes(details.trigger)?details.trigger:'controller';
    const source=details.source==='trash_queue'?'lib/trash-jobs.js:tick':details.source==='provider_monitor'?'lib/background-monitor.js:tick':details.source==='workspace_snapshot'?'lib/workspace-snapshot.js:tick':details.source==='catalog_jobs'?'lib/catalog-jobs.js:tick':TRACE_SOURCES[details.operation]||'lib/vault.js:acquireVaultGuard';
    return {account,operation_id:op,generation:traceGeneration,source,trigger,local_scope:localScope,operation:traceWord(details.operation)||'unknown',job_id:traceWord(details.jobId),queued:Number.isSafeInteger(details.queued)?details.queued:null,created_at:new Date().toISOString(),events:[]};
  }
  async function traceEvent(trace,stage,extra={}){
    if(!trace)return;
    if(scopedTraces.has(trace))return root.navigator.locks.request('cae-writer-trace:'+traceKey(trace.account),{mode:'exclusive'},()=>appendTrace(trace,stage,extra)).catch(()=>{});
    return appendTrace(trace,stage,extra);
  }
  async function appendTrace(trace,stage,extra={}){
    const e={at:new Date().toISOString(),stage:traceWord(stage)||'unknown',task:traceWord(extra.task),transaction_id:validUUID(extra.transactionId)?extra.transactionId:null,kind:traceWord(extra.kind),phase:traceWord(extra.phase),error_name:traceWord(extra.error?.name),error_code:traceWord(extra.error?.code),attempt:Number.isSafeInteger(extra.attempt)?extra.attempt:null};
    trace.events=[...trace.events,e].slice(-32);trace.last_progress=e.at;
    try{
      const key=traceKey(trace.account),local=root.chrome.storage.local;
      const data=await deadline(local.get(key),1500,'Read writer trace');
      const prior=Array.isArray(data[key])?data[key].filter(x=>x.operation_id!==trace.operation_id):[];
      // Keep acquired/unreleased evidence ahead of repetitive blocked attempts.
      const unresolved=x=>x.events?.some(e=>e.stage==='acquired'||e.stage==='empty_claim_created')&&!x.events?.some(e=>e.stage==='released');
      const pinned=prior.filter(unresolved).slice(-16),recent=prior.filter(x=>!pinned.includes(x)).slice(-(47-pinned.length));
      const rows=[...pinned,...recent];const {account,...row}=trace;rows.push(row);
      await deadline(local.set({[key]:rows}),1500,'Save writer trace');
    }catch{/* Diagnostic storage is not a prerequisite for archival. */}
  }
  async function writerStage(stage,extra={},token){await traceEvent(currentGuard(token)?.trace,stage,extra);}
  async function writerDiagnostics(rootHandle,account){
    if(!storage.validAccount(account))throw Error('Verified workspace required.');
    const rows=await inspectWriterClaims(rootHandle),key=traceKey(account);
    let history=[],history_available=true;
    try{const saved=(await deadline(root.chrome.storage.local.get(key),3000,'Read writer diagnostics'))[key];history=Array.isArray(saved)?saved.slice(-48):[];}catch{history_available=false;}
    const sourceNames=new Set([...Object.values(TRACE_SOURCES),'lib/trash-jobs.js:tick','lib/background-monitor.js:tick','lib/workspace-snapshot.js:tick','lib/catalog-jobs.js:tick','lib/vault.js:acquireVaultGuard']);
    const safeDate=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
    const operationFor=x=>{const task=x?.events?.find(e=>/^trash_(?:move|move_local|move_restored|restore|purge)$/.test(e.task||''))?.task;if(x?.source==='lib/trash-jobs.js:tick'&&x.operation==='manual_export'&&task)return task==='trash_purge'||task==='trash_restore'?task:'trash_move';return traceWord(x?.operation);};
    const project=x=>({operation_id:validUUID(x?.operation_id)?x.operation_id:null,generation:validUUID(x?.generation)?x.generation:null,local_scope:['workspace','compatibility'].includes(x?.local_scope)?x.local_scope:null,source:sourceNames.has(x?.source)?x.source:null,trigger:traceWord(x?.trigger),operation:operationFor(x),job_id:traceWord(x?.job_id),queued:Number.isSafeInteger(x?.queued)?x.queued:null,created_at:safeDate(x?.created_at),last_progress:safeDate(x?.last_progress),events:(Array.isArray(x?.events)?x.events:[]).slice(-32).map(e=>({at:safeDate(e.at),stage:traceWord(e.stage),task:traceWord(e.task),transaction_id:validUUID(e.transaction_id)?e.transaction_id:null,kind:traceWord(e.kind),phase:traceWord(e.phase),error_name:traceWord(e.error_name),error_code:traceWord(e.error_code),attempt:Number.isSafeInteger(e.attempt)?e.attempt:null}))});
    const claims=rows.map(r=>{let m=null;try{m=JSON.parse(r.raw);}catch{}const op=newClaim.exec(r.name)?.[2]||null;
      const current=r.workspaceId===account||!r.workspaceId&&r.bucket===account;
      const parts=newClaim.exec(r.name),verified=!!(parts&&m?.schema==='cae.write-operation.v1'&&m.installation_id===parts[1]&&m.operation_id===parts[2]&&r.workspaceId===r.bucket);
      return {...writerClaimSummary([r],account)[0],operation_id:current?op:null,claim_status:r.size===0?'empty':verified?'json':'unverified',provenance:current&&verified&&m.diagnostics?project({...m.diagnostics,operation_id:op}):null};});
    return {schema:'cae.writer-diagnostics.v1',provider:storage.providerId,exported_at:new Date().toISOString(),enabled:await traceEnabled(),history_available,claims,history:history.map(project),note:'Evidence only. Missing trace or age never proves abandonment. No archive contents, raw exceptions or authentication data.'};
  }
  async function installationId(create=false,scoped=false){
    if(create&&scoped)return root.navigator.locks.request('cae-vault-installation-identity',{mode:'exclusive'},()=>installationId(true,false));
    const storage=root.chrome?.storage?.local;
    if(!storage||typeof root.crypto?.randomUUID!=='function')throw guardError('VAULT_GUARD_UNAVAILABLE','Local writer identity unavailable.');
    const saved=(await storage.get(INSTALL_KEY))[INSTALL_KEY];
    if(validUUID(saved))return saved;
    if(!create)return null;
    // Creation is only called under the existing exclusive Web Lock.
    const id=root.crypto.randomUUID();if(!validUUID(id))throw guardError('VAULT_GUARD_UNAVAILABLE','Invalid writer identity.');
    await storage.set({[INSTALL_KEY]:id});
    if((await storage.get(INSTALL_KEY))[INSTALL_KEY]!==id)throw guardError('VAULT_GUARD_UNAVAILABLE','Writer identity could not be persisted.');
    return id;
  }
  function claimOwner(name,id){const m=newClaim.exec(name);return !m?'legacy':m[1]===id?'own':'foreign';}
  async function claimDirectory(rootHandle,create=false,bucket){
    try{return (await parentDirectory(rootHandle,(bucket==='$registration'?registrationClaimDir:CLAIM_DIR)+(bucket?'/'+bucket:'')+'/placeholder',create)).dir;}
    catch(e){if(!create&&isMissing(e))return null;throw e;}
  }
  async function claimNames(dir){
    if(typeof dir?.entries!=='function')throw guardError('VAULT_GUARD_UNAVAILABLE','Shared Vault writer guard unavailable.');
    const names=[];
    for await(const [name,handle] of dir.entries())if(anyClaim.test(name)){
      if(names.length>=256)throw guardError('VAULT_GUARD_UNAVAILABLE','Too many writer claims; review the Vault manually.');
      names.push({name,handle});
    }
    return names;
  }
  async function removeClaim(dir,name){try{await dir.removeEntry(name);}catch(e){if(!isMissing(e))throw e;}}
  // Trusted browser-session evidence survives worker termination, not browser
  // restart, extension reload or disk-profile cloning. No age-based takeover.
  // Only scoped Web Lock holders may publish or reconcile these receipts.
  const RECOVERY_PREFIX='cae.writer-recovery.v1.';
  function recoveryKey(state,account){return state.rootKey&&RECOVERY_PREFIX+state.rootKey+'.'+storage.providerId+'.'+account;}
  function recoveryStore(){const api=root.chrome?.storage?.session;return api&&typeof api.get==='function'&&typeof api.set==='function'&&typeof api.remove==='function'?api:null;}
  async function readRecovery(key){const api=recoveryStore();return key&&api?(await api.get(key))[key]??null:null;}
  // chrome.storage.session stores dictionaries; its round trip does not
  // guarantee JS property insertion order. Receipts have only scalar fields.
  // Require the exact field set and scalar values, including raw claim bytes.
  // Never weaken the physical claim comparison or accept a missing receipt.
  function sameRecoveryReceipt(actual,expected){
    if(!actual||typeof actual!=='object'||Array.isArray(actual))return false;
    const keys=Object.keys(expected);
    return Object.keys(actual).length===keys.length&&keys.every(k=>Object.hasOwn(actual,k)&&Object.is(actual[k],expected[k]));
  }
  async function persistRecovery(key,row){const api=recoveryStore();if(!key||!api)return;await api.set({[key]:row});if(!sameRecoveryReceipt(await readRecovery(key),row))throw guardError('VAULT_GUARD_UNAVAILABLE','Writer recovery evidence could not be confirmed.');}
  async function forgetRecovery(key){const api=recoveryStore();if(key&&api)await api.remove(key);}
  function validRecovery(row,state,account,id){
    if(!row||row.schema!=='cae.writer-session-receipt.v1'||row.root_key!==state.rootKey||row.provider!==storage.providerId||row.workspace_id!==account||!['publishing','active'].includes(row.phase)||![null,'publishing','active'].includes(row.registration)||typeof row.raw!=='string'||row.raw.length>8192)return false;
    const name=newClaim.exec(row.name);if(!name||name[1]!==id)return false;
    try{const m=JSON.parse(row.raw);return m.schema==='cae.write-operation.v1'&&m.installation_id===name[1]&&m.operation_id===name[2]&&m.provider===storage.providerId&&m.workspace_id===account&&m.job_id===row.job_id;}catch{return false;}
  }
  async function exactRecoveryClaim(dir,rows,row,phase){
    if(!rows.length)return null;
    if(rows.length!==1||rows[0].name!==row.name||rows[0].handle.kind!=='file')throw guardError('VAULT_BUSY','Unmatched writer claim; review in Tools.');
    const h=await dir.getFileHandle(row.name,{create:false}),f=await h.getFile();
    if(f.size>8192||!(await f.text()===row.raw||phase==='publishing'&&f.size===0))throw guardError('VAULT_BUSY','Writer claim bytes changed; review in Tools.');
    return {name:row.name,raw:await f.text(),size:f.size,modified:f.lastModified};
  }
  async function removeRecoveryClaim(dir,proof){if(!proof)return;const rows=await claimNames(dir);if(rows.length!==1||rows[0].name!==proof.name)throw guardError('VAULT_BUSY','Writer claims changed during recovery.');const f=await rows[0].handle.getFile();if(f.size!==proof.size||f.lastModified!==proof.modified||await f.text()!==proof.raw)throw guardError('VAULT_BUSY','Writer claim changed during recovery.');await removeClaim(dir,proof.name);}
  async function recoverSessionClaim(rootHandle,state,account,id,dir,key){
    const row=await readRecovery(key);if(!row)return false;
    if(!validRecovery(row,state,account,id))throw guardError('VAULT_GUARD_UNAVAILABLE','Unverified browser-session writer receipt; review in Tools.');
    // Reacquired local root/workspace lock excludes every cooperative writer
    // from this *running browser session*. A copied persisted installation ID
    // alone never qualifies. Root maintenance and registration keep their own
    // barriers. Only the exact receipt filename and bytes can be removed.
    await assertNoMaintenance(rootHandle);
    const proof=await exactRecoveryClaim(dir,await claimNames(dir),row,row.phase).catch(e=>{if(e.code==='VAULT_BUSY')e.claimReview=true;throw e;});
    let regRelease=null;
    try{
      if(row.registration){
        regRelease=await hold(REGISTRY+state.rootKey,'exclusive',true);if(!regRelease)throw guardError('VAULT_BUSY','Workspace registration is busy.');
        const reg=await claimDirectory(rootHandle,false,'$registration');if(reg){const rows=await claimNames(reg);if(rows.some(x=>x.name===row.name)){const r=await exactRecoveryClaim(reg,rows,row,row.registration);await removeRecoveryClaim(reg,r);}}
      }
      await removeRecoveryClaim(dir,proof);await forgetRecovery(key);return !!proof||!!row.registration;
    }finally{await regRelease?.();}
  }
  // A root-scoped cooperative barrier. Publish maintenance intent before
  // checking all ordinary v2 claims. Already admitted writers can drain;
  // new admissions check twice and receive VAULT_BUSY. This is not an OS
  // lock and older v2 builds do not honor it. Never touch the v1 claim tree.
  const MAINTENANCE_DIR='.cae/maintenance-claims';
  async function maintenanceDirectory(rootHandle,create=false){
    try{return (await parentDirectory(rootHandle,MAINTENANCE_DIR+'/placeholder',create)).dir;}
    catch(e){if(!create&&isMissing(e))return null;throw e;}
  }
  async function inspectMaintenanceClaims(rootHandle){
    const dir=await maintenanceDirectory(rootHandle,false),rows=[];
    if(!dir)return rows;
    for await(const [name,handle] of dir.entries()){
      if(rows.length>=64||!safeClaim.test(name)||handle.kind!=='file')
        throw guardError('VAULT_GUARD_UNAVAILABLE','Unexpected maintenance claim; review the Vault.');
      let file;try{file=await handle.getFile();}catch(e){if(isMissing(e))continue;throw e;}
      if(file.size>8192)throw guardError('VAULT_GUARD_UNAVAILABLE','Oversized maintenance claim.');
      rows.push({name,raw:await file.text(),size:file.size,modified:file.lastModified});
    }
    return rows.sort((a,b)=>a.name.localeCompare(b.name));
  }
  async function assertNoMaintenance(rootHandle){
    if((await inspectMaintenanceClaims(rootHandle)).length)
      throw guardError('VAULT_BUSY','Vault maintenance is pending or active; ordinary writes wait.');
  }
  async function assertVaultDrained(rootHandle){
    let top;try{top=(await parentDirectory(rootHandle,'.cae/writers/placeholder',false)).dir;}
    catch(e){if(isMissing(e))return;throw e;}
    let count=0;
    for await(const [provider,p] of top.entries()){
      if(++count>4096||p.kind!=='directory'||!/^[a-z][a-z0-9_-]{0,63}$/.test(provider))
        throw guardError('VAULT_GUARD_UNAVAILABLE','Unexpected v2 writer namespace.');
      for await(const [bucket,d] of p.entries()){
        if(++count>4096||d.kind!=='directory'||!(bucket==='$registration'||/^[A-Za-z0-9_-]{3,120}$/.test(bucket)))
          throw guardError('VAULT_GUARD_UNAVAILABLE','Unexpected v2 writer bucket.');
        for await(const [name] of d.entries()){
          if(!anyClaim.test(name))throw guardError('VAULT_GUARD_UNAVAILABLE','Unexpected v2 writer entry.');
          throw guardError('VAULT_BUSY','An ordinary Vault writer is still active; maintenance must wait.');
        }
      }
    }
  }
  async function acquireMaintenanceGuard(rootHandle,token,{workspaceId,waitMs=0}={}){
    const state=requireWriter(token,rootHandle,workspaceId,true);
    if(!storage.validAccount(workspaceId)||!Number.isFinite(waitMs)||waitMs<0||waitMs>30000)
      throw Error('Verified maintenance workspace and bounded wait required.');
    state.shared=true;
    let dir,name,raw=null,published=false,released=false;
    async function release(){
      if(released)return;
      if(!state.active)throw guardError('VAULT_GUARD_RELEASE','Original local writer is no longer held; preserve the claim for review.');
      try{
        if(published){
          let handle;try{handle=await dir.getFileHandle(name,{create:false});}catch(e){if(!isMissing(e))throw e;}
          if(handle){
            const f=await handle.getFile();
            if(f.size>8192||(raw!==null?await f.text()!==raw:f.size!==0))throw Error('Maintenance claim changed.');
            await removeClaim(dir,name);
          }
        }
        released=true;
      }catch(e){throw guardError('VAULT_GUARD_RELEASE','Could not verify or release the maintenance claim; review it before resuming writers.');}
      finally{state.shared=false;state.guard=null;}
    }
    try{
      const id=await installationId(true,!!state.rootKey);
      await assertNoMaintenance(rootHandle);
      dir=await maintenanceDirectory(rootHandle,true);
      const operationId=root.crypto.randomUUID();name='writer-'+id+'-'+operationId+'.lock';
      const handle=await dir.getFileHandle(name,{create:true});published=true;
      const claimText=JSON.stringify({schema:'cae.maintenance-claim.v1',installation_id:id,operation_id:operationId,
        workspace_id:workspaceId,created_at:new Date().toISOString()})+'\n';
      let stream;
      try{stream=await handle.createWritable({mode:'exclusive'});await stream.write(claimText);await stream.close();raw=claimText;}
      catch(e){try{await stream?.abort();}catch{}throw e;}
      const guard={rootHandle,dir,name,raw,operationId,operation:'maintenance',workspaceId,maintenance:true};
      state.guard=guard;owners.set(guard,state);
      const until=Date.now()+waitMs;
      while(true){
        try{await checkSharedGuard(rootHandle,guard,workspaceId);break;}
        catch(e){
          if(e.code!=='VAULT_BUSY'||Date.now()>=until)throw e;
          await new Promise(resolve=>setTimeout(resolve,200));
        }
      }
      return release;
    }catch(e){await release();throw e;}
  }
  // Neither age nor a matching installation ID is proof of abandonment.
  // Recovery is explicit and bound to the exact reviewed disk receipts.
  async function clearMaintenanceClaims(rootHandle,reviewed,confirmed){
    if(confirmed!==true||!Array.isArray(reviewed)||!reviewed.length)throw Error('Review maintenance claims and confirm all maintenance processes have stopped.');
    const unlock=await acquireLock(true,{rootHandle,maintenance:true});if(!unlock)throw guardError('VAULT_BUSY','A local writer is still active.');
    try{
      await assertVaultDrained(rootHandle);
      const signature=x=>JSON.stringify(x.map(({name,raw,size,modified})=>({name,raw,size,modified})));
      if(signature(await inspectMaintenanceClaims(rootHandle))!==signature(reviewed))throw guardError('VAULT_BUSY','Maintenance claims changed; review again.');
      const dir=await maintenanceDirectory(rootHandle,false);let removed=0;
      for(const row of reviewed){
        const f=await (await dir.getFileHandle(row.name,{create:false})).getFile();
        if(f.size!==row.size||f.lastModified!==row.modified||await f.text()!==row.raw)
          throw guardError('VAULT_BUSY','Maintenance claim changed; review again.');
        await removeClaim(dir,row.name);removed++;
      }
      return removed;
    }finally{await unlock();}
  }
  async function checkSharedGuard(rootHandle,guard,accountId){
    const state=guard&&owners.get(guard);
    if(!guard||!state?.active||!state.shared||state.guard!==guard||guard.rootHandle!==rootHandle||
       accountId&&guard.workspaceId!==accountId)
      throw guardError('VAULT_GUARD_UNAVAILABLE','The active Vault writer guard no longer matches this operation.');
    if(guard.maintenance){
      const claims=await inspectMaintenanceClaims(rootHandle);
      if(claims.some(x=>x.name!==guard.name))throw guardError('VAULT_BUSY','Another maintenance claim is present.');
      if(claims.length!==1||claims[0].raw!==guard.raw)
        throw guardError('VAULT_GUARD_UNAVAILABLE','Maintenance claim changed or is missing.');
      await assertVaultDrained(rootHandle);return;
    }
    let seen=false;
    for(const {name,handle} of await claimNames(guard.dir)){
      if(name!==guard.name)throw guardError('VAULT_BUSY','Another writer claim is present. Stop competing writers or retry after release.');
      const file=await handle.getFile();
      if(file.size>8192||await file.text()!==guard.raw)throw guardError('VAULT_GUARD_UNAVAILABLE','Writer claim changed; no further commits allowed.');
      seen=true;
    }
    if(!seen)throw guardError('VAULT_GUARD_UNAVAILABLE','Writer claim is missing; no further commits allowed.');
  }
  async function acquireVaultGuard(rootHandle,token,details={}){
    const state=requireWriter(token,rootHandle,details.workspaceId);state.shared=true;
    let dir,name,raw=null,published=false,released=false,trace=null,recovery=null,key=null;
    async function release(){
      if(released)return;
      if(!state.active)throw guardError('VAULT_GUARD_RELEASE','Original local writer is no longer held; preserve the claim for review.');
      // Revoke commit authority before cleanup, even when permission is lost.
      state.guard=null;
      await traceEvent(trace,'release_attempt');
      try{
        if(published){
          // Only retry in the original still-exclusive invocation. Re-read
          // the exact claim before every attempt; never steal an old claim.
          for(let attempt=1;;attempt++){
            try{
              let handle;try{handle=await dir.getFileHandle(name,{create:false});}catch(e){if(!isMissing(e))throw e;}
              if(handle){const file=await handle.getFile();
                if(file.size>8192||!(raw!==null?await file.text()===raw:file.size===0||recovery?.phase==='publishing'&&await file.text()===recovery.raw))throw guardError('CLAIM_CHANGED','Claim changed.');
                await removeClaim(dir,name);}
              break;
            }catch(e){await traceEvent(trace,'release_failed',{error:e,attempt});if(attempt>=3||e.code==='CLAIM_CHANGED')throw e;}
          }
        }
        if(recovery&&!recovery.registration)await forgetRecovery(key);
        released=true;await traceEvent(trace,'released');
      }catch(e){await traceEvent(trace,'release_blocked',{error:e});if(recovery&&['NotAllowedError','SecurityError'].includes(e.name))throw guardError('VAULT_PERMISSION_REQUIRED','Vault permission lost; the same-session writer receipt is retained for recovery.');throw guardError('VAULT_GUARD_RELEASE','Could not verify/release this writer claim. Review in Tools after stopping all writers.');}
      finally{state.shared=false;state.guard=null;}
    }
    try{
      const id=await installationId(true,!!state.rootKey);
      if(!storage.validAccount(details.workspaceId))throw Error('Verified writer workspace required.');
      await assertNoMaintenance(rootHandle);
      // Check before creating even a claim directory. Repeat after claiming to
      // close the check/registration race with another extension profile.
      if(details.operation!=='legacy_import')await assertAllowed(rootHandle,details.workspaceId);
      dir=await claimDirectory(rootHandle,true,details.workspaceId);
      const operationId=root.crypto.randomUUID();trace=await traceStart(details.workspaceId,operationId,details,state.rootKey?'workspace':'compatibility');
      if(trace&&state.rootKey)scopedTraces.add(trace);
      await traceEvent(trace,'requested');
      key=recoveryStore()?recoveryKey(state,details.workspaceId):null;
      if(key&&await recoverSessionClaim(rootHandle,state,details.workspaceId,id,dir,key))await traceEvent(trace,'session_claim_recovered');
      // Unknown/legacy/foreign/cross-session claims remain review-only.
      const prior=await claimNames(dir);
      if(prior.length){
        let review=false;for(const r of prior)try{const f=await r.handle.getFile();if(Date.now()-f.lastModified>=120000)review=true;}catch{}
        const e=guardError('VAULT_BUSY',review?'Persistent writer claim; review in Tools after all writers stop.':'A prior writer claim exists. Review in Tools if it persists after all writers stop.');
        e.claimReview=review;throw e;
      }
      name='writer-'+id+'-'+operationId+'.lock';
      const allowed=['background_update','enable_monitoring','pause_monitoring','manual_export','legacy_import','library','preferences','activity_receipt','trash_move','trash_restore','trash_purge','journal_compaction'];
      const meta={schema:'cae.write-operation.v1',installation_id:id,operation_id:operationId,
        extension_version:root.chrome?.runtime?.getManifest?.().version||'unknown',provider:storage.providerId,
        workspace_id:typeof details.workspaceId==='string'&&/^[a-zA-Z0-9_-]{3,120}$/.test(details.workspaceId)?details.workspaceId:null,
        operation:allowed.includes(details.operation)?details.operation:'unknown',
        job_id:typeof details.jobId==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(details.jobId)?details.jobId:null,resources:['workspace'],
        resource_keys:storage.resourceKeys(details.workspaceId,details.operation),
        started_at:new Date().toISOString(),state:'writing'};
      if(trace){const {account,events,last_progress,...provenance}=trace;meta.diagnostics=provenance;}
      let stream;
      const claimText=JSON.stringify(meta)+'\n';
      if(key){recovery={schema:'cae.writer-session-receipt.v1',root_key:state.rootKey,provider:storage.providerId,workspace_id:details.workspaceId,job_id:meta.job_id,generation:traceGeneration,name,raw:claimText,phase:'publishing',registration:null};await persistRecovery(key,recovery);}
      await traceEvent(trace,'publish_begin');
      published=true;const handle=await dir.getFileHandle(name,{create:true});await traceEvent(trace,'empty_claim_created');
      try{stream=await handle.createWritable({mode:'exclusive'});await stream.write(claimText);await stream.close();raw=claimText;await traceEvent(trace,'claim_written');}
      catch(e){try{await stream?.abort();}catch{}throw e;}
      state.guard={rootHandle,dir,name,raw,operationId,operation:meta.operation,workspaceId:meta.workspace_id,jobId:meta.job_id,trace,recovery,recoveryKey:key};
      owners.set(state.guard,state);
      await checkSharedGuard(rootHandle,state.guard);
      if(details.operation!=='legacy_import')await assertAllowed(rootHandle,details.workspaceId);
      await assertNoMaintenance(rootHandle);
      if(recovery){recovery.phase='active';await persistRecovery(key,recovery);}
      await traceEvent(trace,'acquired');return release;
    }catch(e){await traceEvent(trace,e.code==='VAULT_BUSY'?'blocked':'acquire_failed',{error:e});await release();throw e;}
  }
  async function inspectWriterClaims(rootHandle,scope=null){
    const id=await installationId(false),top=await claimDirectory(rootHandle,false),rows=[];
    if(!top)return rows;
    if(scope!==null&&!storage.validAccount(scope))throw Error('Verified workspace required for claim inspection.');
    for await(const [bucket,dir] of top.entries()){
      if(scope!==null&&bucket!==scope)continue;
      if(dir.kind!=='directory')continue;
      for(const {name,handle} of await claimNames(dir)){
      if(!safeClaim.test(name)||typeof handle.getFile!=='function')throw guardError('VAULT_GUARD_UNAVAILABLE','Unexpected writer claim entry; review the Vault manually.');
      let file;try{file=await handle.getFile();}catch(e){if(isMissing(e))continue;throw e;}
      if(file.size>8192)throw guardError('VAULT_GUARD_UNAVAILABLE','Oversized writer claim; review the Vault manually.');
      const raw=await file.text();let meta=null;
      try{meta=JSON.parse(raw);}catch{}
      const m=newClaim.exec(name),valid=m&&meta?.schema==='cae.write-operation.v1'&&meta.installation_id===m[1]&&meta.operation_id===m[2];
      const operation=valid&&['background_update','enable_monitoring','pause_monitoring','manual_export','legacy_import','library','preferences','activity_receipt','trash_move','trash_restore','trash_purge','journal_compaction'].includes(meta.operation)?meta.operation:'unknown';
      const version=valid&&typeof meta.extension_version==='string'&&/^[0-9.]{1,24}$/.test(meta.extension_version)?meta.extension_version:null;
      const ageSeconds=Number.isFinite(file.lastModified)?Math.max(0,Math.floor((Date.now()-file.lastModified)/1000)):null;
      const workspaceId=valid&&typeof meta.workspace_id==='string'&&/^[a-zA-Z0-9_-]{3,120}$/.test(meta.workspace_id)?meta.workspace_id:null;
      rows.push({name,bucket,owner:claimOwner(name,id),workspaceId,operation,version,ageSeconds,size:file.size,modified:file.lastModified,raw});
      }
    }
    return rows.sort((a,b)=>(a.bucket+'/'+a.name).localeCompare(b.bucket+'/'+b.name));
  }
  function writerClaimSummary(rows,accountId){return rows.map(({owner,bucket,workspaceId,operation,version,ageSeconds,size})=>({owner,workspace:bucket==='$registration'?'registration':!(bucket||workspaceId)||!accountId?'unknown':(bucket||workspaceId)===accountId?'current':'other',operation,version,ageSeconds,size,blocks_workspace:bucket==='$registration'?false:!(bucket||workspaceId)||!accountId||(bucket||workspaceId)===accountId}));}
  async function clearWriterClaims(rootHandle,reviewed,confirmed,scope=null){
    if(confirmed!==true||!Array.isArray(reviewed)||!reviewed.length)throw Error('Review claims and confirm all other Vault writers have stopped.');
    const unlock=await acquireLock(true,scope===null?null:{rootHandle,workspaceId:scope});
    if(!unlock)throw guardError('VAULT_BUSY','A local Vault writer is active. Wait for it to finish, then review again.');
    try{
      const current=await inspectWriterClaims(rootHandle,scope);
      const signature=rows=>JSON.stringify(rows.map(({name,bucket,modified,size,raw})=>({name,bucket,modified,size,raw})));
      if(signature(current)!==signature(reviewed))throw guardError('VAULT_BUSY','Writer claims changed. No files removed; review again.');
      let removed=0;
      for(const row of current){
        // A newly appearing claim is never part of this deletion snapshot.
        const dir=await claimDirectory(rootHandle,false,row.bucket);
        const handle=await dir.getFileHandle(row.name,{create:false}),file=await handle.getFile();
        if(file.lastModified!==row.modified||file.size!==row.size||await file.text()!==row.raw)
          throw guardError('VAULT_BUSY','A reviewed claim changed. Stop all writers and review again.');
        await removeClaim(dir,row.name);removed++;
      }
      return removed;
    }finally{await unlock();}
  }
  async function withRegistrationGuard(rootHandle,guard,account,fn){
    // A short provider-independent registration barrier protects allocation.
    // It is not used by normal chat/asset commits.
    await checkSharedGuard(rootHandle,guard,account);
    const state=owners.get(guard),local=state.rootKey?await hold(REGISTRY+state.rootKey,'exclusive',true):null;
    if(state.rootKey&&!local)throw guardError('VAULT_BUSY','Workspace registration is busy.');
    let dir,h=null,raw=guard.raw;const name=guard.name;
    try{
      dir=await claimDirectory(rootHandle,true,'$registration');
      if((await claimNames(dir)).length)throw guardError('VAULT_BUSY','Workspace registration is busy.');
      if(guard.recovery){guard.recovery.registration='publishing';await persistRecovery(guard.recoveryKey,guard.recovery);}
      h=await dir.getFileHandle(name,{create:true});
      const w=await h.createWritable({mode:'exclusive'});try{await w.write(raw);await w.close();}catch(e){await w.abort().catch(()=>{});throw e;}
      const check=async()=>{
        await checkSharedGuard(rootHandle,guard,account);
        const rows=await claimNames(dir);
        if(rows.length!==1||rows[0].name!==name||await (await rows[0].handle.getFile()).text()!==raw)
          throw guardError('VAULT_BUSY','Workspace registration claim changed.');
      };
      await check();
      if(guard.recovery){guard.recovery.registration='active';await persistRecovery(guard.recoveryKey,guard.recovery);}
      return await fn(check);
    }finally{
      try{
        if(h){const f=await h.getFile();if(f.size!==0&&await f.text()!==raw)throw guardError('VAULT_GUARD_RELEASE','Registration claim changed; review before retrying.');await removeClaim(dir,name);if(guard.recovery){guard.recovery.registration=null;await persistRecovery(guard.recoveryKey,guard.recovery);}}
      }catch(e){throw guardError('VAULT_GUARD_RELEASE','Registration claim could not be safely released; review before retrying.');}
      finally{await local?.();}
    }
  }
  // Root-exclusive admission for a preverified typed artifact root. No v2
  // index/layout initialization and no independent writer. The caller must
  // prove format and current binding before even acquiring a disk claim.
  async function withArtifactGuard(rootHandle,account,verify,fn){
    if(typeof verify!=='function'||typeof fn!=='function'||!storage.validAccount(account))
      throw guardError('VAULT_GUARD_UNAVAILABLE','Verified artifact root and workspace required.');
    await verify();
    const unlock=await acquireLock(true,{rootHandle,maintenance:true});
    if(!unlock)throw guardError('VAULT_BUSY','A local Vault writer is still active.');
    let release;
    try{
      await verify();
      release=await acquireMaintenanceGuard(rootHandle,unlock,{workspaceId:account});
      const guard=currentGuard(unlock);
      const check=async()=>{await verify();await checkSharedGuard(rootHandle,guard,account);};
      await check();return await fn(check);
    }finally{try{await release?.();}finally{await unlock();}}
  }
  return Object.freeze({withArtifactGuard, acquireLock, acquireVaultGuard, acquireMaintenanceGuard, inspectMaintenanceClaims, clearMaintenanceClaims, inspectWriterClaims, writerClaimSummary, writerDiagnostics, writerStage, TRACE_SETTING, clearWriterClaims, INSTALL_KEY, CLAIM_DIR, guardError, validUUID, traceWord, traceEvent, checkSharedGuard, withRegistrationGuard,currentGuard});
 }
 const api=Object.freeze({create,browser:Object.freeze({deadline,openDB,transact,rootIdentity,DB_STORE})});
 root.CAEWriterCoordinator=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:self);
