/* Pure selective-export policy. Stored preferences never contain chat content. */
(function(root){
  'use strict';
  const DEFAULTS=Object.freeze({questions:true,answers:true,thinking:true,uploadedFiles:true,generatedFiles:true,completeConversation:true});
  const FIELDS=Object.keys(DEFAULTS),MAX_MESSAGES=20000;
  const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(v);
  const fail=(code,message)=>{const e=new Error(message);e.code=code;throw e;};
  function preferences(raw){return Object.fromEntries(FIELDS.map(k=>[k,typeof raw?.[k]==='boolean'?raw[k]:DEFAULTS[k]]));}
  function normalize(raw){
    if(raw!=null&&(typeof raw!=='object'||Array.isArray(raw)))fail('INVALID_SELECTION','Invalid export selection.');
    raw ||= {};
    for(const k of FIELDS)if(Object.prototype.hasOwnProperty.call(raw,k)&&typeof raw[k]!=='boolean')
      fail('INVALID_SELECTION','Invalid export preference: '+k+'.');
    const out={...preferences(raw),conversationId:null,branchNode:null,messageIds:null};
    for(const k of ['conversationId','branchNode'])if(raw[k]!=null){
      if(!validId(raw[k]))fail('INVALID_SELECTION','Invalid selection identity.');out[k]=raw[k];
    }
    if(!out.completeConversation){
      if(!out.conversationId||!out.branchNode||!Array.isArray(raw.messageIds)||raw.messageIds.length>MAX_MESSAGES||!raw.messageIds.every(validId))
        fail('INVALID_SELECTION','Choose messages from a loaded conversation.');
      out.messageIds=[...new Set(raw.messageIds)];
      if(!out.messageIds.length)fail('EMPTY_SELECTION','Select at least one message.');
      if(raw.textMessageIds!==undefined||raw.attachmentIds!==undefined){
        if(!Array.isArray(raw.textMessageIds)||raw.textMessageIds.length>MAX_MESSAGES||!raw.textMessageIds.every(validId)||!Array.isArray(raw.attachmentIds)||raw.attachmentIds.length>20000||!raw.attachmentIds.every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x))||!raw.snapshot_sha256)fail('INVALID_SELECTION','Invalid independent content selection.');
        out.textMessageIds=[...new Set(raw.textMessageIds)];out.attachmentIds=[...new Set(raw.attachmentIds)];
        if(out.textMessageIds.some(x=>!out.messageIds.includes(x))||(!out.textMessageIds.length&&!out.attachmentIds.length))fail('INVALID_SELECTION','Invalid independent content scope.');
      }
      if(raw.snapshot_sha256!=null){if(!/^[a-f0-9]{64}$/.test(raw.snapshot_sha256))fail('INVALID_SELECTION','Invalid selection fingerprint.');out.snapshot_sha256=raw.snapshot_sha256;}
    }
    if(out.completeConversation&&(raw.textMessageIds!==undefined||raw.attachmentIds!==undefined))fail('INVALID_SELECTION','Individual choices require a selected conversation.');
    return out;
  }
  function textEnabled(message,p){if(p.textMessageIds&&!p.textMessageIds.includes(message.id))return false;return message.role==='user'?p.questions:message.role==='assistant'?p.answers:message.role==='thinking'?p.thinking:false;}
  function textOf(message){return typeof message.textContent==='string'?message.textContent:String(message.content||'');}
  function fileEnabled(a,p){return a?.origin==='uploaded'?p.uploadedFiles:a?.origin==='generated'?p.generatedFiles:false;}
  // The token binds a specific observed occurrence, not just a filename or original ID.
  function attachmentId(m,a){
    if(!validId(m?.id)||typeof a?.key!=='string'||!a.key||a.key.length>4096)return null;
    const H=root.ChatArchiveHash||(typeof require==='function'?require('./hash.js'):null);
    if(!H)fail('INVALID_SELECTION','Selection checksum helper unavailable.');
    return H.hex(new TextEncoder().encode(JSON.stringify([m.id,a.key,a.messageId??null,a.relationship==='conversation_local_resource'?null:a.resourceId??null,a.fileId??null,a.sandboxPath??null,a.origin??null,a.relationship??null,a.mimeType??null,a.sizeBytes??null])));
  }
  function messageFiles(m,p){const rows=(Array.isArray(m?.attachments)?m.attachments:[]).filter(a=>fileEnabled(a,p));return p.attachmentIds?rows.flatMap(a=>{const id=attachmentId(m,a);return id&&p.attachmentIds.includes(id)?[{...a,selectionKey:id}]:[];}):rows;}
  function nativeBlocks(m){return (Array.isArray(m?.structuredBlocks)?m.structuredBlocks:[]).filter(b=>b?.type==='native_document'&&b.nativeEvidence);}
  function hasText(m,p){return !!(textEnabled(m,p)&&(textOf(m).trim()||nativeBlocks(m).length||m.sourceFragments?.some(f=>f.disposition!=='excluded')||m.role==='assistant'&&m.visibleToolActivity?.some(x=>x?.visibility==='user_visible'&&typeof x.operationId==='string'&&typeof x.code==='string')));}
  function choices(chat,prefs){const p=preferences(prefs),byId=new Map((chat.messages||[]).map(m=>[m.id,m]));return rows(chat,p).map(r=>{
    const group=r.messageIds.map(id=>byId.get(id)).filter(Boolean);
    const files=group.flatMap(m=>(m.attachments||[]).map(a=>({id:attachmentId(m,a),owner:m.id,name:a.name||'Unnamed file',origin:a.origin||'unknown',enabled:fileEnabled(a,p),available:!!(a.fileId||a.sandboxPath||a.resourceId)}))).filter(a=>a.id);
    return {...r,textIds:group.filter(m=>hasText(m,p)).map(m=>m.id),files};
  });}
  function initialChoices(chat,all){return {text:new Set(all?choices(chat,DEFAULTS).filter(r=>r.textIds.length).map(r=>r.id):[]),files:new Set(all?choices(chat,DEFAULTS).flatMap(r=>r.files.filter(f=>f.enabled).map(f=>f.id)):[])};}
  function reconcileChoices(previous,next,text,files,expanded){const kept=reconcileRows(previous,next,text,expanded),old=choices(previous||{messages:[]},DEFAULTS),fresh=choices(next,DEFAULTS);
    // A divergent branch invalidates every prior choice; append retains only identical surviving occurrences.
    const newIds=fresh.flatMap(r=>r.messageIds),sameBranch=previous?.id===next.id&&(previous?.branchNode===next.branchNode||old.flatMap(r=>r.messageIds).every((id,i)=>newIds[i]===id));
    const known=new Set(sameBranch?fresh.flatMap(r=>r.files.map(f=>f.id)):[]),nextFiles=new Set([...files||[]].filter(x=>known.has(x)));
    return {...kept,files:nextFiles,lost:kept.lost+Math.max(0,(files?.size||0)-nextFiles.size)};
  }
  function createReviewGuard(){
    const reviews=new Map(),key=b=>b?.conversationId?JSON.stringify([b.accountId??null,b.conversationId,b.tabId??null]):null;
    return {mark(b,lost){const k=key(b);if(k&&lost>0){reviews.set(k,Math.max(lost,reviews.get(k)||0));if(reviews.size>64)reviews.delete(reviews.keys().next().value);}},pending:b=>reviews.has(key(b)),notice:b=>reviews.has(key(b))?reviews.get(key(b))+' selected row(s) changed or disappeared; review the selection.':'',acknowledge:b=>reviews.delete(key(b))};
  }
  // Presets and category eligibility masks are distinct. Individual exclusions
  // survive category presets; All/None/Invert are explicit selection actions.
  const emptyOverrides=()=>({text:new Set(),files:new Set()});
  function toggleChoice(selected,excluded,id,on){if(on){selected.add(id);excluded.delete(id);}else{selected.delete(id);excluded.add(id);}}
  function changeChoices(chat,prefs,text,files,action,excluded=emptyOverrides()){
    const r=choices(chat,prefs);if(!['all','none','question','answer','files','invert'].includes(action))return;
    if(action!=='invert'){text.clear();files.clear();}
    if(action==='all'||action==='none'||action==='invert'){excluded.text.clear();excluded.files.clear();}
    for(const row of r){if(row.textIds.length&&(action==='all'||action===row.role||action==='invert')){if(action==='invert'&&text.has(row.id))text.delete(row.id);else if(!excluded.text.has(row.id))text.add(row.id);}
      for(const f of row.files)if(f.enabled&&(action==='all'||action==='files'||action==='invert')){if(action==='invert'&&files.has(f.id))files.delete(f.id);else if(!excluded.files.has(f.id))files.add(f.id);}}
  }
  // One session controller for both shells. Persist only scoped IDs and digests,
  // never the conversation or a downloadable locator. A changed branch is not
  // permission to select everything again. Storage failure is fail-closed.
  const currentSelectionKey=(providerId,b)=>typeof b?.accountId==='string'&&b.accountId&&typeof b?.conversationId==='string'&&b.conversationId?'cae.current-selection.v1:'+JSON.stringify([providerId,b.accountId,b.conversationId]):null;
  const currentSelectionWrites=new Set();
  const failedChoices=new Set();
  async function flushCurrentSelections(){while(currentSelectionWrites.size)await Promise.allSettled([...currentSelectionWrites]);}
  // Only a digest crosses the panel/worker boundary. Recompute from the
  // provider, account and chat at admission and before acquiring originals.
  // A queued save outlives chrome.storage.session. Keep only the file
  // decisions, never the message bodies, text selection or provider URLs.
  const fileKey=k=>'cae.archive-files.v1:'+root.CAEArtifactObservation.digest(k);
  const fileChoice=v=>v===undefined?undefined:v?.schema===1&&!v.invalid?
    {schema:1,branch:v.branch??null,files:v.files,excludedFiles:v.excludedFiles,review:v.review}:
    {schema:1,invalid:true,review:1};
  async function archivePolicy(provider,account,cid,created){
    const P=root.ChatArchiveSyncPolicy,storage=root.chrome.storage;
    const k=P.restrictionKey(provider,account),pk='cae.export.preferences.v1';
    const sk=currentSelectionKey(provider,{accountId:account,conversationId:cid});
    if(!sk||failedChoices.has(sk))fail('INVALID_SELECTION','Save the file selection again before archiving.');
    const [local,prefs,session]=await Promise.all([storage.local.get(k),storage.local.get(pk),storage.session.get(sk)]);
    const rule=local[k],pref=prefs[pk],choice=fileChoice(session[sk]??(await storage.local.get(fileKey(sk)))[fileKey(sk)]),chat=P.restriction(rule,{id:cid,created});
    if(chat==='invalid'||pref!==undefined&&typeof pref?.uploadedFiles!=='boolean')
      fail('UPLOAD_REVIEW','Review file settings and exclusions.');
    const stamp=root.CAEArtifactObservation.digest([rule??null,pref?.uploadedFiles??true,pref?.completeConversation??true,choice??null]);
    return {stamp,choice,reason:chat!=='eligible'?chat:pref?.uploadedFiles===false?'uploads off':
      choice===undefined&&pref?.completeConversation===false?'review Current files first':null};
  }
  function createCurrentSelectionState(storage,providerId,onError=()=>{}){
    const cache=new Map(),writes=new Map(),reviews=new Map(),saved=new Set();
    const key=b=>currentSelectionKey(providerId,b);
    const count=b=>reviews.get(key(b))||0;
    const mark=(b,n)=>{const k=key(b);if(k&&n>0)reviews.set(k,Math.max(n,reviews.get(k)||0));};
    const api={mark,pending:b=>count(b)>0,notice:b=>count(b)?count(b)+' selected row(s) changed or disappeared; review the selection.':'',acknowledge:b=>reviews.delete(key(b)),emptyOverrides,toggleChoice,changeChoices};
    function proof(chat){const rows=choices(chat,DEFAULTS),text=new Map(),files=new Map(),byId=new Map(chat.messages.map(m=>[m.id,m])),H=root.ChatArchiveHash||(typeof require==='function'?require('./hash.js'):null);for(const r of rows){const sig=H.hex(new TextEncoder().encode(JSON.stringify(r.messageIds.map(id=>{const m=byId.get(id);return [messageSignature(m),m.model||null,m.time||null,m.duration??null,m.sourceMessageId||null,(m.attachments||[]).map(a=>[a.mimeType||null,a.mediaClass||null,a.sizeBytes??null])];}))));text.set(r.id,sig);for(const f of r.files)files.set(f.id,sig);}return {branch:chat.branchNode||null,ids:rows.flatMap(r=>r.messageIds),text,files};}
    function record(b,chat,selected,files,excluded){const p=proof(chat),pairs=(ids,m)=>[...ids].filter(id=>m.has(id)).map(id=>[id,m.get(id)]);return {schema:1,branch:p.branch,ids:p.ids,text:pairs(selected,p.text),files:pairs(files,p.files),excludedText:pairs(excluded.text,p.text),excludedFiles:pairs(excluded.files,p.files),review:count(b)};}
    api.save=(b,chat,selected,files,excluded=emptyOverrides())=>{
      const k=key(b);if(!k||chat?.id!==b.conversationId)return Promise.resolve(false);
      let v;try{v=record(b,chat,selected,files,excluded);if(JSON.stringify(v).length>512*1024)throw Error('Selection record exceeds its session limit.');}
      catch{v={schema:1,invalid:true,review:1};mark(b,1);onError('Selection is too large to restore safely; review it before exporting.');}
      if(saved.has(k)&&cache.has(k)&&JSON.stringify(cache.get(k))===JSON.stringify(v)&&!writes.has(k))return Promise.resolve(true);
      cache.set(k,v);saved.delete(k);if(cache.size>48){const first=cache.keys().next().value;cache.delete(first);saved.delete(first);reviews.delete(first);}const previous=writes.get(k)||Promise.resolve();
      const op=previous.catch(()=>{}).then(async()=>{if(!storage?.set)throw Error('Session storage unavailable');if(storage===root.chrome?.storage?.session&&root.CAEArtifactObservation&&root.chrome.storage.local){
        const fk=fileKey(k);
        if(v.invalid||v.review||v.files?.length||v.excludedFiles?.length||(await root.chrome.storage.local.get(fk))[fk])
          await root.chrome.storage.local.set({[fk]:fileChoice(v)});
      }
      await storage.set({[k]:v});failedChoices.delete(k);if(cache.get(k)===v)saved.add(k);return true;}).catch(()=>{failedChoices.add(k);onError('Selection retained in this panel only; session storage unavailable.');return false;});writes.set(k,op);currentSelectionWrites.add(op);op.finally(()=>{currentSelectionWrites.delete(op);if(writes.get(k)===op)writes.delete(k);});return op;
    };
    api.restore=async(b,chat,{all=false}={})=>{
      const k=key(b),empty=()=>({selected:new Set(),files:new Set(),excluded:emptyOverrides(),expanded:new Set(),lost:0});
      if(!k||chat?.id!==b.conversationId)throw Error('Selection workspace changed.');
      await writes.get(k);let v=cache.get(k);
      try{if(storage?.get){const x=await storage.get(k);if(!v||saved.has(k))v=x?.[k]??v;}else if(!v)throw Error('Session storage unavailable');}catch{if(!v){mark(b,1);onError('Session selection could not be restored; review the selection.');return {...empty(),lost:1};}}
      if(!v&&storage===root.chrome?.storage?.session&&root.CAEArtifactObservation&&root.chrome.storage.local){
        const fk=fileKey(k),saved=(await root.chrome.storage.local.get(fk))[fk];
        if(saved){
          const base=initialChoices(chat,all);
          v={...record(b,chat,base.text,base.files,emptyOverrides()),...saved};
          if(saved.branch!==chat.branchNode){mark(b,1);return {...empty(),lost:1};}
        }
      }
      if(!v){const init=initialChoices(chat,all);return {...empty(),selected:init.text,files:init.files};}
      if(v.schema!==1||v.invalid||!Array.isArray(v.ids)||!Array.isArray(v.text)||!Array.isArray(v.files)||!Array.isArray(v.excludedText)||!Array.isArray(v.excludedFiles)){mark(b,1);return {...empty(),lost:1};}
      let p;try{p=proof(chat);}catch{mark(b,1);return {...empty(),lost:1};}
      const related=v.branch===p.branch||v.ids.length<=p.ids.length&&v.ids.every((id,i)=>id===p.ids[i]);
      const retained=(pairs,m)=>new Set(related?pairs.filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&typeof x[1]==='string'&&m.get(x[0])===x[1]).map(x=>x[0]):[]);
      const selected=retained(v.text,p.text),files=retained(v.files,p.files),excluded={text:retained(v.excludedText,p.text),files:retained(v.excludedFiles,p.files)};
      const lost=Math.max(0,v.text.length+v.files.length-selected.size-files.size,Number.isSafeInteger(v.review)?v.review:0);mark(b,lost);return {selected,files,excluded,expanded:new Set(),lost};
    };
    api.reconcile=(b,previous,next,selected,files,expanded,excluded=emptyOverrides())=>{
      const kept=reconcileChoices(previous,next,selected,files,expanded),ex=reconcileChoices(previous,next,excluded.text,excluded.files,new Set());
      mark(b,kept.lost);return {...kept,excluded:{text:ex.selected,files:ex.files}};
    };
    return api;
  }
  function choiceProjection(chat,prefs,text,files){const r=choices(chat,prefs),chosen=r.filter(x=>text.has(x.id)&&x.textIds.length),textMessageIds=chosen.flatMap(x=>x.textIds),selectedFiles=r.flatMap(x=>x.files).filter(f=>f.enabled&&files.has(f.id)),attachmentIds=[...new Set(selectedFiles.map(f=>f.id))],owners=new Set([...textMessageIds,...selectedFiles.map(f=>f.owner)]),ids=chat.messages.filter(m=>owners.has(m.id)).map(m=>m.id);
    const intent=ids.length&&chat.branchNode?{...preferences(prefs),completeConversation:false,conversationId:chat.id,branchNode:chat.branchNode,messageIds:ids,textMessageIds,attachmentIds,snapshot_sha256:selectionFingerprint(chat,ids)}:null;
    let originals=0;if(intent)originals=attachments(chat,intent).length;
    return {chosen:intent?chosen.length+selectedFiles.length:0,ids,files:originals,intent,label:chosen.length+' text row(s) · '+selectedFiles.length+' file reference(s) selected'+(originals!==selectedFiles.length?' ('+originals+' distinct files)':'')};
  }
  function messageEligible(m,p){return !!(textEnabled(m,p)&&(textOf(m).trim()||nativeBlocks(m).length||m.role==='assistant'&&Array.isArray(m.visibleToolActivity)&&m.visibleToolActivity.some(x=>x?.visibility==='user_visible'&&typeof x.operationId==='string'&&typeof x.code==='string'))||messageFiles(m,p).length);}
  function groups(chat){
    const result=[];
    for(const m of chat?.messages||[]){
      if(!['user','assistant','thinking'].includes(m?.role))continue;
      const tail=result.at(-1),sameUser=m.role==='user'&&tail?.[0].role==='user'&&typeof m.sourceMessageId==='string'&&!!m.sourceMessageId&&tail.every(x=>x.sourceMessageId===m.sourceMessageId);
      if(sameUser)tail.push(m);
      else if(m.role==='user'||!tail||tail[0].role==='user')result.push([m]);
      else tail.push(m);
    }
    return result;
  }
  // Partition the admitted ordered path BEFORE selection. A turn is a
  // presentation context, not an assertion of a direct provider parent edge.
  // Re-projection of a document uses its explicit turn evidence, never adjacency.
  function sourceTurns(chat){
    const messages=(chat?.messages||[]).filter(m=>['user','assistant','thinking'].includes(m.role));
    if(messages.length&&messages.every(m=>Number.isSafeInteger(m.turnOrder)&&m.turnOrder>=0&&['included','omitted','unobserved'].includes(m.promptState))){
      const out=[];for(const m of messages){let t=out.at(-1);if(!t||t.order!==m.turnOrder){t={order:m.turnOrder,promptState:m.promptState,items:[]};out.push(t);}t.items.push(m);}return out;
    }
    // The old selected document is not a full path. A missing parent is not
    // evidence of a prompt, and a neighbouring prompt is not a replacement.
    if(chat?.restrictedProjection===true){
      const out=[],byId=new Map(),bySource=new Map(),cache=new Map();
      for(const m of messages){byId.set(m.messageId||m.id,m);if(m.sourceMessageId)bySource.set(m.sourceMessageId,bySource.has(m.sourceMessageId)?null:m);}
      const anchor=m=>{const seen=new Set();let x=m,key=null;while(x&&!seen.has(x)){if(cache.has(x)){key=cache.get(x);break;}seen.add(x);if(x.role==='user'){key=x.sourceMessageId||x.messageId||x.id;break;}x=byId.get(x.parentId)||bySource.get(x.parentId);}
        for(const row of seen)cache.set(row,key);return key;};
      for(const m of messages){const key=anchor(m),last=out.at(-1),same=!!last&&(key!==null&&last.anchor===key||m.role!=='user'&&last.promptState==='unobserved'&&key===null&&Number.isSafeInteger(m.groupOrder)&&last.items.at(-1).groupOrder===m.groupOrder);if(same)last.items.push(m);else out.push({anchor:key,promptState:m.role==='user'?'included':'unobserved',items:[m]});}return out;
    }
    const out=[];for(const group of groups({messages})){if(group[0].role==='user')out.push({promptState:'included',items:[...group]});else{const last=out.at(-1);if(last&&last.items[0].role==='user'&&last.items.every(m=>m.role==='user'))last.items.push(...group);else out.push({promptState:'unobserved',items:[...group]});}}return out;
  }
  function projectTurns(chat,visible){
    const admitted=new Set(visible.map(m=>m.messageId||m.id)),out=[];
    for(const t of sourceTurns(chat)){const items=t.items.filter(m=>admitted.has(m.messageId||m.id));if(!items.length)continue;const promptState=items.some(m=>m.role==='user')?'included':t.promptState==='included'||t.promptState==='omitted'?'omitted':'unobserved';out.push({order:out.length,promptState,items});}return out;
  }
  // Display text is independent of export categories. Never use a Thinking
  // block as an answer preview, even if Thinking is the only selected category.
  function previewText(group){
    const role=group[0]?.role==='user'?'user':'assistant';
    const body=group.filter(m=>m.role===role&&m.blockType!=="result").map(textOf).filter(t=>t.trim()).join('\n\n').trim();
    if(body)return body;
    const files=[...new Set(group.flatMap(m=>m.attachments||[]).map(a=>a.name||a.fileId||'Unnamed file'))];
    if(files.length)return (role==='user'?'Uploaded or referenced files: ':'Response files: ')+files.join(', ');
    return role==='user'?'No question text available':'No response text available';
  }
  function rows(chat,raw){
    const p=preferences(raw);
    return groups(chat).map(group=>{
      const ids=group.map(m=>m.id).filter(validId),files=new Set(group.flatMap(m=>messageFiles(m,p)).map(a=>a.key));
      return {id:ids[0]||'',role:group[0].role==='user'?'question':'answer',messageIds:ids,
        preview:previewText(group).split(/\r\n|\r|\n/,1)[0].slice(0,280),
        hasThinking:group.some(m=>m.role==='thinking'&&textOf(m).trim()),attachmentCount:files.size,
        eligible:ids.length===group.length&&group.some(m=>messageEligible(m,p))};
    });
  }
  // Stable row identities, not the active branch tip, own the user's choices.
  // A new row never inherits Select all. Preserve an existing logical response
  // when a same-branch append adds parts of that response, not a replacement.
  function messageSignature(m){
    const fragments=(m?.sourceFragments||[]).filter(f=>f.disposition!=='excluded');
    return m?[m.id,m.role,m.blockType||null,textOf(m),...(m.parentId!=null?[{parentId:m.parentId}]:[]),(m.attachments||[]).map(a=>[a.key,a.fileId,a.sandboxPath,a.name,a.origin,a.relationship||null]),...(fragments.length?[fragments]:[]),...(m.structuredBlocks?.some(b=>b.type==='native_document'&&b.nativeEvidence)?[m.structuredBlocks.filter(b=>b.type==='native_document'&&b.nativeEvidence).map(b=>[b.kind,b.providerDocumentId,b.observationId,b.title,b.format,b.text,b.contentType,b.nativeEvidence])]:[]),...(Array.isArray(m.visibleToolActivity)?[m.visibleToolActivity.filter(x=>x?.visibility==='user_visible').map(x=>[x.operationId,x.status,x.language,x.code,(Array.isArray(x.outputs)?x.outputs:[]).map(o=>[o?.kind,o?.text])])]:[])]:null;
  }
  function selectionFingerprint(chat,ids){
    const H=root.ChatArchiveHash||(typeof require==='function'?require('./hash.js'):null);
    if(!H)fail('INVALID_SELECTION','Selection checksum helper unavailable.');
    const set=new Set(ids||[]),selected=(chat?.messages||[]).filter(m=>set.has(m.id));
    if(selected.length!==set.size||new Set(selected.map(m=>m.id)).size!==set.size)fail('SELECTION_CHANGED','A selected message is no longer available.');
    const anchors=new Map();for(const t of sourceTurns(chat)){const prompt=t.items.find(m=>m.role==='user');const evidence=prompt?prompt.sourceMessageId||prompt.id:null;for(const m of t.items)anchors.set(m.id,evidence);}
    return H.hex(new TextEncoder().encode(JSON.stringify(selected.map(m=>[messageSignature(m),m.model||null,m.time||null,m.duration??null,anchors.get(m.id)??null,
      (m.attachments||[]).map(a=>[a.mimeType||null,a.mediaClass||null,a.sizeBytes??null])]))));
  }
  function selectorSignature(chat){
    return JSON.stringify([chat?.branchNode,(chat?.messages||[]).map(messageSignature)]);
  }
  function reconcileRows(previous,next,selected,expanded){
    const old=rows(previous,DEFAULTS),fresh=rows(next,DEFAULTS);
    const oldRows=new Map(old.map(r=>[r.id,r])),oldMessages=new Map((previous?.messages||[]).map(m=>[m.id,m]));
    const newMessages=new Map((next?.messages||[]).map(m=>[m.id,m]));
    const a=old.flatMap(r=>r.messageIds),b=fresh.flatMap(r=>r.messageIds);
    const append=a.length<=b.length&&a.every((id,i)=>id===b[i]);
    const nextSelected=new Set(),nextExpanded=new Set();
    // Divergent branches require explicit review; a normal append (including
    // a streaming answer advancing the branch node) keeps unchanged rows.
    if(previous?.id&&previous.id!==next?.id||previous?.branchNode&&next?.branchNode&&previous.branchNode!==next.branchNode&&!append)
      return {selected:nextSelected,expanded:nextExpanded,lost:selected?.size||0};
    for(const row of fresh){
      const prior=oldRows.get(row.id);
      if(!prior||prior.role!==row.role)continue;
      const prefix=prior.messageIds.length<=row.messageIds.length&&prior.messageIds.every((id,i)=>row.messageIds[i]===id);
      const same=prefix&&prior.messageIds.length===row.messageIds.length;
      const unchanged=same&&row.messageIds.every(id=>JSON.stringify(messageSignature(oldMessages.get(id)))===JSON.stringify(messageSignature(newMessages.get(id))));
      // Only the trailing response can grow as part of an append. A prior
      // edited prompt/answer with recycled IDs is not an unchanged row.
      const tailGrowth=append&&prefix&&prior===old.at(-1)&&prior.role==='answer'&&
        prior.messageIds.every(id=>{
          const before=oldMessages.get(id),after=newMessages.get(id);
          return before&&after&&before.role===after.role&&(before.parentId??null)===(after.parentId??null)&&textOf(after).startsWith(textOf(before))&&
            JSON.stringify(nativeBlocks(before))===JSON.stringify(nativeBlocks(after))&&
            JSON.stringify((before.sourceFragments||[]).filter(f=>f.disposition!=='excluded'))===JSON.stringify((after.sourceFragments||[]).filter(f=>f.disposition!=='excluded'))&&
            JSON.stringify((before.attachments||[]).map(a=>a.key))===JSON.stringify((after.attachments||[]).slice(0,(before.attachments||[]).length).map(a=>a.key));
        });
      if(!unchanged&&!tailGrowth)continue;
      if(selected?.has(row.id))nextSelected.add(row.id);
      if(expanded?.has(row.id))nextExpanded.add(row.id);
    }
    return {selected:nextSelected,expanded:nextExpanded,lost:Math.max(0,(selected?.size||0)-nextSelected.size)};
  }
  function selectedMessages(chat,raw){
    const p=normalize(raw),ids=p.completeConversation?null:new Set(p.messageIds);
    return (chat?.messages||[]).filter(m=>(!ids||ids.has(m.id))&&['user','assistant','thinking'].includes(m.role));
  }
  function validate(chat,raw){
    const p=normalize(raw);
    if(!chat||!Array.isArray(chat.messages))fail('INVALID_SELECTION','Conversation is unavailable.');
    if(p.conversationId&&p.conversationId!==chat.id)fail('SELECTION_CHANGED','The selected conversation changed. Reload the message selector.');
    if(!p.completeConversation&&p.snapshot_sha256){
      if(selectionFingerprint(chat,p.messageIds)!==p.snapshot_sha256)fail('SELECTION_CHANGED','Selected message content changed. Reload the message selector.');
      p.branchNode=chat.branchNode;
    }else if(p.branchNode&&p.branchNode!==chat.branchNode)fail('SELECTION_CHANGED','The conversation branch changed. Reload the message selector.');
    if(!p.completeConversation){
      const known=new Set(chat.messages.map(m=>m.id));
      if(p.messageIds.some(id=>!known.has(id)))fail('SELECTION_CHANGED','A selected message is no longer available. Reload the message selector.');
    }
    if(p.attachmentIds){const rows=selectedMessages(chat,p),allowed=new Map(),texts=new Set(rows.filter(m=>hasText(m,p)).map(m=>m.id));for(const m of rows)for(const a of m.attachments||[])if(fileEnabled(a,p)){const id=attachmentId(m,a);allowed.set(id,(allowed.get(id)||0)+1);}
      if(p.attachmentIds.some(x=>allowed.get(x)!==1)||p.textMessageIds.some(x=>!texts.has(x)))fail('SELECTION_CHANGED','Selected content or file occurrence changed. Reload the selector.');
      const owners=new Set(rows.filter(m=>hasText(m,p)||messageFiles(m,p).length).map(m=>m.id));if(p.messageIds.some(x=>!owners.has(x)))fail('INVALID_SELECTION','Unselected message in explicit selection.');
    }
    if(!selectedMessages(chat,p).some(m=>messageEligible(m,p)))fail('EMPTY_SELECTION','No available content matches the selected categories and messages.');
    return p;
  }
  function attachments(chat,raw){
    const p=normalize(raw),result=new Map();
    for(const m of selectedMessages(chat,p))for(const a of messageFiles(m,p)){
      if(!a||typeof a.key!=='string')continue;
      // A file ID proves identity. Sandbox files are scoped to a conversation
      // and their producing message; equal names alone do not prove identity.
      const key=a.resourceId?'resource:'+a.resourceId:a.fileId?'file:'+a.fileId:a.sandboxPath?'sandbox:'+chat.id+':'+m.id+':'+a.sandboxPath:a.key;
      const old=result.get(key);
      if(old){if(!old.messageIds.includes(m.id))old.messageIds.push(m.id);if(!old.keys.includes(a.selectionKey||a.key))old.keys.push(a.selectionKey||a.key);}
      else result.set(key,{...a,conversationId:chat.id,messageId:a.messageId||m.id,messageIds:[m.id],keys:[a.selectionKey||a.key]});
    }
    return [...result.values()];
  }
  const api={archivePolicy,DEFAULTS,FIELDS,MAX_MESSAGES,preferences,normalize,validate,rows,attachments,selectedMessages,selectorSignature,selectionFingerprint,reconcileRows,
    groups,sourceTurns,projectTurns,previewText,textEnabled,textOf,fileEnabled,messageFiles,messageEligible,attachmentId,hasText,choices,initialChoices,reconcileChoices,createReviewGuard,currentSelectionKey,createCurrentSelectionState,flushCurrentSelections,emptyOverrides,toggleChoice,changeChoices,choiceProjection};
  root.ChatArchiveExportSelection=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
