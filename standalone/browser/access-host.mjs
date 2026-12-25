import {sameScope} from '../contracts/archive-policy.mjs'
import {folderKey} from './folder-key.mjs'

export function holder(read){
 const retained=new Map()
 return async({id,scope,action})=>{
   const result=(ok,permission=false)=>({id,ok,permission,count:retained.size})
   if(!sameScope(scope,scope)||!['retain','release'].includes(action))return result(false)
   const key=JSON.stringify([scope.provider,scope.account,scope.workspace,scope.vault])
   if(action==='release'){
     retained.delete(key)
     return result(true)
   }
   try{
     const row=await read(folderKey(scope))
     if(row?.rootId!==scope.vault||!row.physical||row.dir?.kind!=='directory')throw Error('ROOT')
     const dir=row.dir
     if(await dir.queryPermission({mode:'readwrite'})!=='granted'){
       retained.delete(key)
       return result(false,true)
     }
     const old=retained.get(key)
     if(old&&(old.physical!==row.physical||!await old.dir.isSameEntry(dir)))throw Error('ROOT')
     const meta=await dir.getDirectoryHandle('.cae')
     const file=await (await meta.getFileHandle('vault.json')).getFile()
     if(file.size>65536)throw Error('LIMIT')
     const marker=JSON.parse(await file.slice(0,65536).text())
     if(marker.schema!=='cae.vault.v3.experimental'||marker.schema_version!==3||
        marker.purpose!=='development-only'||marker.root_id!==row.rootId)throw Error('ROOT')
     retained.set(key,{dir,physical:row.physical})
     return result(true)
   }catch(e){
     retained.delete(key)
     return result(false,e.name==='NotAllowedError')
   }
 }
}

if(typeof document!=='undefined'){
 const handle=holder(k=>globalThis.CAEWriterCoordinator.browser.transact('readonly',s=>s.get(k)))
 let tail=Promise.resolve()
 chrome.runtime.onMessage.addListener((m,s,reply)=>{
   if(s.id!==chrome.runtime.id||s.tab||m?.target!=='cae.standalone.folder.v1'||
     (s.url&&s.url!==chrome.runtime.getURL('standalone/browser/worker.mjs')))return
   const op=tail.then(()=>handle(m))
   tail=op.catch(()=>{})
   op.then(reply,()=>reply({ok:false}))
   return true
 })
}
