'use strict';
// Deterministic controller test. The separate browser test checks real DOM/user activation.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function fixture(){
 let dialog,gesture=false,calls=0,mode='ok';const events=[];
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
 const ctx={navigator:{userActivation:{get isActive(){return gesture}}},document:{createElement(){return dialog=new El();},body:{append(){}}},showDirectoryPicker(opts){
  assert.equal(gesture,true);assert.equal(opts.mode,'readwrite');calls++;
  if(mode==='abort')throw Object.assign(Error('User aborted'),{name:'AbortError'});
  if(mode==='denied')throw Object.assign(Error('Denied'),{name:'NotAllowedError'});
  return Promise.resolve({name:'B'});
 }};
 for(const file of ['../contracts/ui-strings.js','../ui/vault-dialog.js'])vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,file),'utf8'),ctx);
 const D=ctx.CAEUIVaultDialog,open=(perform,kind='change')=>D.confirm({kind,folder:'A',workspace:'Test',perform,observe:v=>events.push(v)});
 const click=selector=>{gesture=true;try{dialog.querySelector(selector).fire('click');}finally{gesture=false;}};
 return {D,open,click,events,escape:()=>dialog.fire('cancel'),calls:()=>calls,mode:v=>mode=v};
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

test('operator handoff outcomes are separately classified without names or paths',async()=>{
 const f=fixture();const stages=()=>f.events.map(x=>x.stage);
 let p=f.open(()=>f.D.pickDirectory(v=>f.events.push(v)));f.click('[value=cancel]');assert.equal(await p,null);
 assert.deepEqual(stages(),['confirmation_shown','confirmation_cancel']);
 f.mode('abort');p=f.open(()=>f.D.pickDirectory(v=>f.events.push(v)));f.click('[value=confirm]');await p;
 assert.deepEqual(stages().slice(-4),['confirmation_shown','confirmation_approved','picker_open','picker_abort']);
 assert.equal(f.events.at(-2).userActivation,true);assert.equal(f.events.at(-1).errorName,'AbortError');
 assert(f.events.every(x=>Object.keys(x).every(k=>['stage','errorName','userActivation'].includes(k))));
 f.mode('ok');p=f.D.chooseDirectory({confirmChange:true,folder:'PRIVATE',workspace:'PRIVATE',beforePick(){},observe:v=>f.events.push(v)});
 f.click('[value=confirm]');assert.equal((await p).name,'B');assert.deepEqual(stages().slice(-4),['confirmation_shown','confirmation_approved','picker_open','picker_selected']);
 assert(!JSON.stringify(f.events).includes('PRIVATE'));
});
