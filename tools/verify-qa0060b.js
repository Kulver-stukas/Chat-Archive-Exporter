#!/usr/bin/env node
'use strict';
// Isolated QA roots only. Output contains counts and fixture letters, no locators.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const V=require('./vault-v3-file-backend'),A=require('../contracts/artifact-observation');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const check=ok=>{if(!ok)throw Error('unverified');};
try{
 const [dir,fixtures]=process.argv.slice(2);
 const labels=new Map();
 for(const k of ['A','B','C']){
  const b=fs.readFileSync(path.join(fixtures,k,'sample.txt'));
  check(b.equals(Buffer.from('QA-0060B upload '+k+'\n')));
  labels.set(sha(b),k);
 }
 const io=V.opened(dir),rows=io.enumerate();
 const result={paths:0,blobs:0,originals:0,unlinked:0,other:0,uncommitted:0,A:0,B:0,C:0};
 const binaries=new Set(),used=new Set();
 for(const r of rows){
  check(r.state==='verified');result.uncommitted+=r.uncommittedPayloads;
  const d=io.read(r.identity,r.revision).record.artifact;
  if(d.identity.kind==='cae.conversation'){result.paths++;continue;}
  const v=d.content.data;
  if(d.identity.kind==='cae.storage.binary'){
   const bytes=Buffer.from(v.base64,'base64');
   check(v.sha256===sha(bytes)&&v.bytes===bytes.length&&d.identity.artifactId===v.sha256);
   binaries.add(v.sha256);result.blobs++;continue;
  }
  if(d.identity.kind!=='cae.storage.placement'){result.other++;continue;}
  const link=d.relations.find(x=>x.id==='placement'),ref=d.relations.find(x=>x.id==='blob');
  check(link?.type==='cae.attachment.placement'&&link.ownership==='provider'&&ref?.type==='cae.attachment.blob');
  const {target,data}=link,t=ref.target;
  check(t.identity.kind==='cae.storage.binary'&&t.identity.artifactId===v.sha256&&t.revisionId&&
    target.identity.kind==='cae.conversation'&&target.revisionId);
  for(const id of [t.identity,target.identity])check(['providerId','workspaceId','namespace'].every(k=>id[k]===d.identity[k]));
  const b=io.read(t.identity,t.revisionId).record.artifact.content.data,bytes=Buffer.from(b.base64,'base64');
  check(b.sha256===v.sha256&&sha(bytes)===v.sha256&&bytes.length===v.bytes&&b.bytes===v.bytes);
  const doc=io.read(target.identity,target.revisionId).record.artifact;
  const g=doc.content.data;
  check(g.active===data.leaf&&g.paths.find(x=>x.leaf===data.leaf)?.items.some(x=>x.elementId===target.elementId&&x.variantId===data.variantId));
  const e=doc.elements.find(x=>x.id===target.elementId).data;
  const msg=e.variants.find(x=>x.id===data.variantId).value;
  check(e.sourceId===data.sourceId&&msg.role==='user'&&data.representation==='original');
  check(msg.attachments.some(x=>x.fileId===data.providerFile&&x.origin==='uploaded'));
  const placement=Object.fromEntries(['leaf','variantId','sourceId','resourceId','providerVersion','providerFile'].map(k=>[k,data[k]]));
  check(d.identity.artifactId===A.digest({target,placement,representation:'original'}));
  used.add(v.sha256);result.originals++;
  result[labels.get(v.sha256)||'other']++;
 }
 result.unlinked=[...binaries].filter(k=>!used.has(k)).length;
 check([...used].every(k=>binaries.has(k)));
 console.log(JSON.stringify(result));
}catch{
 console.error('CHECK_FAILED: verify fixture set, selected root and local records.');
 process.exitCode=1;
}
