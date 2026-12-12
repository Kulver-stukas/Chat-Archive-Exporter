'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const P=require('../lib/sync-policy.js');
const sync=fs.readFileSync(path.join(__dirname,'../lib/sync.js'),'utf8');
const start=sync.indexOf('  const configPath='),end=sync.indexOf('  const timer=runtime.wakeTimer',start);
assert(start>=0&&end>start);
(async()=>{
  let stored=null,writes=0;
  const V={storage:{resourcePath:()=>'.cae/sync.json'},readJson:async()=>stored,
    writeFile:async(_d,_p,t)=>{stored=JSON.parse(t);writes++;}};
  const save=new Function('V','P',sync.slice(start,end)+'return saveConfig;')(V,P);
  const c={account_id:'account-test',prefix:'Workspace_test',enabled:true,scope:'workspace',enrollment:'tracked',sources:true,totals:{chats_saved:1},queue:[]};
  assert(await save(c,{}));assert.equal(writes,1);
  stored.updated_at='prior-time';assert.equal(await save(c,{}),false);assert.equal(writes,1);assert.equal(stored.updated_at,'prior-time');
  Object.assign(stored,{status:'idle',message:'old',queued_jobs:1,tracked_chats:2,totals:{chats_saved:1}});
  for(let i=0;i<30;i++){c.totals.chats_saved=i;c.status='running';c.message='observation '+i;c.queue=[{id:i}];c.tracked_chats=i;assert.equal(await save(c,{}),false);}
  assert.equal(writes,1);c.sources=false;assert(await save(c,{}));assert.equal(writes,2);assert.equal(stored.sources,false);assert.equal('totals' in stored,false);assert.equal(c.totals.chats_saved,29);
  console.log('PASS: four actual saveConfig scenarios');
})().catch(e=>{console.error(e);process.exitCode=1;});
