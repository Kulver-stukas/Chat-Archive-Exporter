'use strict';
const {assert,A,C,F,capture,access,runtime,newDir,entry,overwrite}=require('./fsa-v3-fixture');
(async()=>{
 const record=capture('chatgpt'),id=record.artifact.identity,dir=newDir(),ac=access('chatgpt',dir),rt=runtime();
 await F.initialize(ac,id);
 const p=await rt.bind(id,ac),first=await p.publish(record);
 const next=C.encode(A.make({...record.artifact,providerUpdated:'2030-01-01T00:00:00Z'}));
 const last=await p.publish(next,{expectedRevision:first.revision});
 const finish=async()=>{let s=await p.generationInventory({restart:true,maxGenerations:1});
  while(['building','verifying'].includes(s.state))s=await p.generationInventory({maxGenerations:1});
  assert.equal(s.state,'complete');return s.run;};
 const run=await finish(),members=[crypto.randomUUID(),crypto.randomUUID()];
 for(const profile of ['full_editable','mirror','readable_ro']){
  const review=await p.reviewInventory(run,profile);
  assert.deepEqual(review.candidates,profile==='full_editable'?[]:[{identity:id,revision:first.revision,head:last.revision}]);
  assert.equal(review.deletionAuthorized,false);
 }
 const intent=await rt.pinDialogue('peer',id,{scope:record.artifact.content.data.scope,leaf:record.artifact.content.data.active},ac);
 let accepted=[];globalThis.ChatArchiveManualStore={retentionCheckpoints:async()=>accepted};
 const offer=owner=>runtime().offerPins(id,ac,run,members,owner);
 const a=await offer(members[0]);assert.deepEqual(await offer(members[0]),a);
 const review=offers=>rt.reviewPeers(id,ac,run,'mirror',members,offers);
 await assert.rejects(review([a,a]));
 accepted=[{intent,stage:null,blob:null,ack:null}];
 const b=await offer(members[1]);accepted=[];
 await assert.rejects(offer(members[1]));
 await assert.rejects(review([a,{...b,checksum:a.checksum}]));
 const read=await review([a,b]);assert.equal(read.participants,2);assert.equal(read.candidates.length,0);
 await assert.rejects(rt.reviewPeers(id,ac,run,'mirror',[a.owner],[a]));
 const run2=await finish();await assert.rejects(review([a,b]));
 await assert.rejects(rt.reviewPeers(id,ac,run2,'mirror',members,[a,b]));
 const {revision}=first;
 await overwrite(await entry(dir,['.cae','records',A.digest(id),'payloads',revision+'.csd.json']),'changed');
 await assert.rejects(p.reviewInventory(run2,'mirror'));
 console.log('PASS peer snapshots, absent/changed/duplicate/stale participant, accepted lineage, profiles, external historical change');
})().catch(e=>{console.error(e);process.exitCode=1;});
