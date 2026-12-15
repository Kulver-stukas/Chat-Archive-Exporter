'use strict';
const assert=require('node:assert/strict'),A=require('../lib/vault-access.js');
let bound=null,candidate=null,asks=0,checks=0,writes=0,locks=0;const d={name:'Vault',id:1,requestPermission:async()=>{asks++;return 'granted';}},other={name:'Vault',id:2};
const V={restoreWorkspaceDirectory:async()=>bound,restoreDirectory:async()=>candidate,permissionState:async()=>{checks++;return {state:'granted'};},rememberWorkspaceDirectory:async(a,h)=>{writes++;bound=h;},rememberDirectory:async h=>{candidate=h;},verifySameDirectory:async(a,b)=>{if(!a||!b||a.id!==b.id)throw Error('different');},acquireLock:async()=>{locks++;return ()=>{locks--;}}};
(async()=>{
 candidate=d;const passive=await A.lookup(V,'account');assert.equal(passive.dir,null);assert.equal(passive.candidate,d);assert.equal(passive.permission.state,'no_handle');assert.equal(asks,0);assert.equal(writes,0);assert.equal(checks,0);
 await A.grant(V,d);assert.equal(asks,1);await A.persist(V,'account',d,{locked:true});assert.equal(bound,d);assert.equal(locks,0);assert.equal((await A.lookup(V,'account')).permission.state,'granted');
 await assert.rejects(A.persist(V,'account',other,{original:d,locked:true}),/different/);assert.equal(bound,d);assert.equal(writes,1);
 await assert.rejects(A.persist(V,'account',d,{check:()=>{throw Error('scope changed');}}),/scope changed/);assert.equal(writes,1);
 let pinned=d;const store={directory:async()=>pinned,bind:async(id,h)=>{pinned=h;}};const fresh={...d};await A.refreshPinned(V,store,'job',fresh);assert.equal(pinned,fresh);await assert.rejects(A.refreshPinned(V,store,'job',other),e=>e.code==='VAULT_STALE');assert.equal(pinned,fresh);pinned=null;await assert.rejects(A.refreshPinned(V,store,'job',d),e=>e.code==='VAULT_STALE');
 await assert.rejects(A.disconnect(V,'account',d,{assertIdle:async()=>{throw Error('pending job');}}),/pending job/);assert.equal(bound,d);await assert.rejects(A.disconnect(V,'account',other,{assertIdle:async()=>{}}),/different/);assert.equal(bound,d);await A.disconnect(V,'account',d,{assertIdle:async()=>{}});assert.equal(bound,null);assert.equal(candidate,d);assert.equal(locks,0);
 console.log('PASS: passive candidates, explicit permission, scoped checked binding, same-directory recovery and job pin guards');
})().catch(e=>{console.error(e);process.exitCode=1;});
