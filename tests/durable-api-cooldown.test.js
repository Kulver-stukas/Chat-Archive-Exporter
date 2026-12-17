'use strict';
const assert=require('node:assert/strict'),T=require('../lib/job-transport.js');
(async()=>{
 let now=Date.parse('2026-12-17T10:00:00Z'),failWrite=false,failRead=false,writes=0,calls=0,rawError=null;const db={};
 const boot=()=>T.createCooldownGate({now:()=>now,get:async k=>{if(failRead)throw Error('read');return structuredClone({[k]:db[k]});},set:async row=>{if(failWrite)throw Error('write');writes++;Object.assign(db,structuredClone(row));}});
 let gate=boot();const transport=(provider,g=gate)=>T.create({descriptor:{id:provider},wire:{status:'WHO',read:'GET',sourceClose:'CLOSE',libraryCancel:'CANCEL'},verified:()=>true},{gate:g,connect:()=>({close(){},async call(op){calls++;if(rawError){const e=rawError;rawError=null;throw e;}return op;}})}).connect(1);
 const a=transport('fixture'),b=transport('fixture'),other=transport('another');
 rawError=Object.assign(Error('sensitive detail must not persist'),{httpStatus:503,code:'API_COOLDOWN',retryAfterMs:480000});await assert.rejects(a.call('read'),e=>e.httpStatus===503);
 assert.equal(calls,1);assert.equal(writes,1);const row=db['cae.api-cooldown.v1.fixture'];assert.deepEqual(row,{schema:'cae.api-cooldown.v1',provider:'fixture',until:now+480000,status:503});
 now+=1000;await assert.rejects(b.call('status'),e=>e.code==='API_COOLDOWN'&&e.retryAfterMs===479000&&e.httpStatus===503);assert.equal(writes,1);assert.equal(calls,1);
 assert.equal(await other.call('read'),'GET');assert.equal(await b.call('sourceClose'),'CLOSE');assert.equal(await b.call('libraryCancel'),'CANCEL');
 // A completely new Worker-side gate loads exactly the old deadline.
 gate=boot();const after=transport('fixture');await assert.rejects(after.call('read'),e=>e.retryAfterMs===479000);assert.equal(calls,4);assert.equal(writes,1);
 // Concurrent failures extend, never shorten; no data from an error message is retained.
 await Promise.all([gate.observe('fixture',{httpStatus:429,retryAfterMs:600000}),gate.observe('fixture',{httpStatus:503,retryAfterMs:30000})]);assert.equal(db['cae.api-cooldown.v1.fixture'].until,now+600000);assert.equal(db['cae.api-cooldown.v1.fixture'].status,429);assert.equal(writes,2);
 now+=600000;assert.equal(await after.call('read'),'GET');
 failWrite=true;rawError=Object.assign(Error('429'),{httpStatus:429,retryAfterMs:120000});await assert.rejects(after.call('read'),e=>e.code==='NETWORK_GATE_UNAVAILABLE');const n=calls;await assert.rejects(after.call('read'),e=>e.code==='NETWORK_GATE_UNAVAILABLE');assert.equal(calls,n);
 // Another already-running request may return a longer cooldown before storage recovers.
 await assert.rejects(gate.observe('fixture',{httpStatus:429,retryAfterMs:180000}),e=>e.code==='NETWORK_GATE_UNAVAILABLE');
 failWrite=false;await assert.rejects(after.call('read'),e=>e.code==='API_COOLDOWN'&&e.retryAfterMs===180000);assert.equal(calls,n);assert.equal(db['cae.api-cooldown.v1.fixture'].until,now+180000);
 failRead=true;await assert.rejects(transport('unseen',boot()).call('read'),e=>e.code==='NETWORK_GATE_UNAVAILABLE');assert.equal(calls,n);failRead=false;
 console.log('PASS: shared transport cooldown, unknown provider scope fallback, exact restart deadline, independent providers, cancellation bypass, fail-closed storage');
})().catch(e=>{console.error(e);process.exitCode=1;});
