// Runs in the top-level isolated world. No raw session or HTTP result crosses the bridge.
(()=>{
 const api=globalThis.ChatArchiveApi||globalThis.CAEProviderReadApi
 const provider=globalThis.ChatArchiveApi?'chatgpt':'claude'
 async function call(m){
  const s=await api.status(true)
  if(!s.observed||!s.accountId||!s.currentId)throw Error('NO_CHAT')
  const context={provider,account:s.userId||s.accountId,workspace:s.accountId,id:s.currentId,
    label:s.display||provider,title:document.title.slice(0,300)}
  if(m.kind==='context')return context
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
