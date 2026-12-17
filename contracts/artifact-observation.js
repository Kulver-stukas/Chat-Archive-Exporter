/* Provider-independent typed observation INPUT to CSD. No Vault format change.
 * The legacy CSD semantic-v2 codec and its hash rules remain authoritative
 * for existing documents; this core is independently versioned. */
(function(root){'use strict';
 const SCHEMA='cae.artifact-observation.v1',MAX_JSON=24*1024*1024,MAX_RECORDS=40000;
 const fail=(m,code='OBSERVATION_INVALID')=>{throw Object.assign(Error(m),{code});};
 const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const opaque=x=>typeof x==='string'&&x.length>0&&x.length<=512&&!/[\x00-\x1f\x7f]/.test(x);
 const type=x=>typeof x==='string'&&x.length<=160&&/^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*)+$/.test(x);
 const version=x=>Number.isSafeInteger(x)&&x>=1;
 const keys=(x,required,optional=[])=>obj(x)&&required.every(k=>Object.hasOwn(x,k))&&Object.keys(x).every(k=>required.includes(k)||optional.includes(k));
 const copy=x=>JSON.parse(JSON.stringify(x)),cmp=(a,b)=>a<b?-1:a>b?1:0;
 function jsonValue(v){let count=0,size=0;function walk(x,d){if(d>64||++count>1000000)fail('Observation structure limit.','OBSERVATION_LIMIT');
  if(x===null||typeof x==='boolean')return;if(typeof x==='string'){size+=x.length;if(size>MAX_JSON)fail('Observation text limit.','OBSERVATION_LIMIT');return;}
  if(typeof x==='number'&&Number.isFinite(x))return;if(Array.isArray(x)){for(const y of x)walk(y,d+1);return;}
  if(!obj(x))fail('Non-JSON value.');for(const [k,y]of Object.entries(x)){size+=k.length;walk(y,d+1);}
 }walk(v,0);if(JSON.stringify(v).length>MAX_JSON)fail('Observation JSON limit.','OBSERVATION_LIMIT');return v;}
 function canonical(v){if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(obj(v))return '{'+Object.keys(v).sort(cmp).map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';return JSON.stringify(v);}
 function digest(v){const H=root.ChatArchiveHash||(typeof require==='function'?require('../lib/hash.js'):null);if(!H)fail('Hash helper unavailable.','OBSERVATION_HASH');return H.hex(new TextEncoder().encode(canonical(v)));}
 function identity(x){if(!keys(x,['providerId','workspaceId','kind','artifactId','namespace'])||typeof x.providerId!=='string'||!/^[a-z][a-z0-9_-]{0,63}$/.test(x.providerId)||!opaque(x.workspaceId)||!type(x.kind)||!opaque(x.artifactId)||x.namespace!==null&&!opaque(x.namespace))fail('Invalid scoped artifact identity.');return x;}
 const sameIdentity=(a,b)=>canonical(identity(a))===canonical(identity(b));
 const dimensions=Object.freeze(['dialogue','graph','references','inventory','originals','metadata']);
 function typed(x,extra=[]){return keys(x,['id','type','version','data','requiredFor',...extra])&&opaque(x.id)&&type(x.type)&&version(x.version)&&Array.isArray(x.requiredFor)&&x.requiredFor.length<=32&&new Set(x.requiredFor).size===x.requiredFor.length&&x.requiredFor.every(opaque);}
 function address(x,doc,ids){
  if(keys(x,['kind','elementId'])&&x.kind==='local'){if(!ids.has(x.elementId))fail('Dangling local address.');return;}
  if(!keys(x,['kind','identity','revisionId','elementId'])||x.kind!=='artifact'||x.revisionId!==null&&!opaque(x.revisionId)||x.elementId!==null&&!opaque(x.elementId))fail('Invalid qualified address.');
  const t=identity(x.identity);if(t.providerId!==doc.identity.providerId||t.workspaceId!==doc.identity.workspaceId)fail('Cross-scope relation not admitted.','OBSERVATION_SCOPE');
  if(sameIdentity(t,doc.identity)&&x.elementId!==null&&x.revisionId===null&&!ids.has(x.elementId))fail('Dangling local artifact address.');
 }
 function semantic(d){const sort=x=>[...x].sort((a,b)=>cmp(a.id,b.id));return digest({schema:d.schema,identity:d.identity,content:d.content,metadata:d.metadata,coverage:d.coverage,elements:sort(d.elements),relations:sort(d.relations.filter(x=>x.ownership==='provider')),extensions:sort(d.extensions.filter(x=>x.ownership==='provider'))});}
 // Local revisions deliberately use the existing local-owned extension
 // lane: no provider variant, path or semantic-hash change.
 const LOCAL_REVISION='cae.conversation.local_revision',LOCAL_DOCUMENT='cae.conversation.local_document_revision',MAX_LOCAL_TEXT=8*1024*1024;
 const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
 const textDigest=s=>(root.ChatArchiveHash||(typeof require==='function'?require('../lib/hash.js'):null)).hex(new TextEncoder().encode(s));
 const localType=t=>t===LOCAL_REVISION||t===LOCAL_DOCUMENT;
 const localId=(i,t,d)=>'local-'+digest([i,t,Object.fromEntries(Object.entries(d).filter(([k])=>k!=='observedAt'))]);
 function localRevision(i,t,data){
  if(!localType(t))fail('Unknown local revision type.');
  return {id:localId(i,t,data),type:t,version:1,ownership:'local',requiredFor:[],data};
 }
 function validateLocalRevisions(doc){
  const rows=doc.extensions.filter(x=>localType(x.type)&&x.version===1),byId=new Map(rows.map(x=>[x.id,x]));
  for(const x of rows){
   const d=x.data,b=d?.base;
   if(doc.identity.kind!=='cae.conversation'||x.ownership!=='local'||x.requiredFor.length||!keys(d,['base','fileSha256','observedAt','markdown',...(x.type===LOCAL_REVISION?['parent','priorTextSha256']:['reason'])])||
      !hex(d.fileSha256)||typeof d.observedAt!=='string'||!Number.isFinite(Date.parse(d.observedAt))||typeof d.markdown!=='string'||new TextEncoder().encode(d.markdown).length>MAX_LOCAL_TEXT||x.id!==localId(doc.identity,x.type,d))fail('Invalid local revision.');
   if(x.type===LOCAL_REVISION){
    if(!keys(b,['revision','leaf','elementId','variantId'])||!opaque(b.revision)||!opaque(b.leaf)||!opaque(b.elementId)||!hex(b.variantId)||!hex(d.priorTextSha256)||d.parent!==null&&!opaque(d.parent))fail('Invalid local revision base.');
    if(d.parent!==null){const p=byId.get(d.parent);if(!p||p.type!==LOCAL_REVISION||p.data.base.elementId!==b.elementId||p.data.base.variantId!==b.variantId)fail('Invalid local revision parent.');}
   }else if(!keys(b,['revision','leaf'])||!opaque(b.revision)||!opaque(b.leaf)||!['ambiguous_structure','ambiguous_target'].includes(d.reason)||d.fileSha256!==textDigest(d.markdown))fail('Invalid local document revision.');
  }
  // Bound traversal and reject a cycle without trusting timestamps.
  const done=new Set();
  for(const r of rows){let x=r;const active=new Set();while(x&&x.type===LOCAL_REVISION&&!done.has(x.id)){if(active.has(x.id))fail('Cyclic local revisions.');active.add(x.id);x=byId.get(x.data.parent);}for(const k of active)done.add(k);}
 }
 function validate(d,{expectedIdentity=null,verifyHash=true}={}){
  jsonValue(d);
  if(!keys(d,['schema','identity','content','metadata','coverage','elements','relations','extensions','revision'])||d.schema!==SCHEMA)fail('Unsupported observation core.','OBSERVATION_VERSION');
  identity(d.identity);if(expectedIdentity&&!sameIdentity(d.identity,expectedIdentity))fail('Artifact scope changed.','OBSERVATION_SCOPE');
  if(!keys(d.content,['type','version','data'])||!type(d.content.type)||!version(d.content.version)||!obj(d.metadata))fail('Invalid typed content.');
  if(!keys(d.coverage,dimensions)||dimensions.some(k=>d.coverage[k]!==null&&typeof d.coverage[k]!=='boolean'))fail('Invalid independent coverage.');
  for(const r of [d.elements,d.relations,d.extensions])if(!Array.isArray(r)||r.length>MAX_RECORDS)fail('Observation record limit.','OBSERVATION_LIMIT');
  const ids=new Set();function add(x){if(ids.has(x.id))fail('Duplicate address.');ids.add(x.id);}
  for(const e of d.elements){if(!typed(e))fail('Invalid typed element.');add(e);}
  for(const e of d.extensions){if(!typed(e,['ownership'])||!['provider','local','presentation'].includes(e.ownership))fail('Invalid typed extension.');if(e.type===FRAGMENT&&e.version===1){if(!keys(e.data,['leaf','variantId','fragment'])||!opaque(e.data.leaf)||!opaque(e.data.variantId)||e.ownership!=='provider'||e.requiredFor.length)fail('Invalid source fragment extension.');validateSourceFragments([e.data.fragment]);}add(e);}
  validateLocalRevisions(d);
  const targets=new Set(ids);
  for(const r of d.relations){if(!typed(r,['from','target','ownership'])||!['provider','local','presentation'].includes(r.ownership))fail('Invalid typed relation.');add(r);if(r.from!==null&&!targets.has(r.from))fail('Dangling source address.');address(r.target,d,targets);}
  const r=d.revision;if(!keys(r,['providerUpdated','hashVersion','semanticSha256'])||r.providerUpdated!==null&&typeof r.providerUpdated!=='string'||r.hashVersion!==1||!/^[a-f0-9]{64}$/.test(r.semanticSha256||''))fail('Unsupported observation hash rules.','OBSERVATION_VERSION');
  if(verifyHash&&semantic(d)!==r.semanticSha256)fail('Observation semantic digest mismatch.','OBSERVATION_HASH');return d;
 }
 function make({identity:i,content,metadata={},coverage,elements=[],relations=[],extensions=[],providerUpdated=null}){
  const value={schema:SCHEMA,identity:i,content,metadata,coverage,elements,relations,extensions,revision:{providerUpdated,hashVersion:1,semanticSha256:'0'.repeat(64)}};jsonValue(value);const d=copy(value);
  validate(d,{verifyHash:false});d.revision.semanticSha256=semantic(d);return validate(d);
 }
 function requireKnown(d,op,supports){validate(d);for(const r of [...d.elements,...d.relations,...d.extensions])if(r.requiredFor.includes(op)&&!supports(r.type,r.version))fail('Unsupported required observation semantics.','OBSERVATION_UNSUPPORTED');return d;}
 function parse(text,options){if(typeof text!=='string'||text.length>MAX_JSON)fail('Observation JSON limit.','OBSERVATION_LIMIT');let d;try{d=JSON.parse(text);}catch{fail('Malformed observation JSON.');}return validate(d,options);}
 const serialize=d=>JSON.stringify(validate(d))+'\n';
 // A restricted cross-version edit control; not general Vault write authority.
 function editTitle(d,title,supports=()=>false){requireKnown(d,'edit_metadata',supports);if(typeof title!=='string'||title.length>4096)fail('Invalid title.');const out=copy(d);out.metadata.title=title;out.revision.semanticSha256=semantic(out);return validate(out);}
 // Only the adapters classify provider fields. This contract admits a bounded
 // occurrence location and a closed disposition vocabulary, never raw input.
 const FRAGMENT='cae.conversation.source_fragment',FRAGMENT_LINK='cae.conversation.has_source_fragment',FRAGMENT_NOTICE='[Content not interpreted]',MAX_FRAGMENTS=256;
 const fragmentReasons={unresolved:['unsupported_part','invalid_part','size_limit','not_admitted'],retained:['no_decoder'],excluded:['policy_excluded']};
 const fixtureLabel=x=>typeof x==='string'&&/^CAE_FIXTURE_[A-Z0-9_]{1,64}$/.test(x);
 function sourceFragment(ordinal,disposition,reason,label){
  const value={ordinal:[...ordinal],disposition,reason,provenance:'provider_part'};
  if(disposition==='retained')value.representation={type:'cae.fixture.visible_label',version:1,label};
  return validateSourceFragments([value])[0];
 }
 function validateSourceFragments(values){
  if(!Array.isArray(values)||values.length>MAX_FRAGMENTS)fail('Source fragment record limit.','OBSERVATION_LIMIT');
  const seen=new Set();let prior=null;
  for(const v of values){
   if(!keys(v,['ordinal','disposition','reason','provenance'],['representation'])||!Object.hasOwn(fragmentReasons,v.disposition)||!fragmentReasons[v.disposition].includes(v.reason)||v.provenance!=='provider_part'||!Array.isArray(v.ordinal)||!v.ordinal.length||v.ordinal.length>16||!v.ordinal.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=20000))fail('Invalid source fragment.');
   const key=JSON.stringify(v.ordinal);if(seen.has(key))fail('Duplicate source fragment position.');seen.add(key);
   if(prior){let i=0;while(i<prior.length&&i<v.ordinal.length&&prior[i]===v.ordinal[i])i++;if(i===v.ordinal.length||i<prior.length&&prior[i]>v.ordinal[i])fail('Source fragments out of order.');}prior=v.ordinal;
   if(v.disposition==='retained'){const r=v.representation;if(!keys(r,['type','version','label'])||r.type!=='cae.fixture.visible_label'||r.version!==1||!fixtureLabel(r.label))fail('Unadmitted source representation.');}
   else if(Object.hasOwn(v,'representation'))fail('Omitted source cannot retain a value.');
  }return values;
 }
 function pushSourceFragment(values,ordinal,disposition,reason,label){if(values.length>=MAX_FRAGMENTS)fail('Source fragment record limit.','OBSERVATION_LIMIT');values.push(sourceFragment(ordinal,disposition,reason,label));}
 const hasSourceGap=values=>Array.isArray(values)&&values.some(v=>v.disposition!=='excluded');
 // An observed placement may have no acquired body. Provider revision tokens
 // are opaque and never compared/sorted; a representation is not an original.
 const NATIVE_DOCUMENT_NOTICE='[Native document content unavailable; metadata only.]';
 function nativeDocumentEvidence(v){
  if(!keys(v,['providerRevision','representation','original','reason'])||v.providerRevision!==null&&!opaque(v.providerRevision)||!['observed_text','reconstructed_text','metadata_only'].includes(v.representation)||!['not_implemented','not_requested','unknown'].includes(v.original))fail('Invalid native document evidence.');
  if(v.representation==='metadata_only'?!['RETRIEVAL_NOT_IMPLEMENTED','CONTENT_UNAVAILABLE','UNSUPPORTED_REVISION'].includes(v.reason):v.reason!==null)fail('Invalid native document representation reason.');
  return {providerRevision:v.providerRevision,representation:v.representation,original:v.original,reason:v.reason};
 }
 const api=Object.freeze({nativeDocumentEvidence,NATIVE_DOCUMENT_NOTICE,LOCAL_REVISION,LOCAL_DOCUMENT,MAX_LOCAL_TEXT,localType,localRevision,textDigest,SCHEMA,MAX_JSON,dimensions,identity,sameIdentity,canonical,digest,make,validate,requireKnown,parse,serialize,editTitle,FRAGMENT,FRAGMENT_LINK,FRAGMENT_NOTICE,MAX_FRAGMENTS,fixtureLabel,sourceFragment,pushSourceFragment,validateSourceFragments,hasSourceGap});
 root.CAEArtifactObservation=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
