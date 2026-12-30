'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const M=require('../lib/manual-commands'),E=require('../lib/export-selection');
const {createEnvironment}=require('./manual-fixtures');
const root=path.resolve(__dirname,'..');
const state={account:'one',provider:'chatgpt',epoch:1,tabId:42,dir:{name:'original'},currentId:'chat'};
function fixture(provider){
 const c={...state,provider},calls=[];
 const ports={context:()=>c,observe:async o=>{calls.push('observe');return {accountId:o.account,providerId:provider,currentId:'chat'};},
  grant:async()=>{calls.push('gesture');return true;},
  storage:{verify:async(p,a,d,access)=>{assert.equal(p,provider);assert.equal(a,'one');assert.equal(d,state.dir);calls.push(access);},
   pin:async()=>calls.push('pin'),discard:async()=>calls.push('discard')},
  dispatch:async request=>{calls.push('dispatch');return request;}};
 const input={provider,account:c.account,tabId:42,requestId:'manual-request',mode:'current',destination:'download',items:[{id:'chat',updated:1}]};
 return {c,ports,calls,input,run:patch=>M.submit({...input,...patch},ports)};
}
async function checks(provider){
 let f=fixture(provider);
 f.c.dir=null;
 const d=await f.run({});assert.equal(d.phase,'accepted');assert.equal(d.access,'none');assert.deepEqual(f.calls,['observe','dispatch']);
 const local={id:'saved',localOnly:true},live={id:'remote',updated:1};
 const rows=M.batch([live,local],['remote','saved','remote'],x=>M.chatDelivery(x,{localAvailable:true}));
 assert.deepEqual(rows.map(x=>x.localArchive),[false,true]);
 const mix={items:rows,mode:'all'};
 await assert.rejects(f.run(mix),{code:'BINDING_CHANGED'});
 f=fixture(provider);const task=f.run(mix);rows[0].updated=2;rows.reverse();
 assert.equal((await task).job.items[0].updated,1);assert.deepEqual(f.calls,['observe','read','pin','dispatch']);
 await assert.rejects(f.run({...mix,destination:'vault'}),{code:'INVALID_SOURCE'});
 f=fixture(provider);
 const intent={...E.DEFAULTS,completeConversation:false,conversationId:'chat',messageIds:['chosen'],branchNode:'leaf'};
 const result=await f.run({destination:'vault',branchNode:'leaf',exportSelection:intent});
 assert.deepEqual(f.calls,['gesture','observe','write','pin','dispatch']);assert.equal(result.job.branchNode,'leaf');assert(!('exportSelection' in result.job));
 f=fixture(provider);f.ports.validateSelection=i=>E.validate({id:'chat',branchNode:'other',messages:[{id:'chosen',role:'user'}]},i);
 await assert.rejects(f.run({exportSelection:intent}),{code:'SELECTION_CHANGED'});assert(!f.calls.includes('dispatch'));
 f.ports.validateSelection=()=>{};const selected=f.run({exportSelection:intent});intent.messageIds[0]='later';assert.deepEqual((await selected).job.exportSelection.messageIds,['chosen']);
 for(const change of [{account:'two'},{tabId:43},{epoch:2},{currentId:'changed'},{provider:'different'}]){
  f=fixture(provider);const pending=f.run({});Object.assign(f.c,change);
  await assert.rejects(pending,{code:'STALE_CONTEXT'});assert(!f.calls.includes('dispatch'));
 }
 f=fixture(provider);f.ports.storage.pin=async()=>{f.c.dir={name:'original'};};
 await assert.rejects(f.run(mix),{code:'BINDING_CHANGED'});assert.deepEqual(f.calls,['observe','read','discard']);
 f=fixture(provider);f.ports.storage={verify:async()=>{throw Error('foreign');}};
 await assert.rejects(f.run(mix),/foreign/);assert.equal((await f.run({})).access,'none');
 f=fixture(provider);f.ports.grant=async()=>false;
 await assert.rejects(f.run({destination:'vault'}),{code:'ACCESS_REQUIRED'});assert.deepEqual(f.calls,[]);
 f=fixture(provider);f.ports.dispatch=async()=>{throw Error('reply lost');};
 await assert.rejects(f.run(mix),/reply lost/);assert(!f.calls.includes('discard'));
 f=fixture(provider);const many=n=>({mode:'all',items:Array.from({length:n},(_,k)=>({id:String(k)}))});
 assert.equal((await f.run(many(30))).job.items.length,30);
 if(provider==='claude')await assert.rejects(f.run(many(31)),{code:'BATCH_LIMIT'});else await f.run(many(31));
 const job={id:'job',accountId:'one',provider},opts={snapshot:provider==='claude',provider,account:'one'};
 assert.equal(M.control(job,'retry',opts).action,opts.snapshot?'resume':'retry');
 assert.equal(M.control({...job,destination:'download'},'cancel',opts).kind,opts.snapshot?'export':'manual');
 assert.throws(()=>M.control(job,'retry',{...opts,account:'two'}),{code:'JOB_SCOPE'});
}
// Run the mounted ChatGPT callback with the production manual engine. No pre-bound handle.
async function panel(){
 const e=createEnvironment();e.downloadState='in_progress';
 const s=fs.readFileSync(path.join(root,'panel.js'),'utf8');
 const code=s.slice(s.indexOf('  async function exportChats('),s.indexOf('  async function snapshotSettings('));
 const env={manualPicker:{select:id=>assert.ok(id)},manualSubmitting:false,contextGeneration:1,legacyDescriptor:{id:'chatgpt'},selectionReady:()=>true,
  state:{scope:{accountId:e.account,observed:true},projects:[],selectedProjects:new Set(),mode:'all',tab:{id:1},directory:null},
  ChatArchiveManualStore:e.S,exportPrefs:E.DEFAULTS,visibleWorkspaceChats:()=>[e.chat(1),e.chat(2)],markBusy:()=>{},
  acceptedExport:async()=>{},showManual:()=>{},refreshManual:async()=>{},fail:error=>{throw error;},
  archiveCommand:(kind,action,{options})=>e.C.submit(options)};
 require('../contracts/pages');require('../lib/page-controller');
 const submit=Function('readPage',...Object.keys(env),code+'\nreturn exportChats;')(CAEPageController.reads(()=>{throw Error("Unexpected provider read");}),...Object.values(env));
 const job=await submit(env.visibleWorkspaceChats(),{destination:'download',selectionCount:2});
 assert.equal(job.status,'queued');assert.equal(e.handles.size,0);
 assert.equal((await e.drain()).status,'download_pending');assert.equal(e.root.children.size,0);
 const entries=await e.S.entries(job.id);assert.equal(entries.filter(x=>x.entryId.startsWith('chat:')).length,2);
 e.reload();await e.C.startup();await e.C.tick();assert.equal(e.downloads.length,1);
 e.downloads[0].state='complete';await e.C.downloadChanged({id:1,state:{current:'complete'}});
 assert.equal((await e.C.inspect()).active,false);
}
(async()=>{
 for(const page of ['panel','popup','options']){
  const html=fs.readFileSync(path.join(root,page+'.html'),'utf8');
  assert.equal(html.split('src="lib/manual-commands.js"').length,2);
  assert(html.indexOf('lib/manual-commands.js')<html.indexOf('ui/state.js'));
 }
 for(const p of ['chatgpt','claude','fixture'])await checks(p);
 await panel();
 console.log('PASS B1 provider and storage substitution, frozen intents, scope changes, admission, job control and panel restart');
})().catch(e=>{console.error(e);process.exitCode=1;});
