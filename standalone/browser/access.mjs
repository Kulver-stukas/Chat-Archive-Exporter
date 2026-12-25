// The worker owns subscriptions and writes. The document owns only live handles.
const path='standalone/browser/access.html'
const target='cae.standalone.folder.v1'
export function accessManager(api,deadline){
 const url=api.runtime.getURL(path)
 let tail=Promise.resolve()
 const serial=fn=>{
   const task=tail.then(fn)
   tail=task.catch(()=>{})
   return task
 }
 const exists=async()=>!!(await api.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[url]})).length
 async function call(action,scope){
   try{
     const present=await exists()
     if(!present){
       if(action==='release')return
       await api.offscreen.createDocument({url:path,reasons:['BLOBS'],
         justification:'Read and validate the selected Vault marker as a bounded File Blob and retain its directory while background archiving is enabled.'})
     }
     const id=crypto.randomUUID()
     const reply=await deadline(api.runtime.sendMessage({target,action,scope,id}),8000,'Vault document')
     if(reply?.id!==id||!Number.isInteger(reply.count))throw Error('ACCESS_DOCUMENT')
     if(reply.count===0)await api.offscreen.closeDocument()
     if(!reply.ok)throw Error(reply.permission?'VAULT_PERMISSION_REQUIRED':'ACCESS_DOCUMENT')
   }catch(e){
     throw Error(e.message==='VAULT_PERMISSION_REQUIRED'?e.message:'ACCESS_DOCUMENT')
   }
 }
 return Object.freeze({
   run:fn=>serial(()=>fn({retain:s=>call('retain',s),release:s=>call('release',s)}))
 })
}
