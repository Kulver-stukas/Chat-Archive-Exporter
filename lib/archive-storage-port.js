/* Logical archive revision boundary. No physical path, YAML header or renderer comparison belongs in this contract. A prepared checkpoint is not a commit receipt. */
(function(root){'use strict';
 const SCHEMA='cae.archive-storage-port.v1';
 const fail=(message,code='INVALID_STORAGE_CONTRACT')=>Object.assign(Error(message),{code});
 const core=()=>root.CAECSDCore,hash=bytes=>root.ChatArchiveHash.hex(bytes);
 const encoded=s=>new TextEncoder().encode(s);
 function identity(provider,workspaceId,conversationId){if(!/^[a-z][a-z0-9_-]{0,63}$/.test(provider||'')||typeof workspaceId!=='string'||!workspaceId||typeof conversationId!=='string'||!conversationId)throw fail('Invalid archive identity.');return {providerId:provider,workspaceId,conversationId};}
 const same=(a,b)=>a?.providerId===b?.providerId&&a?.workspaceId===b?.workspaceId&&a?.conversationId===b?.conversationId;
 function recordIdentity(record){if(record?.schema!=='cae.archive-record.v1'||!core().isCore(record.core)||!same(record.identity,record.core.document.identity)||record.revision?.semanticSha256!==record.core.document.revision?.semanticSha256||record.revision?.providerUpdated!==record.core.document.revision?.providerUpdated)throw fail('Invalid archive record.');return record.identity;}
 // Compatibility projection for existing deliveries and v1 import only.
 function manualProjection(profile,j,item,chat,exportedAt){
  const {out,record,info}=profile.captureManual(j,item,chat,exportedAt);
  const path=profile.layout(j).chatPath(out);
  const text=core().projectArchive(record,profile.renderer(),'markdown',info).text;
  return {out,path,text,record,info};
 }
 function capture(chat,context){if(!chat||chat.id!==context.conversationId||chat.transient===true||chat.current?.readOnly===true)throw fail('Invalid normalized conversation.','INCOMPLETE_CONTENT');return core().archiveRecord(chat,context);}
 function checkpoint(record){recordIdentity(record);root.CAEStructuredDocument.validate(record.core.document,{legacy:false});const body=JSON.stringify(record.core.document),bytes=encoded(body);if(bytes.length>48*1024*1024)throw fail('Archive record exceeds safe size.','INCOMPLETE_CONTENT');return {blob:new Blob([body],{type:'application/json'}),sha256:hash(bytes),archive_checkpoint:'cae.archive-record.v1'};}
 async function decodeCheckpoint(id,staged){if(staged?.archive_checkpoint!=='cae.archive-record.v1'||!staged.blob||staged.blob.size>48*1024*1024)throw fail('Invalid archive checkpoint.','STAGED_CHECKSUM');const body=await staged.blob.text();if(hash(encoded(body))!==staged.sha256)throw fail('Staged chat checksum mismatch.','STAGED_CHECKSUM');const document=root.CAEStructuredDocument.parse(body,{legacy:false}),record={schema:'cae.archive-record.v1',identity:document.identity,revision:document.revision,core:{schema:core().SCHEMA,document}};if(!same(id,recordIdentity(record))||document.presentation.mode!=='archive')throw fail('Staged conversation identity mismatch.','STAGED_CHECKSUM');return record;}
 // Shared algorithm. A backend must compare its opaque revision precondition
 // at commit, inside its own guard/transaction; no physical atomicity assumed.
 async function archive(port,record,{expectedRevision,check=()=>{},...options}={}){
  const id=recordIdentity(record);port.assertIdentity(id);root.CAEStructuredDocument.validate(record.core.document,{legacy:false});await check();const before=await port.read(id);
  if(expectedRevision!==undefined&&before.revision!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
  if(before.lifecycleBlocked&&!options.allowLifecycle?.(before))return {status:'conflict',code:'LIFECYCLE_REVIEW'};
  const incoming=Date.parse(record.revision.providerUpdated),prior=Date.parse(before.providerUpdated);
  if(Number.isFinite(incoming)&&Number.isFinite(prior)&&incoming<prior)return {status:'skipped',code:'STALE_REVISION',reason:'Newer indexed Vault revision preserved.'};
  await check();return port.commit(record,{...options,expectedRevision:before.revision,check});
 }
 // Capture coverage policy works on logical evidence. A backend supplies
 // verified prior-revision/extension proof, not a particular serialization.
 const referencesComplete=c=>typeof c.resourceReferencesComplete==='boolean'?c.resourceReferencesComplete:c.completeness?.resources===true;
 const witnessDigest=value=>root.CAEStructuredDocument.digest(value);
 const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
 function semanticEvidence(doc,version=3){
  // A common interpretation can ignore the normalizer label, not any actual
  // admitted content, coverage, identity, branch or source fragment.
  return {schema:1,scope:'selected_observation',semanticVersion:doc.semanticVersion,
   identity:witnessDigest([doc.identity.providerId,doc.identity.workspaceId,doc.identity.conversationId]),
   compiler:doc.revision.compiler,normalizer:doc.capture.normalizerVersion??null,
   semantic:doc.revision.semanticSha256,content:root.CAEStructuredDocument.semanticHash({...doc,capture:{...doc.capture,normalizerVersion:null}}),
   // Only observation/coverage assertions are removed. Branch, placement,
   // admitted messages, sections and relations remain in publication identity.
   ...(version>=3?{publication:root.CAEStructuredDocument.semanticHash({...doc,capture:{},completeness:{}})}:{})};
 }
 function validSemanticEvidence(v){return v?.schema===1&&v.scope==='selected_observation'&&Number.isSafeInteger(v.semanticVersion)&&v.semanticVersion>0&&typeof v.compiler==='string'&&v.compiler.length>0&&v.compiler.length<=128&&(v.normalizer===null||typeof v.normalizer==='string'&&v.normalizer.length<=128)&&hex(v.identity)&&hex(v.semantic)&&hex(v.content)&&(!Object.hasOwn(v,'publication')||hex(v.publication));}
 function compareRevisions(prior,incoming){
  if(!validSemanticEvidence(prior)||!validSemanticEvidence(incoming))return {relation:'unknown',rules:'unrecorded',scope:'selected_observation'};
  const scope='selected_observation';
  if(prior.identity!==incoming.identity)return {relation:'unknown',rules:'unrelated',scope};
  if(prior.semanticVersion!==incoming.semanticVersion||prior.compiler!==incoming.compiler)return {relation:'unknown',rules:'different',scope};
  const rules=prior.normalizer===incoming.normalizer?'same':'different';
  const publicationRelation=hex(prior.publication)&&hex(incoming.publication)?prior.publication===incoming.publication?'equal':'different':'unknown';
  if(rules==='different'&&publicationRelation==='equal')return {relation:'equivalent',rules,scope,publicationRelation};
  if(prior.content===incoming.content)return {relation:prior.semantic===incoming.semantic?'equal':rules==='different'?'equivalent':'unknown',rules,scope,publicationRelation};
  return {relation:rules==='same'?'different':'unknown',rules,scope,publicationRelation};
 }
 const comparisonBlocks=c=>c?.rules==='different'&&c.relation==='unknown';
 // A prepared CSD supplies the same independent evidence as a normalized
 // observation. This projection deliberately does not manufacture coverage.
 function observationFromRecord(record){
  const id=recordIdentity(record),d=record.core.document;
  return {id:id.conversationId,title:d.title,created:d.created,updated:record.revision.providerUpdated,
   projectId:d.projectId,projectName:d.projectName,gptId:d.gptId,gptName:d.gptName,archived:d.archived,
   archiveStateKnown:d.archiveStateKnown,projectMembershipKnown:d.projectMembershipKnown,
   complete:d.capture.complete,completeness:d.completeness,resourceReferencesComplete:d.capture.resourceReferencesComplete,
   resourceInventoryComplete:d.capture.resourceInventoryComplete,excludedCategories:d.excludedCategories,coverageContract:1};
 }
 // No-op authority is narrower than semantic equivalence or full coverage.
 // A backend may prove exact historical projection compatibility only in the
 // same scoped, verified provider revision and placement.
 function noOp(prior){return prior.integrity==='verified'&&prior.sameRevision&&prior.samePlacement!==false&&
   !comparisonBlocks(prior.comparison)&&!prior.comparisonUnrecorded&&
   (prior.sameSemantic||prior.comparison?.relation==='equivalent'||prior.samePlacement===true&&prior.exactProjection&&!prior.hasWitness);}
 // Historical projection-only captures can advance with unknown (not false)
 // coverage only if a verified, strictly older predecessor is retained and
 // placement is unchanged. Never apply this to a positively stronger archive.
 function legacyAdvance(prior,c,newer){return prior.integrity==='verified'&&prior.legacyProjection===true&&(newer&&prior.samePlacement||prior.legacyPlacementOnly===true)&&
   !prior.priorConversationComplete&&!prior.priorReferencesComplete&&!prior.priorInventoryComplete&&!prior.priorResourcesComplete&&!prior.priorMetadataComplete&&
   c.completeness?.conversation!==false;}

 function outcomeCode(r){if(r?.code)return r.code;if(r?.status!=='skipped')return null;return ({'Archived version matches workspace index.':'VERIFIED_CURRENT','Unchanged.':'UNCHANGED','Unchanged snapshot.':'UNCHANGED','Older remote revision; newer archive preserved.':'STALE_REVISION','Newer indexed Vault revision preserved.':'STALE_REVISION'})[r.reason]||'SKIP_REASON_UNAVAILABLE';}
 async function archiveObserved(port,record,{observation:c,renderer,background=false,replaying=false,allowPartialAppend=false,check=()=>{},beforeCommit=async()=>{},beforeCandidate=async()=>{},...options}){
  const id=recordIdentity(record);port.assertIdentity(id);root.CAEStructuredDocument.validate(record.core.document,{legacy:false});
  if(c?.id!==id.conversationId||c.updated!==record.revision.providerUpdated)throw fail('Observation identity/revision mismatch.','STAGED_CHECKSUM');
  await check();const prior=await port.inspectObservation(record,{observation:c,renderer,allowPartialAppend});
  if(prior.lifecycleBlocked)return {status:'conflict',code:'LIFECYCLE_REVIEW'};
  // A verified replay of a partial first save is not a request to replace
  // it with another partial capture. Require the same sealed source evidence.
  if(replaying&&prior.integrity==='verified'&&prior.sameRevision&&prior.sameSemantic&&
    (c.completeness?.conversation!==true||c.archiveStateKnown!==true||c.projectMembershipKnown!==true))
    return {status:'recovered',sha256:prior.priorSha256,partial:true};
  // Legacy callers do not have a typed contract assertion. For typed reads,
  // preservation of old bytes is not confirmation of current currency.
  const currentCode=prior.contractCurrent===false?'PRIOR_COPY_PRESERVED':'VERIFIED_CURRENT';
  const refs=referencesComplete(c),incomingTime=Date.parse(c.updated),priorTime=Date.parse(prior.providerUpdated),ordered=Number.isFinite(incomingTime)&&Number.isFinite(priorTime),newer=ordered&&incomingTime>priorTime;
  if(prior.exists&&ordered&&incomingTime<priorTime)return {status:background?'deferred':'skipped',code:'STALE_REVISION'};
  if(prior.integrity==='local_edit'&&(!refs||!prior.replaceLocal))return {status:'conflict',code:'LOCAL_EDIT'};
  if(prior.exists&&c.completeness?.conversation===false)return {status:'conflict',code:'BRANCH_INCOMPLETE'};
  if(noOp(prior)){
   // A fresh typed capture can certify a new contract even at unchanged remote
   // revision, but only after positive equivalent content/placement evidence.
   const loss=prior.priorInventoryComplete&&c.resourceInventoryComplete!==true||prior.priorReferencesComplete&&!refs||prior.priorResourcesComplete&&c.completeness?.resources!==true||prior.priorMetadataComplete&&c.completeness?.metadata!==true;
   if(prior.contractRefresh&&!loss&&prior.samePlacement===true&&c.completeness?.conversation===true&&c.archiveStateKnown===true&&c.projectMembershipKnown===true){
    await beforeCommit();await check();
    return archive(port,record,{...options,expectedRevision:prior.revision,renderer,observation:c,check,orderProof:{sha256:prior.priorSha256,ordered:true,contentPreserved:true}});
   }
   return {status:'skipped',sha256:prior.priorSha256,code:currentCode,partial:prior.contractCurrent===false||c.complete!==true};
  }
  const compatibleAdvance=legacyAdvance(prior,c,newer);
  if(prior.exists&&c.completeness?.conversation!==true&&!compatibleAdvance)return {status:'conflict',code:'BRANCH_INCOMPLETE'};
  if(prior.exists&&(c.archiveStateKnown!==true||c.projectMembershipKnown!==true)&&!compatibleAdvance)return {status:'conflict',code:'PLACEMENT_UNVERIFIED'};
  const evidence={priorReferencesComplete:prior.priorReferencesComplete??null,referencesComplete:refs,inventoryComplete:typeof c.resourceInventoryComplete==='boolean'?c.resourceInventoryComplete:null,resourcesComplete:c.completeness?.resources===true,observedResources:Array.isArray(c.resources)?c.resources.length:null};
  let acceptedPartial=null,retainPrior=false;
  const verifiedDialogue=c.completeness?.conversation===true&&record.core.document.completeness?.conversation===true&&c.archiveStateKnown===true&&c.projectMembershipKnown===true;
  // Historical witnesses may lack a publication digest. Admit an upgrade
  // only when the full historical projection AND all message/section witness
  // components reproduce exactly, with positive dialogue and scope evidence.
  if(prior.contractRefresh&&prior.integrity==='verified'&&prior.sameRevision&&prior.samePlacement===true&&prior.sameDialogue&&prior.priorContentPreserved&&prior.exactWitnessProjection&&prior.comparison?.publicationRelation!=='different'&&verifiedDialogue){
   await beforeCommit();await check();
   const retainedPath=await port.preserveCoverage(record,{expectedRevision:prior.revision,check});
   if(!retainedPath)return {status:'conflict',code:'PRIOR_REVISION_UNPRESERVED'};
   const result=await archive(port,record,{...options,expectedRevision:prior.revision,renderer,observation:c,check,orderProof:{sha256:prior.priorSha256,ordered:true,contentPreserved:true}});
   return {...result,partial:c.complete!==true,...(['saved','recovered'].includes(result.status)?{priorRevisionRetained:true,priorRevisionPath:retainedPath}:{})};
  }
  if(prior.integrity==='verified'&&(comparisonBlocks(prior.comparison)||prior.comparisonUnrecorded))return {status:'conflict',code:'REVISION_COMPARISON_UNVERIFIED',comparison:prior.comparison};
  // Resource coverage is not proof of revision ordering. Never replace a verified
  // dialogue with an unordered sibling, even when its resource inventory is complete.
  if(prior.integrity==='verified'&&!newer&&!prior.sameDialogue&&!prior.priorContentPreserved&&!prior.legacyPlacementOnly){
   if(!/^[A-Za-z0-9_-]{8,120}$/.test(c.id))return {status:'conflict',code:'REVISION_ORDER_UNVERIFIED'};
   await beforeCandidate();await check();
   const candidate=await port.writeCandidate(record,{observation:c,renderer,expectedRevision:prior.revision,check});
   return {status:'conflict',code:'REVISION_ORDER_UNVERIFIED',resourceEvidence:{...evidence,orderUnverified:true},partial:c.complete!==true,...candidate};
  }
  const weakened=prior.priorInventoryComplete&&c.resourceInventoryComplete!==true||prior.priorReferencesComplete&&!refs||prior.priorResourcesComplete&&c.completeness?.resources!==true||prior.priorMetadataComplete&&c.completeness?.metadata!==true;
  if(prior.integrity==='verified'&&prior.sameRevision&&weakened&&prior.sameDialogue){
   if(prior.priorContentPreserved)return {status:'skipped',sha256:prior.priorSha256,code:currentCode,partial:true,resourceEvidence:{...evidence,priorCoverageRetained:true}};
   if(!/^[A-Za-z0-9_-]{8,120}$/.test(c.id))return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence};
   await beforeCandidate();await check();const candidate=await port.writeCandidate(record,{observation:c,renderer,expectedRevision:prior.revision,check});
   return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence,...candidate};
  }
  // Observation changes are not proof of a new provider revision. A positive
  // coverage upgrade needs an equal admitted publication and a preserved
  // predecessor; a different publication at equal time requires review.
  let coverageEnrichment=false;
  if(prior.integrity==='verified'&&!newer&&!prior.legacyPlacementOnly){
   const equalPublication=prior.sameRevision&&prior.samePlacement===true&&prior.priorContentPreserved===true&&prior.comparison?.publicationRelation==='equal';
   const flags=prior.priorCoverage||{},incoming={conversation:c.completeness?.conversation,resources:c.completeness?.resources,metadata:c.completeness?.metadata,references:c.resourceReferencesComplete,inventory:c.resourceInventoryComplete};
   const gain=Object.keys(incoming).some(k=>incoming[k]===true&&flags[k]!==true),loss=Object.keys(incoming).some(k=>flags[k]===true&&incoming[k]!==true);
   if(equalPublication){
    coverageEnrichment=gain&&!loss&&verifiedDialogue&&c.completeness?.metadata===true;
    if(!coverageEnrichment)return {status:'skipped',code:currentCode,sha256:prior.priorSha256,partial:prior.contractCurrent===false||c.complete!==true||prior.priorResourcesComplete!==true||prior.priorMetadataComplete!==true,observationOnly:true};
    retainPrior=true;
   }else if(prior.sameRevision&&prior.samePlacement===true&&prior.exactWitnessProjection===true&&prior.comparison?.publicationRelation!=='different'){
    // Historical bytes can be positively compared, but an old witness cannot
    // certify an equal canonical publication or graph. Keep it untouched.
    return {status:'skipped',code:'PROJECTION_UNCHANGED',sha256:prior.priorSha256,partial:true,semanticComparison:'unknown'};
   }else{
    await beforeCandidate();await check();
    const candidate=/^[A-Za-z0-9_-]{8,120}$/.test(c.id)?await port.writeCandidate(record,{observation:c,renderer,expectedRevision:prior.revision,check}):{};
    return {status:'conflict',code:'REVISION_COMPARISON_UNVERIFIED',comparison:prior.comparison,...candidate};
   }
  }
  if(!coverageEnrichment&&prior.integrity==='verified'&&!refs&&(prior.priorReferencesComplete===true||prior.explicitIncompleteReferences&&(newer||prior.hasWitness))){
   // Positive transcript evidence is the core capability. Optional-resource
   // loss is independent: either prove all previous components retained, or
   // preserve the exact old revision before advancing a positively newer one.
   if((allowPartialAppend||c.coverageContract===1)&&prior.samePlacement&&verifiedDialogue&&c.completeness?.metadata===true&&newer&&prior.priorContentPreserved===true)acceptedPartial={...evidence,priorContentPreserved:true};
   else if(c.coverageContract===1&&prior.samePlacement&&verifiedDialogue&&c.completeness?.metadata===true&&newer&&prior.priorConversationComplete&&typeof port.preserveCoverage==='function')retainPrior=true;
   else if(prior.sameRevision&&prior.sameDialogue&&(prior.priorReferencesComplete===true||!prior.priorContentPreserved))return {status:'skipped',sha256:prior.priorSha256,code:currentCode,partial:true,resourceEvidence:evidence};
   else if(prior.sameRevision&&prior.priorContentPreserved&&prior.hasWitness)acceptedPartial={...evidence,priorContentPreserved:true};
   else{if(!/^[A-Za-z0-9_-]{8,120}$/.test(c.id)||Date.parse(c.updated)<Date.parse(prior.providerUpdated))return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence};await beforeCandidate();await check();const candidate=await port.writeCandidate(record,{observation:c,renderer,expectedRevision:prior.revision,check});return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence,partial:true,...candidate};}
  }
  // Provider changes can hide already observed thinking or native sections even
  // while the reference list is complete. New verified dialogue may advance;
  // retain exact older evidence if preservation is not positively established.
  if(c.coverageContract===1&&prior.integrity==='verified'&&prior.optionalEvidenceUnproven&&!prior.priorContentPreserved&&!retainPrior){
   if(prior.samePlacement&&verifiedDialogue&&c.completeness?.metadata===true&&prior.priorConversationComplete&&typeof port.preserveCoverage==='function'&&(newer||prior.sameRevision&&prior.sameDialogue&&refs&&prior.explicitIncompleteReferences))retainPrior=true;
   else if(prior.sameRevision&&prior.sameDialogue)return {status:'skipped',sha256:prior.priorSha256,code:currentCode,partial:prior.contractCurrent===false||c.complete!==true,resourceEvidence:evidence};
   else return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence};
  }
  if(background&&prior.exists&&prior.integrity!=='verified'&&!refs)return {status:'conflict',code:'RESOURCE_DOWNGRADE',resourceEvidence:evidence};
  if(background&&prior.exists&&Date.parse(prior.providerUpdated)>Date.parse(c.updated))return {status:'deferred',code:'STALE_REVISION'};
  if(background&&prior.integrity==='verified'&&prior.sameRevision&&!prior.hasWitness&&c.coverageContract!==1)return {status:'skipped',sha256:prior.priorSha256,code:currentCode};
  // A newer non-prefix revision can advance only after the verified predecessor
  // has been retained byte-for-byte. Same-dialogue enrichment follows the same rule.
  const coverageRetention=retainPrior&&!coverageEnrichment;
  if(compatibleAdvance||prior.integrity==='verified'&&!prior.priorContentPreserved&&(newer||prior.sameDialogue))retainPrior=true;
  await beforeCommit();await check();
  let retainedPath=null;
  if(retainPrior){
   retainedPath=await port.preserveCoverage(record,{expectedRevision:prior.revision,check});
   if(!retainedPath)return {status:'conflict',code:coverageRetention?'RESOURCE_DOWNGRADE':'PRIOR_REVISION_UNPRESERVED',resourceEvidence:evidence};
   if(coverageRetention)acceptedPartial={...evidence,priorContentPreserved:false,priorRevisionRetained:true,priorRevisionPath:retainedPath};
  }
  const orderProof=prior.integrity==='verified'?{sha256:prior.priorSha256,ordered:newer||coverageEnrichment||prior.legacyPlacementOnly===true,contentPreserved:prior.priorContentPreserved||!!retainedPath}:null;
  const r=await archive(port,record,{...options,expectedRevision:prior.revision,renderer,observation:c,check,orderProof});
  return {...r,partial:c.complete!==true,...(retainedPath&&['saved','recovered'].includes(r.status)?{priorRevisionRetained:true,priorRevisionPath:retainedPath}:{}),...(acceptedPartial&&['saved','recovered'].includes(r.status)?{code:'RESOURCE_INCOMPLETE',resourceEvidence:acceptedPartial}:{})};
 }

 // Storage profiles are capability requirements over one CSD protocol,
 // not product entitlements or backend selectors. A lower profile cannot
 // authorize removal of unknown extensions, local revisions or history.
 const profileDefinition=(projection,retention,required)=>Object.freeze({projection,retention,requires:Object.freeze(required)});
 const STORAGE_PROFILES=Object.freeze({
  mirror:profileDefinition(null,'current_verified_head',['canonical','lossless','safe_compaction']),
  readable_ro:profileDefinition('md_or_html_readonly','current_verified_head',['canonical','lossless','safe_compaction','readable_projection','projection_receipt','offline_html_index']),
  full_editable:profileDefinition('md_editable','generation_history',['canonical','lossless','generation_history','readable_projection','projection_receipt','editable_import','base_pending_retention','safe_relocation','conflict_review'])
 });
 function profileStatus(profile,capabilities){
  if(!Object.hasOwn(STORAGE_PROFILES,profile))throw fail('Unknown storage profile.','STORAGE_UNSUPPORTED');
  const definition=STORAGE_PROFILES[profile],missing=definition.requires.filter(k=>capabilities?.[k]!==true);
  return Object.freeze({profile,projection:definition.projection,retention:definition.retention,ready:missing.length===0,missing:Object.freeze(missing)});
 }
 // A registered artifact service uses logical identities and opaque revisions,
 // including the observation namespace. Acquisition/capability declarations
 // are independent; this boundary cannot fetch a provider document.
 function backendRegistry(backends){
  const map=new Map();
  for(const b of backends){
   if(!b||typeof b.id!=='string'||!/^[a-z][a-z0-9_.-]{0,63}$/.test(b.id)||map.has(b.id)||typeof b.open!=='function')throw fail('Invalid or duplicate storage backend.','INVALID_STORAGE_CONTRACT');
   map.set(b.id,b);
  }
  return Object.freeze({get:id=>map.get(id)||null,ids:()=>[...map.keys()]});
 }
 // One source-of-truth for retention material and typed reference addresses.
 // No transcript, rendered text, resource bytes or provider calls in the
 // derived inventory. Exact target selectors are evidence, not readback.
 const artifactApi=()=>root.CAEArtifactObservation;
 const artifactScope=(a,b)=>['providerId','workspaceId','namespace'].every(k=>a[k]===b[k]);
 const materialFingerprint=d=>artifactApi().digest({...d,revision:{...d.revision,providerUpdated:null}});
 const binaryType='cae.storage.binary';
 function binaryIntegrity(d){
  if(d.content.type!==binaryType)return true;
  const v=d.content.data;
  if(d.content.version!==1||!v||typeof v.base64!=='string'||v.base64.length>24*1024*1024||typeof v.sha256!=='string'||!Number.isSafeInteger(v.bytes)||v.bytes<0)return false;
  try{const bytes=Uint8Array.from(atob(v.base64),x=>x.charCodeAt(0));return bytes.length===v.bytes&&hash(bytes)===v.sha256;}catch{return false;}
 }
 const generationReasons=new Set(['service_or_non_dialogue','local_or_presentation_evidence']);
 const generationGaps=new Set(['CONTENT_IDENTITY_MISMATCH','OPAQUE_SEMANTICS','PROJECTION_EVIDENCE','PROJECTION_SNAPSHOT_UNSEALED','REFERENCE_SCOPE','REFERENCE_REVISION_UNVERIFIED']);
 const referenceReasons=new Set(['local_exact_base','artifact_reference','snapshot_source','active_projection_base','active_projection_pending','historical_projection_base','historical_projection_pending']);
 const opaqueAddress=x=>typeof x==='string'&&x.length>0&&x.length<=512&&!/[\x00-\x1f\x7f]/.test(x);
 const validSelector=x=>{
  if(!x||Array.isArray(x)||typeof x!=='object')return false;
  const fields=Object.keys(x).sort().join(',');
  if(x.kind==='artifact')return fields==='kind';
  if(x.kind==='element')return fields==='elementId,kind'&&(x.elementId===null||opaqueAddress(x.elementId));
  if(x.kind==='path')return fields==='kind,leaf'&&opaqueAddress(x.leaf);
  if(x.kind==='local_message')return fields==='elementId,kind,leaf,parent,variantId'&&opaqueAddress(x.leaf)&&opaqueAddress(x.elementId)&&hex(x.variantId)&&(x.parent===null||opaqueAddress(x.parent));
  if(x.kind==='snapshot'){
   if(fields!=='format,identity,kind,normalizedSha256,revision,sha256,target'||!['md','html'].includes(x.format)||!opaqueAddress(x.target)||!hex(x.revision)||!hex(x.sha256)||!hex(x.normalizedSha256))return false;
   try{artifactApi().identity(x.identity);return true;}catch{return false;}
  }
  return false;
 };
 function validGenerationSummary(s){
  if(!s||Object.keys(s).sort().join(',')!=='gaps,materialSha256,reasons,references'||!hex(s.materialSha256)||!Array.isArray(s.reasons)||s.reasons.length>generationReasons.size||new Set(s.reasons).size!==s.reasons.length||!s.reasons.every(r=>generationReasons.has(r))||!Array.isArray(s.gaps)||s.gaps.length>generationGaps.size||new Set(s.gaps).size!==s.gaps.length||!s.gaps.every(g=>generationGaps.has(g))||!Array.isArray(s.references)||s.references.length>1024)return false;
  try{return s.references.every(r=>r&&Object.keys(r).sort().join(',')==='identity,reason,revision,selector'&&referenceReasons.has(r.reason)&&!!artifactApi().identity(r.identity)&&(r.revision===null||opaqueAddress(r.revision))&&validSelector(r.selector))&&encoded(JSON.stringify(s)).length<=512*1024;}catch{return false;}
 }
 function generationSummary(record,head,supports){
  const A=artifactApi(),d=record.artifact,i=d.identity,v=d.content.data,reasons=new Set(),gaps=new Set(),references=[];
  if(!binaryIntegrity(d))throw fail('Corrupt binary artifact.','ARCHIVE_EVIDENCE_MISMATCH');
  if(i.kind!=='cae.conversation'||d.content.type!=='cae.conversation')reasons.add('service_or_non_dialogue');
  if(i.kind==='cae.conversation'&&d.content.type!=='cae.conversation')gaps.add('CONTENT_IDENTITY_MISMATCH');
  if([...d.extensions,...d.relations].some(x=>x.ownership!=='provider'))reasons.add('local_or_presentation_evidence');
  const known=(t,n)=>t===binaryType&&n===1||supports(t,n)===true;
  if(!known(d.content.type,d.content.version)||[...d.elements,...d.relations,...d.extensions].some(x=>!(x.version===1&&A.localType(x.type)&&d.extensions.includes(x))&&!known(x.type,x.version)))gaps.add('OPAQUE_SEMANTICS');
  function reference(identity,revision,reason,selector){
   if(!artifactScope(i,identity))gaps.add('REFERENCE_SCOPE');
   if(revision!==null&&!hex(revision))gaps.add('REFERENCE_REVISION_UNVERIFIED');
   if(references.length>=1024)throw fail('Generation reference budget exceeded.','V3_LIMIT');
   references.push({identity,revision,reason,selector});
  }
  for(const x of d.extensions.filter(x=>x.version===1&&A.localType(x.type))){
   const b=x.data.base;
   reference(i,b.revision,'local_exact_base',x.type===A.LOCAL_REVISION?{kind:'local_message',leaf:b.leaf,elementId:b.elementId,variantId:b.variantId,parent:x.data.parent}:{kind:'path',leaf:b.leaf});
  }
  for(const rel of d.relations)if(rel.target.kind==='artifact'){
   const t=rel.target;reference(t.identity,t.revisionId,'artifact_reference',{kind:'element',elementId:t.elementId});
  }
  const projection='cae.storage.readable_projection',snapshot='cae.storage.readable_snapshot',placement='cae.storage.readable_placement';
  if([projection,snapshot,placement].includes(d.content.type)){
   const source=v?.identity,format=v?.format;
   let valid=false;try{valid=!!A.identity(source)&&source.kind==='cae.conversation'&&artifactScope(i,source)&&i.kind===d.content.type&&['md','html'].includes(format);}catch{}
   if(!valid)gaps.add('PROJECTION_EVIDENCE');
   else if(d.content.type===placement){
    if(v.schema!=='cae.readable.placement.v1'||typeof v.rootPin!=='string'||!Array.isArray(v.parts)||A.digest([source,v.rootPin,format])!==i.artifactId)gaps.add('PROJECTION_EVIDENCE');
   }else if(v.rules!=='cae.readable.text.v1'||!opaqueAddress(v.target))gaps.add('PROJECTION_EVIDENCE');
   else if(d.content.type===snapshot){
    if(A.digest(v)!==i.artifactId||!hex(v.revision)||!opaqueAddress(v.leaf)||typeof v.text!=='string'||A.textDigest(v.text)!==v.sha256||A.textDigest(v.text.replace(/\r\n/g,'\n'))!==v.normalizedSha256)gaps.add('PROJECTION_EVIDENCE');
    else reference(source,v.revision,'snapshot_source',{kind:'path',leaf:v.leaf});
   }else if(A.digest([source,v.target,format])!==i.artifactId)gaps.add('PROJECTION_EVIDENCE');
   else for(const slot of ['base','pending']){
    const b=v[slot];if(b===null)continue;
    if(!b||!hex(b.revision)||!hex(b.sha256)||slot==='pending'&&b.expected!==null&&!hex(b.expected)){gaps.add('PROJECTION_EVIDENCE');continue;}
    const reason=(head?'active_':'historical_')+'projection_'+slot;
    reference(source,b.revision,reason,{kind:'artifact'});
    if(b.snapshot){
     if(!hex(b.snapshot.id)||!hex(b.snapshot.revision)||!hex(b.normalizedSha256)){gaps.add('PROJECTION_EVIDENCE');continue;}
     reference({...source,kind:snapshot,artifactId:b.snapshot.id},b.snapshot.revision,reason,{kind:'snapshot',identity:source,target:v.target,format,revision:b.revision,sha256:b.sha256,normalizedSha256:b.normalizedSha256});
    }else gaps.add('PROJECTION_SNAPSHOT_UNSEALED');
   }
  }
  const value={materialSha256:materialFingerprint(d),reasons:[...reasons].sort(),gaps:[...gaps].sort(),references};
  if(!validGenerationSummary(value))throw fail('Generation summary limit or invalid evidence.','V3_LIMIT');
  return value;
 }
 function referenceMatches(ref,d){
  const A=artifactApi(),s=ref.selector,v=d.content.data;
  if(s.kind==='artifact')return true;
  if(s.kind==='element')return s.elementId===null||[...d.elements,...d.extensions].some(e=>e.id===s.elementId);
  if(s.kind==='path'||s.kind==='local_message'){
   const path=v?.paths?.find(y=>y.leaf===s.leaf);
   return !!path&&(s.kind==='path'||path.items.some(y=>y.elementId===s.elementId&&y.variantId===s.variantId)&&(s.parent===null||d.extensions.some(y=>y.id===s.parent&&y.type===A.LOCAL_REVISION)));
  }
  return s.kind==='snapshot'&&d.content.type==='cae.storage.readable_snapshot'&&A.sameIdentity(v.identity,s.identity)&&v.target===s.target&&v.format===s.format&&v.revision===s.revision&&v.sha256===s.sha256&&v.normalizedSha256===s.normalizedSha256;
 }
 function createArtifactStorage({backends,active}){
  const registry=backendRegistry(backends);
  if(!registry.get(active))throw fail('Active artifact backend unavailable.','INVALID_STORAGE_CONTRACT');
  const A=()=>root.CAEArtifactObservation,C=()=>root.CAECSDArtifact;
  const scopeOf=i=>[i.providerId,i.workspaceId,i.namespace];
  const sameScope=(a,b)=>JSON.stringify(scopeOf(a))===JSON.stringify(scopeOf(b));
  async function bind({backend=active,providerId,workspaceId,namespace=null,profile,access}){
   const b=registry.get(backend);
   if(!b?.artifacts||b.artifacts.lossless!==true||b.artifacts.retainPredecessor!==true||typeof b.artifacts.supports!=='function')throw fail('Typed artifact storage not implemented by this backend.','STORAGE_UNSUPPORTED');
   if(profile!==undefined&&!profileStatus(profile,b.profileCapabilities).ready)throw fail('Storage profile is not qualified by this backend.','STORAGE_UNSUPPORTED');
   const scope={providerId,workspaceId,namespace};
   A().identity({...scope,kind:'cae.storage.scope',artifactId:'scope'});
   const port=await b.open(Object.freeze(scope),access);
   if(!port||!['read','commit','assertBound'].every(k=>typeof port[k]==='function'))throw fail('Incomplete typed artifact port.','INVALID_STORAGE_CONTRACT');
   const assertIdentity=i=>{A().identity(i);if(!sameScope(scope,i))throw fail('Artifact outside bound observation namespace.','OBSERVATION_SCOPE');};
   const supports=(type,version)=>type===binaryType&&version===1||b.artifacts.supports(type,version)===true;
   function read(identity,revisionId=null){return readUsing((i,r)=>port.read(i,r),identity,revisionId);}
   async function readUsing(fetchRecord,identity,revisionId=null){
    assertIdentity(identity);await port.assertBound();
    const r=await fetchRecord(identity,revisionId);
    if(!r)return {state:'missing',revision:null,record:null};
    try{
     if(typeof r.revision!=='string'||!r.revision||revisionId!==null&&r.revision!==revisionId)throw Error('Revision mismatch.');
     const record=C().parse(r.text);if(record.schema!==C().SCHEMA||!A().sameIdentity(record.artifact.identity,identity))throw Error('Identity mismatch.');
     if(!binaryIntegrity(record.artifact))throw Error('Binary integrity mismatch.');
     return {state:'verified',revision:r.revision,record};
    }catch{return {state:'corrupt',revision:null,record:null};}
   }
   async function enumerate(kind,{limit=1000,budget=32*1024*1024}={}){
    if(typeof port.enumerate!=='function'||typeof kind!=='string'||!kind||!Number.isSafeInteger(limit)||limit<1||limit>1000||!Number.isSafeInteger(budget)||budget<1||budget>32*1024*1024)throw fail('Scoped artifact enumeration unsupported.','STORAGE_UNSUPPORTED');
    await port.assertBound();const rows=await port.enumerate(kind,{limit,budget});if(!Array.isArray(rows)||rows.length>limit)throw fail('Invalid artifact enumeration.');
    const seen=new Set(),result=[];let used=0;
    for(const r of rows){assertIdentity(r.identity);if(r.identity.kind!==kind||seen.has(r.identity.artifactId)||!hex(r.sha256)||!hex(r.revision)||typeof r.text!=='string')throw fail('Invalid artifact head evidence.');
     const bytes=encoded(r.text);used+=bytes.length;if(used>budget||r.bytes!==bytes.length||hash(bytes)!==r.sha256)throw fail('Artifact head bytes not verified.','ARCHIVE_EVIDENCE_MISMATCH');
     const record=C().parse(r.text);if(!A().sameIdentity(record.artifact.identity,r.identity)||!binaryIntegrity(record.artifact))throw fail('Artifact head identity changed.','ARCHIVE_EVIDENCE_MISMATCH');
     seen.add(r.identity.artifactId);result.push({identity:r.identity,revision:r.revision,record,bytes:r.bytes,sha256:r.sha256});
    }await port.assertBound();return result;
   }
   // Bounded stream of receipt metadata, deliberately distinct from
   // enumerate/read (which verify canonical CSD bytes). No currency or
   // deletion decisions may use this derived evidence alone.
   async function* scanHeads(kind,{batchSize=128,separatelyRead=null}={}){
    if(typeof port.scanHeads!=='function'||typeof kind!=='string'||!kind||!Number.isSafeInteger(batchSize)||batchSize<1||batchSize>256)throw fail('Artifact head scan unsupported.','STORAGE_UNSUPPORTED');
    A().identity({...scope,kind,artifactId:'scope'});await port.assertBound();
    const seen=new Set();let completed=false;
    if(separatelyRead){
     assertIdentity(separatelyRead);
     if(separatelyRead.kind===kind)throw fail('Cannot omit a requested head.');
    }
    for await(const page of port.scanHeads(kind,{batchSize,separatelyRead})){
     if(completed||!Array.isArray(page?.rows)||typeof page.complete!=='boolean'||page.rows.length>batchSize||(page.complete?page.rows.length!==0:page.rows.length===0))throw fail('Invalid receipt scan frame.');
     for(const row of page.rows){assertIdentity(row.identity);
      if(row.identity.kind!==kind||seen.has(row.identity.artifactId)||seen.size>=50000||!hex(row.revision)||!hex(row.sha256)||!hex(row.semanticSha256)||!Number.isSafeInteger(row.generation)||row.generation<1||!Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>48*1024*1024)throw fail('Invalid receipt head evidence.');
      seen.add(row.identity.artifactId);
     }
     await port.assertBound();
     if(page.complete)completed=true;else yield {rows:page.rows.map(({identity,revision,generation,bytes,sha256,semanticSha256})=>({identity,revision,generation,bytes,sha256,semanticSha256})),complete:false,evidence:'receipts_only',consistency:'non_atomic'};
    }
    if(!completed)throw fail('Receipt scan interrupted.','ARCHIVE_EVIDENCE_MISMATCH');
    await port.assertBound();yield {rows:[],complete:true,evidence:'receipts_only',consistency:'non_atomic'};
   }
   // Dry-run only. Receipts, current heads, local/opaque evidence and
   // projection lineage survive every profile. Only materially equivalent
   // conversation generations are nominated, never authorized for removal.
   async function reviewRetention(profile,{maxRecords=1000,maxBytes=32*1024*1024,pins=[]}={}){
    if(!Object.hasOwn(STORAGE_PROFILES,profile)||typeof port.scanGenerations!=='function'||!Number.isSafeInteger(maxRecords)||maxRecords<1||maxRecords>1000||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>32*1024*1024||!Array.isArray(pins)||pins.length>1000)throw fail('Generation review unsupported.','STORAGE_UNSUPPORTED');
    const byId=new Map(),rows=[],gaps=[];let used=0,complete=false;
    const key=i=>A().digest(i),issue=(code,r=null)=>{if(gaps.length<1000)gaps.push({code,identity:r?.identity??null,revision:r?.revision??null});};
    const base={schema:'cae.retention-review.v1',profile,scope:{...scope},rootId:port.rootId??null,
     deletionAuthorized:false,receiptRetention:'all',consistency:'non_atomic',peerPins:'unverified',jobPinEvidence:'supplied_only'};
    const result=()=>{
     const blocked=gaps.length>0||!complete;
     if(blocked)for(const r of rows)r.reasons.add('review_blocked');
     const entries=rows.map(({identity,revision,generation,bytes,head,sha256,reasons})=>({identity,revision,generation,bytes,head,sha256,
      disposition:reasons.size?'retain':'review_candidate',reasons:[...reasons].sort()}));
     return {...base,state:blocked?'blocked':'review_only',complete,scanDigest:complete?A().digest(entries.map(({identity,revision,sha256})=>({identity,revision,sha256}))):null,
      gaps,counts:{generations:entries.length,bytes:used,retained:entries.filter(r=>r.disposition==='retain').length,candidates:entries.filter(r=>r.disposition==='review_candidate').length},entries};
    };
    await port.assertBound();
    try{
     for await(const frame of port.scanGenerations({maxRecords,maxBytes})){
      if(complete||typeof frame?.complete!=='boolean')throw fail('Invalid generation scan frame.','ARCHIVE_EVIDENCE_MISMATCH');
      if(frame.complete){complete=true;continue;}
      assertIdentity(frame.identity);
      const {identity,revision,generation,previous,head,bytes,sha256,text}=frame,k=key(identity),chain=byId.get(k)||[];
      if(chain.at(-1)?.head||generation!==chain.length+1||previous!==(chain.at(-1)?.revision??null)||!hex(revision)||!hex(sha256)||typeof head!=='boolean'||typeof text!=='string'||rows.length>=maxRecords||!Number.isSafeInteger(bytes)||bytes<1||bytes+used>maxBytes)throw fail('Invalid generation evidence.','ARCHIVE_EVIDENCE_MISMATCH');
      const raw=encoded(text),record=C().parse(text),d=record.artifact;
      if(record.schema!==C().SCHEMA||!A().sameIdentity(d.identity,identity)||bytes!==raw.length||hash(raw)!==sha256||!binaryIntegrity(d))throw fail('Invalid generation payload.','ARCHIVE_EVIDENCE_MISMATCH');
      const summary=generationSummary(record,head,supports),reasons=new Set(summary.reasons),row={identity,revision,generation,bytes,head,sha256,reasons,d,summary};
      if(head)reasons.add('current_head');
      if(profile==='full_editable')reasons.add('generation_history');
      for(const gap of summary.gaps)issue(gap,row);
      chain.push(row);byId.set(k,chain);rows.push(row);used+=bytes;
     }
     if(!complete||[...byId.values()].some(c=>!c.at(-1)?.head))throw fail('Incomplete generation scan.','ARCHIVE_EVIDENCE_MISMATCH');
     await port.assertBound();
    }catch(e){
     if(!['V3_LIMIT','V3_UNRESOLVED','V3_INTEGRITY','V3_INDEX_CHANGED','ARCHIVE_EVIDENCE_MISMATCH','CSD_SCHEMA','CSD_LIMIT','CSD_HASH','CSD_VERSION','OBSERVATION_INVALID','OBSERVATION_HASH','OBSERVATION_VERSION','OBSERVATION_LIMIT'].includes(e?.code)&&e?.name!=='TypeMismatchError')throw e;
     complete=false;issue(e.code||e.name);return result();
    }
    // Compare all admitted fields except observation time. The provider
    // semantic hash alone omits local/presentation data. Changed graph,
    // metadata, resources, or optional extensions keep their generations.
    for(const chain of byId.values()){
     const current=chain.at(-1).summary.materialSha256;
     for(const r of chain)if(!r.head&&r.summary.materialSha256!==current)r.reasons.add('distinct_material');
    }
    function pin(i,revision,reason,from,verify=()=>true){
     try{assertIdentity(i);}catch{issue('REFERENCE_SCOPE',from);return null;}
     const chain=byId.get(key(i));
     if(!chain){if(revision!==null||reason!=='accepted_job')issue('REFERENCE_MISSING',from);return null;}
     const targets=revision===null?chain:chain.filter(r=>r.revision===revision);
     let verified=false;try{verified=targets.length>0&&targets.every(verify);}catch{}
     if(!verified){issue('REFERENCE_UNVERIFIED',from);return null;}
     for(const r of targets)r.reasons.add(reason);
     return targets.at(-1);
    }
    for(const p of pins){
     if(!p||p.revision!==null&&!hex(p.revision)||p.sha256!==undefined&&!hex(p.sha256)||p.elementId!==undefined&&p.elementId!==null&&typeof p.elementId!=='string')throw fail('Invalid retention pin.','STORAGE_UNSUPPORTED');
     assertIdentity(p.identity);
     const reason=p.reference===true?'staged_reference':'accepted_job';
     pin(p.identity,p.revision,reason,null,t=>(p.sha256===undefined||p.sha256===t.sha256)&&(p.elementId==null||[...t.d.elements,...t.d.extensions].some(e=>e.id===p.elementId)));
    }
    for(const r of rows)for(const ref of r.summary.references)pin(ref.identity,ref.revision,ref.reason,r,t=>referenceMatches(ref,t.d));
    return result();
   }
   // Large, resumable inventory is separate from policy nomination and
   // from the current-head scheduler index. Only a sealed two-pass run
   // admits paginated addresses; target readback is an explicit operation.
   const boundedInt=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
   const runId=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
   function validateGenerationInventory(r){
    if(r?.status==='conflict')throw fail('Generation inventory writer unavailable.',r.code||'VAULT_BUSY');
    const p=r?.progress,bad=()=>{throw fail('Invalid generation inventory evidence.','ARCHIVE_EVIDENCE_MISMATCH');};
    if(r?.schema!=='cae.generation-inventory.v1'||!['building','verifying','complete','blocked','stale'].includes(r.state)||r.rootId!==port.rootId||!r.scope||!sameScope(scope,r.scope)||!(runId(r.run)||r.run===null&&r.state==='blocked')||r.consistency!=='non_atomic'||r.evidence!=='derived_generation_inventory'||r.targetEvidence!=='address_only'||r.deletionAuthorized!==false||
       !p||!boundedInt(p.total,0,50000)||!boundedInt(p.directory,0,p.total)||!boundedInt(p.verifyDirectory,0,p.total)||!boundedInt(p.offset,0,4095)||!boundedInt(p.verifyOffset,0,4095)||!boundedInt(p.generations,0,200000)||!boundedInt(p.verified,0,p.generations)||!boundedInt(p.pages,0,8192)||!boundedInt(p.references,0,1000000)||!boundedInt(p.gaps,0,200000*32)||!boundedInt(p.payloadBytes,0,200000*48*1024*1024)||!boundedInt(p.cacheBytes,0,256*1024*1024)||
       (r.state==='complete'&&(p.directory!==p.total||p.verifyDirectory!==p.total||p.verified!==p.generations||!Number.isFinite(r.completedAt)))||(['blocked','stale'].includes(r.state)?typeof r.code!=='string':r.code!==null))bad();
    return r;
   }
   async function generationInventory({maxGenerations=128,maxDirectories=256,maxBytes=48*1024*1024,maxMs=8000,restart=false}={}){
    if(typeof port.advanceGenerationIndex!=='function'||!boundedInt(maxGenerations,1,256)||!boundedInt(maxDirectories,1,512)||!boundedInt(maxBytes,1,48*1024*1024)||!boundedInt(maxMs,1,8000)||typeof restart!=='boolean')throw fail('Generation inventory unsupported.','STORAGE_UNSUPPORTED');
    await port.assertBound();const r=validateGenerationInventory(await port.advanceGenerationIndex({maxGenerations,maxDirectories,maxBytes,maxMs,restart}));await port.assertBound();return r;
   }
   async function generationInventoryPage(run,page){
    if(typeof port.generationIndexPage!=='function'||!runId(run)||!boundedInt(page,0,8191))throw fail('Generation page unsupported.','STORAGE_UNSUPPORTED');
    await port.assertBound();const r=validateGenerationInventory(await port.generationIndexPage(run,page));
    if(r.state!=='complete'||r.run!==run||r.page!==page||page>=r.progress.pages||!Array.isArray(r.rows)||!r.rows.length||r.rows.length>256)throw fail('Invalid generation page.','ARCHIVE_EVIDENCE_MISMATCH');
    const seen=new Set();
    for(const x of r.rows){
     assertIdentity(x.identity);const k=A().digest([x.identity,x.revision]);
     if(seen.has(k)||!hex(x.revision)||!hex(x.chainSha256)||!hex(x.sha256)||!hex(x.semanticSha256)||!boundedInt(x.generation,1,4096)||!boundedInt(x.bytes,1,48*1024*1024)||typeof x.head!=='boolean'||(x.generation===1?x.previous!==null:!hex(x.previous))||!validGenerationSummary(x.summary))throw fail('Invalid generation page row.','ARCHIVE_EVIDENCE_MISMATCH');
     seen.add(k);
    }
    await port.assertBound();return r;
   }
   async function verifyGenerationReference(run,page,row,reference){
    if(!boundedInt(row,0,255)||!boundedInt(reference,0,1023))throw fail('Invalid generation reference address.','STORAGE_UNSUPPORTED');
    const p=await generationInventoryPage(run,page),source=p.rows[row],ref=source?.summary.references[reference];
    if(!ref)throw fail('Unknown generation reference.','STORAGE_UNSUPPORTED');
    const current=await read(source.identity,source.revision);
    if(current.state!=='verified'||A().digest(generationSummary(current.record,source.head,supports))!==A().digest(source.summary))throw fail('Reference source no longer verified.','ARCHIVE_EVIDENCE_MISMATCH');
    let state='outside_scope';
    if(sameScope(scope,ref.identity)){
     if(ref.revision===null)state='unsealed';
     else if(!hex(ref.revision))state='revision_unverified';
     else{
      const target=await read(ref.identity,ref.revision);state=target.state;
      if(state==='verified'){try{if(!referenceMatches(ref,target.record.artifact))state='selector_mismatch';}catch{state='selector_mismatch';}}
     }
    }
    const terminal=await generationInventoryPage(run,page);
    if(A().digest(terminal.rows[row])!==A().digest(source))throw fail('Generation page changed.','V3_INDEX_CHANGED');
    return {run,page,row,reference,source:{identity:source.identity,revision:source.revision},target:ref,state,evidence:'exact_reference_readback_non_atomic',deletionAuthorized:false};
   }
   // Join a completed inventory to exact canonical targets. Keep only
   // compact reverse counts, pins and the current chain in memory.
   async function reviewInventory(run,profile,pins=[]){
    if(typeof port.reviewWithInventory==='function')
     return port.reviewWithInventory(fetchRecord=>reviewIndexed(run,profile,pins,(i,r)=>readUsing(fetchRecord,i,r)));
    return reviewIndexed(run,profile,pins,read);
   }
   async function reviewIndexed(run,profile,pins,read){
    if(!runId(run)||!Object.hasOwn(STORAGE_PROFILES,profile)||!Array.isArray(pins)||pins.length>32000)
     throw fail('Invalid indexed retention request.','STORAGE_UNSUPPORTED');
    const gate=async()=>{
     const s=await generationInventory();
     if(s.run!==run||s.state!=='complete')throw fail('Generation inventory changed.','V3_INDEX_CHANGED');
     return s.progress;
    };
    const progress=await gate(),incoming=new Map(),whole=new Set(),exact=new Set(),heads=new Set();
    const address=(id,rev)=>A().digest([id,rev]);
    const invalid=()=>{throw fail('Incomplete dependency evidence.','ARCHIVE_EVIDENCE_MISMATCH');};
    for(const pin of pins){
     assertIdentity(pin.identity);
     if(pin.revision===null){
      if(pin.reference||pin.sha256!==undefined||pin.elementId!=null)invalid();
      whole.add(A().digest(pin.identity));continue;
     }
     if(!hex(pin.revision))invalid();
     const t=await read(pin.identity,pin.revision);
     if(t.state!=='verified'||pin.sha256!==undefined&&A().textDigest(C().serialize(t.record))!==pin.sha256||
        pin.elementId!=null&&![...t.record.artifact.elements,...t.record.artifact.extensions].some(e=>e.id===pin.elementId))invalid();
     exact.add(address(pin.identity,pin.revision));
    }
    let generations=0,references=0,chain=[],key=null;
    const candidates=[],known=new Set(),pageHashes=[];
    for(let page=0;page<progress.pages;page++){
     const {rows}=await generationInventoryPage(run,page);
     pageHashes.push(A().digest(rows));
     for(const x of rows){
      const k=A().digest(x.identity),a=address(x.identity,x.revision);
      if(x.summary.gaps.length||heads.has(k)||known.has(a)||chain.length&&key!==k||
         x.generation!==chain.length+1||x.previous!==(chain.at(-1)?.revision??null))invalid();
      key=k;known.add(a);generations++;
      const source=await read(x.identity,x.revision);
      if(source.state!=='verified'||A().textDigest(C().serialize(source.record))!==x.sha256||
         A().digest(generationSummary(source.record,x.head,supports))!==A().digest(x.summary))invalid();
      for(const ref of x.summary.references){
       assertIdentity(ref.identity);if(!hex(ref.revision))invalid();
       const t=await read(ref.identity,ref.revision);
       if(t.state!=='verified'||!referenceMatches(ref,t.record.artifact))invalid();
       const target=address(ref.identity,ref.revision);
       incoming.set(target,(incoming.get(target)||0)+1);references++;
      }
      chain.push({a,revision:x.revision,material:x.summary.materialSha256,protected:x.summary.reasons.length>0});
      if(!x.head)continue;
      const current=await read(x.identity);
      if(current.state!=='verified'||current.revision!==x.revision)invalid();
      if(profile!=='full_editable'&&!whole.has(k))for(const h of chain){
       if(!h.protected&&h.revision!==x.revision&&h.material===x.summary.materialSha256&&!exact.has(h.a))
        candidates.push({identity:x.identity,revision:h.revision,head:x.revision});
      }
      heads.add(k);chain=[];
     }
    }
    if(chain.length||generations!==progress.generations||references!==progress.references||
       [...incoming.keys(),...exact].some(a=>!known.has(a)))invalid();
    for(let i=0;i<pageHashes.length;i++)if(A().digest((await generationInventoryPage(run,i)).rows)!==pageHashes[i])invalid();
    await gate();
    return {state:'review_only',run,profile,generations,references,targets:incoming.size,scanDigest:A().digest(pageHashes),
     candidates:candidates.filter(x=>!incoming.has(address(x.identity,x.revision))),
     consistency:'non_atomic',deletionAuthorized:false,receiptRetention:'all'};
   }
   // Optional derived index. The backend admits only its registered
   // projection; metadata is scheduling evidence, never verified CSD.
   async function headIndex(kind,{maxEntries=256,maxBytes=32*1024*1024,maxMs=8000,verifyInventory=true}={}){
    if(typeof port.advanceIndex!=='function'||kind!=='cae.conversation'||!Number.isSafeInteger(maxEntries)||maxEntries<1||maxEntries>512||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>32*1024*1024||!Number.isSafeInteger(maxMs)||maxMs<1||maxMs>8000||typeof verifyInventory!=='boolean')throw fail('Derived head index unsupported.','STORAGE_UNSUPPORTED');
    await port.assertBound();const r=await port.advanceIndex(kind,{maxEntries,maxBytes,maxMs,verifyInventory});
    if(r?.status==='conflict')throw fail('Derived index writer unavailable.',r.code||'VAULT_BUSY');
    if(!['ready','building'].includes(r?.state)||r.evidence!=='derived_only'||!Array.isArray(r.rows)||r.rows.length>50000||r.state==='building'&&r.rows.length||!Number.isSafeInteger(r.progress?.processed)||!Number.isSafeInteger(r.progress?.total)||!Number.isSafeInteger(r.progress?.indexed)||r.progress.processed<0||r.progress.total<r.progress.processed||r.progress.total>50000||r.progress.indexed<0||r.progress.indexed>r.progress.processed||r.state==='ready'&&(r.progress.total!==r.progress.processed||r.rows.length!==r.progress.indexed))throw fail('Invalid derived index evidence.');
    const seen=new Set();for(const row of r.rows){assertIdentity(row.identity);if(row.identity.kind!==kind||seen.has(row.identity.artifactId)||!hex(row.revision)||!hex(row.sha256)||!hex(row.semanticSha256)||!Number.isSafeInteger(row.generation)||row.generation<1||!Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>48*1024*1024||!['materialized','unverified'].includes(row.state)||(row.state==='materialized'?!validHeadSummary(row.summary):row.summary!==null))throw fail('Invalid derived head.');seen.add(row.identity.artifactId);}
    await port.assertBound();return r;
   }
   async function reconcileHeads(kind,ids){
    if(typeof port.reconcileIndex!=='function'||kind!=='cae.conversation'||!Array.isArray(ids)||ids.length>32||new Set(ids.map(id=>id?.artifactId)).size!==ids.length)throw fail('Derived index reconciliation unsupported.','STORAGE_UNSUPPORTED');
    for(const id of ids){assertIdentity(id);if(id.kind!==kind)throw fail('Wrong reconciliation kind.','OBSERVATION_SCOPE');}
    await port.assertBound();const r=await port.reconcileIndex(kind,ids);
    if(r?.status==='conflict')throw fail('Derived index writer unavailable.',r.code||'VAULT_BUSY');
    if(!Array.isArray(r?.states)||r.states.length!==ids.length||r.states.some((x,i)=>!A().sameIdentity(x.identity,ids[i])||!['verified','changed','unverified','deferred'].includes(x.state)||(['verified','changed'].includes(x.state)?!hex(x.revision)||!hex(x.sha256):x.revision!==null||x.sha256!==null)))throw fail('Invalid reconciliation evidence.');
    await port.assertBound();return r.states;
   }
   async function resolve(record,{operation='verify',maxDepth=16,maxRecords=1000,maxBytes=48*1024*1024}={}){
    C().validate(record);assertIdentity(record.artifact.identity);
    const manifest=[],gaps=[],cache=new Map(),stack=new Set();
    let bytes=0,visited=0;
    const key=(i,r)=>A().canonical([i,r]),rootKey=key(record.artifact.identity,null);
    async function visit(current,depth){
     const d=current.artifact;
     bytes+=JSON.stringify(current).length;
     if(depth>Math.min(32,maxDepth)||++visited>Math.min(10000,maxRecords)||bytes>Math.min(128*1024*1024,maxBytes)){gaps.push({identity:d.identity,state:'limit',required:true});return;}
     if(!binaryIntegrity(d))gaps.push({identity:d.identity,state:'corrupt',required:true});
     if(!supports(d.content.type,d.content.version))gaps.push({identity:d.identity,state:'unsupported_content',required:true});
     for(const x of [...d.elements,...d.relations,...d.extensions])if(x.requiredFor.includes(operation)&&!supports(x.type,x.version))gaps.push({identity:d.identity,occurrence:x.id,state:'unsupported_required',required:true});
     // Local base addresses refer to exact committed *historical* versions
     // of this same artifact. Verify them as terminal provenance edges,
     // without interpreting them as provider links or recursive graph cycles.
     for(const x of d.extensions.filter(x=>A().localType(x.type)&&x.version===1)){
      if(manifest.length>=Math.min(10000,maxRecords)){gaps.push({identity:d.identity,state:'limit',required:true});break;}
      const b=x.data.base,k=key(d.identity,b.revision);
      if(!cache.has(k))cache.set(k,await read(d.identity,b.revision));
      const t=cache.get(k),occurrence={from:d.identity,occurrence:x.id,ownership:'local',target:d.identity,revision:b.revision,element:b.elementId??null};
      const path=t.record?.artifact.content.data.paths?.find(y=>y.leaf===b.leaf);
      let state=t.state;
      if(state==='verified'&&(!path||x.type===A().LOCAL_REVISION&&(!path.items.some(y=>y.elementId===b.elementId&&y.variantId===b.variantId)||x.data.parent!==null&&!t.record.artifact.extensions.some(y=>y.id===x.data.parent&&y.type===A().LOCAL_REVISION))))state='local_base_unverified';
      if(state==='verified')manifest.push({...occurrence,state,revision:t.revision,semantic:t.record.artifact.revision.semanticSha256});
      else{manifest.push({...occurrence,state});gaps.push({...occurrence,state,required:true,localIntegrity:true});}
     }
     // External URLs in body/metadata are inert. Only typed artifact addresses
     // enter lookup, in the exact current publication namespace.
     for(const rel of [...d.relations].sort((a,b)=>a.id.localeCompare(b.id))){
      const t=rel.target;if(t.kind!=='artifact')continue;
      if(manifest.length>=Math.min(10000,maxRecords)){gaps.push({identity:d.identity,state:'limit',required:true});break;}
      const occurrence={from:d.identity,occurrence:rel.id,ownership:rel.ownership,target:t.identity,revision:t.revisionId,element:t.elementId};
      const required=rel.requiredFor.includes(operation);
      const k=key(t.identity,t.revisionId);
      let target,state;
      if(!sameScope(scope,t.identity))state='outside_scope';
      else if(stack.has(k)||A().sameIdentity(t.identity,d.identity)||k===rootKey)state='cycle';
      else{
       if(!cache.has(k))cache.set(k,await read(t.identity,t.revisionId));
       target=cache.get(k);state=target.state;
       if(state==='verified'&&t.elementId!==null&&![...target.record.artifact.elements,...target.record.artifact.extensions].some(e=>e.id===t.elementId))state='missing_element';
      }
      if(state!=='verified'){manifest.push({...occurrence,state});gaps.push({...occurrence,state,required});continue;}
      manifest.push({...occurrence,state,revision:target.revision,semantic:target.record.artifact.revision.semanticSha256});
      if(t.revisionId===null)gaps.push({...occurrence,state:'unsealed_revision',required});
      stack.add(k);await visit(target.record,depth+1);stack.delete(k);
     }
    }
    stack.add(rootKey);await visit(record,0);
    const complete=!gaps.some(g=>g.required);
    return {scope:scopeOf(record.artifact.identity),identity:record.artifact.identity,rules:'cae.artifact-graph.v1',manifest,gaps,complete,comparison:gaps.every(g=>g.localIntegrity===true)?A().digest({rules:'cae.artifact-graph.v1',root:record.artifact.revision.semanticSha256,manifest:manifest.filter(x=>x.ownership==='provider')}):null};
   }
   async function preparePublication(record,{expectedRevision,requireComplete=false,check=()=>{}}={}){
    C().validate(record);const id=record.artifact.identity;assertIdentity(id);
    A().requireKnown(record.artifact,'publish',supports);
    if(!supports(record.artifact.content.type,record.artifact.content.version)||!binaryIntegrity(record.artifact))throw fail('Unsupported or corrupt artifact payload.','STORAGE_UNSUPPORTED');
    await check();let before=await read(id);
    if(before.state==='corrupt')return {status:'conflict',code:'ARCHIVE_EVIDENCE_MISMATCH'};
    if(expectedRevision!==undefined&&before.revision!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
    // A provider recapture is not authority to delete or overwrite local
    // versions. Retain opaque local extensions/relations as well; if their
    // current targets cannot be preserved, refuse the replacement.
    if(before.record){
     const old=before.record.artifact,next=record.artifact;
     const extensions=[...next.extensions],relations=[...next.relations],all=new Map([...next.elements,...extensions,...relations].map(x=>[x.id,x]));
     // An older writer cannot safely decide that opaque provider data
     // disappeared. Decline a lossy replacement instead of reattaching
     // stale evidence to a newly observed revision.
     for(const field of ['elements','relations','extensions']){
      const incoming=new Map(next[field].map(x=>[x.id,x]));
      for(const x of old[field]){
       if(x.ownership==='local'||supports(x.type,x.version))continue;
       if(!incoming.has(x.id)||A().canonical(incoming.get(x.id))!==A().canonical(x))
        return {status:'conflict',code:'OPAQUE_EVIDENCE_UNPRESERVED'};
      }
     }
     let retained=false;
     for(const [source,dest] of [[old.extensions,extensions],[old.relations,relations]])for(const x of source.filter(x=>x.ownership==='local')){
      const y=all.get(x.id);
      if(y){if(A().canonical(x)!==A().canonical(y))return {status:'conflict',code:'LOCAL_REVISION_CHANGED'};}
      else{dest.push(x);all.set(x.id,x);retained=true;}
     }
     if(retained){try{record=C().encode(A().make({...next,extensions,relations,providerUpdated:next.revision.providerUpdated}));A().requireKnown(record.artifact,'publish',supports);}
      catch{return {status:'conflict',code:'LOCAL_EVIDENCE_UNPRESERVED'};}}
    }
    // A newly admitted local version requires exact committed base evidence,
    // not an inferred title, timestamp, or matching current message body.
    const known=new Set(before.record?.artifact.extensions.map(x=>x.id)||[]);
    const bases=new Map();
    for(const x of record.artifact.extensions.filter(x=>A().localType(x.type)&&x.version===1&&!known.has(x.id))){
     if(!before.record)return {status:'conflict',code:'LOCAL_BASE_UNVERIFIED'};
     const b=x.data.base;
     if(!bases.has(b.revision))bases.set(b.revision,await read(id,b.revision));
     const base=bases.get(b.revision);
     if(base.state!=='verified')return {status:'conflict',code:'LOCAL_BASE_UNVERIFIED'};
     const d=base.record.artifact,p=d.content.data.paths?.find(p=>p.leaf===b.leaf);
     if(!p||x.type===A().LOCAL_REVISION&&(!p.items.some(y=>y.elementId===b.elementId&&y.variantId===b.variantId)||
       x.data.parent!==null&&!d.extensions.some(y=>y.id===x.data.parent&&y.type===A().LOCAL_REVISION)))return {status:'conflict',code:'LOCAL_BASE_UNVERIFIED'};
    }
    const dependencies=await resolve(record);
    if(dependencies.gaps.some(x=>x.localIntegrity===true))return {status:'conflict',code:'LOCAL_BASE_UNVERIFIED',dependencies};
    if(requireComplete&&!dependencies.complete)return {status:'conflict',code:'DEPENDENCIES_INCOMPLETE',dependencies};
    const unchanged=before.record?.integrity.recordSha256===record.integrity.recordSha256;
    // Replacing an existing record always requires an explicit predecessor.
    // The backend must compare it atomically and retain previous generations.
    if(!unchanged&&before.record&&expectedRevision===undefined)return {status:'conflict',code:'REVISION_REVIEW_REQUIRED'};
    const prev=Date.parse(before.record?.artifact.revision.providerUpdated),next=Date.parse(record.artifact.revision.providerUpdated);
    if(!unchanged&&Number.isFinite(prev)&&Number.isFinite(next)&&next<prev)return {status:'conflict',code:'STALE_REVISION'};
    await check();await port.assertBound();
    return {status:'prepared',record:unchanged?before.record:record,expectedRevision:before.revision,unchanged,dependencies};
   }
   async function publish(record,{expectedRevision,requireComplete=false,check=()=>{}}={}){
    const plan=await preparePublication(record,{expectedRevision,requireComplete,check});
    if(plan.status!=='prepared')return plan;
    const {record:prepared,expectedRevision:previous,unchanged,dependencies}=plan;
    record=prepared;const id=record.artifact.identity;
    if(unchanged)return {status:'skipped',revision:previous,dependencies};
    await check();await port.assertBound();
    const result=await port.commit({identity:id,text:C().serialize(record),expectedRevision:previous,dependencies,check});
    if(result?.status!=='saved')return result;
    const verified=await read(id,result.revision);
    const current=await read(id);
    if(verified.state!=='verified'||current.revision!==result.revision||verified.record.integrity.recordSha256!==record.integrity.recordSha256)throw fail('Artifact publication readback failed.','STORAGE_READBACK');
    return {...result,dependencies};
   }
   // Explicit exact-revision repair is deliberately separate from a provider
   // observation. A backend must validate its own physical receipt under the
   // Writer guard, preserve suspect bytes and verify the replacement.
   async function recoverExact(identity,revision,backup,{check=()=>{}}={}){
    assertIdentity(identity);
    if(typeof port.repairExact!=='function')throw fail('Exact repair unsupported by this backend.','STORAGE_UNSUPPORTED');
    if(typeof revision!=='string'||!revision||!(backup instanceof Uint8Array)||backup.byteLength>48*1024*1024)
     throw fail('Exact bounded backup bytes required.','INVALID_STORAGE_CONTRACT');
    const sealed=new Uint8Array(backup);let document;
    try{document=C().parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(sealed));}
    catch{return {status:'conflict',code:'RECOVERY_COPY_UNVERIFIED'};}
    if(document.schema!==C().SCHEMA||!A().sameIdentity(document.artifact.identity,identity)||!binaryIntegrity(document.artifact))
     return {status:'conflict',code:'RECOVERY_COPY_UNVERIFIED'};
    await check();await port.assertBound();
    const result=await port.repairExact(identity,revision,sealed,{check});
    if(!['recovered','skipped'].includes(result?.status))return result;
    const restored=await read(identity,revision);
    if(result.revision!==revision||restored.state!=='verified'||restored.record.integrity.recordSha256!==document.integrity.recordSha256)
     throw fail('Exact repair readback failed.','STORAGE_READBACK');
    return result;
   }
   // Recover an interrupted durable command against the actual immutable
   // predecessor receipt, not a coincidentally equal current semantic hash.
   async function verifyPublication(record,previous){
    C().validate(record);const id=record.artifact.identity;assertIdentity(id);
    if(typeof port.verifyPublication!=='function')throw fail('Receipt recovery unsupported.','STORAGE_UNSUPPORTED');
    if(previous!==null&&(typeof previous!=='string'||!previous))throw fail('Explicit predecessor required.','INVALID_STORAGE_CONTRACT');
    const hash=A().textDigest(C().serialize(record));await port.assertBound();
    const receipt=await port.verifyPublication(id,previous,hash);
    if(!receipt)return null;
    const verified=await read(id,receipt.revision);
    if(verified.state!=='verified'||A().textDigest(C().serialize(verified.record))!==hash)
     throw fail('Publication receipt readback failed.','STORAGE_READBACK');
    await port.assertBound();
    return {revision:verified.revision,sha256:hash};
   }
   return Object.freeze({read,enumerate,scanHeads,reviewRetention,reviewInventory,generationInventory,generationInventoryPage,verifyGenerationReference,headIndex,reconcileHeads,resolve,preparePublication,publish,verifyPublication,recoverExact,supports});
  }
  function compare(a,b){return a?.comparison&&b?.comparison&&a.rules===b.rules&&A().sameIdentity(a.identity,b.identity)?{relation:a.comparison===b.comparison?'equal':'different',rules:'cae.artifact-graph.v1'}:{relation:'unknown'};}
  return Object.freeze({bind,compare,backends:registry.ids,profileStatus:(backend,profile)=>profileStatus(profile,registry.get(backend)?.profileCapabilities)});
 }
 // A bounded projection of verified conversation CSD. Schema is common,
 // not a backend/provider implementation. A missing summary is unverified.
 function validHeadSummary(x){
  return !!x&&Object.keys(x).sort().join(',')==='archived,captureContract,projectId,title,updated'&&typeof x.title==='string'&&x.title.length<=1000&&typeof x.projectId==='string'&&x.projectId.length<=512&&typeof x.archived==='boolean'&&typeof x.updated==='string'&&x.updated.length<=64&&Number.isFinite(Date.parse(x.updated))&&(x.captureContract===null||typeof x.captureContract==='string'&&x.captureContract.length<=128);
 }
 function headSummary(record){
  let d;try{d=root.CAEConversationObservation.validate(record.artifact);}catch(e){if(['INCOMPLETE_CONTENT','OBSERVATION_UNSUPPORTED','OBSERVATION_INVALID','OBSERVATION_VERSION','OBSERVATION_LIMIT'].includes(e?.code))return null;throw e;}const m=d.metadata;
  const context=d.extensions.find(x=>x.type==='cae.conversation.path_context'&&x.version===1)?.data;
  const summary={updated:d.revision.providerUpdated,title:m.title,projectId:m.projectId||'',archived:m.archived,captureContract:context?.purpose==='archive'&&d.coverage.dialogue===true&&d.coverage.metadata!==false&&m.archiveStateKnown===true&&m.projectMembershipKnown===true?context.normalizerVersion||null:null};
  return validHeadSummary(summary)?summary:null;
 }
 // @historical-begin
 // Historical entry points remain aliases, not implementations. Production
 // composition registers the backend separately; new callers use the registry.
 const compatibility=()=>root.CAEVaultV2Dialogue;
 // @historical-end
 root.CAEArchiveStoragePort=Object.freeze({backendRegistry,createArtifactStorage,STORAGE_PROFILES,profileStatus,headSummary,validHeadSummary,generationSummary,validGenerationSummary,SCHEMA,identity,sameIdentity:same,recordIdentity,referencesComplete,capture,manualProjection,checkpoint,decodeCheckpoint,archive,archiveObserved,observationFromRecord,noOp,semanticEvidence,validSemanticEvidence,compareRevisions,comparisonBlocks,outcomeCode,
 // @historical-begin
  get dialogueBackend(){return compatibility().backend;},vaultV2:(...args)=>compatibility().open(...args),canAppendPartial:(...args)=>compatibility().canAppendPartial(...args),snapshotMetadata:(...args)=>compatibility().snapshotMetadata(...args)
 // @historical-end
 });
 if(typeof module!=='undefined')module.exports=root.CAEArchiveStoragePort;
})(globalThis);
