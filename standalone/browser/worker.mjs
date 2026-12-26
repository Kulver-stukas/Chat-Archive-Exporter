import './boot.mjs'
import {monitorRequest,installMonitor,connectFolder} from './monitor.mjs'
import {currentController} from '../application/current.mjs'
import {createRouter} from '../contracts/modules.mjs'
import {describe,publish,savedChats} from './folders.mjs'
// Read-only monitor refreshes must not force a provider session fetch every 3s.
// Only reuse a recent verified binding for this tab, URL and exact scope.
const bindings=new Map()
const fail=code=>{throw Error(code)}
async function active(){
 const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true})
 if(!tab?.id||!/^https:\/\/(chatgpt\.com|chat\.openai\.com|claude\.ai)\//.test(tab.url))fail('NO_CHAT')
 return tab
}
async function rpc(tab,kind,context){
 const result=await chrome.tabs.sendMessage(tab.id,{type:'CAE_CURRENT_84',kind,context},{frameId:0})
 if(!result?.value)fail(result?.error||'RELOAD')
 return result.value
}
const same=(a,b)=>['provider','account','workspace','id'].every(k=>a[k]===b?.[k])
function render(c,obs,m){
 const format=m.format
 if(!['markdown','html','json'].includes(format))fail('INVALID_FORMAT')
 const context={providerId:c.provider,workspaceId:c.workspace,conversationId:c.id,workspace:c.label,timeZone:'UTC'}
 let selection
 if(m.selection){
  if(m.selection.digest!==obs.revision.semanticSha256)fail('SELECTION_CHANGED')
  selection={completeConversation:false,conversationId:c.id,branchNode:obs.content.data.active,messageIds:m.selection.ids}
 }
 const {core}=CAEConversationPackage.prepareObservation(obs,{context,selection,documentFormat:format,metadataOnly:true})
 const {text,mime,extension}=CAECSDCore.renderPortable(core.document,format)
 return {text,mime,name:(obs.metadata.title||'Chat').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,110)+extension}
}
async function handle(m){
 if(m.version!==1||!/^[-a-f0-9]{36}$/.test(m.requestId))fail('INVALID_INTENT')
 const tab=await active()
 const binding=bindings.get(tab.id)
 if(m.action==='chats.status'&&binding&&binding.until>Date.now()&&binding.url===tab.url&&
    m.context?.tab===tab.id&&same(binding.context,m.context)&&binding.scope.vault===m.rootId){
   return monitorRequest(m,binding.scope,tab,rpc)
 }
 const c=await rpc(tab,'context')
 const check=async()=>{
  const now=await active()
  if(now.id!==tab.id||now.url!==tab.url)fail('SCOPE_CHANGED')
 }
 await check()
 if(m.action==='context')return {context:{...c,tab:tab.id},folder:await describe(c)}
 if(tab.id!==m.context?.tab||!same(c,m.context))fail('SCOPE_CHANGED')
 if(['initialize','open','reconnect'].includes(m.action))return connectFolder(c,m,check,rpc)
 const folder=await describe(c)
 const scope={provider:c.provider,workspace:c.workspace,account:c.account,vault:folder.rootId||'disconnected'}
 if(m.action.startsWith('chats.')){
  if(!folder.rootId||m.rootId!==folder.rootId||(!folder.writable&&!['chats.status','chats.pause'].includes(m.action)))fail('VAULT_PERMISSION_REQUIRED')
  if(m.action==='chats.verify')return savedChats(c,m.rootId)
  if(['chats.save','chats.download'].includes(m.action)){
    const target={...c,id:m.chatId}
    const obs=await rpc(tab,'capture',{provider:c.provider,account:c.account,workspace:c.workspace,id:m.chatId})
    await check()
    CAEConversationObservation.validate(obs,{providerId:c.provider,workspaceId:c.workspace,namespace:null,artifactId:m.chatId,kind:'cae.conversation'})
    if(m.action==='chats.download')return {file:render(target,obs,{format:m.format})}
    return publish(target,obs,{...m,check},m.rootId)
  }
  if(m.action==='chats.status'||m.action==='chats.list'){
    if(bindings.size>=20)bindings.clear()
    bindings.set(tab.id,{context:c,scope,url:tab.url,until:Date.now()+60000})
  }
  return monitorRequest(m,scope,tab,rpc,check)
 }
 if(m.action==='recover')return publish(c,null,{...m,check},m.rootId)
 async function observe(kind){
  const obs=await rpc(tab,kind,c)
  await check()
  CAEConversationObservation.validate(obs,{providerId:c.provider,workspaceId:c.workspace,namespace:null,artifactId:c.id,kind:'cae.conversation'})
  return obs
 }
 if(m.action==='select'){
  const obs=await observe('download')
  const rows=CAEConversationObservation.project(obs).messages.map(x=>({id:x.id,role:x.role,text:String(x.textContent||x.content||'').slice(0,140)}))
  return {rows,digest:obs.revision.semanticSha256}
 }
 let file
 const controller=currentController({
  provider:{capabilities:async()=>({current:true}),observeCurrent:async(_,action)=>({scope,observation:await observe(action==='save'?'archive':'download')})},
  storage:{descriptor:async()=>({...folder,scope,writable:folder.writable&&folder.rootId===m.rootId}),
    saveCurrent:(obs,ctx)=>publish(c,obs,ctx,m.rootId)},
  renderer:{download:async obs=>{file=render(c,obs,m);return {state:'completed'}}}
 })
 const dispatch=createRouter({context:async()=>{await check();return scope},controllers:{current:controller}})
 const {model}=await dispatch({version:1,scope,requestId:m.requestId,screen:'current',action:m.action})
 return {...model,file}
}
const origins=['panel.html','popup.html'].map(x=>chrome.runtime.getURL(x))
chrome.runtime.onMessage.addListener((m,s,respond)=>{
 if(s.id!==chrome.runtime.id||!origins.includes(s.url)||m?.type!=='CURRENT_REQUEST')return
 const run=()=>handle(m)
 const op=['save','chats.save','recover','initialize','open','reconnect'].includes(m.action)?navigator.locks.request('cae.current.manual',{ifAvailable:true},lock=>lock?run():fail('VAULT_BUSY')):run()
 op.then(value=>respond({requestId:m.requestId,value}),e=>{
  const code=e.code||e.message
  respond({requestId:m.requestId,error:/^[A-Z][A-Z_0-9]{1,60}$/.test(code)?code:'RELOAD'})
 })
 return true
})

if(chrome.alarms)installMonitor(rpc)
