'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const account='fixture-workspace',cid='aaaaaaaa-1111-4222-8333-444444444444';
const raw={conversation_id:cid,title:'Current fixture',current_node:'prompt',mapping:{prompt:{id:'prompt',parent:null,children:[],message:{author:{role:'user'},content:{content_type:'text',parts:['Question']}}}}};
function environment(){
 const e={raw:structuredClone(raw),account,calls:[],afterBody:null};
 const box={document:{cookie:''},location:{origin:'https://chatgpt.com',pathname:'/c/'+cid},URL,AbortSignal,setTimeout,clearTimeout,console,
  fetch:async(path,opts)=>{
   e.calls.push({path,opts});assert(!opts.method||opts.method==='GET');
   if(path==='/api/auth/session')return Response.json({accessToken:'FIXTURE-SECRET',account:{id:e.account}});
   assert.equal(path,'/backend-api/conversation/'+cid);assert.equal(opts.headers['ChatGPT-Account-Id'],account);
   const value=structuredClone(e.raw);e.afterBody?.();return Response.json(value);
  }};
 box.window=box;require('./provider-bootstrap').boot(box);
 for(const p of ['contracts/artifact-observation.js','lib/conversation-observation.js','providers/chatgpt/api.js'])vm.runInContext(fs.readFileSync(__dirname+'/../'+p,'utf8'),box);
 e.box=box;e.api=box.ChatArchiveApi;return e;
}
(async()=>{
 let e=environment(),view=await e.api.readCurrent({id:cid},account);
 assert.equal(view.current.status,'pending');assert.equal(view.current.readOnly,true);assert.equal(view.transient,true);assert.equal(view.messages.at(-1).content,'Question');
 assert.equal(e.calls.filter(c=>c.path.includes('/backend-api/')).length,1);assert.equal(e.calls.find(c=>c.path.includes('/backend-api/')).opts.cache,'no-store');
 assert(!JSON.stringify(view).includes('FIXTURE-SECRET'));
 e.raw.mapping.prompt.children=['answer'];e.raw.current_node='answer';e.raw.mapping.answer={id:'answer',parent:'prompt',children:[],message:{author:{role:'assistant'},status:'in_progress',content:{content_type:'text',parts:['Partial']}}};
 view=await e.api.readCurrent({id:cid},account);assert.equal(view.current.status,'streaming');assert.equal(view.messages.at(-1).content,'Partial');
 e.raw.mapping.answer.message.status='finished_successfully';e.raw.mapping.answer.message.content.parts=['Final'];
 view=await e.api.readCurrent({id:cid},account);assert.equal(view.current.status,'complete');assert.equal(view.transient,false);assert.equal(view.messages.at(-1).content,'Final');
 const full=await e.api.getChat({id:cid},account);assert.equal(full.current,undefined);assert.equal(full.messages.at(-1).content,'Final');
 const background=await e.api.getChat({id:cid},account,{background:true});assert.equal(background.messages.at(-1).content,'Final');assert.equal(background.completeness.conversation,true);
 e.raw.mapping.other={id:'other',parent:'prompt',children:[],message:{author:{role:'assistant'},status:'finished_successfully',content:{content_type:'text',parts:['Other branch']}}};
 const client=e.box.ChatArchiveProviders.clientFor('chatgpt',()=>e.api);
 const path=await client.observeConversation({id:cid},account,{requireCurrent:true});assert.equal(path.content.data.paths.length,1);assert.equal(path.coverage.dialogue,true);assert(!JSON.stringify(path).includes('Other branch'));
 const graph=await client.observeConversation({id:cid},account,{scope:'observed_graph',requireCurrent:true});assert.equal(graph.content.data.paths.length,2);assert(!JSON.stringify(graph).includes('FIXTURE-SECRET'));
 assert.equal(e.box.CAEConversationObservation.project(graph).messages.at(-1).content,'Final');
 e.afterBody=()=>{e.box.location.pathname='/c/bbbbbbbb-1111-4222-8333-444444444444';};
 await assert.rejects(client.observeConversation({id:cid},account,{requireCurrent:true}),err=>err.code==='WORKSPACE_CHANGED');
 e=environment();e.raw.current_node=null;await assert.rejects(e.api.readCurrent({id:cid},account),err=>err.code==='INCOMPLETE_CONTENT');
 e=environment();e.raw.conversation_id='foreign';await assert.rejects(e.api.readCurrent({id:cid},account),err=>err.code==='INCOMPLETE_CONTENT');
 e=environment();e.raw.workspace_id='foreign';await assert.rejects(e.api.readCurrent({id:cid},account),err=>err.code==='INCOMPLETE_CONTENT');
 e=environment();e.raw.is_temporary=true;await assert.rejects(e.api.readCurrent({id:cid},account),err=>err.code==='INCOMPLETE_CONTENT');
 e=environment();e.afterBody=()=>{e.box.location.pathname='/c/bbbbbbbb-1111-4222-8333-444444444444';};await assert.rejects(e.api.readCurrent({id:cid},account),err=>err.code==='WORKSPACE_CHANGED');
 e=environment();e.afterBody=()=>{e.account='other-account';};await assert.rejects(e.api.readCurrent({id:cid},account),err=>err.code==='WORKSPACE_CHANGED');
 e=environment();await assert.rejects(e.api.readCurrent({id:cid},'foreign'),err=>err.code==='WORKSPACE_CHANGED');assert(!e.calls.some(c=>c.path.includes('/backend-api/')));
 console.log('PASS: fresh scoped ChatGPT Current reads, pending/streaming/final transitions, exact branch identity, read-only wire separation and navigation/account races');
})().catch(e=>{console.error(e);process.exitCode=1;});
