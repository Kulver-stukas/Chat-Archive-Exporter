/* Vault storage shared by manual export and the opt-in sync worker. No network IO.
 * Files stay in the user-selected directory. The index is saved in that directory
 * rather than in Chrome-only storage, so reinstalls do not lose change tracking. */
(function (root) {
  'use strict';
  const storage=root.ChatArchiveStorageProfile||(typeof require==='function'?require('../providers/chatgpt/storage-profile.js'):null);
  if(!storage)throw Error('Storage profile unavailable.');
  const INDEX_PATH=storage.indexPath, WORKSPACE_SCHEMA=storage.workspaceSchema;
  const DB_NAME = 'cae-vault-handles';
  const DB_STORE = 'settings';
  const DB_KEY = 'selected-directory';
  const encoder = new TextEncoder();
  function validPath(path) {
    if (typeof path !== 'string' || path.length > 2000 || path.includes('\\')) return false;
    const parts = path.split('/');
    return parts.length >= 3 && parts[0] === storage.folderName && parts.every(p =>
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
    parts.push(ChatArchivePaths.inertFilename(filename));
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
  function newIndex() {
    return { schema: storage.indexSchema, created_at: new Date().toISOString(),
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
  async function readIndex(rootHandle, snapshot=false) {
    const existing = await lookupFile(rootHandle, INDEX_PATH);
    if (!existing) {const data=newIndex();return snapshot?{data,evidence:null}:data;}
    const file = await existing.handle.getFile();
    if (file.size > 16 * 1024 * 1024) throw new Error('Vault index exceeds the 16 MiB safety limit.');
    let data;
    try { data = JSON.parse(await file.text()); }
    catch { throw new Error('Vault index is invalid JSON. Rename it manually before retrying; it will not be overwritten.'); }
    if (!data || data.schema !== storage.indexSchema ||
      !['sources', 'chats', 'metadata'].every(k => data[k] && typeof data[k] === 'object' && !Array.isArray(data[k])))
      throw new Error('Vault index has an unknown or invalid schema. No files were modified.');
    // Never trust a path returned from a file on disk without checking it again.
    for(const k of ['sources','chats','metadata'])data[k]=Object.assign(Object.create(null),data[k]);
    return snapshot?{data,evidence:await evidence(file)}:data;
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
  async function saveIndex(rootHandle,data,expected,check,guard,tx){
    await commitIndexFile(rootHandle,INDEX_PATH,data,expected,check,guard,tx);
  }
  // V1-compatible transaction evidence, outside the visible Workspace tree.
  // No archive content, tokens, remote URLs or raw provider payloads.
  const JOURNAL_DIR=storage.folderName+'/.chat-archive/transactions';
  const journalPath=(account,id)=>{
    if(typeof account!=='string'||!/^[a-zA-Z0-9_-]{3,120}$/.test(account)||!validUUID(id))throw Error('Invalid Vault transaction identity.');
    return JOURNAL_DIR+'/'+account+'/tx-'+id+'.json';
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
  }
  async function beginTransaction(rootHandle,guard,{kind,key,path,previous=null,intended=null,previous_path=null}){
    if(!guard)return null;
    await checkSharedGuard(rootHandle,guard);
    ensurePath(path);
    const id=root.crypto.randomUUID(),account=guard.workspaceId;
    const tx={path:journalPath(account,id),evidence:null,data:{schema:'cae.write-transaction.v1',id,
      account_id:account,operation_id:guard.operationId,operation:guard.operation,kind,
      key:safeJournalKey(key),path,previous_path,previous:projectEvidence(previous),
      intended:projectEvidence(intended),created_at:new Date().toISOString()}};
    await advanceTransaction(rootHandle,guard,tx,'prepared');return tx;
  }
  async function resumeSourceTransaction(rootHandle,guard,rec,key){
    if(!guard||!rec?.transaction_id)return null;
    const path=journalPath(guard.workspaceId,rec.transaction_id),loc=await lookupFile(rootHandle,path);
    if(!loc)throw guardError('VAULT_JOURNAL','Source transaction receipt is missing; preserve for recovery.');
    const file=await loc.handle.getFile();if(file.size>64*1024)throw Error('Transaction receipt exceeds safety limit.');
    const data=JSON.parse(await file.text());
    if(data?.schema!=='cae.write-transaction.v1'||data.account_id!==guard.workspaceId||data.id!==rec.transaction_id||
       data.kind!=='source'||data.key!==safeJournalKey(key)||data.path!==rec.path)
      throw guardError('VAULT_JOURNAL','Source transaction receipt does not match the indexed identity.');
    return {path,data,evidence:await evidence(file)};
  }
  // Portable settings, sync configuration and activity receipts already use
  // the same local + shared guard. Route their writes through the same verified
  // file boundary and journal. Standalone fixtures may seed files unguarded.
  async function writeFile(rootHandle,path,contents,options={}){
    const guard=localWriter?.guard||null;
    if(options.requireGuard&&!guard)throw guardError('VAULT_GUARD_UNAVAILABLE','A shared writer guard is required.');
    if(!guard)return writePhysical(rootHandle,path,contents);
    await checkSharedGuard(rootHandle,guard,options.accountId);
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
      const m = /^(title|updated|created|exported|conversation_id|project|project_id|archived|source|container_type|container_id|gpt):\s*(.+)$/.exec(line);
      if (!m) continue;
      try { fields[m[1]] = JSON.parse(m[2]); } catch { return null; }
    }
    if (!fields.conversation_id || typeof fields.updated !== 'string') return null;
    return fields;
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
  function workspaceIndexPath(prefix) {
    const path = storage.resourcePath(prefix,'chats');
    ensurePath(path);
    if (path.split('/').length !== 3) throw new Error('Invalid workspace directory.');
    return path;
  }
  async function readWorkspaceIndex(rootHandle, prefix, accountId, snapshot=false) {
    const path = workspaceIndexPath(prefix);
    const existing = await lookupFile(rootHandle, path);
    if (!existing) {
      const data={schema:WORKSPACE_SCHEMA,account_id:accountId,workspace:prefix.slice(storage.folderName.length+1),
        created_at:new Date().toISOString(),updated_at:null,chats:Object.create(null)};
      return snapshot?{data,evidence:null}:data;
    }
    const file = await existing.handle.getFile();
    if (file.size > 16 * 1024 * 1024) throw new Error('Workspace chat index exceeds the 16 MiB safety limit.');
    let data;
    try { data = JSON.parse(await file.text()); }
    catch { throw new Error('Workspace chat index is invalid JSON. It will not be overwritten.'); }
    if (!data || data.schema !== WORKSPACE_SCHEMA || data.account_id !== accountId ||
        !data.chats || typeof data.chats !== 'object' || Array.isArray(data.chats))
      throw new Error('Workspace index has an invalid schema or belongs to another account.');
    data.chats = Object.assign(Object.create(null), data.chats);
    return snapshot?{data,evidence:await evidence(file)}:data;
  }
  /* Resolve a previously archived workspace by its immutable account ID.
   * No writes, renames, enrollment, or guessing from a display name. The
   * existing seed/hash checks still decide whether monitoring may start. */
  async function resolveWorkspacePrefix(rootHandle, preferred, accountId) {
    workspaceIndexPath(preferred);
    if(!storage.validAccount(accountId))throw Error('Verified workspace ID required.');
    const index=await readIndex(rootHandle),owners=new Map(),matches=new Set();
    const prefixOf=p=>validPath(p)&&p.split('/')[1].toLowerCase()!==storage.controlFolder ? p.split('/').slice(0,2).join('/') : null;
    for(const group of [index.chats,index.metadata,index.sources]){
      for(const [key,rec] of Object.entries(group||{})){
        const sep=key.indexOf('|'),p=prefixOf(rec?.path);
        if(sep<=0||!p)continue;
        const id=key.slice(0,sep);
        if(!owners.has(p))owners.set(p,new Set());
        owners.get(p).add(id);
        if(id===accountId)matches.add(p);
      }
    }
    // The per-workspace ledger is authoritative for chats. Check immediate
    // workspace directories even if the global index supplied a candidate,
    // so an independently copied/duplicated ledger cannot be missed.
    {
      let top;
      try{top=await rootHandle.getDirectoryHandle(storage.folderName,{create:false});}
      catch(e){if(!isMissing(e))throw e;}
      if(top&&typeof top.entries==='function'){
        let count=0;
        for await(const [name,handle] of top.entries()){
          if(++count>512)throw Error('Too many Vault entries to identify a workspace safely.');
          const p=storage.folderName+'/'+name;
          if(handle?.kind!=='directory'||name.toLowerCase()===storage.controlFolder||!validPath(p+'/.workspace.json'))continue;
          try{
            const ledger=await readJson(rootHandle,p+'/.workspace.json');
            if(ledger?.schema===WORKSPACE_SCHEMA&&ledger.account_id===accountId&&ledger.chats&&typeof ledger.chats==='object'&&!Array.isArray(ledger.chats))matches.add(p);
          }catch(e){if(p.toLowerCase()===preferred.toLowerCase()||e?.name!=='SyntaxError')throw e;}
        }
      }
    }
    if(matches.size>1)throw Error('More than one archive directory matches this workspace ID. Resolve the duplicate directories before writing.');
    const chosen=matches.values().next().value||preferred;
    if(!storage.validPrefix(chosen)||[...owners].some(([p,ids])=>p.toLowerCase()===chosen.toLowerCase()&&[...ids].some(id=>id!==accountId)))
      throw Error('Vault directory is indexed for another workspace. No files were changed.');
    const ledger=await readJson(rootHandle,workspaceIndexPath(chosen));
    if(ledger&&(ledger.schema!==WORKSPACE_SCHEMA||ledger.account_id!==accountId||!ledger.chats||typeof ledger.chats!=='object'||Array.isArray(ledger.chats)))
      throw Error('Workspace index belongs to another account or has an invalid schema. No files were changed.');
    const sync=await readJson(rootHandle,storage.resourcePath(chosen,'sync'));
    if(sync&&(sync.schema!=='cae.background-config.v1'||sync.account_id!==accountId))
      throw Error('Vault monitoring configuration belongs to another workspace or has an invalid schema.');
    if(!ledger&&!sync){
      const config=await readJson(rootHandle,storage.resourcePath(chosen,'configuration'));
      if(config&&(config.schema!=='cae.workspace-configuration.v1'||config.active_scope?.account_id!==accountId))
        throw Error('Vault configuration belongs to another workspace or has an invalid schema.');
    }
    return chosen;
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
    const suffix = ` [${ChatArchivePaths.safe(String(id || 'source').slice(-10), 10)}${count > 1 ? '-' + count : ''}]`;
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
    const guard=localWriter?.guard||null;
    if(options.requireGuard&&!guard)throw guardError('VAULT_GUARD_UNAVAILABLE','A shared writer guard is required.');
    const check=async()=>{if(guard)await checkSharedGuard(rootHandle,guard,workspaceAccountId||undefined);};
    const index=await readIndex(rootHandle);
    let workspace=null,workspacePrefix='',workspaceAccountId='';
    await check();
    const equivalent=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    const currentGlobal=async(kind,key)=>{
      await check();
      const latest=await readIndex(rootHandle,true);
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
      const ownedTx=tx?null:await beginTransaction(rootHandle,guard,{kind:'index_record',key,path:INDEX_PATH,
        previous:old,intended:value});
      if(value===undefined)delete latest.data[kind][key];else latest.data[kind][key]=value;
      await saveIndex(rootHandle,latest.data,latest.evidence,check,guard,tx||ownedTx);
      Object.assign(index,latest.data);
      await advanceTransaction(rootHandle,guard,ownedTx,'committed');
    }
    async function recordWorkspaceChat(id,value,tx=null){
      if(!workspace||!id)throw Error('Workspace index not opened.');
      const latest=await currentWorkspace(id);
      const ownedTx=tx?null:await beginTransaction(rootHandle,guard,{kind:'chat_index_record',key:id,path:workspaceIndexPath(workspacePrefix),
        previous:latest.data.chats[id],intended:value});
      latest.data.chats[id]=value;
      await writeWorkspaceIndex(rootHandle,workspacePrefix,latest.data,latest.evidence,check,guard,tx||ownedTx);
      Object.assign(workspace,latest.data);
      await advanceTransaction(rootHandle,guard,ownedTx,'committed');
    }
    async function useWorkspace(prefix, accountId) {
      if (!accountId || typeof accountId !== 'string') throw new Error('Cannot index Vault chats without a confirmed account ID.');
      if(guard)await checkSharedGuard(rootHandle,guard,accountId);
      if (workspace && workspacePrefix === prefix && workspaceAccountId === accountId) return workspace;
      const ledger = await readWorkspaceIndex(rootHandle, prefix, accountId);
      workspace = ledger;
      workspacePrefix = prefix;
      workspaceAccountId = accountId;
      // One-time migration of all v0.1.5 and v0.1.5.1 records in this
      // workspace. The YAML header is read from the actual archived file;
      // no API requests or reliance on the file's creation date.
      const imports=Object.create(null);
      for (const [key, old] of Object.entries(index.chats)) {
        if (!key.startsWith(accountId + '|') || !old || typeof old.path !== 'string' ||
            !old.path.startsWith(prefix + '/')) continue;
        const id = key.slice(accountId.length + 1);
        if (Object.prototype.hasOwnProperty.call(workspace.chats, id)) continue;
        try {
          ensurePath(old.path);
          const local = await lookupFile(rootHandle, old.path);
          if (!local || !(await matchesChatFile(local.handle, old))) continue;
          const fields = await readChatHeader(await local.handle.getFile());
          if (!fields || fields.conversation_id !== id) continue;
          const oldList = previousListMarker(old.remote_fingerprint, id);
          imports[id] = {
            conversation_id: id, path: old.path, title: String(fields.title || ''),
            project_id: ChatArchivePaths.isProject(oldList?.project_id)?ChatArchivePaths.canonical(oldList.project_id):projectFromHeader(fields),
            gpt_id: ChatArchivePaths.gptId(fields.container_id||oldList?.project_id),
            gpt_name: fields.gpt||null,
            updated: fields.updated, updated_ms: chatTimestamp(fields.updated),
            exported: fields.exported || null,
            listed_updated_ms: oldList?.updated_ms ?? null,
            sha256: old.sha256, bytes: old.bytes,
            saved_at: old.saved_at || null,
            migrated_from: 'cae.vault-index.v1'
          };
        } catch (_e) { /* A corrupt legacy record is preserved, never overwritten. */ }
      }
      if(Object.keys(imports).length){
        await check();const latest=await readWorkspaceIndex(rootHandle,workspacePrefix,workspaceAccountId,true);
        let added=0;
        for(const [id,value] of Object.entries(imports))if(!Object.hasOwn(latest.data.chats,id)){latest.data.chats[id]=value;added++;}
        if(added){
          const tx=await beginTransaction(rootHandle,guard,{kind:'legacy_chat_index_import',key:workspaceAccountId,path:workspaceIndexPath(workspacePrefix),previous:latest.evidence});
          await writeWorkspaceIndex(rootHandle,workspacePrefix,latest.data,latest.evidence,check,guard,tx);
          await advanceTransaction(rootHandle,guard,tx,'committed');
        }
        Object.assign(workspace,latest.data);
      }
      return workspace;
    }
    function assertChatWorkspace(item, key, path) {
      if (!workspace || !workspaceAccountId) throw new Error('Workspace chat index must be opened before exporting.');
      if (key !== `${workspaceAccountId}|${item.id}`) throw new Error('Chat/account mismatch.');
      ensurePath(path);
      if (!path.startsWith(workspacePrefix + '/')) throw new Error('Chat path is outside the active workspace.');
    }
    async function decideChat(item, { key, path }) {
      if (typeof key !== 'string' || !key || !item?.id) throw new Error('Invalid chat identity.');
      assertChatWorkspace(item, key, path);
      const previous = workspace.chats[item.id];
      if (!previous) {
        const old = index.chats[key];
        if (old && old.path && await lookupFile(rootHandle, old.path))
          return { action: 'skip', status: 'conflict', reason: 'Legacy chat could not be verified; preserved without overwrite.', path: old.path };
        if (await lookupFile(rootHandle, path)) return { action: 'skip', status: 'skipped',
          reason: 'Existing untracked chat; not overwritten.', path };
        return { action: 'fetch' };
      }
      ensurePath(previous.path);
      if (!previous.path.startsWith(workspacePrefix + '/')) throw new Error('Indexed chat path is outside the active workspace.');
      const local = await lookupFile(rootHandle, previous.path);
      if (!local) return { action: 'fetch' }; // User deleted the local file.
      if (!(await matchesChatFile(local.handle, previous))) return { action: 'skip',
        status: 'conflict', reason: 'Local chat was edited; never overwrite.', path: previous.path };
      const listed = chatTimestamp(item.updated);
      if (listed === null) return { action: 'fetch' }; // List has no usable remote version.
      if (storage.sameChatRevision(item,previous)) {
        if (previous.listed_updated_ms !== listed)
          await recordWorkspaceChat(item.id, { ...previous, listed_updated_ms: listed });
        return { action: 'skip', status: 'skipped', reason: 'Archived version matches workspace index.', path: previous.path };
      }
      return { action: 'fetch' };
    }
    async function writeText(path, text, { kind, key, remoteChat = null, recovery = false }) {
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
        const target = previous?.path || path;
        ensurePath(target);
        if(!target.startsWith(workspacePrefix+'/'))throw Error('Indexed chat path is outside the verified workspace.');
        const incoming=encoder.encode(text);
        const hash = ChatArchiveHash.hex(incoming);
        const fields = await readChatHeader(new Blob([incoming]));
        if (!fields || fields.conversation_id !== id) throw new Error('Generated Markdown has an invalid conversation header.');
        const existing = await lookupFile(rootHandle, target);
        // A browser shutdown can occur after the file swap but before the
        // workspace index commit. ONLY a separately staged, verified Markdown
        // capture may adopt an identical orphaned file during recovery.
        const sameIncoming = recovery && existing &&
          (await existing.handle.getFile()).size === incoming.byteLength &&
          (await digestStream(await existing.handle.getFile())) === hash;
        if (existing && !previous && !sameIncoming)
          return { status: 'conflict', reason: 'Existing untracked chat; not overwritten.', path: target };
        if (existing && previous && !(await matchesChatFile(existing.handle, previous)) && !sameIncoming)
          return { status: 'conflict', reason: 'Local file differs from last export; preserved.', path: target };
        const version = {
          conversation_id: id, path: target, title: String(fields.title || ''),
          project_id: remoteChat&&Object.prototype.hasOwnProperty.call(remoteChat,'projectId')?
            (ChatArchivePaths.isProject(remoteChat.projectId)?ChatArchivePaths.canonical(remoteChat.projectId):''):
            (typeof fields.project_id==='string'?ChatArchivePaths.canonical(fields.project_id):projectFromHeader(fields)),
          archived:typeof remoteChat?.archived==='boolean'?remoteChat.archived:fields.archived===true,
          gpt_id: ChatArchivePaths.gptId(remoteChat?.gptId||fields.container_id),
          gpt_name: remoteChat?.gptName||fields.gpt||null,
          updated: fields.updated, updated_ms: chatTimestamp(fields.updated),
          exported: fields.exported || null,
          listed_updated_ms: chatTimestamp(remoteChat?.updated),
          sha256: hash, bytes: incoming.byteLength,
          saved_at: new Date().toISOString(),
          created: fields.created || null
        };
        // A delayed provider response from a different profile must not roll
        // back a newer archived revision, even when the file itself is intact.
        if(previous?.updated_ms!=null&&version.updated_ms!=null&&version.updated_ms<previous.updated_ms)
          return {status:'skipped',reason:'Older remote revision; newer archive preserved.',path:target};
        if (sameIncoming) {
          if (!previous || previous.sha256 !== hash || previous.listed_updated_ms !== version.listed_updated_ms)
            await recordWorkspaceChat(id, { ...version, saved_at: previous?.saved_at || version.saved_at });
          return { status: 'recovered', reason: 'Verified existing file and recovered its workspace index.', path: target, sha256: hash };
        }
        if (existing && previous.sha256 === hash) {
          if (JSON.stringify(version) !== JSON.stringify({ ...previous, saved_at: version.saved_at }))
            await recordWorkspaceChat(id, { ...version, saved_at: previous.saved_at });
          return { status: 'skipped', reason: 'Unchanged.', path: target };
        }
        const tx=await beginTransaction(rootHandle,guard,{kind:'chat',key:id,path:target,previous,intended:version});
        await writePhysical(rootHandle,target,incoming,{expected:existing?projectEvidence(previous):null,check});
        await advanceTransaction(rootHandle,guard,tx,'data_verified');
        await recordWorkspaceChat(id,version,tx);
        await advanceTransaction(rootHandle,guard,tx,'committed');
        return { status: 'saved', path: target, sha256: hash };
      }
      const indexed=index[kind][key];
      await currentGlobal(kind,key);
      const target=indexed?.path||path;
      if(!target.startsWith(workspacePrefix+'/'))throw Error('Metadata path is outside the verified workspace.');
      ensurePath(target);
      const incoming = encoder.encode(text);
      const hash = ChatArchiveHash.hex(incoming);
      const existing = await lookupFile(rootHandle, target);
      // Only an independently staged manual payload can request recovery.
      // Adopt an identical interrupted file, never unrelated user modifications.
      if (recovery && existing && (await existing.handle.getFile()).size === incoming.byteLength &&
          (await digestStream(await existing.handle.getFile())) === hash) {
        if (!indexed || indexed.sha256 !== hash)
          await record(kind, key, {path:target,sha256:hash,bytes:incoming.byteLength,saved_at:new Date().toISOString()});
        return {status:'recovered',path:target,sha256:hash};
      }
      if (existing && !indexed) return { status: 'skipped', reason: 'Existing untracked file; not overwritten.', path: target };
      if (existing && !(await matchesFile(existing.handle, indexed)))
        return { status: 'conflict', reason: 'Local file differs from last recorded export; preserved.', path: target };
      if (existing && indexed.sha256 === hash) return { status: 'skipped', reason: 'Unchanged.', path: target };
      const tx=await beginTransaction(rootHandle,guard,{kind:'metadata',key,path:target,previous:indexed,intended:{sha256:hash,bytes:incoming.byteLength}});
      const handle=await writePhysical(rootHandle,target,incoming,{expected:existing?projectEvidence(indexed):null,check});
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
        if (remote !== previous.remote_fingerprint) return { action: 'skip', status: 'conflict', key, path: previous.path,
          reason: 'Interrupted Source metadata changed; pending file preserved for manual recovery.' };
        let existing;
        try { existing = await lookupFile(rootHandle, previous.path); }
        catch (_e) { return { action: 'skip', status: 'conflict', key, path: previous.path,
          reason: 'Interrupted Source path cannot be verified; manual recovery required.' }; }
        if (existing && Number.isSafeInteger(previous.bytes) && /^[a-f0-9]{64}$/i.test(previous.sha256 || '')) {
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
        if (existing) return { action: 'skip', status: 'conflict', key, path: previous.path,
          reason: 'Interrupted Source bytes cannot be verified; no retry until manually resolved.' };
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
          if (!(await matchesFile(existing.handle, previous)))
            return { action: 'skip', reason: 'Local source was modified; never overwrite.', status: 'conflict', key, path: previous.path };
          if (remote !== previous.remote_fingerprint)
            return { action: 'skip', reason: 'Remote metadata changed; update deferred to a future revision.', status: 'changed', key, path: previous.path };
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
      if (await lookupFile(rootHandle, decision.path)) throw new Error('Source target appeared during export; it will not be overwritten.');
      for (let attempt = 0; attempt < 2; attempt++) {
        const { dir, filename } = await parentDirectory(rootHandle, decision.path, true);
        let handle,tx=null;
        try {
          await check();await expectPath(rootHandle,decision.path,null);
          tx=await beginTransaction(rootHandle,guard,{kind:'source',key:decision.key,path:decision.path,previous:decision.prior_record});
          handle=await dir.getFileHandle(filename,{create:true});
          if((await handle.getFile()).size!==0)throw stale();
          const raw=await handle.createWritable({mode:'exclusive'});
          const stream=guard?{write:x=>raw.write(x),abort:()=>raw.abort(),close:async()=>{
            await check();
            const p=index.sources[decision.key];if(!p?.ready_to_commit||p.path!==decision.path)throw Error('Source commit checkpoint is missing.');
            await currentGlobal('sources',decision.key);
            await expectPath(rootHandle,decision.path,incomingEvidence(new Uint8Array(0)));
            await raw.close();target.closed=true;await check();
          }}:raw;
          const target={handle,stream,dir,filename,fresh:true,decision,tx};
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
          if(handle&&e.code!=='VAULT_STALE'&&e.code!=='VAULT_BUSY'&&e.code!=='VAULT_GUARD_UNAVAILABLE'){
            try{await check();if((await handle.getFile()).size===0)await dir.removeEntry(filename);}catch{}
          }
          if(tx&&!await lookupFile(rootHandle,decision.path))await advanceTransaction(rootHandle,guard,tx,'aborted');
          if (attempt === 0 && forbiddenName(e)) {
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
      if(safelyEmpty&&target.decision){
        const p=index.sources[target.decision.key];
        const tx=await resumeSourceTransaction(rootHandle,guard,p,target.decision.key)||target.tx;
        await forgetPendingSource(target.decision.key,target.decision.prior_record,tx);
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
      if(pending?.path&&pending.path!==decision.path)throw stale();
      if(pending&&!pending.pending){
        if(!sameEvidence(projectEvidence(pending),{sha256,bytes}))throw stale();
        const tx=await resumeSourceTransaction(rootHandle,guard,pending,decision.key);
        if(tx&&tx.data.phase!=='committed')await advanceTransaction(rootHandle,guard,tx,'committed');
        return file;
      }
      if(pending?.ready_to_commit&&!sameEvidence(projectEvidence(pending),{sha256,bytes}))throw stale();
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
    async function knownProjects(prefix, accountId) {
      const result = new Map();
      for (const [key, rec] of Object.entries(index.metadata)) {
        if (!key.startsWith(accountId + '|') || !rec?.path?.startsWith(prefix + '/') || !rec.path.endsWith('/_project.md')) continue;
        const local = await lookupFile(rootHandle, rec.path);
        if (!local) continue;
        const header = await (await local.handle.getFile()).slice(0, 32768).text();
        const match = /^project_id: (.+)$/m.exec(header);
        let id; try { id = JSON.parse(match?.[1] || 'null'); } catch { continue; }
        if (!id) id = /^\| Project ID \| `([^`]+)` \|/m.exec(header)?.[1] || null;
        if (typeof id !== 'string' || !/^g-p-[a-z0-9-]+$/i.test(id)) continue;
        result.set(id, { id, path: rec.path.slice(0, -12), name: rec.path.split('/').at(-2) });
      }
      for (const [key, rec] of Object.entries(index.sources)) {
        if (!key.startsWith(accountId + '|') || !rec?.path?.startsWith(prefix + '/') || !rec.project_id) continue;
        if (!result.has(rec.project_id)) {
          const dir = rec.path.split('/Sources/')[0].split('/deleted/')[0];
          result.set(rec.project_id, { id: rec.project_id, path: dir, name: dir.split('/').at(-1) });
        }
      }
      return [...result.values()];
    }
    async function quarantineSource(key, at = new Date().toISOString()) {
      const rec=index.sources[key];
      await currentGlobal('sources',key);
      if (!rec || rec.deleted_at) return {status:'skipped'};
      ensurePath(rec.path);
      if(!workspace||!key.startsWith(workspaceAccountId+'|')||!rec.path.startsWith(workspacePrefix+'/'))
        throw Error('Source move is outside verified workspace.');
      const original=await lookupFile(rootHandle,rec.path);
      if (!original) return {status:'missing'};
      // Never remove a locally edited source, including same-size / same-mtime edits.
      if ((await digestStream(await original.handle.getFile())) !== rec.sha256)
        return {status:'conflict', reason:'Locally edited source preserved.'};
      const before = rec.path, dir = before.split('/Sources/')[0];
      if (dir === before) return {status:'conflict', reason:'Source path is not a managed Sources path.'};
      const destination = await selectUnusedPath(rootHandle, dir + '/deleted/' + before.split('/').at(-1), rec.file_id);
      const tx=await beginTransaction(rootHandle,guard,{kind:'source_quarantine',key,path:destination,previous_path:before,previous:rec,intended:rec});
      await check();await expectPath(rootHandle,destination,null);
      const loc=await parentDirectory(rootHandle,destination,true);
      const copy=await loc.dir.getFileHandle(loc.filename,{create:true});
      if((await copy.getFile()).size!==0)throw stale();
      const stream=await copy.createWritable({mode:'exclusive'});
      const reader=(await original.handle.getFile()).stream().getReader();
      try{
        for(;;){const part=await reader.read();if(part.done)break;await stream.write(part.value);}
        await check();await expectPath(rootHandle,destination,incomingEvidence(new Uint8Array(0)));await stream.close();
      }catch(e){try{await stream.abort();}catch{}throw e;}finally{reader.releaseLock();}
      const stored=await copy.getFile();
      if (stored.size !== rec.bytes || await digestStream(stored) !== rec.sha256)
        throw new Error('Deleted-source backup verification failed; original was preserved.');
      // Commit a verified copy before removing the original. A crash can leave
      // both copies, never lose the only copy. A later re-add is reported, not overwritten.
      await advanceTransaction(rootHandle,guard,tx,'data_verified');
      await record('sources',key,{...rec,path:destination,previous_path:before,deleted_at:at,local_last_modified:stored.lastModified},tx);
      await advanceTransaction(rootHandle,guard,tx,'index_committed');
      await check();await expectPath(rootHandle,before,projectEvidence(rec));await expectPath(rootHandle,destination,projectEvidence(rec));
      await original.dir.removeEntry(original.filename);
      await advanceTransaction(rootHandle,guard,tx,'committed');
      return {status:'moved', path:destination};
    }
    return { index, rootHandle, writeText, decideChat, useWorkspace, decideSource, beginSource, abortSource, stageSourceCommit, completeSource,
      knownProjects, quarantineSource,
      getSourceIndex: key => index.sources[key] || null };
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
    await transact('readwrite', s => s.put(handle, 'workspace-directory:' + accountId));
  }
  async function restoreWorkspaceDirectory(accountId) {
    return (await transact('readonly', s => s.get('workspace-directory:' + accountId))) || null;
  }
  // The browser-local lock is the proof that no previous operation from this
  // installation is still executing. The returned token cannot be manufactured
  // by a caller or reused after release.
  let localWriter=null;
  async function acquireLock(ifAvailable = false) {
    if (!globalThis.navigator?.locks) throw new Error('Web Locks unavailable; concurrent Vault writes are unsafe.');
    let finish;
    const held=new Promise(resolve=>{finish=resolve;});
    return new Promise((resolve,reject)=>{
      let request;
      request=navigator.locks.request('cae-vault-writer',{mode:'exclusive',ifAvailable},async lock=>{
        if(!lock){resolve(null);return;}
        const state={active:true,shared:false};
        state.token=()=>{if(state.active){state.active=false;finish();}return request;};
        localWriter=state;resolve(state.token);
        try{await held;}finally{if(localWriter===state)localWriter=null;}
      });request.catch(reject);
    });
  }
  function requireWriter(token){
    if(!localWriter?.active||localWriter.token!==token||localWriter.shared)
      throw Object.assign(Error('An exclusive local Vault writer lock is required.'),{code:'VAULT_GUARD_UNAVAILABLE'});
    return localWriter;
  }
  // Keep the legacy directory/name prefix so rev.8 still detects new claims.
  // Identity in the filename is available even if the browser stops before
  // metadata is written. Never steal another installation's claim by age.
  const CLAIM_DIR=storage.claimDir,INSTALL_KEY='cae.vault-installation-id.v1';
  const UUID='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
  const validUUID=x=>typeof x==='string'&&new RegExp('^'+UUID+'$').test(x);
  const newClaim=new RegExp('^writer-('+UUID+')-('+UUID+')\\.lock$');
  const anyClaim=/^writer-.*\.lock$/i;
  const safeClaim=/^writer-[a-zA-Z0-9_-]{1,180}\.lock$/;
  const guardError=(code,message)=>Object.assign(Error(message),{code});
  async function installationId(create=false){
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
  async function claimDirectory(rootHandle,create=false){
    try{return (await parentDirectory(rootHandle,CLAIM_DIR+'/placeholder',create)).dir;}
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
  async function checkSharedGuard(rootHandle,guard,accountId){
    if(!guard||!localWriter?.active||!localWriter.shared||localWriter.guard!==guard||guard.rootHandle!==rootHandle||
       accountId&&guard.workspaceId!==accountId)
      throw guardError('VAULT_GUARD_UNAVAILABLE','The active Vault writer guard no longer matches this operation.');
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
    const state=requireWriter(token);state.shared=true;
    let dir,name,raw=null,published=false,released=false;
    async function release(){
      if(released)return;
      try{
        if(published){
          let handle;try{handle=await dir.getFileHandle(name,{create:false});}catch(e){if(!isMissing(e))throw e;}
          if(handle){
            const file=await handle.getFile();
            if(file.size>8192||raw!==null&&await file.text()!==raw||raw===null&&file.size!==0)
              throw Error('Claim changed.');
            await removeClaim(dir,name);
          }
        }
        released=true;
      }catch(e){throw guardError('VAULT_GUARD_RELEASE','Could not verify/release this writer claim. Review in Tools after stopping all writers.');}
      finally{state.shared=false;state.guard=null;}
    }
    try{
      const id=await installationId(true);
      dir=await claimDirectory(rootHandle,true);
      // A profile can have been cloned with the same persisted installation
      // ID. Ownership category does not prove abandonment. Never auto-steal.
      if((await claimNames(dir)).length)
        throw guardError('VAULT_BUSY','A prior writer claim exists. Review in Tools if it persists after all writers stop.');
      const operationId=root.crypto.randomUUID();
      name='writer-'+id+'-'+operationId+'.lock';
      const handle=await dir.getFileHandle(name,{create:true});published=true;
      const allowed=['background_update','enable_monitoring','pause_monitoring','manual_export','library','preferences','activity_receipt'];
      const meta={schema:'cae.write-operation.v1',installation_id:id,operation_id:operationId,
        extension_version:root.chrome?.runtime?.getManifest?.().version||'unknown',provider:storage.providerId,
        workspace_id:typeof details.workspaceId==='string'&&/^[a-zA-Z0-9_-]{3,120}$/.test(details.workspaceId)?details.workspaceId:null,
        operation:allowed.includes(details.operation)?details.operation:'unknown',
        job_id:typeof details.jobId==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(details.jobId)?details.jobId:null,resources:['global_index','workspace'],
        resource_keys:storage.resourceKeys(details.workspaceId,details.operation),
        started_at:new Date().toISOString(),state:'writing'};
      let stream;
      const claimText=JSON.stringify(meta)+'\n';
      try{stream=await handle.createWritable({mode:'exclusive'});await stream.write(claimText);await stream.close();raw=claimText;}
      catch(e){try{await stream?.abort();}catch{}throw e;}
      state.guard={rootHandle,dir,name,raw,operationId,operation:meta.operation,workspaceId:meta.workspace_id};
      await checkSharedGuard(rootHandle,state.guard);
      return release;
    }catch(e){await release();throw e;}
  }
  // Read-only scoped journal export. No transaction is replayed or removed.
  async function inspectTransactions(rootHandle,accountId,{limit=20000,check=()=>{}}={}){
    if(typeof accountId!=='string'||!/^[a-zA-Z0-9_-]{3,120}$/.test(accountId))throw Error('Verified workspace is required.');
    const report={schema:'cae.writer-transactions.v1',account_id:accountId,exported_at:new Date().toISOString(),
      complete:true,counts:{committed:0,aborted:0,unresolved:0,invalid:0},transactions:[]};
    let dir;
    try{dir=(await parentDirectory(rootHandle,JOURNAL_DIR+'/'+accountId+'/placeholder',false)).dir;}
    catch(e){if(isMissing(e))return report;throw e;}
    const prefix=await resolveWorkspacePrefix(rootHandle,storage.folderName+'/Workspace '+accountId.slice(0,8),accountId);
    const inScope=p=>validPath(p)&&(p===INDEX_PATH||p.startsWith(prefix+'/'));
    let count=0;const terminal=[];
    report.retained_terminal_limit=100;report.unresolved_truncated=false;
    for await(const [name,h] of dir.entries()){
      check();
      if(++count>limit){report.complete=false;break;}
      try{
        const id=/^tx-([a-f0-9-]+)\.json$/.exec(name)?.[1];
        if(!validUUID(id)||h.kind!=='file')throw Error('invalid receipt');
        const f=await h.getFile();if(f.size>64*1024)throw Error('oversized receipt');
        const d=JSON.parse(await f.text());
        if(d?.schema!=='cae.write-transaction.v1'||d.id!==id||d.account_id!==accountId||!inScope(d.path))throw Error('invalid receipt');
        const phase=['prepared','data_ready','data_verified','index_committed','committed','aborted'].includes(d.phase)?d.phase:'unknown';
        report.counts[phase==='committed'?'committed':phase==='aborted'?'aborted':'unresolved']++;
        // Explicit projection: an edited journal cannot inject arbitrary fields.
        const row={id,phase,kind:safeJournalKey(d.kind),key:safeJournalKey(d.key),path:d.path,
          previous_path:inScope(d.previous_path)?d.previous_path:null,previous:projectEvidence(d.previous),intended:projectEvidence(d.intended),
          index_commit:d.index_commit&&inScope(d.index_commit.path)?{path:d.index_commit.path,previous:projectEvidence(d.index_commit.previous),intended:projectEvidence(d.index_commit.intended)}:null,
          created_at:String(d.created_at||'').slice(0,50),updated_at:String(d.updated_at||'').slice(0,50)};
        if(phase==='committed'||phase==='aborted'){
          terminal.push(row);terminal.sort((a,b)=>b.updated_at.localeCompare(a.updated_at)||b.id.localeCompare(a.id));
          if(terminal.length>report.retained_terminal_limit)terminal.pop();
        }else if(report.transactions.length<2000)report.transactions.push(row);
        else{report.unresolved_truncated=true;report.complete=false;}
      }catch(e){report.counts.invalid++;report.complete=false;}
    }
    report.transactions.push(...terminal);check();return report;
  }
  // Read-only diagnostic snapshot. Raw names are kept only in the review UI;
  // exported diagnostics contain ownership category, age and operation type.
  async function inspectWriterClaims(rootHandle){
    const id=await installationId(false),dir=await claimDirectory(rootHandle,false),rows=[];
    if(!dir)return rows;
    for(const {name,handle} of await claimNames(dir)){
      if(!safeClaim.test(name)||typeof handle.getFile!=='function')throw guardError('VAULT_GUARD_UNAVAILABLE','Unexpected writer claim entry; review the Vault manually.');
      let file;try{file=await handle.getFile();}catch(e){if(isMissing(e))continue;throw e;}
      if(file.size>8192)throw guardError('VAULT_GUARD_UNAVAILABLE','Oversized writer claim; review the Vault manually.');
      const raw=await file.text();let meta=null;
      try{meta=JSON.parse(raw);}catch{}
      const m=newClaim.exec(name),valid=m&&meta?.schema==='cae.write-operation.v1'&&meta.installation_id===m[1]&&meta.operation_id===m[2];
      const operation=valid&&['background_update','enable_monitoring','pause_monitoring','manual_export','library','preferences','activity_receipt'].includes(meta.operation)?meta.operation:'unknown';
      const version=valid&&typeof meta.extension_version==='string'&&/^[0-9.]{1,24}$/.test(meta.extension_version)?meta.extension_version:null;
      const ageSeconds=Number.isFinite(file.lastModified)?Math.max(0,Math.floor((Date.now()-file.lastModified)/1000)):null;
      const workspaceId=valid&&typeof meta.workspace_id==='string'&&/^[a-zA-Z0-9_-]{3,120}$/.test(meta.workspace_id)?meta.workspace_id:null;
      rows.push({name,owner:claimOwner(name,id),workspaceId,operation,version,ageSeconds,size:file.size,modified:file.lastModified,raw});
    }
    return rows.sort((a,b)=>a.name.localeCompare(b.name));
  }
  function writerClaimSummary(rows,accountId){return rows.map(({owner,workspaceId,operation,version,ageSeconds,size})=>({owner,workspace:!workspaceId||!accountId?'unknown':workspaceId===accountId?'current':'other',operation,version,ageSeconds,size}));}
  async function clearWriterClaims(rootHandle,reviewed,confirmed){
    if(confirmed!==true||!Array.isArray(reviewed)||!reviewed.length)throw Error('Review claims and confirm all other Vault writers have stopped.');
    const unlock=await acquireLock(true);
    if(!unlock)throw guardError('VAULT_BUSY','A local Vault writer is active. Wait for it to finish, then review again.');
    try{
      const current=await inspectWriterClaims(rootHandle);
      const signature=rows=>JSON.stringify(rows.map(({name,modified,size,raw})=>({name,modified,size,raw})));
      if(signature(current)!==signature(reviewed))throw guardError('VAULT_BUSY','Writer claims changed. No files removed; review again.');
      const dir=await claimDirectory(rootHandle,false);
      let removed=0;
      for(const row of current){
        // A newly appearing claim is never part of this deletion snapshot.
        const handle=await dir.getFileHandle(row.name,{create:false}),file=await handle.getFile();
        if(file.lastModified!==row.modified||file.size!==row.size||await file.text()!==row.raw)
          throw guardError('VAULT_BUSY','A reviewed claim changed. Stop all writers and review again.');
        await removeClaim(dir,row.name);removed++;
      }
      return removed;
    }finally{await unlock();}
  }
  async function verifySameDirectory(previous,replacement){
    if(!previous||!replacement||typeof replacement.isSameEntry!=='function')throw Error('Cannot verify the original Vault. Stop active jobs before changing folders.');
    if(!(await deadline(replacement.isSameEntry(previous),5000,'Vault identity check')))
      throw Error('Choose exactly the original Vault folder. Active jobs and monitoring were not changed.');
    return true;
  }
  async function readJson(rootHandle, path) {
    const local = await lookupFile(rootHandle, path);
    if (!local) return null;
    const f = await local.handle.getFile();
    if (f.size > 16 * 1024 * 1024) throw new Error('Service file too large.');
    return JSON.parse(await f.text());
  }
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
  const api = { storage, INDEX_PATH, WORKSPACE_SCHEMA, validPath, parentDirectory, openStore, digestStream, sourceFingerprint, chatFingerprint, readChatHeader, workspaceIndexPath, resolveWorkspacePrefix,
    rememberDirectory, restoreDirectory, rememberWorkspaceDirectory, restoreWorkspaceDirectory, acquireLock,
    deadline, permissionState, hasPermission, acquireVaultGuard, inspectWriterClaims, writerClaimSummary, clearWriterClaims, INSTALL_KEY, verifySameDirectory, CLAIM_DIR, JOURNAL_DIR, inspectTransactions, readIndex, readJson, writeFile, lookupFile, chatTimestamp, matchesChatFile, keyFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChatArchiveVault = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
