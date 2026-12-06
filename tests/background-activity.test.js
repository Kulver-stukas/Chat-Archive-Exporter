'use strict';
const assert=require('node:assert/strict');
const {boot}=require('./provider-bootstrap');
const b=boot({}),C=b.CAEBackgroundContract;
let now=100000,account='scope-a',enabled=true,foreground=true,url='https://claude.ai/',identifyCalls=0,fail=null,retryAt=0;
const watched=[],received=[];
const monitor={hasEnabled:async()=>enabled,inspectCached:async a=>({enabled:enabled&&a==='scope-a',retryAt}),
 activity:async(o,e)=>{received.push({o,e});return {accepted:true};}};
const service=b.CAEBackgroundActivity.create({id:'claude',monitor,now:()=>now,
 getTab:async id=>({id,url,active:foreground,windowId:1}),focused:async()=>foreground,
 watch:async(id,on)=>watched.push([id,on]),identify:async()=>{identifyCalls++;if(fail)throw fail;return {providerId:'claude',observed:true,accountId:account};}});
const event=(reason='route')=>C.event({entity:'workspace',action:'activity',evidence:'hint',id:'workspace',at:now,reason,accountId:'spoof'});
(async()=>{
 enabled=false;assert.equal(await service.armTab(7),false);assert.equal(identifyCalls,0,'disabled monitor cannot start an API observation');
 enabled=true;assert.equal(await service.armTab(7),true);assert.deepEqual(watched.at(-1),[7,true]);assert.equal(identifyCalls,1);
 assert.equal((await service.hint(7,event())).accepted,true);assert.equal(received[0].o.account,'scope-a');assert(!('accountId' in received[0].e));
 const count=identifyCalls;now+=3000;assert.equal((await service.hint(7,event('sidebar'))).coalesced,true);assert.equal(received.length,1);for(let i=0;i<5;i++){now+=15000;await service.hint(7,event('heartbeat'));}assert.equal(identifyCalls,count,'heartbeats do not poll identity or inventory');assert.equal(received.length,1);
 retryAt=now+480000;assert.equal((await service.hint(7,event())).accepted,false);assert.equal(identifyCalls,count,'hints honor a persisted workspace cooldown before API');
 now=retryAt+1;retryAt=0;account='scope-b';assert.equal((await service.hint(7,event())).accepted,false);assert.equal(received.length,1,'account switch cannot inherit the prior enrollment');
 account='scope-a';now+=30001;assert.equal(await service.armTab(7),true);
 url='https://chatgpt.com/';assert.equal((await service.hint(7,event())).accepted,false);assert.equal(received.length,1);
 url='https://claude.ai/';foreground=false;assert.equal((await service.hint(7,event())).accepted,false);foreground=true;
 const invalid={...event(),action:'deleted',evidence:'observed',proof:'provider_lifecycle'};assert.equal((await service.hint(7,invalid)).accepted,false);
 now+=30001;fail=Object.assign(Error('Rate limited'),{httpStatus:429,retryAfterMs:600000});assert.equal((await service.hint(7,event())).accepted,false);const failedCount=identifyCalls;
 fail=null;now+=30001;assert.equal(await service.armTab(7),false);assert.equal(identifyCalls,failedCount,'subscription errors cannot cause repeated status requests');
 now+=600001;assert.equal(await service.armTab(7),true);enabled=false;await service.stopAccount('scope-a');assert.deepEqual(watched.at(-1),[7,false]);
 assert.equal((await service.hint(7,event())).accepted,false);assert.equal(received.length,1);
 let resolveEnable;const enableGate=new Promise(r=>resolveEnable=r),raceMessages=[];
 enabled=true;const racing=b.CAEBackgroundActivity.create({id:'claude',monitor,now:()=>now,getTab:async id=>({id,url,active:true}),focused:async()=>true,identify:async()=>({providerId:'claude',observed:true,accountId:'scope-a'}),watch:async(id,on)=>{if(on)await enableGate;raceMessages.push(on);}});
 const arming=racing.armTab(8);await new Promise(r=>setImmediate(r));await racing.stopAccount('scope-a');resolveEnable();assert.equal(await arming,false);assert.equal(raceMessages.at(-1),false,'pause wins an in-flight subscription enable');
 console.log('PASS: common activity binding, explicit opt-in, scoped identity, account/provider switch, passive heartbeat, pause and HTTP cooldown');
})().catch(e=>{console.error(e);process.exitCode=1;});
