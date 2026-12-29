'use strict';
const assert=require('node:assert/strict'),{monitoringApply}=require('../lib/archive-job-runtime');
(async()=>{
 const rows=new Map(),actual=new Map(),calls=[],key=o=>JSON.stringify([o.provider,o.account]);
 const a={provider:'chatgpt',account:'fixture-A'},b={provider:'claude',account:'fixture-B'};
 const current={state:'current'},initial=()=>({chat:{enabled:false},library:{enabled:false}});
 const state=o=>{const k=key(o);if(!actual.has(k))actual.set(k,initial());return actual.get(k);};
 let pin='root-A',offline=false,rejectLibrary=true;
 const io={read:async o=>{const row=rows.get(key(o));return row&&JSON.parse(JSON.stringify(row,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v));},write:async(o,r)=>rows.set(key(o),structuredClone(r)),inspect:async o=>structuredClone(state(o)),
  validate:async(o,d)=>{if(o.provider==='claude'&&d.chat.sources)throw Object.assign(Error('Unsupported'),{code:'CAPABILITY_MODE_UNAVAILABLE'});},
  pin:async o=>{calls.push(['pin',key(o)]);if(offline)throw Object.assign(Error('Offline'),{code:'AUTH_REQUIRED'});return pin;},
  change:async(o,l,d)=>{calls.push([l,key(o),d.enabled]);if(l==='library'&&d.enabled&&rejectLibrary)throw Object.assign(Error('Interrupted'),{code:'VAULT_BUSY'});state(o)[l]=l==='chat'?{...d,vaultRelation:current}:d.enabled?{enabled:false,enableAfter:true,vaultRelation:current}:{enabled:false,enableAfter:false};}};
 const policy=(chat,library,sources=false)=>({chat:{enabled:chat,scope:'workspace',enrollment:'all',sources},library:{enabled:library}});
 let unit=monitoringApply(io);
 await assert.rejects(unit.apply({...b,desired:policy(true,true,true)}),e=>e.code==='CAPABILITY_MODE_UNAVAILABLE');assert.equal(rows.size,0);
 await assert.rejects(unit.apply({...a,desired:policy(false,true,true)}),e=>e.code==='INVALID_MONITORING_POLICY');
 const optionsDraft={monitorOnStart:true,sourceHours:12,libraryMinutes:15};
 await assert.rejects(unit.apply({...a,optionsDraft:{...optionsDraft,libraryMinutes:3},desired:policy(false,false)}),e=>e.code==='INVALID_MONITORING_POLICY');
 let r=await unit.apply({...a,optionsDraft,optionsBase:null,desired:policy(true,true,true)});assert.equal(r.status,'incomplete');assert.equal(r.lanes.library.code,'VAULT_BUSY');assert.equal(r.effective.chat.sources,true);assert.equal(r.effective.library.enabled,false);
 assert.equal(rows.get(key(a)).appliedOptions,null);
 assert.equal(rows.get(key(a)).rootId,'root-A');
 // Restart and an identically named replacement root cannot activate the
 // failed sibling. Already accepted chat settings remain untouched.
 unit=monitoringApply(io);pin='root-B';rejectLibrary=false;
 r=await unit.apply({...a,desired:policy(true,true,true)});assert.equal(r.lanes.library.code,'VAULT_STALE');assert.equal(calls.filter(c=>c[0]==='chat').length,1);
 pin='root-A';r=await unit.apply({...a,desired:policy(true,true,true)});assert.equal(r.status,'pending');assert.equal(r.effective.library.enabled,false);assert.equal(r.effective.library.enableAfter,true);
 assert.equal((await unit.inspect(b)).status,'unconfigured');assert.equal((await unit.inspect(a)).status,'pending');
 state(a).library={enabled:true,enableAfter:false,vaultRelation:current};assert.equal((await unit.inspect(a)).status,'complete');
 const n=calls.filter(c=>c[0]==='pin').length;offline=true;
 r=await unit.apply({...a,desired:policy(false,false)});assert.equal(r.status,'complete');assert.equal(calls.filter(c=>c[0]==='pin').length,n);assert.equal(r.effective.chat.enabled,false);assert.equal(r.effective.library.enabled,false);
 // Stop pending baseline without fetching or contacting the provider.
 state(b).library={enabled:false,enableAfter:true,vaultRelation:current};
 r=await unit.apply({...b,desired:{chat:{enabled:false,scope:'',enrollment:'',sources:false},library:{enabled:false}}});assert.equal(r.status,'complete');assert.equal(calls.filter(c=>c[0]==='pin').length,n);assert.equal(state(b).library.enableAfter,false);
 const change={...a,optionsDraft,optionsBase:null,desired:policy(false,false)};
 assert.deepEqual((await unit.apply(change)).appliedOptions,optionsDraft);
 assert.equal(rows.get(key(b)).appliedOptions,null);
 await assert.rejects(unit.apply(change),e=>e.code==='POLICY_CHANGED');
 await assert.rejects(unit.apply({...change,optionsBase:{...optionsDraft,sourceHours:24}}),e=>e.code==='POLICY_CHANGED');
 assert.deepEqual((await monitoringApply(io).apply({...change,optionsBase:optionsDraft})).appliedOptions,optionsDraft);
 console.log('PASS monitoring unit: validation, scope isolation, partial Apply, root pin, pending baseline, restart, offline disable');
})().catch(e=>{console.error(e);process.exitCode=1;});

