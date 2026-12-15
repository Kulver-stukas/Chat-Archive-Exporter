'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {createEnvironment,Dir}=require('./manual-fixtures');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
(async()=>{
 const e=createEnvironment(),first=e.chat(1);let V=e.box.ChatArchiveVault;
 const required=e.box.ChatArchiveProviders.legacy.dialogueCaptureRevision;
 await e.submit(e.opts('integrity-window-seed',[first]));await e.drain();await V.rememberWorkspaceDirectory(e.account,e.root);
 const prefix=await e.workspacePrefix(),base=await V.readWorkspaceIndex(e.root,prefix,e.account),seed=base.chats[first.id];assert(seed);
 const records={},files={};
 for(let i=1;i<=65;i++){
  const item=e.chat(i),path=seed.path.slice(0,seed.path.lastIndexOf('/')+1)+item.id+'.md';
  const body=['---','conversation_id: '+JSON.stringify(item.id),'updated: '+JSON.stringify(item.updated),'capture_contract_revision: '+JSON.stringify(required),'capture_conversation_complete: true','capture_resources_complete: true','capture_metadata_complete: true','---','','Fixture '+i].join('\r\n');
  let dir=e.root;const parts=path.split('/');for(const part of parts.slice(0,-1))dir=await dir.getDirectoryHandle(part,{create:true});
  const file=await dir.getFileHandle(parts.at(-1),{create:true});const w=await file.createWritable();await w.write(body);await w.close();files[item.id]={file,dir,name:parts.at(-1),body};
  records[item.id]={...seed,path,conversation_id:item.id,updated:item.updated,bytes:Buffer.byteLength(body),sha256:sha(body),capture_contract_revision:required};
 }
 const setup=()=>{V=e.box.ChatArchiveVault;V.readWorkspaceIndex=async()=>({...base,chats:records});};setup();
 const enumerate=()=>e.box.CAEDialogueStorage.enumerate({providerId:'chatgpt',workspaceId:e.account,access:{writer:V,dir:e.root,prefix,records}});
 const verified=x=>Object.values(x.integrity).filter(v=>v==='verified').length;
 const one=await enumerate();assert.equal(verified(one),32);e.advance(1000);const two=await enumerate();assert.equal(verified(two),64);assert.equal(two.integritySource[first.id],'cached');assert.equal(two.coverage[first.id].conversation,true);assert.equal(two.checkedAt[first.id],one.checkedAt[first.id]);
 e.advance(1000);const three=await enumerate();assert.equal(verified(three),65);assert.equal(Object.keys(await V.readChatChecks(e.root,prefix,e.account,records)).length,65);
 e.reload();setup();const after=await enumerate();assert.equal(verified(after),65,'cached evidence survives worker reload');
 const f=files[first.id];await f.dir.removeEntry(f.name);const sample=await V.sampleChatIntegrity(e.root,prefix,{[first.id]:records[first.id]});assert.equal(sample[first.id],'missing');e.advance(1000);await V.rememberChatChecks(e.root,prefix,e.account,records,sample,{}, {}, e.box.Date.now());const missing=await enumerate();assert.equal(missing.integrity[first.id],'missing');assert.equal(missing.coverage[first.id],undefined);
 const second=e.chat(2).id,r=records[second],original=files[second];const write=async text=>{const w=await original.file.createWritable();await w.write(text);await w.close();r.bytes=Buffer.byteLength(text);r.sha256=sha(text);};
 await write('not a frontmatter document');assert.equal((await V.sampleChatIntegrity(e.root,prefix,{[second]:r}))[second],'header_unreadable');
 await write(original.body.replace(second,first.id));assert.equal((await V.sampleChatIntegrity(e.root,prefix,{[second]:r}))[second],'evidence_mismatch');
 await write(original.body);r.capture_contract_revision='cae-dialogue-chatgpt-999';assert.equal((await V.sampleChatIntegrity(e.root,prefix,{[second]:r}))[second],'evidence_mismatch');assert(!Object.hasOwn(await V.readChatChecks(e.root,prefix,e.account,records),second));
 const other=new Dir(e.root.name);await V.rememberWorkspaceDirectory(e.account,other);assert.equal(Object.keys(await V.readChatChecks(other,prefix,e.account,records)).length,0);await assert.rejects(enumerate);await V.rememberWorkspaceDirectory(e.account,e.root);
 const S=require('../contracts/storage-status'),p={requiredCaptureContract:required,captureContractRevision:required,indexed:true,currency:'current'};for(const state of ['header_unreadable','evidence_mismatch','check_failed'])assert.notEqual(S.chatKey({...p,integrity:state}),'contract_current');
 const O=e.box.CAEConversationObservation,id=first.id,chat={...first,branchNode:'a',messages:[{id:'q',role:'user',content:'Prompt'},{id:'a',role:'assistant',content:'Response'}],completeness:{conversation:true},resources:[{id:'file-1',name:'file',placements:[{chatId:id,messageId:'a'}],components:[{path:'/mnt/user-data/a..b.txt'}]}]};const input={identity:{providerId:'chatgpt',workspaceId:e.account,kind:O.KIND,artifactId:id,namespace:null},chat,sourceIds:['q','a'],purpose:'archive'};assert(O.captureSelected(input));
 for(const path of ['/mnt/user-data/../x','/mnt/user-data/./x','/mnt/user-data/a\\b','/mnt/user-data/a\u0001b','/mnt/user-data//x','/other/path']){chat.resources[0].components[0].path=path;assert.throws(()=>O.captureSelected(input),err=>err.code==='OBSERVATION_SCOPE');}
 vm.runInContext(fs.readFileSync(__dirname+'/../lib/background-monitor.js','utf8'),e.box);const plan=e.box.CAEBackgroundMonitor.plan,now=Date.parse('2026-11-12T00:00:00Z'),rows=Array.from({length:500},(_,i)=>({...e.chat(i+1),projectMembershipKnown:true,archived:false})),config={provider:'chatgpt',enrollment:'all'};
 const window1=plan(rows,{},config,now),window2=plan(rows,{}, {...config,contractCursor:window1.at(-1)},now),window3=plan(rows,{}, {...config,contractCursor:window2.at(-1)},now);assert.equal(window1.length,200);assert.equal(new Set([...window1,...window2,...window3].map(x=>x.id)).size,500);
 const row=rows[0],stats={};const key=JSON.stringify([row.id,row.updated,row.projectId,row.archived,null,null]);assert.equal(plan([row],{}, {...config,contractAttempts:[{id:row.id,key,contract:required,retryAt:now+1000}]},now,stats).length,0);assert.equal(stats.contractDeferred,1);
 console.log('PASS: 65 real file checks, 32-row rotation, persistent coverage, physical root isolation, corrupt/header/contract evidence, component path validation and 500-row planning');
})().catch(e=>{console.error(e);process.exitCode=1;});
