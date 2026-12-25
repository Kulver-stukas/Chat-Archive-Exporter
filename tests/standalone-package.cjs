// Run against the unpacked Actions ZIP. No authenticated requests.
'use strict'
const {Dir}=require('./standalone-fsa')
globalThis.indexedDB=require('./fake-idb').createFakeIndexedDB().indexedDB
const {captureArchive}=require('./readable-vault-fixtures')
const assert=require('node:assert/strict'),path=require('node:path')
const root=path.resolve(process.argv[2])
let worker,c,obs
const tab={id:7,url:'https://chatgpt.com/c/fixture'}
Object.assign(chrome.runtime,{id:'fixture',getURL:p=>'chrome-extension://fixture/'+p,onMessage:{addListener(fn){worker=fn}}})
chrome.tabs={query:async()=>[tab],sendMessage:async(_,m)=>({value:m.kind==='context'?c:obs})}
;(async()=>{
 await import(require('url').pathToFileURL(path.join(root,'standalone/browser/worker.mjs')))
 const db=CAEWriterCoordinator.browser
 for(const provider of ['chatgpt','claude']){
  obs=captureArchive(provider,{browserScope:true}).artifact
  const {workspaceId:workspace,artifactId:id}=obs.identity
  c={provider,workspace,id,account:workspace,label:'Synthetic'}
  tab.url=provider==='claude'?'https://claude.ai/chat/'+id:'https://chatgpt.com/c/'+id
  const send=(action,extra={})=>new Promise(resolve=>worker({version:1,type:'CURRENT_REQUEST',requestId:crypto.randomUUID(),context:{...c,tab:tab.id},action,...extra},{id:'fixture',url:chrome.runtime.getURL('panel.html')},resolve))
  const invoke=async(...args)=>{const x=await send(...args);assert(!x.error,JSON.stringify(x));return x.value}
  const {rows,digest}=await invoke('select')
  assert.equal(rows.length,2)
  for(const format of ['markdown','html','json']){
   const d=await invoke('download',{format})
   assert(d.file.text.includes('Answer A'))
   const selected=await invoke('download',{format,selection:{digest,ids:[rows[1].id]}})
   assert(!selected.file.text.includes('Question')&&selected.file.text.includes('Answer A'))
  }
  assert.equal((await send('download',{format:'markdown',selection:{digest:'stale'}})).error,'SELECTION_CHANGED')
  assert.equal((await send('save')).error,'UNAVAILABLE')
  console.log('PASS packaged',provider,'full and selected downloads, stale selection, disconnected save')
 }
})().catch(e=>{console.error(e);process.exitCode=1})
