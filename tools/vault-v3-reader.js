#!/usr/bin/env node
'use strict';
// Read-only reference consumer; the root, not a provider session, fixture corpus
// or existing index, is the only source of committed content.
const V=require('./vault-v3-file-backend'),A=require('../contracts/artifact-observation');
const C=require('../lib/csd-artifact'),S=require('../lib/archive-storage-port');
const supported=(type,v)=>v===1&&['cae.inventory.resources','cae.inventory.original','cae.inventory.member','cae.configuration','cae.conversation','cae.conversation.message','cae.conversation.visible_predecessor','cae.conversation.path_context','cae.storage.binary','cae.storage.placement','cae.attachment.blob','cae.attachment.placement','cae.storage.readable_projection','cae.storage.readable_snapshot',
 'cae.test.report','cae.test.dataset','cae.test.sources','cae.test.child','cae.test.placement','cae.test.link'].includes(type);
(async()=>{
 const [command,folder,identityJson,revision]=process.argv.slice(2);
 if(!folder||!['inventory','attachments','read','verify','json','markdown','html','readable-md','readable-html'].includes(command))throw Error('Usage: node tools/vault-v3-reader.js inventory ROOT [SCOPE_JSON] | read|verify|attachments|json|markdown|html|readable-md|readable-html ROOT IDENTITY_JSON [REVISION]');
 const io=V.opened(folder);
 if(command==='inventory'){
  const scope=identityJson?JSON.parse(identityJson):null;
  if(scope)A.identity({...scope,kind:'cae.storage.scope',artifactId:'scope'});
  // This is an independent derived index, not commit authority. No writes.
  console.log(JSON.stringify({schema:'cae.vault.v3.inventory.experimental',scope,rows:io.enumerate({scope})},null,2));return;
 }
 if(!identityJson)throw Error('Supply the exact scoped artifact identity.');
 const identity=A.identity(JSON.parse(identityJson)),service=S.createArtifactStorage({backends:[V.backend(folder,{supports:supported})],active:'vault-v3-files'});
 const port=await service.bind(identity),r=await port.read(identity,revision??null);
 if(r.state!=='verified')throw Object.assign(Error('Artifact '+r.state+'.'),{code:'ARTIFACT_'+r.state.toUpperCase()});
 if(command==='read'){process.stdout.write(C.serialize(r.record));return;}
 if(command==='attachments'){
  if(identity.kind!=='cae.conversation')throw Error('A conversation identity is required.');
  const doc=require('../lib/conversation-observation').validate(r.record.artifact,identity);
  const g=doc.content.data,results=[],gaps=[],prior=[];
  for(const row of io.enumerate({scope:identity})){
   if(row.state!=='verified'){gaps.push({key:row.key,state:row.state});continue;}
   if(!['cae.storage.binary','cae.storage.placement'].includes(row.identity.kind))continue;
   const child=await port.read(row.identity,row.revision);
   if(child.state!=='verified'){gaps.push({key:row.key,state:child.state});continue;}
   const d=child.record.artifact,b=d.content.data;
   if(row.identity.kind==='cae.storage.placement'){
    const ref=d.relations.find(x=>x.id==='blob')?.target;
    const blob=ref?.revisionId&&await port.read(ref.identity,ref.revisionId);
    if(ref?.identity.kind!=='cae.storage.binary'||ref.identity.artifactId!==b.sha256||
      blob?.state!=='verified'||blob.record.artifact.content.data.sha256!==b.sha256||blob.record.artifact.content.data.bytes!==b.bytes){
     gaps.push({key:row.key,state:'invalid_blob'});continue;
    }
   }
   for(const link of d.relations.filter(x=>x.type==='cae.attachment.placement')){
    const {data,target}=link;
    if(target.kind!=='artifact'||!A.sameIdentity(target.identity,identity))continue;
    prior.push({row,target,data});
    if(target.revisionId!==r.revision)continue;
    const {leaf,variantId,sourceId,resourceId,providerVersion,providerFile,representation}=data;
    const placement={leaf,variantId,sourceId,resourceId,providerVersion,providerFile};
    const expectedKey=resourceId&&representation!=='observed_output'?A.digest({target,placement,representation}):A.digest({target,data,sha256:b.sha256});
    const path=g.paths.find(p=>p.leaf===data.leaf);
    const source=doc.elements.find(e=>e.id===target.elementId)?.data.sourceId;
    if(link.version!==1||!path?.items.some(x=>x.elementId===target.elementId&&x.variantId===data.variantId)||
       source!==data.sourceId||expectedKey!==row.identity.artifactId||
       !(await port.resolve(child.record)).complete){
      gaps.push({key:row.key,state:'invalid_placement'});continue;
    }
    results.push({identity:row.identity,revision:row.revision,elementId:target.elementId,...data,bytes:b.bytes,sha256:b.sha256});
   }
  }
  // Explicit historical reads remain exact. An explicit head revision uses
  // the same verified projection as the browser, including CLI audit tools.
  if(prior.some(x=>x.target.revisionId!==r.revision)&&(await port.read(identity)).revision===r.revision){
   require('../contracts/provider');require('../lib/working-vault');
   const W=global.CAEWorkingVault,snap=await W.inspect(port,identity,r.revision);
   const links=await W.inherited(port,identity,snap,prior);
   for(const x of links.resolved.values())results.push({identity:x.row.identity,revision:x.row.revision,elementId:x.target.elementId,
    ...x.data,bytes:x.bytes,sha256:x.sha256,inherited:true,sourceRevision:x.sourceRevision});
   if(links.ambiguous.size)gaps.push({state:'ambiguous_history',count:links.ambiguous.size});
  }
  console.log(JSON.stringify({identity,revision:r.revision,results,gaps},null,2));
  if(gaps.length)process.exitCode=2;
  return;
 }
 if(command==='verify'){
  const evidence=await port.resolve(r.record);console.log(JSON.stringify({revision:r.revision,identity,...evidence},null,2));if(!evidence.complete)process.exitCode=2;return;
 }
 if(r.record.artifact.identity.kind==='cae.test.report'){process.stdout.write(await require('./composite-report').project(port,r,command));return;}
 if(r.record.artifact.identity.kind!=='cae.conversation')throw Error('This reader does not implement the requested composite projection.');
 if(command==='readable-md'||command==='readable-html'){
  if((await port.resolve(r.record)).gaps.some(x=>x.localIntegrity===true))throw Error('Local historical base is unverified; recover exact generation first.');
  const R=require('../lib/readable-vault');process.stdout.write(R.build(r.record,command==='readable-md'?'md':'html').text);return;
 }
 const {prepareObservation}=require('../lib/conversation-package');
 // Explicitly output the configured active observed path; no invented complete
 // graph or external original acquisition. Old canonical record remains intact.
 const result=prepareObservation(r.record.artifact,{context:{providerId:identity.providerId,workspaceId:identity.workspaceId,
  conversationId:identity.artifactId,workspace:'Archived workspace',timeZone:'UTC'},documentFormat:command,metadataOnly:true});
 const core=require('../lib/csd-core');
 process.stdout.write(core.renderPortable(result.core.document,command).text);
})().catch(e=>{console.error((e.code?e.code+': ':'')+e.message);process.exitCode=1;});
