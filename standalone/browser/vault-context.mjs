// .88 VaultContext. Calls serialized by accessManager. The holder never
// authorizes a write and a failed diagnostic must not block a valid writer.
export function vaultContext(api){
 const url='standalone/browser/holder.html'
 const exists=async()=>!!(await api.runtime.getContexts({
   contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[api.runtime.getURL(url)]
 })).length
 return async(action,scope)=>{
   if(!await exists()){
     if(action==='release')return
     try{await api.offscreen.createDocument({url,reasons:['BLOBS'],
       justification:'Verify bounded Vault metadata Blobs for enabled archive folders.'})}
     catch(e){if(!await exists())throw e}
   }
   const id=crypto.randomUUID()
   const reply=await api.runtime.sendMessage({target:'cae-vault-context',id,action,scope})
   if(reply?.id!==id)throw Error('ACCESS_DOCUMENT')
   if(reply.count===0&&await exists())await api.offscreen.closeDocument()
   if(!reply.ok)throw Error('ACCESS_DOCUMENT')
 }
}
