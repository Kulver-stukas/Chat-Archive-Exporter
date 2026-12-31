(function(root){
'use strict';
const {requireOK:ok}=root.CAERebuildProcess,A=root.CAEArtifactObservation;
const cmp=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
const safe=r=>!r.trash&&!r.backup&&!r.restored;
function compare(workspace,list,files){
 const seen=new Set(),old=new Map(),localFiles=new Map();
 for(const row of workspace.rows){
  if(row.group==='chats')old.set(row.key,row);
  if(row.group==='sources'&&row.fileId){
   if(!localFiles.has(row.fileId))localFiles.set(row.fileId,[]);
   localFiles.get(row.fileId).push(row);
  }
 }
 const candidates=[];
 for(const r of list.items){
  ok(typeof r.id==='string'&&/^[a-zA-Z0-9-]{10,100}$/.test(r.id)&&!seen.has(r.id),'AMBIGUOUS');seen.add(r.id);
  const prev=old.get(r.id);
  if(prev&&!safe(prev))continue;
  candidates.push({id:r.id,title:String(r.title||''),updated:r.updated??null,projectId:r.projectId??null,
   archived:r.archived??null,existing:!!prev,local:prev?.status||null});
 }
 const originals=[];
 for(const x of files.values()){
  const prev=localFiles.get(x.row.file)||[];
  if(x.reason||prev.some(r=>!safe(r)))continue;
  originals.push({id:x.key,name:x.row.name,existing:prev.length>0,size:x.route.size,cap:x.route.cap,signature:x.signature});
 }
 return {chats:candidates.sort(cmp),originals:originals.sort(cmp),complete:list.inventory_complete===true||list.complete===true,
  missing:[...old.keys()].filter(id=>!seen.has(id)).length,blocked:seen.size-candidates.length,coverage:list.coverage||null};
}
function plan(view,selected){
 const allowed=new Set(view.compare.chats.map(x=>'chat/'+x.id));
 if(view.catalog)allowed.add('catalog');
 if(view.config)allowed.add('config');
 if(selected.includes('catalog'))for(const x of view.compare.originals)allowed.add('file/'+x.id);
 ok(selected.length&&selected.length<=10000&&new Set(selected).size===selected.length&&selected.every(k=>allowed.has(k)),'SELECTION');
 const operations=selected.slice().sort((a,b)=>a===b?0:a==='catalog'?-1:b==='catalog'?1:a<b?-1:1);
 ok(new TextEncoder().encode(JSON.stringify(operations)).length<=2*1024*1024,'SELECTION');
 const snapshot={version:1,roots:view.roots,scope:view.scope,source:A.digest(view.workspace),compare:view.compare,
  catalog:view.catalog?A.digest(view.catalog):null,config:view.config?A.digest(view.config):null,
  operations,policy:'manual-explicit-only',scopeMode:'observed_graph'};
 return {fingerprint:A.digest(snapshot),operations,revision:view.revision};
}
function reconcile(view,proofs,deferred=new Map()){
 const byId=new Map(view.compare.chats.map(x=>[x.id,x]));
 const retry=[...deferred].map(([op,reason])=>{
  const id=op.slice(5);return {id,title:byId.get(id)?.title||'',reason};
 });
 const files=new Map(),blobs=new Map();
 for(const [op,p] of proofs)if(op.startsWith('file/')){
  const x=view.files.get(op.slice(5)),key=x.row.file;
  if(!files.has(key))files.set(key,[]);
  files.get(key).push({x,p});blobs.set(p.sha,p.bytes);
 }
 const counts={verified:0,partial:0,legacy_only:0,excluded:0,conflict:0,failed:0,unknown:0};
 const positions=[];
 const add=(path,status)=>{counts[status]++;positions.push({path,status})};
 const candidates=new Set(view.compare.chats.map(x=>x.id));
 for(const r of view.workspace.rows){
  let status='unknown';
  if(!safe(r))status='legacy_only';
  else if(r.group==='chats'){
   const p=proofs.get('chat/'+r.key);
   // A live graph cannot certify prior Markdown or a local version.
   status=deferred.has('chat/'+r.key)?'failed':p?'partial':candidates.has(r.key)?'excluded':view.compare.complete?'legacy_only':'unknown';
  }else if(r.group==='sources'&&r.fileId){
   const matches=(files.get(r.fileId)||[]).filter(({x})=>!r.project||x.refs.some(y=>y.project===r.project&&y.file===r.fileId));
   if(matches.length>1)status='conflict';
   else if(matches.length)status=r.status==='verified'&&matches[0].p.sha===r.actual?'verified':'partial';
  }else if(r.group==='metadata'&&proofs.has('config'))status='unknown';
  add(r.path,status);
 }
 for(const path of view.workspace.outside)add(path,'legacy_only');
 return {counts,positions,retry,records:proofs.size,uniqueBytes:[...blobs.values()].reduce((a,b)=>a+b,0),links:[...proofs.keys()].filter(x=>x.startsWith('file/')).length,
  graphs:[...proofs.values()].filter(x=>x.graph===true).length,partialGraphs:[...proofs.values()].filter(x=>x.graph===false).length};
}
root.CAERebuildPlan={compare,plan,reconcile};
})(globalThis);
