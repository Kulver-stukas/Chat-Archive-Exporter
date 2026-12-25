'use strict'
const assert=require('node:assert/strict')
;(async()=>{
 const {currentController}=await import('../standalone/application/current.mjs')
 const {createRouter}=await import('../standalone/contracts/modules.mjs')
 const {mount}=await import('../standalone/ui/shell.mjs')
 const {translate:t}=await import('../standalone/ui/en.mjs')
 const scope={vault:'local',provider:'one',account:'a',workspace:'w'}
 let active=scope,count=0,flip=false
 const provider={capabilities:async()=>({current:true}),async observeCurrent(){if(flip)active={...scope,account:'b'};return {scope,observation:{}}}}
 const renderer={download:async()=>({state:'completed'})}
 const make=writable=>createRouter({context:()=>active,controllers:{current:currentController({provider,renderer,
  storage:{descriptor:async()=>({scope,writable}),saveCurrent:async()=>{count++;return {state:'accepted'}}}
 })}})
 const msg={version:1,scope,screen:'current',action:'save',requestId:'x'}
 await assert.rejects(make(false)(msg),/UNAVAILABLE/)
 assert.equal((await make(false)({...msg,action:'download'})).model.state,'completed')
 assert.equal((await make(true)(msg)).model.state,'accepted')
 await assert.rejects(make(true)({...msg,action:'wipe'}),/INVALID_INTENT/)
 flip=true;await assert.rejects(make(true)(msg),/SCOPE_CHANGED/);assert.equal(count,1)
 active=scope;flip=false
 const doc={createElement(){return {ownerDocument:doc,children:[],append(x){this.children.push(x)},replaceChildren(...a){this.children=a},addEventListener(k,fn){this[k]=fn}}}}
 for(const writable of [false,true]){
  const root=doc.createElement()
  const panel=mount(root,{surface:'panel',scope,t,open:()=>{},bridge:{request:make(writable)}})
  await panel.ready
  const [nav,download,save,status]=root.children
  assert.deepEqual(nav.children.map(x=>x.textContent),['Current','Chats','Library','Configuration'])
  assert.equal(save.disabled,!writable);assert.equal(download.disabled,false)
  await download.click();assert.equal(status.textContent,'Completed')
  if(writable){await save.click();assert.equal(status.textContent,'Queued')}
  panel.dispose();assert.equal(root.children.length,0)
 }
 console.log('PASS Current, disconnected download, scope switch, substituted storage and shell')
})().catch(e=>{console.error(e);process.exitCode=1})
