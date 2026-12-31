'use strict';
const {assert,F,newDir,access,runtime,fixtures,list}=require('./fsa-v3-fixture');
require('../lib/working-vault');
const fs=require('fs'),path=require('path'),vm=require('vm');
(async()=>{
 const base=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(base,'readable.html'),'utf8');
 const buttons={},queue=[];
 global.document={getElementById:id=>buttons[id]??={},querySelectorAll:()=>Object.values(buttons)};
 global.showDirectoryPicker=async()=>queue.shift();
 global.fetch=()=>{throw Error('No network')};
 Object.defineProperty(global,'navigator',{value:{locks:{request:async(k,o,fn)=>fn(true)}}});
 for(const [,s] of html.matchAll(/script src="([^"]+)"/g))vm.runInThisContext(fs.readFileSync(path.join(base,s),'utf8'),{filename:s});
 for(const provider of ['chatgpt','claude']){
  const record=fixtures.captureArchive(provider,{browserScope:true}),id=record.artifact.identity;
  const source=newDir(),out=newDir(),ac=access(provider,source);
  await F.initialize(ac,id);
  const port=await runtime().bind(id,ac);
  assert.equal((await port.publish(record)).status,'saved');
  const baseline=await list(source);
  const partial=newDir();
  let halted=false;
  const scope={providerId:id.providerId,workspaceId:id.workspaceId,namespace:null};
  const build=()=>CAEWorkingVault.collection(port,scope,ac,partial,async()=>{if(halted)throw Error('interrupt')},false,{
   progress:s=>{if(s.written===1)halted=true}
  });
  await assert.rejects(build(),/interrupt/);
  assert(!partial.children.has('main.html'));
  halted=false;
  const recovered=await CAEWorkingVault.collection(port,scope,ac,partial,async()=>{},false,{});
  assert.equal(recovered.skipped,1);
  assert.equal(recovered.written,3);
  assert(partial.children.has('main.html'));
  queue.push(source,source,out);
  await buttons.source.onclick();assert.equal(buttons.output.disabled,false,buttons.status.textContent);
  await buttons.output.onclick();assert.equal(buttons.run.disabled,true);
  await buttons.output.onclick();assert.equal(buttons.run.disabled,false);
  await buttons.run.onclick();assert.match(buttons.status.textContent,/Open main.html/);
  const files=await list(out);
  assert.equal(files.length,4);
  await buttons.run.onclick();assert.match(buttons.status.textContent,/0 written/);
  const file=out.children.get('Chats').children.get(files.find(f=>f.startsWith('Chats/chat-')&&f.endsWith('.md')).split('/')[1]);
  const index=out.children.get('main.html'),before=index.data;
  file.data=F.encode('local edit');
  await buttons.run.onclick();assert.match(buttons.status.textContent,/conflicting/);
  assert.equal(F.decode(file.data),'local edit');assert.deepEqual(index.data,before);
  index.data=F.encode('edited index');
  await buttons.run.onclick();assert.match(buttons.status.textContent,/Edited or unrelated/);
  assert.deepEqual(await list(source),baseline);
  console.log('PASS offline UI, disjoint, repeat and edit protection',provider);
 }
})().catch(e=>{console.error(e);process.exitCode=1});
