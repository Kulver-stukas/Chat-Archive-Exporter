/* UI-independent manual job storage. No credentials or signed URLs.
 * IndexedDB holds accepted selections, immutable staged bytes and per-job handles.
 * Background capture uses a DIFFERENT database and is never cleared here. */
(function(root){
  'use strict';
  const DB='cae-manual-exports-v2',VERSION=1,MAX_BYTES=128*1024*1024,REPORT_RESERVE=64*1024;
  const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{8,100}$/.test(id);
  function open(){return new Promise((resolve,reject)=>{
    const r=indexedDB.open(DB,VERSION);
    r.onupgradeneeded=()=>{const d=r.result;
      if(!d.objectStoreNames.contains('jobs'))d.createObjectStore('jobs',{keyPath:'id'});
      if(!d.objectStoreNames.contains('entries'))d.createObjectStore('entries',{keyPath:'key'}).createIndex('job','jobId');
      if(!d.objectStoreNames.contains('handles'))d.createObjectStore('handles');
      if(!d.objectStoreNames.contains('controls'))d.createObjectStore('controls');
    };
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('Manual export database unavailable.'));
    r.onblocked=()=>reject(Error('Close an obsolete extension page to upgrade the manual job database.'));
  });}
  async function tx(stores,mode,work){const d=await open();try{return await new Promise((resolve,reject)=>{
    const t=d.transaction(stores,mode);let value,reason;
    t.oncomplete=()=>resolve(value);t.onabort=()=>reject(reason||t.error||Error('Manual export transaction aborted.'));
    t.onerror=()=>{reason ||= t.error;};
    try{work(t,v=>{value=v;},e=>{reason=e;t.abort();});}catch(e){reason=e;try{t.abort();}catch{}reject(e);}
  });}finally{d.close();}}
  const request=(r,done)=>{r.onsuccess=()=>done(r.result??null);};
  async function get(id){return tx(['jobs'],'readonly',(t,done)=>request(t.objectStore('jobs').get(id),done));}
  async function list(){return (await tx(['jobs'],'readonly',(t,done)=>request(t.objectStore('jobs').getAll(),done)))||[];}
  async function put(job){if(!validId(job?.id)||job.schema!=='cae.manual-job.v1')throw Error('Invalid manual job.');
    // Reject pathological metadata growth before copying a potentially huge selection.
    const bytes=()=>new TextEncoder().encode(JSON.stringify(job)).length;
    if(bytes()>12*1024*1024&&job.audit?.outcomes?.length){
      // Diagnostic detail must never consume the last space required by the
      // accepted job itself. Preserve aggregate outcome counters.
      job.audit.details_omitted=(job.audit.details_omitted||0)+job.audit.outcomes.length;
      job.audit.outcomes=[];job.audit.detail_chars=0;
    }
    if(bytes()>12*1024*1024)throw Error('Manual job metadata exceeds 12 MiB.');
    await tx(['jobs'],'readwrite',(t,done)=>{t.objectStore('jobs').put(job);done(job);});return job;}
  async function bind(id,dir){if(!validId(id)||!dir)throw Error('Invalid job directory.');
    return tx(['handles'],'readwrite',(t,done)=>{t.objectStore('handles').put(dir,id);done(true);});}
  // Keep remembered folders outside the temporary job-ID namespace.
  async function boundRoots(){
    return tx(['handles'],'readonly',(t,done)=>request(t.objectStore('handles').getAll(),rows=>{
      done(rows.flatMap(r=>r?.kind==='directory'?[r]:[r?.dir,r?.output].filter(Boolean)));
    }));
  }
  async function mirrors(){
    return tx(['handles'],'readonly',(t,done)=>request(t.objectStore('handles').getAll(),rows=>done(rows.filter(r=>r?.type==='cae.mirror.v1'))));
  }
  async function saveMirror(row){
    if(row.type!=='cae.mirror.v1'||!row.key.startsWith('mirror:'))throw Error('Invalid mirror');
    return tx(['handles'],'readwrite',(t,done)=>{t.objectStore('handles').put(row,row.key);done(true)});
  }
  async function workingFolders(provider,account,value){
    if(!provider||!account)throw Error('Verified workspace required.');
    const key='working-v3:'+JSON.stringify([provider,account]);
    if(value===undefined)return directory(key);
    if(value!==null&&(!value.rootId||value.dir?.kind!=='directory'||value.output&&value.output.kind!=='directory'))throw Error('Invalid folder binding.');
    return tx(['handles'],'readwrite',(t,done)=>{
      const store=t.objectStore('handles');
      if(value===null)store.delete(key);else store.put(value,key);
      done(true);
    });
  }
  async function directory(id){return tx(['handles'],'readonly',(t,done)=>request(t.objectStore('handles').get(id),done));}
  async function entry(id,key){return tx(['entries'],'readonly',(t,done)=>request(t.objectStore('entries').get(id+'|'+key),done));}
  async function entries(id){return (await tx(['entries'],'readonly',(t,done)=>request(
    t.objectStore('entries').index('job').getAll(IDBKeyRange.only(id)),done)))||[];}
  async function stage(job,key,path,blob,details={}){
    const staged=job.destination==='download'&&job.capture_contract==='artifact_observation_v1';
    const internal=job.destination==='vault'&&details.internal===true&&details.command?.schema==='cae.dialogue-command.v1'&&
      details.archive_checkpoint==='cae.archive-record.v1'&&key==='chat:'+details.dialogue_intent?.identity?.conversationId;
    const safe=internal&&path===null?true:staged?root.ChatArchivePaths.validStagingPath(path)&&path.startsWith(job.prefix+'/'):root.ChatArchiveVault?.validPath(path);
    if(!validId(job.id)||typeof key!=='string'||!safe||!(blob instanceof Blob))throw Error('Invalid staged file.');
    const old=await entry(job.id,key);
    const total=(job.staged_bytes||0)-(old?.blob?.size||0)+blob.size;
    if(total>(key==='partial-report'?MAX_BYTES:MAX_BYTES-REPORT_RESERVE))throw Object.assign(Error('Manual staging exceeds 128 MiB. Export a smaller selection or use Vault.'),{code:'ZIP_LIMIT'});
    const record={key:job.id+'|'+key,jobId:job.id,entryId:key,path,blob,...details};
    const previous=job.staged_bytes||0;job.staged_bytes=total;root.CAEArchiveJobDiagnostics?.event(job);
    try {await tx(['jobs','entries'],'readwrite',(t,done)=>{
      t.objectStore('entries').put(record);t.objectStore('jobs').put(job);done(record);
    });}catch(e){job.staged_bytes=previous;throw e;}return record;
  }
  // One accepted typed dialogue, using the existing job/entry/handle DB.
  // The controller constructs the verified intent; no UI-supplied paths.
  const TYPED='vault-v3-fsa',typedKey=id=>id+'|typed-dialogue';
  const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
  const typedError=()=>Object.assign(Error('Typed dialogue checkpoint mismatch.'),{code:'STAGED_CHECKSUM'});
  // One handle, a dialogue stage and bounded optional original stages. Revalidate the
  // immutable order, completed prefix and next intent at every transaction.
  // Pre-F acknowledgements have no placement observations. Never treat
  // them as zero missing. Keep observations outside the publication proof.
  const originalFields=['verified','missing','unchecked'];
  function validOriginals(v){
    return v===undefined||v!==null&&Object.keys(v).length===3&&
      originalFields.every(k=>Number.isSafeInteger(v[k])&&v[k]>=0&&v[k]<=Number.MAX_SAFE_INTEGER/30)&&v.verified+v.missing<=10;
  }
  function originalSummary(job){
    const rows=job.typed_batch?job.typed_receipts:[job.typed_ack];
    const totals={verified:0,missing:0,unchecked:0};
    let unknown=0;
    for(const row of rows){
      if(!row.originals){unknown++;continue;}
      for(const k of originalFields)totals[k]+=row.originals[k];
    }
    return totals.verified||totals.missing||totals.unchecked||unknown?
      ' User originals at receipt: '+totals.verified+' verified, '+totals.missing+' missing, '+totals.unchecked+' unchecked.'+
      (unknown?' Earlier paths without review: '+unknown+'.':''):'';
  }
  function validTypedBatch(j){
    try{
      const A=root.CAEArtifactObservation,{intents,checksum}=j.typed_batch;
      const n=j.chat_index,done=j.status==='completed',acks=j.typed_receipts;
      if(j.mode!=='all'||!Array.isArray(intents)||!intents.length||intents.length>30||
         !Number.isSafeInteger(n)||n<0||n>intents.length||done!==(n===intents.length)||
         j.items.length!==intents.length||j.total_chats!==intents.length||
         !Array.isArray(acks)||acks.length!==n||A.digest(intents)!==checksum||
         new Set(j.items.map(x=>x.id)).size!==intents.length||
         A.canonical(intents[done?n-1:n])!==A.canonical(j.typed_intent))return false;
      if(done?A.canonical(j.typed_ack)!==A.canonical(acks[n-1]):!!j.typed_ack)return false;
      if(intents.some(i=>i.selection.archive!==undefined)&&!intents.every(i=>hex(i.selection.archive)&&!i.selection.uploads))return false;
      if(intents.some(i=>i.selection.uploads!==undefined)){
        const all=intents.flatMap(i=>i.selection.uploads.files);
        if(all.length>10||all.reduce((n,f)=>n+f.size,0)>64*1024*1024)return false;
      }
      return intents.every((i,k)=>{
        const {checksum,...core}=i;
        if(i.operationId!==j.id+'-'+k||i.backendId!==TYPED||A.digest(core)!==checksum||
           i.identity.providerId!==j.provider||i.identity.workspaceId!==j.account||
           i.identity.artifactId!==j.items[k].id||i.identity.namespace!==null||
           i.identity.kind!=='cae.conversation'||i.selection.scope!=='selected_path'||i.selection.activeAtCapture!==true||
           i.rootId!==intents[0].rootId||i.physicalRootId!==intents[0].physicalRootId)return false;
        if(k>=n)return true;
        const {receipt:r,status,checksum:stage}=acks[k];
        const uploads=i.selection.uploads,stats=acks[k].originals;
        if(i.selection.archive&&(!stats||!Number.isSafeInteger(acks[k].filtered)||acks[k].filtered<0))return false;
        if(uploads&&(!stats||stats.verified+stats.missing+stats.unchecked!==uploads.files.length||
          r.revision!==uploads.revision||status!=='skipped'))return false;
        return validOriginals(acks[k].originals)&&['saved','skipped','recovered'].includes(status)&&hex(stage)&&r.integrity==='verified'&&
          r.schema==='cae.typed-dialogue-receipt.v1'&&r.intent===checksum&&r.operationId===i.operationId&&
          r.backendId===TYPED&&r.rootId===i.rootId&&r.physicalRootId===i.physicalRootId&&
          hex(r.sha256)&&hex(r.revision)&&A.canonical(r.identity)===A.canonical(i.identity);
      });
    }catch{return false;}
  }
  const typedJob=j=>j?.schema==='cae.manual-job.v1'&&validId(j.id)&&j.dialogue_backend===TYPED&&
    j.destination==='vault'&&j.typed_intent?.backendId===TYPED&&(j.typed_batch?validTypedBatch(j):j.typed_intent.operationId===j.id&&!j.typed_intent.selection?.activeAtCapture)&&
    j.typed_intent.identity?.providerId===j.provider&&j.typed_intent.identity?.workspaceId===j.account&&hex(j.typed_intent.checksum);
  async function acceptTyped(job,dir){
    if(!typedJob(job)||job.typed_batch&&job.chat_index!==0||job.status!=='queued'||job.typed_pending!==null||job.typed_ack||dir?.kind!=='directory')throw typedError();
    return tx(['jobs','handles'],'readwrite',(t,done,abort)=>{
      const jobs=t.objectStore('jobs'),r=jobs.get(job.id);
      r.onsuccess=()=>{if(r.result)return abort(typedError());jobs.put(job);t.objectStore('handles').put(dir,job.id);done(job);};
    });
  }
  async function loadTyped(id){
    const e=await entry(id,'typed-dialogue');if(!e)return null;
    if(e.jobId!==id||e.key!==typedKey(id)||e.internal!==true||!(e.blob instanceof Blob)||e.blob.size>48*1024*1024||!e.stage)throw typedError();
    return {...e.stage,text:await e.blob.text()};
  }
  async function stageTyped(id,saved){
    const {text,...stage}=saved||{},blob=typeof text==='string'?new Blob([text]):null;
    if(!validId(id)||!blob||blob.size<1||blob.size>48*1024*1024||!hex(stage.checksum)||!hex(stage.intent))throw typedError();
    return tx(['jobs','entries'],'readwrite',(t,done,abort)=>{
      const jobs=t.objectStore('jobs'),entries=t.objectStore('entries'),r=jobs.get(id);
      r.onsuccess=()=>{const job=r.result;if(!typedJob(job)||job.typed_pending!==null||job.typed_ack||job.typed_intent.checksum!==stage.intent)return abort(typedError());
        const old=entries.get(typedKey(id));old.onsuccess=()=>{if(old.result)return abort(typedError());
          entries.put({key:typedKey(id),jobId:id,entryId:'typed-dialogue',internal:true,stage,blob});
          job.typed_pending=stage.checksum;job.staged_bytes=blob.size;jobs.put(job);done(job);};};
    });
  }
  async function stageOriginal(id,intent,file,blob,sha256){
    if(!validId(id)||!hex(file)||!hex(sha256)||!(blob instanceof Blob))throw typedError();
    return tx(['jobs','entries'],'readwrite',(t,done,abort)=>{
      const jobs=t.objectStore('jobs'),entries=t.objectStore('entries'),r=jobs.get(id);
      r.onsuccess=()=>{
        const j=r.result,entryId='original:'+file,key=id+'|'+entryId;
        if(!typedJob(j)||!j.typed_pending||j.typed_intent.checksum!==intent||
          !(j.typed_intent.selection.uploads?.files.some(f=>f.key===file&&f.size===blob.size)||
            hex(j.typed_intent.selection.archive)&&blob.size<=16*1024*1024&&(j.archive_keys||[]).length<10)||

          j.staged_bytes+blob.size>MAX_BYTES) return abort(typedError());
        const prev=entries.get(key);prev.onsuccess=()=>{
          if(prev.result)return abort(typedError());
          entries.put({key,jobId:id,entryId,internal:true,intent,blob,sha256});
          if(j.typed_intent.selection.archive)(j.archive_keys||=[]).push(file);
          j.staged_bytes+=blob.size;jobs.put(j);done(true);
        };
      };
    });
  }
  async function acknowledgeTyped(id,result,checksum,at){
    const receipt=result?.dialogueReceipt;
    if(!validId(id)||!hex(checksum)||!hex(receipt?.sha256)||!hex(receipt?.revision)||receipt.schema!=='cae.typed-dialogue-receipt.v1'||receipt.integrity!=='verified'||result.revision!==receipt.revision||result.sha256!==receipt.sha256||!['saved','skipped','recovered'].includes(result.status))throw typedError();
    return tx(['jobs','entries'],'readwrite',(t,done,abort)=>{
      const jobs=t.objectStore('jobs'),entries=t.objectStore('entries'),r=jobs.get(id);
      r.onsuccess=()=>{const job=r.result;if(!typedJob(job)||job.typed_pending!==checksum||job.typed_ack||
        receipt.operationId!==job.typed_intent.operationId||receipt.intent!==job.typed_intent.checksum||receipt.backendId!==TYPED||
        receipt.rootId!==job.typed_intent.rootId||receipt.physicalRootId!==job.typed_intent.physicalRootId||
        root.CAEArtifactObservation.canonical(receipt.identity)!==root.CAEArtifactObservation.canonical(job.typed_intent.identity))return abort(typedError());
        const e=entries.get(typedKey(id));e.onsuccess=()=>{if(e.result?.stage?.checksum!==checksum||e.result.stage.sha256!==receipt.sha256)return abort(typedError());
          if(!validOriginals(result.originals))return abort(typedError());
          const ack={checksum,receipt,status:result.status,...(result.originals?{originals:result.originals}:{})};
          const plan=job.typed_intent.selection.uploads;
          const integrated=!!job.typed_intent.selection.archive;
          if(integrated){
            if(!result.originals||!Number.isSafeInteger(result.filtered)||result.filtered<0)return abort(typedError());
            ack.filtered=result.filtered;
            for(const key of job.archive_keys||[])entries.delete(id+'|original:'+key);
            delete job.archive_keys;
          }
          if(plan){
            if(receipt.revision!==plan.revision||result.status!=='skipped')return abort(typedError());
            for(const f of plan.files)entries.delete(id+'|original:'+f.key);
          }
          job.typed_pending=null;job.staged_bytes=0;
          const field=result.status==='skipped'?'skipped':'saved';
          job.counts[field]=(job.counts[field]||0)+1;
          job.chat_index=(job.chat_index||0)+1;job.updated_at=at;job.next_at=0;
          if(job.typed_batch)job.typed_receipts.push(ack);
          if(job.typed_batch&&job.chat_index<job.total_chats){
            // Advance, retire the verified stage and install the next intent
            // atomically. A worker restart sees all three changes or none.
            entries.delete(typedKey(id));
            job.typed_intent=job.typed_batch.intents[job.chat_index];
            job.status='queued';job.message=job.chat_index+' of '+job.total_chats+' paths verified.';
          }else{
            job.typed_ack=ack;job.status='completed';job.finished_at=at;
            job.message=job.typed_batch?job.chat_index+' paths verified.':result.status==='skipped'?'Verified unchanged conversation.':'Conversation saved and verified.';
          }
          if(integrated){
            const rows=job.typed_batch?job.typed_receipts:[ack];
            const totals={saved:0,skipped:0,failed:0};
            for(const a of rows){
             totals.saved+=a.originals.verified;totals.skipped+=a.filtered;
             totals.failed+=a.originals.unchecked+a.originals.missing;
            }
            job.archive_counts=totals;job.archive_processed=totals.saved+totals.skipped+totals.failed;
            job.originals_incomplete=totals.failed;
            job.message=(totals.failed?'Incomplete. Review saved uploads. ':'')+job.chat_index+' of '+job.total_chats+
             ' paths verified. User originals: '+totals.saved+' verified, '+totals.skipped+' filtered, '+totals.failed+' unresolved.';
          }else if(plan){
            const outstanding=job.typed_receipts.reduce((n,a)=>n+a.originals.unchecked+a.originals.missing,0);
            job.originals_incomplete=outstanding;
            job.message=(outstanding?'Incomplete. Review saved uploads again. ':'')+
              job.chat_index+' of '+job.total_chats+' saved paths checked.'+originalSummary(job);
          }else if(result.originals)job.message+=originalSummary(job);
          if(job.typed_batch&&!validTypedBatch(job))return abort(typedError());
          jobs.put(job);done(job);};};
    });
  }
  async function releaseTyped(id,checksum){
    return tx(['jobs','entries'],'readwrite',(t,done,abort)=>{
      const jobs=t.objectStore('jobs'),entries=t.objectStore('entries'),r=jobs.get(id);
      r.onsuccess=()=>{const job=r.result;
        if(job?.typed_batch&&typedJob(job)&&job.status!=='completed'&&job.typed_receipts.at(-1)?.checksum===checksum){
          done(true);return; // prior stage was retired by acknowledgement
        }
        if(!typedJob(job)||job.typed_ack?.checksum!==checksum||job.typed_pending!==null||job.status!=='completed')return abort(typedError());
        const e=entries.get(typedKey(id));e.onsuccess=()=>{if(e.result&&e.result.stage?.checksum!==checksum)return abort(typedError());entries.delete(typedKey(id));done(true);};};
    });
  }
  async function resumeTyped(id){
    return tx(['jobs','controls'],'readwrite',(t,done,abort)=>{
      const jobs=t.objectStore('jobs'),r=jobs.get(id);
      r.onsuccess=()=>{const job=r.result;if(!typedJob(job)||!['typed_paused','storage_error'].includes(job.status))return abort(typedError());
        job.cancel_requested=false;job.status='queued';job.next_at=0;t.objectStore('controls').delete(id);jobs.put(job);done(job);};
    });
  }
  // A background controller owns one exact capture slot per accepted monitor
  // handle. It is NOT a manual job and cannot be scheduled by the manual lane.
  // Intent, stage and ack are in one IDB row; release is explicit after the
  // controller durably advances its own queue.
  const monitorKey=h=>h+'|typed-monitor',monitorEntry='typed-monitor';
  const monitorRow=(h,r)=>r?.schema==='cae.typed-monitor-checkpoint.v1'&&r.key===monitorKey(h)&&r.jobId===h&&r.entryId===monitorEntry&&r.internal===true&&hex(r.intent?.checksum);
  async function loadMonitorTyped(h){
    const r=await entry(h,monitorEntry);if(!r)return null;if(!monitorRow(h,r))throw typedError();
    if(r.stage){if(!(r.blob instanceof Blob)||r.blob.size>48*1024*1024||!hex(r.stage.checksum))throw typedError();return {...r,stage:{...r.stage,text:await r.blob.text()}};}
    if(r.blob||r.ack)throw typedError();return r;
  }
  async function acceptMonitorTyped(h,intent){
    if(!validId(h)||!hex(intent?.checksum)||intent.backendId!==TYPED||!intent.selection?.observation)throw typedError();
    return tx(['handles','entries'],'readwrite',(t,done,abort)=>{const handles=t.objectStore('handles'),entries=t.objectStore('entries'),r=handles.get(h);
      r.onsuccess=()=>{if(r.result?.kind!=='directory')return abort(typedError());const old=entries.get(monitorKey(h));old.onsuccess=()=>{if(old.result)return abort(typedError());
        const row={schema:'cae.typed-monitor-checkpoint.v1',key:monitorKey(h),jobId:h,entryId:monitorEntry,internal:true,intent,stage:null,ack:null};entries.put(row);done(row);};};});
  }
  // Read one consistent local IDB inventory of accepted typed work. No
  // scheduling, release or acquisition. Bound even unrelated cursor rows.
  async function retentionCheckpoints(){
    return tx(['jobs','entries'],'readonly',(t,done,abort)=>{
      const jobs=new Map(),stages=new Map(),monitors=[];let scanned=0,used=0,finished=0;
      const limit=()=>Object.assign(Error('Typed checkpoint review limit exceeded.'),{code:'V3_LIMIT'});
      const check=e=>{used+=e?.blob?.size||0;if(used>32*1024*1024||jobs.size+stages.size+monitors.length>2000)throw limit();};
      function finish(){
        if(++finished!==2)return;
        try{
          const rows=[];
          for(const j of jobs.values()){
            const e=stages.get(j.id);stages.delete(j.id);
            if(!typedJob(j)||j.typed_pending!==null&&!hex(j.typed_pending)||
               j.typed_pending!==null&&(j.typed_ack||e?.stage?.checksum!==j.typed_pending)||
               j.typed_pending===null&&!j.typed_ack&&e||
               j.typed_ack&&(j.status!=='completed'||!hex(j.typed_ack.checksum)||e&&e.stage?.checksum!==j.typed_ack.checksum)||
               j.status==='completed'&&!j.typed_ack)throw typedError();
            if(j.status==='completed'&&j.typed_ack&&!e&&j.typed_pending===null)continue;
            if(j.typed_batch)for(const intent of j.typed_batch.intents.slice(j.chat_index+1))
              rows.push({intent,stage:null,blob:null,ack:null});
            rows.push({intent:j.typed_intent,stage:e?.stage??null,blob:e?.blob??null,ack:j.typed_ack??null});
          }
          if(stages.size)throw typedError();
          for(const m of monitors)rows.push({intent:m.intent,stage:m.stage,blob:m.blob??null,ack:m.ack});
          if(rows.length>1000)throw limit();done(rows);
        }catch(e){abort(e);}
      }
      function cursor(store,consume){
        const req=t.objectStore(store).openCursor();
        req.onsuccess=()=>{const c=req.result;if(!c){finish();return;}
          try{if(++scanned>50000)throw limit();consume(c.value);c.continue();}catch(e){abort(e);}};
      }
      cursor('jobs',j=>{if(j.dialogue_backend===TYPED||j.typed_intent){jobs.set(j.id,j);check(null);}});
      cursor('entries',e=>{
        if(typeof e.key!=='string')throw typedError();
        if(e.key.endsWith('|typed-dialogue')){
          if(e.key!==typedKey(e.jobId)||e.internal!==true||!e.stage||!(e.blob instanceof Blob)||stages.has(e.jobId))throw typedError();
          stages.set(e.jobId,e);check(e);
        }else if(e.key.endsWith('|typed-monitor')){
          if(!monitorRow(e.jobId,e)||e.stage&&!(e.blob instanceof Blob)||!e.stage&&(e.blob||e.ack))throw typedError();
          monitors.push(e);check(e);
        }
      });
    });
  }
  async function stageMonitorTyped(h,saved){
    const {text,...stage}=saved||{},blob=typeof text==='string'?new Blob([text]):null;
    if(!blob||blob.size<1||blob.size>48*1024*1024||!hex(stage.checksum)||!hex(stage.intent))throw typedError();
    return tx(['entries'],'readwrite',(t,done,abort)=>{const entries=t.objectStore('entries'),r=entries.get(monitorKey(h));r.onsuccess=()=>{const row=r.result;if(!monitorRow(h,row)||row.stage||row.ack||row.intent.checksum!==stage.intent)return abort(typedError());entries.put({...row,stage,blob});done(true);};});
  }
  // Byte checkpoints live in the same IDB row as the accepted monitor path.
  // A single receipt releases the entire operation, including staged originals.
  function monitorOriginals(handle){
    return {
      async entry(id,entryId){
        const row=await entry(handle,monitorEntry);
        if(!monitorRow(handle,row)||row.intent.operationId!==id)throw typedError();
        return row.originals?.find(x=>x.entryId===entryId);
      },
      async stageOriginal(id,intent,file,blob,sha256){
        if(!hex(file)||!hex(sha256)||!(blob instanceof Blob)||blob.size>16*1024*1024)throw typedError();
        return tx(['entries'],'readwrite',(t,done,abort)=>{
          const entries=t.objectStore('entries'),r=entries.get(monitorKey(handle));
          r.onsuccess=()=>{
            const row=r.result,entryId='original:'+file;
            if(!monitorRow(handle,row)||row.intent.operationId!==id||row.intent.checksum!==intent||!row.stage||row.ack)return abort(typedError());
            const list=row.originals||[];
            if(list.some(x=>x.entryId===entryId)||list.length>=10||
              list.reduce((sum,x)=>sum+x.blob.size,blob.size)>64*1024*1024)return abort(typedError());
            entries.put({...row,originals:[...list,{jobId:id,entryId,intent,blob,sha256}]});done(true);
          };
        });
      }
    };
  }
  async function acknowledgeMonitorTyped(h,result,checksum){
    const receipt=result?.dialogueReceipt;if(!hex(checksum)||!hex(receipt?.sha256)||!hex(receipt?.revision)||receipt.schema!=='cae.typed-dialogue-receipt.v1'||receipt.integrity!=='verified'||result.revision!==receipt.revision||result.sha256!==receipt.sha256||!['saved','skipped','recovered'].includes(result.status))throw typedError();
    return tx(['entries'],'readwrite',(t,done,abort)=>{const entries=t.objectStore('entries'),r=entries.get(monitorKey(h));r.onsuccess=()=>{const row=r.result,i=row?.intent;
      if(!monitorRow(h,row)||row.stage?.checksum!==checksum||row.stage.sha256!==receipt.sha256||receipt.operationId!==i.operationId||receipt.intent!==i.checksum||receipt.backendId!==i.backendId||receipt.rootId!==i.rootId||receipt.physicalRootId!==i.physicalRootId||root.CAEArtifactObservation.canonical(receipt.identity)!==root.CAEArtifactObservation.canonical(i.identity))return abort(typedError());
      const ack={checksum,receipt,status:result.status,...(result.originals?{originals:result.originals,filtered:result.filtered}:{})};if(row.ack){if(root.CAEArtifactObservation.canonical(row.ack.receipt)!==root.CAEArtifactObservation.canonical(receipt))return abort(typedError());done(row.ack);return;}
      entries.put({...row,ack});done(ack);};});
  }
  // Compare and delete only an unmaterialized intent. A staged or acknowledged
  // record belongs to normal replay, even if a stale retry races with it.
  async function discardEmptyMonitor(h,operationId){
    return tx(['entries'],'readwrite',(t,done,abort)=>{
      const entries=t.objectStore('entries'),r=entries.get(monitorKey(h));
      r.onsuccess=()=>{
        const row=r.result;
        if(!row){done(false);return;}
        if(!monitorRow(h,row)||row.intent.operationId!==operationId||row.stage||row.blob||row.ack)return abort(typedError());
        entries.delete(monitorKey(h));done(true);
      };
    });
  }
  async function releaseMonitorTyped(h,operationId,checksum){
    return tx(['entries'],'readwrite',(t,done,abort)=>{const entries=t.objectStore('entries'),r=entries.get(monitorKey(h));r.onsuccess=()=>{const row=r.result;if(!row){done(false);return;}if(!monitorRow(h,row)||row.intent.operationId!==operationId||row.ack?.checksum!==checksum||row.stage?.checksum!==checksum)return abort(typedError());entries.delete(monitorKey(h));done(true);};});
  }
  async function dropEntry(job,key){const rec=await entry(job.id,key);if(!rec)return;
    job.staged_bytes=Math.max(0,(job.staged_bytes||0)-rec.blob.size);
    await tx(['jobs','entries'],'readwrite',(t,done)=>{
      t.objectStore('entries').delete(job.id+'|'+key);t.objectStore('jobs').put(job);done(true);
    });}
  async function stageObservation(jobId,key,blob,details={}){
    if(!validId(jobId)||typeof key!=='string'||!/^observation:[A-Za-z0-9_-]{8,120}$/.test(key)||!(blob instanceof Blob)||blob.size>48*1024*1024)throw Error('Invalid archive observation checkpoint.');
    const record={key:jobId+'|'+key,jobId,entryId:key,blob,...details,internal:true};
    return tx(['entries'],'readwrite',(t,done)=>{const entries=t.objectStore('entries'),r=entries.index('job').getAll(IDBKeyRange.only(jobId));r.onsuccess=()=>{for(const e of r.result||[])if(e.entryId!==key){if(!e.entryId.startsWith('observation:')){t.abort();return;}entries.delete(e.key);}entries.put(record);done(record);};});
  }
  async function dropObservation(jobId,key){return tx(['entries'],'readwrite',(t,done)=>{t.objectStore('entries').delete(jobId+'|'+key);done(true);});}
  async function requestCancel(id){return tx(['controls'],'readwrite',(t,done)=>{t.objectStore('controls').put(true,id);done(true);});}
  async function cancelled(id){return tx(['controls'],'readonly',(t,done)=>request(t.objectStore('controls').get(id),done));}
  async function clearPayload(id){await tx(['entries','handles','controls'],'readwrite',(t,done)=>{
    const r=t.objectStore('entries').index('job').getAll(IDBKeyRange.only(id));
    r.onsuccess=()=>{for(const e of r.result||[])t.objectStore('entries').delete(e.key);
      t.objectStore('handles').delete(id);t.objectStore('controls').delete(id);done(true);};
  });}
  async function remove(id){await clearPayload(id);await tx(['jobs'],'readwrite',(t,done)=>{t.objectStore('jobs').delete(id);done(true);});}
  root.ChatArchiveManualStore={DB,MAX_BYTES,REPORT_RESERVE,boundRoots,mirrors,saveMirror,workingFolders,get,list,put,bind,directory,entry,entries,stage,typedJob,validTypedBatch,acceptTyped,loadTyped,stageTyped,stageOriginal,acknowledgeTyped,releaseTyped,resumeTyped,loadMonitorTyped,retentionCheckpoints,monitorOriginals,acceptMonitorTyped,stageMonitorTyped,acknowledgeMonitorTyped,discardEmptyMonitor,releaseMonitorTyped,dropEntry,stageObservation,dropObservation,clearPayload,remove,validId,requestCancel,cancelled};
})(globalThis);
