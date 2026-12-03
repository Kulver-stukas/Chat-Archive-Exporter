/* Read-only retirement review. A report is evidence, not authorization.
 * This release candidate contains no legacy payload deletion API. */
(function(root){
'use strict';
const V=()=>root.ChatArchiveVault,A=()=>root.ChatArchiveLegacyV1;
const INDEX='ChatGPT/.chat-archive/index.json';
const dict=x=>x&&typeof x==='object'&&!Array.isArray(x);
const hash=x=>root.ChatArchiveHash.hex(new TextEncoder().encode(JSON.stringify(x)));
const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/i.test(x);
const equal=(a,b)=>Number.isSafeInteger(a?.bytes)&&a.bytes>=0&&a.bytes===b?.bytes&&validHash(a.sha256)&&a.sha256.toLowerCase()===String(b.sha256||'').toLowerCase();
async function review(dir,account,{check=()=>{},progress=()=>{}}={}){
  const v=V(),a=A(),P=v.storage;
  if(!P.validAccount(account))throw Error('Verified workspace required.');
  check();
  const o=await root.ChatArchiveVaultOnboarding.inspect(dir,account);
  if(o.state!=='completed'||o.session||o.legacy_state!=='present')throw Error('Complete migration of a verified legacy Workspace first.');
  const reg=await v.registeredWorkspace(dir,account);check();
  if(!reg||reg.prefix!==o.prefix)throw Error('Workspace registration changed.');
  const prefix=reg.prefix,cp=v.workspaceIndexPath(prefix),rp=P.resourceIndexPath(prefix);
  async function quiet(){
    check();await a.assertQuiet(dir);
    const claims=await v.inspectWriterClaims(dir);
    if(claims.some(c=>!c.workspaceId||c.workspaceId===account||c.bucket==='$registration')||(await v.inspectMaintenanceClaims(dir)).length)
      throw Error('Active or unresolved writer claims. Review again when the archive is idle.');
    check();
  }
  await quiet();await a.probe(dir,account);
  const before={legacy:await v.readJson(dir,INDEX),chats:await v.readJson(dir,cp),resources:await v.readJson(dir,rp)};
  check();
  if(!before.legacy||before.legacy.schema!=='cae.vault-index.v1'||!['sources','metadata','chats'].every(k=>dict(before.legacy[k])))
    throw Error('Verified legacy global index required.');
  if(before.chats?.schema!==P.workspaceSchema||before.chats.account_id!==account||!dict(before.chats.chats)||
     before.resources?.schema!==P.indexSchema||before.resources.account_id!==account||!dict(before.resources.sources)||!dict(before.resources.metadata))
    throw Error('Verified v2 indexes required.');
  await v.readIndex(dir,prefix,account);
  const raw=await a.inventory(dir,account,{check,progress});
  const sources=new Map(),oldControls=new Map(),folders=[],rows=[],seen=new Set(),blockers=[];
  for(const p of raw.source_prefixes){
    if(!P.validPrefix(p)||p===prefix||p.split('/')[1].startsWith('Workspace_')||!v.validPath(p+'/placeholder'))
      throw Error('Unsafe legacy prefix.');
    const foreign=['sources','metadata','chats'].some(k=>Object.entries(before.legacy[k]).some(([key,r])=>!key.startsWith(account+'|')&&r?.path?.startsWith(p+'/')));
    if(foreign)throw Error('Legacy folder contains another Workspace claim.');
    const ld=p+'/.workspace.json',cfg=p+'/_workspace_configuration.json';
    const l=await v.readJson(dir,ld),c=await v.readJson(dir,cfg);
    const owner=c?.active_scope?.account_id||c?.identity?.account_id;
    if((l?.account_id&&l.account_id!==account)||(owner&&owner!==account))throw Error('Conflicting legacy ownership.');
    oldControls.set(ld,hash(l));oldControls.set(cfg,hash(c));
    let h;try{h=(await v.parentDirectory(dir,p+'/placeholder',false)).dir;}catch(e){if(e?.name==='NotFoundError')continue;throw e;}
    folders.push({path:p,handle:h});
  }
  if(!folders.length)throw Error('No physical legacy Workspace found.');
  for(const row of raw.candidates){
    if(sources.has(row.source))sources.set(row.source,null);else sources.set(row.source,row);
  }
  const counts={files:0,bytes:0,identical_files:0,identical_bytes:0,retained_files:0,retained_bytes:0,missing_indexed:0};
  async function inspectFile(path,h){
    const file=await h.getFile();check();
    if(!Number.isSafeInteger(file.size)||file.size<0)throw Error('Invalid legacy file size.');
    const row=sources.get(path);
    const item={path,bytes:file.size,kind:row?.kind||'other',state:'retained',reason:'Metadata, control file or unindexed data: review required.'};
    if(row&&!row.ambiguous&&!row.pending&&equal(row,{bytes:file.size,sha256:row.sha256})){
      item.id=row.id;
      const target=row.kind==='resource'?before.resources.sources[account+'|'+row.id]:before.chats.chats[row.id];
      if(target&&(!target.pending&&!target.deleted_at&&!target.deleted_observed_at)&&v.validPath(target.path)&&target.path.startsWith(prefix+'/')&&!target.path.startsWith(prefix+'/Deleted/')){
        item.target=target.path;
        const sameIdentity=row.kind==='chat'?target.conversation_id===row.id:target.file_id===row.job.fileId&&(target.project_id||null)===(row.job.projectId||null);
        if(sameIdentity&&equal(row,target)){
          const loc=await v.lookupFile(dir,target.path);check();
          if(loc&&typeof h.isSameEntry==='function'&&!await h.isSameEntry(loc.handle)){
            const srcHash=await v.digestStream(file);check();
            item.sha256=srcHash;
            const tf=await loc.handle.getFile(),targetHash={bytes:tf.size,sha256:await v.digestStream(tf)};
            check();
            if(equal(row,{bytes:file.size,sha256:srcHash})&&equal(target,targetHash)){
              item.state='identical_verified';item.reason='Exact indexed v1/v2 identity and byte match.';
              item.target_sha256=targetHash.sha256;
            }else item.reason='Source or target checksum differs from its index.';
          }else item.reason='Target is missing or distinct file identity could not be verified.';
        }else item.reason='Current v2 revision or identity differs; retain historical copy.';
      }else item.reason='No verified active v2 counterpart.';
    }else if(row)item.reason='Legacy record pending, ambiguous or missing checksum/size evidence.';
    else if(sources.has(path))item.reason='Multiple index claims for this path.';
    counts.files++;counts.bytes+=file.size;
    if(!Number.isSafeInteger(counts.bytes))throw Error('Legacy archive exceeds safe byte-count range.');
    if(item.state==='identical_verified'){counts.identical_files++;counts.identical_bytes+=file.size;}
    else{counts.retained_files++;counts.retained_bytes+=file.size;}
    rows.push(item);seen.add(path);
    if(counts.files%20===0)progress('Reviewed '+counts.files+' legacy files');
  }
  let entries=0;
  async function walk(h,path,depth){
    if(depth>20)throw Error('Legacy directory depth exceeds review limit.');
    for await(const [name,child] of h.entries()){
      check();if(++entries>30000)throw Error('Legacy review exceeds 30,000 entries.');
      const p=path+'/'+name;
      if(!v.validPath(p)||name==='.cae'||name==='.chat-archive')throw Error('Unsafe or ambiguous legacy tree entry: '+p);
      if(child.kind==='directory')await walk(child,p,depth+1);
      else if(child.kind==='file')await inspectFile(p,child);
      else throw Error('Unknown filesystem entry.');
    }
  }
  for(const folder of folders)await walk(folder.handle,folder.path,0);
  for(const [path,row] of sources)if(!seen.has(path)){counts.missing_indexed++;rows.push({path,kind:row?.kind||'ambiguous',state:'missing',reason:'Indexed path not found in legacy tree.'});}
  // Stable indexes do not freeze external editors or legacy writers.
  await quiet();await a.probe(dir,account);
  const after=await v.registeredWorkspace(dir,account);
  if(after?.prefix!==prefix||hash(await v.readJson(dir,INDEX))!==hash(before.legacy)||
     hash(await v.readJson(dir,cp))!==hash(before.chats)||hash(await v.readJson(dir,rp))!==hash(before.resources))throw Error('Archive indexes changed; review again.');
  for(const [p,signature] of oldControls)if(hash(await v.readJson(dir,p))!==signature)throw Error('Legacy ownership evidence changed; review again.');
  check();
  const tx=await v.inspectTransactions(dir,account);
  if(!tx.complete||tx.counts.invalid||tx.counts.unresolved)blockers.push('Unresolved or incomplete v2 transaction evidence.');
  if(counts.retained_files||counts.missing_indexed)blockers.push('Legacy files or index records still require preservation or review.');
  if(raw.issues.length)blockers.push('Legacy inventory reported issues.');
  blockers.push('Destructive retirement is disabled until the cross-version writer exclusion and recovery tests pass.');
  rows.sort((x,y)=>x.path.localeCompare(y.path));
  check();
  return {schema:'cae.legacy-retirement-review.v1',account_id:account,target_prefix:prefix,source_prefixes:folders.map(x=>x.path).sort(),
    reviewed_at:new Date().toISOString(),counts,rows,issues:raw.issues,blockers,cleanup_enabled:false};
}
root.CAELegacyRetirement=Object.freeze({review});
})(globalThis);
