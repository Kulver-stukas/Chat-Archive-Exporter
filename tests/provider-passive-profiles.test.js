'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const base=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(base,file),'utf8');

// Provider profiles may parse injected observations, but loading or calling them
// must never acquire ambient browser IO, register work, or construct controllers.
const box={URL,URLSearchParams};
for(const name of ['chrome','browser','document','window','navigator','indexedDB','fetch',
 'setTimeout','clearTimeout','setInterval','clearInterval','requestAnimationFrame','MutationObserver',
 'ChatArchiveSync','ChatArchiveVault','CAEBackgroundMonitor','CAEBackgroundServices','CAEBackgroundHostFactory']){
 Object.defineProperty(box,name,{get(){throw Error('Provider profile accessed ambient '+name);}});
}
vm.createContext(box);
vm.runInContext(read('contracts/background.js'),box);
for(const id of ['chatgpt','claude']){
 for(const kind of ['background','activity']){
  vm.runInContext(read(`providers/${id}/${kind}-profile.js`),box);
  const profile=box[kind==='background'?'CAEProviderBackgroundProfiles':'CAEProviderActivityProfiles'][id];
  assert.equal(profile.id,id);assert(Object.isFrozen(profile));
  for(const method of ['start','stop','startup','enable','pause','tick','armTab','capture','bind','inspect','createAlarm','render','mount']){
   assert(!(method in profile),`${id} ${kind} profile owns controller/UI method ${method}`);
  }
  if(profile.decodeLegacy){
   assert.equal(profile.decodeLegacy({}),null);
   assert.equal(profile.decodeLegacy({kind:'workspace',reason:'route'}).evidence,'hint');
   assert.equal(profile.decodeLegacy({conversationId:'aaaaaaaa-1111-4222-8333-000000000001',sampledAt:123}).evidence,'hint');
  }
  if(profile.snapshot){
   const input={document:{},location:{pathname:'/',search:''},includeWorkspace:true};
   const first=profile.snapshot(input),second=profile.snapshot(input);
   assert.deepEqual(first,second,'snapshot parsing must be deterministic for unchanged injected observations');
  }
 }
}

// The compatibility algorithms retain their public globals, while the provider
// tree no longer contains the job/lifecycle state machines that own policy.
for(const [old,current,global,methods] of [
 ['providers/chatgpt/background-inventory.js','lib/legacy-background-inventory.js','ChatArchiveBackgroundInventory',['abortLife','chatProjection','enrich','process','schedule']],
 ['providers/chatgpt/library-scan.js','lib/legacy-library-scan.js','ChatArchiveLibraryScan',['collectStep','job']]
]){
 assert.equal(fs.existsSync(path.join(base,old)),false,old+' must not own controller policy');
 const isolated=vm.createContext({});vm.runInContext(read(current),isolated);
 assert.deepEqual(Object.keys(isolated[global]).sort(),methods);
}
console.log('PASS: passive provider profiles have no ambient IO, scheduler or UI ownership; compatibility controllers retain their globals outside adapters');
