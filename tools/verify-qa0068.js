#!/usr/bin/env node
'use strict';
// Isolated QA roots only. Output contains counts and fixture letters, no locators.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const V=require('./vault-v3-file-backend'),A=require('../contracts/artifact-observation');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const check=ok=>{if(!ok)throw Error('unverified');};
try{
 const [dir,fixtures=path.join(__dirname,'../fixtures')]=process.argv.slice(2);
 check(process.argv.length<=4);
 const labels=new Map();
 for(const k of ['A','B','C']){
  const b=fs.readFileSync(path.join(fixtures,k,'sample.png'));
  check(sha(b)===({"A": "e252b720e8cbe71d0f8010f4d3e0af0ccab47089b62b29eea04e3f68dbcc00c1", "B": "05437661a031f22cc8b9febceda471c33b5f7ac226bf30e048fd2237df77f40a", "C": "9a6cb7526788a4cd931533405afa7b01c1650d3a467b0526983aa37b98c673e7"})[k]);
  labels.set(sha(b),k);
 }
 const io=V.opened(dir),rows=io.enumerate();
 check(sha(fs.readFileSync(path.join(fixtures,'A-copy','copy.png')))===sha(fs.readFileSync(path.join(fixtures,'A','sample.png'))));
 const result={trashItems:0,trashChats:0,trashFiles:0,trashGenerations:0,configurations:0,sections:0,catalogs:0,generations:0,records:0,sources:0,aliases:0,A_library:0,C_projectOnly:0,B_all:0,chatPaths:0,chatGenerations:0,T1:0,T2:0,sourceOnly:0,blobs:0,current:0,prior:0,A:0,B:0,C:0,unlinked:0,unknown:0,other:0,uncommitted:0};
 const binaries=new Set(),used=new Set(),members=new Set(),heads=new Map();
 const catalog='cae.inventory.resources',binary='cae.storage.binary';
 const open=(i,r)=>{
  const t=io.read(i,r);
  check(t?.receipt&&t.revision===r&&A.sameIdentity(t.record.artifact.identity,i));
  return t.record.artifact;
 };
 for(const r of rows){
  check(r.state==='verified');result.uncommitted+=r.uncommittedPayloads;
  if(r.identity.kind!==catalog)continue;
  const record=open(r.identity,r.revision),data=record.content.data;
  check(record.content.type===catalog&&record.coverage.originals===false);
  heads.set(A.digest(r.identity),r.revision);
  result.catalogs++;result.generations+=r.generations;result.records+=data.records.length;
  result.sources+=data.sources.length;
  const files=new Set(data.sources.map(s=>s.record));
  for(const x of data.records)if(files.has(x.id)){
   if(x.locations.length||x.gallery.length)result.aliases++;else result.sourceOnly++;
  }
 }
 check(heads.size===1);
 const scope=rows.find(r=>r.identity.kind===catalog).identity;
 check(['chatgpt','claude'].includes(scope.providerId)); result.provider=scope.providerId;
 check(rows.every(r=>['providerId','workspaceId','namespace'].every(k=>r.identity[k]===scope[k])));
 for(const r of rows){
  if(r.identity.kind===catalog)continue;
  const a=open(r.identity,r.revision),d=a.content.data;
  if(r.identity.kind==='cae.configuration'){
   check(++result.configurations===1&&r.identity.artifactId==='saved-workspace'&&a.content.type===r.identity.kind&&a.content.version===1);
   check(a.metadata.coverage==='partial'&&a.metadata.source==='provider'&&Array.isArray(d.sections)&&d.sections.length);
   check(d.sections.every(x=>/^(account|workspace|schedules|project:.+)$/.test(x.key)&&typeof x.title==='string'&&typeof x.body==='string'));
   result.sections=d.sections.length;continue;
  }
  if(r.identity.kind==='cae.local.trash'){
   check(!result.trashGenerations&&r.identity.artifactId==='workspace-trash'&&a.content.type===r.identity.kind&&a.content.version===1);
   check(a.metadata.source==='local'&&Array.isArray(d.items)&&d.items.length<=10000&&new Set(d.items.map(x=>x.key)).size===d.items.length);
   result.trashGenerations=r.generations;result.trashItems=d.items.length;
   for(const item of d.items){
    check(['chat','file'].includes(item.kind)&&/^[a-f0-9]{64}$/.test(item.revision));
    const chat=item.kind==='chat',id={...scope,kind:chat?'cae.conversation':'cae.inventory.original',artifactId:item.artifactId};
    const source=open(id,item.revision);
    if(chat){check(item.key===A.digest(['chat',id]));result.trashChats++;}
    else{
     const member=source.relations.find(x=>x.id==='member');
     check(A.digest(member)===item.artifactId&&item.key===A.digest(['catalog',member.data.key]));
     result.trashFiles++;
    }
   }
   continue;
  }
  if(r.identity.kind==='cae.conversation'){
   result.chatPaths++;result.chatGenerations+=r.generations;
   const graph=a.content.data,active=graph.paths.find(x=>x.leaf===graph.active);
   check(active);
   const tags=new Set();
   for(const x of active.items){
    const msg=a.elements.find(t=>t.id===x.elementId).data.variants.find(v=>v.id===x.variantId).value;
    if(msg.role==='user')for(const hit of JSON.stringify(msg).matchAll(/CAE66-(T[12])(?![0-9A-Z])/g))tags.add(hit[1]);
   }
   for(const tag of tags)result[tag]++;
   continue;
  }
  if(r.identity.kind===binary){
   const bytes=Buffer.from(d.base64,'base64');
   check(a.content.type===binary&&bytes.length===d.bytes&&d.sha256===sha(bytes)&&d.sha256===r.identity.artifactId);
   check(!binaries.has(d.sha256));binaries.add(d.sha256);result.blobs++;continue;
  }
  if(r.identity.kind!=='cae.inventory.original'){result.other++;continue;}
  const m=a.relations.find(x=>x.id==='member'),b=a.relations.find(x=>x.id==='blob');
  check(a.content.type===r.identity.kind&&a.relations.length===2&&m.type==='cae.inventory.member'&&b.type==='cae.attachment.blob');
  for(const x of [m,b]){
   check(x.ownership==='provider'&&x.target.kind==='artifact'&&x.target.revisionId&&x.target.elementId===null);
   check(['providerId','workspaceId','namespace'].every(k=>x.target.identity[k]===a.identity[k]));
  }
  check(m.target.identity.kind===catalog&&b.target.identity.kind===binary&&b.data.sha256===d.sha256);
  check(b.target.identity.artifactId===d.sha256&&A.digest(m)===r.identity.artifactId);
  const inv=open(m.target.identity,m.target.revisionId).content.data;
  const chosen=inv.records.filter(x=>A.digest([x.id,x.file])===m.data.key);
  check(chosen.length===1);
  const x=chosen[0],refs=inv.sources.filter(s=>s.record===x.id);
  check(!x.blocked&&!x.conflict&&A.digest([x,refs])===m.data.signature);
  check([x,...refs].every(y=>y.size===null||y.size===d.bytes));
  const one=A.digest([m.target,m.data.key]);check(!members.has(one));members.add(one);
  const v=open(b.target.identity,b.target.revisionId).content.data,bytes=Buffer.from(v.base64,'base64');
  check(sha(bytes)===d.sha256&&v.sha256===d.sha256&&v.bytes===d.bytes&&bytes.length===d.bytes);
  used.add(d.sha256);
  const h=heads.get(A.digest(m.target.identity));check(h);
  if(!labels.has(d.sha256))result.unknown++;
  if(labels.get(d.sha256)==='B')result.B_all++;
  if(m.target.revisionId!==h){result.prior++;continue;}
  const lib=x.locations.length||x.gallery.length;
  if(labels.get(d.sha256)==='A'&&lib)result.A_library++;
  if(labels.get(d.sha256)==='C'&&!lib&&refs.length)result.C_projectOnly++;
  result.current++;if(labels.has(d.sha256))result[labels.get(d.sha256)]++;
 }
 check([...used].every(k=>binaries.has(k)));
 result.unlinked=[...binaries].filter(k=>!used.has(k)).length;
 console.log(JSON.stringify(result));
 if(result.B_all||result.other||result.unlinked||result.uncommitted||result.unknown)process.exitCode=2;
}catch{
 console.error('CHECK_FAILED: inspect the isolated copy and fixture set locally.');
 process.exitCode=1;
}
