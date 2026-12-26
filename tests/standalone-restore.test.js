const assert=require('node:assert/strict')
;(async()=>{
 const {lookup,permission,grant,original}=await import('../standalone/browser/directory-access.mjs')
 const {folderKey}=await import('../standalone/browser/folder-key.mjs')
 const c={provider:'chatgpt',account:'a',workspace:'w'}
 let asks=0,state='granted',answer='granted'
 const dir={queryPermission:async()=>state,requestPermission:async()=>{asks++;return answer},isSameEntry:async d=>d===dir}
 const row={rootId:'root',dir}
 const db={transact:async(m,f)=>f({get:key=>key===folderKey(c)?row:null})}
 assert.equal(await permission((await lookup(db,c)).dir),'granted')
 assert.equal(await lookup(db,{...c,account:'b'}),null)
 await assert.rejects(original(db,c,'wrong',dir),/SCOPE_CHANGED/)
 await assert.rejects(original(db,c,'root',{...dir}),/SCOPE_CHANGED/)
 state='prompt'
 assert.equal(await permission(dir),'prompt')
 assert.equal(asks,0)
 await assert.rejects(grant(dir),/VAULT_PERMISSION_REQUIRED/)
 state='denied';answer='denied'
 await assert.rejects(grant(dir),/VAULT_PERMISSION_REQUIRED/)
 state=answer='granted';await grant(dir)
 assert.equal(await original(db,c,'root',dir),row)
 assert.equal(asks,3)
 console.log('PASS .88 passive restore, stale grant, denial, scope, exact reconnect')
})().catch(e=>{console.error(e);process.exitCode=1})
