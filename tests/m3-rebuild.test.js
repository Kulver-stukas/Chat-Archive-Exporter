'use strict';
const {assert,writer,capture,newDir,list}=require('./fsa-v3-fixture');
globalThis.CAEV2Inventory=require('../lib/migrations/v2-reader');
require('../lib/vault-access');require('../lib/working-vault');
require('../lib/migrations/v2-to-v3-orchestrator');require('../lib/migrations/rebuild-plan');
require('../lib/migrations/v2-to-v3-host-bridge');
const H=CAERebuildHost;
globalThis.ChatArchiveManualStore={boundRoots:async()=>[]};
async function write(d,path,val){
 const parts=path.split('/'),name=parts.pop();
 for(const p of parts)d=await d.getDirectoryHandle(p,{create:true});
 (await d.getFileHandle(name,{create:true})).data=new TextEncoder().encode(JSON.stringify(val));
}
async function scenario(provider){
 const d=capture(provider).artifact,{workspaceId:account,artifactId:cid}=d.identity;
 const source=newDir(),target=newDir(),prefix=(provider==='claude'?'Claude':'ChatGPT')+'/Demo';
 globalThis.CAEProviderJobProfiles={[provider]:{writer:()=>writer(provider)}};
 const reg={provider_id:provider,account_id:account,prefix};
 await write(source,'.cae/vault.json',{schema:'cae.vault.v2',schema_version:2});
 await write(source,'.cae/providers/'+provider+'/'+account+'.json',{...reg,schema:'cae.workspace-registration.v2'});
 await write(source,prefix+'/.cae/workspace.json',{...reg,schema:'cae.workspace.v2'});
 const row=k=>({conversation_id:k,path:prefix+'/'+k+'.md'});
 await write(source,prefix+'/.cae/chats.json',{schema:'cae.chats.v2',account_id:account,chats:{
  [cid]:row(cid),gone:row('gone'),'trash-chat-1':{...row('trash-chat-1'),deleted:true}}});
 const before=await list(source),workspace=(await H.inventory(source))[0];
 let s=null,payload,crash=true,reads=0,rev=1;
 const proofs=new Map(),store={session:(id,init)=>({
  load:async()=>s,begin:async plan=>s={...init(),revision:1,fingerprint:plan.fingerprint},
  proofs:async()=>new Map(proofs),staged:async()=>payload,
  stage:async(v,op,p)=>{payload=p;return s={...v,pending:op,revision:2}},
  accept:async(v,op,p)=>{if(crash)throw Error('quota');proofs.set(op,p);payload=null;return s={...v,pending:null,revision:3}},
  finish:async()=>{s={...s,revision:s.revision+1}}
 })};
 const remote={verify:async()=>{},read:async op=>{
  if(op==='list')return {items:[{id:cid,updated:rev},{id:'trash-chat-1'}],complete:false};
  assert.equal(op,'observation');reads++;return d;
 }};
 const signal=new AbortController().signal;
 const open=()=>H.open({source,target,workspace,options:{},store,remote,signal});
 await assert.rejects(H.separate(source,source));
 await assert.rejects(H.separate(source,await source.getDirectoryHandle('.cae')));
 await assert.rejects(H.separate(await source.getDirectoryHandle('.cae'),source));
 const op='chat/'+cid;
 let host=await open();
 assert.equal(host.view.compare.missing,1);assert.equal(host.view.compare.blocked,1);
 assert.throws(()=>host.preview([]));assert.throws(()=>host.preview(['chat/trash-chat-1']));
 const plan=host.preview([op]);rev++;
 await assert.rejects(host.execute(plan,()=>{}),{code:'STALE_PLAN'});
 assert.equal(target.children.size,0);rev--;
 host=await open();
 const accepted=host.preview([op]);
 await assert.rejects(host.execute(accepted,()=>{}),/quota/);
 await assert.rejects(host.execute(accepted,()=>{}),{code:'STALE_ACTION'});
 const disk=await list(target);crash=false;
 for(let i=0;i<2;i++){
  host=await open();const p=host.preview([op]);
  const r=await host.execute(p,()=>{});
  assert.equal(r.counts.partial,1);assert.equal(r.counts.unknown,1);assert.equal(r.counts.legacy_only,1);
  assert.equal(reads,1);assert.deepEqual(await list(target),disk);
 }
 assert.deepEqual(await list(source),before);
 await write(target,'.cae/records/foreign/bad',1);
 host=await open();await assert.rejects(host.execute(host.preview([op]),()=>{}),{code:'FOREIGN_RECORD'});
}
(async()=>{for(const p of ['chatgpt','claude'])await scenario(p);
console.log('PASS M3 real v3 writer on synthetic roots, both providers, stale scope, Trash, missing, nested, interrupted receipt and repeat')})().catch(e=>{console.error(e);process.exitCode=1});
