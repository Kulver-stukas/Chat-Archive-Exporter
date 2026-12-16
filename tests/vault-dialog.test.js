'use strict';
// Deterministic controller test. The separate browser test checks real DOM/user activation.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function fixture(){
 let dialog,gesture=false,calls=0,mode='ok';
 class El {
  constructor(){this.events={};this.children={};this.open=false;}
  setAttribute(){}
  set innerHTML(_){}
  querySelector(k){return this.children[k]??=new El();}
  addEventListener(k,fn){this.events[k]=fn;}
  showModal(){this.open=true;}
  close(){this.open=false;this.events.close?.();}
  remove(){}
  focus(){}
  fire(k){this.events[k]?.({preventDefault(){}});}
 }
 const ctx={document:{createElement(){return dialog=new El();},body:{append(){}}},showDirectoryPicker(opts){
  assert.equal(gesture,true);assert.equal(opts.mode,'readwrite');calls++;
  if(mode==='abort')throw Object.assign(Error('User aborted'),{name:'AbortError'});
  if(mode==='denied')throw Object.assign(Error('Denied'),{name:'NotAllowedError'});
  return Promise.resolve({name:'B'});
 }};
 vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../ui/vault-dialog.js'),'utf8'),ctx);
 const D=ctx.CAEUIVaultDialog,open=(perform,kind='change')=>D.confirm({kind,folder:'A',workspace:'Test',perform});
 const click=selector=>{gesture=true;try{dialog.querySelector(selector).fire('click');}finally{gesture=false;}};
 return {D,open,click,escape:()=>dialog.fire('cancel'),calls:()=>calls,mode:v=>mode=v};
}
test('cancel, Escape and concurrent confirmation never invoke the picker',async()=>{
 const f=fixture(),p=f.open(()=>f.D.pickDirectory());assert.equal(await f.open(()=>{throw Error('unexpected');}),null);
 f.click('[value=cancel]');assert.equal(await p,null);
 const q=f.open(()=>f.D.pickDirectory());f.escape();assert.equal(await q,null);assert.equal(f.calls(),0);
});
test('the later confirmation synchronously invokes picker under its own gesture',async()=>{
 const f=fixture(),p=f.open(()=>f.D.pickDirectory());
 await new Promise(r=>setTimeout(r,25));f.click('[value=confirm]');assert.equal((await p).name,'B');assert.equal(f.calls(),1);
});
test('only AbortError becomes a harmless cancellation; denied and stale propagate',async()=>{
 const f=fixture();f.mode('abort');let p=f.open(()=>f.D.pickDirectory());f.click('[value=confirm]');assert.equal(await p,null);
 f.mode('denied');p=f.open(()=>f.D.pickDirectory());f.click('[value=confirm]');await assert.rejects(p,/Denied/);
 p=f.open(()=>{throw Error('Workspace changed');});f.click('[value=confirm]');await assert.rejects(p,/Workspace changed/);assert.equal(f.calls(),2);
});
test('disconnect requires its own confirmation',async()=>{
 const f=fixture();let n=0,p=f.open(()=>++n,'disconnect');f.click('[value=cancel]');assert.equal(await p,null);assert.equal(n,0);
 p=f.open(()=>++n,'disconnect');f.click('[value=confirm]');assert.equal(await p,1);assert.equal(f.calls(),0);
});
