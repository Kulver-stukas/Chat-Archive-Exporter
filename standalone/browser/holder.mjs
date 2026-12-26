// .88 working-v3 branch only. No provider, writer or permission request.
import {holder} from './access-host.mjs'
const probe=holder(k=>CAEWriterCoordinator.browser.transact('readonly',s=>s.get(k)))
let serial=Promise.resolve()
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(m?.target!=='cae-vault-context'||s.id!==chrome.runtime.id||s.tab||
    (s.url&&s.url!==chrome.runtime.getURL('standalone/browser/worker.mjs')))return
 const run=serial.then(()=>probe(m))
 serial=run.catch(()=>{})
 run.then(reply,()=>reply({ok:false}))
 return true
})
