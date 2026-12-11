/* Verified v2 maintenance; no provider requests, archive deletion or v1 access.
 * The provider profile supplies identity/taxonomy. All writes use the common
 * writer's exclusive maintenance session and verified staging primitives.
 */
(function(root){
'use strict';
const create=V=>{
 const P=V.storage,L=root.CAEVaultLayout||(typeof require==='function'?require('../contracts/vault-layout.js'):null);
 const H=root.ChatArchiveHash||(typeof require==='function'?require('./hash.js'):null);
 const enc=new TextEncoder(),json=x=>JSON.stringify(x,null,2)+'\n';
 const dict=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
 const validEvidence=x=>Number.isSafeInteger(x?.bytes)&&x.bytes>=0&&/^[a-f0-9]{64}$/i.test(x?.sha256||'');
 const equal=(a,b)=>a===null&&b===null||!!a&&!!b&&a.bytes===b.bytes&&a.sha256===b.sha256;
 const terminal=d=>d.phase==='committed'||d.phase==='aborted';
 const sorted=x=>[...x].sort((a,b)=>a<b?-1:a>b?1:0);
 const compareTx=(a,b)=>String(a.data.updated_at||'').localeCompare(String(b.data.updated_at||''))||a.id.localeCompare(b.id);
 const fail=e=>String(e?.message||e).slice(0,400);
 async function build(dir,account,{check=()=>{},progress=()=>{}}={}){
   const prefix=await V.maintenanceScope(dir,account),inside=p=>V.validPath(p)&&p.startsWith(prefix+'/');
   const control={root:L.rootManifest,registration:P.registrationPath(account),
     chats:P.resourcePath(prefix,'chats'),resources:P.resourceIndexPath(prefix),containers:L.containerIndex(prefix)};
   const snaps={},findings=[],repairs=[],finalizations=[],history=[],inventory=new Map(),receipts=[],evidenceCache=new Map(),fileCache=new Map();
   const issue=(code,path=null,detail=null)=>{if(findings.length>=10000)throw Error('Maintenance findings limit exceeded.');findings.push({code,path,detail});};
   const snapshot=async(path,max)=>{await check();return V.maintenanceSnapshot(dir,path,max);};
   for(const [kind,path] of Object.entries(control))snaps[kind]=await snapshot(path);
   const scoped=(d,schema)=>dict(d)&&d.schema===schema&&d.account_id===account;
   const safeRow=r=>dict(r)&&inside(r.path);
   const chatRow=(id,r)=>/^[a-zA-Z0-9_-]{3,150}$/.test(id)&&safeRow(r)&&r.conversation_id===id;
   const resRow=(k,r)=>k.startsWith(account+'|')&&safeRow(r);
   const validContainers=d=>{
     if(!scoped(d,'cae.containers.v2')||!Array.isArray(d.items))return false;
     const used=new Set(),keys=new Set();
     for(const r of d.items){
       if(!dict(r))return false;
       const s=P.containerSpec(r.type,r.id,r.display_name);
       if(!s||s.id!==r.id||s.namespace!==r.namespace||r.directory!==(s.namespace?s.namespace+'/':'')+r.directory_name||
          !inside(prefix+'/'+r.directory+'/placeholder')||used.has(L.fold(r.directory))||keys.has(r.type+':'+r.id))return false;
       used.add(L.fold(r.directory));keys.add(r.type+':'+r.id);
     }
     return true;
   };
   const validChats=d=>scoped(d,P.workspaceSchema)&&dict(d.chats)&&Object.entries(d.chats).every(([k,r])=>chatRow(k,r));
   const validResources=d=>scoped(d,P.indexSchema)&&dict(d.chats)&&!Object.keys(d.chats).length&&dict(d.sources)&&dict(d.metadata)&&
     ['sources','metadata'].every(k=>Object.entries(d[k]).every(([id,r])=>resRow(id,r)));
   const rootValid=snaps.root.data?.schema==='cae.vault.v2'&&snaps.root.data.schema_version===2;
   const regValid=snaps.registration.data?.schema==='cae.workspace-registration.v2'&&
     snaps.registration.data.provider_id===P.providerId&&snaps.registration.data.account_id===account&&snaps.registration.data.prefix===prefix;
   const valid={root:rootValid,registration:regValid,chats:validChats(snaps.chats.data),resources:validResources(snaps.resources.data),containers:validContainers(snaps.containers.data)};
   // Unknown parsed schema may be a newer version; never downgrade it.
   const permitted=(kind,schema)=>!snaps[kind].data||snaps[kind].parseError||
     snaps[kind].data.schema===schema&&(!snaps[kind].data.account_id||snaps[kind].data.account_id===account);
   const conflictingScope=['registration','chats','resources','containers'].some(k=>snaps[k].data?.account_id&&snaps[k].data.account_id!==account);
   if(conflictingScope)issue('conflicting_control_owner');
   const fix=(kind,data,proofs=[])=>{
     repairs.push({kind,path:control[kind],before:snaps[kind].evidence,body:json(data),
       proofs:[...new Map(proofs.map(x=>[x.path,x])).values()]});
   };
   if(!rootValid){
     if(permitted('root','cae.vault.v2')&&(!snaps.root.data||snaps.root.data.schema_version===undefined||snaps.root.data.schema_version===2))
       fix('root',{schema:'cae.vault.v2',schema_version:2});
     else issue('unsupported_root_schema',control.root);
   }
   if(!regValid){
     if(permitted('registration','cae.workspace-registration.v2'))fix('registration',{schema:'cae.workspace-registration.v2',provider_id:P.providerId,account_id:account,prefix});
     else issue('unsupported_registration_schema',control.registration);
   }
   // The manifest is verified by maintenanceScope. Do not follow aliases or
   // use the old global index to infer any v2 record.
   const w=(await V.parentDirectory(dir,prefix+'/placeholder',false)).dir;
   async function walk(h,path,depth){
     if(depth>20)throw Error('Maintenance directory depth limit exceeded.');
     for await(const [name,item] of h.entries()){
       await check();
       if(depth===0&&name==='.cae')continue;
       const p=path+'/'+name;
       if(!inside(p))throw Error('Unsafe archive path in maintenance scan.');
       if(item.kind==='directory')await walk(item,p,depth+1);
       else if(item.kind==='file'){
         if(inventory.size>=30000)throw Error('Maintenance file count limit exceeded.');
         inventory.set(p,item);
         if(inventory.size%100===0)progress('Enumerated '+inventory.size+' files');
       }else throw Error('Unsupported filesystem entry.');
     }
   }
   await walk(w,prefix,0);
   const journal=L.journalDir(prefix);let journalDir=null;
   try{journalDir=(await V.parentDirectory(dir,journal+'/placeholder',false)).dir;}catch(e){if(e.name!=='NotFoundError')throw e;}
   let malformedJournal=false;
   if(journalDir)for await(const [name,h] of journalDir.entries()){
     await check();
     if(receipts.length>=1000000)throw Error('Maintenance recovery evidence limit exceeded; no changes made.');
     const id=/^tx-([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.json$/.exec(name)?.[1],path=journal+'/'+name;
     if(!id||h.kind!=='file'){malformedJournal=true;issue('unknown_journal_entry',path);continue;}
     const s=await snapshot(path,65536),d=s.data;
     if(!d||d.schema!=='cae.write-transaction.v2'||d.account_id!==account||d.id!==id||!inside(d.path)||
        typeof d.key!=='string'||!['prepared','data_ready','data_verified','index_committed','committed','aborted'].includes(d.phase)){
       malformedJournal=true;issue('invalid_journal_receipt',path);continue;
     }
     receipts.push({id,path,evidence:s.evidence,receiptEvidence:s.evidence,data:d,live:true});
     if(!terminal(d))issue('unresolved_transaction',path,d.phase);
   }
   // Archived receipts are still evidence. Verify each packed entry's exact
   // UTF-8 bytes and identity, and prefer a matching still-live duplicate.
   const maintenanceBase=prefix+'/.cae/maintenance',byId=new Map(receipts.map(r=>[r.id,r])),pendingRepairs=[];
   let histDir=null;try{histDir=(await V.parentDirectory(dir,maintenanceBase+'/placeholder',false)).dir;}catch(e){if(e.name!=='NotFoundError')throw e;}
   let historyFiles=0;
   if(histDir)for await(const [runName,runDir] of histDir.entries()){
     await check();
     if(!/^run-[a-f0-9-]{36}$/.test(runName)||runDir.kind!=='directory'){issue('unknown_maintenance_entry',maintenanceBase+'/'+runName);continue;}
     for await(const [name,h] of runDir.entries()){
       await check();
       if(++historyFiles>30000)throw Error('Maintenance history limit exceeded.');
       const path=maintenanceBase+'/'+runName+'/'+name;
       if(h.kind!=='file'||!inside(path)){issue('unknown_maintenance_entry',path);continue;}
       if(/^receipts-[a-f0-9-]{36}\.json$/.test(name)){
         const s=await snapshot(path),d=s.data;
         history.push([path,s.evidence]);
         if(d?.schema!=='cae.maintenance-receipts.v1'||d.account_id!==account||d.prefix!==prefix||!Array.isArray(d.entries)||d.entries.length>128){
           malformedJournal=true;issue('invalid_receipt_pack',path);continue;
         }
         for(const entry of d.entries){
           if(receipts.length>=1000000)throw Error('Maintenance recovery evidence limit exceeded; no changes made.');
           let t;try{t=JSON.parse(entry.text);}catch{}
           if(!validEvidence(entry.evidence)||typeof entry.text!=='string'||!equal(entry.evidence,{bytes:enc.encode(entry.text).byteLength,sha256:H.hex(enc.encode(entry.text))})||
              t?.schema!=='cae.write-transaction.v2'||t.account_id!==account||t.id!==entry.id||!inside(t.path)||!terminal(t)||typeof t.key!=='string'){
             malformedJournal=true;issue('invalid_packed_receipt',path,entry?.id||null);continue;
           }
           const prior=byId.get(entry.id);
           if(prior){
             if(!equal(prior.receiptEvidence,entry.evidence)){malformedJournal=true;issue('conflicting_receipt_copies',path,entry.id);}
             continue;
           }
           const row={id:entry.id,path,evidence:s.evidence,receiptEvidence:entry.evidence,data:t,live:false};
           byId.set(row.id,row);receipts.push(row);
         }
       }else if(/^[a-f0-9-]{36}\.repair\.json$/.test(name)){
         const s=await snapshot(path,65536),d=s.data;
         history.push([path,s.evidence]);
         if(d?.schema!=='cae.maintenance-repair.v1'||d.account_id!==account||d.prefix!==prefix||
            !Object.values(control).includes(d.path)||!['prepared','committed'].includes(d.phase)){
           issue('invalid_maintenance_repair_receipt',path);continue;
         }
         if(d.phase==='prepared'){
           const stem=path.slice(0,-'.repair.json'.length);
           if(d.staged!==stem+'.after.json'||d.backup!==(d.previous?stem+'.before.bin':null)||!validEvidence(d.intended)||
              d.previous!==null&&!validEvidence(d.previous)){issue('invalid_prepared_repair',path);continue;}
           const stage=await snapshot(d.staged);
           const backup=d.previous?await snapshot(d.backup):{evidence:null};
           if(!equal(stage.evidence,d.intended)||!equal(backup.evidence,d.previous)){
             issue('maintenance_repair_evidence_missing',path);continue;
           }
           pendingRepairs.push({path,evidence:s.evidence,data:d});
         }
       }
       // Other files are retained stage/backup/report data; no cleanup here.
     }
   }
   // New service-journal containers are verified one physical block at a
   // time. Retain exact IDs and evidence for duplicate/conflict detection;
   // explicit repair, unlike routine recovery, may read all historical data.
   if(typeof V.journalHistory==='function'&&root.CAEServiceJournal){
     for await(const block of V.journalHistory(dir,account,{check})){
       if(block.error){malformedJournal=true;issue('invalid_service_journal_block',block.path,block.error);continue;}
       history.push([block.path,block.evidence]);
       if(!block.indexed){malformedJournal=true;issue('unindexed_service_journal_block',block.path);}
       for(const entry of block.rows){
         if(byId.size>=1000000)throw Error('Maintenance recovery evidence limit exceeded; no changes made.');
         const t=JSON.parse(entry.text),prior=byId.get(t.id);
         if(prior){if(!equal(prior.receiptEvidence,entry.evidence)){malformedJournal=true;issue('conflicting_receipt_copies',block.path,t.id);}continue;}
         const row={id:t.id,path:block.path,evidence:block.evidence,receiptEvidence:entry.evidence,data:t,live:false};
         byId.set(row.id,row);receipts.push(row);
       }
     }
   }
   // Only last terminal receipt per kind/key/path can prove a current
   // committed payload. Older exact receipts are retained in packs.
   const groups=new Map();
   for(const r of receipts){
     const key=JSON.stringify([r.data.kind,r.data.key,r.data.path]);
     const list=groups.get(key)||[];list.push(r);groups.set(key,list);
   }
   for(const list of groups.values())list.sort(compareTx);
   // Preserve the most recent committed proof even after a later abort.
   // Tied timestamps with different receipts are not a trustworthy ordering.
   const last=[...groups.values()].flatMap(list=>{
     const committed=list.filter(r=>r.data.phase==='committed'),recent=committed.at(-1);
     if(!recent)return [];
     return committed.filter(r=>r.data.updated_at===recent.data.updated_at);
   }),byPayload=new Map();
   const purged=new Map();
   for(const p of last)if(['purge_chat','purge_file'].includes(p.data.kind)&&p.data.phase==='committed'&&p.data.intended===null&&validEvidence(p.data.previous)&&p.data.path.startsWith(prefix+'/Deleted/')){
     const key=p.data.kind+'|'+p.data.key,old=purged.get(key);if(!old||compareTx(p,old)>0)purged.set(key,p);
   }
   const supersededByPurge=r=>{
     if(!['chat','source'].includes(r.data.kind))return false;
     const p=purged.get((r.data.kind==='chat'?'purge_chat':'purge_file')+'|'+r.data.key);
     return p&&p.data.updated_at>r.data.updated_at&&!inventory.has(r.data.path);
   };
   for(const r of last)if(!supersededByPurge(r)&&r.data.phase==='committed'&&validEvidence(r.data.intended)&&['chat','metadata','source'].includes(r.data.kind)){
     const list=byPayload.get(r.data.path)||[];list.push(r);byPayload.set(r.data.path,list);
   }
   async function fileSnapshot(path){
     if(!fileCache.has(path)){await check();const h=inventory.get(path);if(!h)return null;fileCache.set(path,await h.getFile());}
     return fileCache.get(path);
   }
   async function fileEvidence(path){
     if(evidenceCache.has(path))return evidenceCache.get(path);
     const f=await fileSnapshot(path);if(!f)return null;
     const value={bytes:f.size,sha256:await V.digestStream(f)};
     await check();evidenceCache.set(path,value);return value;
   }
   async function receiptFor(path,kind,key=null){
     const ev=await fileEvidence(path);if(!ev)return null;
     const candidates=(byPayload.get(path)||[]).filter(r=>r.data.kind===kind&&(!key||r.data.key===key));
     if(!candidates.length||!candidates.every(r=>equal(ev,r.data.intended)&&r.data.key===candidates[0].data.key))return null;
     return candidates.at(-1);
   }
   const proofsFor=(r,path,ev)=>[{path,evidence:ev},{path:r.path,evidence:r.evidence}];
   const unresolvedKind=kind=>malformedJournal||receipts.some(r=>!terminal(r.data)&&
     (kind==='chats'?['chat','chat_index_record','purge_chat'].includes(r.data.kind):
      kind==='resources'?['source','metadata','index_record','purge_file'].includes(r.data.kind):
      r.data.kind==='control'&&r.data.path===control.containers));
   const pathType=path=>{
     const a=path.slice(prefix.length+1).replace(/^Archived\/Chats\//,'').split('/'),name=a.at(-1);
     if(a[0]==='Deleted'&&a[1]==='Files')return 'source';
     if(a[0]==='Deleted')return 'retained';
     if(a[0]==='_Library')return name==='_inventory.json'||name==='_download_report.json'?'metadata':'source';
     if(a[1]==='Sources'||a[1]==='deleted')return 'source';
     if(name==='_project.md'||name==='_sources.md'||a.length===1&&/^_(?:workspace_configuration\.(?:json|md)|personalization\.md|schedules\.md|archive_report\.md)$/.test(name))return 'metadata';
     if((a.length===2||a.length===3&&a[0]==='_GPTs')&&name.endsWith('.md')&&/\[[a-zA-Z0-9_-]{3,150}\]\.md$/.test(name))return 'chat';
     return 'unknown';
   };
   const headerCache=new Map();
   async function header(path){
     if(!headerCache.has(path))headerCache.set(path,await V.readChatHeader(await fileSnapshot(path)));
     return headerCache.get(path);
   }
   // Container recovery uses verified project metadata or verified chat
   // headers. Never allocate a different directory during repair.
   let containers=valid.containers?snaps.containers.data.items:null;
   if(!containers){
     const byKey=new Map(),byDir=new Map(),proofs=[];let blocked=unresolvedKind('containers');
     function add(type,id,label,directory,proof){
       const s=P.containerSpec(type,id,label);
       if(!s||!directory)return false;
       const name=s.namespace?directory.slice(s.namespace.length+1):directory;
       if(directory!==(s.namespace?s.namespace+'/':'')+name||name.includes('/'))return false;
       const short=name.split('_').at(-1);
       if(!short||!s.token.endsWith(short)||short.length<Math.min(8,s.token.length))return false;
       const key=type+':'+id,fold=L.fold(directory);
       if(byKey.has(key)&&byKey.get(key).directory!==directory||byDir.has(fold)&&byDir.get(fold)!==key)return false;
       if(!byKey.has(key))byKey.set(key,{type,id,display_name:s.label,namespace:s.namespace,directory_name:name,directory,short_id:short,
         previous_directories:[],remote_state:'unknown',local_state:'retained'});
       byDir.set(fold,key);proofs.push(...proof);return true;
     }
     for(const path of sorted(inventory.keys())){
       const rel=path.slice(prefix.length+1).split('/');
       if(rel.length===2&&rel[1]==='_project.md'){
         const r=await receiptFor(path,'metadata'),ev=await fileEvidence(path);
         const t=await (await fileSnapshot(path)).slice(0,32768).text();
         const id=/^\| Project ID \| \x60([^\x60]+)\x60 \|/m.exec(t)?.[1],owner=/^\| Workspace ID \| \x60([^\x60]+)\x60 \|/m.exec(t)?.[1],name=/^# Project: ([^\r\n]+)/m.exec(t)?.[1];
         if(!r||!P.isProject(id)||owner!==account||!add('project',P.canonical(id),name,rel[0],proofsFor(r,path,ev))){blocked=true;issue('container_identity_unverified',path);}
       }else if(pathType(path)==='chat'&&rel[0]!=='_Unassigned'){
         const h=await header(path),r=h&&await receiptFor(path,'chat',h.conversation_id),ev=r&&await fileEvidence(path);
         const type=rel[0]==='_GPTs'?'gpt':'project',id=type==='gpt'?P.gptId(h?.container_id):P.canonical(h?.project_id||P.projectFromHeader(h));
         const directory=type==='gpt'?rel.slice(0,2).join('/'):rel[0];
         if(!r||!id||!add(type,id,type==='gpt'?h.gpt:h.project,directory,proofsFor(r,path,ev))){blocked=true;issue('container_identity_unverified',path);}
       }
     }
     // A source-only directory is not enough to recover a project identity.
     for(const path of inventory.keys())if(pathType(path)==='source'&&!path.startsWith(prefix+'/_Library/')&&!byDir.has(L.fold(path.slice(prefix.length+1).split('/')[0]))){
       blocked=true;issue('source_container_unverified',path);
     }
     const prior=snaps.containers.data;
     // Keep every previously registered container, including empty projects.
     // A damaged record that cannot be matched blocks whole-index replacement.
     if(scoped(prior,'cae.containers.v2')&&Array.isArray(prior.items)){
       for(const old of prior.items){
         const key=old?.type+':'+old?.id,known=byKey.get(key);
         if(validContainers({schema:'cae.containers.v2',account_id:account,items:[old]})&&
            (!known||known.directory===old.directory)&&(!byDir.has(L.fold(old.directory))||byDir.get(L.fold(old.directory))===key)){
           byKey.set(key,old);byDir.set(L.fold(old.directory),key);
         }else if(!known||known.directory!==old?.directory){blocked=true;issue('prior_container_not_reconstructed',control.containers,key);}
       }
     }
     if(!blocked&&permitted('containers','cae.containers.v2')){
       containers=[...byKey.values()].sort((a,b)=>a.directory.localeCompare(b.directory));
       const d={schema:'cae.containers.v2',account_id:account,items:containers};
       if(!validContainers(d))throw Error('Reconstructed container registry invalid.');
       fix('containers',d,proofs);
     }else issue('container_registry_repair_blocked',control.containers);
   }
   const knownContainers=new Map((containers||[]).map(r=>[r.type+':'+r.id,r.directory]));
   async function chatCandidate(path){
     const h=await header(path);if(!h||!Number.isFinite(P.chatTimestamp(h.updated)))return null;
     const id=h.conversation_id,r=await receiptFor(path,'chat',id),ev=await fileEvidence(path);
     if(!r||!ev||!path.endsWith(' ['+id+'].md'))return null;
     const pid=P.canonical(h.project_id||P.projectFromHeader(h)),gpt=P.gptId(h.container_id);
     if(pid&&!P.isProject(pid))return null;
     const folder=gpt?knownContainers.get('gpt:'+gpt):pid?knownContainers.get('project:'+pid):'_Unassigned';
     const trash=V.trashInfo(prefix,path,h),arch=V.archiveInfo?.(prefix,path,h),logical=V.logicalChatPath?.(prefix,path)||trash?.original_path||path;
     if(!folder||logical.slice(0,logical.lastIndexOf('/'))!==prefix+'/'+folder)return null;
     return {id,row:{conversation_id:id,path,title:String(h.title||''),project_id:pid||'',archived:h.archived===true,
       gpt_id:gpt,gpt_name:h.gpt||null,updated:h.updated,updated_ms:P.chatTimestamp(h.updated),listed_updated_ms:null,
       exported:h.exported||null,created:h.created||null,sha256:ev.sha256,bytes:ev.bytes,saved_at:r.data.updated_at||null,...(trash||{}),...(arch||{}),...(h.local_restore_at&&Number.isFinite(Date.parse(h.local_restore_at))?{local_restore_at:h.local_restore_at}:{})},
       proofs:proofsFor(r,path,ev)};
   }
   let chatIndex=valid.chats?snaps.chats.data:null,resourceIndex=valid.resources?snaps.resources.data:null;
   if(!chatIndex){
     let blocked=!containers||unresolvedKind('chats');const chats=Object.create(null),proofs=[];
     for(const path of sorted(inventory.keys()))if(pathType(path)==='chat'||(byPayload.get(path)||[]).some(r=>r.data.kind==='chat')){
       const c=await chatCandidate(path);
       if(!c||Object.hasOwn(chats,c.id)){blocked=true;issue('chat_reconstruction_unverified',path);continue;}
       chats[c.id]=c.row;proofs.push(...c.proofs);
     }
     // A current receipt with no corresponding verified chat is evidence
     // of a missing or changed file. Do not silently drop it.
     for(const r of last)if(!supersededByPurge(r)&&r.data.phase==='committed'&&r.data.kind==='chat'&&
       (!chats[r.data.key]||chats[r.data.key].path!==r.data.path)){
       // A previous path from a relocation is superseded only if its same
       // conversation is verified at the new path and the old path is absent.
       if(chats[r.data.key]&&!inventory.has(r.data.path))continue;
       blocked=true;issue('chat_receipt_not_reconstructed',r.data.path);
     }
     const prior=snaps.chats.data;
     if(scoped(prior,P.workspaceSchema)&&dict(prior.chats)){
       for(const [id,old] of Object.entries(prior.chats)){
         if(!chats[id]||chats[id].path!==old?.path||!chatRow(id,old)||!equal(chats[id],old)){
           blocked=true;issue('prior_chat_not_reconstructed',old?.path||null,id);
         }else chats[id]={...old,conversation_id:id,path:chats[id].path};
       }
     }
     if(snaps.chats.evidence&&!Object.keys(chats).length&&snaps.chats.parseError){
       blocked=true;issue('empty_chat_reconstruction_unproven',control.chats);
     }
     if(!blocked&&permitted('chats',P.workspaceSchema)){
       chatIndex={schema:P.workspaceSchema,account_id:account,workspace:prefix.split('/').at(-1),created_at:null,updated_at:null,chats};
       fix('chats',chatIndex,proofs);
     }else issue('chat_index_repair_blocked',control.chats);
   }
   if(!resourceIndex){
     let blocked=!containers||unresolvedKind('resources'),sources=Object.create(null),metadata=Object.create(null);const proofs=[];
     for(const path of sorted(inventory.keys())){
       const type=pathType(path),rlist=(byPayload.get(path)||[]).filter(r=>['source','metadata'].includes(r.data.kind));
       if(!['source','metadata'].includes(type)&&!rlist.length)continue;
       // Some reports are direct control writes rather than resource records.
       // They remain intact and need not be invented as indexed originals.
       if(!rlist.length&&type==='metadata'&&path.endsWith('/_download_report.json'))continue;
       const kind=rlist[0]?.data.kind||type,r=await receiptFor(path,kind),ev=await fileEvidence(path);
       if(!r||!r.data.key.startsWith(account+'|')||rlist.some(x=>x.data.kind!==kind)){
         blocked=true;issue('resource_reconstruction_unverified',path);continue;
       }
       const key=r.data.key,common={path,sha256:ev.sha256,bytes:ev.bytes,saved_at:r.data.updated_at||null};
       if(kind==='source'){
         const trashed=path.startsWith(prefix+'/Deleted/Files/'),original=trashed?prefix+'/'+path.slice((prefix+'/Deleted/Files/').length):path;
         const identity=P.maintenanceSourceIdentity?.(key,original,prefix,account,containers||[]);
         if(trashed&&r.data.previous_path!==original){blocked=true;issue('trash_resource_identity_unverified',path);continue;}
         if(!identity||Object.hasOwn(sources,key)){blocked=true;issue('source_identity_unverified',path);continue;}
         sources[key]={...common,...identity,stored_filename:path.split('/').at(-1),name:null,original_filename:null,
           category:null,remote_fingerprint:null,transaction_id:r.id,recovered_evidence:'committed_receipt',...(trashed?{original_path:original,deleted_at:r.data.updated_at,deletion_evidence:'presumed_deleted'}:r.data.previous_path?.startsWith(prefix+'/Deleted/Files/')?{local_restore_at:r.data.updated_at}:{})};
       }else{
         if(Object.hasOwn(metadata,key)){blocked=true;issue('duplicate_metadata_identity',path);continue;}
         metadata[key]=common;
       }
       proofs.push(...proofsFor(r,path,ev));
     }
     for(const r of last)if(!supersededByPurge(r)&&r.data.phase==='committed'&&['source','metadata'].includes(r.data.kind)&&
       (r.data.kind==='source'?sources:metadata)[r.data.key]?.path!==r.data.path){
       blocked=true;issue('resource_receipt_not_reconstructed',r.data.path);
     }
     const prior=snaps.resources.data;
     if(scoped(prior,P.indexSchema)){
       for(const kind of ['sources','metadata'])if(dict(prior[kind]))for(const [key,old] of Object.entries(prior[kind])){
         const next=kind==='sources'?sources:metadata,rec=next[key];
         if(!rec||rec.path!==old?.path||!resRow(key,old)||old.pending||!equal(rec,old)){
           blocked=true;issue('prior_resource_not_reconstructed',old?.path||null,key);
         }else next[key]={...rec,...old};
       }
       if(dict(prior.chats)&&Object.keys(prior.chats).length){blocked=true;issue('unexpected_chat_records_in_resource_index',control.resources);}
     }
     if(snaps.resources.evidence&&!Object.keys(sources).length&&!Object.keys(metadata).length&&snaps.resources.parseError){
       blocked=true;issue('empty_resource_reconstruction_unproven',control.resources);
     }
     if(!blocked&&permitted('resources',P.indexSchema)){
       resourceIndex={schema:P.indexSchema,account_id:account,created_at:null,updated_at:null,chats:{},sources,metadata};
       fix('resources',resourceIndex,proofs);
     }else issue('resource_index_repair_blocked',control.resources);
   }
   // Verify every indexed record before any compaction. Missing/edited/pending
   // data remain indexed and explicitly reported, never re-hashed as authority.
   const claimed=new Map(),referenced=new Set();
   async function verify(kind,key,r){
     if(r.transaction_id)referenced.add(r.transaction_id);
     if(r.purge_pending){referenced.add(r.purge_pending);issue('pending_trash_purge',r.path);}
     if(!inside(r.path)){issue('out_of_scope_index_record',null,key);return;}
     if(claimed.has(r.path)&&claimed.get(r.path)!==kind+':'+key)issue('duplicate_index_path',r.path);
     claimed.set(r.path,kind+':'+key);
     if(r.pending){issue('pending_source',r.path);return;}
     const ev=await fileEvidence(r.path);
     if(!ev){issue('indexed_file_missing',r.path);return;}
     if(!validEvidence(r)||!equal(ev,r)){issue('indexed_file_hash_mismatch',r.path);return;}
     if(kind==='chat'){
       const h=await header(r.path);
       if(h?.conversation_id!==key)issue('chat_header_identity_mismatch',r.path);
       const folder=r.gpt_id?knownContainers.get('gpt:'+r.gpt_id):r.project_id?knownContainers.get('project:'+r.project_id):'_Unassigned';
       const trash=V.trashInfo(prefix,r.path,r),logical=V.logicalChatPath?.(prefix,r.path)||trash?.original_path||r.path;
       if(trash&&(r.original_path!==trash.original_path||!V.trashInfo(prefix,r.path,h)||h.deleted_observed_at!==r.deleted_observed_at||h.deletion_evidence!==r.deletion_evidence))issue('trash_evidence_mismatch',r.path);
       if(!folder||logical.slice(0,logical.lastIndexOf('/'))!==prefix+'/'+folder)issue('chat_container_mismatch',r.path);
     }
   }
   if(chatIndex)for(const [id,r] of Object.entries(chatIndex.chats))await verify('chat',id,r);
   if(resourceIndex)for(const kind of ['sources','metadata'])for(const [key,r] of Object.entries(resourceIndex[kind]))await verify(kind,key,r);
   for(const path of sorted(inventory.keys()))if(!claimed.has(path)){
     const type=pathType(path);
     if(['chat','source','metadata'].includes(type)&&!path.endsWith('/_download_report.json'))issue('unindexed_archive_file',path,type);
   }
   // A conservative compaction only on a clean scoped archive, after all
   // reconstruction has been completed and verified in a separate review.
   const pack=[];
   if(conflictingScope)repairs.length=0;
   for(const r of pendingRepairs){
     const d=r.data,kind=Object.keys(control).find(k=>control[k]===d.path),now=snaps[kind]?.evidence;
     const proposed=repairs.find(x=>x.path===d.path);
     const proposedEvidence=proposed?{bytes:enc.encode(proposed.body).byteLength,sha256:H.hex(enc.encode(proposed.body))}:null;
     if(!conflictingScope&&(equal(now,d.intended)||equal(now,d.previous)&&equal(proposedEvidence,d.intended))){
       finalizations.push({path:r.path,evidence:r.evidence});
     }else issue('interrupted_repair_requires_review',r.path,d.path);
   }
   const hierarchical=!!(await snapshot(prefix+'/.cae/journal/transactions/state.json')).evidence;
   if(!hierarchical&&!repairs.length&&!finalizations.length&&!findings.length&&Object.values(valid).every(Boolean)){
     const retain=new Set(last.map(r=>r.id));
     for(const list of groups.values()){
       if(list.length<2||!terminal(list.at(-1).data))continue;
       retain.add(list.at(-1).id);
       for(const r of list)if(r.live&&terminal(r.data)&&!retain.has(r.id)&&!referenced.has(r.id))
         pack.push({id:r.id,path:r.path,evidence:r.evidence});
     }
   }
   pack.sort((a,b)=>a.path.localeCompare(b.path));
   const order=['root','registration','containers','chats','resources'];
   repairs.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind));
   findings.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
   finalizations.sort((a,b)=>a.path.localeCompare(b.path));
   history.sort((a,b)=>a[0].localeCompare(b[0]));
   const signature=H.hex(enc.encode(JSON.stringify({
     account,prefix,controls:Object.entries(snaps).map(([k,s])=>[k,s.evidence]),
     files:sorted(inventory.keys()).map(path=>[path,evidenceCache.get(path)||null]),
     receipts:receipts.map(r=>[r.id,r.path,r.evidence]).sort((a,b)=>a[0].localeCompare(b[0])),
     history,repairs:repairs.map(r=>[r.kind,r.before,H.hex(enc.encode(r.body))]),finalizations,findings,pack
   })));
   return {schema:'cae.maintenance-plan.v1',account_id:account,prefix,signature,repairs,finalizations,findings,pack,
     counts:{files:inventory.size,receipts:receipts.length,packed_receipts:receipts.filter(r=>!r.live).length,repairs:repairs.length,finalizations:finalizations.length,unresolved:findings.length,compact:pack.length}};
 }
 function summary(plan){
   return {schema:plan.schema,account_id:plan.account_id,prefix:plan.prefix,signature:plan.signature,counts:plan.counts,
     repairs:plan.repairs.map(({kind,path,before})=>({kind,path,before})),finalizations:plan.finalizations,findings:plan.findings,
     compact:plan.pack.map(({path,evidence})=>({path,evidence}))};
 }
 async function run(dir,account,reviewed,{check=()=>{},progress=()=>{}}={}){
   if(reviewed?.schema!=='cae.maintenance-plan.v1'||reviewed.account_id!==account||typeof reviewed.signature!=='string')
     throw Error('Review maintenance for this workspace first.');
   return V.withMaintenance(dir,account,async io=>{
     const guardCheck=async()=>{await check();await io.check();};
     const result={schema:'cae.maintenance-report.v1',account_id:account,prefix:io.prefix,reviewed_signature:reviewed.signature,complete:false,repairs:[],finalized:[],packs:[],findings:[]};
     try{
       const current=await build(dir,account,{check:guardCheck,progress});
       if(current.signature!==reviewed.signature)throw Error('Vault changed after review. Re-review before applying maintenance.');
       for(const r of current.repairs){
         progress('Repairing '+r.kind);await guardCheck();
         result.repairs.push(await io.replaceControl(r.path,r.before,r.body,r.proofs));
       }
       for(const row of current.finalizations){
         await guardCheck();result.finalized.push(await io.finishRepairReceipt(row));
       }
       for(let at=0;at<current.pack.length;at+=128){
         await guardCheck();progress('Packing journal receipts '+at+'/'+current.pack.length);
         result.packs.push(await io.packReceipts(current.pack.slice(at,at+128)));
       }
       const final=await build(dir,account,{check:guardCheck,progress});
       result.findings=final.findings;result.remaining_repairs=final.repairs.map(r=>r.path);
       result.complete=!final.findings.length&&!final.repairs.length&&!final.finalizations.length;
     }catch(e){result.error=fail(e);}
     result.report=await io.report(result);
     return result;
   });
 }
 return Object.freeze({build,summary,run});
};
if(typeof module!=='undefined'&&module.exports)module.exports={create};
if(root.ChatArchiveVault)root.ChatArchiveVaultMaintenance=create(root.ChatArchiveVault);
})(globalThis);
