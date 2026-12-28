'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const read=p=>fs.readFileSync(__dirname+'/../'+p,'utf8');
for(const path of ['panel.js','ui/provider-shell.js']){
 const source=read(path);
 assert.equal(source.match(/CAEUIPollingMonitor\.mount\(/g)?.length,1,path);
 assert.doesNotMatch(source,/monitoringForm\(|CAEUICatalogMonitor\.attach|CAEUIPollingMonitor\.attach|catalogApproval|cae\.v3\.catalog\.monitor\.|cae\.background-monitor\.v1\.working-v3\./,path);
 assert.doesNotMatch(source,/['"]monitor['"],\s*['"](?:enable|pause|unpause|scanNow)['"]|['"]library['"],\s*['"](?:monitor|preview|stop|resume)['"]|['"]monitoring['"],\s*['"]apply['"]/,path);
 assert.doesNotMatch(source,/\$\(['"](?:syncPause|syncApply|discardMonitoring|pollingCheckNow|pollingDiagnostics|libraryMonitor|libraryResume|libraryStop)['"]\)\??\.addEventListener/,path);
}
const files=['ui/polling-monitor.js','ui/catalog-monitor.js'];
for(const path of files)assert.doesNotMatch(read(path),/['"](?:chatgpt|claude)['"]|\bfetch\(|getFileHandle|catalogApproval/,path);
for(const path of ['popup.html','panel.html','options.html']){
 const html=read(path);
 for(const f of files){assert.equal(html.split('src="'+f+'"').length,2);assert(html.indexOf(f)<html.indexOf('src="panel.js"'));}
}
async function exercise(id,scope,defaultEnrollment){
 const elements=new Map(),requests=[];
 const el=()=>({checked:false,disabled:false,value:'tracked_and_new',textContent:'',dataset:{},options:[],handlers:{},classList:{toggle(){}},querySelector:()=>null,closest:()=>({after(){}}),prepend(e){this.options.unshift(e);e.remove=()=>{this.options=this.options.filter(o=>o!==e);};},before(){},setAttribute(){},addEventListener(k,f){assert(!this.handlers[k]);this.handlers[k]=f;}});
 const document={body:{dataset:{surface:'panel'}},createElement:el,getElementById(id){if(!elements.has(id))elements.set(id,{...el(),id});return elements.get(id);}};
 const get=x=>document.getElementById(x);
 const ctx={scope:{accountId:'a'},epoch:1,tab:{id:7},v3Root:'w',editable:true};
 const chat={enabled:false,status:'paused',scope,enrollment:defaultEnrollment},library={enabled:true,originals:false};
 const chrome=global.chrome={storage:{local:{get:async()=>({})},onChanged:{addListener(){}}},runtime:{
  async sendMessage(m){
   requests.push(m);assert.equal(m.options.provider,id);
   if(m.action==='preview')return {ok:true,result:{token:String(requests.length),limited:true,allowed:2,eligible:2,excluded:0,total:49}};
   if(m.action==='apply'){
    assert.equal(m.options.catalogApproval,String(requests.length-1));
    assert.equal(m.options.desired.chat.scope,scope);
    assert.equal(m.options.desired.chat.sources,false);
    Object.assign(library,m.options.desired.library);
    return {ok:true,result:{schema:'cae.monitoring-unit.v1',status:'complete',effective:{chat,library},lanes:{chat:{state:'effective'},library:{state:'effective'}}}};
   }
   assert.equal(m.action,'inspect');
   return {ok:true,result:m.kind==='library'?library:chat};
  }}};
 const root={CAEUIState:require('../ui/state.js')};
 for(const f of files)new Function('globalThis','document','chrome','setTimeout','clearTimeout',read(f))(root,document,chrome,()=>1,()=>{});
 const descriptor={id,capabilityDeclaration:{features:{
  'monitor.chats':{support:'implemented',options:{scope:[scope],enrollment:['tracked','tracked_and_new']}},
  'monitor.resources.metadata':{support:'implemented'}}}};
 const {monitor,catalogMonitor}=root.CAEUIPollingMonitor.mount({descriptor,context:()=>({...ctx}),defaultEnrollment,verify:async()=>{},status(){}});
 await catalogMonitor.refresh();await monitor.refresh();
 assert.equal(get('syncEnrollment').value,defaultEnrollment);
 function change(){get('catalogOriginals').checked=true;get('catalogOriginals').handlers.change();}
 const apply=get('syncApply').handlers.click;
 change();get('discardMonitoring').handlers.click();assert(!get('catalogOriginals').checked);
 change();ctx.editable=false;monitor.controls();assert(get('syncApply').disabled);await apply();assert.equal(requests.length,2);
 ctx.editable=true;monitor.controls();
 global.CAEUIVaultDialog={ask:async()=>false};
 await apply();assert(!library.originals);assert(!get('syncApply').disabled);
 global.CAEUIVaultDialog.ask=async()=>{ctx.v3Root='other';return true;};
 await apply();assert(!library.originals);
 ctx.v3Root='w';monitor.controls();
 global.CAEUIVaultDialog.ask=async()=>true;
 await Promise.all([apply(),apply()]);
 assert(library.originals);assert.equal(requests.filter(m=>m.action==='apply').length,1);
 assert.equal(requests.filter(m=>m.action==='preview').length,3);
 assert(get('syncApply').disabled);
}
(async()=>{await exercise('chatgpt','active','tracked');await exercise('claude','workspace','tracked_and_new');
 console.log('PASS shared controller, sole listeners, read-only context, discard, cancel, changed root, retry and concurrent Apply');})().catch(e=>{console.error(e);process.exitCode=1;});
