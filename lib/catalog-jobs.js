/* Durable, additive metadata-inventory lane for providers without a complete
 * Library cursor. No original reads, absence inference, or provider API calls. */
(function(root){'use strict';
 const KEY='cae.catalog-job.v1.',ALARM='cae-resource-catalog-v1',SCHEMA='cae.catalog-job.v1',INTERVAL=300000;
 const fail=(message,code)=>Object.assign(Error(message),{code});
 // Temporary absence/cooldown/contention is not a user pause.
 const autoRetry=code=>['WAIT_TAB','VAULT_BUSY','API_COOLDOWN','HTTP_429','HTTP_408','NETWORK_ERROR','TIMEOUT'].includes(code)||/^HTTP_5[0-9]{2}$/.test(code||'');
 function create({runtime,io,now=()=>Date.now()}){
  const serial=runtime.serial(),key=(p,a)=>KEY+JSON.stringify([p,a]);
  const stopped=new Set();let running=false;
  const active=s=>['queued','running','waiting'].includes(s?.job?.status);
  const scope=o=>{if(!io.supports(o?.provider)||!io.valid(o.provider,o.account))throw Error('Invalid resource inventory scope.');return key(o.provider,o.account);};
  const read=async o=>{const k=scope(o),s=(await io.get(k))?.[k];return s?.schema===SCHEMA&&s.provider===o.provider&&s.account===o.account?s:null;};
  const jobs=async()=>{const db=await io.get(null);return Object.entries(db).filter(([k,s])=>k.startsWith(KEY)&&s?.schema===SCHEMA&&io.supports(s.provider)&&io.valid(s.provider,s.account)&&k===key(s.provider,s.account)).map(([,s])=>{
   park(s);const options=db['cae.monitoring-unit.v1.'+JSON.stringify([s.provider,s.account])]?.appliedOptions;
   if(!options||active(s)||!s.enabled||!s.next_at||s.job?.status!=='complete')return s;
   return {...s,next_at:s.next_at-INTERVAL+runtime.monitoringOptions(options).libraryMinutes*60000};
  });};
  // Preserve explicitly accepted jobs. A prior v2 subscription never
  // authorizes v3 or creates another automatic v2 inventory.
  const park=s=>{
   if(io.manualOnly){
    if((s.enabled||s.enableAfter)&&s.job&&['queued','running','waiting','paused'].includes(s.job.status))
     s.job={...s.job,status:'paused',active:false,lastCode:'V3_REVIEW',detail:'Legacy schedule paused. Review Vault v3 settings.'};
    s.enabled=false;s.enableAfter=false;s.monitorOnStart=false;
   }
   return s;
  };
  const save=async s=>{park(s);await io.set({[key(s.provider,s.account)]:s});await root.CAECommonActivity?.record(s.provider,s.account,'library',s,'catalog').catch(()=>{});};
  const preference=s=>s?.monitorOnStart===true||s?.monitorOnStart===undefined&&s?.enableAfter===true;
  const view=s=>s?{enabled:s.enabled,enableAfter:!!s.enableAfter,monitorOnStart:preference(s),baseline_at:s.baseline_at,job:s.job,events:s.events,coverage:s.coverage,next_at:s.next_at,retryAt:s.retryAt}: {enabled:false,monitorOnStart:false,baseline_at:null,job:null,events:[],coverage:null,next_at:null,retryAt:null};
  const event=(s,message,level='info')=>{s.events=[...(s.events||[]),{at:new Date(now()).toISOString(),message,level}].slice(-40);};
  const due=s=>Math.max(s.next_at||0,s.retryAt||0);
  const recoverablePause=s=>s.job?.status==='paused'&&autoRetry(s.job.lastCode);
  const eligible=s=>(active(s)||s.enabled||recoverablePause(s))&&(s.job?.status!=='paused'||recoverablePause(s));
  const timer=runtime.wakeTimer(()=>tick(),{now,mode:'earliest',...io.timer});
  const periodic=runtime.periodic({name:ALARM,needed:async()=>(await jobs()).some(eligible),alarms:io.alarms,onIdle:timer.cancel});
  async function arm(){await periodic();if((await jobs()).some(s=>eligible(s)&&due(s)<=now()))timer.wake(100);}
  async function qualified(s){const v=view(s);return s?.handle&&io.rootRelation?{...v,vaultRelation:await io.rootRelation(s).catch(()=>({state:'unknown',rootName:null}))}:v;}
  async function inspect(o){return qualified(await read(o));}
  async function configure(o){if(typeof o.monitorOnStart!=='boolean')throw Error('Invalid Library preference.');return serial(async()=>{scope(o);await io.verify(o);const s=await read(o)||{schema:SCHEMA,provider:o.provider,account:o.account,enabled:false,enableAfter:false,baseline_at:null,coverage:null,events:[],job:null,next_at:null,retryAt:null,retries:0};s.monitorOnStart=o.monitorOnStart;await save(s);return qualified(s);});}
  async function start(o){return serial(async()=>{const k=scope(o),old=await read(o);await io.verify(o);if(active(old)||old?.job?.status==='paused')return view(old);const monitorOnStart=o.activation===true?preference(old):typeof o.enableAfter==='boolean'?o.enableAfter:preference(old);const handle=await io.bind(o,old?.enabled?old.handle:null);const s={schema:SCHEMA,provider:o.provider,account:o.account,tabId:o.tabId,handle,enabled:old?.enabled===true,monitorOnStart,enableAfter:o.activation===true||monitorOnStart,baseline_at:old?.enabled?old.baseline_at:null,coverage:old?.enabled?old.coverage:null,events:old?.enabled?old.events||[]:[],next_at:now(),retryAt:old?.enabled&&old.retryAt>now()?old.retryAt:null,retries:0,job:{kind:'inventory',status:'queued',active:true,detail:'Metadata inventory queued; partial provider coverage.',checked:0,total_details:null}};stopped.delete(k);await save(s);if(old?.handle&&old.handle!==handle)await io.release(old.handle);await arm();return view(s);});}
  async function monitor(o){return serial(async()=>{const k=scope(o),s=await read(o);if(o.enabled!==true){if(!s)return view(null);s.enabled=s.enableAfter=false;if(!active(s)&&s.job?.status!=='paused')s.next_at=null;event(s,'Metadata monitoring paused.');await save(s);await arm();return view(s);}if(s?.handle&&io.rootRelation&&(await io.rootRelation(s)).state!=='current')throw fail('Inventory belongs to another Vault. Start a new inventory.','VAULT_STALE');if(!s?.baseline_at){if(active(s)){await io.verify(o);s.enableAfter=true;await save(s);await arm();return view(s);}throw Error('Complete a manual inventory first.');}await io.verify(o);s.handle=await io.bind(o,s.handle);s.tabId=o.tabId;s.enabled=true;s.enableAfter=false;s.next_at=now()+INTERVAL;if(!active(s))s.job={...s.job,status:'complete',active:false,detail:'Partial metadata inventory saved. Monitoring enabled.'};stopped.delete(k);event(s,'Metadata monitoring enabled.');await save(s);await arm();return view(s);});}
  async function stop(o){const k=scope(o);stopped.add(k);return serial(async()=>{const s=await read(o);if(!s)return view(null);s.enabled=s.enableAfter=false;if(active(s)||s.job?.status==='paused')s.job={...s.job,status:'cancelled',active:false,finished_at:new Date(now()).toISOString(),detail:'Stopped by user.'};s.next_at=null;event(s,'Metadata monitoring paused.');await save(s);await arm();return view(s);});}
  async function resume(o){return serial(async()=>{const k=scope(o),s=await read(o);if(!s||!['waiting','paused'].includes(s.job?.status))return view(s);await io.verify(o);await io.repair(o,s.handle);s.tabId=o.tabId;s.job={...s.job,status:'queued',active:true,lastCode:null,detail:'Pending metadata inventory.'};s.next_at=now();s.retries=0;stopped.delete(k);await save(s);await arm();return view(s);});}
  async function accessReady(o){return serial(async()=>{const s=await read(o);if(!s||stopped.has(scope(o))||!s.enabled&&!active(s)&&s.job?.status!=='paused')return view(s);await io.verify(o);await io.repair(o,s.handle);if(stopped.has(scope(o)))return view(s);s.tabId=o.tabId;if(['VAULT_PERMISSION_REQUIRED','VAULT_STALE'].includes(s.job?.lastCode)){s.job={...s.job,status:'queued',active:true,lastCode:null,detail:'Original Vault reconnected.'};s.next_at=now();s.retryAt=null;s.retries=0;}await save(s);await arm();return view(s);});}
  async function tick(){if(running)return;running=true;try{await serial(async()=>{const s=runtime.dueRows(await jobs(),{eligible,deadline:due,order:(a,b)=>due(a)-due(b),now:now()})[0];if(!s)return;const k=key(s.provider,s.account),check=()=>{if(stopped.has(k))throw fail('Stopped by user.','CANCELLED');};if(stopped.has(k))return;s.monitorOnStart=preference(s);s.job={kind:'inventory',status:'running',active:true,detail:'Checking available provider metadata.',checked:0,total_details:null};await save(s);await periodic();try{const result=await io.capture(s,check);check();s.coverage=result.coverage;s.baseline_at=s.baseline_at||new Date(now()).toISOString();s.enabled=s.enabled||s.enableAfter;s.enableAfter=false;s.next_at=s.enabled?now()+INTERVAL:null;s.retryAt=null;s.retries=0;s.job={kind:'inventory',status:'complete',active:false,detail:'Partial inventory: '+result.observed+' observed; '+result.retained+' retained. '+(s.enabled?'Monitoring new metadata only.':'No automatic originals.'),checked:result.observed,total_details:result.observed,finished_at:new Date(now()).toISOString()};event(s,s.job.detail);}catch(e){const code=typeof e?.code==='string'&&/^[A-Z0-9_]{2,64}$/.test(e.code)?e.code:Number.isInteger(e?.httpStatus)?'HTTP_'+e.httpStatus:'UNAVAILABLE';if(code==='CANCELLED'){s.enabled=s.enableAfter=false;s.job={...s.job,status:'cancelled',active:false,finished_at:new Date(now()).toISOString(),detail:'Stopped by user.'};s.next_at=null;}else{s.retries=(s.retries||0)+1;const retry=autoRetry(code);s.retryAt=now()+runtime.retryDelay(e,{backoff:retry?Math.min(30*60000,60000*2**Math.min(5,s.retries-1)):0});s.next_at=now();s.job={...s.job,status:!retry&&s.retries>=3?'paused':'waiting',active:true,lastCode:code,autoRetry:retry,detail:'Metadata inventory: '+code};event(s,s.job.detail,'warning');}}await save(s);});}finally{running=false;await arm();}}
  const startup=async()=>{await serial(async()=>{
    if(io.manualOnly)for(const [k,s] of Object.entries(await io.get(null))){
     if(k.startsWith(KEY)&&s?.schema===SCHEMA&&io.supports(s.provider)&&io.valid(s.provider,s.account)&&
      k===key(s.provider,s.account)&&(s.enabled||s.enableAfter||s.monitorOnStart))await save(s);
    }
    for(const s of await jobs()){if(recoverablePause(s)){s.job={...s.job,status:'waiting',active:true,autoRetry:true,detail:'Metadata inventory waiting; automatic retry restored.'};await save(s);}}});await arm();};
  return Object.freeze({ALARM,KEY,supports:io.supports,inspect,configure,start,monitor,stop,resume,accessReady,tick,startup});
 }
 root.CAECatalogJobFactory={create,KEY};if(typeof module!=='undefined'&&module.exports)module.exports={create,KEY};
 if(root.ChatArchiveProviders&&root.CAEArchiveJobRuntime&&root.CAEWorkspaceSnapshot){const profiles=root.CAEProviderStorageProfiles||{},R=root.ChatArchiveProviders,S=root.ChatArchiveManualStore,V=p=>profiles[p].writer(),transport=p=>root.ChatArchiveJobTransport.forProvider(p);
  const supports=p=>R.get(p)?.capabilities.pollingMonitoring===true&&R.get(p)?.capabilities.libraryInventory===true&&!!profiles[p];
  const verify=async o=>{const t=await transport(o.provider).verifyTab({tabId:o.tabId,accountId:o.account,timeout:30000});t.rpc.close();};
  root.CAECatalogJobs=create({runtime:root.CAEArchiveJobRuntime,io:{manualOnly:true,supports,valid:(p,a)=>profiles[p]?.profile.validAccount(a),get:k=>chrome.storage.local.get(k),set:x=>chrome.storage.local.set(x),alarms:()=>chrome.alarms,verify,
   async bind(o,old){const v=V(o.provider),dir=await v.restoreWorkspaceDirectory(o.account);if(!dir||!await v.hasPermission(dir,false))throw fail('Reconnect Vault.','VAULT_PERMISSION_REQUIRED');const h=old||crypto.randomUUID();if(old)await v.verifySameDirectory(await S.directory(old),dir);await S.bind(h,dir);return h;},
   rootRelation:async s=>root.CAEVaultAccess.rootRelation(V(s.provider),s.account,await S.directory(s.handle)),
   release:h=>S.clearPayload(h),repair:async(o,h)=>root.CAEVaultAccess.refreshPinned(V(o.provider),S,h,o.expectedDir?await root.CAEVaultAccess.boundGranted(V(o.provider),o.account,o.expectedDir):await V(o.provider).restoreWorkspaceDirectory(o.account)),capture:async(s,check)=>root.CAEWorkspaceSnapshot.inventoryCapture(s,await S.directory(s.handle),check)}});
 }
})(globalThis);

