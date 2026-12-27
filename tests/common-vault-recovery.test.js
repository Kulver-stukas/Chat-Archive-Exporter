'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),A=require('../lib/vault-access.js');
const hostSource=fs.readFileSync(path.join(__dirname,'../lib/archive-jobs.js'),'utf8');
const makeHost=(root,chrome)=>{const m={exports:{}};new Function('globalThis','chrome','module',hostSource)(root,chrome,m);return m.exports.create;};
async function exercise(A,makeHost,assert){
 const handle=(id,permission='granted')=>({id,name:'Vault',permission,isSameEntry:async other=>id===other?.id});
 const h=handle('root'),foreign=handle('foreign'),prompt=handle('root','prompt');
 const map=new Map([['chatgpt/a',h],['claude/b',handle('root')],['claude/c',foreign],['claude/d',null],['claude/e',prompt]]);
 let writes=0;const records=[],repairs=[];
 const writerFor=p=>({restoreWorkspaceDirectory:async a=>map.get(p+'/'+a),
  permissionState:async d=>({state:d?.permission||'no_handle'}),
  verifySameDirectory:async(a,b)=>{if(!b||!await b.isSameEntry(a))throw Error('different directory');},
  rememberWorkspaceDirectory:async()=>{writes++;},rememberDirectory:async()=>{writes++;}});
 const source={provider:'chatgpt',account:'a',tabId:1},peer=(a,t)=>({provider:'claude',account:a,tabId:t});
 assert(A.reconnectAction({dir:h,permission:'granted'})==='repair','granted handle must not pick or request');
 assert(A.reconnectAction({dir:h,permission:'prompt'})==='grant','saved handle requires explicit grant');
 assert(A.reconnectAction({dir:h,permission:'error'})==='grant','retry retained handle');
 assert(A.reconnectAction({candidate:h,permission:'no_handle'})==='grant','candidate needs explicit binding');
 assert(A.reconnectAction({})==='pick','no handle or candidate');
 assert(A.reconnectAction({dir:h,permission:'unsupported'})==='pick','unsupported fallback');
 const result=await A.recoverRelated({source,sourceDir:h,peers:[peer('b',2),peer('b',3),peer('c',4),peer('d',5),peer('e',6),peer('bad',7)],
  identify:async p=>{if(p.account==='bad')throw Error('unverified');return p;},writerFor,
  recover:async(o,dir)=>{assert(dir.id==='root');repairs.push(o.account);return {failures:[]};},record:async(o,stage)=>records.push(stage)});
 assert(repairs.join()==='b','only same-root workspace recovered; duplicate skipped');
 assert(result.map(x=>x.stage).join()==='peer_recovery_verified,peer_different_root,peer_no_binding,peer_permission_required','peer decisions distinct');
 assert(records.includes('peer_scope_unverified')&&writes===0,'unverified scope reported; no implicit binding');
 let denied=false;try{await A.boundGranted(writerFor('claude'),'e',h);}catch(e){denied=e.code==='VAULT_PERMISSION_REQUIRED';}
 assert(denied,'fresh permission required');
 const partial=await A.recoverRelated({source,sourceDir:h,peers:[peer('b',2)],identify:async p=>p,writerFor,recover:async()=>({failures:['monitor']})});
 assert(partial[0].stage==='peer_recovery_incomplete','failed lane cannot report success');
 const changed=await A.recoverRelated({source,sourceDir:h,peers:[peer('b',2)],identify:async p=>{map.set('chatgpt/a',foreign);return p;},writerFor,recover:async()=>{throw Error('must not recover');}});
 assert(changed.length===0,'origin binding change aborts recovery');map.set('chatgpt/a',h);
 const tabs=[{id:1,url:'https://chatgpt.example/a',active:true},{id:2,url:'https://claude.example/b'},{id:3,url:'https://claude.example/c'},{id:4,url:'https://claude.example/d'}];
 const ds=[{id:'chatgpt',hostPatterns:['https://chatgpt.example/*']},{id:'claude',hostPatterns:['https://claude.example/*']}],resolve=url=>ds.find(d=>url?.startsWith('https://'+d.id+'.example/'));
 const registry={legacy:ds[0],get:id=>ds.find(d=>d.id===id),resolve,list:()=>ds,bind:(url,s)=>resolve(url)?.id===s.providerId&&s.observed?{ok:true,identity:{providerId:s.providerId,accountId:s.accountId}}:{ok:false}};
 const calls=[],states={a:{enabled:true,access:{worker:'granted'},since:11,queue:2},b:{enabled:true,access:{worker:'granted'},since:22,queue:3},c:{enabled:true},d:{enabled:true}};
 const port=p=>p==='chatgpt'?{inspect:async a=>states[a],accessReady:async(a,dir)=>{assert(dir.id==='root');calls.push(p+'/'+a);return states[a];}}:
  {inspectCached:async a=>states[a],accessReady:async o=>{assert(o.expectedDir.id==='root');calls.push(p+'/'+o.account);return states[o.account];},capabilities:{monitoring:'polling_beta'}};
 const serial=()=>{let tail=Promise.resolve();return fn=>{const next=tail.then(fn,fn);tail=next.catch(()=>{});return next;};};
 const chrome={tabs:{get:async id=>tabs.find(t=>t.id===id),query:async()=>tabs}};
 const root={CAEVaultAccess:A,ChatArchiveVault:writerFor('chatgpt'),ChatArchiveStorageProfile:{validAccount:()=>true},
  CAEProviderStorageProfiles:{claude:{profile:{validAccount:()=>true},writer:()=>writerFor('claude')}},
  CAEArchiveJobRuntime:{...require('../lib/archive-job-runtime'),serial,host:()=>({})},ChatArchiveVaultDiagnostics:{appendFor:async(p,a,e,v)=>records.push(v.stage)},CAEUIState:{invalidateVault:async()=>{}},
  ChatArchiveJobTransport:{forProvider:p=>({verifyTab:async o=>{const t=tabs.find(t=>t.id===o.tabId),a=t?.url.split('/').at(-1);assert(o.ensure===false&&o.forceStatus===true);if(!t||resolve(t.url)?.id!==p||o.accountId!==undefined&&o.accountId!==a)throw Error('wrong account');return {scope:{providerId:p,accountId:a,observed:true},rpc:{close(){}}};}})}};
 const host=makeHost(root,chrome)({registry,background:{port},manual:{inspect:async()=>({id:'pinned',typedVault:true,active:true,destination:'vault',status:'permission_required'}),isRunning:()=>{throw Error('v2 cannot repair a v3 grant');}},library:{accessReady:async()=>null},snapshot:{cachedInspect:async()=>null},catalog:{supports:()=>false},store:{}});
 const invoke=o=>host.compatibility({type:'CAE_VAULT_ACCESS_READY',options:{...o,recoverLinked:true}},{context:'ui'});
 assert(host.compatibility({type:'CAE_VAULT_ACCESS_READY',options:{...source,recoverLinked:true}},{context:'provider'})===null,'UI-only route');
 let r=await invoke(source)();assert(r.failures.length===0&&calls.join()==='chatgpt/a,claude/b','ChatGPT-first');
 calls.length=0;r=await invoke(peer('b',2))();assert(r.failures.length===0&&calls.join()==='claude/b,chatgpt/a','Claude-first');
 calls.length=0;states.a.enabled=false;r=await invoke(peer('b',2))();assert(calls.join()==='claude/b'&&states.a.enabled===false&&states.a.since===11&&states.b.queue===3,'pause and settings preserved');
 let wrong=false;try{await invoke({provider:'chatgpt',account:'other',tabId:1})();}catch{wrong=true;}assert(wrong,'verified account mandatory');
}
exercise(A,makeHost,assert).then(()=>console.log('PASS: exact-root recovery, verified UI scope, both provider directions, pause, missing/foreign/ungranted peers and changed origin')).catch(e=>{console.error(e);process.exitCode=1;});
