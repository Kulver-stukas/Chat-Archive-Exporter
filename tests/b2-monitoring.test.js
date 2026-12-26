'use strict';
const assert=require('node:assert/strict');
const R=require('../lib/archive-job-runtime'),A=require('../lib/archive-jobs');
const H=require('../lib/background-host'),P=require('../lib/sync-policy'),S=require('../contracts/status');
const {createFakeWebLocks}=require('./fake-web-locks');
const registry={legacy:{id:'chatgpt'},get:id=>['chatgpt','claude'].includes(id)?{id,capabilityDeclaration:{features:{}}}:null};
const data={},profile={validAccount:a=>['alpha','beta'].includes(a)};
global.ChatArchiveStorageProfile=profile;
global.CAEProviderStorageProfiles={claude:{profile}};
Object.defineProperty(global.navigator,'locks',{value:createFakeWebLocks(),configurable:true});
global.chrome={storage:{local:{get:async k=>({[k]:structuredClone(data[k])}),set:async o=>Object.assign(data,structuredClone(o))}}};
const stale={code:'POLICY_CHANGED'},invalid={code:'INVALID_MONITORING_POLICY'};
const ordinary={provider:'chatgpt',account:'alpha'},second={...ordinary,provider:'claude'};
const key=o=>P.restrictionKey(o.provider,o.account);
const jobs=()=>A.create({registry,background:{},library:{}});
async function policy(){
 const first=jobs(),other=jobs();
 for(const scope of [ordinary,second]){
  const edit=(host,edit,base=null)=>host.command('monitoring','edit',{...scope,base,edit});
  const exclude={kind:'excluded',ids:['x','x']},timing={kind:'intervals',minutes:30,...(scope===ordinary?{configHours:48}:{})};
  const order=scope===ordinary?[exclude,timing]:[timing,exclude];
  // Simulate two extension contexts with separate in-memory queues and one Web Lock.
  const results=await Promise.all([edit(first,order[0]),edit(other,order[1])]);
  assert(results.every(x=>x.status==='saved'));
  const read=()=>structuredClone(data[key(scope)]);
  assert.deepEqual(read().excluded,['x']);assert.equal(read().minutes,30);
  assert.equal(await P.captureAllowed(scope.provider,'alpha',{id:'x'}),false);
  assert.equal((await P.cadence(scope.provider,'alpha')).chatsMs,1800000);
  assert.equal(await P.captureAllowed(scope.provider,'beta',{id:'x'}),true);
  await assert.rejects(edit(first,{kind:'included',ids:['x']}),stale);
  await assert.rejects(edit(other,{...timing,minutes:60}),stale);
  const base=read(),from=Date.now()-10000;
  await Promise.all([edit(first,{kind:'filter',mode:'selected',from},base),edit(first,{...timing,minutes:60},base)]);
  const next=read();assert.equal(next.from,from);assert.equal(next.minutes,60);assert.deepEqual(next.excluded,['x']);
  await assert.rejects(edit(first,{kind:'excluded',ids:['']},next),invalid);
  await assert.rejects(edit(first,{...timing,minutes:1},next),invalid);
  await assert.rejects(edit(first,{kind:'activate'},next),invalid);
  if(scope===second)await assert.rejects(edit(first,{...timing,configHours:24},next),invalid);
  assert.deepEqual(next,read());
  await edit(first,{kind:'included',ids:['y']},next);
  assert.equal(P.restriction(read(),{id:'y',created:from}),'outside dates');
  assert.equal(P.restriction(read(),{id:'y',created:from+1}),'eligible');
  assert.equal(P.restriction(read(),{id:'z',created:from+1}),'outside selection');
 }
 assert.deepEqual(Object.keys(data).sort(),[key(ordinary),key(second)].sort());
 await assert.rejects(first.command('monitoring','edit',{...ordinary,account:'unknown'}),/scope/);
}
async function apply(){
 let saved=null,changes=0;
 const actual={chat:{enabled:true},library:{enabled:false}};
 const desired={chat:{enabled:false,scope:'workspace',enrollment:'tracked',sources:false},library:{enabled:false}};
 const unit=R.monitoringApply({inspect:async()=>structuredClone(actual),read:async()=>saved,write:async(o,v)=>{saved=structuredClone(v);},
  validate:async()=>{},pin:async()=>assert.fail('a pause requests no access'),change:async(o,l,v)=>{changes++;actual[l]=v;}});
 const o={...ordinary,desired,enabledBase:{chat:true,library:false},desiredBase:null};
 assert.equal((await unit.apply(o)).status,'complete');assert.equal(changes,1);
 await assert.rejects(unit.apply(o),stale);
 await assert.rejects(unit.apply({...o,enabledBase:{chat:false,library:false}}),stale);
 assert.equal((await unit.apply({...o,enabledBase:{chat:false,library:false},desiredBase:saved.desired})).status,'complete');
 assert.equal(changes,1);
 let release;const gate=new Promise(r=>release=r),order=[];
 const p=unit.queue(ordinary,()=>gate),q=unit.queue(ordinary,()=>order.push('queued'));
 await unit.queue(second,()=>order.push('independent'));
 assert.deepEqual(order,['independent']);release();await Promise.all([p,q]);assert.equal(order[1],'queued');
}
async function lifecycle(){
 const events=[],view={enabled:true,alarmArmed:true,retryAt:513,access:{worker:'granted',offscreen:'prompt',retained:false},vaultRelation:{state:'current'}};
 const port=(id,alarm)=>({id,alarm,startup:async()=>{events.push('start:'+alarm);if(alarm==='a')throw Error('offline');},
  tick:async()=>events.push(alarm),inspectCached:async()=>view,enableTyped:async o=>events.push(o.enrollment),
  pause:async()=>events.push('pause'),accessReady:async()=>events.push('reconnect')});
 const a=port('chatgpt','a'),b=port('claude','b'),w=port('claude','w');
 assert.throws(()=>H.create({registry,ports:[a],workingPorts:[port('claude','a')]}),/registration/);
 const h=H.create({registry,ports:[a,b],workingPorts:[w]});
 await h.startup();assert.deepEqual(events,['start:a','start:b','start:w']);events.length=0;
 await h.alarm('w');await h.alarm('unrelated');await h.alarm('a');assert.deepEqual(events,['w','a']);
 const facts=S.monitorFacts(await h.cached('claude','alpha'));
 assert.deepEqual([facts.enabled,facts.alarmArmed,facts.retryAt,facts.binding,facts.worker,facts.holder,facts.retained],[true,true,513,'current','granted','prompt',false]);
 assert.equal(S.monitorFacts({enabled:false}).retained,null);
 await h.working('monitorStatus',second);assert.deepEqual(events,['w','a']);
 await h.working('monitorStart',{...second,enrollment:'all'},{});assert.equal(events.at(-1),'tracked');
 await h.working('monitorPause',second);view.enabled=false;
 assert.equal(await h.working('reconnect',second,{}),null);assert.equal(events.at(-1),'pause');
 await assert.rejects(h.working('scanNow',second),/Invalid/);
}
(async()=>{await policy();await apply();await lifecycle();console.log('PASS B2 interleaved policy, stale forms, scope isolation, deadlines, access facts and tracked routing');})().catch(e=>{console.error(e);process.exitCode=1;});