// Vault v3 catalog schedule. The durable cursor is meaningful only for a
// specific root, inventory revision and exclusion set. No file IDs, URLs,
// content or directory handles belong in chrome.storage.local.
(function(root){'use strict';
 const PREFIX='cae.v3.catalog.monitor.',ALARM='cae-v3-catalog-watch';
 function create({runtime=root.CAEArchiveJobRuntime,store=root.ChatArchiveManualStore,
  local=chrome.storage.local,alarms=()=>chrome.alarms,now=Date.now}={}){
  const key=s=>PREFIX+JSON.stringify([s.provider,s.account]);
  const valid=s=>!!root.CAEProviderJobProfiles?.[s?.provider]?.catalogRoute&&
   root.CAEProviderJobProfiles[s.provider].storage().validAccount(s.account);
  const error=code=>Object.assign(Error(code),{code});
  const read=async o=>{
   if(!valid(o))throw error('WORKSPACE_CHANGED');
   const k=key(o),s=(await local.get(k))[k];
   if(s&&(s.schema!==1||key(s)!==k))throw error('INVALID_STATE');
   return s;
  };
  const list=async()=>Object.entries(await local.get(null)).filter(([k,s])=>
   k.startsWith(PREFIX)&&s?.schema===1&&s.enabled===true&&valid(s)&&key(s)===k).map(([,s])=>s);
  const save=s=>local.set({[key(s)]:s});
  const arm=runtime.periodic({name:ALARM,needed:async()=>(await list()).length>0,alarms});
  const serial=runtime.serial();
  const holder=async(s,handle,probe=false)=>{
   try{return await root.ChatArchiveVaultContext?.working(s.provider,s.account,handle,probe,'catalog');}catch{return null;}
  };
  const folder=async(s,handle)=>{
   const saved=await store.workingFolders(s.provider,s.account);
   if(!s.rootId||saved?.rootId!==s.rootId||saved.dir?.kind!=='directory')throw error('V3_ROOT_CHANGED');
   if(handle){
    const prior=await store.directory(handle);
    if(!prior||!await saved.dir.isSameEntry(prior))throw error('V3_ROOT_CHANGED');
   }
   return saved.dir;
  };
  async function inspect(o){
   const s=await read(o);
   if(!s?.enabled)return {enabled:false,originals:false,enableAfter:false,catalogV3:true,phase:'paused'};
   const relation=await folder(s,s.handle).then(()=>({state:'current'}),()=>({state:'unknown'}));
   return {enabled:true,originals:s.originals,enableAfter:false,catalogV3:true,vaultRelation:relation,
    limited:s.limited,allowed:s.allowed,phase:s.phase,lastCode:s.code||null,lastScan:s.lastScan||null,counts:s.counts||null,
    next_at:s.next,alarmArmed:!!await alarms().get(ALARM)};
  }
  async function preview(o){
   if(!valid(o)||!o.v3Root||!Number.isInteger(o.tabId))throw error('WORKSPACE_CHANGED');
   const handle=crypto.randomUUID(),dir=await folder({...o,rootId:o.v3Root});
   await store.bind(handle,dir);
   try{
    const r=await root.CAEWorkingVault.run({action:'catalogFiles',provider:o.provider,account:o.account,
     tabId:o.tabId,rootId:o.v3Root,handle});
    return {token:r.token,scopeHash:r.scopeHash,limited:r.limited,allowed:r.allowed,eligible:r.eligible,
     excluded:r.excluded,total:r.rows.length};
   }finally{await store.clearPayload(handle).catch(()=>{});}
  }
  async function change(o,d){
   await serial(async()=>{
    const prior=await read(o);
    if(!d.enabled){
     if(!prior?.enabled)return;
     await save({schema:1,provider:o.provider,account:o.account,enabled:false});
     await holder(prior,null);
     await store.clearPayload(prior.handle).catch(()=>{});
     return;
    }
    if(!o.v3Root||o.catalogV3!==true||typeof d.originals!=='boolean'||!Number.isInteger(o.tabId))throw error('POLICY_CHANGED');
    const s={schema:1,provider:o.provider,account:o.account,rootId:o.v3Root,handle:crypto.randomUUID(),
     epoch:crypto.randomUUID(),enabled:true,originals:d.originals,tabId:o.tabId,phase:'queued',next:now()};
    if(prior?.enabled&&prior.next>now()&&['API_COOLDOWN','HTTP_429'].includes(prior.code)){
     s.next=prior.next;s.code=prior.code;s.phase='waiting';
    }
    if(prior?.enabled&&prior.rootId!==s.rootId)throw error('V3_ROOT_CHANGED');
    const dir=await folder(s,prior?.enabled?prior.handle:null);
    await root.CAEVaultV3FSA.permission(dir,'readwrite');
    const id={providerId:s.provider,workspaceId:s.account,namespace:null,kind:'cae.inventory.resources',artifactId:'workspace-resources'};
    await root.CAEVaultV3FSA.opened(id,{dir,development:true,writer:root.CAEProviderJobProfiles[s.provider].writer(),
     rootId:s.rootId,check:async()=>{}});
    if(d.originals){
     const v=await preview(o);
     if(!v.token||v.token!==o.catalogApproval)throw error('POLICY_CHANGED');
     s.scopeHash=v.scopeHash;s.limited=v.limited;s.allowed=v.allowed;
    }
    await store.bind(s.handle,dir);
    try{
     await folder(s,s.handle);
     if(!await alarms().get(ALARM))await alarms().create(ALARM,{periodInMinutes:1});
     await save(s);
    }catch(e){await store.clearPayload(s.handle).catch(()=>{});throw e;}
    await holder(s,s.handle);
    if(prior?.enabled)await store.clearPayload(prior.handle).catch(()=>{});
   });
   await arm();return inspect(o);
  }
  async function scan(s){
   const check=async()=>{
    const current=await read(s);
    if(!current?.enabled||current.epoch!==s.epoch||current.handle!==s.handle||current.rootId!==s.rootId||
       current.originals!==s.originals)throw error('CANCELLED');
   };
   const checkpoint=()=>serial(async()=>{await check();await save(s);});
   const reset=()=>{s.cursor=0;s.token=null;s.failures=0;s.previous=null;};
   try{
    await check();
    if(s.originals&&!s.scopeHash)throw error('SCOPE_REVIEW');
    const dir=await folder(s,s.handle);
    await root.CAEVaultV3FSA.permission(dir,'readwrite');
    await serial(async()=>{await check();await holder(s,s.handle);});
    const api=root.ChatArchiveJobTransport.forProvider(s.provider);
    const found=await api.findVerified({accountId:s.account,tabId:s.tabId,timeout:30000,includeBackground:true,
     retryable:e=>e.code==='API_COOLDOWN'||[401,429].includes(e.httpStatus)});
    found.rpc.close();s.tabId=found.tabId;
    s.phase='scanning';s.code=null;await checkpoint();
    const cycle={check,scopeHash:s.scopeHash,token:s.token,cursor:s.cursor,originals:s.originals,previous:s.previous,complete:s.complete,
     async checkpoint(previous){reset();s.previous=cycle.previous=previous;await checkpoint();}};
    const r=await root.CAEWorkingVault.pollCatalog({provider:s.provider,account:s.account,handle:s.handle,tabId:s.tabId,rootId:s.rootId},cycle);
    await check();
    const t=r.transfers;
    s.lastScan=now();s.retries=0;s.code=null;
    s.counts={records:r.records,sources:r.sources,coverage:r.coverage,inventory:r.state};
    if(t?.unchanged){
     s.counts={...s.counts,eligible:t.total,excluded:t.excluded,filtered:t.filtered,verified:t.total,
      newBlobs:0,reused:0,carried:0,failed:0,remaining:0,unchanged:true};
    }else if(t){
     if(s.token!==t.token){s.failures=0;s.firstIssue=null;s.done=0;s.added=0;s.reused=0;s.carried=0;}
     const failed=t.state==='partial';
     if(failed&&!s.firstIssue)s.firstIssue=t.issue||'REVIEW_REQUIRED';
     s.failures+=Number(failed);s.done+=t.verified;s.added+=t.newBlobs;s.reused+=t.reused;s.carried+=t.carried;
     s.token=t.token;s.cursor=t.offset+t.verified+Number(failed);
     Object.assign(s.counts,{eligible:t.total,excluded:t.excluded,filtered:t.filtered,verified:s.done,
      newBlobs:s.added,reused:s.reused,carried:s.carried,failed:s.failures,remaining:t.total-s.cursor});
    }
    s.phase=t&&!t.unchanged&&s.cursor<t.total?'continuing':s.failures?'partial':'complete';
    if(s.failures)s.code=s.firstIssue||'REVIEW_REQUIRED';
    s.complete=s.phase==='complete'&&t?t.token:null;
    if(s.phase!=='continuing')reset();
    const prefs=await runtime.savedOptions(s.provider,s.account);
    s.next=now()+(s.phase==='continuing'?1:prefs?.libraryMinutes||5)*60000;
    await checkpoint();
   }catch(e){
    if(e.code==='CANCELLED')return;
    s.code=['SCOPE_REVIEW','VAULT_PERMISSION_REQUIRED','V3_ROOT_CHANGED','WORKSPACE_CHANGED','VAULT_BUSY','VAULT_CLAIM_REVIEW',
     'WAIT_TAB','API_COOLDOWN','AUTH_REQUIRED','V3_INTEGRITY','NETWORK_ERROR','TIMEOUT'].includes(e.code)?e.code:
     [401,429].includes(e.httpStatus)?'HTTP_'+e.httpStatus:'REVIEW_REQUIRED';
    s.phase='waiting';s.retries=(s.retries||0)+1;
    s.next=now()+runtime.retryDelay(e,{backoff:Math.min(1800000,60000*2**Math.min(5,s.retries-1))});
    await checkpoint().catch(x=>{if(x.code!=='CANCELLED')throw x;});
   }
  }
  let running=false;
  async function tick(){
   if(running)return;
   running=true;
   try{
    const rows=await list();
    for(const s of rows){
     if(s.phase==='complete'||s.phase==='partial'){
      const prefs=await runtime.savedOptions(s.provider,s.account);
      s.next=s.lastScan+(prefs?.libraryMinutes||5)*60000;
     }
    }
    const s=rows.filter(s=>s.next<=now()).sort((a,b)=>a.next-b.next)[0];
    if(s)await scan(s);
   }finally{running=false;await arm();}
  }
  return Object.freeze({ALARM,inspect,preview,change,startup:arm,tick});
 }
 root.CAEWorkingCatalogFactory=Object.freeze({create});
})(globalThis);
