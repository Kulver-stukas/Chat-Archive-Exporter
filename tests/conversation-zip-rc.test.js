'use strict';
const fs=require('node:fs'),path=require('node:path');
const paths=["lib/manual-jobs.js","lib/archive-job-diagnostics.js","lib/manual-output.js","lib/markdown-primitives.js","providers/chatgpt/markdown-profile.js","lib/csd-markup.js", "lib/structured-document.js", "lib/csd-core.js", "lib/csd-preview.js", "lib/conversation-package.js", "lib/markdown.js","lib/normalize.js","lib/export-selection.js","lib/hash.js","lib/manual-attachments.js"];
const code=Object.fromEntries(paths.map(p=>[p,fs.readFileSync(path.join(__dirname,'..',p),'utf8')]));
const run=async function(code){
  let n=0;const ok=(x,m)=>{if(!x)throw Error(m);n++;};
  class Enc{encode(s){return Uint8Array.from(unescape(encodeURIComponent(String(s))),c=>c.charCodeAt(0))}}
  class B{constructor(parts){const arr=parts.map(x=>typeof x==='string'?new Enc().encode(x):new Uint8Array(x));this.data=new Uint8Array(arr.reduce((s,x)=>s+x.length,0));let at=0;for(const x of arr){this.data.set(x,at);at+=x.length;}this.size=this.data.length;}async text(){return decodeURIComponent(escape(Array.from(this.data,c=>String.fromCharCode(c)).join('')));}async arrayBuffer(){return this.data.slice().buffer;}}
  const root={};for(const p of ['lib/hash.js','lib/export-selection.js','lib/markdown-primitives.js','providers/chatgpt/markdown-profile.js','lib/csd-markup.js','lib/structured-document.js','lib/csd-core.js','lib/csd-preview.js','lib/conversation-package.js','lib/markdown.js','lib/normalize.js','lib/manual-attachments.js','lib/archive-job-diagnostics.js'])new Function('globalThis','TextEncoder','Blob',code[p])(root,Enc,B);
  root.ChatArchivePaths={safe:x=>String(x),sourceFilename:x=>x};
  const H=root.ChatArchiveHash,E=root.ChatArchiveExportSelection,N=root.ChatArchiveNormalize;
  const chat=(id,body,file)=>({id,title:'Same title',branchNode:'a1',messages:[{id:'u1',role:'user',textContent:'Question'},{id:'a1',role:'assistant',textContent:body,attachments:[{key:'file:'+file,fileId:file,name:'image.png',origin:'generated',mediaClass:'image',messageId:'a1',sizeBytes:4}]}]});
  const first=chat('conversation-0001','One','file_one'),second=chat('conversation-0002','Two','file_two');
  const sel={...E.DEFAULTS,completeConversation:false,conversationId:first.id,branchNode:'a1',messageIds:['a1'],snapshot_sha256:E.selectionFingerprint(first,['a1'])};
  const appended={...first,branchNode:'a2',messages:[...first.messages,{id:'u2',role:'user',textContent:'New question'},{id:'a2',role:'assistant',textContent:'New answer'}]};
  ok(E.validate(appended,sel).branchNode==='a2'&&E.selectedMessages(appended,sel).length===1,'append retains exact selection');
  for(const changed of [{...appended,messages:appended.messages.map(m=>m.id==='a1'?{...m,textContent:'edited'}:m)},{...appended,messages:appended.messages.filter(m=>m.id!=='a1')}]){let rejected=false;try{E.validate(changed,sel)}catch(e){rejected=e.code==='SELECTION_CHANGED'}ok(rejected,'changed or removed selection refused');}
  const records=new Map(),network=[],counts={saved:0,skipped:0,failed:0,conflict:0};
  const j={id:'job-000001',account:'scope',display:'Test',prefix:'ChatGPT/Test',mode:'all',destination:'download',created_at:'2026-11-30T00:00:00Z',items:[first,second].map(x=>({id:x.id,title:x.title})),batch_download:true,batch_preferences:E.DEFAULTS,chat_index:0,counts,attachment_budget_used:0,batch_attachment_counts:{},batch_attachment_bytes:0,staged_bytes:0,phase:'chats',logs:[],warnings:[]};
  const S={MAX_BYTES:200000000,REPORT_RESERVE:100000,entry:async(_id,key)=>records.get(key),stage:async(job,key,path,blob,extra)=>{job.staged_bytes+=blob.size-(records.get(key)?.blob.size||0);records.set(key,{entryId:key,path,blob,...extra});},dropEntry:async(job,key)=>{job.staged_bytes-=records.get(key)?.blob.size||0;records.delete(key);},get:async()=>j,entries:async()=>[...records.values()],validId:()=>true};
  let activeBytes=null,read=false;
  root.ChatArchiveSources={decode:()=>activeBytes};
  const call=async(_job,type,params)=>{network.push(type);if(type==='chat')return params.chat.id===first.id?first:second;if(type==='attachmentStart'){activeBytes=new Uint8Array(params.attachment.fileId==='file_one'?[1,2,3,4]:[5,6,7,8]);read=false;return {contentType:'image/png'};}throw Error('Unexpected request '+type);};
  const rpc={call:async(type)=>{network.push(type);if(type==='sourceClose')return {};if(type==='sourceRead'){if(read)return {done:true,totalBytes:activeBytes.length};read=true;return {done:false,byteLength:activeBytes.length,base64:'fixture'};}throw Error('Unexpected RPC');}};
  const src=code['lib/manual-jobs.js'];const steps=src.slice(src.indexOf('  const selectionFor='),src.indexOf('  async function stepChat('));
  const f=new Function('root','P','S','Blob','ChatArchiveHash','ChatArchiveNormalize','call','rpc','save','chatOutcome','note','error','cancelledIds','MAX_CHAT','providerOf','profileOf','rendererOf','request','stopped','closeSource',steps+';return {stepSelectedChat,stepAttachment,stepSelectedMarkdown};')(root,root.ChatArchivePaths,S,B,H,N,call,rpc,async()=>{},()=>{},()=>{},(code,msg)=>Object.assign(Error(msg),{code}),new Set(),12*1024*1024,()=>'chatgpt',()=>({exportResources:'stream'}),()=>N,(_job,op)=>rpc.call(op),job=>!!job.cancel_requested,()=>rpc.call('sourceClose'));
  for(let i=0;i<2;i++){await f.stepSelectedChat(j);while(j.phase==='attachments')await f.stepAttachment(j);await f.stepSelectedMarkdown(j);}
  await f.stepSelectedChat(j);
  ok(j.phase==='deliver'&&j.counts.saved===2&&j.batch_attachment_counts.saved===2,'two chat pipeline completes');
  ok(!records.has('selection-snapshot'),'snapshot excluded');
  ok(network.filter(x=>x==='chat').length===2&&network.filter(x=>x==='attachmentStart').length===2&&!network.includes('workspaceSnapshot')&&!network.includes('sourceStart'),'no workspace or project source request');
  const paths=[...records.values()].map(x=>x.path);
  ok(new Set(paths).size===6&&paths.every(x=>x.startsWith(j.prefix+'/Chats/')),'per-chat paths and reports separated');
  ok([...records.values()].filter(x=>x.entryId.startsWith('attachment:')).every(x=>x.sha256===H.hex(x.blob.data)),'attachment bytes independently checked');
  for(const row of [...records.values()].filter(x=>x.entryId.startsWith('chat:')))ok((await row.blob.text()).includes('attachments/Generated/image.png'),'relative attachment link rendered');
  // Exercise the real offscreen packaging boundary, not a second ZIP plan.
  const packed=[];let handler;const chrome={runtime:{id:'test',onMessage:{addListener:fn=>handler=fn}}};
  const zip={createWriter:()=>({add:async x=>packed.push(x),finish:()=>new B(['zip']),dispose:()=>{}})};
  new Function('ChatArchiveManualStore','ChatArchiveHash','ChatArchivePaths','ChatArchiveZip','chrome','URL',code['lib/manual-output.js'])(S,H,root.ChatArchivePaths,zip,chrome,{createObjectURL:()=> 'blob:test',revokeObjectURL:()=>{}});
  const send=()=>new Promise(resolve=>handler({target:'cae-manual-output',type:'CAE_MANUAL_PREPARE',jobId:j.id},{id:'test'},resolve));
  // A stray metadata entry is refused even if it is hashed and in this scope.
  const bad=new B(['private']);records.set('metadata',{entryId:'metadata',path:j.prefix+'/private.md',blob:bad,sha256:H.hex(bad.data)});
  ok(!(await send()).ok,'unselected metadata cannot enter batch output');records.delete('metadata');
  ok((await send()).ok&&packed.length===6&&packed.every(x=>x.path.startsWith('Chats/')),'packaging strips workspace prefix and preserves chat directories');
  return n;
};
run(code).then(n=>console.log('PASS: conversation ZIP RC '+n+' checks')).catch(e=>{console.error(e);process.exitCode=1;});
