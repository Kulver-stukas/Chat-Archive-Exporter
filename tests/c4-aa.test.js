'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=process.argv[2]?path.resolve(process.argv[2]):path.resolve(__dirname,'..');
const load=file=>require(path.join(root,file+'.js'));
load('contracts/storage-status');load('ui/archive-views');load('ui/workspace-state');
async function currency(){
 const ms=Date.UTC(2026,11,30,12,0,1,123),iso=new Date(ms).toISOString();
 const t={id:'TEST_00001',title:'T',projectId:'',updated:iso,archived:false,containerObserved:true};
 const ev=CAEWorkspaceState.evidence(async()=>({schema:'cae.chat-evidence.v1',rows:[
  {id:t.id,state:'verified',revision:'v',summary:{...t,captureContract:'c'}}]}),()=>true);
 await new Promise(r=>ev.observe([t],true,r));
 function check(p,want){
  const c={...t,...p},proj=x=>ev.project(x,{requiredCaptureContract:'c'});
  const bits=['saved','unsaved','archived','active'].map(archive=>CAEArchiveViews.chatFilter([c],proj,{archive}).length).join('');
  assert.equal(bits,want);return proj(c);
 }
 for(const updated of [iso,ms/1000,ms,String(ms/1000),String(ms),iso.replace('12:','15:').replace('Z','+03:00')]){
  assert.equal(check({updated},'1010').checks.time,1);
 }
 for(const updated of ['',null,undefined,'bad','2026-02-30T00:00:00Z',NaN,Infinity])assert.match(check({updated},'1000').note,/time/);
 for(const p of [{containerObserved:false},{projectMembershipKnown:false},{archived:undefined}])check(p,'1000');
 for(const p of [{updated:ms+1},{title:'New'},{archived:true},{projectId:'another'}])check(p,'1001');
}
async function monitor(){
 const src=fs.readFileSync(path.join(root,'ui/polling-monitor.js'),'utf8');
 const fn=src.slice(src.indexOf('async function command('),src.indexOf('  const settings='));
 for(const mode of ['normal','stale','early','exhaust']){
  let finish,task,reads=0,enabled=false,changes=0,mutations=0,live=true;
  const box={context:()=>({}),valid:()=>true,current:()=>live,controls(){},generation:0,busy:false,timer:null,error:null,transition:null,
   setTimeout:(f,t)=>{if(t!==450)task=f;return f},clearTimeout:f=>{if(task===f)task=null},dirty:()=>false,refresh(){},schedule(){},status(){},
   publish(v){enabled=v.enabled;changes++},
   call(type){if(type==='inspect'){reads++;return {enabled:reads>=2&&mode!=='exhaust'}}mutations++;return new Promise(r=>finish=r)}};
  const promise=vm.runInNewContext(fn+';command("unpause")',box);
  assert.equal(box.transition.label,'Resuming…');assert.equal(box.busy,true);
  const late=task;
  if(mode==='stale')live=false;
  for(let i=0;task&&i<8&&mode!=='early';i++){const cb=task;task=null;await cb();}
  assert.equal(enabled,mode==='normal');assert.equal(reads,({normal:2,stale:0,early:0,exhaust:6})[mode]);
  finish({enabled:true});await promise;await late();
  assert.equal(mutations,1);assert.equal(changes,({normal:2,stale:0,early:1,exhaust:1})[mode]);
  assert(!box.transition&&!box.busy);
 }
}
(async()=>{await currency();await monitor();console.log('PASS AA-88 time, unknown, changed, delayed, bounded and stale readback')})().catch(e=>{console.error(e);process.exitCode=1});
