'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const base=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(base,p),'utf8');
const MF=require('../ui/migration-flow.js');
const panel=read('panel.js'),start=panel.indexOf('  const MF=globalThis.CAEMigrationFlow;'),end=panel.indexOf('  let diagnosticsText=null;',start);
assert(start>=0&&end>start,'migration controller region exists');
const code=panel.slice(start,end);
const exercise=async function exercise(MF,code,read){
  const account='609edac4-example-workspace',dir={name:'AI_Vault'};
  const sample=()=>{
    const entries=Array.from({length:73},(_,i)=>({kind:i<45?'resource':'chat',id:'record-'+i,action:i<45?'reuse_original':'refresh_chat',source:'legacy/'+i,record_token:'hash-'+i}));
    return {schema:'cae.legacy-import-plan.v1',provider:'chatgpt',account_id:account,created_at:'before',
      target_prefix:'ChatGPT/Workspace_Jag_Mohan_Personal_609edac4',source_prefixes:['ChatGPT/Workspace 609edac4'],
      projects:[],settings:null,counts:{reuse_originals:45,reuse_bytes:158*1048576,refresh_chats:28,copy_chats:0,already_v2:0,retained:0,unindexed:16},
      entries,issues:Array.from({length:16},(_,i)=>({code:'unindexed_legacy_payload_retained',path:'legacy/unindexed-'+i})),
      library:{status:'legacy_modified'},writer_claims:[],execution_enabled:true,cleanup_enabled:false};
  };
  const clone=x=>JSON.parse(JSON.stringify(x));
  function harness(){
    const nodes=new Map(),calls=[],errors=[],plans=[sample(),sample()];
    const ctrl={beginError:null,hold:()=>Promise.resolve(),localBusy:false,maint:false,onPlan:null,planCount:0};
    function node(id){
      if(!nodes.has(id)){
        const classes=new Set(),handlers={};
        nodes.set(id,{id,dataset:{},disabled:false,checked:false,textContent:'',
          classList:{toggle:(x,v)=>{if(v===undefined)v=!classes.has(x);v?classes.add(x):classes.delete(x);return v;},contains:x=>classes.has(x)},
          addEventListener:(e,fn)=>{handlers[e]=fn;},fire:(e)=>handlers[e]?.(),click:()=>handlers.click?.()});
      }
      return nodes.get(id);
    }
    const fixture=new Function('$','MF0','dir','account','ctrl','calls','errors','plans','clone', 'code', 
      "const globalThis={CAEMigrationFlow:MF0,CAEUITrashController:{attach:()=>({read:async()=>{}})}};let trashController=null;const providers={legacy:{id:'chatgpt'},verified:()=>true};const legacyDescriptor=providers.legacy;const structuredClone=clone;const crypto={randomUUID:()=> 'request-1234567890'};"+
      "const state={directory:dir,scope:{accountId:account,display:'Jag Mohan',archiveIdentity:null},tab:{id:1},chats:[],projects:[],listAccountId:account,listSource:'live_api',listLoadedAt:0};"+
      "let contextGeneration=1,manualJob=null,manualSubmitting=false,restored=null,restoreChecked=null,uiView='settings',SURFACE='panel';"+
      "let o={state:'legacy',legacy_state:'present',session:false};const onboardingCurrent=()=>o,onboardingUI=()=>({review:o?.legacy_state==='present'});"+
      "const onboardingOptions=()=>({accountId:state.scope.accountId,tabId:state.tab.id});const verifiedClaimDirectory=()=>state.directory;"+
      "const integrityCurrent=b=>!!b&&b.dir===state.directory&&b.account===state.scope.accountId&&b.context===contextGeneration;"+
      "const ensureListLoaded=async()=>{state.listLoadedAt=Date.now();};const refreshOnboarding=async()=>o,refreshSync=async()=>{},refreshLibraryState=async()=>{};"+
      "const route=v=>{uiView=v;refreshLegacyButtons();};const fail=e=>errors.push(e.message);const status=s=>errors.push(s);const markBusy=()=>{};const refreshManual=async()=>{};"+
      "const showManual=j=>{manualJob=j;refreshLegacyButtons();};const exportDiagnosticJson=()=>{};const openPanel=(...args)=>calls.push(['openPanel',...args]);"+
      "const ChatArchiveVaultImport={plan:async(_d,opts)=>{calls.push(['plan']);ctrl.planCount++;await ctrl.onPlan?.(opts);opts.check();return clone(plans.shift()||plans.at(-1)||ctrl.lastPlan);}};"+
      "const ChatArchiveVault={hasPermission:async()=>true,inspectMaintenanceClaims:async()=>ctrl.maint?[{}]:[]};"+
      "const ChatArchiveManualStore={bind:async(id,d)=>calls.push(['bind',id,d])};"+
      "const archiveCommand=(kind,action,extra)=>syncCommand(kind+'.'+action,extra);"+
      "const syncCommand=async(type,extra)=>{calls.push([type,extra]);if(type==='CAE_ONBOARDING_BEGIN'){await ctrl.hold();if(ctrl.beginError)throw Error(ctrl.beginError);o={...o,session:true,phase:'review'};return o;}"+
      "if(type==='monitor.inspect')return {enabled:ctrl.localBusy};if(type==='library.inspect')return {enabled:false,job:{active:false}};if(type==='manual.inspect')return manualJob;"+
      "if(type==='manual.submit')return {id:'migration-job-1',mode:'migration',accountId:account,active:true,status:'running',migration:{done:0,total:73,counts:{}}};throw Error('unexpected command '+type);};"+
      code+"\nreturn {state,refreshLegacyButtons,startLegacyReview,openMigrationAssistant,legacyReady,legacyStage,route,showManual,getView:()=>uiView,setOnboarding:x=>{o=x;refreshLegacyButtons();},switchTab:()=>{contextGeneration++;state.tab={id:2};refreshLegacyButtons();},setSurface:x=>SURFACE=x, setIntent:x=>{legacyIntent=x;refreshLegacyButtons();},getPlan:()=>legacyPlan};");
    ctrl.lastPlan=sample();
    const api=fixture(node,MF,dir,account,ctrl,calls,errors,plans,clone,code);
    api.refreshLegacyButtons();
    return {api,node,ctrl,calls,errors,plans};
  }
  const shown=(h,id)=>!h.node(id).classList.contains('hidden');
  const confirm=async h=>{h.node('legacyImportConfirmed').checked=true;await h.node('legacyImportConfirmed').fire('change');};
  const submitted=h=>h.calls.filter(x=>x[0]==='manual.submit');
  let h=harness();
  assert.equal(h.api.legacyStage(),'review');assert(shown(h,'reviewLegacyImport'));assert(!shown(h,'migrationImportStep'));
  await h.api.startLegacyReview();
  assert.equal(h.api.legacyStage(),'confirm');assert.equal(h.ctrl.planCount,1);
  assert(!h.calls.some(x=>x[0]==='CAE_ONBOARDING_BEGIN'),'review is read-only and does not suspend monitoring');
  assert(shown(h,'migrationConfirmStep'));assert(h.node('legacyConfirmLabel').classList.contains('awaiting'));
  assert(!h.node('legacyImportConfirmed').disabled&&!shown(h,'migrationImportStep'));
  assert(h.node('legacyImportStatus').textContent.includes('45 originals to copy (158 MiB)'));
  assert(h.node('legacyImportStatus').textContent.includes('28 chats to refresh'));
  assert(h.node('legacyImportStatus').textContent.includes('16 unindexed files'));
  assert(h.node('legacyImportStatus').textContent.includes('Start a new Library inventory'));
  // No importer entrypoint is accessible until asynchronous suspension completes.
  let release;h.ctrl.hold=()=>new Promise(r=>release=r);
  h.node('legacyImportConfirmed').checked=true;
  const pending=h.node('legacyImportConfirmed').fire('change');
  await Promise.resolve();
  assert.equal(h.api.legacyStage(),'preparing');assert(!shown(h,'migrationImportStep'));
  await h.node('startLegacyImport').fire('click');assert.equal(submitted(h).length,0);
  release();await pending;
  assert.equal(h.api.legacyStage(),'ready');assert.equal(h.ctrl.planCount,2);
  assert(!h.node('startLegacyImport').disabled&&shown(h,'migrationImportStep'));
  assert(h.calls.findIndex(x=>x[0]==='CAE_ONBOARDING_BEGIN')<h.calls.findIndex(x=>x[0]==='monitor.inspect'));
  await h.node('startLegacyImport').fire('click');
  assert.equal(submitted(h).length,1);
  assert.equal(submitted(h)[0][1].options.confirmLegacy,true);
  assert.equal(submitted(h)[0][1].options.migrationPlan.entries.length,73);
  assert.equal(h.api.legacyStage(),'importing');assert(shown(h,'migrationJobStep')&&!shown(h,'migrationConfirmStep'));
  h.api.showManual({id:'migration-job-1',mode:'migration',accountId:account,active:false,status:'completed_with_warnings',migration:{done:73,total:73,counts:{copied_original:45}}});
  assert.equal(h.api.legacyStage(),'complete');assert(shown(h,'migrationRestore')&&!shown(h,'migrationDone'));
  h.api.setOnboarding({state:'completed',legacy_state:'present',session:false});
  assert(shown(h,'migrationDone')&&!shown(h,'migrationRestore'));
  // Reopen an in-progress job and retain the result after session cleanup.
  h=harness();h.api.showManual({id:'resumed-job',mode:'migration',accountId:account,active:true,status:'running',migration:{done:16,total:73,counts:{}}});
  assert.equal(h.api.legacyStage(),'importing');assert.equal(h.node('migrationProgress').value,16);
  h.api.setOnboarding({state:'completed',legacy_state:'present',session:false});
  h.api.showManual({id:'resumed-job',mode:'migration',accountId:account,active:false,status:'completed',migration:{done:73,total:73,counts:{}}});
  assert.equal(h.api.legacyStage(),'complete');assert(shown(h,'migrationDone'));
  // A changed record requires a new confirmation, never automatic import.
  h=harness();h.plans[1].entries[0].record_token='changed';h.ctrl.lastPlan=clone(h.plans[1]);
  await h.api.startLegacyReview();await confirm(h);
  assert.equal(h.api.legacyStage(),'confirm');assert(!h.node('legacyImportConfirmed').checked);assert(!h.api.legacyReady());
  await h.node('startLegacyImport').fire('click');assert.equal(submitted(h).length,0);
  assert(h.node('migrationPrepareStatus').textContent.includes('changed after review'));
  await confirm(h);assert.equal(h.api.legacyStage(),'ready');
  // Writer claim flags may clear after drain, but other records cannot change.
  h=harness();h.plans[0].execution_enabled=false;h.plans[0].issues.push({code:'legacy_writer_claim',reason:'active'});
  h.plans[0].writer_claims=[{owner:'foreign'}];await h.api.startLegacyReview();
  assert.equal(h.api.legacyStage(),'confirm');await confirm(h);assert.equal(h.api.legacyStage(),'ready');
  h=harness();h.ctrl.beginError='Legacy writer claim exists';await h.api.startLegacyReview();await confirm(h);
  assert.equal(h.api.legacyStage(),'confirm');assert(!h.node('legacyImportConfirmed').checked);
  assert(h.node('migrationPrepareStatus').textContent.includes('Legacy writer claim'));assert(!h.api.legacyReady());
  h=harness();h.ctrl.localBusy=true;await h.api.startLegacyReview();await confirm(h);assert(!h.api.legacyReady());
  h=harness();h.ctrl.maint=true;await h.api.startLegacyReview();await confirm(h);assert(!h.api.legacyReady());
  h=harness();await h.api.startLegacyReview();await confirm(h);h.api.switchTab();assert(!h.api.legacyReady());
  await h.node('startLegacyImport').fire('click');assert.equal(submitted(h).length,0);
  // No eligible records must not unlock confirmation. Findings alone aren't blockers.
  h=harness();h.plans[0].entries=[];h.plans[0].execution_enabled=false;await h.api.startLegacyReview();assert.equal(h.api.legacyStage(),'blocked');assert(!shown(h,'migrationConfirmStep'));
  // Entry intent checks account before starting review; no Tools detour.
  h=harness();h.api.route('migration');h.api.setIntent({account:'different',at:Date.now(),review:true});
  await Promise.resolve();assert.equal(h.ctrl.planCount,0);assert.equal(h.api.getView(),'migration');
  h=harness();h.api.setSurface('popup');h.api.openMigrationAssistant(true);
  assert.equal(h.calls[0][0],'openPanel');assert.equal(h.calls[0][1],'migration');assert.equal(h.calls[0][3].accountId,account);
  for(const name of ['panel.html','popup.html','options.html']){
    const html=read(name);
    const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
    assert.equal(new Set(ids).size,ids.length,name+' duplicate ID');
    assert.match(html,/<section id="migrationWizard"[^>]*data-view="migration"/);
    assert.match(html,/<button id="reviewLegacyImport" class="primary wide"/);
    assert.match(html,/<button id="startLegacyImport" class="primary wide" disabled/);
    assert(html.includes('ui/migration-flow.js'));
  }
  return 'PASS: guided migration controller: review, pause, retained findings, claims, reconfirmation, scope, progress, completion, popup route and DOM';
};
exercise(MF,code,read).then(console.log).catch(e=>{console.error(e);process.exitCode=1;});
