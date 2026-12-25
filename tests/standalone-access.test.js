'use strict'
const assert=require('node:assert/strict')
;(async()=>{
 const {holder}=await import('../standalone/browser/access-host.mjs')
 const {accessManager}=await import('../standalone/browser/access.mjs')
 const {folderKey}=await import('../standalone/browser/folder-key.mjs')
 const rows=new Map()
 const scopes=['chatgpt','claude'].map(provider=>({provider,account:'a',workspace:'w',vault:provider+'-root'}))
 function create(scope){
   const marker={schema:'cae.vault.v3.experimental',schema_version:3,purpose:'development-only',root_id:scope.vault}
   const dir={kind:'directory',permission:'granted',async queryPermission({mode}){
     assert.equal(mode,'readwrite');return this.permission
   },isSameEntry:async other=>other===dir,
   async getDirectoryHandle(name,options){
     assert.equal(name,'.cae');assert.equal(options,undefined)
     return {async getFileHandle(name,options){
       assert.equal(name,'vault.json');assert.equal(options,undefined)
       return {getFile:async()=>new Blob([JSON.stringify(marker)])}
     }}
   }}
   const row={dir,rootId:scope.vault,physical:'physical-'+scope.vault}
   rows.set(folderKey(scope),row)
   return {dir,marker}
 }
 const [a,b]=scopes.map(create)
 let active,created=0,count=0
 const api={runtime:{getURL:p=>p,getContexts:async()=>active?[{}]:[],sendMessage:async m=>{
   const reply=await active(m);count=reply.count;return reply
 }},offscreen:{async createDocument(opts){
   assert(!active);assert.deepEqual(opts.reasons,['BLOBS'])
   created++;active=holder(k=>rows.get(k))
 },async closeDocument(){assert.equal(count,0);active=null}}}
 const manager=accessManager(api,p=>p)
 const keep=s=>manager.run(h=>h.retain(s))
 const drop=s=>manager.run(h=>h.release(s))
 await drop(scopes[0]);assert.equal(created,0)
 await Promise.all(scopes.map(keep));assert.equal(created,1);assert.equal(count,2)
 await keep(scopes[0]);assert.equal(count,2)
 await drop(scopes[0]);assert.equal(count,1)
 a.dir.permission='prompt'
 await assert.rejects(keep(scopes[0]),/VAULT_PERMISSION_REQUIRED/);assert.equal(count,1)
 a.dir.permission='granted';await keep(scopes[0]);assert.equal(count,2)
 b.dir.permission='denied';await assert.rejects(keep(scopes[1]),/VAULT_PERMISSION_REQUIRED/)
 assert.equal(count,1)
 a.marker.root_id='wrong';await assert.rejects(keep(scopes[0]),/ACCESS_DOCUMENT/)
 assert.equal(active,null)
 a.marker.root_id=scopes[0].vault;await keep(scopes[0])
 active=null
 await keep(scopes[0]);assert.equal(created,3)
 await drop(scopes[0]);assert.equal(active,null)
 console.log('PASS access document isolation, release, prompt, denial, reconnect, marker mismatch and restoration')
})().catch(e=>{console.error(e);process.exitCode=1})
