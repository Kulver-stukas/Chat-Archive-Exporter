'use strict'
const assert=require('node:assert/strict')
;(async()=>{
 const {chatsController}=await import('../standalone/application/chats.mjs')
 for(const provider of ['chatgpt','claude']){
  const scope={provider,account:'a',workspace:'w',vault:'v'}
  const rows=new Map(),key=JSON.stringify
  const store={lock:(_,f)=>f(),worker:(_,f)=>f(),
    read:s=>structuredClone(rows.get(key(s))),write:(s,v)=>rows.set(key(s),structuredClone(v))}
  const open=()=>chatsController(scope,store)
  const c=open()
  const item=(id,groups=[])=>({scope,domain:'chat',id,groups,archiveSafe:true,supported:true,createdMs:10,title:'PRIVATE'})
  const a=item('A'),b=item('B'),d=item('D',['G']),items=[a,b,d]
  const {policy,mode}=await c.view()
  assert.equal(mode,'off')
  assert.equal(c.preview(policy,items).eligible,3)
  assert.equal(rows.size,0)
  assert.equal((await c.apply(policy)).policy.revision,2)
  await assert.rejects(c.apply(policy),/STALE_POLICY/)
  await c.exclude({revision:2,group:'chats',id:'B',exclude:true})
  await c.exclude({revision:3,group:'groups',id:'G',exclude:true})
  const scan=(revision,cycle,complete=true)=>c.scan({revision,cycle,complete,items})
  await assert.rejects(scan(4,0,false),/INCOMPLETE_SCAN/)
  await assert.rejects(c.scan({revision:4,cycle:0,complete:true,items:[a,a]}),/DUPLICATE/)
  assert.deepEqual((await scan(4,0)).counts,{eligible:1,excluded:2,restricted:0,unavailable:0})
  assert(!JSON.stringify([...rows.values()]).includes('PRIVATE'))
  for(const k of Object.keys(scope))assert.equal((await chatsController({...scope,[k]:'new'},store).view()).mode,'off')
  let writes=0
  const ports={resolve:async ref=>items.find(x=>x.id===ref.id),capture:async x=>x.id,
    publish:async(x,id,check)=>{await check();assert.equal(x.id,id);writes++;return {state:'completed'}}}
  await assert.rejects(open().runOne({...ports,publish:async()=>({state:'accepted'})}),/UNCONFIRMED/)
  assert.equal((await open().view()).queued,1)
  await assert.rejects(c.runOne({...ports,capture:async()=>{await open().pause(4)}}),/DISABLED|REPLAN/)
  assert.equal(writes,0)
  assert.equal((await open().runOne(ports)).state,'idle')
  await open().resume(5)
  items.push(item('C'))
  assert.equal((await scan(6,1)).queued,2)
  const moved=await c.runOne({...ports,publish:async(x,id,guard)=>{a.groups=['G'];await guard()}})
  assert.equal(moved.state,'skipped')
  assert.equal((await open().runOne(ports)).state,'completed')
  assert.equal(writes,1)
  await assert.rejects(scan(6,1),/SCAN_BLOCKED/)
  a.groups=[]
  const tracked=(await c.view()).policy
  tracked.mode='selected'
  tracked.included.chats=['A','B']
  await c.apply(tracked)
  assert.equal((await scan(7,2)).queued,1)
  await c.runOne({...ports,publish:async()=>({state:'unchanged'})})
  assert.equal((await open().view()).queued,0)
  assert.equal((await open().view()).policy.mode,'selected')
  assert.equal(c.preview({...tracked,from:11},items).eligible,0)
  a.stamp=1000
  await scan(7,3)
  await c.runOne(ports)
  const idle=await scan(7,4)
  assert.equal(idle.queued,0)
  assert.equal(idle.progress.stable,1)
  a.stamp=1001
  assert.equal((await scan(7,5)).queued,1)
  await c.defer(7)
  assert.equal((await scan(7,6)).queued,1)
  await c.runOne(ports)
  assert.equal((await open().view()).progress.completed,1)
  console.log('PASS',provider,'Chats preview, Apply, restrictions, pause, restart, move, enrollment, unchanged')
 }
})().catch(e=>{console.error(e);process.exitCode=1})
