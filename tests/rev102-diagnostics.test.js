'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),T=require('../lib/job-transport.js'),A=require('../lib/common-activity.js');
(async()=>{
 const profile={descriptor:{id:'synthetic',displayName:'Synthetic'},wire:{status:'STATUS'},verified:(s,a)=>s.accountId===a,matches:()=>true};
 let reason='page_loading',calls=0;
 const io={get:async()=>({id:1,url:'synthetic:'}),ensure:async()=>({ok:false,reason}),connect:()=>{calls++;return {call:async()=>({accountId:'a'}),close(){}}}};
 const t=T.create(profile,io),options={tabId:1,accountId:'a'};
 for(const r of ['page_loading','backoff','injection_failed','provider_changed','ineligible_tab','scripting_unavailable','invalid_tab']){
  reason=r;await assert.rejects(t.verifyTab(options),e=>e.code==='BRIDGE_UNAVAILABLE'&&e.bridgeReason===r);
 }
 reason='private path/token';await assert.rejects(t.verifyTab(options),e=>e.code==='BRIDGE_UNAVAILABLE'&&e.bridgeReason===null);
 assert.equal(calls,0,'failed ensure cannot authorize a provider call');
 io.ensure=async()=>({ok:true});
 io.connect=()=>({call:async()=>{throw Object.assign(Error('auth'),{httpStatus:403,code:'WORKSPACE_UNVERIFIED'});},close(){}});
 await assert.rejects(t.verifyTab(options),e=>e.httpStatus===403&&e.code==='WORKSPACE_UNVERIFIED'&&e.bridgeReason===undefined);
 const [event]=A.project('claude','a','chat_monitoring',{provider:'claude',account:'a',failureHistory:[{at:Date.now(),code:'BRIDGE_UNAVAILABLE'}]},'polling');
 assert.equal(event.code,'BRIDGE_UNAVAILABLE');assert.equal(event.requires_action,null);
 // Exercise the actual polling UI with a small synthetic DOM and scoped worker.
 const elements=new Map();
 const el=()=>({checked:false,disabled:false,value:'tracked_and_new',textContent:'',dataset:{},options:[],handlers:{},classList:{toggle(){}},querySelector:()=>null,closest:()=>({after(){}}),prepend(e){this.options.unshift(e);e.remove=()=>{this.options=this.options.filter(o=>o!==e);};},before(){},setAttribute(){},addEventListener(k,f){this.handlers[k]=f;}});
 const document={body:{dataset:{surface:'panel'}},createElement:el,getElementById(id){if(!elements.has(id))elements.set(id,el());return elements.get(id);}};
 let response={ok:false,code:'BRIDGE_UNAVAILABLE',bridgeReason:'backoff',error:'Bridge unavailable'},report,verifyCalls=0;
 const chrome={runtime:{getManifest:()=>({version:'0.2.2.29'}),sendMessage:async()=>response},storage:{local:{get:async()=>({})},onChanged:{addListener(){}}}};
 globalThis.chrome=chrome;
 const root={CAEUIState:{...require('../ui/state.js'),status:{monitor:x=>x,monitorSummary:x=>x?'Monitoring enabled':'Unavailable'},paintMonitor(){},monitorDiagnosticReport:x=>({...x,verified:!!x.raw})},CAEUIDiagnosticExport:{downloadJSON(_p,_k,x){report=x;}}};
 new Function('globalThis','document','chrome','setTimeout','clearTimeout',fs.readFileSync(__dirname+'/../ui/polling-monitor.js','utf8'))(root,document,chrome,()=>1,()=>{});
 const ctx={epoch:1,scope:{accountId:'a'},tab:{id:1},vault:{dir:{},permission:'granted'},mode:'monitor'};
 const m=root.CAEUIPollingMonitor.attach({descriptor:{id:'claude',capabilityDeclaration:{features:{'monitor.chats':{support:'implemented',options:{scope:['workspace'],enrollment:['tracked_and_new','all']}}}}},context:()=>ctx,status(){},verify:async()=>{verifyCalls++;}});
 await m.refresh();
 assert.equal(m.state(),null);
 await document.getElementById('pollingDiagnostics').handlers.click();
 assert.equal(report.commandError,'BRIDGE_UNAVAILABLE');assert.equal(report.commandErrorReason,'backoff');assert.equal(report.verified,false);
 response={ok:true,result:{enabled:true,status:'idle',enrollment:'all',queue:0,counts:{},alarmArmed:true}};
 await m.refresh();
 assert.equal(m.state().status,'idle');
 await document.getElementById('pollingDiagnostics').handlers.click();
 assert.equal(report.commandError,undefined);assert.equal(report.commandErrorReason,undefined);assert.equal(report.verified,true);
 assert.equal(verifyCalls,0,'read-only status uses scoped Worker verification, not mutation');
 response={ok:false,code:'BRIDGE_UNAVAILABLE',bridgeReason:'page_loading',error:'Bridge unavailable'};
 await document.getElementById('pollingDiagnostics').handlers.click();
 assert.equal(report.verified,false,'cached state cannot certify a failed fresh status request');
 assert.equal(report.commandErrorReason,'page_loading');
 console.log('PASS: bridge subreasons, distinct provider error, Activity preservation, current UI diagnostic and failed fresh verification');
})().catch(e=>{console.error(e);process.exitCode=1;});
