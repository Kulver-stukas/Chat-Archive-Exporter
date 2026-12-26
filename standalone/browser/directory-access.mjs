// Adapted from .88 CAEVaultAccess.lookup / grant and Tools.restoreGranted.
// Read the durable binding on each visit. No prompt on a background path.
import {folderKey} from './folder-key.mjs'
export const lookup=(db,c)=>db.transact('readonly',s=>s.get(folderKey(c)))
export async function permission(dir){
 if(!dir)return 'no_handle'
 const state=await dir.queryPermission({mode:'readwrite'})
 if(!['granted','prompt','denied'].includes(state))throw Error('ACCESS_DOCUMENT')
 return state
}
export async function grant(dir){
 // Must be the first browser call in the click handler.
 if(!dir||await dir.requestPermission({mode:'readwrite'})!=='granted'||
    await permission(dir)!=='granted')throw Error('VAULT_PERMISSION_REQUIRED')
}
export async function original(db,c,rootId,dir){
 const row=await lookup(db,c)
 if(!row||!rootId||row.rootId!==rootId||!await row.dir.isSameEntry(dir))throw Error('SCOPE_CHANGED')
 return row
}
