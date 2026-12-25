import {holder} from './access-host.mjs'

// Revalidate the exact browser grant on each wake. A handle is not a grant.
export function accessManager(db){
 const handle=holder(k=>db.transact('readonly',s=>s.get(k)))
 let tail=Promise.resolve()
 async function call(action,scope){
   const result=await db.deadline(handle({scope,action}),8000,'Vault access check')
   if(!result.ok)throw Error(result.permission?'VAULT_PERMISSION_REQUIRED':'ACCESS_DOCUMENT')
 }
 return Object.freeze({run(fn){
   const task=tail.then(()=>fn({retain:s=>call('retain',s),release:s=>call('release',s)}))
   tail=task.catch(()=>{})
   return task
 }})
}
