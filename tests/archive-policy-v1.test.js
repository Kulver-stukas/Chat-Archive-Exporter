'use strict';
const assert=require('node:assert/strict');
const {previewPolicy,archiveDecision}=require('../lib/sync-policy');
for(const provider of ['chatgpt','claude']){
 const scope={provider,workspace:'w',account:'a'},kind='conversation',id='one',item={...scope,kind,id},local={enabled:true,supported:[kind,'agent_configuration','memory']};
 const plan=previewPolicy(scope,{enabled:false,enrollment:'tracked'},[id,id]);
 assert.equal(plan.wasEnabled,false);assert.equal(plan.policy.included.length,1);
 const p=plan.policy,run=(o={},q={})=>archiveDecision({...p,...q},{...item,...o},local).allowed;
 assert(run());assert(!run({id:'other',saved:true}));assert(!run({workspace:'x'}));
 assert(!run({},{excluded:[{kind,id}]}));assert(!run({kind:'memory'},{categories:['memory'],mode:'except'}));
 assert(!run({kind:'agent_configuration'},{categories:['agent_configuration'],mode:'except'}));
 assert(!run({created:100,updated:200},{from:150}));assert(run({created:200},{from:150}));
 assert.equal(previewPolicy(scope,{enrollment:'tracked_and_new'},[]).state,'keep_legacy');
 assert(!archiveDecision(p,item,{...local,enabled:false}).allowed);
}
