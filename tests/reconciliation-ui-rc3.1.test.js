'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'..','panel.js'),'utf8');
require('../lib/vault-access');
const code=src.slice(src.indexOf('  const maintenanceCommand='),src.indexOf('  let reviewedClaims='))+src.slice(src.indexOf('  let reconciliation=null,reconciliationBusy=false;'),src.indexOf("  $('downloadLibraryDiagnostics')"));
assert(code.includes('bindReconciliation'));
async function run(code,assert){
  const A='account-a',prefix='ChatGPT/Workspace_A',missing='missing-chat-id',live='present-chat-id';
  const file={path:prefix+'/_Unassigned/Test ['+missing+'].md',sha256:'a'.repeat(64),bytes:100,title:'Deleted example'};
  const handle=id=>({id,name:'Vault',isSameEntry:async other=>other.id===id});
  const nodes=new Map();
  function makeNode(){return {disabled:false,checked:false,textContent:'',children:[],events:{},append(...x){this.children.push(...x);},replaceChildren(){this.children=[];},addEventListener(e,fn){this.events[e]=fn;}};}
  const $=id=>{if(!nodes.has(id))nodes.set(id,makeNode());return nodes.get(id);};
  const document={createElement:()=>makeNode()};
  const state={scope:{accountId:A,observed:true},directory:handle('same'),currentContextPending:false,port:{},busy:false,listComplete:true,listSource:'live_api',listLoadedAt:0,listAccountId:A,chats:[{id:live,title:'Live'}],warnings:[],chatVaultEvidence:null};
  let context=1,manualJob=null,manualSubmitting=false,maintenanceBusy=false,blocked=false,providerState='unavailable',throwProbe=false,throwTrash=false,claimed=null,oldRecord=file;
  const calls=[],reports=[],errors=[];
  const providers={verified:(s,a)=>!!s?.observed&&(!a||s.accountId===a)};
  const maintenanceBindingNow=()=>{if(!state.directory||state.currentContextPending||!providers.verified(state.scope))throw Error('Verify Workspace first.');return {dir:state.directory,account:state.scope.accountId,context};};
  const maintenanceCheck=b=>{if(b.dir!==state.directory||b.account!==state.scope.accountId||b.context!==context||state.currentContextPending)throw Error('Workspace or Vault changed. Review again.');};
  const ChatArchiveVault={storage:{providerId:'chatgpt',validAccount:x=>x===A},restoreWorkspaceDirectory:async()=>state.directory,
    verifySameDirectory:async(a,b)=>{calls.push('sameEntry');if(!await b.isSameEntry(a))throw Error('Different physical Vault; review again.');},
    registeredWorkspace:async()=>({prefix}),
    acquireLock:async()=>{calls.push('lock');return async()=>calls.push('unlock');},
    acquireVaultGuard:async dir=>{claimed=dir;calls.push('guard');return async()=>{claimed=null;calls.push('release');};},
    openStore:async dir=>{assert.equal(dir,claimed,'openStore uses exact guarded handle');return {useWorkspace:async()=>{},trashChat:async(id,expected,observation)=>{
      calls.push(['trash',id,expected.sha256,observation.evidence]);
      assert.equal(expected.sha256,oldRecord.sha256);
      if(throwTrash)throw Error('Original locally modified');
      return {status:'saved',path:prefix+'/Deleted/Chats/example.md'};
    }};}
  };
  const ensureListLoaded=async()=>{calls.push('inventory');state.listLoadedAt=Date.now();};
  const refreshChatVault=async()=>{state.chatVaultEvidence={dir:state.directory,context,value:{account_id:state.scope.accountId,prefix,records:{[missing]:oldRecord,[live]:{...file,title:'Live'}}}};};
  const chatArchiveStatus=()=> 'current',onboardingBlocked=()=>blocked,renderChats=()=>{},log=()=>{};
  const fail=e=>errors.push(e.message);
  const exportDiagnosticJson=r=>reports.push(JSON.parse(JSON.stringify(r)));
  const exportChats=async(items,o)=>{maintenanceCheck(o.reviewBinding);calls.push(['recheck',items.length]);return {id:'recheck-1'};};
  const call=async(_type,o)=>{calls.push(['probe',o.chatId]);if(throwProbe)throw Error('Provider offline');return {id:o.chatId,state:providerState,http_status:404};};
  const init=new Function('$','document','state','providers','maintenanceBindingNow','maintenanceCheck','ChatArchiveVault','ensureListLoaded','refreshChatVault','chatArchiveStatus','onboardingBlocked','renderChats','log','fail','exportDiagnosticJson','exportChats','call','getFlags',
    'let manualJob=null,manualSubmitting=false,maintenanceBusy=false;'+code+'\nreturn {review:()=>reconciliation,flags:()=>{const f=getFlags();manualJob=f.manualJob;manualSubmitting=f.manualSubmitting;maintenanceBusy=f.maintenanceBusy;}};');
  const controller=init($,document,state,providers,maintenanceBindingNow,maintenanceCheck,ChatArchiveVault,ensureListLoaded,refreshChatVault,chatArchiveStatus,onboardingBlocked,renderChats,log,fail,exportDiagnosticJson,exportChats,call,()=>({manualJob,manualSubmitting,maintenanceBusy}));
  const click=id=>$ (id).events.click();
  const select=()=>{const c=controller.review().candidates[0];c.box.checked=true;c.box.events.change();return c;};
  await click('reviewReconciliation');assert.equal(controller.review().items.length,1);assert.equal(controller.review().candidates.length,1);
  // Recheck, then simulate worker-side binding restoration / reconnect.
  await click('refreshReviewedChats');assert.equal(controller.review().report.recheck_job_id,'recheck-1');
  state.directory=handle('same');context++;
  await click('downloadReconciliation');assert.equal(reports.length,1);
  assert.equal(reports[0].workspace_prefix,prefix);
  const candidate=select();
  assert(!$('moveConfirmedChats').disabled);
  await click('moveConfirmedChats');
  assert(calls.includes('sameEntry'));assert(calls.some(x=>Array.isArray(x)&&x[0]==='trash'&&x[1]===missing));
  assert(candidate.resolved&&candidate.box.disabled);assert($('trashStatus').textContent.includes('1 of 1'));
  assert.equal(claimed,null);assert(calls.includes('release')&&calls.includes('unlock'));
  // Preserve reviewed report and confirmations on refusal; expose reason.
  await click('reviewReconciliation');select();state.directory=handle('different');
  let before=calls.filter(x=>x==='guard').length;await click('moveConfirmedChats');
  assert.equal(calls.filter(x=>x==='guard').length,before);assert($('trashStatus').textContent.includes('Different physical Vault'));assert(controller.review().candidates[0].box.checked);
  state.directory=handle('same');manualJob={active:true};controller.flags();await click('moveConfirmedChats');
  assert($('trashStatus').textContent.includes('Finish the active export'));assert(!$('moveConfirmedChats').disabled);
  manualJob=null;controller.flags();throwProbe=true;await click('moveConfirmedChats');assert($('trashStatus').textContent.includes('Provider offline'));assert(controller.review().candidates[0].box.checked);
  throwProbe=false;throwTrash=true;await click('moveConfirmedChats');assert($('trashStatus').textContent.includes('Original locally modified'));assert.equal(claimed,null);assert(controller.review().candidates[0].box.checked);
  // Never move if live again, or if the new list is incomplete.
  throwTrash=false;state.listComplete=false;await click('moveConfirmedChats');assert($('trashStatus').textContent.includes('complete provider inventory'));
  state.listComplete=true;state.chats.push({id:missing,title:'Returned'});
  await click('moveConfirmedChats');assert(controller.review().candidates[0].resolved);
  assert.equal(calls.filter(x=>x==='guard').length,before+1,'only the failed guarded attempt since prior success');
  state.scope={accountId:'other',observed:true};await click('downloadReconciliation');assert.equal(reports.length,1);assert($('reconciliationStatus').textContent.includes('reviewed Workspace'));
  await click('moveConfirmedChats');assert($('trashStatus').textContent.includes('reviewed Workspace'));
  return 'PASS: RC3.1 reconciliation survives fresh same-entry handles; report export, exact guarded Trash, visible refusals, retry retention, no cross-scope moves.';
}
run(code,assert).then(console.log).catch(e=>{console.error(e);process.exitCode=1;});
