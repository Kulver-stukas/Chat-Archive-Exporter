'use strict';
const assert=require('node:assert/strict'),U=require('../ui/state'),{boot}=require('./provider-bootstrap');
const registry=boot({}).ChatArchiveProviders;
for(const id of ['chatgpt','claude']){
 const policy=U.monitorSettingsPolicy(registry.get(id)),opts={defaultEnrollment:id==='claude'?'tracked_and_new':'tracked'};
 const a={enabled:false,status:'paused',scope:'workspace',enrollment:'all',vaultRelation:{state:'current',rootName:'A'},since:'2026-12-01',queue:7};
 const copy=structuredClone(a),view=(state,bound=true)=>U.monitorEnrollment(state,policy,{...opts,bound});
 assert.equal(view(a).kind,'current');assert.equal(view(a).value,'all');assert.equal(view(a).scope,'workspace');
 const detached=view({...a,vaultRelation:{state:'unbound'}},false);
 assert.equal(detached.kind,'unbound');assert.equal(detached.value,'');assert.equal(detached.configurable,false);assert(detached.hint);
 assert.equal(view(a,false).value,'','durable unbound wins even with stale status');
 const b=view({...a,vaultRelation:{state:'parked',rootName:'A'}});
 assert.equal(b.kind,'new');assert.equal(b.configurable,true);assert.equal(b.value,'tracked','never broaden enrollment from a parked root');assert.equal(b.scope,policy.scopes[0]);
 const unknown=view({...a,vaultRelation:{state:'unknown'}});assert.equal(unknown.value,'');assert.equal(unknown.configurable,false);assert.equal(view(null).kind,'unknown');
 assert.equal(view(a).value,'all','original checkpoint remains authoritative');assert.deepEqual(a,copy);
 const fresh=view({enabled:false,vaultRelation:{state:'none'}});assert.equal(fresh.kind,'new');assert.equal(fresh.value,opts.defaultEnrollment);
 assert.equal(view({...a,enrollment:'tracked'}).value,'tracked');
}
const S=U.status;
const busy=S.monitor({enabled:true,status:'manual_export',writerIssue:'busy',queue:0,writerRetryAt:Date.now()+60000,nextAttempt:Date.now()+60000});
assert(busy.flags.waiting&&!busy.flags.blocked,'empty queue still has scheduler/writer WAIT');
assert(busy.details.retryAt>Date.now());
console.log('PASS common root-qualified Enrollment and writer WAIT even without queued chat');
