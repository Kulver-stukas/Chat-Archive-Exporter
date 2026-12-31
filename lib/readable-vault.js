/* Shared, local-only projection/import coordinator. No provider API, DOM,
 * filesystem paths or new writer. Explicitly bound abstract output + typed
 * canonical Storage Port. Initial development contract, not installed UI. */
(function(root){'use strict';
 const A=()=>root.CAEArtifactObservation||require('../contracts/artifact-observation.js');
 const C=()=>root.CAECSDArtifact||require('./csd-artifact.js');
 const O=()=>root.CAEConversationObservation||require('./conversation-observation.js');
 const Core=()=>root.CAECSDCore||require('./csd-core.js');
 const MathText=()=>root.ChatArchiveMarkdownPrimitives||require('./markdown-primitives.js');
 const TYPE='cae.storage.readable_projection',SNAPSHOT='cae.storage.readable_snapshot',RULES='cae.readable.text.v1';
 const fail=(m,code='READABLE_EVIDENCE')=>Object.assign(Error(m),{code});
 const hash=s=>s===null?null:A().textDigest(s);
 // Only CRLF normalization; never trim Markdown content or whitespace.
 const normalized=s=>s===null?null:s.replace(/\r\n/g,'\n');
 const bytes=s=>new TextEncoder().encode(s).length;
 const reserved=/<!--\s*cae-readable:/i;
 const key=b=>JSON.stringify([b.elementId,b.variantId]);
 const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 const same=(a,b)=>A().canonical(a)===A().canonical(b);
 const cleanTitle=t=>String(t||'Untitled conversation').replace(/[\x00-\x1f\x7f]/g,' ').replace(/^[#]+/,'').trim()||'Untitled conversation';
 function variants(doc,item){
  const rows=doc.extensions.filter(x=>x.type===A().LOCAL_REVISION&&x.version===1&&key(x.data.base)===key(item));
  const parents=new Set(rows.map(x=>x.data.parent)),leaves=rows.filter(x=>!parents.has(x.id));
  return {selected:leaves.length===1?leaves[0]:null,ambiguous:leaves.length>1};
 }
 function build(record,format,inline=null,prefix=''){
  if(prefix!==''&&prefix!=='../Attachments/')throw fail('Invalid asset folder.');
  C().validate(record);const d=record.artifact,id=d.identity;
  if(id.kind!==O().KIND||!['md','html'].includes(format))throw fail('Readable projection is conversation-only.');
  const chat=O().project(d),g=d.content.data,p=g.paths.find(x=>x.leaf===g.active);
  if(chat.current?.readOnly||g.activeEvidence!=='provider')throw fail('No committed visible path.');
  const byMessage=new Map(chat.messages.map((m,i)=>[m.id,p.items[i]]));
  // Reuse common normalized CSD display view, including admitted native/tool
  // text. Remove catalog/attachments/external media; do not acquire originals.
  const context={providerId:id.providerId,workspaceId:id.workspaceId,conversationId:id.artifactId,workspace:id.workspaceId,archive:true,metadataOnly:true,timeZone:'UTC',exportedAt:d.revision.providerUpdated||'1970-01-01T00:00:00Z'};
  const safeChat={...chat,resources:[],catalogResources:[],messages:chat.messages.map(m=>({...m,attachments:[],externalMedia:[]}))};
  const view=Core().markdownView(Core().compile(safeChat,context)).chat;
  const cells=[],lines=['# '+cleanTitle(chat.title),'',id.providerId+' · '+cleanTitle(id.workspaceId),''];
  const active=new Set(p.items.map(key)),unapplied=d.extensions.some(x=>x.type===A().LOCAL_REVISION&&x.version===1&&!active.has(key(x.data.base)));
  if(unapplied)lines.push('[Local revisions retained for other message versions.]','');
  const htmlMessages=[],links=new Map(),originals=new Map(chat.messages.map(m=>[m.id,m]));
  const safeLabel=v=>String(v).replace(/[^\p{L}\p{N} ._-]/gu,' ');
  for(const m of view.messages){
   if(m.legacyOmitted||m.selectionOnly)continue;
   const item=byMessage.get(m.id);if(!item)throw fail('Projection mapping unavailable.');
   const local=variants(d,item),role=m.role==='user'?'Prompt':m.role==='thinking'?'Thinking':'Response';
   const text=local.selected?local.selected.data.markdown:MathText().markdownMath(String(m.content||''));
   if(!inline&&format==='md'&&reserved.test(text))throw fail('Reserved markup in source; editable projection requires review.','READABLE_MARKER');
   const body=(inline&&format==='md'?text.replace(/<!--(?=\s*cae-readable:)/gi,'&lt;!--'):text).replace(/\r\n?/g,'\n');
   const notice=local.ambiguous?'[Unresolved local alternatives]':local.selected?'[Local revision]':'';
   lines.push('## '+role,'',...(notice?[notice,'']:[]));
   // The initial reversible format maps prompt/answer body text, not
   // generated headings, thinking/worklog structure or imported file links.
   if(!inline&&format==='md'&&m.role!=='thinking'&&!local.ambiguous){
    const token=A().digest([id,item.elementId,item.variantId]),start='<!-- cae-readable:begin '+token+' -->',end='<!-- cae-readable:end '+token+' -->';
    cells.push({token,base:{leaf:p.leaf,elementId:item.elementId,variantId:item.variantId},parent:local.selected?.id??null,body,start,end});
    lines.push(start,body,end,'');
   }else lines.push(body,'');
   if(inline){
    const refs=[...(inline.get(item.elementId)||[])],parts=[];
    for(const a of originals.get(m.id)?.attachments||[]){
     if(!refs.some(x=>a.resourceId?x.resourceId===a.resourceId:a.fileId&&x.providerFile===a.fileId))
      refs.push({label:a.name||'Attachment'});
    }
    for(const {file,label} of refs){
     const name=safeLabel(label);
     if(file&&!/^asset-[a-f0-9]{64}\.(png|jpg|webp|txt|bin)$/.test(file))throw fail('Invalid asset path.');
     lines.push(file?'- ['+name+']('+prefix+file+')':'- [Not archived] '+name,'');
     parts.push(file?'<p><a download href="'+prefix+file+'">'+name+'</a></p>':'<p>[Not archived] '+name+'</p>');
    }
    if(parts.length)links.set(m.id,parts.join(''));
   }
   htmlMessages.push({...m,attachments:[],content:[notice,body].filter(Boolean).join('\n\n'),textContent:[notice,body].filter(Boolean).join('\n\n'),structuredBlocks:[],visibleToolActivity:[],externalMedia:[]});
  }
  let text;
  if(format==='md')text=lines.join('\n');
  else {
   const doc=Core().compile({...safeChat,messages:htmlMessages,warnings:[...(safeChat.warnings||[]),...(unapplied?['Local revisions retained for other message versions.']:[])]},context).document;
   text=Core().renderPortable(doc,'html').text;
   if(links.size){
    const blocks=new Map(doc.messages.map(x=>[x.id,x.messageId]));
    text=text.replace(/<div id="([^"]+)" class="message-part">/g,(tag,k)=>{
     const message=blocks.get(k),part=links.get(message)||'';
     links.delete(message);return tag+part;
    });
    if(links.size)throw fail('Missing attachment position.');
   }
  }
  if(bytes(text)>A().MAX_LOCAL_TEXT)throw fail('Readable text exceeds budget.','READABLE_LIMIT');
  return {text,sha256:hash(text),cells,leaf:p.leaf};
 }
 function parts(text,cells){
  // Every original marker appears exactly once and in original order;
  // all other text outside editable cells is compared literally.
  const frames=[],bodies=[];let at=0;
  for(const c of cells){
   const start=c.start+'\n',end='\n'+c.end;
   const i=text.indexOf(start,at),j=i<0?-1:text.indexOf(end,i+start.length);
   if(i<0||j<0||text.indexOf(start,i+start.length)!==-1||text.indexOf(end,j+end.length)!==-1)return null;
   frames.push(text.slice(at,i+start.length));const m=text.slice(i+start.length,j);
   if(reserved.test(m))return null;bodies.push(m);at=j;
  }
  frames.push(text.slice(at));return {frames,bodies};
 }
 function importEdit(current,base,revision,edited,observedAt,view=build(base,'md')){
  const a=A(),d=current.artifact,b=base.artifact;
  C().validate(current);C().validate(base);
  if(!a.sameIdentity(d.identity,b.identity)||typeof revision!=='string'||typeof edited!=='string'||bytes(edited)>a.MAX_LOCAL_TEXT)throw fail('Imported text or base unavailable.');
  const observed=normalized(edited),original=parts(normalized(view.text),view.cells),actual=parts(observed,view.cells),fileSha256=hash(edited);
  const ext=[...d.extensions],ids=new Set(ext.map(x=>x.id));let count=0,ambiguous=false;const affected=[];
  const add=(type,data)=>{const x=a.localRevision(d.identity,type,data);if(!ids.has(x.id)){ext.push(x);ids.add(x.id);count++;}return x.id;};
  if(!actual||!original||!same(original.frames,actual.frames)){
   ambiguous=true;add(a.LOCAL_DOCUMENT,{base:{revision,leaf:view.leaf},fileSha256,observedAt,markdown:edited,reason:'ambiguous_structure'});
  }else{
   for(const [i,c] of view.cells.entries())if(actual.bodies[i]!==original.bodies[i]){
    const id=add(a.LOCAL_REVISION,{base:{revision,...c.base},parent:c.parent,priorTextSha256:hash(original.bodies[i]),markdown:actual.bodies[i],fileSha256,observedAt});
    affected.push({base:c.base,id});
   }
  }
  const record=count?C().encode(a.make({...d,extensions:ext,providerUpdated:d.revision.providerUpdated})):current;
  // If the authoritative provider variant changed, or there is a competing
  // local branch, keep the actual edited file as evidence; do not rebase.
  const g=record.artifact.content.data,p=g.paths.find(x=>x.leaf===g.active);
  for(const x of affected)if(!p.items.some(y=>key(y)===key(x.base))||variants(record.artifact,x.base).selected?.id!==x.id)ambiguous=true;
  return {record,count,ambiguous,affected};
 }
 function metadataIdentity(i,key,format){return {...i,kind:TYPE,artifactId:A().digest([i,key,format])};}
 function receiptRecord(id,data){return C().encode(A().make({identity:id,content:{type:TYPE,version:1,data},coverage:Object.fromEntries(A().dimensions.map(k=>[k,null]))}));}
 function validateReceipt(row,identity,target,format){
  const r=row.record.artifact.content,d=r.data;
  const valid=v=>v===null||v&&hex(v.revision)&&hex(v.sha256)&&
   (v.snapshot===undefined&&v.normalizedSha256===undefined||v.snapshot&&hex(v.snapshot.id)&&hex(v.snapshot.revision)&&hex(v.normalizedSha256));
  if(r.type!==TYPE||r.version!==1||d.rules!==RULES||!same(d.identity,identity)||d.target!==target||d.format!==format||!valid(d.base)||!valid(d.pending)||d.pending&&d.pending.expected!==null&&!/^[a-f0-9]{64}$/.test(d.pending.expected||''))throw fail('Projection receipt mismatch.');
  return d;
 }
 // Caller serializes reconciliation per verified target. Output port owns
 // conditional checked replacement, not arbitrary renderer-selected paths.
 async function reconcile(port,identity,output,format,{protectEdits=false,expectedRevision=null,check=()=>{},now=()=>new Date().toISOString()}={}){
  const a=A();a.identity(identity);if(identity.kind!==O().KIND||!['md','html'].includes(format)||typeof output.key!=='string'||!output.key)throw fail('Invalid projection request.');
  const id=metadataIdentity(identity,output.key,format),current=()=>port.read(identity);
  const locallyVerified=async s=>s.state==='verified'&&!(await port.resolve(s.record)).gaps.some(x=>x.localIntegrity===true);
  await check();let source=await current();if(source.state!=='verified')return {state:'canonical_unverified'};
  if(expectedRevision&&source.revision!==expectedRevision)return {state:'canonical_changed'};
  if(!await locallyVerified(source))return {state:'local_integrity_unverified'};
  let row=await port.read(id);
  if(row.state==='corrupt')return {state:'receipt_unverified'};
  let receipt=row.state==='verified'?validateReceipt(row,identity,output.key,format):{rules:RULES,identity,target:output.key,format,base:null,pending:null};
  async function save(d){
   await check();const result=await port.publish(receiptRecord(id,d),{expectedRevision:row.revision,check});
   if(!['saved','skipped'].includes(result.status))throw fail('Projection receipt changed.',result.code);
   row=await port.read(id);if(row.state!=='verified'||row.revision!==result.revision||!same(row.record.artifact.content.data,d))throw fail('Projection receipt readback failed.');
   receipt=d;
  }
  // Store exact text + edit map in a content-addressed canonical artifact,
  // independent of future renderer changes. No metadata in the readable root.
  const snapshotId=d=>({...identity,kind:SNAPSHOT,artifactId:a.digest(d)});
  function snapshotData(view,revision,text=view.text){
   return {rules:RULES,identity,target:output.key,format,revision,leaf:view.leaf,text,
    sha256:hash(text),normalizedSha256:hash(normalized(text)),
    cells:view.cells.map(({token,base,parent,start,end})=>({token,base,parent,start,end}))};
  }
  function validateSnapshot(d,s,b){
   if(!d||d.rules!==RULES||!same(d.identity,identity)||d.target!==output.key||d.format!==format||
      d.revision!==b.revision||d.sha256!==b.sha256||d.normalizedSha256!==b.normalizedSha256||
      typeof d.text!=='string'||bytes(d.text)>a.MAX_LOCAL_TEXT||hash(d.text)!==d.sha256||hash(normalized(d.text))!==d.normalizedSha256||
      !Array.isArray(d.cells)||format==='html'&&d.cells.length)throw fail('Projection snapshot mismatch.');
   const artifact=s.record.artifact,graph=artifact.content.data,path=graph.paths.find(p=>p.leaf===d.leaf);
   if(!path||graph.active!==d.leaf)throw fail('Snapshot path mismatch.');
   const seen=new Set();
   for(const cell of d.cells){
    const item=path.items.find(x=>key(x)===key(cell.base)),local=item&&variants(artifact,item);
    const token=item&&a.digest([identity,item.elementId,item.variantId]);
    if(!item||cell.base.leaf!==d.leaf||!token||seen.has(token)||cell.token!==token||
       cell.start!=='<!-- cae-readable:begin '+token+' -->'||cell.end!=='<!-- cae-readable:end '+token+' -->'||
       local.ambiguous||cell.parent!==(local.selected?.id??null))throw fail('Snapshot cell mismatch.');
    seen.add(token);
   }
   if(!parts(normalized(d.text),d.cells))throw fail('Snapshot frame mismatch.');
   return {text:d.text,sha256:d.sha256,cells:d.cells,leaf:d.leaf};
  }
  async function retain(view,s,text=view.text){
   const data=snapshotData(view,s.revision,text),sid=snapshotId(data);
   const proof={revision:s.revision,sha256:data.sha256,normalizedSha256:data.normalizedSha256};
   validateSnapshot(data,s,proof);
   let stored=await port.read(sid);
   if(stored.state==='missing'){
    const record=C().encode(a.make({identity:sid,content:{type:SNAPSHOT,version:1,data},coverage:Object.fromEntries(a.dimensions.map(k=>[k,null]))}));
    await check();const result=await port.publish(record,{expectedRevision:null,check});
    if(!['saved','skipped'].includes(result.status))throw fail('Projection snapshot publication failed.',result.code);
    stored=await port.read(sid,result.revision);
   }
   if(stored.state!=='verified'||stored.record.artifact.content.type!==SNAPSHOT||stored.record.artifact.content.version!==1||
      !same(stored.record.artifact.content.data,data))throw fail('Projection snapshot readback failed.');
   return {...proof,snapshot:{id:sid.artifactId,revision:stored.revision}};
  }
  async function verifiedView(b){
   const s=await port.read(identity,b.revision);if(!await locallyVerified(s))throw fail('Historical projection base unavailable or local lineage unverified.');
   if(b.snapshot){
    const si={...identity,kind:SNAPSHOT,artifactId:b.snapshot.id},row=await port.read(si,b.snapshot.revision),content=row.record?.artifact.content;
    if(row.state!=='verified'||content.type!==SNAPSHOT||content.version!==1||snapshotId(content.data).artifactId!==b.snapshot.id)throw fail('Historical projection snapshot unavailable.');
    return {source:s,view:validateSnapshot(content.data,s,b)};
   }
   // Compatibility with old development receipts: never infer a base if
   // the old renderer cannot reconstruct its exact known bytes.
   const view=build(s.record,format);if(view.sha256!==b.sha256)throw fail('Historical renderer or baseline digest mismatch.');
   return {source:s,view};
  }
  // Busy is a deferred write, not a changed output. Keep the pending receipt.
  async function deliver(expected,text,guard){
   try{return await output.replace(expected,text,guard)?null:{state:'output_changed'};}
   catch(e){if(e?.code==='VAULT_BUSY')return {state:'busy',code:'VAULT_BUSY'};throw e;}
  }
  let physical=await output.read(),physicalHash=hash(physical);
  if(physical!==null&&bytes(physical)>a.MAX_LOCAL_TEXT)return {state:'output_limit'};
  if(receipt.pending){
   const next=receipt.pending;
   const v=await verifiedView(next);
   if(physicalHash!==next.sha256){
    // No ownership inference after a third-party edit during interrupted
    // delivery. Preserve file, leave pending receipt, report.
    if(physicalHash!==next.expected)return {state:'output_changed_during_pending'};
    await check();if((await current()).revision!==source.revision)return {state:'canonical_changed'};
    const blocked=await deliver(physicalHash,v.view.text,async()=>{await check();if((await current()).revision!==source.revision)throw fail('Canonical revision changed.','REVISION_CHANGED');});if(blocked)return blocked;
    physical=await output.read();physicalHash=hash(physical);
    if(physicalHash!==next.sha256)return {state:'output_readback_failed'};
   }
   const {expected,...base}=next;await save({...receipt,base,pending:null});
  }
  if(!receipt.base&&physical!==null)return {state:'unmanaged_output'};
  if(protectEdits&&receipt.base&&physical!==null&&physicalHash!==receipt.base.sha256)return {state:'local_review',imported:0};
  let imported=0;
  // Validate the previous baseline even when the physical hash matches:
  // missing snapshot evidence is not authorization to rewrite the output.
  if(receipt.base){
   const baseline=await verifiedView(receipt.base);
   if(format==='md'&&physical!==null&&physicalHash!==receipt.base.sha256&&normalized(physical)===normalized(baseline.view.text)){
    // Preserve exact EOL-only changes before a later renderer/remote rewrite.
    const retained=await retain(baseline.view,baseline.source,physical);
    await save({...receipt,base:retained});
   }else if(!receipt.base.snapshot){
    await save({...receipt,base:await retain(baseline.view,baseline.source)});
   }
  }
  if(receipt.base&&physical!==null&&physicalHash!==receipt.base.sha256&&format==='md'){
   const baseline=await verifiedView(receipt.base);
   const edit=importEdit(source.record,baseline.source.record,baseline.source.revision,physical,now(),baseline.view);
   if(edit.count){
    const result=await port.publish(edit.record,{expectedRevision:source.revision,check});
    if(result.status!=='saved')return {state:'import_conflict',code:result.code};
    source=await current();if(source.state!=='verified'||source.revision!==result.revision||source.record.integrity.recordSha256!==edit.record.integrity.recordSha256)return {state:'import_readback_failed'};
    imported=edit.count;
   }
   if(edit.ambiguous)return {state:'local_review',imported};
  }
  // HTML is managed/read-only; mismatch regenerates, never imports.
  const view=build(source.record,format);
  await check();const latest=await current();if(latest.state!=='verified'||latest.revision!==source.revision)return {state:'canonical_changed',imported};
  const equivalent=format==='md'&&physical!==null&&normalized(physical)===normalized(view.text);
  const next=await retain(view,source,equivalent?physical:view.text);
  if(physicalHash!==next.sha256){
   await save({...receipt,pending:{...next,expected:physicalHash}});
   await check();if((await current()).revision!==source.revision)return {state:'canonical_changed',imported};
   const blocked=await deliver(physicalHash,view.text,async()=>{await check();if((await current()).revision!==source.revision)throw fail('Canonical revision changed.','REVISION_CHANGED');});if(blocked)return {...blocked,imported};
   physicalHash=hash(await output.read());if(physicalHash!==view.sha256)return {state:'output_readback_failed',imported};
  }
  if(!same(receipt.base,next)||receipt.pending)await save({...receipt,base:next,pending:null});
  return {state:'verified',imported,revision:source.revision,sha256:physicalHash,projectionSha256:view.sha256};
 }
 const api=Object.freeze({TYPE,SNAPSHOT,RULES,build,importEdit,reconcile,metadataIdentity});root.CAEReadableVault=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
