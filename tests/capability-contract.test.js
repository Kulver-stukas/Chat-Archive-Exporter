/* Contract tests use the two installed adapters. Runtime service/observation
 * fixtures are facts supplied to the pure resolver, never simulated providers. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const env=require('./provider-bootstrap').boot({window:{}}),C=env.CAECapabilities,R=env.ChatArchiveProviders;
const plain=x=>JSON.parse(JSON.stringify(x)),clone=plain;
const now='2026-12-07T12:00:00.000Z';
let assertions=0;
function check(name,fn){try{fn();assertions++;}catch(e){e.message=name+': '+e.message;throw e;}}
const registration=d=>({provider:d.id,operations:Array.from(d.operations),evidence:d.capabilityEvidence});
const admitted=d=>C.normalize(clone(d.capabilityDeclaration),registration(d));
const descriptors=R.list(),chat=R.get('chatgpt'),claude=R.get('claude');
const allServices=Object.fromEntries([...new Set(Object.values(env.CAECapabilityCatalog.features).flatMap(f=>Array.from(f.services||[])))].map(k=>[k,true]));
const baseContext=d=>({provider:d.id,account_id:'fixture-account',context_epoch:'view-4',verified:true,observed_at:now});
function runtime(d,patch={}){return {context:baseContext(d),services:{...allServices},storage:{compatible:true,bound:true,permission:'granted',rootCompatible:true,registered:true,localResourceTrash:d.id==='chatgpt',maintenanceIdentity:d.id==='chatgpt'},...patch};}
const declarationError=e=>e?.code==='CAPABILITY_DECLARATION_INVALID';
const rejectChange=(fn,d=chat)=>{const input=clone(d.capabilityDeclaration);fn(input);assert.throws(()=>C.normalize(input,registration(d)),declarationError);};

check('installed declarations are admitted, scoped, immutable data',()=>{
 assert.equal(descriptors.length,2);
 for(const d of descriptors){
  const input=clone(d.capabilityDeclaration),before=JSON.stringify(input),result=C.validateDeclaration(input,registration(d));
  assert.equal(result.ok,true,JSON.stringify(result.errors));
  assert.equal(result.declaration.provider,d.id);assert.equal(result.declaration.schema,'cae.provider-capabilities.v1');
  assert.equal(JSON.stringify(input),before,'validation changed the source declaration');
  const n=result.declaration;
  assert(Object.isFrozen(n)&&Object.isFrozen(n.features)&&Object.isFrozen(n.features['monitor.chats'].options.scope));
  assert.throws(()=>C.resolve(clone(n),runtime(d)),declarationError,'serialized data bypassed admission');
  assert.throws(()=>n.features['monitor.chats'].options.scope.push('unexpected'));
  assert.throws(()=>{n.features['inventory.chats'].support='unsupported';});
  assert.deepEqual(plain(C.compatibilityFlags(n,d.capabilities)),plain(d.capabilities),'legacy installed flags changed');
  for(const [id,f] of Object.entries(n.features)){
   if(['implemented','unsupported'].includes(f.support))for(const evidence of f.evidence){
    assert(Object.hasOwn(d.capabilityEvidence,evidence),id+' has unresolved evidence');
    for(const file of d.capabilityEvidence[evidence].paths)assert(fs.existsSync(path.join(root,file)),id+' evidence path missing: '+file);
   }
  }
 }
 assert.deepEqual(plain(chat.capabilityDeclaration.features['monitor.chats'].options.scope),['active','workspace']);
 assert.deepEqual(plain(claude.capabilityDeclaration.features['monitor.chats'].options.scope),['workspace']);
 for(const d of descriptors)assert.deepEqual(plain(d.capabilityDeclaration.features['monitor.chats'].options.enrollment),['tracked','tracked_and_new','all']);
 assert.equal(claude.capabilityDeclaration.features['inventory.chats'].coverage,'partial');
 assert.equal(claude.capabilityDeclaration.features['inventory.chats'].facets.shared_projects,'unknown');
 assert.equal(claude.capabilityDeclaration.features['inventory.chats'].facets.archived_projects,'unknown');
 assert.notEqual(claude.capabilityDeclaration.features['configuration.schedules'].support,'unsupported');
});

check('research declaration remains unknown, with no inferred execution',()=>{
 const t=JSON.parse(read('docs/specifications/provider-capabilities.research-template.json'));
 const n=C.normalize(t,{provider:t.provider,operations:[],evidence:{}}),e=C.resolve(n,{context:{provider:t.provider,account_id:'fixture',context_epoch:1,verified:true,observed_at:now},services:{},storage:{}});
 assert.equal(e.features['inventory.chats'].support,'unknown');
 assert.notEqual(e.features['inventory.chats'].readiness,'ready');
 assert.notEqual(e.features['monitor.chats'].readiness,'ready');
 assert.equal(e.features['inventory.chats'].verified_empty,false);
});

check('envelope, support, evidence and executable value validation',()=>{
 for(const change of [
  x=>{x.schema='cae.provider-capabilities.v2';},
  x=>{x.provider='OtherProvider';},
  x=>{x.provider='claude';},
  x=>{x.account_id='private-identity';},
  x=>{x.features['inventory.chats'].support='available';},
  x=>{x.features['inventory.chats'].coverage='all';},
  x=>{delete x.features['identity.session'].evidence;},
  x=>{x.features['identity.session'].evidence=[];},
  x=>{x.features['identity.session'].evidence=['E-NOT-REGISTERED'];},
  x=>{const id=x.features['identity.session'].evidence[0];x.features['identity.session'].evidence=[id,id];},
  x=>{x.features['configuration.schedules']={support:'unsupported'};},
  x=>{x.features['inventory.chats'].endpoint='/execute/private';},
  x=>{x.extensions={'x.fixture.execute':()=>true};},
  x=>{x.extensions={'x.fixture.invalid':NaN};},
  x=>{x.extensions={'not_namespaced':{value:true}};},
  x=>{x.extensions={'x.fixture.cycle':x};},
  x=>{x.extensions=JSON.parse('{"x.fixture.value":{"__proto__":{"enabled":true}}}');},
  x=>{x.features['identity.session'].evidence.length++;},
  x=>{x.features['monitor.chats'].options.scope=['active',,'workspace'];},
  x=>{x.extensions={'x.fixture.value':{sparse:new Array(2)}};}
 ])rejectChange(change);
 assert.equal(C.validateDeclaration(null,registration(chat)).ok,false);
 assert.equal(C.validateDeclaration([],registration(chat)).ok,false);
});

check('known feature mode/facet contradictions and missing hooks/dependencies fail closed',()=>{
 for(const change of [
  x=>{x.features['inventory.chats'].facets.extra_category='supported';},
  x=>{x.features['inventory.chats'].facets.active_chats=true;},
  x=>{x.features['monitor.chats'].options.scope=['active','silent_expansion'];},
  x=>{x.features['monitor.chats'].options.scope=['active','active'];},
  x=>{x.features['monitor.chats'].options.scope=[];},
  x=>{delete x.features['monitor.chats'].options.enrollment;},
  x=>{x.features['monitor.chats'].options.extra_mode=['all'];},
  x=>{x.features['monitor.chats'].support='not_implemented';},
  x=>{x.features['inventory.chats'].support='unknown';},
  x=>{delete x.features['conversation.read'];}
 ])rejectChange(change);
 assert.throws(()=>C.normalize(clone(chat.capabilityDeclaration),{...registration(chat),operations:chat.operations.filter(op=>op!=='status')}),declarationError);
 assert.throws(()=>C.normalize(clone(claude.capabilityDeclaration),{...registration(claude),operations:claude.operations.filter(op=>op!=='resourceRead')}),declarationError);
 assert.throws(()=>C.normalize(clone(chat.capabilityDeclaration),{...registration(chat),evidence:{}}),declarationError);
});

check('unknown namespaced data is retained but cannot activate a feature',()=>{
 const input=clone(chat.capabilityDeclaration),evidence=input.features['identity.session'].evidence[0];
 input.features['x.fixture.future']={support:'implemented',coverage:'complete',evidence:[evidence],options:{mode:['all']}};
 input.extensions={'x.fixture.future':{label:'opaque declarative data',values:[1,true,null]}};
 const result=C.validateDeclaration(input,registration(chat));assert.equal(result.ok,true,JSON.stringify(result.errors));
 assert(result.unknownFeatures.includes('x.fixture.future'));
 assert.equal(result.declaration.features['x.fixture.future'].support,'implemented');
 assert.deepEqual(plain(result.declaration.extensions),input.extensions);
 const e=C.resolve(result.declaration,runtime(chat)),f=e.features['x.fixture.future'];
 assert(f&&f.readiness!=='ready');assert.notEqual(f.support,'implemented');
 assert.throws(()=>C.assertOptions(result.declaration,'x.fixture.future',{mode:'all'}));
});

check('local features derive from service/storage facts, never provider claims',()=>{
 const c=C.resolve(admitted(chat),runtime(chat)),a=C.resolve(admitted(claude),runtime(claude));
 assert.equal(c.features['vault.trash.chats'].readiness,'ready');
 assert.equal(a.features['vault.trash.chats'].readiness,'ready');
 assert.equal(c.features['vault.trash.files'].readiness,'ready');
 assert.notEqual(a.features['vault.trash.files'].readiness,'ready');
 assert.notEqual(a.features['vault.trash.files'].support,'implemented');
 const noTrash=C.resolve(admitted(chat),runtime(chat,{services:{...allServices,trash:false}}));
 assert.notEqual(noTrash.features['vault.trash.chats'].readiness,'ready');
 const noWriter=C.resolve(admitted(chat),runtime(chat,{services:{...allServices,writer:false}}));
 assert.notEqual(noWriter.features['export.vault'].readiness,'ready');
 assert.notEqual(noWriter.features['monitor.chats'].readiness,'ready');
 assert.equal(noWriter.features['monitor.chats'].support,'implemented','runtime failure rewrote declared implementation');
 const noLifecycle=C.resolve(admitted(claude),runtime(claude,{services:{...allServices,chat_lifecycle:false}}));
 assert.equal(noLifecycle.features['inventory.chats'].readiness,'ready');
 assert.notEqual(noLifecycle.features['lifecycle.chat.deletion_observation'].readiness,'ready','inventory support alone authorized lifecycle observation');
 const incompatible=C.resolve(admitted(chat),runtime(chat,{storage:{compatible:false,bound:true,permission:'granted',localResourceTrash:true,maintenanceIdentity:true}}));
 assert.notEqual(incompatible.features['vault.trash.chats'].readiness,'ready');
 rejectChange(x=>{x.features['vault.trash.files']={support:'implemented',coverage:'not_applicable',evidence:x.features['identity.session'].evidence};},claude);
});

check('semantic subset resolution is independent of adapter name and alternative paths',()=>{
 const seed=clone(chat.capabilityDeclaration),ids=['identity.session','conversation.read','conversation.current'];
 const features=Object.fromEntries(ids.map(id=>[id,seed.features[id]])),results=[];
 for(const d of descriptors){
  const subset=C.normalize({schema:seed.schema,provider:d.id,features:clone(features)},{provider:d.id,operations:['status','getChat','readCurrent'],evidence:chat.capabilityEvidence});
  const rt=runtime(d),effective=C.resolve(subset,rt);
  assert.equal(effective.features['export.current'].readiness,'ready');
  assert.equal(effective.features['export.selection'].readiness,'ready','current-message selection required workspace listing');
  assert.notEqual(effective.features['export.workspace'].readiness,'ready','current-only subset became a workspace export');
  const waiting=C.resolve(subset,{...rt,observations:{...rt.context,features:{'conversation.current':{readiness:'waiting',reason:'WAIT_TAB',requires_action:false}}}});
  assert.equal(waiting.features['export.selection'].readiness,'waiting');
  results.push(effective.features['export.selection']);
 }
 assert.deepEqual(plain(results[0]),plain(results[1]),'equivalent semantic inputs depend on provider name');
});

check('verified identity and epoch precede permissive observation',()=>{
 for(const d of descriptors){
  const n=admitted(d),rt=runtime(d),obs={...rt.context,features:{'inventory.chats':{readiness:'ready',coverage:'complete',complete:true,item_count:0}}};
  assert.equal(C.resolve(n,rt).features['inventory.chats'].readiness,'ready');
  const unverified=C.resolve(n,{...rt,context:{...rt.context,verified:false},observations:obs});
  assert.equal(unverified.features['inventory.chats'].readiness,'verification_required');
  assert.equal(unverified.features['inventory.chats'].verified_empty,false);
  for(const mismatch of [{provider:d.id==='chatgpt'?'claude':'chatgpt'},{account_id:'other-account'},{context_epoch:'view-3'}]){
   const stale=C.resolve(n,{...rt,observations:{...obs,...mismatch}});
   assert.notEqual(stale.features['inventory.chats'].readiness,'ready','stale observation became ready: '+JSON.stringify(mismatch));
   assert.equal(stale.features['inventory.chats'].verified_empty,false);
  }
 }
});

check('readiness and coverage stay separate from declared capability',()=>{
 for(const d of descriptors){
  const n=admitted(d),before=JSON.stringify(n),rt=runtime(d);
  const observe=feature=>C.resolve(n,{...rt,observations:{...rt.context,features:{'inventory.chats':feature}}}).features['inventory.chats'];
  for(const [readiness,reason,requires_action] of [['restricted','HTTP_403',false],['waiting','WAIT_TAB',false],['waiting','BRIDGE_UNAVAILABLE',false],['blocked','LOCAL_EDIT',true],['unavailable','FEATURE_UNAVAILABLE',false]]){
   const f=observe({readiness,reason,requires_action,coverage:'unknown'});
   assert.equal(f.readiness,readiness);assert.equal(f.reason,reason);assert.equal(f.requires_action,requires_action);
   assert.equal(f.support,'implemented');assert.equal(f.verified_empty,false);
  }
  const unknown=observe({readiness:'ready',item_count:0});
  assert.equal(unknown.observed_coverage,'unknown');assert.equal(unknown.verified_empty,false);
  const partial=observe({readiness:'ready',coverage:'partial',complete:false,item_count:0});
  assert.equal(partial.readiness,'ready');assert.equal(partial.observed_coverage,'partial');assert.equal(partial.verified_empty,false);
  const complete=observe({readiness:'ready',coverage:'complete',complete:true,item_count:0});
  assert.equal(complete.verified_empty,true);assert.equal(complete.declared_coverage,'partial','one complete observation rewrote global coverage');
  assert.equal(observe({readiness:'ready',coverage:'complete',complete:false,item_count:0}).verified_empty,false);
  assert.equal(observe({readiness:'ready',coverage:'complete',complete:true,item_count:2}).verified_empty,false);
  const invalid=observe({readiness:'ready',coverage:'complete',complete:true,item_count:0,options:{unregistered:['all']}});
  assert.equal(invalid.readiness,'blocked');assert.equal(invalid.verified_empty,false,'invalid observation retained a verified-empty claim');
  for(const malformed of [{readiness:'available'},{readiness:'ready',coverage:'all'},{readiness:'ready',item_count:-1},{readiness:'ready',item_count:0.5},{readiness:'ready',item_count:'0'}]){
   const rejected=observe(malformed);assert.equal(rejected.readiness,'blocked');assert.equal(rejected.reason,'OBSERVATION_INVALID');assert.equal(rejected.verified_empty,false);
  }
  assert.equal(JSON.stringify(n),before);
 }
});

check('failure and legacy availability projections distinguish transient conditions',()=>{
 for(const [error,readiness,reason] of [
  [{httpStatus:403},'restricted','HTTP_403'],
  [{httpStatus:401},'verification_required','AUTH_REQUIRED'],
  [{httpStatus:429},'waiting','API_COOLDOWN'],
  [{code:'WAIT_TAB'},'waiting','WAIT_TAB'],
  [{code:'BRIDGE_UNAVAILABLE'},'waiting','BRIDGE_UNAVAILABLE'],
  [{code:'VAULT_PERMISSION_REQUIRED'},'blocked','VAULT_PERMISSION_REQUIRED']
 ]){
  const actual=C.observationError(error);assert.equal(actual.readiness,readiness);assert.equal(actual.reason,reason);
  if(readiness==='waiting')assert.equal(actual.requires_action,false,'retryable condition became persistent action-required');
 }
 const unknown=C.observationError({code:'private-token-secret',message:'Private URL and account details'});
 assert(!JSON.stringify(unknown).includes('private'));assert(!JSON.stringify(unknown).includes('Private'));
 for(const [feature,expected] of [
  [{support:'implemented',readiness:'ready'},'available'],
  [{support:'implemented',readiness:'waiting'},'unknown'],
  [{support:'implemented',readiness:'restricted'},'plan_restricted'],
  [{support:'unknown',readiness:'unavailable'},'unknown'],
  [{support:'unsupported',readiness:'unavailable'},'unsupported'],
  [{support:'not_implemented',readiness:'unavailable'},'not_implemented']
 ])assert.equal(C.compatibilityAvailability(feature),expected);
});

check('Vault permission blocks only applicable operations without changing support',()=>{
 for(const d of descriptors){
  const rt=runtime(d),e=C.resolve(admitted(d),{...rt,storage:{...rt.storage,permission:'prompt'}});
  assert.equal(e.features['vault.trash.chats'].readiness,'blocked');
  assert.equal(e.features['vault.trash.chats'].requires_action,true);
  assert.equal(e.features['conversation.read'].readiness,'ready');
  assert.equal(e.features['monitor.chats'].support,'implemented');
  assert.notEqual(e.features['monitor.chats'].readiness,'ready');
 }
});

check('physical root metadata and workspace registration are distinct runtime prerequisites',()=>{
 for(const d of descriptors){
  const rt=runtime(d),n=admitted(d);
  for(const [patch,reason] of [[{rootCompatible:undefined},'VAULT_UNVERIFIED'],[{rootCompatible:false},'VAULT_INCOMPATIBLE'],[{registered:false},'VAULT_WORKSPACE_UNREGISTERED']]){
   const e=C.resolve(n,{...rt,storage:{...rt.storage,...patch},observations:{...rt.context,features:{'monitor.chats':{readiness:'ready'},'vault.trash.chats':{readiness:'ready'}}}});
   for(const id of ['monitor.chats','vault.trash.chats']){
    assert.equal(e.features[id].readiness,'blocked');assert.equal(e.features[id].reason,reason);assert.equal(e.features[id].support,'implemented','runtime metadata failure rewrote installed support');
   }
   assert.equal(e.features['conversation.read'].readiness,'ready');
  }
  const newWorkspace=C.resolve(n,{...rt,storage:{...rt.storage,registered:false}});
  assert.equal(newWorkspace.features['export.vault'].readiness,'ready','initial archival incorrectly requires an existing workspace registration');
 }
});

check('current runtime options can narrow but cannot broaden declarations',()=>{
 const n=admitted(claude),rt=runtime(claude);
 const scoped=options=>C.resolve(n,{...rt,observations:{...rt.context,features:{'monitor.chats':{readiness:'ready',options}}}}).features['monitor.chats'];
 const narrow=scoped({scope:['workspace'],enrollment:['tracked']});
 assert.deepEqual(plain(narrow.options.scope),['workspace']);assert.deepEqual(plain(narrow.options.enrollment),['tracked']);
 const broaden=scoped({scope:['active','workspace'],enrollment:['all']});
 assert(!broaden.options.scope.includes('active'),'runtime observation widened installed modes');
 for(const options of [{scope:[,'workspace']},{scope:Object.assign(['workspace'],{extra:'active'})},{enrollment:['tracked',]}]){
  // A trailing comma creates a dense array; explicitly create a trailing hole.
  if(options.enrollment)options.enrollment.length++;
  const invalid=scoped(options);assert.equal(invalid.readiness,'blocked');assert.equal(invalid.reason,'OBSERVATION_INVALID');
 }
 assert.deepEqual(plain(n.features['monitor.chats'].options.enrollment),['tracked','tracked_and_new','all']);
});

check('saved policy is retained and never remapped or auto-enabled',()=>{
 const n=admitted(claude),rt=runtime(claude),e=C.resolve(n,rt);
 const policy={schema:'cae.capability-policy.v1',provider:'claude',account_id:rt.context.account_id,features:{'monitor.chats':{enabled:true,options:{scope:'active',enrollment:'tracked'}}}};
 const saved=C.normalizePolicy(policy),before=JSON.stringify(policy),result=C.evaluatePolicy(e,saved);
 assert.deepEqual(plain(saved),policy);assert.deepEqual(plain(result.policy),policy);
 assert.equal(result.features['monitor.chats'].active,false);assert.equal(saved.features['monitor.chats'].options.scope,'active');
 assert.equal(JSON.stringify(policy),before);
 const valid=clone(policy);valid.features['monitor.chats'].options.scope='workspace';
 assert.equal(C.evaluatePolicy(e,C.normalizePolicy(valid)).features['monitor.chats'].active,true);
 const paused=clone(valid);paused.features['monitor.chats'].enabled=false;
 assert.equal(C.evaluatePolicy(e,C.normalizePolicy(paused)).features['monitor.chats'].active,false);
 const waiting=C.resolve(n,{...rt,observations:{...rt.context,features:{'monitor.chats':{readiness:'waiting',reason:'WAIT_TAB',requires_action:false}}}});
 const delayed=C.evaluatePolicy(waiting,C.normalizePolicy(valid));
 assert.equal(delayed.features['monitor.chats'].active,false);assert.deepEqual(plain(delayed.policy),valid);
 const future=clone(valid);future.features['monitor.chats'].options.scope='future_mode';
 const futureSaved=C.normalizePolicy(future);assert.deepEqual(plain(futureSaved),future);assert.equal(C.evaluatePolicy(e,futureSaved).features['monitor.chats'].active,false);
 const switched=clone(valid);switched.account_id='other-account';
 assert.equal(C.evaluatePolicy(e,C.normalizePolicy(switched)).features['monitor.chats'].active,false);
 assert.throws(()=>C.normalizePolicy({...policy,schema:'cae.capability-policy.v2'}));
 assert.throws(()=>C.normalizePolicy({...policy,features:{'monitor.chats':{enabled:'yes',options:{}}}}));
});

check('mode guard rejects unsupported explicit values and preserves compatibility shape',()=>{
 C.assertOptions(admitted(claude),'monitor.chats',{scope:'workspace',enrollment:'tracked'});
 C.assertOptions(admitted(chat),'monitor.chats',{scope:'active',enrollment:'all'});
 C.assertOptions(admitted(claude),'monitor.chats',{});
 for(const options of [{scope:'active'},{enrollment:'unknown'},{unknown:'all'}])assert.throws(()=>C.assertOptions(admitted(claude),'monitor.chats',options),e=>e?.code==='CAPABILITY_MODE_UNAVAILABLE');
 const research=JSON.parse(read('docs/specifications/provider-capabilities.research-template.json'));
 const empty=C.normalize(research,{provider:research.provider,operations:[],evidence:{}});
 const projected=C.compatibilityFlags(empty,{conversations:true,pollingMonitoring:true});
 assert.deepEqual(plain(projected),{conversations:false,pollingMonitoring:false});
 assert.equal(Object.hasOwn(C.compatibilityFlags(admitted(chat),chat.capabilities),'pollingMonitoring'),false,'new engine selector was synthesized');
 assert.throws(()=>C.compatibilityFlags(admitted(chat),{futureExecutableFlag:true}));
});

check('both installed operation lists correspond to actual adapter functions',()=>{
 vm.runInContext(read('providers/chatgpt/api.js'),env,{filename:'providers/chatgpt/api.js'});
 vm.runInContext(read('providers/claude/normalize.js'),env,{filename:'providers/claude/normalize.js'});
 vm.runInContext(read('providers/claude/api.js'),env,{filename:'providers/claude/api.js'});
 for(const [d,implementation] of [[chat,env.window.ChatArchiveApi],[claude,env.CAEProviderReadApi]]){
  assert.deepEqual(Object.keys(implementation).sort(),Array.from(d.operations).sort());
  C.validateHooks(admitted(d),implementation);
  const missing={...implementation};delete missing.status;assert.throws(()=>C.validateHooks(admitted(d),missing));
 }
});

check('contract computation has no browser, storage or network dependency',()=>{
 for(const file of ['contracts/capability-catalog.js','contracts/capabilities.js']){
  const code=read(file);assert(!/\b(?:chrome|document|indexedDB|localStorage)\s*\.|\bfetch\s*\(/.test(code),file+' performs IO');
 }
 const source=read('docs/specifications/provider-capability-contract-v1.md');
 const documented=[...source.matchAll(/^\| ([a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+) \|/gm)].map(x=>x[1]);
 for(const id of documented)assert(Object.hasOwn(env.CAECapabilityCatalog.features,id),'documented feature missing from catalog: '+id);
});

console.log(`PASS: ${assertions} capability contract groups, installed adapter bindings, strict admission, scoped readiness, policy retention and local service gates`);
