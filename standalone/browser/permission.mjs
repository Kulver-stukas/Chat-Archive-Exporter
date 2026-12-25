import {folderKey} from './folder-key.mjs'
const grant=document.getElementById('grant')
const state=document.getElementById('status')
const key='folder-access.'+location.hash.slice(1)
const unavailable=()=>{state.textContent='Return to Current and request access for the original folder.'}
try{
 const ticket=(await chrome.storage.session.get(key))[key]
 await chrome.storage.session.remove(key)
 if(!ticket||ticket.until<Date.now())throw Error()
 const row=await CAEWriterCoordinator.browser.transact('readonly',s=>s.get(folderKey(ticket)))
 if(!row||row.rootId!==ticket.vault)throw Error()
 document.getElementById('folder').textContent=ticket.provider+' · '+row.dir.name
 const options={mode:'readwrite'}
 const permitted=await row.dir.queryPermission(options)==='granted'
 state.textContent=permitted?'Access is active now. This does not confirm access after closing.':'Chrome needs your permission to resume folder access.'
 grant.disabled=permitted
 grant.onclick=async()=>{
   grant.disabled=true
   try{
     const result=await row.dir.requestPermission(options)
     state.textContent=result==='granted'?'Access granted. For temporary access keep this tab open. Return to the provider and refresh Current.':'Access not granted. No folder was changed.'
   }catch{unavailable()}
 }
}catch{unavailable()}