// A delayed read must not repaint the next account. Failed Apply retains
// the visible draft, and no preference write is allowed before Apply.
(async()=>{
 const elements={},requests=[];
 const document={getElementById:id=>elements[id]||=( {addEventListener(_,fn){this.change=fn;}} )};
 let release,blocked=true;
 global.chrome={storage:{local:{get:async key=>{
  if(key.includes('slow'))await new Promise(resolve=>release=resolve);
  return {};
 }}},runtime:{sendMessage:async m=>{
  requests.push(m);
  return {ok:true,result:{schema:'cae.monitoring-unit.v1',lanes:{chat:{},library:{}},status:blocked?'incomplete':'complete',appliedOptions:blocked?null:m.options.optionsDraft}};
 }}};
 const f=require('../ui/state').monitoringForm(document,'fixture',()=>{}),current=()=>true;
 const old=f.load('slow',true,current);
 await f.load('new',false,current);release();await old;
 assert.equal(elements.libraryMonitorOnStart.checked,false);
 elements.libraryMinutes.value='30';elements.libraryMinutes.change();
 await f.load('new',false,current);assert(f.dirty());assert.equal(requests.length,0);
 await assert.rejects(f.apply({account:'slow'},current));
 await f.apply({account:'new'},current);assert(f.dirty());
 assert.equal(requests[0].options.optionsDraft.libraryMinutes,30);
 blocked=false;await f.apply({account:'new'},current);assert(!f.dirty());
 elements.sourceHours.value='24';elements.sourceHours.change();
 await f.load('other',false,current);assert(!f.dirty());assert.equal(elements.sourceHours.value,'6');
 const options={provider:'fixture',account:'other',tabId:11,v3Root:'W',desired:{library:{enabled:true},chat:{enabled:false,sources:false}}};
 document.getElementById('libraryMonitor').checked=true;f.controls(false,true,true,{enabled:false},{enabled:false});
 assert.equal(elements.catalogOriginals.checked,false);
 elements.catalogOriginals.checked=true;elements.catalogOriginals.change();assert(f.dirty());
 f.discard();f.controls(false,true,true,{enabled:false},{enabled:false});
 assert.equal(elements.catalogOriginals.checked,false);
 elements.catalogOriginals.checked=true;elements.catalogOriginals.change();
 const send=chrome.runtime.sendMessage;
 let preview=0,approve=false,valid=true,malformed=false;
 chrome.runtime.sendMessage=async m=>{
  if(m.action!=='preview')return send(m);
  assert.equal(m.kind,'library');assert.deepEqual(m.options,{provider:'fixture',account:'other',tabId:11,v3Root:'W'});
  return {ok:true,result:{token:'scope-'+(++preview),limited:true,allowed:2,eligible:malformed?3:2,total:49,excluded:0}};
 };
 global.CAEUIVaultDialog={ask:async(title,message)=>{
  assert.equal(title,'Confirm background originals');assert(message.includes('2 eligible now out of 49'));
  if(approve==='change')valid=false;
  return approve;
 }};
 const n=requests.length,metadata={enabled:true,originals:false};
 assert.equal(await f.apply(options,current,metadata),null);assert(f.dirty());
 approve='change';await assert.rejects(f.apply(options,()=>valid,metadata),/changed/);
 malformed=true;await assert.rejects(f.apply(options,current,metadata),/inventory/);
 assert.equal(requests.length,n);valid=true;malformed=false;approve=true;
 await f.apply(options,current,metadata);assert.equal(requests.at(-1).options.catalogV3,true);
 assert.equal(requests.at(-1).options.catalogApproval,'scope-4');
 await f.apply({...options,catalogApproval:'old'},current,{enabled:true,originals:true,alarmArmed:true});
 assert.equal(preview,4);assert(!Object.hasOwn(requests.at(-1).options,'catalogApproval'));
 assert.equal(requests.at(-1).options.desired.library.originals,true);
 await f.load('another',false,current);assert.equal(elements.catalogOriginals.checked,false);
 console.log('PASS scoped settings draft, delayed read, failed Apply and retry');
})().catch(e=>{console.error(e);process.exitCode=1;});

