'use strict';
const {assert,F,access,runtime,fixtures,newDir}=require('./fsa-v3-fixture');
(async()=>{
 for(const provider of ['chatgpt','claude'])for(const mode of ['current','batch','monitor']){
  const old=fixtures.capture(provider,'Answer A',false,{browserScope:true}),id=old.artifact.identity;
  const ac=access(provider,newDir()),rt=runtime();
  await F.initialize(ac,id);
  const p=await rt.bind(id,ac),first=await p.publish(old);
  const next=fixtures.captureArchive(provider,{browserScope:true,append:true,updatedAt:'2026-12-12T12:00:01Z'});
  async function run(record){
   const d=record.artifact;
   const sel={scope:'selected_path',...(mode==='batch'?{activeAtCapture:true}:mode==='current'?{leaf:d.content.data.active,archive:'f'.repeat(64)}:
    {observation:{title:d.metadata.title,projectId:'',projectMembershipKnown:true,archived:false,updated:new Date(d.revision.providerUpdated).toISOString()}})};
   const intent=await rt.pinDialogue('af-update',id,sel,ac);
   let saved;
   return rt.executeDialogue(intent,ac,{pending:null,load:async()=>saved||null,capture:async()=>record.artifact,
    archiveOriginals:async()=>({stats:{},filtered:[]}),stage:async r=>{saved=r;},acknowledge:async()=>{},release:async()=>{},check:async()=>{}});
  }
  
  await assert.rejects(run(fixtures.captureArchive(provider,{browserScope:true})),{code:'COVERAGE_DOWNGRADE'});
  await run(next);
  const head=await p.read(id);
  assert.notEqual(head.revision,first.revision);
  assert.deepEqual((await p.read(id,first.revision)).record.artifact.content.data,old.artifact.content.data);
  await run(next);assert.equal((await p.read(id)).revision,head.revision);
  console.log('PASS retained graph, selected update, repeat',provider,mode);
 }
})().catch(e=>{console.error(e);process.exitCode=1});
