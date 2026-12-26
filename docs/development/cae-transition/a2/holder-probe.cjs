// Run from the root of the .88 checkout with Node 24. Temporary copies only.
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {spawnSync} = require('node:child_process'), assert = require('node:assert/strict');
const root = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'cae-a2-'));
function edit(s,a,b) {
  assert.equal(s.split(a).length,2,'fixture or production anchor changed: '+a);
  return s.replace(a,()=>b);
}
function run(file) {
  const r = spawnSync(process.execPath,[file],{cwd:tmp,encoding:'utf8',timeout:60000});
  assert.equal(r.status,0,[file,r.error,r.stdout,r.stderr].join('\n'));
  return r.stdout;
}
// Keep the real probe, VaultContext, RPC payload, offscreen listener, FSA fixture
// and polling port. Only the Chrome transport and storage primitives are simulated.
const harness = `
const vm=require('node:vm'),fs=require('node:fs');
let receive;
const messages=[];
Object.assign(chrome.runtime,{
  id:'self', getURL:p=>'chrome-extension://self/'+p,
  getContexts:async()=>receive?[{}]:[],
  sendMessage:msg=>new Promise((resolve,reject)=>{
    if(!receive||!receive(msg,{id:'self'},reply=>{
      messages.push({provider:msg.provider,released:msg.monitorHandle===null,held:reply.result?.retained});
      resolve(reply);
    }))reject(Error('unhandled'));
  })
});
chrome.offscreen={
  async createDocument({url}){
    assert.equal(url,'offscreen.html');
    const world={console,Blob,ChatArchiveVault:global.ChatArchiveVault,
      get CAEProviderStorageProfiles(){return global.CAEProviderStorageProfiles},
      ChatArchiveManualStore:global.ChatArchiveManualStore,
      chrome:{runtime:{id:'self',onMessage:{addListener:fn=>{receive=fn}}}}};
    vm.runInNewContext(fs.readFileSync('offscreen.js','utf8'),world);
  },
  async closeDocument(){receive=null}
};
require('../lib/vault-context');
`;
try {
  for (const name of fs.readdirSync(root)) {
    if (['.git','dist','node_modules'].includes(name)) continue;
    if (!['tests','contracts','providers','ui','lib','docs','tools'].includes(name) &&
        !/\.(js|html|css|json|md)$/.test(name)) continue;
    fs.cpSync(path.join(root,name),path.join(tmp,name),{recursive:true});
  }
  const src=path.join(tmp,'lib/background-services.js');
  const baseline=fs.readFileSync(src,'utf8');
  const call="offscreen=await root.ChatArchiveVaultContext.working(id,s.account,worker.state==='granted'?s.handle:null);";
  const tests=['background84','offscreen-context','monitor-revision88','worker-access-messages','sync-access-lifecycle','manual-selection-jobs','library-job-recovery','common-vault-access'];
  const seed=fs.readFileSync(path.join(tmp,'tests/background84.test.js'),'utf8');
  let s=edit(seed,"require('../lib/workspace-snapshot');","require('../lib/workspace-snapshot');"+harness);
  s=edit(s,'const s=await m.inspectCached(account);',`
    const s=await m.inspectCached(account);
    const delivered=messages.filter(x=>x.provider===provider&&!x.released&&x.held===true).length;
    console.log('OBS '+JSON.stringify({provider,enabled:s.enabled,worker:s.access?.worker,
      holder:s.access?.offscreen,retained:s.access?.retained,delivered,alarm:alarms.has(m.alarm)}));`);
  s=edit(s,"assert(!alarms.has(m.alarm));",`
    assert(!alarms.has(m.alarm));
    if(delivered) assert(messages.some(x=>x.provider===provider&&x.released&&x.held===false));`);
  fs.writeFileSync(path.join(tmp,'tests/a2-check.js'),s);
  const results=[];
  for (const [variant,replacement] of [['baseline',call],['fault',"throw new Error('A2 simulated missing holder call');"],['restored',call]]) {
    fs.writeFileSync(src,edit(baseline,call,replacement));
    for(const t of tests) run('tests/'+t+'.test.js');
    const rows=run('tests/a2-check.js').split('\n').filter(x=>x.startsWith('OBS ')).map(x=>JSON.parse(x.slice(4)));
    assert.deepEqual(rows.map(r=>r.provider),['chatgpt','claude']);
    for(const row of rows){
      assert(row.enabled&&row.alarm&&row.worker==='granted');
      assert.equal(row.retained,variant!=='fault');
      assert.equal(row.holder,variant==='fault'?'error':'granted');
      assert.equal(row.delivered>0,variant!=='fault');
    }
    results.push({variant,passed:tests.length,rows});
  }
  assert.deepEqual(results[0].rows,results[2].rows);
  console.log(JSON.stringify({node:process.version,tests,results},null,2));
} finally {fs.rmSync(tmp,{recursive:true,force:true});}
