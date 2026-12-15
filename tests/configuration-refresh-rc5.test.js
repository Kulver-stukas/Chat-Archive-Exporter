'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'..','panel.js'),'utf8');
const block=src.slice(src.indexOf('  // Configuration is an archive reader'),src.indexOf('  async function currentChat('));
assert(block.includes('requestConfigurationReload'));
(async()=>{
  const nodes=new Map(),makeNode=()=>({disabled:false,textContent:'',children:[],value:'',events:{},attrs:{},hidden:false,
    classList:{toggle(_k,v){this.hidden=v;},remove(){this.hidden=false;},add(){this.hidden=true;}},
    setAttribute(k,v){this.attrs[k]=v;},append(...a){this.children.push(...a);},replaceChildren(...a){this.children=a;},
    addEventListener(e,fn){this.events[e]=fn;}});
  const $=id=>{if(!nodes.has(id))nodes.set(id,makeNode());return nodes.get(id);};
  const A='workspace-a',B='workspace-b',dir={name:'Vault'},other={name:'Other Vault'};
  const state={scope:{accountId:A,observed:true,display:'A'},directory:dir,currentContextPending:false,busy:false,lastVerifiedWorkspace:{accountId:A}};
  const pending=[],failures=[];
  const model=(account,value)=>({account,prefix:'prefix',accountData:{value},accountDoc:{title:'Account '+value,sections:[],captured:value,status:'saved'},workspaceDoc:{title:'Workspace '+value,sections:[]},workspaceAvailable:true,projects:[],warnings:[]});
  const root={CAEConfigurationProfiles:{chatgpt:{}},CAEConfigurationReader:{
    projectFor:()=>null,load:(d,a,p,{check})=>new Promise((resolve,reject)=>pending.push({d,a,check,resolve,reject}))}};
  const document={createElement:()=>makeNode(),getElementById:$},Option=function(){};
  const viewContext=require('node:vm').createContext({document,Option,CAEConfigurationDocument:require('../lib/configuration-document.js')});
  require('node:vm').runInContext(fs.readFileSync(path.join(__dirname,'..','ui','archive-views.js'),'utf8'),viewContext);
  const init=new Function('$','state','providers','ChatArchiveVault','globalThis','document','Option','fail','CAEArchiveViews',
    'let contextGeneration=1,uiView="configuration",manualSubmitting=false,SURFACE="panel";const legacyDescriptor=providers.legacy;const onboardingBlocked=()=>false;const status=()=>{};'+block+
    '\nreturn {reload:requestConfigurationReload,observe:configurationObserveJob,controls:configurationControls,scope:()=>configurationScope,snapshot:()=>configurationSnapshot,setContext:(n)=>contextGeneration=n};');
  const c=init($,state,{legacy:{id:'chatgpt'},verified:s=>!!s?.observed},
    {restoreWorkspaceDirectory:async()=>state.directory},root,document,Option,e=>failures.push(e.message),viewContext.CAEArchiveViews);
  const flush=()=>new Promise(r=>setImmediate(r));
  const resolve=async(i,value)=>{pending[i].resolve(model(pending[i].a,value));await flush();};
  const title=()=>$('configurationContent').children[0]?.textContent;
  const job=(id,active,at)=>({id,accountId:A,mode:'configuration',destination:'vault',active,status:active?'queued':'completed',updatedAt:at,finishedAt:active?null:at});
  c.reload();assert.equal(pending.length,1);assert.equal($('configurationContent').attrs['aria-busy'],'true');
  assert.equal($('configurationReadProgress').classList.hidden,false);assert($('configurationReload').disabled);
  await resolve(0,'first');assert.equal(title(),'Account first');assert.equal($('configurationReadProgress').classList.hidden,true);
  // Refresh completion while older disk read is in flight must produce a second read.
  c.reload();assert.equal(pending.length,2);c.observe(job('one',true,'2026-12-02T10:00:00Z'));
  assert.equal($('configurationProviderProgress').classList.hidden,false);
  c.observe(job('one',false,'2026-12-02T10:00:01Z'));assert.equal(pending.length,2);
  await resolve(1,'stale');assert.equal(pending.length,3);await resolve(2,'updated');
  assert.equal(title(),'Account updated');assert.equal(c.scope(),'account');
  assert.equal($('configurationProviderProgress').classList.hidden,true);
  c.observe(job('one',false,'2026-12-02T10:00:01Z'));assert.equal(pending.length,3);
  // Late old active notification cannot reopen a completed job.
  c.observe(job('one',true,'2026-12-02T10:00:00Z'));assert.equal($('configurationProviderProgress').classList.hidden,true);
  // Replaced handle invalidates the old read; even if its result resolves late,
  // it cannot change the fresh snapshot for the new binding.
  c.reload();assert.equal(pending.length,4);state.directory={name:'Vault'};c.controls();
  assert.equal(pending.length,5);await resolve(3,'invalid');await resolve(4,'rebound');assert.equal(title(),'Account rebound');
  c.reload();state.scope={accountId:B,observed:true};state.lastVerifiedWorkspace={accountId:B};state.directory=other;c.setContext(2);c.controls();
  assert.equal(pending.length,7);await resolve(5,'old-account');await resolve(6,'new-account');
  assert.equal(c.snapshot().account,B);assert.equal(title(),'Account new-account');assert.equal(failures.length,0);
  c.observe(job('foreign',false,'2026-12-02T10:00:05Z'));assert.equal(pending.length,7);
  // Direct reload after a Vault switch, followed by a read error, must not retain old content.
  state.directory={name:'Third Vault'};c.reload();assert.equal(pending.length,8);
  pending[7].reject(Error('Cannot read new Vault'));await flush();
  assert.equal(c.snapshot(),null);assert.equal(title(),undefined);assert($('configurationDownload').disabled);
  console.log('PASS: Configuration progress, immediate Account rerender, queued terminal refresh, late notifications, binding and account changes');
})().catch(e=>{console.error(e);process.exitCode=1;});
