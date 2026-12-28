/* Vault storage shared by manual export and the opt-in sync worker. No network IO.
 * Files stay in the user-selected directory. The index is saved in that directory
 * rather than in Chrome-only storage, so reinstalls do not lose change tracking. */
(function (root) {
  'use strict';
  const defaultStorage=root.ChatArchiveStorageProfile||(typeof require==='function'?require('../providers/chatgpt/storage-profile.js'):null);
  if(!defaultStorage)throw Error('Storage profile unavailable.');
  const L=root.CAEVaultLayout||(typeof require==='function'?require('../contracts/vault-layout.js'):null);
  if(!L)throw Error('Vault layout contract unavailable.');
  // Trusted, bundled profiles only. The default instance preserves the exact
  // ChatGPT layout, local keys and legacy compatibility. No other provider is
  // registered by this factory alone. Jobs must still verify their scope.
  function createForProfile(storage,options={}){
  if(!storage||!/^[a-z][a-z0-9_-]{0,63}$/.test(storage.providerId||'')||
    !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(storage.folderName||'')||
    storage.claimDir!==L.providerClaimRoot(storage.providerId)||
    !['validAccount','validPrefix','registrationPath','resourceIndexPath','resourcePath','resourceKeys','workspaceSpec','containerSpec','knownProjects','sameChatRevision','chatTimestamp','chatFingerprint','projectFromHeader','canonical','isProject','gptId','maintenanceSourceIdentity'].every(k=>typeof storage[k]==='function'))throw Error('Invalid Vault storage profile.');
  const legacy=storage.providerId===defaultStorage.providerId;
  if(!legacy&&storage.folderName.toLowerCase()===defaultStorage.folderName.toLowerCase())throw Error('Provider archive namespace overlaps legacy storage.');
  if(!legacy&&typeof options.assertAllowed!=='function')throw Error('Explicit onboarding policy required for non-legacy storage.');
  const pathTools=()=>options.paths||root.ChatArchivePaths;
  const assertAllowed=(...args)=>legacy?root.ChatArchiveVaultOnboarding?.assertAllowed(...args):options.assertAllowed(...args);
  const localAccountKey=account=>legacy?account:JSON.stringify([storage.providerId,account]);
  const WORKSPACE_SCHEMA=storage.workspaceSchema;
  const DB_NAME = 'cae-vault-handles';
  const DB_STORE = 'settings';
  const DB_KEY = 'selected-directory';
  const encoder = new TextEncoder();
  function validPath(path) {
    if (typeof path !== 'string' || path.length > 2000 || path.includes('\\')) return false;
    const parts = path.split('/');
    return ((parts.length>=3&&parts[0]===storage.folderName)||(parts.length>=2&&parts[0]==='.cae')) && parts.every(p =>
      p && p !== '.' && p !== '..' && p.length <= 255 &&
      !/[\\/:*?"<>|\x00-\x1f]/.test(p) && !/[. ]$/.test(p) &&
      !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p));
  }
  function ensurePath(path) {
    if (!validPath(path)) throw new Error('Unsafe Vault path.');
    return path.split('/');
  }
  const isMissing = e => e?.name === 'NotFoundError';
  const forbiddenName = e => e?.name === 'TypeError' && /name is not allowed|invalid.+name/i.test(String(e?.message || ''));
  const unsupportedNameError = () => Object.assign(new Error('File System Access rejected the source filename and its inert alias. Original name remains in the task metadata.'),{code:'UNSUPPORTED_FILENAME'});
  function safeSourceFallback(path) {
    const parts = ensurePath(path), filename = parts.pop();
    // Do not assume which extension or basename Chrome rejected. The explicit
    // inert suffix is stable and does not change the underlying original bytes.
    parts.push(pathTools().inertFilename(filename));
    const result = parts.join('/');ensurePath(result);return result;
  }
  async function parentDirectory(rootHandle, path, create = false) {
    const parts = ensurePath(path);
    let dir = rootHandle;
    for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create });
    return { dir, filename: parts.at(-1) };
  }
  async function lookupFile(rootHandle, path) {
    try {
      const { dir, filename } = await parentDirectory(rootHandle, path, false);
      return { dir, handle: await dir.getFileHandle(filename, { create: false }), filename };
    } catch (e) { if (isMissing(e)) return null; throw e; }
  }
  function newIndex(account) {
    return { schema: storage.indexSchema, account_id:account, created_at: new Date().toISOString(),
      updated_at: null, sources: Object.create(null), chats: Object.create(null), metadata: Object.create(null) };
  }
  async function digestStream(file) {
    const digest = new ChatArchiveHash.Sha256();
    if (typeof file.stream !== 'function') throw new Error('File streaming is unavailable.');
    const reader = file.stream().getReader();
    try {
      while (true) {
        const item = await reader.read();
        if (item.done) break;
        digest.update(item.value);
      }
      return digest.hex();
    } finally { reader.releaseLock(); }
  }
  async function jsonSnapshot(rootHandle,path){
    for(let attempt=0;attempt<3;attempt++){
      try{
        const loc=await lookupFile(rootHandle,path);if(!loc)return {data:null,evidence:null};
        const file=await loc.handle.getFile();
        if(file.size>L.controlMaxBytes)throw Error('Control file exceeds the 16 MiB safety limit.');
        // Parse and hash one immutable byte snapshot, not two reads of File.
        const raw=new Uint8Array(await file.arrayBuffer());
        return {data:JSON.parse(new TextDecoder().decode(raw)),evidence:incomingEvidence(raw)};
      }catch(e){
        if(attempt===2||!retryableSnapshot(e))throw e;
      }
    }
  }
  function retryableSnapshot(e){return ['NotReadableError','InvalidStateError','NotFoundError'].includes(e?.name)||
    /state cached in an interface object|changed since it was read/i.test(String(e?.message||''));}
  async function readIndex(rootHandle,prefix,account,snapshot=false){
    if(!storage.validPrefix(prefix)||!storage.validAccount(account))throw Error('Scoped resource index required.');
    const state=await jsonSnapshot(rootHandle,L.resourceIndex(prefix));
    const data=state.data||newIndex(account);
    if(data.schema!==storage.indexSchema||data.account_id!==account||
       !['sources','metadata'].every(k=>data[k]&&typeof data[k]==='object'&&!Array.isArray(data[k])))
      throw Error('Invalid workspace resource index; maintenance required.');
    for(const k of ['sources','metadata']){
      data[k]=Object.assign(Object.create(null),data[k]);
      for(const [key,r] of Object.entries(data[k]))if(!key.startsWith(account+'|')||!validPath(r?.path)||!r.path.startsWith(prefix+'/'))
        throw Error('Resource index contains an out-of-scope record.');
    }
    data.chats=Object.create(null); // compatibility shape for controllers, never v1 authority
    return snapshot?{data,evidence:state.evidence}:data;
  }
  // A guard is cooperative, not an OS-wide compare-and-swap. Check both
  // ownership and exact previous bytes at the last available commit boundary.
  const sameEvidence=(a,b)=>a===null&&b===null||!!a&&!!b&&a.bytes===b.bytes&&a.sha256===b.sha256;
  const stale=()=>guardError('VAULT_STALE','Vault changed since preflight; stale commit refused. Review any unfinished transaction before retrying.');
  async function evidence(file){return {bytes:file.size,sha256:await digestStream(file)};}
  async function pathEvidence(rootHandle,path){
    const loc=await lookupFile(rootHandle,path);return loc?evidence(await loc.handle.getFile()):null;
  }
  const incomingBytes=x=>typeof x==='string'?encoder.encode(x):x instanceof Uint8Array?x:
    x instanceof ArrayBuffer?new Uint8Array(x):ArrayBuffer.isView(x)?new Uint8Array(x.buffer,x.byteOffset,x.byteLength):null;
  const incomingEvidence=x=>({bytes:x.byteLength,sha256:ChatArchiveHash.hex(x)});
  async function expectPath(rootHandle,path,expected){
    if(!sameEvidence(await pathEvidence(rootHandle,path),expected))throw stale();
  }
  async function writePhysical(rootHandle,path,contents,{expected,check=async()=>{}}={}){
    ensurePath(path);
    const incoming=incomingBytes(contents);if(!incoming)throw Error('Unsupported Vault write payload.');
    const intended=incomingEvidence(incoming);
    await check();
    const prior=await lookupFile(rootHandle,path);
    const before=prior?await evidence(await prior.handle.getFile()):null;
    if(expected!==undefined&&!sameEvidence(before,expected))throw stale();
    if(sameEvidence(before,intended))return prior.handle;
    const loc=prior||await parentDirectory(rootHandle,path,true);
    await check();
    const handle=prior?.handle||await loc.dir.getFileHandle(loc.filename,{create:true});
    const empty=incomingEvidence(new Uint8Array(0)),baseline=before||empty;
    // A newly created handle must be empty. Never remove an uncertain file.
    if(!sameEvidence(await evidence(await handle.getFile()),baseline))throw stale();
    let stream=null,closeStarted=false;
    try{
      // Exclusive mode where supported; older Chromium can ignore this
      // option. The shared guard and revision checks remain mandatory.
      stream=await handle.createWritable({mode:'exclusive'});
      await stream.write(incoming);
      await check();
      await expectPath(rootHandle,path,baseline);
      closeStarted=true;await stream.close();stream=null;
      await check();
      if(!sameEvidence(await pathEvidence(rootHandle,path),intended))
        throw guardError('VAULT_DISK_VERIFY','Saved file failed read-back verification. Its transaction is unresolved; inspect before retrying.');
    }catch(e){
      try{await stream?.abort();}catch{}
      // Only a positively identified newly created empty placeholder can be
      // removed, before any attempted swap and while the guard is intact.
      if(!prior&&!closeStarted&&!['VAULT_STALE','VAULT_BUSY','VAULT_GUARD_UNAVAILABLE'].includes(e.code)&&e.name!=='NoModificationAllowedError'){
        try{
          await check();const current=await lookupFile(rootHandle,path);
          if(current&&(current.handle===handle||await current.handle.isSameEntry?.(handle))&&
             sameEvidence(await evidence(await current.handle.getFile()),empty))await current.dir.removeEntry(current.filename);
        }catch{}
      }
      if(e?.name==='NoModificationAllowedError')throw guardError('VAULT_BUSY','Another writable stream is open for this file.');
      throw e;
    }
    return handle;
  }
  async function commitIndexFile(rootHandle,path,data,expected,check,guard,tx){
    const beforeDate=data.updated_at;
    data.updated_at=new Date().toISOString();
    try{
      const content=JSON.stringify(data,null,2)+'\n',incoming=encoder.encode(content);
      if(incoming.byteLength>16*1024*1024)throw Error('Vault index is too large to update; no further files should be downloaded.');
      const payloadVerified=tx?.data.phase==='data_verified'&&tx.data.path!==path;
      if(payloadVerified)await expectPath(rootHandle,tx.data.path,tx.data.intended);
      await advanceTransaction(rootHandle,guard,tx,tx?.data.phase,{index_commit:{path,previous:expected,intended:incomingEvidence(incoming)}});
      await writePhysical(rootHandle,path,incoming,{expected,check});
      if(payloadVerified&&!sameEvidence(await pathEvidence(rootHandle,tx.data.path),tx.data.intended))
        throw guardError('VAULT_DISK_VERIFY','Indexed payload changed during commit; transaction remains unresolved.');
    }catch(e){data.updated_at=beforeDate;throw e;}
  }
  async function saveIndex(rootHandle,prefix,data,expected,check,guard,tx){
    await commitIndexFile(rootHandle,L.resourceIndex(prefix),data,expected,check,guard,tx);
  }
  // V1-compatible transaction evidence, outside the visible Workspace tree.
  // No archive content, tokens, remote URLs or raw provider payloads.
  const journalPath=(prefix,id)=>{
    if(!storage.validPrefix(prefix)||!validUUID(id))throw Error('Invalid Vault transaction identity.');
    return L.journalDir(prefix)+'/tx-'+id+'.json';
  };
  const projectEvidence=r=>r?{bytes:Number.isSafeInteger(r.bytes)?r.bytes:null,
    sha256:/^[a-f0-9]{64}$/i.test(r.sha256||'')?r.sha256:null}:null;
  function safeJournalKey(key){return String(key||'').replace(/https?:\/\/\S+/gi,'[URL omitted]').slice(0,2000);}
  async function advanceTransaction(rootHandle,guard,tx,phase,extra={}){
    if(!tx)return;
    const check=()=>checkSharedGuard(rootHandle,guard,tx.data.account_id);
    await check();
    const data={...tx.data,...extra,phase,updated_at:new Date().toISOString()};
    const content=JSON.stringify(data,null,2)+'\n';
    if(encoder.encode(content).byteLength>64*1024)throw Error('Transaction receipt exceeds safety limit.');
    await writePhysical(rootHandle,tx.path,content,{expected:tx.evidence,check});
    tx.evidence=incomingEvidence(encoder.encode(content));tx.data=data;
    await traceEvent(guard.trace,'transaction',{transactionId:data.id,kind:data.kind,phase});
  }
  async function beginTransaction(rootHandle,guard,{kind,key,path,previous=null,intended=null,previous_path=null}){
    if(!guard)return null;
    await checkSharedGuard(rootHandle,guard);
    ensurePath(path);
    const id=root.crypto.randomUUID(),account=guard.workspaceId;
    const tx={path:journalPath(guard.prefix,id),evidence:null,data:{schema:'cae.write-transaction.v2',id,
      account_id:account,operation_id:guard.operationId,operation:guard.operation,job_id:guard.jobId||null,kind,
      key:safeJournalKey(key),path,previous_path,previous:projectEvidence(previous),
      intended:projectEvidence(intended),created_at:new Date().toISOString()}};
    await advanceTransaction(rootHandle,guard,tx,'prepared');return tx;
  }
  async function resumeSourceTransaction(rootHandle,guard,rec,key){
    if(!guard||!rec?.transaction_id)return null;
    const path=journalPath(guard.prefix,rec.transaction_id),loc=await lookupFile(rootHandle,path);
    if(!loc)throw guardError('VAULT_JOURNAL','Source transaction receipt is missing; preserve for recovery.');
    const file=await loc.handle.getFile();if(file.size>64*1024)throw Error('Transaction receipt exceeds safety limit.');
    const data=JSON.parse(await file.text());
    if(data?.schema!=='cae.write-transaction.v2'||data.account_id!==guard.workspaceId||data.id!==rec.transaction_id||
       data.kind!=='source'||data.key!==safeJournalKey(key)||data.path!==rec.path)
      throw guardError('VAULT_JOURNAL','Source transaction receipt does not match the indexed identity.');
    return {path,data,evidence:await evidence(file)};
  }
  // Portable settings, sync configuration and activity receipts already use
  // the same local + shared guard. Route their writes through the same verified
  // file boundary and journal. Standalone fixtures may seed files unguarded.
  async function writeFile(rootHandle,path,contents,options={}){
    const guard=coordinator.currentGuard(options.guardToken);
    if((options.requireGuard||options.guardToken)&&!guard)throw guardError('VAULT_GUARD_UNAVAILABLE','A shared writer guard is required.');
    if(!guard)return writePhysical(rootHandle,path,contents);
    await checkSharedGuard(rootHandle,guard,options.accountId);
    if(!guard.prefix){const reg=await registeredWorkspace(rootHandle,guard.workspaceId);if(!reg)throw Error('Workspace is not initialized.');guard.prefix=reg.prefix;}
    if(!path.startsWith(guard.prefix+'/'))throw Error('Control write is outside verified v2 workspace.');
    const before=await pathEvidence(rootHandle,path),incoming=incomingBytes(contents);
    if(!incoming)throw Error('Unsupported Vault write payload.');
    const intended=incomingEvidence(incoming);
    if(sameEvidence(before,intended))return (await lookupFile(rootHandle,path)).handle;
    const tx=await beginTransaction(rootHandle,guard,{kind:'control',key:path,path,previous:before,intended});
    const handle=await writePhysical(rootHandle,path,incoming,{expected:before,check:()=>checkSharedGuard(rootHandle,guard,options.accountId)});
    await advanceTransaction(rootHandle,guard,tx,'committed');return handle;
  }
  function sourceFingerprint(job) {
    return JSON.stringify({ file_id: job.fileId, expected_bytes: job.expectedBytes ?? null,
      modified: job.sourceModifiedMs ?? null, remote_modified: job.remoteModifiedTime || null,
      location: job.sourceLocation || null });
  }
  function keyFor(accountId, job) {
    if (!accountId || !job?.key) throw new Error('Account and source identifiers are required for the Vault index.');
    return `${accountId}|${job.key}`;
  }
  // Conversation-list metadata is the preflight source of truth. The detail
  // endpoint must not be called just to learn whether a chat was updated.
  const {chatTimestamp,chatFingerprint,projectFromHeader}=storage;
  // The Markdown's `updated` is the archived conversation revision. `exported`
  // and File.lastModified are not remote revision markers.
  async function readChatHeader(file) {
    const head = await file.slice(0, 16384).text();
    const block = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(head)?.[1];
    if (!block) return null;
    const fields = Object.create(null);
    for (const line of block.split(/\r?\n/)) {
      const providerLine=/^provider:\s*(.+)$/.exec(line);
      if(providerLine){let id=providerLine[1];try{id=JSON.parse(id);}catch{}if(id!==storage.providerId||fields.provider)return null;fields.provider=id;continue;}
      const m = /^(title|updated|created|exported|conversation_id|project|project_id|archived|source|container_type|container_id|gpt|deleted_observed_at|deletion_evidence|archive_original_path|archive_observed_at|local_restore_at|capture_contract_revision|capture_conversation_complete):\s*(.+)$/.exec(line);
      if (!m) continue;
      try { fields[m[1]] = JSON.parse(m[2]); } catch { return null; }
    }
    if (!fields.conversation_id || typeof fields.updated !== 'string'||(!legacy&&!fields.provider)) return null;
    return fields;
  }
  function logicalChatPath(prefix,path){
    if(typeof path!=='string'||!path.startsWith(prefix+'/')||!validPath(path))return null;
    let rel=path.slice(prefix.length+1);
    if(rel.startsWith('Deleted/Chats/'))rel=rel.slice('Deleted/Chats/'.length);
    if(rel.startsWith('Archived/Chats/'))rel=rel.slice('Archived/Chats/'.length);
    const parts=rel.split('/');
    if(!(parts.length===2&&!['_Library','Deleted','Archived','.cae','_GPTs'].includes(parts[0])||parts.length===3&&parts[0]==='_GPTs')||!parts.at(-1).endsWith('.md'))return null;
    return prefix+'/'+rel;
  }
  function archiveInfo(prefix,path,record){
    const rel=path.slice(prefix.length+1).replace(/^Deleted\/Chats\//,'');
    const original=logicalChatPath(prefix,path);
    if(!original||!rel.startsWith('Archived/Chats/')||record?.archived!==true||record.archive_original_path!==original||!Number.isFinite(Date.parse(record.archive_observed_at)))return null;
    return {archive_original_path:original,archive_observed_at:record.archive_observed_at};
  }
  function trashInfo(prefix,path,record){
    const base=prefix+'/Deleted/Chats/';
    if(typeof path!=='string'||!path.startsWith(base)||!record||
       !['provider_flag','user_confirmed','presumed_deleted'].includes(record.deletion_evidence)||
       typeof record.deleted_observed_at!=='string'||!Number.isFinite(Date.parse(record.deleted_observed_at))||!logicalChatPath(prefix,path))return null;
    return {original_path:prefix+'/'+path.slice(base.length),deleted_observed_at:record.deleted_observed_at,deletion_evidence:record.deletion_evidence};
  }
  function withChatFields(text,updates,remove=[]){
    const eol=text.startsWith('---\r\n')?'\r\n':'\n',m=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
    if(!m)throw Error('Invalid Markdown header.');
    const names=new Set([...Object.keys(updates),...remove]);
    const lines=m[1].split(/\r?\n/).filter(line=>!names.has(line.split(':',1)[0]));
    for(const [k,v] of Object.entries(updates))lines.push(k+': '+JSON.stringify(v));
    return '---'+eol+lines.join(eol)+eol+'---'+(m[0].endsWith(eol)?eol:'')+text.slice(m[0].length);
  }
  function lifecycleText(prefix,target,text,previous){
    const original=logicalChatPath(prefix,target),archived=target.startsWith(prefix+'/Archived/Chats/')||target.startsWith(prefix+'/Deleted/Chats/Archived/Chats/');
    if(archived&&original){
      return withChatFields(text,{archive_original_path:original,archive_observed_at:previous?.archive_original_path===original&&Number.isFinite(Date.parse(previous.archive_observed_at))?previous.archive_observed_at:new Date().toISOString()});
    }
    return text;
  }
  function previousListMarker(fingerprint, id) {
    try {
      const marker = JSON.parse(fingerprint);
      return marker?.id === id && Number.isFinite(marker.updated_ms) ? marker : null;
    } catch { return null; }
  }
  async function matchesChatFile(handle, record) {
    const file = await handle.getFile();
    if (!Number.isFinite(record?.bytes) || file.size !== record.bytes || !/^[0-9a-f]{64}$/i.test(record?.sha256 || '')) return false;
    // Hash on every chat preflight. Disk timestamps are never a version check;
    // additionally this detects same-size local edits with preserved mtime.
    return (await digestStream(file)) === record.sha256;
  }
  // Actual observations are separate from the index and from capture currency.
  // Index signature includes scope-relevant metadata as well as exact bytes.
  const chatCheckKey=r=>r?ChatArchiveHash.hex(encoder.encode(JSON.stringify([r.path,r.sha256,r.bytes,r.conversation_id,r.updated,r.capture_contract_revision??null,r.archived,r.project_id,r.gpt_id,r.local_restore_at,r.deleted_observed_at,r.purge_pending]))):null;
  async function inspectChatIntegrity(rootHandle,prefix,id,r){
    if(!logicalChatPath(prefix,r.path)||r.path.startsWith(prefix+'/Deleted/')||!Number.isSafeInteger(r.bytes)||r.bytes<0||! /^[a-f0-9]{64}$/i.test(r.sha256||''))return {integrity:'evidence_mismatch'};
    if(r.bytes>12*1024*1024)return {integrity:'unverified',reason:'size_limit'};
    try{
      const loc=await lookupFile(rootHandle,r.path);if(!loc)return {integrity:'missing'};
      const file=await loc.handle.getFile();if(file.size!==r.bytes||await digestStream(file)!==r.sha256)return {integrity:'modified'};
      const bound=await readChatHeader(file);if(!bound)return {integrity:'header_unreadable'};
      if(bound.conversation_id!==id||!Number.isFinite(Date.parse(r.updated))||Date.parse(bound.updated)!==Date.parse(r.updated)||r.capture_contract_revision&&(bound.capture_contract_revision!==r.capture_contract_revision||bound.capture_conversation_complete!==true))return {integrity:'evidence_mismatch'};
      const h=(await file.slice(0,65536).text()).match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
      const flags=[...(h||'').matchAll(/^capture_(?:complete|conversation_complete|resources_complete|metadata_complete|resource_references_complete|resource_inventory_complete): (true|false)\r?$/gm)].map(m=>m[1]);
      const read=k=>{const rows=[...(h||'').matchAll(new RegExp('^capture_'+k+': (true|false|null)\\r?$','gm'))];return rows.length===1?rows[0][1]==='true'?true:rows[0][1]==='false'?false:null:null;};
      const coverage=h?{conversation:read('conversation_complete'),resources:read('resources_complete'),metadata:read('metadata_complete'),references:read('resource_references_complete'),inventory:read('resource_inventory_complete'),originals:read('resource_originals_verified')}:null;
      return {integrity:'verified',capture:flags.includes('false')?false:flags.length>=3&&flags.every(x=>x==='true')?true:null,coverage};
    }catch{return {integrity:'check_failed'};}
  }
  // Bounded sample. A skipped row is NOT a negative observation. Do not advance
  // its check timestamp, including when the aggregate byte budget is exceeded.
  async function sampleChatIntegrity(rootHandle,prefix,records,capture=null,coverage=null,order=null){
    const result=Object.create(null);let count=0,budget=0;
    const rows=Object.entries(records||{}).filter(([,r])=>r&&!r.deleted_observed_at&&!r.deleted&&!r.purge_pending).sort((a,b)=>order?(order.get(a[0])??0)-(order.get(b[0])??0)||a[0].localeCompare(b[0]):(Date.parse(b[1].updated)||0)-(Date.parse(a[1].updated)||0)||a[0].localeCompare(b[0]));
    for(const [id,r] of rows){
      if(count>=32)break;
      if(Number.isSafeInteger(r.bytes)&&r.bytes>=0&&r.bytes<=12*1024*1024){if(budget+r.bytes>32*1024*1024)continue;budget+=r.bytes;}
      count++;const v=await inspectChatIntegrity(rootHandle,prefix,id,r);result[id]=v.integrity;if(capture&&v.capture!=null)capture[id]=v.capture;if(coverage&&v.coverage)coverage[id]=v.coverage;
    }
    return result;
  }
  function workspaceIndexPath(prefix) {
    const path = storage.resourcePath(prefix,'chats');
    ensurePath(path);
    if (path.split('/').length !== 4) throw new Error('Invalid workspace directory.');
    return path;
  }
  async function readWorkspaceIndex(rootHandle,prefix,accountId,snapshot=false){
    const state=await jsonSnapshot(rootHandle,workspaceIndexPath(prefix));
    const data=state.data||{schema:WORKSPACE_SCHEMA,account_id:accountId,workspace:prefix.split('/').at(-1),
      created_at:new Date().toISOString(),updated_at:null,chats:Object.create(null)};
    if(data.schema!==WORKSPACE_SCHEMA||data.account_id!==accountId||!data.chats||typeof data.chats!=='object'||Array.isArray(data.chats))
      throw Error('Invalid workspace chat index; maintenance required.');
    data.chats=Object.assign(Object.create(null),data.chats);
    for(const [id,r] of Object.entries(data.chats))
      if(r?.conversation_id!==id||!validPath(r.path)||!r.path.startsWith(prefix+'/'))throw Error('Chat index contains an out-of-scope record.');
    return snapshot?{data,evidence:state.evidence}:data;
  }
  async function registeredWorkspace(rootHandle,account){
    const row=await readJson(rootHandle,L.workspaceRegistration(storage.providerId,account));
    if(!row)return null;
    if(row.schema!=='cae.workspace-registration.v2'||row.provider_id!==storage.providerId||row.account_id!==account||!storage.validPrefix(row.prefix)||!validPath(L.workspaceManifest(row.prefix)))
      throw Error('Invalid v2 workspace registration; maintenance required.');
    const manifest=await readJson(rootHandle,L.workspaceManifest(row.prefix));
    if(manifest?.schema!=='cae.workspace.v2'||manifest.account_id!==account||manifest.provider_id!==storage.providerId||manifest.prefix!==row.prefix)
      throw Error('Workspace registration and manifest disagree; maintenance required.');
    return row;
  }
  // Read only the indexed canonical Markdown. No UI-supplied paths, no
  // provider fetch, no implicit migration, repair, restore or write.
  async function readArchivedChat(rootHandle,account,id){
    const fail=message=>Object.assign(Error(message),{code:'LOCAL_ARCHIVE_UNAVAILABLE'});
    if(!storage.validAccount(account)||typeof id!=='string'||!/^[a-zA-Z0-9-]{10,100}$/.test(id))throw fail('Invalid local conversation identity.');
    const reg=await registeredWorkspace(rootHandle,account);
    if(!reg)throw fail('No registered Vault for this workspace.');
    const idx=await readWorkspaceIndex(rootHandle,reg.prefix,account),rec=idx.chats[id];
    if(!rec||rec.deleted_observed_at||rec.purge_pending||rec.path.startsWith(reg.prefix+'/Deleted/')||!logicalChatPath(reg.prefix,rec.path))throw fail('No eligible canonical local conversation.');
    if(!Number.isSafeInteger(rec.bytes)||rec.bytes<1||rec.bytes>12*1024*1024||!/^[a-f0-9]{64}$/.test(rec.sha256||''))throw fail('Local conversation lacks bounded checksum evidence.');
    const loc=await lookupFile(rootHandle,rec.path);
    if(!loc)throw fail('Indexed local conversation is missing.');
    const blob=await loc.handle.getFile();
    if(blob.size!==rec.bytes||await digestStream(blob)!==rec.sha256)throw fail('Local conversation differs from the indexed bytes.');
    const header=await readChatHeader(blob);
    if(!header||header.conversation_id!==id||header.deleted_observed_at||!Number.isFinite(Date.parse(rec.updated))||Date.parse(header.updated)!==Date.parse(rec.updated))throw fail('Local conversation header is not eligible.');
    const current=(await readWorkspaceIndex(rootHandle,reg.prefix,account)).chats[id];
    if(!current||current.path!==rec.path||current.updated!==rec.updated||!sameEvidence(current,rec)||current.deleted_observed_at||current.purge_pending||current.local_restore_at!==rec.local_restore_at)throw fail('Local conversation changed during read; retry.');
    return {blob,report:{schema:'cae.local-chat-export.v1',provider:storage.providerId,conversation_id:id,source:'vault_markdown',updated:rec.updated,bytes:rec.bytes,sha256:rec.sha256,local_restore:!!rec.local_restore_at,originals_included:false,content_preferences_applied:false,warning:'Exact saved Markdown, not a fresh provider export. Referenced originals are not included; content preferences and format conversion are not applied.'}};
  }
  async function providerDirectories(rootHandle){
    try{
      const dir=await rootHandle.getDirectoryHandle(storage.folderName,{create:false}),rows=[];
      for await(const [name,handle] of dir.entries()){if(rows.length>=2048)throw Error('Workspace directory limit exceeded.');rows.push({name,handle});}
      return rows;
    }catch(e){if(isMissing(e))return [];throw e;}
  }
  async function resolveWorkspacePrefix(rootHandle,preferred,accountId,identity){
    if(!storage.validAccount(accountId)||!storage.validPrefix(preferred))throw Error('Verified workspace ID required.');
    const reg=await registeredWorkspace(rootHandle,accountId);if(reg)return reg.prefix;
    const entries=await providerDirectories(rootHandle),matches=[];
    // Recover a registration interrupted after its new manifest was written.
    // Do not read any v1 index or infer ownership from a legacy directory.
    for(const {name,handle} of entries){
      if(handle.kind!=='directory'||!name.startsWith('Workspace_'))continue;
      const prefix=storage.folderName+'/'+name;
      const m=await readJson(rootHandle,L.workspaceManifest(prefix));
      if(m?.schema==='cae.workspace.v2'&&m.provider_id===storage.providerId&&m.account_id===accountId){
        if(m.prefix!==prefix)throw Error('Workspace manifest path mismatch.');
        matches.push(prefix);
      }
    }
    if(matches.length>1)throw Error('Duplicate v2 workspace manifests; maintenance required.');
    if(matches.length)return matches[0];
    const spec=storage.workspaceSpec(accountId,preferred.split('/').at(-1),identity);
    return storage.folderName+'/'+L.allocate({...spec,occupied:entries.map(x=>x.name)}).directory_name;
  }
  // Optional interoperability hint, never an authoritative Vault control.
  const OBSIDIAN_IGNORE = [
    '# CAE Vault: internal control files (optional Obsidian ignore plugin)',
    '# Edit freely. CAE creates this file only if absent.',
    '/.cae/',
    '/ChatGPT/.chat-archive/',
    '/ChatGPT/*/.cae/',
    '/ChatGPT/*/.workspace.json',
    '/ChatGPT/*/.sync.json',
    '/ChatGPT/*/.preferences.json',
    ''
  ].join('\n');
  async function ensureObsidianIgnore(rootHandle,check){
    await check();
    let w=null;
    try{
      try{await rootHandle.getFileHandle('.obsidianignore',{create:false});return;}
      catch(e){if(!isMissing(e))return;} // Existing directory or access error.
      await check();
      const h=await rootHandle.getFileHandle('.obsidianignore',{create:true});
      w=await h.createWritable({mode:'exclusive',keepExistingData:true});
      if((await h.getFile()).size!==0){await w.abort();return;}
      await check();
      await w.write(OBSIDIAN_IGNORE);
      await check();
      if((await h.getFile()).size!==0){await w.abort();return;}
      await w.close();w=null;
    }catch(e){
      try{await w?.abort();}catch{}
      if(e?.code==='VAULT_GUARD_UNAVAILABLE'||e?.code==='VAULT_BUSY'||e?.code==='VAULT_STALE')throw e;
    }
    await check();
  }
  async function ensureRegisteredWorkspace(rootHandle,prefix,account,guard,identity){
    if(!guard)throw guardError('VAULT_GUARD_UNAVAILABLE','Workspace initialization requires a writer guard.');
    await checkSharedGuard(rootHandle,guard,account);
    let reg=await registeredWorkspace(rootHandle,account);
    if(reg){if(reg.prefix!==prefix)throw stale();guard.prefix=prefix;return reg;}
    return withRegistrationGuard(rootHandle,guard,account,async check=>{
      reg=await registeredWorkspace(rootHandle,account);
      if(reg){if(reg.prefix!==prefix)throw stale();guard.prefix=prefix;return reg;}
      const existing=await readJson(rootHandle,L.workspaceManifest(prefix));
      if(existing){
        if(existing.schema!=='cae.workspace.v2'||existing.account_id!==account||existing.provider_id!==storage.providerId||existing.prefix!==prefix)throw stale();
      }else{
        if((await providerDirectories(rootHandle)).some(x=>L.fold(x.name)===L.fold(prefix.split('/').at(-1))))throw stale();
      }
      const rootMeta=await readJson(rootHandle,L.rootManifest);
      if(rootMeta&&(rootMeta.schema!=='cae.vault.v2'||rootMeta.schema_version!==2))throw Error('Invalid Vault root manifest.');
      if(!rootMeta)await writePhysical(rootHandle,L.rootManifest,JSON.stringify({schema:'cae.vault.v2',schema_version:2},null,2)+'\n',{expected:null,check});
      const m=existing||{schema:'cae.workspace.v2',provider_id:storage.providerId,account_id:account,prefix,
        display_name:storage.workspaceSpec(account,identity?.display_name||prefix.split('/').at(-1),identity).display_name,
        created_at:new Date().toISOString()};
      if(!existing)await writePhysical(rootHandle,L.workspaceManifest(prefix),JSON.stringify(m,null,2)+'\n',{expected:null,check});
      reg={schema:'cae.workspace-registration.v2',provider_id:storage.providerId,account_id:account,prefix};
      await writePhysical(rootHandle,L.workspaceRegistration(storage.providerId,account),JSON.stringify(reg,null,2)+'\n',{expected:null,check});
      await ensureObsidianIgnore(rootHandle,check);
      await check();guard.prefix=prefix;return reg;
    });
  }
  async function writeWorkspaceIndex(rootHandle,prefix,data,expected,check,guard,tx){
    await commitIndexFile(rootHandle,workspaceIndexPath(prefix),data,expected,check,guard,tx);
  }
  async function matchesFile(handle, record) {
    const file = await handle.getFile();
    if (!Number.isFinite(record?.bytes) || typeof record.sha256 !== 'string') return false;
    if (file.size !== record.bytes) return false;
    // Same size and mtime do not prove integrity; a user can restore mtime.
    return (await digestStream(file)) === record.sha256;
  }
  function disambiguate(path, id, count) {
    const parts = ensurePath(path), name = parts.pop();
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    const suffix = ` [${pathTools().safe(String(id || 'source').slice(-10), 10)}${count > 1 ? '-' + count : ''}]`;
    parts.push(stem.slice(0, Math.max(1, 235 - suffix.length - ext.length)) + suffix + ext);
    return parts.join('/');
  }
  async function selectUnusedPath(rootHandle, preferred, id) {
    let candidate = preferred;
    for (let i = 0; i <= 500; i++) {
      const proposed = i === 0 ? candidate : disambiguate(candidate, id, i);
      try { if (!(await lookupFile(rootHandle, proposed))) return proposed; }
      catch (e) {
        if (forbiddenName(e) && candidate === preferred) { candidate = safeSourceFallback(preferred); i = -1; continue; }
        throw forbiddenName(e) ? unsupportedNameError() : e;
      }
    }
    throw new Error('Unable to allocate an unused source filename.');
  }
  async function openStore(rootHandle,options={}) {
    if(!rootHandle||typeof rootHandle.getDirectoryHandle!=='function')throw Error('No Vault directory selected.');
    const guard=coordinator.currentGuard(options.guardToken);
    if((options.requireGuard||options.guardToken)&&!guard)throw guardError('VAULT_GUARD_UNAVAILABLE','A shared writer guard is required.');
    const check=async()=>{if(guard)await checkSharedGuard(rootHandle,guard,workspaceAccountId||undefined);};
    const index=newIndex(null),containerRows=[];
    let workspace=null,workspacePrefix='',workspaceAccountId='';
    await check();
    const equivalent=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    const currentGlobal=async(kind,key)=>{
      await check();
      const latest=await readIndex(rootHandle,workspacePrefix,workspaceAccountId,true);
      if(!equivalent(index[kind][key],latest.data[kind][key]))throw stale();
      return latest;
    };
    const currentWorkspace=async(id)=>{
      await check();
      if(!workspace)throw Error('Workspace index not opened.');
      const latest=await readWorkspaceIndex(rootHandle,workspacePrefix,workspaceAccountId,true);
      if(!equivalent(workspace.chats[id],latest.data.chats[id]))throw stale();
      return latest;
    };
    async function record(kind,key,value,tx=null){
      if(!workspaceAccountId||!key.startsWith(workspaceAccountId+'|'))throw Error('Index record is outside verified workspace.');
      const latest=await currentGlobal(kind,key),old=latest.data[kind][key];
      if(!tx&&equivalent(old,value))return;
      const ownedTx=tx?null:await beginTransaction(rootHandle,guard,{kind:'index_record',key,path:L.resourceIndex(workspacePrefix),
        previous:old,intended:value});
      if(value===undefined)delete latest.data[kind][key];else latest.data[kind][key]=value;
      await saveIndex(rootHandle,workspacePrefix,latest.data,latest.evidence,check,guard,tx||ownedTx);
      Object.assign(index,latest.data);
      await advanceTransaction(rootHandle,guard,ownedTx,'committed');
    }
    async function recordWorkspaceChat(id,value,tx=null){
      if(!workspace||!id)throw Error('Workspace index not opened.');
      const latest=await currentWorkspace(id);
      if(!tx&&equivalent(latest.data.chats[id],value))return;
      const ownedTx=tx?null:await beginTransaction(rootHandle,guard,{kind:'chat_index_record',key:id,path:workspaceIndexPath(workspacePrefix),
        previous:latest.data.chats[id],intended:value});
      if(value===undefined)delete latest.data.chats[id];else latest.data.chats[id]=value;
      await writeWorkspaceIndex(rootHandle,workspacePrefix,latest.data,latest.evidence,check,guard,tx||ownedTx);
      Object.assign(workspace,latest.data);
      await advanceTransaction(rootHandle,guard,ownedTx,'committed');
    }
    async function useWorkspace(prefix,accountId,identity){
      if(!storage.validAccount(accountId)||!storage.validPrefix(prefix)||!prefix.split('/').at(-1).startsWith('Workspace_'))throw Error('Verified v2 workspace required.');
      if(guard)await checkSharedGuard(rootHandle,guard,accountId);
      if(workspace&&workspacePrefix===prefix&&workspaceAccountId===accountId)return workspace;
      if(workspace)throw Error('A store cannot switch workspaces.');
      await ensureRegisteredWorkspace(rootHandle,prefix,accountId,guard,identity);
      workspacePrefix=prefix;workspaceAccountId=accountId;
      workspace=await readWorkspaceIndex(rootHandle,prefix,accountId);
      Object.assign(index,await readIndex(rootHandle,prefix,accountId));
      if(!await lookupFile(rootHandle,workspaceIndexPath(prefix)))
        await writeFile(rootHandle,workspaceIndexPath(prefix),JSON.stringify(workspace,null,2)+'\n',{requireGuard:true,accountId,guardToken:options.guardToken});
      if(!await lookupFile(rootHandle,L.resourceIndex(prefix)))
        await writeFile(rootHandle,L.resourceIndex(prefix),JSON.stringify(index,null,2)+'\n',{requireGuard:true,accountId,guardToken:options.guardToken});
      const registry=await readJson(rootHandle,L.containerIndex(prefix));
      if(registry){
        if(registry.schema!=='cae.containers.v2'||registry.account_id!==accountId||!Array.isArray(registry.items))throw Error('Invalid container registry.');
        const used=new Set(),keys=new Set();
        for(const row of registry.items){
          const spec=storage.containerSpec(row.type,row.id,row.display_name);
          if(!spec||row.namespace!==spec.namespace||row.directory!==(spec.namespace?spec.namespace+'/':'')+row.directory_name||
             !validPath(prefix+'/'+row.directory+'/placeholder')||used.has(L.fold(row.directory))||keys.has(row.type+':'+row.id))
            throw Error('Invalid or duplicate container registry entry.');
          used.add(L.fold(row.directory));keys.add(row.type+':'+row.id);
        }
        containerRows.push(...registry.items);
      }else{
        await writeFile(rootHandle,L.containerIndex(prefix),JSON.stringify({schema:'cae.containers.v2',account_id:accountId,items:[]},null,2)+'\n',{requireGuard:true,accountId,guardToken:options.guardToken});
      }
      // Root-level optional compatibility hint is created at registration only.
      // Reserved visible archive area; deletion and cleanup are not active.
      await check();await parentDirectory(rootHandle,prefix+'/Deleted/placeholder',true);
      return workspace;
    }
    async function registerContainers(specs){
      await check();
      if(!workspace)throw Error('Open workspace first.');
      const path=L.containerIndex(workspacePrefix),latest=await jsonSnapshot(rootHandle,path);
      if(JSON.stringify(latest.data?.items||[])!==JSON.stringify(containerRows))throw stale();
      const next=containerRows.map(x=>({...x}));
      for(const spec of specs||[]){
        if(!spec)continue;
        const normalized=storage.containerSpec(spec.type,spec.id,spec.label);
        if(!normalized||normalized.id!==spec.id)throw Error('Invalid container identity.');
        let row=next.find(x=>x.type===spec.type&&x.id===spec.id);
        if(row){
          if(!normalized.fallback)row.display_name=normalized.label;
          continue; // immutable allocated directory; later rename is independent
        }
        const occupied=next.filter(x=>x.namespace===spec.namespace).map(x=>x.directory_name);
        try{
          const {dir}=await parentDirectory(rootHandle,workspacePrefix+'/'+(spec.namespace?spec.namespace+'/':'')+'placeholder',false);
          for await(const [name] of dir.entries())occupied.push(name);
        }catch(e){if(!isMissing(e))throw e;}
        const n=L.allocate({...normalized,occupied});
        row={type:spec.type,id:spec.id,display_name:spec.label,namespace:spec.namespace,...n,
          directory:(spec.namespace?spec.namespace+'/':'')+n.directory_name,previous_directories:[],remote_state:'observed',local_state:'retained'};
        next.push(row);
      }
      if(JSON.stringify(next)!==JSON.stringify(containerRows)){
        const text=JSON.stringify({schema:'cae.containers.v2',account_id:workspaceAccountId,items:next},null,2)+'\n';
        await writeFile(rootHandle,path,text,{requireGuard:true,accountId:workspaceAccountId,guardToken:options.guardToken});
        containerRows.splice(0,containerRows.length,...next);
      }
      return containerRows;
    }
    function assertChatWorkspace(item, key, path) {
      if (!workspace || !workspaceAccountId) throw new Error('Workspace chat index must be opened before exporting.');
      if (key !== `${workspaceAccountId}|${item.id}`) throw new Error('Chat/account mismatch.');
      ensurePath(path);
      if (!path.startsWith(workspacePrefix + '/')) throw new Error('Chat path is outside the active workspace.');
    }
    async function decideChat(item, { key, path, requiredCaptureContract }) {
      if (typeof key !== 'string' || !key || !item?.id) throw new Error('Invalid chat identity.');
      assertChatWorkspace(item, key, path);
      const previous = workspace.chats[item.id];
      if(!previous)return {action:'fetch'};
      if(previous.purge_pending)return {action:'skip',status:'conflict',reason:'An interrupted local purge requires review in Trash.'};
      ensurePath(previous.path);
      if (!previous.path.startsWith(workspacePrefix + '/')) throw new Error('Indexed chat path is outside the active workspace.');
      if(previous.deleted_observed_at||previous.local_restore_at)return {action:'fetch'};
      const at=Date.now(),observed=await inspectChatIntegrity(rootHandle,workspacePrefix,item.id,previous);
      await rememberChatChecks(rootHandle,workspacePrefix,workspaceAccountId,{[item.id]:previous},{[item.id]:observed.integrity},{[item.id]:observed.capture},{[item.id]:observed.coverage},at);
      if(['header_unreadable','evidence_mismatch'].includes(observed.integrity))return {action:'skip',status:'conflict',code:'ARCHIVE_EVIDENCE_MISMATCH',reason:'Indexed chat header could not be verified.',path:previous.path};
      if(observed.integrity!=='verified')return {action:'fetch'};
      if(previous.path.slice(0,previous.path.lastIndexOf('/'))!==path.slice(0,path.lastIndexOf('/')))return {action:'fetch'};
      const listed = chatTimestamp(item.updated);
      if (listed === null) return { action: 'fetch' }; // List has no usable remote version.
      if (!previous.local_restore_at&&!previous.deleted_observed_at&&(!requiredCaptureContract||previous.capture_contract_revision===requiredCaptureContract)&&storage.sameChatRevision(item,previous)) {
        if (previous.listed_updated_ms !== listed)
          await recordWorkspaceChat(item.id, { ...previous, listed_updated_ms: listed });
        return { action: 'skip', status: 'skipped', reason: 'Archived version matches workspace index.', path: previous.path };
      }
      return { action: 'fetch' };
    }
    // Replay only a unique receipt for this workspace, object, exact paths and
    // byte evidence. A prepared receipt alone is never authority to overwrite
    // nonempty foreign bytes or to delete an original.
    async function interruptedReceipt(kind,key,target,previousPath,previous,intended){
      if(!guard)return null;
      await check();
      const report=await inspectTransactions(rootHandle,workspaceAccountId);
      if(!report.complete)return null;
      const matches=report.transactions.filter(r=>['prepared','data_verified'].includes(r.phase)&&r.kind===kind&&r.key===safeJournalKey(key)&&
        r.path===target&&r.previous_path===previousPath&&sameEvidence(r.previous,previous)&&sameEvidence(r.intended,intended));
      if(matches.length!==1)return null;
      const path=journalPath(workspacePrefix,matches[0].id),snap=await jsonSnapshot(rootHandle,path),d=snap.data;
      if(!d||d.schema!=='cae.write-transaction.v2'||d.id!==matches[0].id||d.account_id!==workspaceAccountId||d.kind!==kind||d.key!==safeJournalKey(key)||d.path!==target||
         (d.previous_path??null)!==previousPath||!sameEvidence(d.previous,previous)||!sameEvidence(d.intended,matches[0].intended)||!['prepared','data_verified'].includes(d.phase))throw stale();
      await check();return {path,data:d,evidence:snap.evidence};
    }
    // Configuration merge readers must repair the verified old-index/new-data
    // transition before interpreting the prior snapshot.
    async function recoverMetadata(key,path){
      if(!guard||!workspace||!key.startsWith(workspaceAccountId+'|')||!validPath(path)||!path.startsWith(workspacePrefix+'/'))return false;
      await currentGlobal('metadata',key);
      const indexed=index.metadata[key];if(indexed&&indexed.path!==path)return false;
      if(Object.entries(index.metadata).some(([k,r])=>k!==key&&r.path===path)||Object.values(index.sources).some(r=>r.path===path))return false;
      const loc=await lookupFile(rootHandle,path);if(!loc)return false;
      const file=await loc.handle.getFile(),before=await evidence(file),prior=projectEvidence(indexed);
      if(sameEvidence(before,prior))return false;
      const tx=await interruptedReceipt('metadata',key,path,null,prior,before);if(!tx)return false;
      await expectPath(rootHandle,path,before);await advanceTransaction(rootHandle,guard,tx,'data_verified',{recovered_at:new Date().toISOString()});
      await record('metadata',key,{path,sha256:before.sha256,bytes:before.bytes,local_last_modified:file.lastModified,saved_at:new Date().toISOString()},tx);
      await advanceTransaction(rootHandle,guard,tx,'committed');return true;
    }
    // Bounded explicit repair of receipts only; never delete archive payloads.
    async function reconcileVerifiedReceipts(){
      if(!guard||!workspace)throw Error('Verified writer required.');
      const scan=await receiptRosterPage(rootHandle,workspaceAccountId,workspacePrefix,check);
      const report=scan.report,done=[];
      for(const r of report.transactions){
        if(done.length>=20)break;
        if(r.kind==='control'&&r.phase==='prepared'&&r.intended?.sha256&&Number.isSafeInteger(r.intended.bytes)){
          // Control receipts are not accepted data jobs. Exact old or intended
          // bytes prove no write or a completed write respectively. Never
          // infer a terminal state from age, path alone or an empty partial.
          const path=journalPath(workspacePrefix,r.id),snap=await jsonSnapshot(rootHandle,path),d=snap.data;
          if(d?.schema!=='cae.write-transaction.v2'||d.id!==r.id||d.account_id!==workspaceAccountId||d.kind!=='control'||d.key!==r.path||d.path!==r.path||d.phase!=='prepared'||d.previous_path!=null||d.index_commit||!sameEvidence(d.intended,r.intended)||!sameEvidence(d.previous,r.previous))continue;
          const actual=await pathEvidence(rootHandle,d.path),phase=sameEvidence(actual,d.intended)?'committed':sameEvidence(actual,d.previous)?'aborted':null;
          if(!phase)continue;
          await check();await expectPath(rootHandle,d.path,actual);await advanceTransaction(rootHandle,guard,{path,data:d,evidence:snap.evidence},phase,{recovered_at:new Date().toISOString(),recovery_reason:phase==='committed'?'control_bytes_verified':'control_predecessor_unchanged'});
          done.push({id:r.id,phase});continue;
        }
        if(!['prepared','data_verified','index_committed'].includes(r.phase)||!['source','metadata','chat'].includes(r.kind)||!r.intended||!Number.isSafeInteger(r.intended.bytes)||!r.intended.sha256)continue;
        const chat=r.kind==='chat',kind=r.kind==='source'?'sources':'metadata';
        const latest=chat?await currentWorkspace(r.key):await currentGlobal(kind,r.key);
        const rec=chat?latest.data.chats[r.key]:latest.data[kind][r.key];
        if(!rec||rec.pending||rec.purge_pending||rec.path!==r.path||!sameEvidence(rec,r.intended))continue;
        const path=journalPath(workspacePrefix,r.id),snap=await jsonSnapshot(rootHandle,path),d=snap.data;
        if(d?.id!==r.id||d.account_id!==workspaceAccountId||d.kind!==r.kind||d.key!==r.key||d.path!==r.path||d.phase!==r.phase||!sameEvidence(d.intended,r.intended))continue;
        if(d.previous_path!=null&&(!validPath(d.previous_path)||!d.previous_path.startsWith(workspacePrefix+'/')))continue;
        if(d.previous_path&&d.previous_path!==d.path&&await lookupFile(rootHandle,d.previous_path))continue;
        const loc=await lookupFile(rootHandle,r.path);if(!loc||!await matchesChatFile(loc.handle,rec))continue;
        const idx=chat?workspaceIndexPath(workspacePrefix):L.resourceIndex(workspacePrefix);
        let phase=null,superseded=null;
        if(r.phase!=='prepared'&&r.index_commit?.path===idx&&sameEvidence(r.index_commit.intended,latest.evidence))phase='committed';
        else{
          const next=report.transactions.find(t=>t.phase==='committed'&&t.kind===r.kind&&t.key===r.key&&t.path===r.path&&t.previous_path===r.previous_path&&sameEvidence(t.intended,r.intended)&&Date.parse(t.created_at)>=Date.parse(r.created_at)&&t.id!==r.id);
          if(next){const ns=await jsonSnapshot(rootHandle,journalPath(workspacePrefix,next.id)),n=ns.data;
            if(n?.id===next.id&&n.account_id===workspaceAccountId&&n.phase==='committed'&&n.kind===r.kind&&n.key===r.key&&n.path===r.path&&(n.previous_path??null)===(d.previous_path??null)&&sameEvidence(n.intended,r.intended)){phase='aborted';superseded=next.id;}}
        }
        if(!phase)continue;
        await check();await expectPath(rootHandle,idx,latest.evidence);await expectPath(rootHandle,r.path,r.intended);
        if(d.previous_path&&d.previous_path!==d.path)await expectPath(rootHandle,d.previous_path,null);
        await advanceTransaction(rootHandle,guard,{path,data:d,evidence:snap.evidence},phase,{recovered_at:new Date().toISOString(),...(superseded?{superseded_by:superseded}:{})});
        done.push({id:r.id,phase,superseded_by:superseded});
      }
      await check();
      // When the mutation budget is exhausted revisit the same page. Already
      // terminal receipts are ignored on the next invocation. Otherwise advance
      // the durable cursor; a crash before acknowledgement safely replays it.
      const progress=await scan.ack(done.length>=20);
      return {reconciled:done,unresolved_before:report.counts.unresolved,progress};
    }
    // Check exact, journal-backed old-index/new-file transitions. No permission
    // to overwrite local bytes or reconcile a different physical placement.
    async function interruptedChatWrite(id,path,intended){
      if(!guard||!workspace)return null;
      const previous=workspace.chats[id];if(!previous||previous.path!==path||previous.purge_pending||previous.deleted_observed_at||previous.local_restore_at)return null;
      await currentWorkspace(id);const before=await pathEvidence(rootHandle,path);
      if(!sameEvidence(before,intended)||sameEvidence(before,previous))return null;
      return interruptedReceipt('chat',id,path,path,projectEvidence(previous),intended);
    }
    async function writeText(path, text, { kind, key, remoteChat = null, recovery = false, equivalent = null, protectLocal = false, orderProof = null }) {
      if(remoteChat?.current?.readOnly===true||remoteChat?.transient===true)
        throw new Error('A read-only Current preview cannot be written to Vault. Read a verified archive snapshot first.');
      if (!['chats', 'metadata'].includes(kind) || typeof key !== 'string' || !key)
        throw new Error('Invalid Vault text record identity.');
      ensurePath(path);await check();
      if(!workspace||!key.startsWith(workspaceAccountId+'|')||!path.startsWith(workspacePrefix+'/'))throw Error('Text record is outside the verified workspace.');
      if (kind === 'chats') {
        const id = key.slice(workspaceAccountId.length + 1);
        if (!workspace || key !== `${workspaceAccountId}|${id}` || !id)
          throw new Error('Workspace chat index must be opened before writing.');
        if (!path.startsWith(workspacePrefix + '/')) throw new Error('Chat path is outside the active workspace.');
        const previous = workspace.chats[id];
        await currentWorkspace(id);
        if(previous?.purge_pending)throw Error('Complete the interrupted local purge in Trash first.');
        const sameParent=previous?.path?.slice(0,previous.path.lastIndexOf('/'))===path.slice(0,path.lastIndexOf('/'));
        const target=sameParent?previous.path:path;
        ensurePath(target);
        if(!target.startsWith(workspacePrefix+'/'))throw Error('Indexed chat path is outside the verified workspace.');
        const placement=p=>p?.startsWith(workspacePrefix+'/Deleted/')?'deleted':p?.startsWith(workspacePrefix+'/Archived/Chats/')?'archived':'active';
        if(previous&&placement(previous.path)!==placement(target))remoteChat={...remoteChat,reconcile:true};
        text=lifecycleText(workspacePrefix,target,text,previous);
        const existing = await lookupFile(rootHandle, target);
        const before=existing?await evidence(await existing.handle.getFile()):null;
        // A repeat capture may differ only in its volatile export timestamp.
        // Compare the whole payload with verified prior bytes, not just the
        // remote date or size. Never use this shortcut for a path transition.
        if(previous?.path===target&&previous.exported&&(sameEvidence(before,previous)||remoteChat?.providerReadAt)){
          const candidate=text.replace(/^(---\r?\n[\s\S]*?\r?\n---)(?=\r?\n|$)/,header=>
            header.replace(/^exported:[ \t]*[^\r\n]+$/m,()=> 'exported: '+JSON.stringify(previous.exported)));
          if(ChatArchiveHash.hex(encoder.encode(candidate))===previous.sha256)text=candidate;
        }
        const incoming=encoder.encode(text);
        const hash = ChatArchiveHash.hex(incoming);
        const fields = await readChatHeader(new Blob([incoming]));
        if (!fields || fields.conversation_id !== id) throw new Error('Generated Markdown has an invalid conversation header.');
        const deleted=trashInfo(workspacePrefix,target,fields),archivedPlacement=archiveInfo(workspacePrefix,target,fields);
        if(target.startsWith(workspacePrefix+'/Archived/')&&!archivedPlacement)throw Error('Invalid provider archive placement.');
        if(!deleted&&(fields.deleted_observed_at||fields.deletion_evidence))throw Error('Deletion header outside Trash.');
        if(fields.local_restore_at&&(!Number.isFinite(Date.parse(fields.local_restore_at))||remoteChat?.localRestore!==true))throw Error('Local restore marker requires verified restore.');
        if(target.startsWith(workspacePrefix+'/Deleted/')&&(!deleted||remoteChat?.trash!==true||previous?.path!==deleted.original_path))
          throw Error('Trash requires a confirmed deletion and the original indexed chat.');
        if(existing&&(!previous||previous.path!==target)){
          const oldHeader=await readChatHeader(await existing.handle.getFile());
          if(oldHeader?.conversation_id!==id)return {status:'conflict',reason:'Target has an unverified different identity.',path:target};
        }
        const sameIncoming=sameEvidence(before,{bytes:incoming.byteLength,sha256:hash});
        const replaceLocal=!!guard&&canReplaceLocal(previous,target,before,hash,remoteChat,id)&&await readLocalEditPolicy(rootHandle,workspaceAccountId)==='replace';
        // Invariant for ALL canonical chat writes, regardless of controller.
        // The optional protectLocal argument still controls metadata writes.
        // Exact staged incoming bytes may recover an index without rewriting.
        if(previous){
          const old=await lookupFile(rootHandle,previous.path);
          if(old&&!await matchesChatFile(old.handle,previous)&&!replaceLocal&&!(previous.path===target&&sameIncoming))
            return {status:'conflict',code:'LOCAL_EDIT',reason:'Local Markdown differs from its indexed bytes; preserved for review.',path:previous.path};
        }
        if(existing&&(!previous||previous.path!==target)&&!sameIncoming)
          return {status:'conflict',code:'LOCAL_EDIT',reason:'Target already contains different local bytes; preserved for review.',path:target};
        const interrupted=remoteChat?.reconcile===true&&sameIncoming&&previous?.path===target?await interruptedChatWrite(id,target,{bytes:incoming.byteLength,sha256:hash}):null;
        if(remoteChat?.reconcile===true){
          if(previous){
            const old=await lookupFile(rootHandle,previous.path);
            if(old&&!await matchesChatFile(old.handle,previous)&&!replaceLocal&&!interrupted)
              return {status:'conflict',code:'LOCAL_EDIT',reason:'Local Markdown differs from its indexed bytes; preserved for review.',path:previous.path};
          }
          if(existing&&(!previous||previous.path!==target)&&!sameIncoming)
            return {status:'conflict',code:'LOCAL_EDIT',reason:'Reconciliation target already contains different bytes.',path:target};
        }
        const version = {
          conversation_id: id, path: target, title: String(fields.title || ''),
          project_id: remoteChat&&Object.prototype.hasOwnProperty.call(remoteChat,'projectId')?
            (storage.isProject(remoteChat.projectId)?storage.canonical(remoteChat.projectId):''):
            (typeof fields.project_id==='string'?storage.canonical(fields.project_id):projectFromHeader(fields)),
          archived:typeof remoteChat?.archived==='boolean'?remoteChat.archived:fields.archived===true,
          gpt_id: storage.gptId(remoteChat?.gptId||fields.container_id),
          gpt_name: remoteChat?.gptName||fields.gpt||null,
          updated: fields.updated, updated_ms: chatTimestamp(fields.updated),
          exported: fields.exported || null,
          listed_updated_ms: chatTimestamp(remoteChat?.updated),
          sha256: hash, bytes: incoming.byteLength,
          saved_at: new Date().toISOString(),
          ...(fields.capture_conversation_complete===true&&typeof fields.capture_contract_revision==='string'&&fields.capture_contract_revision.startsWith('cae-dialogue-'+storage.providerId+'-')&&/^[1-9][0-9]{0,8}$/.test(fields.capture_contract_revision.slice(('cae-dialogue-'+storage.providerId+'-').length))?{capture_contract_revision:fields.capture_contract_revision}:{}),
          created: fields.created || null,...(deleted||{}),...(archivedPlacement||{}),...(fields.local_restore_at?{local_restore_at:fields.local_restore_at}:{})
        };
        // A delayed provider response from a different profile must not roll
        // back a newer archived revision, even when the file itself is intact.
        if(previous?.updated_ms!=null&&version.updated_ms!=null&&version.updated_ms<previous.updated_ms)
          return {status:'skipped',reason:'Older remote revision; newer archive preserved.',path:target};
        // Guard every canonical chat writer, including legacy/manual/spool routes.
        // A different target path is not evidence that a branch has advanced.
        if(guard&&previous&&(previous.path!==target||!sameIncoming)&&!replaceLocal&&!remoteChat?.trash&&!remoteChat?.localRestore){
          const old=await lookupFile(rootHandle,previous.path);
          if(old&&await matchesChatFile(old.handle,previous)){
            const f=await old.handle.getFile();
            if(f.size>12*1024*1024)return {status:'conflict',code:'PRIOR_REVISION_UNPRESERVED',path:previous.path};
            const priorText=await f.text();
            if(ChatArchiveHash.hex(encoder.encode(priorText))!==previous.sha256)throw stale();
            const body=s=>s.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/,'').replace(/^\s*# [^\r\n]*\r?\n/,'').trimEnd();
            const oldBody=body(priorText),newBody=body(text),sameBody=oldBody===newBody,append=!!oldBody&&newBody.startsWith(oldBody+'\n');
            const proof=orderProof?.sha256===previous.sha256&&orderProof.ordered===true?orderProof:null;
            const newer=Number.isFinite(previous.updated_ms)&&Number.isFinite(version.updated_ms)&&version.updated_ms>previous.updated_ms;
            if(!sameBody&&!append&&!newer&&!proof)return {status:'conflict',code:'REVISION_ORDER_UNVERIFIED',reason:'Verified predecessor retained; incoming revision order is unknown.',path:previous.path};
            if(!sameBody&&!append&&!proof?.contentPreserved){
              const folder=ChatArchiveHash.hex(encoder.encode(id)).slice(0,32),name='_Snapshots/PreservedCoverage/'+folder+'/'+previous.sha256+'.md';
              const retained=await writeText(workspacePrefix+'/'+name,priorText,{kind:'metadata',key:workspaceAccountId+'|snapshot:'+name,protectLocal:true,recovery:true});
              if(!['saved','skipped','recovered'].includes(retained.status)||retained.sha256!==previous.sha256||!sameEvidence(await pathEvidence(rootHandle,retained.path),previous))return {status:'conflict',code:'PRIOR_REVISION_UNPRESERVED',path:previous.path};
              await check();await currentWorkspace(id);await expectPath(rootHandle,previous.path,projectEvidence(previous));
            }
          }
        }
        if (sameIncoming&&!(remoteChat?.reconcile===true&&previous?.path&&previous.path!==target)) {
          if(interrupted){await expectPath(rootHandle,target,before);await advanceTransaction(rootHandle,guard,interrupted,'data_verified',{recovered_at:new Date().toISOString()});await recordWorkspaceChat(id,version,interrupted);await advanceTransaction(rootHandle,guard,interrupted,'committed');}
          else if (!previous || previous.sha256 !== hash || previous.path!==target || previous.listed_updated_ms !== version.listed_updated_ms || previous.capture_contract_revision!==version.capture_contract_revision)
            await recordWorkspaceChat(id, { ...version, saved_at: previous?.saved_at || version.saved_at });
          const checked=await inspectChatIntegrity(rootHandle,workspacePrefix,id,version);await rememberChatChecks(rootHandle,workspacePrefix,workspaceAccountId,{[id]:version},{[id]:checked.integrity},{[id]:checked.capture},{[id]:checked.coverage});
          return { status: 'recovered', reason: 'Verified existing file and recovered its workspace index.', path: target, sha256: hash };
        }
        // Explicit restoration is permitted only after preserving the exact
        // locally edited bytes in an indexed, content-addressed backup.
        // A crash after backup is safe; the canonical file has not changed.
        let localBackup=null;
        if(replaceLocal){
          if(before.bytes>12*1024*1024)return {status:'conflict',code:'LOCAL_EDIT',reason:'Local edit exceeds the safe backup limit; preserved for review.',path:target};
          const source=await existing.handle.getFile(),copy=new Uint8Array(await source.arrayBuffer());
          if(!sameEvidence(incomingEvidence(copy),before))throw stale();
          const folder=ChatArchiveHash.hex(encoder.encode(id)).slice(0,32),backupPath=workspacePrefix+'/_Snapshots/LocalEdits/'+folder+'/'+before.sha256+'.md',backupKey=workspaceAccountId+'|local-edit:'+id+':'+before.sha256;
          await check();await expectPath(rootHandle,target,before);
          const existingBackup=await pathEvidence(rootHandle,backupPath);
          if(existingBackup&&!sameEvidence(existingBackup,before))throw stale();
          if(!existingBackup)await writePhysical(rootHandle,backupPath,copy,{expected:null,check});
          await expectPath(rootHandle,backupPath,before);
          const indexed=index.metadata[backupKey];
          if(indexed&&(indexed.path!==backupPath||!sameEvidence(indexed,before)))throw stale();
          if(!indexed)await record('metadata',backupKey,{path:backupPath,bytes:before.bytes,sha256:before.sha256,kind:'local_edit_backup',conversation_id:id,original_path:target,saved_at:new Date().toISOString()});
          await expectPath(rootHandle,target,before);localBackup=backupPath;
        }
        const tx=await beginTransaction(rootHandle,guard,{kind:'chat',key:id,path:target,previous:before,intended:version,previous_path:previous?.path||null});
        await writePhysical(rootHandle,target,incoming,{expected:before,check:async()=>{await check();if(replaceLocal&&await readLocalEditPolicy(rootHandle,workspaceAccountId)!=='replace')throw stale();}});
        await advanceTransaction(rootHandle,guard,tx,'data_verified');
        await recordWorkspaceChat(id,version,tx);
        if(previous?.path&&previous.path!==target){
          const old=await lookupFile(rootHandle,previous.path);
          if(old&&await matchesChatFile(old.handle,previous)){
            await check();await expectPath(rootHandle,previous.path,projectEvidence(previous));await old.dir.removeEntry(old.filename);
          }
        }
        await advanceTransaction(rootHandle,guard,tx,'committed');
        const checked=await inspectChatIntegrity(rootHandle,workspacePrefix,id,version);await rememberChatChecks(rootHandle,workspacePrefix,workspaceAccountId,{[id]:version},{[id]:checked.integrity},{[id]:checked.capture},{[id]:checked.coverage});
        return { status: 'saved', path: target, sha256: hash,...(replaceLocal?{code:'LOCAL_EDIT_REPLACED',reason:'Locally edited file replaced with the verified indexed provider revision.',previous_bytes:before.bytes,previous_sha256:before.sha256,local_backup_path:localBackup}:{}) };
      }
      // Imports and lifecycle updates use the same indexed Library publisher.
      // Refuse unreadable payloads before starting the metadata transaction.
      if(key===workspaceAccountId+'|library:inventory'){
        if(path!==storage.resourcePath(workspacePrefix,'library'))throw Error('Library inventory key/path disagreement.');
        L.validateLibraryText(text,workspaceAccountId);
      }
      let indexed=index[kind][key];
      await currentGlobal(kind,key);
      const target=indexed?.path||path;
      if(!target.startsWith(workspacePrefix+'/'))throw Error('Metadata path is outside the verified workspace.');
      ensurePath(target);
      const incoming = encoder.encode(text);
      const hash = ChatArchiveHash.hex(incoming);
      const existing = await lookupFile(rootHandle, target);
      const existingFile=existing?await existing.handle.getFile():null;
      const before=existingFile?await evidence(existingFile):null;
      if(indexed&&indexed.path!==path)throw Error('Metadata key/path disagreement.');
      if(guard&&recovery&&before&&!sameEvidence(before,indexed||null)){
        await recoverMetadata(key,target);indexed=index[kind][key];
      }
      if(protectLocal&&existing&&(!indexed||!sameEvidence(before,indexed))&&!sameEvidence(before,{bytes:incoming.byteLength,sha256:hash}))
        return {status:'conflict',reason:'Local metadata differs from verified indexed bytes; preserved for review.',path:target};
      // Provider code can recognize an unchanged derived snapshot. Only an
      // already indexed, byte-verified file is eligible. A missing, edited
      // or unindexed file must still follow the normal verified writer.
      if(typeof equivalent==='function'&&indexed&&existingFile?.size<=16*1024*1024&&sameEvidence(before,indexed)&&
         await equivalent(await existingFile.text())===true){
        await check();await expectPath(rootHandle,target,before);
        return {status:'skipped',reason:'Unchanged snapshot.',path:target,sha256:before.sha256};
      }
      if(sameEvidence(before,{bytes:incoming.byteLength,sha256:hash})){
        if(indexed?.sha256!==hash)await record(kind,key,{path:target,sha256:hash,bytes:incoming.byteLength,saved_at:new Date().toISOString()});
        return {status:indexed?.sha256===hash?'skipped':'recovered',reason:'Unchanged.',path:target,sha256:hash};
      }
      // This entrypoint receives generated metadata, not arbitrary user data.
      const tx=await beginTransaction(rootHandle,guard,{kind:'metadata',key,path:target,previous:before,intended:{sha256:hash,bytes:incoming.byteLength}});
      const handle=await writePhysical(rootHandle,target,incoming,{expected:before,check});
      const file=await handle.getFile();
      await advanceTransaction(rootHandle,guard,tx,'data_verified');
      await record(kind,key,{path:target,sha256:hash,bytes:file.size,
        local_last_modified:file.lastModified,saved_at:new Date().toISOString()},tx);
      await advanceTransaction(rootHandle,guard,tx,'committed');
      return { status: 'saved', path: target, sha256: hash };
    }
    async function forgetPendingSource(key,oldRecord=null,tx=null){
      const pending=index.sources[key];if(!pending?.pending)return;
      await record('sources',key,oldRecord||undefined,tx);
    }
    // Retry an interrupted *new* legacy copy only from its own receipt and
    // an absent/empty physical target. Never bless or erase unknown bytes.
    async function retryEmptyLegacyCopy(job,accountId){
      if(!guard||guard.operation!=='legacy_import'||accountId!==workspaceAccountId)throw guardError('VAULT_GUARD_UNAVAILABLE','Legacy import guard required.');
      const key=keyFor(accountId,job),pending=index.sources[key];
      if(!pending?.pending)return true;
      await check();await currentGlobal('sources',key);
      if(!validPath(pending.path)||!pending.path.startsWith(workspacePrefix+'/')||pending.remote_fingerprint!==sourceFingerprint(job))return false;
      const tx=await resumeSourceTransaction(rootHandle,guard,pending,key);
      if(!tx||tx.data.operation!=='legacy_import'||tx.data.previous!==null||!['prepared','data_ready'].includes(tx.data.phase))return false;
      const loc=await lookupFile(rootHandle,pending.path),empty=incomingEvidence(new Uint8Array(0));
      if(loc){
        if(!sameEvidence(await evidence(await loc.handle.getFile()),empty))return false;
        await check();await currentGlobal('sources',key);await expectPath(rootHandle,pending.path,empty);
        const {dir,filename}=await parentDirectory(rootHandle,pending.path,false);await dir.removeEntry(filename);
      }
      await forgetPendingSource(key,null,tx);await advanceTransaction(rootHandle,guard,tx,'aborted');return true;
    }
    async function decideSource(job, accountId) {
      if (!workspace || workspaceAccountId !== accountId ||
          !validPath(job?.path) || !job.path.startsWith(workspacePrefix + '/'))
        throw new Error('Source identity/path is outside the verified active workspace.');
      const key = keyFor(accountId, job);
      let previous=index.sources[key];
      await currentGlobal('sources',key);
      const remote=sourceFingerprint(job);
      if(previous?.path && (!validPath(previous.path)||!previous.path.startsWith(workspacePrefix+'/')))
        return {action:'skip',status:'conflict',key,path:previous.path,
          reason:'Existing Source index path is outside the workspace; preserved without access.'};
      if (previous?.pending) {
        // A fresh provider retrieval may replace a pending copy of this same ID.
        let existing;
        try { existing = await lookupFile(rootHandle, previous.path); }
        catch (_e) { return { action: 'skip', status: 'conflict', key, path: previous.path,
          reason: 'Interrupted Source path cannot be verified; manual recovery required.' }; }
        if (existing && previous.ready_to_commit && previous.remote_fingerprint===remote && Number.isSafeInteger(previous.bytes) && /^[a-f0-9]{64}$/i.test(previous.sha256 || '')) {
          const f = await existing.handle.getFile();
          if (f.size === previous.bytes && await digestStream(f) === previous.sha256) {
            const tx=await resumeSourceTransaction(rootHandle,guard,previous,key);
            await advanceTransaction(rootHandle,guard,tx,'data_verified',{intended:projectEvidence(previous)});
            await record('sources',key,{...previous,pending:false,ready_to_commit:false,
              local_last_modified:f.lastModified,saved_at:new Date().toISOString()},tx);
            await advanceTransaction(rootHandle,guard,tx,'committed');
            return { action: 'skip', status: 'skipped', key, path: previous.path,
              sha256: previous.sha256, downloadedBytes: previous.bytes,
              reason: 'Completed original verified; interrupted index commit recovered.' };
          }
        }
        // A missing pending file is safe to retry. An existing unverified file
        // must be preserved, not silently overwritten or duplicated.
        if(existing)return {action:'download',key,path:previous.path,remote,prior_record:structuredClone(previous),before:await evidence(await existing.handle.getFile())};
        const tx=await resumeSourceTransaction(rootHandle,guard,previous,key);
        await forgetPendingSource(key,null,tx);
        await advanceTransaction(rootHandle,guard,tx,'aborted');
        previous=null;
      }
      if (previous?.deleted_at) return {action:'skip', status:'changed', key, path:previous.path, reason:'Source reappeared; preserved copy is in deleted/. Restore manually for now.'};
      if (previous) {
        ensurePath(previous.path);
        let existing;
        try { existing = await lookupFile(rootHandle, previous.path); }
        catch (e) {
          if (forbiddenName(e))return {action:'skip',status:'conflict',key,path:previous.path,
            reason:'A previously archived filename is rejected by this browser; the existing index and file are preserved for manual recovery.'};
          throw e;
        }
        if (existing) {
          if(!(await matchesFile(existing.handle,previous))||remote!==previous.remote_fingerprint)
            return {action:'download',key,path:previous.path,remote,prior_record:structuredClone(previous),before:await evidence(await existing.handle.getFile())};
          return { action: 'skip', reason: 'Already archived and unchanged.', status: 'skipped', key, path: previous.path,
            sha256: previous.sha256, downloadedBytes: previous.bytes };
        }
        // User removed the previously archived file: re-download safely.
        return { action: 'download', key, path: previous.path, remote,
          replacingMissing: true, prior_record: structuredClone(previous) };
      }
      const path = await selectUnusedPath(rootHandle, job.path, job.fileId);
      return { action: 'download', key, path, remote, replacingMissing: false, prior_record: null };
    }
    async function beginSource(decision, job = null) {
      if (decision.action !== 'download') throw new Error('Source was not scheduled for download.');
      await currentGlobal('sources',decision.key);
      if(!equivalent(index.sources[decision.key]||null,decision.prior_record||null))throw stale();
      if (!workspace || !validPath(decision.path) || !decision.path.startsWith(workspacePrefix + '/'))
        throw new Error('Source destination is outside the verified active workspace.');
      await expectPath(rootHandle,decision.path,decision.before||null);
      for (let attempt = 0; attempt < 2; attempt++) {
        const { dir, filename } = await parentDirectory(rootHandle, decision.path, true);
        let handle,tx=null;
        try {
          await check();await expectPath(rootHandle,decision.path,decision.before||null);
          tx=await beginTransaction(rootHandle,guard,{kind:'source',key:decision.key,path:decision.path,previous:decision.before||null});
          handle=await dir.getFileHandle(filename,{create:true});
          const baseline=decision.before||incomingEvidence(new Uint8Array(0));
          if(!sameEvidence(await evidence(await handle.getFile()),baseline))throw stale();
          const raw=await handle.createWritable({mode:'exclusive'});
          const stream=guard?{write:x=>raw.write(x),abort:()=>raw.abort(),close:async()=>{
            await check();
            const p=index.sources[decision.key];if(!p?.ready_to_commit||p.path!==decision.path)throw Error('Source commit checkpoint is missing.');
            await currentGlobal('sources',decision.key);
            await expectPath(rootHandle,decision.path,baseline);
            await raw.close();target.closed=true;await check();
          }}:raw;
          const target={handle,stream,dir,filename,fresh:!decision.before,decision,tx};
          try {
            await record('sources', decision.key, {
              pending: true, project_id: job?.projectId || null, file_id: job?.fileId || null,
              name: job?.name || filename, original_filename: job?.name || filename,
              stored_filename: filename, filename_aliased: Boolean(decision.filename_alias_from) || filename !== (job?.name || filename),
              category: job?.category || null, path: decision.path,
              source_identity: job?.sourceIdentity || null, attached_at: job?.attachedAt || null,
              remote_fingerprint:decision.remote,staged_at:new Date().toISOString(),...(tx?{transaction_id:tx.data.id}:{})
            },tx);
          } catch (e) { await abortSource(target); throw e; }
          return target;
        } catch (e) {
          // Do not remove an empty handle when ownership or revision is uncertain.
          if(handle&&!decision.before&&e.code!=='VAULT_STALE'&&e.code!=='VAULT_BUSY'&&e.code!=='VAULT_GUARD_UNAVAILABLE'){
            try{await check();if((await handle.getFile()).size===0)await dir.removeEntry(filename);}catch{}
          }
          if(tx&&!await lookupFile(rootHandle,decision.path))await advanceTransaction(rootHandle,guard,tx,'aborted');
          if (attempt === 0 && !decision.before && forbiddenName(e)) {
            const original = decision.path;
            decision.path = await selectUnusedPath(rootHandle, safeSourceFallback(original), decision.key);
            decision.filename_alias_from = original.split('/').at(-1);
            continue;
          }
          throw forbiddenName(e) ? unsupportedNameError() : e;
        }
      }
    }
    async function abortSource(target) {
      if(!target||target.closed)return;
      try{await target.stream?.abort();}catch{}
      // A new empty placeholder may remain if createWritable aborts. Never
      // delete files with data or a file we cannot positively identify as empty.
      let safelyEmpty = false;
      if (target.fresh) {
        try {
          const file = await target.handle.getFile();
          if(file.size===0){
            await check();
            if(target.decision)await currentGlobal('sources',target.decision.key);
            if((await target.handle.getFile()).size===0){await target.dir.removeEntry(target.filename);safelyEmpty=true;}
          }
        } catch (e) { if (isMissing(e)) safelyEmpty = true; }
      }
      if(!target.fresh&&target.decision?.before){
        try{await check();await expectPath(rootHandle,target.decision.path,target.decision.before);safelyEmpty=true;}catch{}
      }
      if(safelyEmpty&&target.decision){
        const p=index.sources[target.decision.key];
        const tx=target.tx;
        if(p?.pending&&p.transaction_id===tx?.data.id)await forgetPendingSource(target.decision.key,target.decision.prior_record,tx);
        await advanceTransaction(rootHandle,guard,tx,'aborted');
      }
    }
    async function stageSourceCommit(job, decision, sha256, bytes) {
      const pending = index.sources[decision.key];
      if (!pending?.pending || pending.path !== decision.path ||
        !/^[a-f0-9]{64}$/i.test(sha256 || '') || !Number.isSafeInteger(bytes) || bytes < 0)
        throw new Error('Invalid Source commit recovery checkpoint.');
      const tx=await resumeSourceTransaction(rootHandle,guard,pending,decision.key);
      await advanceTransaction(rootHandle,guard,tx,'data_ready',{intended:{sha256,bytes}});
      await record('sources',decision.key,{...pending,project_id:job?.projectId||pending.project_id,
        file_id:job?.fileId||pending.file_id,sha256,bytes,ready_to_commit:true},tx);
    }
    async function completeSource(job,decision,target,sha256,bytes){
      await check();await currentGlobal('sources',decision.key);
      const file=await target.handle.getFile();
      if (!Number.isSafeInteger(bytes) || bytes < 0 || file.size !== bytes ||
          !/^[a-f0-9]{64}$/i.test(sha256 || '') || await digestStream(file) !== sha256)
        throw guardError('VAULT_DISK_VERIFY','Source on-disk size or SHA-256 did not match streamed bytes; pending recovery entry preserved.');
      if(!sameEvidence(await pathEvidence(rootHandle,decision.path),{sha256,bytes}))
        throw guardError('VAULT_DISK_VERIFY','Source path no longer matches the independently streamed bytes.');
      if(!workspace||!decision.key.startsWith(workspaceAccountId+'|')||!validPath(decision.path)||!decision.path.startsWith(workspacePrefix+'/'))
        throw Error('Source completion is outside verified workspace.');
      const pending=index.sources[decision.key];
      if(!pending||pending.path!==decision.path||pending.file_id!==job.fileId)throw stale();
      if(pending&&!pending.pending){
        if(!sameEvidence(projectEvidence(pending),{sha256,bytes}))throw stale();
        const tx=await resumeSourceTransaction(rootHandle,guard,pending,decision.key);
        if(tx&&tx.data.phase!=='committed')await advanceTransaction(rootHandle,guard,tx,'committed');
        return file;
      }
      if(!pending.ready_to_commit||!sameEvidence(projectEvidence(pending),{sha256,bytes}))throw stale();
      const tx=await resumeSourceTransaction(rootHandle,guard,pending,decision.key);
      await advanceTransaction(rootHandle,guard,tx,'data_verified',{intended:{sha256,bytes}});
      await record('sources',decision.key,{
        project_id: job.projectId, file_id: job.fileId,
        name: job.name, original_filename: job.name, stored_filename: decision.path.split('/').at(-1),
        filename_aliased: !!decision.filename_alias_from || decision.path.split('/').at(-1) !== job.name,
        category: job.category, path: decision.path,
        source_identity: job.sourceIdentity || null, attached_at: job.attachedAt || null,
        remote_fingerprint: decision.remote, sha256, bytes,
        local_last_modified: file.lastModified,
        saved_at:new Date().toISOString(),...(tx?{transaction_id:tx.data.id}:{})
      },tx);
      await advanceTransaction(rootHandle,guard,tx,'committed');
      return file;
    }
    async function knownProjects(prefix,accountId){
      if(prefix!==workspacePrefix||accountId!==workspaceAccountId)throw Error('Workspace mismatch.');
      return storage.knownProjects(containerRows,prefix);
    }
    async function trashChat(id,expected,observation){
      if(!guard||!workspace||!expected||!['provider_flag','user_confirmed','presumed_deleted'].includes(observation?.evidence)||
         observation.evidence==='presumed_deleted'&&!(Number.isInteger(observation.observations)&&observation.observations>=3))
        throw Error('A guarded, confirmed deletion is required.');
      await currentWorkspace(id);
      const previous=workspace.chats[id];
      if(!previous||previous.path!==expected.path||previous.sha256!==expected.sha256||previous.bytes!==expected.bytes)
        throw Error('Chat record changed after review.');
      if(previous.path.startsWith(workspacePrefix+'/Deleted/'))throw Error('Chat is already in Trash.');
      if(previous.local_restore_at&&observation.evidence!=='user_confirmed')throw Error('Locally restored chat is protected from automatic Trash.');
      const old=await lookupFile(rootHandle,previous.path);
      if(!old||!await matchesChatFile(old.handle,previous))throw Error('Original Markdown is missing or locally modified.');
      const file=await old.handle.getFile();
      if(file.size>12*1024*1024)throw Error('Chat exceeds the safe Trash transfer limit.');
      const fields=await readChatHeader(file);
      if(fields?.conversation_id!==id||fields.deleted_observed_at||fields.deletion_evidence)throw Error('Unexpected original chat header.');
      const target=workspacePrefix+'/Deleted/Chats/'+previous.path.slice(workspacePrefix.length+1);
      const extra={deleted_observed_at:observation.at,deletion_evidence:observation.evidence};
      if(!trashInfo(workspacePrefix,target,extra))throw Error('Invalid Trash destination or observation.');
      const original=await file.text();
      if(ChatArchiveHash.hex(encoder.encode(original))!==previous.sha256)throw Error('Original bytes changed or are not valid UTF-8.');
      const eol=original.startsWith('---\r\n')?'\r\n':'\n';
      const text=withChatFields(original,extra,['local_restore_at']);
      return writeText(target,text,{kind:'chats',key:workspaceAccountId+'|'+id,
        remoteChat:{projectId:previous.project_id,gptId:previous.gpt_id,gptName:previous.gpt_name,archived:previous.archived,
          updated:previous.updated,reconcile:true,trash:true},recovery:true});
    }
    async function restoreChat(id,expected){
      if(!guard||!workspace||!expected)throw Error('A guarded local restore is required.');
      await currentWorkspace(id);
      const previous=workspace.chats[id],deleted=previous&&trashInfo(workspacePrefix,previous.path,previous);
      if(!deleted||previous.purge_pending||previous.path!==expected.path||previous.sha256!==expected.sha256||previous.bytes!==expected.bytes)throw Error('Trash record changed; reload it.');
      const loc=await lookupFile(rootHandle,previous.path);
      if(!loc||!await matchesChatFile(loc.handle,previous))throw Error('Trash Markdown is missing or locally modified.');
      const file=await loc.handle.getFile();if(file.size>12*1024*1024)throw Error('Chat exceeds the safe restore transfer limit.');
      const original=await file.text();if(ChatArchiveHash.hex(encoder.encode(original))!==previous.sha256)throw Error('Trash bytes changed.');
      const text=withChatFields(original,{local_restore_at:new Date().toISOString()},['deleted_observed_at','deletion_evidence']);
      return writeText(deleted.original_path,text,{kind:'chats',key:workspaceAccountId+'|'+id,
        remoteChat:{projectId:previous.project_id,gptId:previous.gpt_id,gptName:previous.gpt_name,archived:previous.archived,updated:previous.updated,reconcile:true,localRestore:true},recovery:true});
    }
    function resourceOriginalPath(key,rec){
      const path=rec?.deleted_at?rec.original_path:rec?.path;
      const identity=typeof path==='string'&&validPath(path)?storage.maintenanceSourceIdentity(key,path,workspacePrefix,workspaceAccountId,containerRows):null;
      return identity&&identity.file_id===rec.file_id&&(identity.project_id||null)===(rec.project_id||null)?path:null;
    }
    async function moveSource(key,expected,{restore=false,automatic=false,at}={}){
      if(!guard||!workspace||!key.startsWith(workspaceAccountId+'|'))throw Error('A guarded resource move is required.');
      await currentGlobal('sources',key);
      const old=index.sources[key],original=resourceOriginalPath(key,old);
      if(!old||!expected||!original||old.pending||old.purge_pending||old.path!==expected.path||old.sha256!==expected.sha256||old.bytes!==expected.bytes)
        throw Error('Resource identity or revision changed; retained.');
      const trash=workspacePrefix+'/Deleted/Files/'+original.slice(workspacePrefix.length+1);
      if(restore?(!old.deleted_at||old.path!==trash):old.deleted_at||old.local_restore_at||old.path!==original)return {status:'skipped'};
      const target=restore?original:trash;
      if(Object.entries(index.sources).some(([k,r])=>k!==key&&(r.path===old.path||r.path===target)))return {status:'conflict',reason:'Shared resource path; retained.'};
      const ev=projectEvidence(old),loc=await lookupFile(rootHandle,old.path);
      if(!loc||!ev||!Number.isSafeInteger(ev.bytes)||!await matchesChatFile(loc.handle,old))return {status:'conflict',reason:'Resource missing or locally modified; retained.'};
      const before=await pathEvidence(rootHandle,target),empty=incomingEvidence(new Uint8Array(0));
      // A prior attempt may have created an empty destination before opening
      // the stream, or written a complete copy before updating the index.
      // Reuse only a unique receipt for a previously absent destination.
      const retry=before?await interruptedReceipt('source',key,target,old.path,null,ev):null;
      if(before&&!sameEvidence(before,ev)&&!(retry&&sameEvidence(before,empty)))return {status:'conflict',reason:'Destination contains different bytes; retained.'};
      const tx=retry||await beginTransaction(rootHandle,guard,{kind:'source',key,path:target,previous:before,intended:ev,previous_path:old.path});
      if(!sameEvidence(before,ev)){
        const dest=await parentDirectory(rootHandle,target,true);await check();await expectPath(rootHandle,target,before);
        const handle=await dest.dir.getFileHandle(dest.filename,{create:!before});
        await expectPath(rootHandle,target,empty);
        let stream=null,reader=null,total=0;const sha=new ChatArchiveHash.Sha256();
        try{stream=await handle.createWritable({mode:'exclusive'});reader=(await loc.handle.getFile()).stream().getReader();
          for(;;){const r=await reader.read();if(r.done)break;total+=r.value.byteLength;if(total>ev.bytes)throw stale();await check();sha.update(r.value);await stream.write(r.value);}
          if(total!==ev.bytes||sha.hex()!==ev.sha256)throw stale();await check();await expectPath(rootHandle,target,empty);await stream.close();stream=null;
        }catch(e){try{await stream?.abort();}catch{}throw e;}finally{reader?.releaseLock();}
      }
      await check();await expectPath(rootHandle,target,ev);await expectPath(rootHandle,old.path,ev);
      await advanceTransaction(rootHandle,guard,tx,'data_verified',retry?{recovered_at:new Date().toISOString()}:{});
      const next={...old,path:target,transaction_id:tx.data.id};
      if(restore){delete next.deleted_at;delete next.deletion_evidence;delete next.original_path;if(!automatic)next.local_restore_at=new Date().toISOString();else delete next.local_restore_at;}
      else{next.original_path=original;next.deleted_at=at;next.deletion_evidence='presumed_deleted';}
      await record('sources',key,next,tx);
      await check();await expectPath(rootHandle,old.path,ev);await loc.dir.removeEntry(loc.filename);
      await advanceTransaction(rootHandle,guard,tx,'committed');
      return {status:'saved',path:target,sha256:ev.sha256,recovered:!!retry};
    }
    async function quarantineSource(key,expected,observation){
      if(observation?.complete!==true||!Number.isInteger(observation.observations)||observation.observations<3||!Number.isFinite(Date.parse(observation.at||'')))return {status:'deferred',reason:'Three complete resource inventories required.'};
      return moveSource(key,expected,{at:observation.at});
    }
    async function restoreSource(key,expected,automatic=false){return moveSource(key,expected,{restore:true,automatic});}
    // Permanent deletion is an explicit guarded operation on a verified Trash
    // record only. A durable pending marker permits a safe retry after an
    // interruption between removal and the final index update.
    async function purgeTrash(kind,key,expected){
      if(!guard||!workspace||!['manual_export','trash_purge'].includes(guard.operation)||!expected)throw Error('A guarded explicit Trash purge is required.');
      const chat=kind==='chat';
      if(!chat&&kind!=='file')throw Error('Unknown Trash item type.');
      if(chat)await currentWorkspace(key);else await currentGlobal('sources',key);
      const old=chat?workspace.chats[key]:index.sources[key];
      if(!old||old.path!==expected.path||old.sha256!==expected.sha256||old.bytes!==expected.bytes)throw Error('Trash record changed; reload it.');
      const original=chat?trashInfo(workspacePrefix,old.path,old)?.original_path:resourceOriginalPath(key,old);
      if(!original||!chat&&(!key.startsWith(workspaceAccountId+'|')||!old.deleted_at||old.pending||old.path!==workspacePrefix+'/Deleted/Files/'+original.slice(workspacePrefix.length+1)))throw Error('Only indexed Trash copies can be deleted.');
      const shared=[...Object.entries(workspace.chats).filter(([k])=>!chat||k!==key),...Object.entries(index.sources).filter(([k])=>chat||k!==key),...Object.entries(index.metadata)];
      if(shared.some(([,r])=>r.path===old.path))throw Error('Trash path is shared; retained.');
      const ev=projectEvidence(old),path=old.path;
      if(!Number.isSafeInteger(ev?.bytes)||ev.bytes<0||!ev.sha256)throw Error('Trash evidence is incomplete.');
      const update=(value,tx)=>chat?recordWorkspaceChat(key,value,tx):record('sources',key,value,tx);
      const loc=await lookupFile(rootHandle,path);
      if(loc&&!await matchesChatFile(loc.handle,old))throw Error('Trash bytes differ from index; local edit preserved.');
      if(chat&&loc&&(await readChatHeader(await loc.handle.getFile()))?.conversation_id!==key)throw Error('Trash chat identity mismatch.');
      // Validate prospective catalog publication before removing the Trash bytes.
      let libraryUpdate=null;
      if(!chat&&!Object.entries(index.sources).some(([k,r])=>k!==key&&r.file_id===old.file_id)){
        const inventoryPath=storage.resourcePath(workspacePrefix,'library'),packet=await readJson(rootHandle,inventoryPath);
        if(packet){
          L.validateLibraryPacket(packet,workspaceAccountId,{reading:true});
          let changed=false;
          for(const item of packet.catalog.items)if(item.file_id===old.file_id&&!item.local_purged){
            item.local_purged=true;delete item.local_trash;delete item.local_archive;delete item.archive;
            item.archive_eligibility={selectable:false,reason:'Local Trash copy permanently deleted'};changed=true;
          }
          if(changed){packet.commit_id=root.crypto.randomUUID();packet.saved_at=new Date().toISOString();
            libraryUpdate={path:inventoryPath,text:L.serializeLibraryPacket(packet,workspaceAccountId)};}
        }
      }
      let tx;
      if(old.purge_pending){
        const jp=journalPath(workspacePrefix,old.purge_pending),receipt=await jsonSnapshot(rootHandle,jp),d=receipt.data;
        if(!d||d.schema!=='cae.write-transaction.v2'||d.id!==old.purge_pending||d.account_id!==workspaceAccountId||d.kind!=='purge_'+kind||d.key!==safeJournalKey(key)||d.path!==path||!sameEvidence(d.previous,ev)||d.intended!==null||!['prepared','data_ready'].includes(d.phase))throw Error('Interrupted purge receipt could not be verified.');
        if(!loc&&d.phase!=='data_ready')throw Error('Trash file is missing without verified removal intent.');
        tx={path:jp,data:d,evidence:receipt.evidence};
      }else{
        if(!loc)throw Error('Trash file is missing; inspect Vault integrity.');
        tx=await beginTransaction(rootHandle,guard,{kind:'purge_'+kind,key,path,previous:ev,intended:null});
        await update({...old,purge_pending:tx.data.id},tx);
      }
      if(loc){await check();await expectPath(rootHandle,path,ev);await advanceTransaction(rootHandle,guard,tx,'data_ready');
        await check();await expectPath(rootHandle,path,ev);await loc.dir.removeEntry(loc.filename);}
      await check();await expectPath(rootHandle,path,null);
      if(libraryUpdate){
        const res=await writeText(libraryUpdate.path,libraryUpdate.text,{kind:'metadata',key:workspaceAccountId+'|library:inventory',protectLocal:true,recovery:true});
        if(res.status==='conflict')throw Error('Library inventory changed; review before completing purge.');
      }
      await update(undefined,tx);await advanceTransaction(rootHandle,guard,tx,'committed');
      return {status:'deleted',path};
    }
    async function clearResourceRestore(key,expected){
      await currentGlobal('sources',key);const old=index.sources[key];
      if(old?.local_restore_at&&old.path===expected.path&&old.sha256===expected.sha256){const next={...old};delete next.local_restore_at;await record('sources',key,next);}
    }
    // The controller cannot authorize another store by supplying a matching
    // workspace label. Check the live writer owner and this opened root.
    async function verifyDialogueScope({providerId,workspaceId},operationId,prefix,handle){
      if(!guard||!workspace||handle!==rootHandle||workspacePrefix!==prefix||
         workspaceAccountId!==workspaceId||storage.providerId!==providerId||
         guard.jobId!==operationId||!['manual_export','background_update','legacy_import'].includes(guard.operation))
        throw guardError('VAULT_GUARD_UNAVAILABLE','Dialogue scope does not match the active writer.');
      await checkSharedGuard(rootHandle,guard,workspaceAccountId);
    }
    return { index, rootHandle, verifyDialogueScope, writeText, interruptedChatWrite, recoverMetadata, reconcileVerifiedReceipts, decideChat, trashChat, restoreChat, useWorkspace, decideSource, beginSource, abortSource, stageSourceCommit, completeSource,
      knownProjects, quarantineSource, restoreSource, purgeTrash, clearResourceRestore, registerContainers,containerRows,
      retryEmptyLegacyCopy,getSourceIndex: key => index.sources[key] || null };
  }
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
  async function rememberDirectory(handle) { await transact('readwrite', s => s.put(handle, DB_KEY)); }
  async function restoreDirectory() { return (await transact('readonly', s => s.get(DB_KEY))) || null; }
  async function rememberWorkspaceDirectory(accountId, handle) {
    if (!accountId || typeof accountId !== 'string') throw new Error('Workspace ID required.');
    const key='workspace-directory:' + localAccountKey(accountId);
    await transact('readwrite', s => handle==null?s.delete(key):s.put(handle,key));
  }
  async function restoreWorkspaceDirectory(accountId) {
    return (await transact('readonly', s => s.get('workspace-directory:' + localAccountKey(accountId)))) || null;
  }
  // Local physical handle for parked captures/portable pause receipts. Distinct
  // from the live workspace binding and from the last-used folder candidate.
  const pausedDirectoryKey=account=>'paused-directory:'+localAccountKey(account);
  async function restorePausedDirectory(account){return (await transact('readonly',s=>s.get(pausedDirectoryKey(account))))||null;}
  async function rememberPausedDirectory(account,handle,{preserve=false}={}){
    if(!storage.validAccount(account))throw Error('Verified workspace required.');
    const prior=preserve?await restorePausedDirectory(account):null;
    if(prior)return; // retained work stays pinned to its first physical root
    await transact('readwrite',s=>handle==null?s.delete(pausedDirectoryKey(account)):s.put(handle,pausedDirectoryKey(account)));
  }
  const editPolicyKey=account=>'local-edit-policy:'+localAccountKey(account);
  async function readLocalEditPolicy(dir,account){
    if(!dir||!storage.validAccount(account))return 'preserve';
    try{const row=await transact('readonly',s=>s.get(editPolicyKey(account)));if(row?.mode!=='replace'||!row.handle)return 'preserve';await verifySameDirectory(dir,row.handle);await verifySameDirectory(dir,await restoreWorkspaceDirectory(account));return 'replace';}catch{return 'preserve';}
  }
  async function setLocalEditPolicy(dir,account,mode){
    if(!['preserve','replace'].includes(mode)||!storage.validAccount(account)||!await hasPermission(dir,false)||!await registeredWorkspace(dir,account))throw Error('Connect a registered Vault first.');
    await verifySameDirectory(dir,await restoreWorkspaceDirectory(account));
    await transact('readwrite',s=>s.put({mode,handle:dir},editPolicyKey(account)));return mode;
  }
  // A legacy Markdown index does not establish prior resource coverage. Allow
  // opt-in replacement only if fresh provider bytes reconstruct that exact
  // committed revision. No speculative overwrite of a newer/different capture.
  function canReplaceLocal(previous,target,before,hash,remoteChat,id,at=Date.now()){
    return !!previous&&previous.path===target&&!previous.deleted_observed_at&&!previous.local_restore_at&&!previous.purge_pending&&!!before&&!sameEvidence(before,previous)&&hash===previous.sha256&&remoteChat?.id===id&&Number.isFinite(remoteChat.providerReadAt)&&remoteChat.providerReadAt<=at&&at-remoteChat.providerReadAt<=5*60*1000&&chatTimestamp(remoteChat.updated)!==null&&chatTimestamp(remoteChat.updated)===chatTimestamp(previous.updated)&&!remoteChat.trash&&!remoteChat.localRestore;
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
  // Bounded, disposable integrity observations shared by worker and UI.
  // 64 shards avoid rewriting an entire large workspace on each check. Keys
  // include native root identity and exact index generation (not directory name).
  const checkShard=id=>parseInt(ChatArchiveHash.hex(encoder.encode(id)).slice(0,2),16)%64;
  async function chatCheckScope(dir,prefix,account){
    if(!storage.validAccount(account)||!storage.validPrefix(prefix)||!dir||!(await hasPermission(dir,false)))return null;
    await verifySameDirectory(dir,await restoreWorkspaceDirectory(account));
    const reg=await registeredWorkspace(dir,account);if(reg?.prefix!==prefix)return null;
    const key=await rootIdentity(dir);return key?'cae.chat-checks.v1:'+JSON.stringify([key,storage.providerId,account,prefix])+':':null;
  }
  async function checkShards(scope,groups,write=false){
    const db=await openDB();try{return await deadline(new Promise((resolve,reject)=>{
      const tx=db.transaction(DB_STORE,write?'readwrite':'readonly'),store=tx.objectStore(DB_STORE),out=Object.create(null);
      tx.oncomplete=()=>resolve(out);tx.onerror=()=>reject(tx.error||Error('Integrity evidence transaction failed.'));tx.onabort=()=>reject(tx.error||Error('Integrity evidence transaction aborted.'));
      for(const [bucket,rows] of groups){const key=scope+bucket,req=store.get(key);req.onsuccess=()=>{
        const data=Object.assign(Object.create(null),req.result||{});
        if(write){for(const [id,v] of rows)if(!data[id]||v.at>=data[id].at)data[id]=v;
          // Bound each shard by observations, not by hot/cold enrollment. The
          // planner treats evicted evidence as due; no resource is excluded.
          const entries=Object.entries(data).sort((a,b)=>b[1].at-a[1].at||a[0].localeCompare(b[0])).slice(0,512);
          store.put(Object.fromEntries(entries),key);
        }else for(const [id,r] of rows){const v=data[id];if(v?.key===chatCheckKey(r)&&Number.isFinite(v.at)&&v.at>=0&&['verified','modified','missing','evidence_mismatch','header_unreadable','check_failed','unverified'].includes(v.integrity)&&(v.capture==null||typeof v.capture==='boolean')&&(v.coverage==null||typeof v.coverage==='object'&&!Array.isArray(v.coverage))&&(v.integrity==='verified'||v.capture==null&&v.coverage==null))out[id]=v;}
      };}
    }),5000,'Integrity evidence cache');}finally{db.close();}
  }
  function groupedChecks(rows){const groups=new Map();for(const [id,r] of Object.entries(rows||{})){if(!r)continue;const bucket=checkShard(id);if(!groups.has(bucket))groups.set(bucket,[]);groups.get(bucket).push([id,r]);}return groups;}
  async function readChatChecks(dir,prefix,account,records){try{const scope=await chatCheckScope(dir,prefix,account);return scope?await checkShards(scope,groupedChecks(records)):Object.create(null);}catch{return Object.create(null);}}
  async function rememberChatChecks(dir,prefix,account,records,integrity,capture={},coverage={},at=Date.now()){
    try{const scope=await chatCheckScope(dir,prefix,account);if(!scope)return;const rows=Object.create(null);for(const [id,status] of Object.entries(integrity||{}))if(records[id])rows[id]={key:chatCheckKey(records[id]),at,integrity:status,capture:capture[id]??null,coverage:coverage[id]??null};if(Object.keys(rows).length)await checkShards(scope,groupedChecks(rows),true);}catch{} // cache failure never authorizes or blocks a Vault write
  }
  // The browser-local lock is the proof that no previous operation from this
  // installation is still executing. The returned token cannot be manufactured
  // by a caller or reused after release.
  const Coordinator=root.CAEWriterCoordinator||(typeof require==='function'?require('./writer-coordinator.js'):null);
  if(!Coordinator)throw Error('Common Writer Coordinator unavailable.');
  const coordinator=Coordinator.create({storage,registrationClaimDir:defaultStorage.claimDir,parentDirectory,isMissing,deadline,assertAllowed,localAccountKey,rootIdentity});
  const {acquireLock, acquireVaultGuard, acquireMaintenanceGuard, inspectMaintenanceClaims, clearMaintenanceClaims, inspectWriterClaims, writerClaimSummary, writerDiagnostics, writerStage, TRACE_SETTING, clearWriterClaims, INSTALL_KEY, CLAIM_DIR, guardError, validUUID, traceWord, traceEvent, checkSharedGuard, withRegistrationGuard}=coordinator;
  // Maintenance uses the same physical writer and guard, but it must be
  // able to read a broken JSON control file without opening that index.
  // Never grant this interface authority over archive payloads.
  async function maintenanceScope(rootHandle,account){
    if(!storage.validAccount(account))throw Error('Verified maintenance workspace required.');
    const matches=[];
    for(const {name,handle} of await providerDirectories(rootHandle)){
      if(handle.kind!=='directory'||!name.startsWith('Workspace_'))continue;
      const prefix=storage.folderName+'/'+name;
      let manifest;try{manifest=await readJson(rootHandle,L.workspaceManifest(prefix));}
      catch(e){if(e?.name==='SyntaxError')continue;throw e;}
      if(manifest?.schema==='cae.workspace.v2'&&manifest.account_id===account&&
         manifest.provider_id===storage.providerId&&manifest.prefix===prefix&&validPath(L.workspaceManifest(prefix)))matches.push(prefix);
    }
    if(matches.length!==1)throw Error('Maintenance requires one verified v2 workspace manifest; no paths were changed.');
    const prefix=matches[0];
    const registration=await lookupFile(rootHandle,L.workspaceRegistration(storage.providerId,account));
    if(registration){
      const r=(await maintenanceSnapshot(rootHandle,L.workspaceRegistration(storage.providerId,account))).data;
      if(r&&((r.account_id&&r.account_id!==account)||(r.provider_id&&r.provider_id!==storage.providerId)||
             (r.prefix&&r.prefix!==prefix)))throw Error('Conflicting workspace registration; manual review required.');
    }
    return prefix;
  }
  async function maintenanceSnapshot(rootHandle,path,maxBytes=16*1024*1024){
    const loc=await lookupFile(rootHandle,path);
    if(!loc)return {evidence:null,text:null,data:null,parseError:false};
    const file=await loc.handle.getFile();
    if(file.size>maxBytes)throw Error('Maintenance control file exceeds safety limit: '+path);
    const bytes=new Uint8Array(await file.arrayBuffer()),text=new TextDecoder().decode(bytes);
    let data=null,parseError=false;try{data=JSON.parse(text);}catch{parseError=true;}
    return {evidence:incomingEvidence(bytes),text,data,parseError};
  }
  // Root-exclusive admission for a preverified typed artifact root. No v2
  // index/layout initialization and no independent writer. The caller must
  // prove format and current binding before even acquiring a disk claim.
  async function withArtifactGuard(rootHandle,account,verify,fn,artifactRoot){
    if(typeof verify!=='function'||typeof fn!=='function'||!storage.validAccount(account))
      throw guardError('VAULT_GUARD_UNAVAILABLE','Verified artifact root and workspace required.');
    await verify();
    const unlock=await acquireLock(true,{rootHandle,maintenance:true});
    if(!unlock)throw guardError('VAULT_BUSY','A local Vault writer is still active.');
    let release;
    try{
      await verify();
      release=await acquireMaintenanceGuard(rootHandle,unlock,{workspaceId:account,artifactRoot,verify});
      const guard=coordinator.currentGuard(unlock);
      const check=async()=>{await verify();await checkSharedGuard(rootHandle,guard,account);};
      await check();return await fn(check);
    }finally{try{await release?.();}finally{await unlock();}}
  }
  async function withMaintenance(rootHandle,account,fn){
    const unlock=await acquireLock(true,{rootHandle,maintenance:true});if(!unlock)throw guardError('VAULT_BUSY','A local Vault writer is still active; retry after release.');
    let release;
    try{
      release=await acquireMaintenanceGuard(rootHandle,unlock,{workspaceId:account,waitMs:15000});
      const guard=coordinator.currentGuard(unlock),check=()=>checkSharedGuard(rootHandle,guard,account);
      const prefix=await maintenanceScope(rootHandle,account);
      const journal=L.journalDir(prefix),base=prefix+'/.cae/maintenance';
      const controls=new Set([L.rootManifest,L.workspaceRegistration(storage.providerId,account),workspaceIndexPath(prefix),
        L.resourceIndex(prefix),L.containerIndex(prefix)]);
      const runId=root.crypto.randomUUID(),run=base+'/run-'+runId;
      const stableText=x=>JSON.stringify(x,null,2)+'\n';
      const put=async(path,body,expected=null)=>writePhysical(rootHandle,path,body,{expected,check});
      const hash=async path=>pathEvidence(rootHandle,path);
      const exact=async(path,expected)=>{await check();await expectPath(rootHandle,path,expected);};
      // Stage the exact original bytes, proposed bytes and durable intent.
      // An interrupted repair can be re-reviewed from the current disk state;
      // all earlier evidence remains under this run directory.
      async function replaceControl(path,before,body,proofs=[]){
        if(!controls.has(path)||typeof body!=='string'||encoder.encode(body).byteLength>16*1024*1024)
          throw Error('Unsupported maintenance control replacement.');
        if(!Array.isArray(proofs)||proofs.length>30000)throw Error('Invalid maintenance proof set.');
        const incoming=encoder.encode(body),intended=incomingEvidence(incoming);
        await exact(path,before);
        for(const item of proofs){
          if(!validPath(item.path)||!item.path.startsWith(prefix+'/')||!item.evidence)throw Error('Invalid scoped repair proof.');
          await exact(item.path,item.evidence);
        }
        if(sameEvidence(before,intended))return {path,status:'unchanged'};
        const id=root.crypto.randomUUID(),stem=run+'/'+id;
        let original=null;
        if(before){
          const loc=await lookupFile(rootHandle,path),f=await loc.handle.getFile();
          const raw=new Uint8Array(await f.arrayBuffer());
          if(!sameEvidence(incomingEvidence(raw),before))throw stale();
          original=stem+'.before.bin';await put(original,raw);await exact(original,before);
        }
        const staged=stem+'.after.json';await put(staged,incoming);await exact(staged,intended);
        const receipt=stem+'.repair.json',record={schema:'cae.maintenance-repair.v1',account_id:account,prefix,path,
          previous:before,intended,backup:original,staged,phase:'prepared'};
        const first=stableText(record);await put(receipt,first);
        for(const item of proofs)await exact(item.path,item.evidence);
        await exact(path,before);
        // No data writes or deletion are allowed by this entrypoint.
        await put(path,incoming,before);await exact(path,intended);
        const committed=stableText({...record,phase:'committed'});
        await put(receipt,committed,incomingEvidence(encoder.encode(first)));
        return {path,status:'repaired',receipt};
      }
      // Pack terminal journal receipts before removing any individual file.
      // The packed text is exact, with a SHA-256 per entry. Interruption
      // between pack and removal leaves redundant evidence, never less.
      async function packReceipts(rows){
        if(!Array.isArray(rows)||!rows.length||rows.length>128)throw Error('Invalid receipt batch.');
        const entries=[];
        for(const row of rows){
          if(!validUUID(row.id)||row.path!==journal+'/tx-'+row.id+'.json')throw Error('Invalid receipt path.');
          const snap=await maintenanceSnapshot(rootHandle,row.path,65536),d=snap.data;
          if(!sameEvidence(snap.evidence,row.evidence)||d?.schema!=='cae.write-transaction.v2'||d.account_id!==account||
             d.id!==row.id||!['committed','aborted'].includes(d.phase)||!validPath(d.path)||!d.path.startsWith(prefix+'/'))
            throw stale();
          if(!sameEvidence(incomingEvidence(encoder.encode(snap.text)),snap.evidence))throw Error('Journal receipt is not exact UTF-8.');
          entries.push({id:row.id,evidence:snap.evidence,text:snap.text});
        }
        const pack=run+'/receipts-'+root.crypto.randomUUID()+'.json';
        const raw=stableText({schema:'cae.maintenance-receipts.v1',account_id:account,prefix,entries});
        if(encoder.encode(raw).byteLength>16*1024*1024)throw Error('Receipt pack too large.');
        await put(pack,raw);await exact(pack,incomingEvidence(encoder.encode(raw)));
        let removed=0;
        for(const row of rows){
          await exact(row.path,row.evidence);await check();
          const loc=await lookupFile(rootHandle,row.path);if(!loc)throw stale();
          await loc.dir.removeEntry(loc.filename);removed++;
        }
        return {pack,removed};
      }
      async function finishRepairReceipt(row){
        if(!row||!validPath(row.path)||!row.path.startsWith(base+'/run-')||!row.path.endsWith('.repair.json'))
          throw Error('Invalid maintenance repair receipt path.');
        const snap=await maintenanceSnapshot(rootHandle,row.path,65536),d=snap.data;
        if(!sameEvidence(snap.evidence,row.evidence)||d?.schema!=='cae.maintenance-repair.v1'||d.account_id!==account||
           d.prefix!==prefix||d.phase!=='prepared'||!controls.has(d.path))throw stale();
        const stem=row.path.slice(0,-'.repair.json'.length);
        if(d.staged!==stem+'.after.json'||d.backup!==(d.previous?stem+'.before.bin':null))throw stale();
        await exact(d.staged,d.intended);if(d.previous)await exact(d.backup,d.previous);
        await exact(d.path,d.intended);await exact(row.path,row.evidence);
        await put(row.path,stableText({...d,phase:'committed'}),row.evidence);
        return {receipt:row.path,path:d.path,status:'recovered'};
      }
      async function report(data){
        const path=run+'/report.json';await put(path,stableText(data));return path;
      }
      return await fn({prefix,run,check,replaceControl,packReceipts,finishRepairReceipt,report});
    }finally{try{await release?.();}finally{await unlock();}}
  }
  // Common Service Journal storage port. Only this trusted adapter can
  // publish/remove service history under an ordinary scoped Writer guard.
  const serviceJournal=()=>root.CAEServiceJournal||(typeof require==='function'?require('./service-journal.js'):null);
  const journalPolicyKey=a=>'journal-maintenance:'+localAccountKey(a);
  async function journalPolicy(account){
    if(!storage.validAccount(account))throw Error('Verified Workspace required.');
    return (await transact('readonly',s=>s.get(journalPolicyKey(account))))||null;
  }
  async function journalAccounts(){
    const keys=await transact('readonly',s=>s.getAllKeys()),accounts=[];
    for(const key of keys){if(typeof key!=='string'||!key.startsWith('journal-maintenance:'))continue;
      let a=key.slice('journal-maintenance:'.length);if(!legacy){try{const row=JSON.parse(a);if(!Array.isArray(row)||row[0]!==storage.providerId)continue;a=row[1];}catch{continue;}}
      if(storage.validAccount(a)&&(await journalPolicy(a))?.enabled===true)accounts.push(a);
    }return accounts;
  }
  async function setJournalPolicy(dir,account,enabled,confirmed=false){
    if(!storage.validAccount(account)||typeof enabled!=='boolean')throw Error('Verified Workspace required.');
    if(!enabled){const prior=await journalPolicy(account);if(prior)await transact('readwrite',s=>s.put({...prior,enabled:false},journalPolicyKey(account)));return false;}
    if(!dir||!await hasPermission(dir,false))throw Error('Connect the verified Vault first.');
    await verifySameDirectory(dir,await restoreWorkspaceDirectory(account));const reg=await registeredWorkspace(dir,account);
    if(!reg)throw Error('Connect a registered Vault first.');
    if(enabled&&confirmed!==true)throw Error('Confirm that all writers using this Vault support the new service journal or are stopped.');
    await transact('readwrite',s=>s.put({enabled,handle:dir,prefix:reg.prefix,version:1},journalPolicyKey(account)));return enabled;
  }
  async function serviceJournalPort(dir,account,{guard=null,check=()=>{}}={}){
    const J=serviceJournal();if(!J)throw Error('Common service journal unavailable.');
    const reg=await registeredWorkspace(dir,account);if(!reg)throw Error('Registered Workspace required.');
    const scope={provider:storage.providerId,account,prefix:reg.prefix},paths=J.layout(scope,J.transactionPolicy),allowedDirs=new Set([paths.loose,paths.notebooks,paths.journal]);
    const exactPath=(path,write=false)=>{const at=path.lastIndexOf('/'),base=path.slice(0,at),name=path.slice(at+1);
      if(!validPath(path)||!allowedDirs.has(base)||!(base===paths.loose?J.transactionPolicy.looseName(name):base===paths.notebooks?/^nb-[a-f0-9]{64}\.json$/.test(name):['state.json','index.json'].includes(name)||/^seg-[a-f0-9]{64}\.json$/.test(name))||write&&base===paths.loose)throw Error('Unsafe service journal path.');return base;};
    const verify=async()=>{await check();if(guard)await checkSharedGuard(dir,guard,account);};
    const io={validPath,uuid:()=>root.crypto.randomUUID(),check:verify,
      async list(path){if(!allowedDirs.has(path))throw Error('Unsafe journal directory.');await check();let h;try{h=(await parentDirectory(dir,path+'/placeholder',false)).dir;}catch(e){if(isMissing(e))return [];throw e;}
        const rows=[];for await(const [name,item] of h.entries()){await check();if(rows.length>=200000)throw Error('Service journal directory exceeds supported inventory bound; manual review required.');
          const row={name,kind:item.kind};if(path===paths.notebooks&&item.kind==='file'&&/^nb-[a-f0-9]{64}\.json$/.test(name))row.modified=(await item.getFile()).lastModified;rows.push(row);}
        return rows;},
      async read(path,max){exactPath(path);await check();const loc=await lookupFile(dir,path);if(!loc)return {evidence:null,text:null};const f=await loc.handle.getFile();if(f.size>max)return {oversized:true};return maintenanceSnapshot(dir,path,max);},
      async assert(path,expected){exactPath(path);await verify();await expectPath(dir,path,expected);},
      async put(path,text,expected){if(!guard)throw Error('Journal write requires Writer guard.');exactPath(path,true);await verify();await writePhysical(dir,path,text,{expected,check:verify});},
      async remove(path,expected){if(!guard||!expected)throw Error('Journal retirement requires Writer guard and exact evidence.');const base=exactPath(path);if(base!==paths.loose&&base!==paths.notebooks)throw Error('Final history segments cannot be removed.');
        await verify();await expectPath(dir,path,expected);const loc=await lookupFile(dir,path);if(!loc)throw stale();await verify();await loc.dir.removeEntry(loc.filename);}
    };
    return {scope,engine:J.create({scope,io})};
  }
  async function journalStatus(dir,account){const p=await journalPolicy(account),{engine,scope}=await serviceJournalPort(dir,account);let enabled=false;
    if(p?.enabled===true&&p.prefix===scope.prefix)try{await verifySameDirectory(dir,p.handle);await verifySameDirectory(dir,await restoreWorkspaceDirectory(account));enabled=true;}catch{}
    return {enabled,...await engine.status({inventory:true})};}
  async function* journalHistory(dir,account,{check=()=>{}}={}){const {engine}=await serviceJournalPort(dir,account,{check});yield* engine.history();}
  async function compactJournal(account){
    const p=await journalPolicy(account);if(!p?.enabled)return {status:'disabled',more:false};
    const dir=await restoreWorkspaceDirectory(account);if(!dir||!await hasPermission(dir,false))return {status:'permission_required',more:false};
    try{await verifySameDirectory(dir,p.handle);}catch{return {status:'binding_changed',more:false};}
    const lock=await acquireLock(true,{rootHandle:dir,workspaceId:account});if(!lock)return {status:'busy',more:true};let release;
    try{release=await acquireVaultGuard(dir,lock,{workspaceId:account,operation:'journal_compaction',trigger:'alarm'});
      const guard=coordinator.currentGuard(lock);let checkedAt=0;const check=async()=>{if(Date.now()-checkedAt<1000)return;await verifySameDirectory(dir,await restoreWorkspaceDirectory(account));const current=await journalPolicy(account);if(!current?.enabled||current.prefix!==p.prefix)throw guardError('VAULT_STALE','Journal maintenance binding changed.');await verifySameDirectory(dir,current.handle);checkedAt=Date.now();};
      await check();const {scope,engine}=await serviceJournalPort(dir,account,{guard,check});if(scope.prefix!==p.prefix)throw stale();
      // Missing or malformed indexes cannot prove absence of references.
      const refs=new Set(),controls=[[workspaceIndexPath(scope.prefix),WORKSPACE_SCHEMA,['chats']],[L.resourceIndex(scope.prefix),storage.indexSchema,['chats','sources','metadata']]];
      for(const [path,schema,kinds] of controls){const snap=await maintenanceSnapshot(dir,path);const data=snap.data;
        if(data?.schema!==schema||data.account_id!==account||kinds.some(k=>!data[k]||typeof data[k]!=='object'||Array.isArray(data[k])))return {status:'index_review_required',more:false};
        for(const k of kinds)for(const [key,row] of Object.entries(data[k])){if(!row||!validPath(row.path)||!row.path.startsWith(scope.prefix+'/')||(schema===WORKSPACE_SCHEMA?row.conversation_id!==key:!key.startsWith(account+'|')))return {status:'index_review_required',more:false};
          for(const value of [row.transaction_id,row.purge_pending,row.pending?.transaction_id]){if(value!=null&&!validUUID(value))return {status:'index_review_required',more:false};if(validUUID(value))refs.add(value);}}
      }
      await check();return await engine.step(refs);
    }finally{try{await release?.();}finally{await lock();}}
  }
  // Explicit recovery scans the loose journal by a bounded, durable roster.
  // No historical/compacted records are treated as current recovery authority.
  // The roster certifies enumeration only, NOT a consistent live snapshot.
  const RECEIPT_PAGE=256,RECEIPT_ROSTER_LIMIT=100000;
  async function receiptRosterPage(dir,account,prefix,check,mode='recovery'){
    const identity=await rootIdentity(dir);if(!identity)throw Error('Physical Vault identity could not be verified for resumable recovery.');
    const key='cae.receipt-roster.v1:'+JSON.stringify([identity,storage.providerId,account,prefix,mode]);
    const listing=async()=>{
      const names=[];
      let folder;
      try{folder=(await parentDirectory(dir,L.journalDir(prefix)+'/placeholder',false)).dir;}catch(e){if(isMissing(e))return names;throw e;}
      for await(const [name] of folder.entries()){
        if(names.length>=RECEIPT_ROSTER_LIMIT)throw Error('Receipt roster exceeds supported recovery limit; no scan cursor changed.');
        if(name.length>255||name.includes('/')||name.includes('\\'))throw Error('Invalid journal entry name.');
        names.push(name);
        if(names.length%1000===0)await check();
      }
      return names.sort();
    };
    await check();
    let state=await transact('readonly',s=>s.get(key));
    if(!state){const names=await listing();state={schema:1,names,offset:0};await transact('readwrite',s=>s.put(state,key));}
    if(state.schema!==1||!Array.isArray(state.names)||state.names.length>RECEIPT_ROSTER_LIMIT||!Number.isSafeInteger(state.offset)||state.offset<0||state.offset>state.names.length||state.names.some((n,i)=>typeof n!=='string'||n.length>255||n.includes('/')||n.includes('\\')||i>0&&n<=state.names[i-1]))throw Error('Receipt recovery cursor invalid; no archive changes made.');
    const names=state.names.slice(state.offset,state.offset+RECEIPT_PAGE);
    const report=await inspectTransactions(dir,account,{limit:RECEIPT_PAGE,names,check});
    return {report,prior:state.summary||null,ack:async (repeat,summary=null)=>{
      const offset=repeat?state.offset:state.offset+names.length;
      let rosterChanged=null;
      if(offset>=state.names.length){const current=await listing();rosterChanged=current.length!==state.names.length||current.some((n,i)=>n!==state.names[i]);await transact('readwrite',s=>s.delete(key));}
      else await transact('readwrite',s=>s.put({...state,offset,...(summary?{summary}:{})},key));
      return {scanned:offset,total:state.names.length,more:offset<state.names.length||rosterChanged===true,rosterChanged,pageInvalid:report.counts.invalid,coverage:'roster_only'};
    }};
  }
  // Read-only scoped journal export. No transaction is replayed or removed.
  async function inspectTransactions(rootHandle,accountId,{limit=20000,names=null,check=()=>{}}={}){
    if(typeof accountId!=='string'||!/^[a-zA-Z0-9_-]{3,120}$/.test(accountId))throw Error('Verified workspace is required.');
    const report={schema:'cae.writer-transactions.v1',provider:storage.providerId,account_id:accountId,exported_at:new Date().toISOString(),
      complete:true,coverage:'loose_recovery_receipts',historical_coverage:'not_scanned',counts:{committed:0,aborted:0,unresolved:0,invalid:0},transactions:[]};
    const reg=await registeredWorkspace(rootHandle,accountId);if(!reg)return report;
    const prefix=reg.prefix;
    let dir;
    try{dir=(await parentDirectory(rootHandle,L.journalDir(prefix)+'/placeholder',false)).dir;}
    catch(e){if(isMissing(e))return report;throw e;}
    const inScope=p=>validPath(p)&&p.startsWith(prefix+'/');
    let count=0;const terminal=[];
    report.retained_terminal_limit=names?RECEIPT_PAGE:100;report.unresolved_truncated=false;report.invalid_samples=[];
    async function* entries(){
      if(!names){yield* dir.entries();return;}
      for(const name of names){let h=null;try{h=await dir.getFileHandle(name);}catch{}yield [name,h];}
    }
    for await(const [name,h] of entries()){
      await check();
      if(++count>limit){report.complete=false;break;}
      try{
        const id=/^tx-([a-f0-9-]+)\.json$/.exec(name)?.[1];
        if(!validUUID(id)||h?.kind!=='file')throw Error('invalid receipt');
        const f=await h.getFile();if(f.size>64*1024)throw Error('oversized receipt');
        const d=JSON.parse(await f.text());
        if(d?.schema!=='cae.write-transaction.v2'||d.id!==id||d.account_id!==accountId||!inScope(d.path))throw Error('invalid receipt');
        const phase=['prepared','data_ready','data_verified','index_committed','committed','aborted'].includes(d.phase)?d.phase:'unknown';
        report.counts[phase==='committed'?'committed':phase==='aborted'?'aborted':'unresolved']++;
        // Explicit projection: an edited journal cannot inject arbitrary fields.
        const row={id,phase,operation:['background_update','enable_monitoring','pause_monitoring','manual_export','legacy_import','library','preferences','activity_receipt','trash_move','trash_restore','trash_purge'].includes(d.operation)?d.operation:null,superseded_by:validUUID(d.superseded_by)?d.superseded_by:null,job_id:traceWord(d.job_id),kind:safeJournalKey(d.kind),key:safeJournalKey(d.key),path:d.path,
          previous_path:inScope(d.previous_path)?d.previous_path:null,previous:projectEvidence(d.previous),intended:projectEvidence(d.intended),
          index_commit:d.index_commit&&inScope(d.index_commit.path)?{path:d.index_commit.path,previous:projectEvidence(d.index_commit.previous),intended:projectEvidence(d.index_commit.intended)}:null,
          created_at:String(d.created_at||'').slice(0,50),updated_at:String(d.updated_at||'').slice(0,50),
          recovered_at:Number.isFinite(Date.parse(d.recovered_at||''))?d.recovered_at:null};
        if(phase==='committed'||phase==='aborted'){
          terminal.push(row);terminal.sort((a,b)=>b.updated_at.localeCompare(a.updated_at)||b.id.localeCompare(a.id));
          if(terminal.length>report.retained_terminal_limit)terminal.pop();
        }else if(report.transactions.length<2000)report.transactions.push(row);
        else{report.unresolved_truncated=true;report.complete=false;}
      }catch(e){report.counts.invalid++;report.complete=false;if(report.invalid_samples.length<32)report.invalid_samples.push({id:/^tx-([a-f0-9-]+)\.json$/.exec(name)?.[1]||null,reason:'invalid_or_unreadable'});}
    }
    report.transactions.push(...terminal);if(names){report.complete=false;report.coverage='loose_roster_page';}await check();return report;
  }
  async function inspectTransactionPage(dir,account,{check=()=>{}}={}){
    if(!root.navigator?.locks)throw Error('Diagnostic cursor lock unavailable.');
    return root.navigator.locks.request('cae.receipt-diagnostic:'+storage.providerId+':'+account,{mode:'exclusive',ifAvailable:true},async lock=>{
    if(!lock)throw Error('Another journal diagnostic is already running.');
    const reg=await registeredWorkspace(dir,account);
    if(!reg)return inspectTransactions(dir,account,{check});
    const scan=await receiptRosterPage(dir,account,reg.prefix,check,'diagnostic'),page=scan.report,prior=scan.prior;
    const counts=Object.fromEntries(Object.keys(page.counts).map(k=>[k,(prior?.counts?.[k]||0)+page.counts[k]]));
    const rows=[...(prior?.transactions||[]),...page.transactions],unresolved=rows.filter(x=>!['committed','aborted'].includes(x.phase));
    const terminal=rows.filter(x=>['committed','aborted'].includes(x.phase)).sort((a,b)=>b.updated_at.localeCompare(a.updated_at)||b.id.localeCompare(a.id)).slice(0,100);
    const summary={counts,transactions:[...unresolved.slice(0,2000),...terminal],unresolved_truncated:!!prior?.unresolved_truncated||unresolved.length>2000||page.unresolved_truncated,invalid_samples:[...(prior?.invalid_samples||[]),...(page.invalid_samples||[])].slice(0,32)};
    await check();const progress=await scan.ack(false,summary);
    return {...page,...summary,complete:false,coverage:'loose_roster_review',retained_terminal_limit:100,progress,rosterComplete:!progress.more,consistent_snapshot:false};
    });
  }
  // Read-only diagnostic snapshot. Raw names are kept only in the review UI;
  // exported diagnostics contain ownership category, age and operation type.
  async function verifySameDirectory(previous,replacement){
    if(!previous||!replacement||typeof replacement.isSameEntry!=='function')throw Error('Cannot verify the original Vault. Stop active jobs before changing folders.');
    if(!(await deadline(replacement.isSameEntry(previous),5000,'Vault identity check')))
      throw Error('Choose exactly the original Vault folder. Active jobs and monitoring were not changed.');
    return true;
  }
  async function readJson(rootHandle,path){return (await jsonSnapshot(rootHandle,path)).data;}
  // Keep permission state distinct from filesystem/IndexedDB errors. Never
  // request permission here: callers can use this from a passive/background check.
  const permissionPending=new WeakMap();
  async function permissionState(handle) {
    if (!handle) return {state: 'no_handle'};
    if (typeof handle.queryPermission !== 'function') return {state: 'unsupported'};
    try {
      let entry=permissionPending.get(handle);
      if(!entry){
        // A deadline does not cancel the underlying browser request. Keep the
        // same result until the raw query settles instead of spawning more.
        const raw=Promise.resolve().then(()=>handle.queryPermission({mode:'readwrite'}));
        entry={bounded:deadline(raw,4000,'Vault queryPermission')};
        permissionPending.set(handle,entry);
        const clear=()=>{if(permissionPending.get(handle)===entry)permissionPending.delete(handle);};
        raw.then(clear,clear);
      }
      const state=await entry.bounded;
      return ['granted', 'prompt', 'denied'].includes(state)
        ? {state} : {state: 'error', errorName: 'InvalidPermissionState'};
    } catch (error) {
      return {state: 'error', errorName: String(error?.name || 'Error').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 60) || 'Error'};
    }
  }
  async function hasPermission(handle, ask = false) {
    const result = await permissionState(handle);
    if (result.state === 'granted') return true;
    if (!ask) return false;
    if (result.state === 'error' || result.state === 'unsupported') {
      const error = new Error('Vault permission check failed: ' + (result.errorName || result.state));
      error.name = result.errorName || 'NotSupportedError';
      throw error;
    }
    if (!handle || typeof handle.requestPermission !== 'function') return false;
    // Only explicit UI actions pass ask=true. No synthetic clicks or automatic
    // permission prompts from focus changes, timers, worker or offscreen.
    return (await handle.requestPermission({mode: 'readwrite'})) === 'granted';
  }
  const api = { storage, WORKSPACE_SCHEMA, validPath, parentDirectory, openStore, digestStream, sourceFingerprint, chatFingerprint, readChatHeader, trashInfo, archiveInfo, logicalChatPath, lifecycleText, workspaceIndexPath, resolveWorkspacePrefix,
    rememberDirectory, restoreDirectory, rememberWorkspaceDirectory, restoreWorkspaceDirectory, rememberPausedDirectory, restorePausedDirectory, acquireLock,
    deadline, permissionState, hasPermission, acquireVaultGuard, acquireMaintenanceGuard, inspectMaintenanceClaims, clearMaintenanceClaims, maintenanceScope, maintenanceSnapshot, withMaintenance, withArtifactGuard, physicalRootIdentity:rootIdentity, inspectWriterClaims, writerClaimSummary, writerDiagnostics, writerStage, TRACE_SETTING, clearWriterClaims, INSTALL_KEY, verifySameDirectory, CLAIM_DIR, registeredWorkspace, inspectTransactions, inspectTransactionPage, journalAccounts, setJournalPolicy, journalStatus, journalHistory, compactJournal, readWorkspaceIndex, readArchivedChat, readIndex, readJson, writeFile, lookupFile, chatTimestamp, matchesChatFile, sampleChatIntegrity, readChatChecks, rememberChatChecks, chatCheckKey, readLocalEditPolicy, setLocalEditPolicy, canReplaceLocal, keyFor };
  return api;
  }
  const api=createForProfile(defaultStorage);
  api.createForProfile=createForProfile;
  // RETIRE IN C (R03). Keep v2 root rejection and writer identity here
  // until a single generation-backed writer can replace the indexed path.
  const writers=new WeakMap();
  api.registeredWriter=profile=>{
    if(!profile||root.CAEProviderStorageProfiles?.[profile.providerId]?.profile!==profile)
      throw Error('Unregistered storage profile.');
    if(!writers.has(profile)){
      const assertAllowed=async(dir,account)=>{
        if(!profile.validAccount(account))throw Error('Invalid workspace');
        const m=await api.readJson(dir,L.rootManifest);
        if(m&&(m.schema!=='cae.vault.v2'||m.schema_version!==2))throw Error('Incompatible Vault');
      };
      writers.set(profile,createForProfile(profile,{assertAllowed,paths:root.ChatArchivePaths}));
    }
    return writers.get(profile);
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChatArchiveVault = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
