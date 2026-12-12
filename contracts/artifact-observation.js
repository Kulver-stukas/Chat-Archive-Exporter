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
 function validate(d,{expectedIdentity=null,verifyHash=true}={}){
  jsonValue(d);
  if(!keys(d,['schema','identity','content','metadata','coverage','elements','relations','extensions','revision'])||d.schema!==SCHEMA)fail('Unsupported observation core.','OBSERVATION_VERSION');
  identity(d.identity);if(expectedIdentity&&!sameIdentity(d.identity,expectedIdentity))fail('Artifact scope changed.','OBSERVATION_SCOPE');
  if(!keys(d.content,['type','version','data'])||!type(d.content.type)||!version(d.content.version)||!obj(d.metadata))fail('Invalid typed content.');
  if(!keys(d.coverage,dimensions)||dimensions.some(k=>d.coverage[k]!==null&&typeof d.coverage[k]!=='boolean'))fail('Invalid independent coverage.');
  for(const r of [d.elements,d.relations,d.extensions])if(!Array.isArray(r)||r.length>MAX_RECORDS)fail('Observation record limit.','OBSERVATION_LIMIT');
  const ids=new Set();function add(x){if(ids.has(x.id))fail('Duplicate address.');ids.add(x.id);}
  for(const e of d.elements){if(!typed(e))fail('Invalid typed element.');add(e);}
  for(const e of d.extensions){if(!typed(e,['ownership'])||!['provider','local','presentation'].includes(e.ownership))fail('Invalid typed extension.');add(e);}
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
 const api=Object.freeze({SCHEMA,MAX_JSON,dimensions,identity,sameIdentity,canonical,digest,make,validate,requireKnown,parse,serialize,editTitle});
 root.CAEArtifactObservation=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
