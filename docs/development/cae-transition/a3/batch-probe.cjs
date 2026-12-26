'use strict';
// Isolate the per-pass cap from the size guard in .88. No provider or disk IO.
const load = name=>require(require('node:path').resolve(name));
const {assert,C,access,newDir,runtime}=load('tests/fsa-v3-fixture');
load('contracts/provider');
load('lib/working-vault');
const N=load('providers/claude/normalize'), W=global.CAEWorkingVault;
const uid=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0');
const [org,user,chat,q,a]=[1,2,3,4,5].map(uid), account=user+'_'+org, provider='claude';
function record(size) {
  const files=Array.from({length:11},(_,i)=>({file_uuid:uid(i+10),file_name:'item'+i+'.csv',
    file_kind:'blob',media_type:'text/csv',size_bytes:i===10?size:4}));
  const raw={uuid:chat,name:'Fixture',is_temporary:false,is_archived:false,project_uuid:null,
    updated_at:'2026-12-20T10:00:00.000Z',current_leaf_message_uuid:a,chat_messages:[
      {uuid:q,parent_message_uuid:null,sender:'human',content:[{type:'text',text:'Input'}],files},
      {uuid:a,parent_message_uuid:q,sender:'assistant',stop_reason:'end_turn',content:[{type:'text',text:'Output'}]}]};
  const row=N.conversation(raw,chat,org);
  row.normalizerVersion='fixture-capture-v1';
  return C.encode(N.observeSelected(raw,row,chat,account,'archive'));
}
async function check(label,size) {
  const dir=newDir(),ac=access(provider,dir),writer=ac.writer;
  global.CAEProviderJobProfiles={[provider]:{storage:()=>writer.storage,writer:()=>writer,wire:{resourceRead:true}}};
  global.ChatArchiveManualStore={validId:()=>true,directory:async()=>dir};
  let reads=0;
  global.ChatArchiveJobTransport={forProvider:()=>({
    verifyTab:async()=>({scope:{currentId:chat},rpc:{close(){}}}),
    readBound:async(auth,type,{resource:r})=>{
      assert.equal(type,'resourceRead');assert.equal(r.size,4);reads++;
      return {result:{id:r.id,representation:'original',name:r.name,mime:r.mime,bytes:4,base64:'YSxiCg=='}};
    }})};
  const ctx={provider,account,tabId:1,handle:'dir',chatId:chat};
  ctx.rootId=(await W.run({...ctx,action:'initialize'})).rootId;
  const source=record(size),id=source.artifact.identity,port=await runtime().bind(id,ac);
  ctx.revision=(await port.publish(source)).revision;
  assert.equal((await W.inspect(port,id)).resources.length,11);
  const mem={},session={get:async k=>({[k]:mem[k]}),set:async row=>Object.assign(mem,row)};
  const batches=W.createBatches(W.run,session,async()=>{});
  for(let pass=1;pass<=2;pass++){
    const r=await batches.submit({...ctx,operationId:label+pass,action:'uploads'});
    const status=await batches.status(ctx);
    const n=(await port.enumerate('cae.storage.placement')).length;
    assert.equal(status.stage,'settled');assert.equal(status.state,r.state);
    const pending=pass===1||size>16*1024*1024;
    assert.deepEqual([r.saved,r.skipped,r.remaining,n,reads,r.state],
      [pass===1?10:pending?0:1,pass===1?0:10,+pending,11-Number(pending),11-Number(pending),pending?'partial':'verified']);
    console.log([label,pass,status.stage,r.state,r.saved,r.skipped,r.remaining,n,reads].join(','));
  }
}
(async()=>{
 console.log('fixture,pass,stage,state,saved,skipped,remaining,placements,cumulativeReads');
 for(const [label,size] of [['control',4],['one-over-limit',16*1024*1024+1],['restored',4]])await check(label,size);
})().catch(e=>{console.error(e);process.exitCode=1;});
