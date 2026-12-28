/* Scoped, additive resource discovery. Provider adapters own all retrieval. */
(function(root){'use strict';
 const MAX_ITEMS=10000,MAX_BYTES=8*1024*1024,scalar=(x,n=300)=>typeof x==='string'&&x.length>0&&x.length<=n&&!/[\x00-\x1f\x7f]/.test(x),id=x=>scalar(x,200)&&/^[A-Za-z0-9:_-]+$/.test(x),num=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 const representations=new Set(['original','observed_output','extracted_text','metadata_only']);
 function clean(row){if(!id(row?.id)||!scalar(row?.kind,80)||!scalar(row?.name)||!representations.has(row.representation))return null;
  const placements=(Array.isArray(row.placements)?row.placements:[]).filter(x=>x&&[x.chatId,x.messageId,x.projectId].some(id)).map(x=>({chatId:id(x.chatId)?x.chatId:null,messageId:id(x.messageId)?x.messageId:null,projectId:id(x.projectId)?x.projectId:null}));
  const scope={};
  for(const [key,alias] of [['providerId','provider'],['accountId','account_id'],['workspaceId','workspace_id'],['organizationId','organization_id']]){
   const value=row[key]??row[alias];
   if(value==null)continue;
   if(!scalar(value)||row[key]!=null&&row[alias]!=null&&row[key]!==row[alias])throw Error('Invalid resource scope.');
   scope[key]=value;
  }
  return {...scope,...(row.representation==='observed_output'?{leaf:row.leaf}:{}),id:row.id,kind:row.kind,name:row.name,representation:row.representation,identityConflict:row.identityConflict===true,requestable:row.identityConflict!==true&&row.requestable===true&&row.representation!=='metadata_only',fileId:id(row.fileId)?row.fileId:null,projectId:id(row.projectId)?row.projectId:null,project:scalar(row.project)?row.project:null,origin:['uploaded','generated','unknown'].includes(row.origin)?row.origin:'unknown',size:num(row.size),contentLength:num(row.contentLength),estimatedTokens:num(row.estimatedTokens),mime:scalar(row.mime,120)?row.mime:null,created:scalar(row.created,80)?row.created:null,updated:scalar(row.updated,80)?row.updated:null,placements:[...new Map(placements.map(x=>[JSON.stringify(x),x])).values()].slice(0,200),...(num(row.componentCount)!==null?{componentCount:row.componentCount}:{}),...(Array.isArray(row.components)?{components:row.components.filter(x=>scalar(x?.path,500)).slice(0,1000).map(x=>({path:x.path,size:num(x.size),mime:scalar(x.mime,120)?x.mime:null}))}:{})};}
 function merge(...lists){const map=new Map();let scope;for(const list of lists)for(const value of list||[]){const r=clean(value);if(!r)continue;
 const current=JSON.stringify([r.providerId,r.accountId,r.workspaceId,r.organizationId]);
 if(scope!==undefined&&scope!==current)throw Object.assign(Error('Mixed resource scopes.'),{code:'WORKSPACE_CHANGED'});
 scope=current;const old=map.get(r.id);if(old){const placements=[...new Map([...old.placements,...r.placements].map(x=>[JSON.stringify(x),x])).values()];const conflict=r.representation==="observed_output"&&(old.leaf!==r.leaf||old.updated!==r.updated)||old.identityConflict||r.identityConflict||old.representation!==r.representation&&old.representation!=='metadata_only'&&r.representation!=='metadata_only'||old.fileId&&r.fileId&&old.fileId!==r.fileId||old.size!==null&&r.size!==null&&old.size!==r.size||old.mime&&r.mime&&old.mime!==r.mime;const better=r.representation==='metadata_only'&&old.representation!=='metadata_only'?old:r,other=better===old?r:old;
 // A weaker observation of the same stable identity may add placements or
 // missing metadata, but must not erase the stronger representation's facts.
 // Distinct IDs (including Wiggle paths vs provider file IDs) never merge here.
 map.set(r.id,{...other,...better,fileId:better.fileId||other.fileId,projectId:better.projectId||other.projectId,project:better.projectId?better.project:(other.project||better.project),origin:better.origin==='unknown'?other.origin:better.origin,size:better.size??other.size,mime:better.mime||other.mime,contentLength:better.contentLength??other.contentLength,estimatedTokens:better.estimatedTokens??other.estimatedTokens,created:better.created||other.created,updated:r.updated||old.updated,placements:placements.slice(0,200),identityConflict:!!conflict,requestable:!conflict&&(old.requestable||r.requestable)});}else if(map.size<MAX_ITEMS)map.set(r.id,r);else throw Error('Resource catalog bound exceeded.');}return [...map.values()];}
 function mergeScoped(providerId,accountId,...lists){
  if(!scalar(providerId)||!scalar(accountId))throw Error('Missing parent scope.');
  return merge(...lists.map(list=>list.map(row=>{
   checkScope(providerId,accountId,row);
   return {...row,providerId,accountId};
  })));
 }
 // Scope is supplied by the verified parent. Older indexed rows may omit it.
 function checkScope(provider,account,row){
  for(const [expected,...keys] of [[provider,'providerId','provider_id','provider'],[account,'accountId','account_id']])
   for(const key of keys)if(row?.[key]!=null&&row[key]!==expected)
    throw Object.assign(Error('Resource parent scope changed.'),{code:'WORKSPACE_CHANGED'});
 }
 function selected(provider,account,rows){
  for(const row of rows){
   checkScope(provider,account,row);
   if(!clean(row)?.requestable)throw Error('Invalid resource selection.');
  }
  const items=merge(rows);
  if(!items.length||items.some(r=>!r.requestable))throw Error('Invalid resource selection.');
  return items;
 }
 // A placement or equal name is not a receipt. Only the local list can
 // contribute availability, and a conflicted identity cannot inherit it.
 function inventory(provider,account,local,remote,current,registered){
  const states=new Map(local.map(r=>[r.id,r.archiveStatus]));
  return mergeScoped(provider,account,local,remote,current).map(r=>({...r,
   archiveStatus:r.identityConflict?'unverified':states.get(r.id)||(registered?'not_saved':'N/A')}));
 }
 function sameTransfer(a,b){
  return !!b?.requestable&&!b.identityConflict&&
   ['id','representation','fileId','size','mime','projectId','name','updated','leaf']
    .every(k=>a[k]===b[k]);
 }
 function payload(request,d,limit){
  const invalid=()=>{throw Object.assign(Error('Invalid resource payload.'),{code:'INVALID_RESPONSE'});};
  if(!request.requestable||request.identityConflict||!['original','extracted_text','observed_output'].includes(request.representation)||
    d?.id!==request.id||d.representation!==request.representation||!Number.isSafeInteger(d.bytes)||
    d.bytes<0||d.bytes>limit||typeof d.base64!=='string'||d.base64.length>Math.ceil(limit/3)*4||
    ['original','observed_output'].includes(request.representation)&&(d.bytes!==request.size||d.mime!==request.mime))invalid();
  let raw;try{raw=atob(d.base64);}catch{invalid();}
  if(raw.length!==d.bytes)invalid();
  return Uint8Array.from(raw,x=>x.charCodeAt(0));
 }
 function packet(provider,items,coverage={}){const v={schema:'cae.resource-catalog.v1',provider,complete:false,coverage,items:merge(items)};if(new TextEncoder().encode(JSON.stringify(v)).length>MAX_BYTES)throw Error('Resource catalog byte bound exceeded.');return v;}
 // Metadata snapshot for v3. No raw API envelope, URLs, chat contents,
 // transient retrieval tickets or binary availability assertions.
 function snapshot(profile,account,result){
  const provider=profile.descriptor.id;
  const reject=()=>{throw Error('Invalid or ambiguous inventory. No snapshot saved.');};
  function scope(row){
   if(!row||typeof row!=='object'||Array.isArray(row))reject();
   checkScope(provider,account,row);
   for(const k of ['workspace_id','workspaceId'])if(row[k]!=null&&row[k]!==account)reject();
   for(const k of ['organization_id','organizationId'])if(row[k]!=null&&row[k]!==account.split('_').at(-1))reject();
  }
  scope(result);if(result.active_scope)scope(result.active_scope);
  if(!Array.isArray(result.items)||result.items.length>MAX_ITEMS)reject();
  const projection=profile.projectCatalog(result,account,scope);
  const text=(x,n=512)=>x==null||x===''?null:scalar(x,n)?x:reject();
  const key=x=>text(x)&&/^[a-zA-Z0-9_.:-]+$/.test(x)?x:reject();
  const ref=x=>x==null?null:key(x);
  const date=x=>typeof x==='number'&&Number.isFinite(x)?x:text(x,80);
  const size=x=>x==null?null:num(x)??reject();
  const canonical=root.CAEArtifactObservation.canonical;
  const sorted=(list,identify=canonical)=>{
   if(list.length>MAX_ITEMS)reject();
   const rows=new Map();
   for(const row of list){
    const k=identify(row);
    if(rows.has(k)&&canonical(rows.get(k))!==canonical(row))reject();
    rows.set(k,row);
   }
   return [...rows.keys()].sort().map(k=>rows.get(k));
  };
  const meta=r=>({file:ref(r.file),name:text(r.name),kind:text(r.kind),size:size(r.size),mime:text(r.mime,160),created:date(r.created)});
  const location=r=>({id:key(r.id),parent:ref(r.parent)});
  const records=sorted(projection.records.map(r=>({
   id:key(r.id),...meta(r),blocked:r.blocked===true,conflict:r.conflict===true,updated:date(r.updated),origin:['uploaded','generated'].includes(r.origin)?r.origin:'unknown',
   representation:representations.has(r.representation)?r.representation:reject(),
   locations:sorted(r.locations.map(location)),gallery:sorted(r.gallery.map(key))
  })),r=>r.id);
  const ids=new Set(records.map(r=>r.id));
  const sources=sorted(projection.sources.map(r=>{
   if(!ids.has(r.record)||!(r.source||r.library||r.file))reject();
   return {...meta(r),record:r.record,project:key(r.project),projectName:text(r.projectName),source:ref(r.source),library:ref(r.library)};
  }),r=>canonical([r.project,r.source||r.library||r.file,r.kind]));
  const folders=sorted(projection.folders.map(r=>({...location(r),name:text(r.name)})),r=>r.id);
  const coverage=projection.coverage;
  const complete=coverage.library==='complete'&&coverage.projects==='complete'&&coverage.classification==='complete'&&!coverage.conflicts;
  // A partial empty response cannot establish that a workspace has no files.
  if(!complete&&!records.length&&!folders.length)throw Error('Incomplete empty inventory. Previous snapshot retained.');
  const data={records,sources,folders,coverage,complete};
  if(new TextEncoder().encode(JSON.stringify(data)).length>MAX_BYTES)reject();
  return data;
 }
 root.CAEResourceCatalog={snapshot,clean,merge,mergeScoped,checkScope,selected,inventory,sameTransfer,payload,packet,MAX_ITEMS,MAX_BYTES};if(typeof module!=='undefined')module.exports=root.CAEResourceCatalog;
})(globalThis);
