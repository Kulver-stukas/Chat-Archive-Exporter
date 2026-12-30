'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const base=process.argv[2]?path.resolve(process.argv[2]):path.resolve(__dirname,'..');
for(const f of ['contracts/storage-status','ui/archive-views','ui/workspace-state'])require(path.join(base,f));
async function run(mode){
 const ms=Date.UTC(2026,11,30),iso=n=>new Date(ms+n).toISOString(),semantic='a'.repeat(64);
 const c={id:'controlled_001',updated:iso(mode==='older'?2:0),title:'T',archived:false,containerObserved:true};
 const row={id:c.id,revision:'r',state:'verified',semantic,summary:{...c,updated:iso(1),captureContract:'v'}};
 let calls=0;
 const e=CAEWorkspaceState.evidence(async ids=>{
  assert.deepEqual(ids,[c.id]);calls++;
  return {schema:'cae.chat-evidence.v1',rows:[{...row,revision:mode==='race'&&calls>1?'other':'r'}]};
 },()=>true);
 const observe=()=>new Promise(r=>e.observe([c],true,r));
 await observe();
 const p=()=>e.project(c,{requiredCaptureContract:'v'});
 const bits=()=>['saved','unsaved','archived','active'].map(archive=>CAEArchiveViews.chatFilter([c],p,{archive}).length).join('');
 assert.equal(bits(),'1001');assert.equal(p().checks.time,0);
 let reads=0;
 const ok=await e.verifyRevision(c,'v',async()=>{
  reads++;assert.equal(p().checks.detail,'checking');
  assert.equal(await e.verifyRevision(c,'v',()=>assert.fail()),false);
  if(mode==='reset')e.clear();
  if(mode==='error')throw Error();
  return {revision:{providerUpdated:iso(mode==='changed'?3:1),semanticSha256:mode==='different'?'b'.repeat(64):semantic}};
 });
 assert.equal(reads,1);assert.equal(ok,mode==='matched');
 if(['reset','race'].includes(mode))assert.equal(p().indexed,false);
 else{
  assert.equal(p().checks.detail,mode==='error'?'unknown':mode);
  assert.equal(bits(),ok?'1010':'1001');
  assert(!JSON.stringify(p().checks).includes(semantic));
 }
 if(ok){
  c.title='other';assert.equal(bits(),'1001');c.title='T';
  c.updated=iso(2);assert.equal(bits(),'1001');
  c.updated=iso(0);e.clear();await observe();assert.equal(bits(),'1001');
  row.state='trash';e.clear();await observe();assert.equal(bits(),'0000');
  assert.equal(await e.verifyRevision(c,'v',()=>assert.fail()),false);
 }
 e.clear();
}
(async()=>{for(const m of ['matched','different','changed','older','race','reset','error'])await run(m);
 console.log('PASS AB-88 witnessed revision, wrong bytes, older detail, stale session, changed head and Trash');
})().catch(e=>{console.error(e);process.exitCode=1});
