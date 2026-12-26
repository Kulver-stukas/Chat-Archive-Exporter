import {lookup,permission,original} from './directory-access.mjs'
import {createWriter} from '../storage/writer.mjs'
const db=globalThis.CAEWriterCoordinator.browser
const get=k=>db.transact('readonly',s=>s.get(k))
const put=(k,v)=>db.transact('readwrite',s=>s.put(v,k))
const drop=k=>db.transact('readwrite',s=>s.delete(k))
import {folderKey} from './folder-key.mjs'
export {folderKey}
export const candidateKey=id=>'standalone.candidate.'+id
export async function staged(c){const slot=await get(pending(c));return slot?.automatic?slot.intent.identity.artifactId:null}
const pending=c=>folderKey(c)+'.pending'
const fail=code=>{throw Error(code)}
function access(c,dir,check,rootId){
 const writer=createWriter({providerId:c.provider,validAccount:a=>a===c.workspace})
 return {writer,dir,development:true,check,rootId}
}
const owner=c=>({providerId:c.provider,workspaceId:c.workspace,namespace:null,kind:'cae.conversation',artifactId:c.id})
async function validate(c,row){
 if(!row)fail('DISCONNECTED')
 if(await permission(row.dir)!=='granted')fail('VAULT_PERMISSION_REQUIRED')
 const ac=access(c,row.dir,async()=>{},row.rootId)
 const opened=await CAEVaultV3FSA.opened(owner(c),ac)
 await opened.assertBound()
 const physical=await ac.writer.physicalRootIdentity(row.dir)
 if(!physical||row.physical&&physical!==row.physical)fail('V3_ROOT_CHANGED')
 return {dir:row.dir,physical,rootId:opened.rootId}
}
export async function describe(c){
 const row=await lookup(db,c)
 try{
  const verified=await validate(c,row)
  return {name:row.dir.name,rootId:verified.rootId,writable:true,pending:!!await get(pending(c))}
 }catch(e){return {writable:false,code:e.code||e.message,name:row?.dir?.name,rootId:row?.rootId}}
}
export async function connect(c,m,check,canReplace){
 const key=candidateKey(m.requestId)
 const dir=await get(key)
 await drop(key)
 if(!dir||dir.kind!=='directory')fail('INVALID_FOLDER')
 const old=m.action==='reconnect'?await original(db,c,m.rootId,dir):await lookup(db,c)
 if(old&&!await dir.isSameEntry(old.dir))await canReplace(old.rootId)
 if(await get(pending(c))&&(!old||!await dir.isSameEntry(old.dir)))fail('PENDING')
 await check()
 if(m.action==='initialize')await CAEVaultV3FSA.initialize(access(c,dir,check),owner(c))
 const row=await validate(c,old&&await dir.isSameEntry(old.dir)?old:{dir})
 await check()
 await put(folderKey(c),row)
 return describe(c)
}
export async function publish(c,obs,ctx,expectedRoot){
 const key=pending(c)
 const row=await validate(c,await get(folderKey(c)))
 if(row.rootId!==expectedRoot)fail('V3_ROOT_CHANGED')
 const ac=access(c,row.dir,ctx.guard|| (async()=>{}),row.rootId)
 const rt=CAEVaultV3Runtime.create()
 let slot=await get(key)
 if(obs){
  if(slot)fail('PENDING')
  const id=owner(c)
  if(!CAEArtifactObservation.sameIdentity(id,obs.identity))fail('SCOPE_CHANGED')
  if(obs.coverage.dialogue===false)fail('INCOMPLETE_CONTENT')
  const intent=await rt.pinDialogue(ctx.requestId,id,{scope:'selected_path',leaf:obs.content.data.active},ac)
  slot={intent,stage:null}
 }else if(!slot?.stage||slot.intent.identity.artifactId!==c.id)fail('PENDING_OTHER_CHAT')
 await ctx.check()
 const r=await rt.executeDialogue(slot.intent,ac,{
  pending:slot.stage?.checksum??null,
  load:async()=> (await get(key))?.stage??null,
  capture:async()=>obs||fail('PENDING'),
  stage:async stage=>{await ctx.check();await put(key,{intent:slot.intent,stage,automatic:ctx.automatic===true})},
  acknowledge:async(result,sum)=>{
    const saved=await get(key)
    if(saved?.stage?.checksum!==sum||saved.intent.checksum!==slot.intent.checksum)fail('STAGED_CHECKSUM')
    await put(key,{...saved,receipt:result.dialogueReceipt})
  },
  release:async sum=>{
    const saved=await get(key)
    if(saved?.stage?.checksum!==sum||!saved.receipt)fail('STAGED_CHECKSUM')
    await drop(key)
  }
 })
 return {state:r.status==='skipped'?'unchanged':'completed'}
}
export async function savedChats(c,rootId){
 const row=await validate(c,await get(folderKey(c)))
 if(row.rootId!==rootId)fail('V3_ROOT_CHANGED')
 const io=await CAEVaultV3FSA.opened(owner(c),access(c,row.dir,async()=>{},rootId))
 const rows=await io.enumerate('cae.conversation')
 return rows.map(x=>x.identity.artifactId)
}
