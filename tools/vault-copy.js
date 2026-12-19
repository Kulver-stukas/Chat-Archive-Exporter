#!/usr/bin/env node
'use strict';
// Offline only. A quiescent V2 copy is input, never an active write target.
// Legacy Markdown is evidence of a file, not an observed dialogue graph.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),z=require('node:zlib');
const V=require('./vault-v3-file-backend'),A=require('../contracts/artifact-observation'),C=require('../lib/csd-artifact'),S=require('../lib/archive-storage-port');
const L=require('../contracts/vault-layout');
require('../providers/chatgpt/storage-profile');require('../providers/claude/storage-profile');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function ensure(x){if(!x)throw Error('Copy evidence invalid or changed. No activation.');}
function roots(source,dest){
 const a=fs.realpathSync(source),b=fs.realpathSync(dest);
 ensure(a!==b&&![path.relative(a,b),path.relative(b,a)].some(r=>!path.isAbsolute(r)&&r.split(path.sep)[0]!=='..'));
 return [a,b];
}
function checked(base,rel,limit=16*1024*1024){
 const parts=rel.split('/');let f=base;
 for(const part of parts){
  ensure(part&&!/[\\:\x00-\x1f]/.test(part)&&part!=='.'&&part!=='..'&&!/[. ]$/.test(part));
  f=path.join(f,part);ensure(!fs.lstatSync(f).isSymbolicLink());
 }
 const st=fs.lstatSync(f);ensure(st.isFile()&&st.size<=limit);
 const b=fs.readFileSync(f);ensure(st.size===b.length);return b;
}
function plan(base,providerId,workspaceId){
 const profile=providerId==='chatgpt'?globalThis.ChatArchiveStorageProfile:globalThis.CAEProviderStorageProfiles[providerId]?.profile;
 ensure(profile&&profile.validAccount(workspaceId));
 const controls=[];
 function read(p,schema){
  const raw=checked(base,p),data=JSON.parse(raw);
  ensure(data.schema===schema&&(schema==='cae.vault.v2'||data.account_id===workspaceId));
  controls.push([p,sha(raw)]);return data;
 }
 ensure(read(L.rootManifest,'cae.vault.v2').schema_version===2);
 const reg=read(profile.registrationPath(workspaceId),'cae.workspace-registration.v2'),prefix=reg.prefix;
 ensure(reg.provider_id===providerId&&profile.validPrefix(prefix));
 const workspace=read(L.workspaceManifest(prefix),'cae.workspace.v2');
 ensure(workspace.provider_id===providerId&&workspace.prefix===prefix);
 const chats=read(profile.resourcePath(prefix,'chats'),profile.workspaceSchema);
 const resources=read(profile.resourceIndexPath(prefix),profile.indexSchema);
 const items=[],paths=new Set();
 for(const [group,rows] of [['chats',chats.chats],['sources',resources.sources],['metadata',resources.metadata]]){
  ensure(rows&&typeof rows==='object'&&!Array.isArray(rows));
  for(const [key,r] of Object.entries(rows)){
   ensure(key&&(group==='chats'?r.conversation_id===key:key.startsWith(workspaceId+'|')));
   ensure(!r.pending&&!r.ready_to_commit&&!r.purge_pending&&!r.deleted_observed_at&&r.path.startsWith(prefix+'/'));
   const relative=r.path.slice(prefix.length+1);
   ensure(!relative.split('/').some(x=>['.cae','.chat-archive'].includes(x.toLowerCase())));
   const folded=r.path.normalize('NFC').toLowerCase();ensure(!paths.has(folded));paths.add(folded);
   ensure(Number.isSafeInteger(r.bytes)&&r.bytes>=0&&r.bytes<=128*1024*1024&&/^[a-f0-9]{64}$/.test(r.sha256));
   items.push({group,key,path:r.path,bytes:r.bytes,sha256:r.sha256});
  }
 }
 ensure(items.length>0&&items.length<=50000);
 return {controls,items};
}
const coverage=Object.fromEntries(A.dimensions.map(k=>[k,null]));
async function migrate(source,dest,providerId,workspaceId,fault=()=>{}){
 const [base,out]=roots(source,dest),index=plan(base,providerId,workspaceId),input=A.digest(index);
 const scope={providerId,workspaceId,namespace:'v2-copy-'+input};
 const make=(type,id,data,relations=[])=>C.encode(A.make({identity:{...scope,kind:type,artifactId:id},content:{type,version:1,data},coverage,relations}));
 const link=(n,identity,revisionId)=>({id:'part-'+n,type:'cae.legacy.part',version:1,data:{},requiredFor:['publish','verify'],ownership:'provider',from:null,target:{kind:'artifact',identity,revisionId,elementId:null}});
 if(!fs.readdirSync(out).length)V.initialize(out);
 const io=V.opened(out),prior=io.enumerate();
 ensure(prior.every(r=>r.state==='verified'&&r.identity.namespace===scope.namespace&&r.identity.providerId===providerId&&r.identity.workspaceId===workspaceId));
 const supports=(t,v)=>v===1&&['cae.legacy.file','cae.legacy.snapshot','cae.legacy.part','cae.storage.binary'].includes(t);
 const p=await S.createArtifactStorage({backends:[V.backend(out,{supports})],active:'vault-v3-files'}).bind(scope);
 const save=async record=>{
  const r=await p.publish(record);ensure(['saved','skipped'].includes(r.status));
  const v=await p.read(record.artifact.identity,r.revision);
  ensure(v.state==='verified'&&v.record.integrity.recordSha256===record.integrity.recordSha256);
  return link(0,record.artifact.identity,r.revision);
 };
 const files=[];
 for(const item of index.items){
  const b=checked(base,item.path,128*1024*1024);ensure(b.length===item.bytes&&sha(b)===item.sha256);
  const chunks=[],digest=crypto.createHash('sha256');
  for(let i=0;i<b.length;i+=2**20){
   const part=b.subarray(i,i+2**20),h=sha(part);
   const edge=await save(make('cae.storage.binary',h,{sha256:h,bytes:part.length,base64:part.toString('base64')}));
   const found=await p.read(edge.target.identity,edge.target.revisionId);
   digest.update(Buffer.from(found.record.artifact.content.data.base64,'base64'));
   chunks.push({...edge,id:'chunk-'+chunks.length});fault('chunk');
  }
  ensure(digest.digest('hex')===item.sha256);
  const file=await save(make('cae.legacy.file',A.digest([item.group,item.key]),item,chunks));
  files.push(file.target);fault('file');
 }
 ensure(A.digest(plan(base,providerId,workspaceId))===input);
 for(const item of index.items)ensure(sha(checked(base,item.path,128*1024*1024))===item.sha256);
 const record=make('cae.legacy.snapshot','snapshot',{input,files});
 const final=await save(record);
 return {state:'indexed_copy_verified',files:files.length,snapshot:final.target,activated:false,dialogueCoverage:null};
}
// Lossless offline compaction. Only canonical bytes enter this copy.
// A receipt and its original CSD remain recoverable byte-for-byte.
function canonical(base){
 const io=V.opened(base),files=['.cae/vault.json'];
 ensure(!fs.existsSync(path.join(base,'.cae/writer.lock')));
 for(const row of io.enumerate()){
  ensure(row.state==='verified'&&!row.uncommittedPayloads);
  const dir='.cae/records/'+row.key;
  for(let i=1;i<=row.generations;i++){
   const receipt=dir+'/receipts/'+String(i).padStart(8,'0')+'.json';
   const r=JSON.parse(checked(base,receipt,65536));
   ensure(io.read(row.identity,r.revision)?.revision===r.revision);
   files.push(receipt,dir+'/payloads/'+r.revision+'.csd.json');
  }
 }
 return files.map(file=>({file,sha256:sha(checked(base,file,48*1024*1024))}));
}
function immutable(out,name,b){
 const f=path.join(out,name);
 if(fs.existsSync(f)){ensure(checked(out,name,64*1024*1024).equals(b));return;}
 const tmp=path.join(out,'.tmp-'+crypto.randomUUID());
 fs.writeFileSync(tmp,b,{flag:'wx',flush:true});
 try{fs.linkSync(tmp,f);}finally{fs.unlinkSync(tmp);}
}
function pack(source,dest,fault=()=>{}){
 const [base,out]=roots(source,dest),files=canonical(base);
 const manifest=Buffer.from(JSON.stringify({schema:'cae.compact-copy.v1',files}));
 ensure(manifest.length<=64*1024*1024);
 if(fs.readdirSync(out).length)ensure(checked(out,'intent.json',64*1024*1024).equals(manifest));
 immutable(out,'intent.json',manifest);
 for(const {file,sha256} of files){
  const raw=checked(base,file,48*1024*1024);ensure(sha(raw)===sha256);
  immutable(out,sha256+'.gz',z.gzipSync(raw));
  ensure(sha(inflate(out,sha256))===sha256);fault('packed');
 }
 ensure(A.digest(canonical(base))===A.digest(files));
 immutable(out,'complete',Buffer.from(sha(manifest)));return sha(manifest);
}
function inflate(out,id){return z.gunzipSync(checked(out,id+'.gz',64*1024*1024),{maxOutputLength:48*1024*1024});}
function restore(source,dest,proof,fault=()=>{}){
 const [base,out]=roots(source,dest),raw=checked(base,'intent.json',64*1024*1024);
 ensure(sha(raw)===proof&&checked(base,'complete').toString()===proof);
 const m=JSON.parse(raw);ensure(m.schema==='cae.compact-copy.v1'&&Array.isArray(m.files));
 if(fs.readdirSync(out).length)ensure(checked(out,'restore-proof').toString()===proof);
 immutable(out,'restore-proof',Buffer.from(proof));
 for(const {file,sha256} of m.files){
  ensure(/^\.cae\/(vault\.json|records\/[a-f0-9]{64}\/(receipts\/[0-9]{8}\.json|payloads\/[a-f0-9]{64}\.csd\.json))$/.test(file)&&/^[a-f0-9]{64}$/.test(sha256));
  let dir=out;
  for(const name of file.split('/').slice(0,-1)){
   dir=path.join(dir,name);if(!fs.existsSync(dir))fs.mkdirSync(dir);ensure(fs.lstatSync(dir).isDirectory());
  }
  const bytes=inflate(base,sha256);ensure(sha(bytes)===sha256);
  immutable(out,file,bytes);fault('restored');
 }
 ensure(A.digest(canonical(out))===A.digest(m.files));
 fs.unlinkSync(path.join(out,'restore-proof'));return {state:'restored',files:m.files.length};
}
module.exports={migrate,pack,restore,canonical};
if(require.main===module)(async()=>{
 const [cmd,...args]=process.argv.slice(2);
 ensure(["migrate","pack","restore"].includes(cmd)&&args.length===({migrate:4,pack:2,restore:3})[cmd]);
 console.log(JSON.stringify(await module.exports[cmd](...args)));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