require('../lib/legacy-background-inventory');
{
 const hour=3600000,c={next_project_scan:0,next_chat_scan:Infinity,sources:true,source_interval_ms:12*hour,queue:[]};
 const policy={INTERVALS:{projectsMs:6*hour},enqueue:(ctx,task)=>ctx.queue.push(task)};
 for(const [h,check] of [[1,true],[7,false],[13,true]]){
  global.ChatArchiveBackgroundInventory.schedule(c,{},[],false,h*hour,policy);
  const task=c.queue.shift();assert.equal(task.kind,'projects');assert.equal(task.checkSources,check);
 }
}

// QA-0069 E03. Chat activation can start a capture before Apply returns.
// A catalog policy check needs the same writer. No automatic approval retry.
(async()=>{
 for(const provider of ['chatgpt','claude']){
  let row=null,busy=false;
  const calls=[],current={state:'current'},actual={chat:{enabled:false},library:{enabled:true,catalogV3:true,originals:false,vaultRelation:current}};
  const unit=monitoringApply({
   read:async()=>row,write:async(o,v)=>{row=structuredClone(v);},validate:async()=>{},pin:async()=> 'test-root',
   inspect:async()=>structuredClone(actual),
   change:async(o,l,d)=>{
    calls.push(l);
    if(l==='library'&&d.enabled){
     assert.equal(o.catalogApproval,'review');
     if(busy)throw Object.assign(Error(),{code:'VAULT_BUSY'});
    }
    if(l==='chat')busy=d.enabled;
    actual[l]={...d,catalogV3:true,vaultRelation:current,alarmArmed:true};
   }
  });
  const o={provider,account:'test',catalogV3:true,v3Root:'test-root',catalogApproval:'review',
   desired:{chat:{enabled:true,scope:'workspace',enrollment:'all',sources:false},library:{enabled:true,originals:true}}};
  assert.equal((await unit.apply(o)).status,'complete');
  assert.deepEqual(calls,['library','chat']);
  assert.equal((await unit.apply(o)).status,'complete');assert.equal(calls.length,2);
  actual.library.originals=false;
  const conflict=await unit.apply(o);
  assert.equal(conflict.status,'incomplete');assert.equal(conflict.lanes.library.code,'VAULT_BUSY');
  assert.deepEqual(calls,['library','chat','library']);
  calls.length=0;o.desired.chat.enabled=false;
  assert.equal((await unit.apply(o)).status,'complete');assert.deepEqual(calls,['chat','library']);
 }
 console.log('PASS W-88 catalog approval before first chat capture, disable first, independent busy preserved');
})().catch(e=>{console.error(e);process.exitCode=1;});
