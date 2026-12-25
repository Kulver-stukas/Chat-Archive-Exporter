// Runs in the top-level isolated world. No raw session or HTTP result crosses the bridge.
(()=>{
 const api=globalThis.ChatArchiveApi||globalThis.CAEProviderReadApi
 const provider=globalThis.ChatArchiveApi?'chatgpt':'claude'
 async function call(m){
  const s=await api.status(true)
  if(!s.observed||!s.accountId||(!s.currentId&&!['scope','inventory','capture'].includes(m.kind)))throw Error('NO_CHAT')
  const context={provider,account:s.userId||s.accountId,workspace:s.accountId,id:s.currentId,
    label:s.display||provider,title:document.title.slice(0,300)}
  if(m.kind==='context'||m.kind==='scope')return context
  if(['inventory','capture'].includes(m.kind)){
   if(!['provider','account','workspace'].every(k=>m.context?.[k]===context[k]))throw Error('SCOPE_CHANGED')
   if(m.kind==='capture'){
    const {id,updated}=m.context
    return api.observeConversation({id,updated:updated||undefined},s.accountId,{purpose:'archive',scope:'selected_path'})
   }
   const raw=await api.listAll(()=>{},s.accountId)
   const end=await api.status(true)
   if(!end.observed||end.accountId!==s.accountId||(end.userId||end.accountId)!==context.account)throw Error('SCOPE_CHANGED')
   const claude=provider==='claude'
   const complete=claude?raw.coverage?.activeChats===true&&raw.coverage?.ownedActiveProjects===true:raw.inventory_complete===true
   const stamp=x=>{
    if(x==null||x==='')return null
    const n=Number(x),t=Number.isFinite(n)?(n<1e11?n*1000:n):Date.parse(x)
    return Number.isFinite(t)?Math.round(t):null
   }
   return {complete,limited:claude,archived:!claude||raw.coverage?.archivedChats===true,
    projects:raw.projects.map(x=>({id:x.id,name:String(x.name||'Project').slice(0,200)})),
    items:raw.items.map(x=>{
     const known=claude?x.projectMembershipKnown:x.containerObserved
     return {id:x.id,title:String(x.title||'Untitled').slice(0,240),archived:x.archived===true,
       groups:x.projectId?[x.projectId]:known===true?[]:null,
       createdMs:stamp(x.created),updated:x.updated||null,stamp:stamp(x.updated)}
    })}
  }
  if(!['archive','download'].includes(m.kind)||!['provider','account','workspace','id'].every(k=>m.context?.[k]===context[k]))
    throw Error('SCOPE_CHANGED')
  return api.observeConversation({id:s.currentId},s.accountId,{purpose:m.kind,scope:'selected_path',requireCurrent:true})
 }
 chrome.runtime.onMessage.addListener((m,s,reply)=>{
  if(m?.type!=='CAE_CURRENT_84'||s.id!==chrome.runtime.id||s.tab)return
  call(m).then(value=>reply({value}),e=>reply({error:e.code||(/^(NO_CHAT|SCOPE_CHANGED)$/.test(e.message)?e.message:'PROVIDER_ERROR')}))
  return true
 })
})()
