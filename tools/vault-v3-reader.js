#!/usr/bin/env node
'use strict';
// Read-only reference consumer; the root, not a provider session, fixture corpus
// or existing index, is the only source of committed content.
const V=require('./vault-v3-file-backend'),A=require('../contracts/artifact-observation');
const C=require('../lib/csd-artifact'),S=require('../lib/archive-storage-port');
const supported=(type,v)=>v===1&&['cae.conversation','cae.conversation.message','cae.conversation.visible_predecessor','cae.conversation.path_context','cae.storage.binary','cae.attachment.placement','cae.storage.readable_projection','cae.storage.readable_snapshot',
 'cae.test.report','cae.test.dataset','cae.test.sources','cae.test.child','cae.test.placement','cae.test.link'].includes(type);
(async()=>{
 const [command,folder,identityJson,revision]=process.argv.slice(2);
 if(!folder||!['inventory','read','verify','json','markdown','html','readable-md','readable-html'].includes(command))throw Error('Usage: node tools/vault-v3-reader.js inventory ROOT [SCOPE_JSON] | read|verify|json|markdown|html|readable-md|readable-html ROOT IDENTITY_JSON [REVISION]');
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
