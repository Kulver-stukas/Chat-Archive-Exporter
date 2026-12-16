/* Capability declarations are implementation facts, never authority. This
 * module is pure: callers supply verified context, registered services and
 * observations. User policy has its own schema and is never rewritten by an
 * access failure. Unknown vocabulary is retained as inert data. */
(function(root){'use strict';
 const SCHEMA='cae.provider-capabilities.v1',EFFECTIVE_SCHEMA='cae.effective-capabilities.v1',POLICY_SCHEMA='cae.capability-policy.v1';
 const support=Object.freeze(['implemented','not_implemented','unsupported','unknown']);
 const coverage=Object.freeze(['complete','partial','unknown','not_applicable']);
 const readiness=Object.freeze(['ready','verification_required','restricted','waiting','blocked','unavailable']);
 const facetStates=['supported','not_implemented','unsupported','unknown'];
 const providerPattern=/^[a-z][a-z0-9_-]{0,63}$/,featurePattern=/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/,namePattern=/^[a-z][a-z0-9_]{0,63}$/;
 const evidencePattern=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/,codePattern=/^[A-Z][A-Z0-9_]{0,63}$/;
 const own=(o,k)=>!!o&&Object.hasOwn(o,k),record=x=>{if(!x||typeof x!=='object'||Array.isArray(x))return false;const p=Object.getPrototypeOf(x);return p===null||Object.getPrototypeOf(p)===null&&Object.getOwnPropertyDescriptor(p,'constructor')?.value?.name==='Object';};
 const catalog=()=>root.CAECapabilityCatalog.features,admitted=new WeakMap();
 const opaque=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\x00-\x1f\x7f]/.test(x);
 const epoch=x=>opaque(x)||Number.isSafeInteger(x)&&x>=0;
 function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
 function json(input){let nodes=0;const seen=new Set();function copy(x,depth){
  if(++nodes>30000||depth>20)throw Error('Data limit exceeded.');
  if(x===null||typeof x==='boolean'||typeof x==='string'&&x.length<=32768||typeof x==='number'&&Number.isFinite(x))return x;
  if(typeof x!=='object'||seen.has(x)||!Array.isArray(x)&&!record(x)||Object.getOwnPropertySymbols(x).length)throw Error('Plain JSON data required.');
  if(Array.isArray(x)&&(x.length>30000||Object.keys(x).length!==x.length||Array.from({length:x.length},(_,i)=>i).some(i=>!own(x,i))))throw Error('Dense JSON arrays required.');
  seen.add(x);const out=Array.isArray(x)?[]:{};
  for(const key of Object.keys(x)){if(['__proto__','constructor','prototype'].includes(key)||Object.getOwnPropertyDescriptor(x,key)?.get||Object.getOwnPropertyDescriptor(x,key)?.set)throw Error('Unsafe data member.');out[key]=copy(x[key],depth+1);}
  seen.delete(x);return out;
 }return copy(input,0);}
 function fail(code,message){return Object.assign(Error(message),{code});}
 function keys(o,allowed){return Object.keys(o).every(k=>allowed.includes(k));}
 function names(o,limit,pattern){return record(o)&&Object.keys(o).length<=limit&&Object.keys(o).every(k=>k.length<=128&&pattern.test(k));}
 function validateDeclaration(input,registration={}){
  const errors=[],unknownFeatures=[],error=(code,path)=>errors.push({code,path});let d;
  try{d=json(input);}catch{error('INVALID_JSON','');return {ok:false,errors,unknownFeatures,declaration:null};}
  if(!record(d)||!keys(d,['schema','provider','features','extensions','native_document_types','native_document_acquisition']))error('INVALID_ENVELOPE','');
  if(d?.schema!==SCHEMA)error('UNKNOWN_SCHEMA','schema');
  if(typeof d?.provider!=='string'||!providerPattern.test(d.provider)||registration.provider!==undefined&&registration.provider!==d.provider)error('PROVIDER_MISMATCH','provider');
  if(!names(d?.features,512,featurePattern))error('INVALID_FEATURES','features');
  if(own(d,'extensions')&&!names(d.extensions,64,/^x\.[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/))error('INVALID_EXTENSIONS','extensions');
  // Type knowledge is non-executable provider evidence. An acquisition row
  // is an independent adapter implementation fact, never a grant or proof of bytes.
  if(errors.length)return {ok:false,errors,unknownFeatures,declaration:null};
  const types=d.native_document_types,acquisition=d.native_document_acquisition;
  if(own(d,'native_document_types')){
   if(!names(types,128,namePattern))error('INVALID_DOCUMENT_TYPES','native_document_types');
   else for(const [kind,t] of Object.entries(types)){
    const p='native_document_types.'+kind;
    if(!record(t)||!keys(t,['presence','evidence'])||t.presence!=='observed'||!Array.isArray(t.evidence)||!t.evidence.length||t.evidence.length>32||new Set(t.evidence).size!==t.evidence.length||t.evidence.some(e=>typeof e!=='string'||!evidencePattern.test(e)||!own(registration.evidence,e)))error('INVALID_DOCUMENT_TYPE_EVIDENCE',p);
   }
  }
  if(own(d,'native_document_acquisition')){
   if(!names(acquisition,128,namePattern))error('INVALID_DOCUMENT_ACQUISITION','native_document_acquisition');
   else for(const [kind,a] of Object.entries(acquisition)){
    const p='native_document_acquisition.'+kind,states=['implemented','not_implemented','unknown'];
    if(!own(types,kind)||!record(a)||!keys(a,['identify','representation','original'])||!states.includes(a.identify)||!states.includes(a.representation)||!['not_implemented','unknown'].includes(a.original))error('INVALID_DOCUMENT_ACQUISITION',p);
    else if(a.identify==='implemented'&&!registration.operations?.includes('observeConversation')||a.representation==='implemented'&&(a.identify!=='implemented'||d.features?.['resources.native_documents']?.support!=='implemented'))error('DOCUMENT_ACQUISITION_HOOK_UNREGISTERED',p);
   }
  }
  if(errors.length)return {ok:false,errors,unknownFeatures,declaration:null};
  const features=catalog();
  for(const [id,f]of Object.entries(d.features)){
   const p='features.'+id,definition=own(features,id)?features[id]:null;
   if(!definition)unknownFeatures.push(id);
   if(!record(f)||!keys(f,['support','coverage','facets','options','evidence'])){error('INVALID_FEATURE',p);continue;}
   if(!support.includes(f.support))error('INVALID_SUPPORT',p+'.support');
   if(own(f,'coverage')&&!coverage.includes(f.coverage))error('INVALID_COVERAGE',p+'.coverage');
   f.coverage=f.coverage||'unknown';
   if(own(f,'facets')){
    if(!names(f.facets,128,namePattern))error('INVALID_FACETS',p+'.facets');
    else for(const [name,state]of Object.entries(f.facets)){
     if(!facetStates.includes(state)||f.support!=='implemented'&&state==='supported')error('INVALID_FACET_STATE',p+'.facets.'+name);
     if(definition&&!(definition.facets||[]).includes(name))error('UNKNOWN_FACET',p+'.facets.'+name);
    }
   }
   if(own(f,'options')){
    if(!names(f.options,32,namePattern))error('INVALID_OPTIONS',p+'.options');
    else for(const [name,values]of Object.entries(f.options)){
     if(f.support!=='implemented'||!Array.isArray(values)||!values.length||values.length>32||new Set(values).size!==values.length||values.some(v=>typeof v!=='string'||!namePattern.test(v)))error('INVALID_OPTIONS',p+'.options.'+name);
     else if(definition&&(!own(definition.options||{},name)||values.some(v=>!definition.options[name].includes(v))))error('UNKNOWN_MODE',p+'.options.'+name);
    }
   }
   if(own(f,'evidence')&&(!Array.isArray(f.evidence)||f.evidence.length>128||new Set(f.evidence).size!==f.evidence.length||f.evidence.some(e=>typeof e!=='string'||!evidencePattern.test(e))))error('INVALID_EVIDENCE',p+'.evidence');
   if(['implemented','unsupported'].includes(f.support)&&(!Array.isArray(f.evidence)||!f.evidence.length))error('EVIDENCE_REQUIRED',p+'.evidence');
   if(definition&&Array.isArray(f.evidence)&&f.evidence.some(e=>!own(registration.evidence,e)))error('EVIDENCE_UNREGISTERED',p+'.evidence');
   if(!definition)continue;
   if(definition.owner==='common'&&f.support==='implemented')error('DERIVED_FEATURE_DECLARATION',p);
   if(f.support==='implemented'){
    for(const name of Object.keys(definition.options||{}))if(!f.options?.[name]?.length)error('MODE_REQUIRED',p+'.options.'+name);
    const hooks=definition.hooks||[];
    if(hooks.length&&!hooks.some(group=>group.every(op=>registration.operations?.includes(op))))error('HOOK_UNREGISTERED',p);
    for(const dependency of definition.dependencies||[])if(features[dependency]?.owner!=='common'&&d.features[dependency]?.support!=='implemented')error('DEPENDENCY_UNAVAILABLE',p+'.'+dependency);
    if(definition.anyDependencies?.length&&!definition.anyDependencies.some(group=>group.every(dep=>features[dep]?.owner==='common'||d.features[dep]?.support==='implemented')))error('DEPENDENCY_UNAVAILABLE',p);
   }
  }
  if(errors.length)return {ok:false,errors,unknownFeatures,declaration:null};
  freeze(d);admitted.set(d,{operations:[...(registration.operations||[])]});
  return {ok:true,errors,unknownFeatures:freeze(unknownFeatures),declaration:d};
 }
 function normalize(d,registration){const r=validateDeclaration(d,registration);if(!r.ok)throw Object.assign(fail('CAPABILITY_DECLARATION_INVALID','Invalid capability declaration: '+r.errors.map(e=>e.code+' ('+e.path+')').join(', ')),{errors:r.errors});return r.declaration;}
 function nativeDocumentType(d,kind){requireAdmitted(d);const t=own(d.native_document_types,kind)?d.native_document_types[kind]:null;return freeze({presence:t?'observed':'unknown',evidence:t?[...t.evidence]:[],acquisition:own(d.native_document_acquisition,kind)?{...d.native_document_acquisition[kind]}:{identify:t?'not_implemented':'unknown',representation:t?'not_implemented':'unknown',original:t?'not_implemented':'unknown'}});}
 function requireAdmitted(d){if(!admitted.has(d))throw fail('CAPABILITY_DECLARATION_INVALID','An admitted capability declaration is required.');}
 function validateHooks(d,implementation){requireAdmitted(d);for(const [id,f]of Object.entries(d.features)){const def=catalog()[id];if(f.support!=='implemented'||!def||(def.hooks||[]).length===0)continue;if(!def.hooks.some(group=>group.every(op=>admitted.get(d).operations.includes(op)&&typeof implementation?.[op]==='function')))throw fail('CAPABILITY_HOOK_UNAVAILABLE','Capability implementation hook unavailable: '+id);}for(const [kind,a] of Object.entries(d.native_document_acquisition||{}))if(a.identify==='implemented'&&typeof implementation?.observeConversation!=='function')throw fail('CAPABILITY_HOOK_UNAVAILABLE','Native document identity hook unavailable: '+kind);return true;}
 function sameContext(a,b){return !!a&&!!b&&a.provider===b.provider&&a.account_id===b.account_id&&a.context_epoch===b.context_epoch;}
 function observationError(error){
  const c=error?.code,s=error?.httpStatus;
  if(s===403||c==='PLAN_RESTRICTED')return {readiness:'restricted',reason:s===403?'HTTP_403':'PLAN_RESTRICTED',requires_action:false};
  if(s===401||['AUTH_REQUIRED','WORKSPACE_CHANGED','WORKSPACE_UNVERIFIED','SESSION_TIMEOUT'].includes(c))return {readiness:'verification_required',reason:s===401?'AUTH_REQUIRED':c,requires_action:true};
  if(['VAULT_PERMISSION_REQUIRED','VAULT_ACCESS_DENIED','VAULT_CHANGED','VAULT_STALE'].includes(c))return {readiness:'blocked',reason:c,requires_action:true};
  if(s===429||['WAIT_TAB','TAB_UNAVAILABLE','BRIDGE_UNAVAILABLE','NETWORK_ERROR','API_COOLDOWN','VAULT_BUSY','ALARM_NOT_ARMED'].includes(c))return {readiness:'waiting',reason:s===429?'API_COOLDOWN':c,requires_action:false};
  return {readiness:'waiting',reason:'OBSERVATION_UNAVAILABLE',requires_action:false};
 }
 function resolve(d,{context={},services={},storage={},observations=null}={}){
  requireAdmitted(d);const definitions=catalog(),out={},pending=new Set();
  const scopedContext=context.provider===d.provider&&opaque(context.account_id)&&epoch(context.context_epoch),validContext=context.verified===true&&scopedContext;
  const stale=observations!==null&&!sameContext(context,observations);
  const registered=name=>own(services,name)&&(services[name]===true||own(services[name],'registered')&&services[name].registered===true);
  function entry(id){
   if(own(out,id))return out[id];if(pending.has(id))throw Error('Cyclic capability dependency.');pending.add(id);
   const def=definitions[id],decl=own(d.features,id)?d.features[id]:null;
   if(!def){pending.delete(id);return out[id]={support:'unknown',declared_support:decl?.support||'unknown',readiness:'unavailable',reason:'FEATURE_UNREGISTERED',requires_action:false,declared_coverage:decl?.coverage||'unknown',observed_coverage:'unknown',verified_empty:false,options:{}};}
   const deps=(def.dependencies||[]).map(entry),alternatives=(def.anyDependencies||[]).map(group=>group.map(entry));
   const missingService=(def.services||[]).find(s=>!registered(s));
   const incompatible=def.storage&&storage.compatible!==true;
   const fileIdentity=id==='vault.trash.files'&&(storage.localResourceTrash!==true||storage.maintenanceIdentity!==true);
   const dependenciesSupported=deps.every(x=>x.support==='implemented')&&(!alternatives.length||alternatives.some(xs=>xs.every(x=>x.support==='implemented')));
   const common=def.owner==='common',implemented=common?!missingService&&!incompatible&&!fileIdentity&&dependenciesSupported:decl?.support==='implemented';
   const f={support:common?(implemented?'implemented':'not_implemented'):decl?.support||'unknown',readiness:'unavailable',reason:null,requires_action:false,
    declared_coverage:decl?.coverage||'unknown',observed_coverage:'unknown',verified_empty:false,options:json(decl?.options||{})};
   out[id]=f;pending.delete(id);
   const unavailable=reason=>{f.reason=reason;return f;};
   if(!implemented)return unavailable(fileIdentity?'STORAGE_IDENTITY_UNAVAILABLE':missingService&&common?'SERVICE_UNAVAILABLE':incompatible&&common?'STORAGE_INCOMPATIBLE':!dependenciesSupported&&common?'DEPENDENCY_UNAVAILABLE':({unknown:'CAPABILITY_UNKNOWN',not_implemented:'NOT_IMPLEMENTED',unsupported:'UNSUPPORTED'}[f.support]||'CAPABILITY_UNKNOWN'));
   if(missingService)return unavailable('SERVICE_UNAVAILABLE');
   if(incompatible)return unavailable('STORAGE_INCOMPATIBLE');
   if(fileIdentity)return unavailable('STORAGE_IDENTITY_UNAVAILABLE');
   if(!dependenciesSupported)return unavailable('DEPENDENCY_UNAVAILABLE');
   const hasObservation=!stale&&own(observations?.features,id);let observation=null;
   if(hasObservation)try{observation=json(observations.features[id]);}catch{observation={readiness:'blocked',reason:'OBSERVATION_INVALID',requires_action:false};}
   if(!validContext||stale){
    f.readiness='verification_required';f.reason=stale?'CONTEXT_CHANGED':'WORKSPACE_UNVERIFIED';f.requires_action=true;
    // A failed fresh verification may report a scoped transient/restriction
    // reason, but can never establish ready or expose an account-bound result.
    if(!stale&&scopedContext&&record(observation)&&['waiting','restricted','blocked','verification_required'].includes(observation.readiness)&&codePattern.test(observation.reason||'')){
     f.readiness=observation.readiness;f.reason=observation.reason;f.requires_action=observation.requires_action===true;
    }
    return f;
   }
   if(def.vault&&(storage.bound!==true||storage.permission!=='granted')){f.readiness='blocked';f.reason='VAULT_PERMISSION_REQUIRED';f.requires_action=true;return f;}
   if(def.vault&&storage.rootCompatible!==true){f.readiness='blocked';f.reason=storage.rootCompatible===false?'VAULT_INCOMPATIBLE':'VAULT_UNVERIFIED';f.requires_action=true;return f;}
   if(def.registration&&storage.registered!==true){f.readiness='blocked';f.reason='VAULT_WORKSPACE_UNREGISTERED';f.requires_action=true;return f;}
   f.readiness='ready';
   if(hasObservation){
    if(!record(observation)||own(observation,'readiness')&&!readiness.includes(observation.readiness)||own(observation,'coverage')&&!coverage.includes(observation.coverage)||own(observation,'requires_action')&&typeof observation.requires_action!=='boolean'||own(observation,'complete')&&typeof observation.complete!=='boolean'||own(observation,'item_count')&&(!Number.isSafeInteger(observation.item_count)||observation.item_count<0)){
     f.readiness='blocked';f.reason='OBSERVATION_INVALID';return f;
    }
    if(readiness.includes(observation.readiness))f.readiness=observation.readiness;
    f.reason=typeof observation.reason==='string'&&codePattern.test(observation.reason)?observation.reason:null;
    f.requires_action=observation.requires_action===true;
    f.observed_coverage=coverage.includes(observation.coverage)?observation.coverage:'unknown';
    if(Number.isSafeInteger(observation.item_count)&&observation.item_count>=0)f.item_count=observation.item_count;
    f.verified_empty=f.readiness==='ready'&&f.observed_coverage==='complete'&&observation.complete===true&&f.item_count===0;
    if(own(observation,'options')){
     if(!record(observation.options)||Object.entries(observation.options).some(([name,values])=>!own(f.options,name)||!Array.isArray(values)||new Set(values).size!==values.length||values.some(v=>!f.options[name].includes(v)))){f.readiness='blocked';f.reason='OBSERVATION_INVALID';f.requires_action=false;f.verified_empty=false;}
     else for(const [name,values]of Object.entries(observation.options))f.options[name]=[...values];
    }
   }
   // An observation cannot override an unavailable prerequisite. This aggregate
   // discovery result reports whether any selection path exists; the active
   // controller still verifies the exact current/list selection independently.
   const unavailableDependency=deps.find(x=>x.readiness!=='ready')||(!alternatives.length||alternatives.some(xs=>xs.every(x=>x.readiness==='ready'))?null:alternatives.flat().find(x=>x.readiness!=='ready'));
   if(unavailableDependency){f.readiness=unavailableDependency.readiness;f.reason=unavailableDependency.reason||'DEPENDENCY_UNAVAILABLE';f.requires_action=unavailableDependency.requires_action;f.verified_empty=false;}
   return f;
  }
  for(const id of [...Object.keys(definitions),...Object.keys(d.features)])entry(id);
  return freeze({schema:EFFECTIVE_SCHEMA,provider:d.provider,account_id:validContext?context.account_id:null,context_epoch:epoch(context.context_epoch)?context.context_epoch:null,observed_at:typeof context.observed_at==='string'&&Number.isFinite(Date.parse(context.observed_at))?context.observed_at:null,features:out});
 }
 function assertOptions(d,id,options={}){
  requireAdmitted(d);const f=own(catalog(),id)&&d.features[id];
  if(f?.support!=='implemented'||!record(options)||Object.entries(options).some(([k,v])=>!own(f.options,k)||!f.options[k].includes(v)))throw fail('CAPABILITY_MODE_UNAVAILABLE','Selected capability mode is unavailable.');
  return true;
 }
 function normalizePolicy(input){let p;try{p=json(input);}catch{throw fail('CAPABILITY_POLICY_INVALID','Plain capability policy data required.');}
  if(!record(p)||!keys(p,['schema','provider','account_id','features'])||p.schema!==POLICY_SCHEMA||!providerPattern.test(p.provider||'')||!opaque(p.account_id)||!names(p.features,512,featurePattern))throw fail('CAPABILITY_POLICY_INVALID','Invalid capability policy scope.');
  for(const f of Object.values(p.features))if(!record(f)||!keys(f,['enabled','options'])||typeof f.enabled!=='boolean'||own(f,'options')&&(!names(f.options,32,namePattern)||Object.values(f.options).some(v=>typeof v!=='string'||!namePattern.test(v))))throw fail('CAPABILITY_POLICY_INVALID','Invalid capability policy choice.');
  return freeze(p);
 }
 function evaluatePolicy(effective,input){const policy=normalizePolicy(input),features={},bound=effective?.schema===EFFECTIVE_SCHEMA&&effective.provider===policy.provider&&effective.account_id===policy.account_id;
  for(const [id,choice]of Object.entries(policy.features)){
   const f=own(effective?.features,id)?effective.features[id]:null;
   const choices=choice.options||{},modes=f?.options||{};
   let reason=!bound?'POLICY_SCOPE_MISMATCH':!f||f.support!=='implemented'?f?.reason||'CAPABILITY_UNKNOWN':null;
   if(!reason&&Object.entries(choices).some(([name,value])=>!own(modes,name)||!modes[name].includes(value)))reason='POLICY_MODE_UNAVAILABLE';
   if(!reason&&Object.keys(modes).some(name=>!own(choices,name)))reason='POLICY_OPTION_REQUIRED';
   if(!reason&&f.readiness!=='ready')reason=f.reason||'CAPABILITY_UNAVAILABLE';
   features[id]={enabled:choice.enabled,active:choice.enabled&&!reason,reason};
  }
  return freeze({schema:'cae.capability-policy-evaluation.v1',policy,features});
 }
 // Old booleans describe implemented paths only. Which compatibility selector
 // exists (e.g. pollingMonitoring) is preserved, not inferred for another port.
 const legacyMap=freeze({conversations:['inventory.chats'],projects:['inventory.projects'],customGpts:['inventory.containers.gpts'],library:['inventory.resources'],images:['resources.originals'],configuration:['configuration.account'],schedules:['configuration.schedules'],backgroundMonitoring:['monitor.chats'],selectiveExport:['conversation.read','conversation.current'],originals:['resources.originals'],visibleThinking:['conversation.thinking.visible'],current:['conversation.current'],libraryInventory:['inventory.resources'],manualMarkdown:['conversation.read'],vault:['conversation.read'],resourceArchive:['resources.originals'],monitoring:['monitor.chats'],pollingMonitoring:['monitor.chats']});
 function compatibilityFlags(d,flags={}){requireAdmitted(d);const out={};for(const [name,value]of Object.entries(flags)){if(!own(legacyMap,name)||typeof value!=='boolean')throw fail('CAPABILITY_COMPATIBILITY_INVALID','Unknown compatibility flag.');out[name]=value&&legacyMap[name].every(id=>d.features[id]?.support==='implemented');}return freeze(out);}
 // Availability is a compatibility projection, not support or authorization.
 function compatibilityAvailability(f){return f?.support==='unsupported'?'unsupported':f?.support==='not_implemented'?'not_implemented':f?.support!=='implemented'?'unknown':f.readiness==='restricted'?'plan_restricted':f.readiness==='ready'?'available':'unknown';}
 const api=Object.freeze({SCHEMA,EFFECTIVE_SCHEMA,POLICY_SCHEMA,support,coverage,readiness,normalize,validateDeclaration,validateHooks,nativeDocumentType,resolve,sameContext,observationError,assertOptions,normalizePolicy,evaluatePolicy,compatibilityFlags,compatibilityAvailability});
 root.CAECapabilities=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
