'use strict'
const assert=require('node:assert/strict')
;(async()=>{
 const {fresh,edit,decide}=await import('../standalone/contracts/archive-policy.mjs')
 const {createBackground}=await import('../standalone/application/background.mjs')
 const scope={vault:'local',provider:'one',account:'a',workspace:'w'}
 const base={scope,archiveSafe:true,supported:true}
 const chat={...base,domain:'chat',id:'c',groups:['folder','project']}
 const asset={...base,domain:'library',id:'r',types:['media','image'],aliases:['upload'],resolved:true}
 const cfg={...base,domain:'configuration',id:'agent1',section:'agents'}
 let policy=fresh(scope)
 const local=()=>({scope,enabled:true,revision:policy.revision,safeSections:['agents','schedules']})
 const eligible=item=>decide(policy,item,local()).allowed
 const change=(group,id,exclude=true)=>policy=edit(policy,{scope,revision:policy.revision,group,id,exclude})
 assert([chat,asset,cfg].every(eligible))
 assert(!decide(policy,chat,{...local(),enabled:false}).allowed)
 for(const key of Object.keys(scope))assert(!eligible({...chat,scope:{...scope,[key]:'other'}}))
 assert(!eligible({...asset,resolved:false}))
 assert(!eligible({...chat,groups:null}))
 for(const section of ['account_memory','project_memory','memory','credentials','unknown'])assert(!eligible({...cfg,section}))
 assert(!eligible({...cfg,archiveSafe:false}))
 change('groups','project')
 assert(!eligible(chat)&&eligible(asset))
 change('chats','c');change('groups','project',false)
 assert(!eligible(chat));change('chats','c',false)
 assert(eligible(chat))
 change('types','image')
 assert(!eligible(asset)&&!eligible({...asset,id:'future',aliases:[]}))
 change('objects','upload');change('types','image',false)
 assert(!eligible(asset)&&eligible({...asset,id:'future',aliases:[]}))
 change('settings','agent1')
 assert(!eligible(cfg)&&eligible({...cfg,id:'agent2'}))
 change('sections','agents')
 assert.deepEqual(decide(policy,cfg,local()).exclusion.reasons.map(x=>x.source),['item','section'])
 change('settings','agent1',false)
 assert(!eligible({...cfg,id:'agent2'}))
 assert(!eligible(cfg)&&eligible({...cfg,section:'schedules',id:'schedule1'}))
 assert.throws(()=>edit(policy,{scope,revision:1,group:'objects',id:'a',exclude:true}),/STALE/)
 change('objects','upload',false)
 let calls=0,writes=0,stage=''
 const worker=createBackground({
   resolve:async ref=>asset,readState:async()=>({policy,activation:local()}),
   capture:async(item,check)=>{await check();calls++;if(stage==='capture')change('types','media');return {}},
   publish:async(item,record,check)=>{if(stage==='commit')change('objects','r');await check();writes++}
 })
 const ref={scope,id:'r',domain:'library'}
 const job=(await worker.enqueue(ref)).job
 change('types','image')
 await assert.rejects(worker.execute(job),/EXCLUDED_TYPES/);assert.equal(calls,0)
 change('types','image',false);await assert.rejects(worker.execute(job),/REPLAN/)
 stage='capture';await assert.rejects(worker.execute((await worker.enqueue(ref)).job),/EXCLUDED_TYPES/)
 change('types','media',false);stage='commit'
 await assert.rejects(worker.execute((await worker.enqueue(ref)).job),/EXCLUDED_OBJECTS/)
 assert.equal(writes,0);change('objects','r',false);stage=''
 await worker.execute((await worker.enqueue(ref)).job);assert.equal(writes,1)
 console.log('PASS scoped policy, inherited, alias, future type and section exclusions, replan, transfer and commit checks')
})().catch(e=>{console.error(e);process.exitCode=1})
