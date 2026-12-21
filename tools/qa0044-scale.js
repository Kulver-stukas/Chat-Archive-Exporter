'use strict';
// Synthetic, process-local FSA. Never connects to a real provider or Vault.
const {assert,F,newDir,access,runtime,fixtures}=require('../tests/fsa-v3-fixture');
require('../lib/working-vault');
(async()=>{
 const count=Number(process.argv[2]||20),provider=process.argv[3]||'chatgpt';
 assert([20,100,1000,10000].includes(count)&&['chatgpt','claude'].includes(provider));
 const dir=newDir(),out=newDir(),ac=access(provider,dir);
 // These two root handles are never moved or nested by this harness.
 // Cache their relationship after the first real traversal, avoiding a
 // recursive walk of the in-memory tree on every simulated file operation.
 for(const [root,other] of [[dir,out],[out,dir]]){
  const resolve=root.resolve.bind(root);
  assert.equal(await resolve(other),null);
  root.resolve=async handle=>handle===other?null:resolve(handle);
 }
 const start=Date.now();let p,id;
 for(let n=0;n<count;n++){
  const cid='bbbbbbbb-1111-4222-8333-'+String(n).padStart(12,'0');
  const record=fixtures.captureArchive(provider,{browserScope:true,cid});
  if(!n){id=record.artifact.identity;await F.initialize(ac,id);p=await runtime().bind(id,ac);}
  assert.equal((await p.publish(record)).status,'saved');
 }
 console.log({provider,count,generateMs:Date.now()-start});
 for(let pass=1;pass<=2;pass++){
  const t=Date.now(),r=await global.CAEWorkingVault.collection(p,id,ac,out,async()=>{});
  assert.equal(r.chats,count);assert.equal(r.written,pass===1?2*count+1:0);
  console.log({...r,pass,ms:Date.now()-t,rss:process.memoryUsage().rss});
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
