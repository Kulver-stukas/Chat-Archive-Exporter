'use strict';
const {assert,F,fixtures,access,newDir,runtime,setHook,entry,list,overwrite}=require('./fsa-v3-fixture');
require('../contracts/provider');require('../lib/working-vault');
const W=global.CAEWorkingVault;
(async()=>{
 for(const provider of ['chatgpt','claude'])for(const cut of [2,3]){
  const record=fixtures.captureArchive(provider,{browserScope:true}),id=record.artifact.identity,dir=newDir(),ac=access(provider,dir);
  await F.initialize(ac,id);
  const p=await runtime().bind(id,ac),saved=await p.publish(record),snap=await W.inspect(p,id);
  const retry=async()=>W.append(await runtime().bind(id,ac),id,{...snap.items[0],revision:snap.revision},
    async()=>({name:'copy.txt',mime:'text/plain',base64:'YWJj',bytes:3,representation:'user_copy'}),async()=>{});
  let count=0;
  setHook(()=>{if(++count===cut)throw Error('cut');});
  try{await assert.rejects(retry(),/cut/);}finally{setHook(null);}
  const paths=await list(dir);
  const empty=[];
  for(const n of paths)if(!(await entry(dir,n.split('/'))).data.length)empty.push(n);
  assert.equal(empty.length,1);assert(empty[0].includes(cut===2?'/payloads/':'/receipts/'));
  assert.equal((await retry()).state,'saved');
  assert.equal((await retry()).state,'skipped');
  assert.equal((await p.read(id)).revision,saved.revision);
  assert.equal((await W.collection(p,id,ac,newDir(),async()=>{})).placements,1);
 }
 const d=newDir(),f=await d.getFileHandle('user',{create:true});await overwrite(f,'');
 assert.equal(await F.replace(d,'user',F.encode('x'),null,100,async()=>{},{key:'unknown'}),false);
 assert.equal(f.data.length,0);
 console.log('PASS local proof for interrupted payload and receipt, unrelated empty file retained');
})().catch(e=>{console.error(e);process.exitCode=1;});
