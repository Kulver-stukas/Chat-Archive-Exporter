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
