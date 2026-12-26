import {chatsController} from '../application/chats.mjs'
import {chatStore} from './chat-store.mjs'
import {sameScope} from '../contracts/archive-policy.mjs'
import {accessManager} from './access.mjs'
import {connect,describe,publish,staged} from './folders.mjs'

const db=globalThis.CAEWriterCoordinator.browser
const access=accessManager(db)
const read=k=>db.transact('readonly',s=>s.get(k))
const put=(k,v)=>db.transact('readwrite',s=>s.put(v,k))
const registry='standalone.enabled.v1',tick='standalone.chats.tick'
const session=s=>({provider:s.provider,account:s.account,workspace:s.workspace})
const matches=(s,c)=>Object.entries(session(s)).every(([k,v])=>c?.[k]===v)
const controller=s=>chatsController(s,chatStore())
const key=s=>'standalone.monitor.'+JSON.stringify([s.provider,s.account,s.workspace,s.vault])
const fail=reason=>{throw Error(reason)}
const cache=new Map()
const status=async s=>(await read(key(s)))||{state:'idle'}
const report=(s,state,wait=0)=>put(key(s),{state,retry:wait?Date.now()+wait:0})
// Serialize the policy transition with the access check, including
// reattachment to an already running subscription after a user gesture.
async function retain(scope,host){
 const folder=await describe(scope)
 if(!folder.writable||folder.rootId!==scope.vault){
   await host.release(scope)
   fail('VAULT_PERMISSION_REQUIRED')
 }
 await host.retain(scope)
 return folder
}
async function activate(scope,ctl,check,commit){
 await access.run(async host=>{
   await retain(scope,host)
   try{
     await check()
     await register(scope)
     await commit()
   }catch(e){
     if((await ctl.view()).mode!=='running')await host.release(scope)
     throw e
   }
 })
}
export async function connectFolder(c,m,check,rpc){
 return access.run(async host=>{
   const folder=await connect(c,m,check,async rootId=>{
     const old={...session(c),vault:rootId}
     if((await controller(old).view()).mode==='running')fail('PAUSE_FIRST')
   })
   const scope={...session(c),vault:folder.rootId}
   if(folder.writable&&(await controller(scope).view()).mode==='running'){
     await retain(scope,host)
     await ensureAlarm()
     if((await status(scope)).state!=='cooldown')await report(scope,'queued')
     cycle(scope,rpc,true).catch(()=>{})
   }
   return folder
 })
}
async function register(scope){
 await navigator.locks.request(registry,async()=>{
   const list=await read(registry)||[]
   if(!list.some(x=>sameScope(x,scope)))await put(registry,[...list,scope])
 })
 await ensureAlarm()
}
async function ensureAlarm(){
 if(!await chrome.alarms.get(tick))await chrome.alarms.create(tick,{periodInMinutes:1})
}
async function inventory(scope,tab,rpc){
 const data=await rpc(tab,'inventory',session(scope))
 const items=data.items.map(x=>({...x,domain:'chat',scope,supported:true,archiveSafe:true}))
 return {...data,items}
}
async function findTab(scope,rpc){
 const url=scope.provider==='claude'?['https://claude.ai/*']:['https://chatgpt.com/*','https://chat.openai.com/*']
 for(const tab of await chrome.tabs.query({url})){
   if(tab.discarded)continue
   try{if(matches(scope,await rpc(tab,'scope')))return tab}catch{}
 }
 fail('NO_SESSION')
}
async function cycle(scope,rpc,force=false){
 return navigator.locks.request(key(scope),{ifAvailable:true},async lock=>{
  if(!lock)return
  const ctl=controller(scope),v=await ctl.view(),revision=v.policy.revision
  if(v.mode!=='running')return
  try{
   const folder=await access.run(async host=>{
     if((await ctl.view()).mode!=='running')return null
     return retain(scope,host)
   })
   if(!folder)return
   const prior=await status(scope)
   if(prior.retry>Date.now()||(!force&&!v.queued&&!folder.pending&&['idle','partial'].includes(prior.state)&&Date.now()-v.lastScan<300000))return
   const tab=await findTab(scope,rpc)
   const checkSession=async()=>{
     if(!matches(scope,await rpc(tab,'scope')))fail('NO_SESSION')
   }
   const exclusive=fn=>navigator.locks.request('cae.current.manual',{ifAvailable:true},l=>l?fn():fail('VAULT_BUSY'))
   if(folder.pending){
     await exclusive(async()=>{
       const id=await staged(scope)
       if(!id)fail('PENDING')
       await publish({...scope,id},null,{check:checkSession},scope.vault)
     })
   }
   let data=cache.get(key(scope))
   if(!v.queued||!data||Date.now()-data.at>300000){
     await report(scope,'listing')
     const list=await inventory(scope,tab,rpc)
     if(!list.complete)fail('INCOMPLETE_INVENTORY')
     data={at:Date.now(),rows:new Map(list.items.map(({title,...x})=>[x.id,x]))}
     cache.set(key(scope),data)
     if(!v.queued)await ctl.scan({revision,cycle:v.cycle,complete:true,items:list.items})
   }
   await report(scope,'saving')
   for(let i=0;i<5;i++){
     const current=await ctl.view()
     if(current.policy.revision!==revision||!current.queued)break
     let detail
     try{
       await ctl.runOne({
         resolve:async ref=>{
           const row=data.rows.get(ref.id)
           if(!row)fail('MISSING_CHAT')
           return detail||row
         },
         capture:async item=>{
           const obs=await rpc(tab,'capture',{...session(scope),id:item.id,updated:item.stamp&&item.stamp<8640000000000000?new Date(item.stamp).toISOString():undefined})
           CAEConversationObservation.validate(obs,{providerId:scope.provider,workspaceId:scope.workspace,
             namespace:null,artifactId:item.id,kind:'cae.conversation'})
           const meta=obs.metadata
           if(meta.projectMembershipKnown!==true)fail('UNKNOWN_GROUPS')
           detail={...item,groups:meta.projectId?[meta.projectId]:[]}
           return obs
         },
         publish:(item,obs,guard)=>exclusive(async()=>{
           await checkSession()
           return publish({...scope,id:item.id},obs,{requestId:crypto.randomUUID(),check:guard,guard,automatic:true},scope.vault)
         })
       })
     }catch(e){
       const reason=e.code||e.message
       if(['MISSING_CHAT','UNKNOWN_GROUPS','INCOMPLETE_CONTENT','STILL_STREAMING','STALE_REVISION','OBSERVATION_STALE','PROVIDER_ERROR','INVALID_RESPONSE','UNSUPPORTED_CONTENT'].includes(reason)){
         await ctl.defer(revision)
       }else throw e
     }
   }
   const end=await ctl.view()
   if(!end.queued)cache.delete(key(scope))
   if(end.policy.revision===revision)await report(scope,end.queued?'queued':end.progress.deferred?'partial':'idle')
  }catch(e){
   if((await ctl.view()).policy.revision!==revision)return
   const reason=e.code||e.message
   let state=({ACCESS_DOCUMENT:'access',NO_SESSION:'session',SCOPE_CHANGED:'session',WORKSPACE_CHANGED:'session',AUTH_REQUIRED:'session',
    VAULT_BUSY:'busy',PENDING:'pending',VAULT_PERMISSION_REQUIRED:'folder',INCOMPLETE_INVENTORY:'incomplete',
    API_COOLDOWN:'cooldown',RATE_LIMIT:'cooldown',RATE_LIMITED:'cooldown'})[reason]||'attention'
   // A grant can expire between validation and a filesystem call.
   if(state==='attention'||state==='access'){
     const current=await describe(scope).catch(()=>null)
     if(current?.code==='VAULT_PERMISSION_REQUIRED')state='folder'
   }
   if((await ctl.view()).policy.revision!==revision)return
   await report(scope,state,state==='cooldown'?300000:state==='folder'?0:60000)
  }
 })
}
async function sweep(rpc){
 const scopes=await read(registry)||[]
 await Promise.allSettled(scopes.map(s=>cycle(s,rpc)))
}
export function installMonitor(rpc){
 chrome.alarms.onAlarm.addListener(a=>{if(a.name===tick)return sweep(rpc)})
 const restore=async()=>{if((await read(registry))?.length){await ensureAlarm();await sweep(rpc)}}
 chrome.runtime.onStartup.addListener(restore)
 chrome.runtime.onInstalled.addListener(restore)
 // .88 also repairs a missing alarm on every worker launch.
 read(registry).then(list=>list?.length&&ensureAlarm()).catch(()=>{})

}
export async function monitorRequest(m,scope,tab,rpc,check){
 const ctl=controller(scope)
 const snapshot=async()=>({...await ctl.view(),monitor:await status(scope)})
 switch(m.action){
   case 'chats.status':return snapshot()
   case 'chats.list':{
     const list=await inventory(scope,tab,rpc)
     await check()
     return {...await snapshot(),list}
   }
   case 'chats.apply':{
     if(!sameScope(scope,m.policy?.scope))fail('SCOPE_CHANGED')
     const list=await inventory(scope,tab,rpc)
     if(!list.complete)fail('INCOMPLETE_INVENTORY')
     const counts=ctl.preview(m.policy,list.items)
     if(Object.keys(counts).some(k=>counts[k]!==m.counts?.[k]))fail('PREVIEW_CHANGED')
     await check()
     await activate(scope,ctl,check,()=>ctl.apply(m.policy))
     break
   }
   case 'chats.pause':
     await access.run(async host=>{
       await ctl.pause(m.revision)
       cache.delete(key(scope))
       await host.release(scope)
     })
     return snapshot()
   case 'chats.resume':await activate(scope,ctl,check,()=>ctl.resume(m.revision));break
   case 'chats.scan':{
     if((await ctl.view()).mode!=='running')fail('NOT_RUNNING')
     break
   }
   default:fail('INVALID_INTENT')
 }
 if(m.action!=='chats.scan'&&(await status(scope)).state!=='cooldown')await report(scope,'queued')
 cycle(scope,rpc,true).catch(()=>{})
 return snapshot()
}
