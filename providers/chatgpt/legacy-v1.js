/* Read-only adapter for ChatGPT 0.1.9 rev.10 Vault v1.
 * Full scoped index keys are the authority; names are never identity. */
(function(root){
'use strict';
const INDEX='ChatGPT/.chat-archive/index.json',WS='cae.workspace-chats.v1';
const V=()=>root.ChatArchiveVault,P=()=>root.ChatArchivePaths;
const dict=x=>x&&typeof x==='object'&&!Array.isArray(x);
const hash=x=>root.ChatArchiveHash.hex(new TextEncoder().encode(JSON.stringify(x)));
const idOK=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{10,150}$/.test(x);
const fileOK=x=>typeof x==='string'&&/^file[_-][a-zA-Z0-9_-]{1,120}$/.test(x);
const evidence=r=>({bytes:Number.isSafeInteger(r?.bytes)&&r.bytes>=0?r.bytes:null,sha256:/^[a-f0-9]{64}$/i.test(r?.sha256||'')?r.sha256.toLowerCase():null});
const prefixOf=path=>typeof path==='string'?path.split('/').slice(0,2).join('/'):'';
const legacyPrefix=p=>V().storage.validPrefix(p)&&!p.split('/')[1].startsWith('Workspace_')&&V().validPath(p+'/placeholder');
const inside=(path,p)=>legacyPrefix(p)&&V().validPath(path)&&path.startsWith(p+'/');
const oldLedger=p=>p+'/.workspace.json';
const safeStr=(x,n=500)=>typeof x==='string'?x.slice(0,n):'';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
function source(key,r,account,indexPath=INDEX){
  const prefix=prefixOf(r?.path),localKey=key.slice(account.length+1),pid=P().canonical(r?.project_id||''),fid=r?.file_id;
  if(!key.startsWith(account+'|')||!inside(r?.path,prefix)||!fileOK(fid))return null;
  let rel;
  if(!pid&&localKey==='library:'+fid){
    rel=r.path.slice(prefix.length+1);
    if(!/^_Library\/(?:Uploaded|Generated|Unknown)\/(?:Images|Files)\/[^/]+$/i.test(rel))return null;
  }else if(P().isProject(pid)&&localKey===pid+':'+fid){
    if(!/\/Sources\/[^/]+$/i.test(r.path)||r.deleted_at)return null;
    rel='Sources/'+r.path.split('/').at(-1);
  }else return null;
  if(r.deleted_at)return null;
  let fp={};try{fp=JSON.parse(r.remote_fingerprint||'{}')||{};}catch{}
  if(fp.file_id&&fp.file_id!==fid)return null;
  const location=typeof fp.location==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(fp.location)?fp.location:null;
  const expectedBytes=Number.isSafeInteger(fp.expected_bytes)&&fp.expected_bytes>=0?fp.expected_bytes:null;
  const job={key:localKey,fileId:fid,projectId:pid||null,name:safeStr(r.original_filename||r.name||r.path.split('/').at(-1),1000),
    category:safeStr(r.category,80)||null,expectedBytes,sourceModifiedMs:Number.isFinite(fp.modified)?fp.modified:null,
    remoteModifiedTime:typeof fp.remote_modified==='string'&&Number.isFinite(Date.parse(fp.remote_modified))?fp.remote_modified:null,
    sourceLocation:location||(!pid?'library':null),sourceIdentity:'file:'+fid,attachedAt:safeStr(r.attached_at,80)||null};
  return {kind:'resource',id:localKey,legacy_key:key,index_path:indexPath,source:r.path,source_prefix:prefix,
    record_token:hash(r),...evidence(r),pending:!!r.pending,ready_to_commit:r.ready_to_commit===true,relative:rel,job};
}
function chat(id,r,account,indexPath){
  const prefix=prefixOf(r?.path);
  if(!idOK(id)||!inside(r?.path,prefix)||r.conversation_id&&r.conversation_id!==id||!/\.md$/i.test(r.path))return null;
  const item={id,title:safeStr(r.title||'',1000),projectId:P().isProject(r.project_id)?P().canonical(r.project_id):'',
    project:'',gptId:P().gptId(r.gpt_id||r.project_id),gptName:safeStr(r.gpt_name,250),archived:Boolean(r.archived),
    created:r.created||null,updated:r.updated||null};
  return {kind:'chat',id,legacy_key:indexPath===INDEX?account+'|'+id:id,index_path:indexPath,source:r.path,source_prefix:prefix,
    record_token:hash(r),...evidence(r),item};
}
async function read(dir,path){return V().readJson(dir,path);}
async function assertQuiet(dir){
  try{
    const {dir:claims}=await V().parentDirectory(dir,'ChatGPT/.chat-archive/writers/placeholder',false);
    for await(const [name] of claims.entries())if(/^writer-.*\.lock$/i.test(name))
      throw Object.assign(Error('Legacy writer claim exists. Stop all v1 writers and review it before importing.'),{code:'VAULT_BUSY'});
  }catch(e){if(e?.name!=='NotFoundError')throw e;}
}
// Lightweight ownership probe for onboarding; no payload enumeration or hashing.
async function probe(dir,account,observation=null){
  if(!V().storage.validAccount(account))throw Error('Verified workspace required.');
  const global=await read(dir,INDEX);
  if(global&&(global.schema!=='cae.vault-index.v1'||!['sources','chats','metadata'].every(k=>dict(global[k]))))
    throw Error('Legacy global index has an unknown schema.');
  const expected='ChatGPT/Workspace '+account.slice(0,8),prefixes=new Set([expected]),scoped=new Set(),foreignClaims=new Set();
  for(const kind of ['sources','chats','metadata'])for(const [key,r] of Object.entries(global?.[kind]||{})){
    const prefix=prefixOf(r?.path);
    if(!key.startsWith(account+'|')){
      if(inside(r?.path,prefix))foreignClaims.add(prefix);
      continue;
    }
    if(!inside(r?.path,prefix))throw Error('Invalid scoped legacy index path.');
    prefixes.add(prefix);scoped.add(prefix);
  }
  let owned=false;
  const folders=[];
  for(const prefix of prefixes){
    // Historical records remain in the provider-global v1 index even after
    // an explicitly retired workspace directory is removed. Physical absence
    // is not an import candidate, and does not justify mutating that index.
    try{await V().parentDirectory(dir,prefix+'/placeholder',false);}
    catch(e){if(e?.name==='NotFoundError')continue;throw e;}
    const ledger=await read(dir,oldLedger(prefix)),cfg=await read(dir,prefix+'/_workspace_configuration.json');
    const owner=cfg?.active_scope?.account_id||cfg?.identity?.account_id;
    const foreign=ledger?.account_id&&ledger.account_id!==account||owner&&owner!==account;
    if(foreign){
      if(scoped.has(prefix)||ledger?.account_id===account||owner===account)throw Error('Conflicting legacy workspace ownership.');
      continue;
    }
    const validLedger=ledger?.schema===WS&&ledger.account_id===account&&dict(ledger.chats);
    if(ledger&&!validLedger)throw Error('Legacy workspace ledger has an unknown schema.');
    if(validLedger||owner===account||scoped.has(prefix)){
      if(foreignClaims.has(prefix))throw Error('Legacy folder contains claims from another workspace.');
      if(observation)folders.push(prefix);
      owned=true;continue;
    }
    if(foreignClaims.has(prefix))continue;
    throw Error('Possible legacy workspace has no verified owner.');
  }
  if(observation){
    const rows=[];
    for(const kind of ['sources','chats','metadata']){
      for(const key of Object.keys(global?.[kind]||{}).sort()){
        if(key.startsWith(account+'|'))rows.push([kind,key,global[kind][key]]);
      }
    }
    observation.folders=folders.sort();
    observation.index=hash([account,observation.folders,rows]);
  }
  return owned;
}
// Explicit comparison only. Include unindexed files, empty directories and
// workspace-local controls. The shared index contributes only this account's rows.
async function retainedSnapshot(dir,account,{check=()=>{},progress=()=>{},onFile=null}={}){
  await assertQuiet(dir);
  const start={},end={},rows=[],stamps=new Map();
  if(!await probe(dir,account,start))throw Error('No verified retained v1 workspace.');
  let count=0;
  async function walk(handle,path,depth,verify){
    if(depth>20)throw Error('Legacy snapshot depth limit reached.');
    for await(const [name,entry] of handle.entries()){
      check();
      const next=path+'/'+name;
      if(!inside(next,prefixOf(path))||++count>30000)throw Error('Legacy snapshot path or entry limit exceeded.');
      if(entry.kind==='directory'){
        if(verify){
          if(stamps.get(next)!=='directory')throw Error('Legacy directory changed during comparison.');
          stamps.delete(next);
        }else{stamps.set(next,'directory');rows.push([next,'directory']);}
        await walk(entry,next,depth+1,verify);
      }else if(entry.kind==='file'){
        const file=await entry.getFile();
        const stamp=file.size+'|'+file.lastModified;
        if(verify){
          if(stamps.get(next)!==stamp)throw Error('Legacy file changed during comparison.');
          stamps.delete(next);continue;
        }
        stamps.set(next,stamp);
        const digest=await V().digestStream(file);
        rows.push([next,'file',file.size,digest]);
        onFile?.(next,{bytes:file.size,modified:file.lastModified,digest});
      }else throw Error('Unknown legacy entry.');
      if(count%20===0)progress('Comparing retained v1 archive: '+count+' entries');
    }
  }
  for(const verify of [false,true]){
    count=0;
    for(const folder of start.folders){
      const h=await V().parentDirectory(dir,folder+'/placeholder',false);
      await walk(h.dir,folder,0,verify);
    }
  }
  if(stamps.size)throw Error('Legacy files disappeared during comparison.');
  await assertQuiet(dir);
  if(!await probe(dir,account,end)||end.index!==start.index)throw Error('Legacy ownership or index changed during comparison.');
  check();
  rows.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
  return {schema:'cae.legacy-snapshot.v1',index:start.index,digest:hash([start.index,rows]),entries:count};
}
// The v1 Library catalog is independent of the original-file index. Accept
// only the exact, account-scoped metadata record and its verified bytes.
function validLibraryPacket(packet,account){
  const c=packet?.catalog;
  if(packet?.schema!=='cae.library-vault.v1'||packet.account_id!==account||
     !Number.isFinite(Date.parse(packet.baseline_at||''))||
     c?.schema!=='cae.library-inventory.v3'||c.active_scope?.account_id!==account||
     c.status!=='complete'||!Array.isArray(c.items)||c.items.length>15000||
     !Array.isArray(c.folders)||!Array.isArray(c.project_references)||!Array.isArray(c.message_references))return false;
  const ids=new Set();
  for(const item of c.items){
    if(!dict(item)||typeof item.id!=='string'||!/^[a-zA-Z0-9_:-]{3,400}$/.test(item.id)||ids.has(item.id)||
       item.file_id!=null&&(!fileOK(item.file_id)||item.id!=='file:'+item.file_id)||
       !Array.isArray(item.sources)||!Array.isArray(item.library_locations)||!Array.isArray(item.placements))return false;
    ids.add(item.id);
  }
  return true;
}
async function librarySnapshot(dir,account,sourcePrefixes=null){
  if(!V().storage.validAccount(account))throw Error('Verified workspace required.');
  let global;
  try{global=await read(dir,INDEX);}catch(e){if(e.name==='SyntaxError')return {status:'legacy_invalid'};throw e;}
  if(!global)return {status:'not_found'};
  if(global.schema!=='cae.vault-index.v1'||!dict(global.metadata))return {status:'legacy_invalid'};
  const r=global.metadata[account+'|library:inventory'];
  if(!r)return {status:'not_found'};
  const prefix=prefixOf(r.path),ev=evidence(r);
  if(!inside(r.path,prefix)||r.path!==prefix+'/_Library/_inventory.json'||
     sourcePrefixes&&!sourcePrefixes.includes(prefix)||!ev.sha256||ev.bytes==null||ev.bytes>16*1024*1024)
    return {status:'legacy_invalid'};
  if(!await probe(dir,account))return {status:'legacy_invalid'};
  const loc=await V().lookupFile(dir,r.path);
  if(!loc)return {status:'legacy_missing'};
  const file=await loc.handle.getFile();
  if(file.size!==ev.bytes||await V().digestStream(file)!==ev.sha256)return {status:'legacy_modified'};
  let packet;try{packet=JSON.parse(await file.text());}catch{return {status:'legacy_invalid'};}
  if(!validLibraryPacket(packet,account))return {status:'legacy_invalid'};
  return {status:'verified',record:{path:r.path,...ev},packet};
}
async function inventory(dir,account,{check=()=>{},progress=()=>{}}={}){
  if(!V().storage.validAccount(account))throw Error('Verified workspace required.');
  const issues=[],prefixes=new Set(),candidates=[],claimed=new Set(),names=new Map(),settings=[];
  const issue=(code,path)=>{if(issues.length<3000)issues.push({code,path:path||null});};
  let global=null;try{global=await read(dir,INDEX);}catch{issue('legacy_index_unreadable',INDEX);}
  if(global&&(global.schema!=='cae.vault-index.v1'||!['sources','chats','metadata'].every(k=>dict(global[k])))){issue('legacy_index_invalid',INDEX);global=null;}
  const scoped=kind=>Object.entries(global?.[kind]||{}).filter(([k])=>k.startsWith(account+'|'));
  const byClaim=new Set();
  for(const kind of ['sources','chats','metadata'])for(const [,r] of scoped(kind)){
    const p=prefixOf(r?.path);if(inside(r?.path,p)){prefixes.add(p);byClaim.add(p);}
  }
  const expected='ChatGPT/Workspace '+account.slice(0,8);
  if(legacyPrefix(expected))prefixes.add(expected);
  const localChats=new Map(),owned=new Set();
  for(const prefix of prefixes){
    check();let ledger=null,config=null;
    try{ledger=await read(dir,oldLedger(prefix));}catch{issue('legacy_chat_index_unreadable',oldLedger(prefix));}
    try{config=await read(dir,prefix+'/_workspace_configuration.json');}catch{issue('legacy_configuration_unreadable',prefix);}
    const configOwner=config?.active_scope?.account_id||config?.identity?.account_id;
    if(ledger?.account_id&&ledger.account_id!==account||configOwner&&configOwner!==account){issue('legacy_scope_conflict',prefix);continue;}
    const validLedger=ledger?.schema===WS&&ledger.account_id===account&&dict(ledger.chats);
    if(!validLedger&&!byClaim.has(prefix)&&configOwner!==account)continue;
    owned.add(prefix);
    if(configOwner===account)for(const p of config?.projects?.items||[])if(P().isProject(p?.id))names.set(P().canonical(p.id),safeStr(p.name));
    if(validLedger)for(const [id,r] of Object.entries(ledger.chats)){
      check();const row=chat(id,r,account,oldLedger(prefix));
      if(!row||row.source_prefix!==prefix){issue('invalid_legacy_chat_claim',r?.path);continue;}
      claimed.add(row.source);
      if(localChats.has(id)){issue('duplicate_legacy_chat_claim',row.source);localChats.get(id).ambiguous=true;continue;}
      localChats.set(id,row);
    }
    try{
      const prefs=await read(dir,prefix+'/.preferences.json');
      if(prefs?.schema==='cae.workspace-preferences.v1'&&prefs.account_id===account){
        // Portable preferences are user choices, not running controller state.
        // Onboarding independently holds both writers until import is complete.
        const clean=root.CAEPortablePreferences.clean(prefs,account);
        settings.push({path:prefix+'/.preferences.json',token:hash(prefs),value:clean});
      }
    }catch{issue('legacy_preferences_unreadable',prefix);}
  }
  for(const [key,r] of scoped('chats')){
    const id=key.slice(account.length+1);if(!owned.has(prefixOf(r?.path)))continue;
    const row=chat(id,r,account,INDEX);if(!row){issue('invalid_legacy_chat_claim',r?.path);continue;}
    claimed.add(row.source);
    if(!localChats.has(id))localChats.set(id,row);
  }
  candidates.push(...localChats.values());
  for(const [key,r] of scoped('sources')){
    check();if(!owned.has(prefixOf(r?.path)))continue;
    if(inside(r?.path,prefixOf(r.path)))claimed.add(r.path);
    const row=source(key,r,account);
    if(!row){issue('unsupported_or_deleted_legacy_resource',r?.path);continue;}
    candidates.push(row);
  }
  const sourceClaims=new Map();
  for(const row of candidates){const peers=sourceClaims.get(row.source)||[];peers.push(row);sourceClaims.set(row.source,peers);}
  for(const [path,peers] of sourceClaims)if(peers.length>1){for(const row of peers)row.ambiguous=true;issue('ambiguous_legacy_physical_path',path);}
  for(const [,r] of scoped('metadata'))if(owned.has(prefixOf(r?.path))&&inside(r.path,prefixOf(r.path)))claimed.add(r.path);
  // Preserve all unclaimed originals, not merely files listed by a stale index.
  // Never infer identity from a filename or import unindexed bytes.
  let scanned=0,unindexed=0;
  async function walk(h,path,depth){
    if(depth>16){issue('legacy_scan_depth_limit',path);return;}
    for await(const [name,child] of h.entries()){
      check();if(++scanned>30000)throw Error('Legacy inventory exceeds 30,000 directory entries.');
      const next=path+'/'+name;if(!inside(next,prefixOf(next)))continue;
      if(child.kind==='directory'){if(!['.cae','.chat-archive'].includes(name))await walk(child,next,depth+1);}
      else if(!claimed.has(next)&&(/\/Sources\/[^/]+$/i.test(next)||/\/_Library\/(?:Uploaded|Generated|Unknown)\//i.test(next)||/\[[a-z0-9-]{10,100}\]\.md$/i.test(next))){
        unindexed++;issue('unindexed_legacy_payload_retained',next);
      }
    }
  }
  for(const prefix of owned){
    try{const {dir:h}=await V().parentDirectory(dir,prefix+'/placeholder',false);await walk(h,prefix,0);}
    catch(e){if(e?.name!=='NotFoundError')issue('legacy_enumeration_incomplete',prefix);}
  }
  for(const row of candidates){
    if(row.kind==='resource'&&row.job.projectId)row.project_name=names.get(row.job.projectId)||'';
    if(row.kind==='chat'&&row.item.projectId)row.item.project=names.get(row.item.projectId)||'';
  }
  progress('Legacy records identified: '+candidates.length);
  return {candidates,issues,source_prefixes:[...owned],unindexed,settings:settings.length===1?settings[0]:null};
}
async function confirm(dir,row,account){
  if(!row||!inside(row.source,row.source_prefix)||prefixOf(row.source)!==row.source_prefix)throw Error('Invalid legacy source scope.');
  const path=row.index_path,global=path===INDEX;
  if(!global&&path!==oldLedger(row.source_prefix))throw Error('Invalid legacy evidence path.');
  const data=await read(dir,path);
  if(global?data?.schema!=='cae.vault-index.v1':data?.schema!==WS||data.account_id!==account)throw Error('Legacy index changed; review again.');
  if(global&&!row.legacy_key.startsWith(account+'|')||!global&&row.legacy_key!==row.id)throw Error('Legacy evidence belongs to another workspace.');
  const local=await read(dir,oldLedger(row.source_prefix));
  if(local?.account_id&&local.account_id!==account)throw Error('Legacy workspace ownership changed.');
  const table=row.kind==='resource'?data.sources:data.chats;
  const rec=table?.[row.legacy_key];
  if(!rec||hash(rec)!==row.record_token||rec.path!==row.source)throw Error('Legacy index record changed; review again.');
  const rebuilt=row.kind==='resource'&&global?source(row.legacy_key,rec,account):row.kind==='chat'?chat(row.id,rec,account,path):null;
  if(!rebuilt||rebuilt.id!==row.id||rebuilt.bytes!==row.bytes||rebuilt.sha256!==row.sha256)throw Error('Legacy identity/evidence changed.');
  return rebuilt;
}
function chatItem(row,header,live){
  if(live)return root.ChatArchiveJobProfile?.normalizedItem?root.ChatArchiveJobProfile.normalizedItem(live):live;
  const old=row.item||{},project=P().canonical(old.projectId||header?.project_id||V().storage.projectFromHeader(header)||'');
  const gpt=P().gptId(old.gptId||header?.container_id||header?.project_id);
  if(header?.project_id&&P().isProject(header.project_id)&&old.projectId&&P().canonical(header.project_id)!==old.projectId)return null;
  if(!header||header.conversation_id!==row.id||header.provider&&header.provider!=='chatgpt')return null;
  return {...old,id:row.id,title:header.title||old.title||'Untitled chat',projectId:P().isProject(project)?project:'',
    project:old.project||header.project||'',gptId:gpt,gptName:old.gptName||header.gpt||'',archived:header.archived===true,
    created:header.created||old.created,updated:header.updated||old.updated,containerObserved:false};
}
function layout(ctx,registry){return P().createLayout(ctx.display,ctx.projects||[],ctx.prefix,registry||[]);}
function specs(row,item,ctx){
  if(row.kind==='resource'&&row.job.projectId)return [V().storage.containerSpec('project',row.job.projectId,
    (ctx.projects||[]).find(p=>p.id===row.job.projectId)?.name||row.project_name||'')].filter(Boolean);
  return V().storage.containerSpecs([],[],item?[item]:[]);
}
function target(row,item,ctx,registry){
  const l=layout(ctx,registry);
  if(row.kind==='chat')return l.chatPath(item);
  return row.job.projectId?l.projectPath(row.job.projectId,(ctx.projects||[]).find(p=>p.id===row.job.projectId)?.name||row.project_name||'')+'/'+row.relative:ctx.prefix+'/'+row.relative;
}
function freshChat(item,chat,ctx,exportedAt){
  const j={mode:'current',display:ctx.display,prefix:ctx.prefix,projects:[...(ctx.projects||[])],projectIds:[],container_registry:ctx.registry||[]};
  const projected=root.CAEArchiveStoragePort.manualProjection(root.ChatArchiveJobProfile,j,item,chat);
  const {out}=projected;
  const text=root.ChatArchiveNormalize.renderMarkdown({...chat,projectId:out.projectId,archived:out.archived},
    {workspace:ctx.display,project:out.project,gptId:out.gptId,gptName:out.gptName,...(exportedAt?{exportedAt}:{})});
  return {item:out,text};
}
async function preferences(dir,record,account){
  if(!record||!legacyPrefix(prefixOf(record.path))||record.path!==prefixOf(record.path)+'/.preferences.json')return null;
  const old=await read(dir,record.path);
  if(old?.schema!=='cae.workspace-preferences.v1'||old.account_id!==account||hash(old)!==record.token)return null;
  return root.CAEPortablePreferences.clean(old,account);
}
root.ChatArchiveLegacyV1=Object.freeze({probe,retainedSnapshot,inventory,confirm,assertQuiet,librarySnapshot,validLibraryPacket,chatItem,specs,target,freshChat,preferences,providerId:'chatgpt'});
})(globalThis);
