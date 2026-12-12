'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const N=require('../providers/claude/normalize');
const id=n=>'bbbbbbbb-1111-4222-8333-'+String(n).padStart(12,'0');
const user=id(1),org=id(2),chat=id(3),a=id(4),b=id(5),c=id(6),d=id(7),zero='00000000-0000-4000-8000-000000000000';
const time='2026-12-01T12:00:00Z';
const message=(uuid,parent,sender,text,stop_reason=null)=>({uuid,parent_message_uuid:parent,sender,content:[{type:'text',text}],stop_reason,created_at:time});
const prompt=message(a,zero,'human','Fixture question'),answer=message(b,a,'assistant','Fixture answer','end_turn');
const raw={uuid:chat,is_temporary:false,project_uuid:null,is_archived:false,name:'Current fixture',updated_at:time,created_at:time,chat_messages:[prompt]};
const view=N.current(raw,chat,org);
assert.equal(view.messages.length,1);assert.equal(view.messages[0].content,'Fixture question');
assert.equal(view.current.status,'pending');assert.equal(view.current.readOnly,true);assert.equal(view.current.branchSource,'pending_chain');
assert.equal(view.transient,true);assert.equal(view.completeness.conversation,false);assert.equal(view.resourceInventoryComplete,false);
assert.equal(raw.current_leaf_message_uuid,undefined,'read-only projection does not mutate provider payload');
assert.throws(()=>N.conversation(raw,chat,org),/active branch unavailable/,'strict export does not infer pending leaves');
const full={...raw,current_leaf_message_uuid:b,chat_messages:[answer,prompt]};
const complete=N.current(full,chat,org),strict=N.conversation(full,chat,org);
assert.deepEqual(complete.messages,strict.messages);assert.equal(complete.branchNode,strict.branchNode);
assert.equal(complete.current.status,'complete');assert.equal(complete.current.readOnly,true);assert.equal(complete.transient,false);
assert.equal(complete.completeness.conversation,true);assert.equal(complete.completeness.resources,false,'Current does not claim omitted catalog coverage');
assert.equal(strict.current,undefined,'strict export does not carry read-only view metadata');
const next=message(c,b,'human','Another prompt'),stream=message(d,c,'assistant','Partial answer');
let result=N.current({...full,chat_messages:[prompt,answer,next]},chat,org);
assert.equal(result.messages.at(-1).id,c);assert.equal(result.current.status,'pending');
result=N.current({...full,chat_messages:[stream,prompt,next,answer]},chat,org);
assert.equal(result.messages.at(-1).content,'Partial answer');assert.equal(result.current.status,'streaming');
assert.equal(result.completeness.conversation,false);
result=N.current({...full,current_leaf_message_uuid:d,chat_messages:[prompt,answer,next,{...stream,stop_reason:'end_turn'}]},chat,org);
assert.equal(result.current.status,'complete');assert.equal(result.messages.length,4);
const empty=N.current({...raw,chat_messages:[]},chat,org);assert.equal(empty.current.status,'pending');assert.deepEqual(empty.messages,[]);
assert.throws(()=>N.current({...raw,chat_messages:[prompt,answer]},chat,org),/no verified active branch/);
assert.throws(()=>N.current({...raw,chat_messages:[prompt,{...next,parent_message_uuid:a},message(id(8),a,'human','Another branch')]},chat,org),/ambiguous/);
assert.throws(()=>N.current({...full,chat_messages:[prompt,answer,next,{...next,uuid:id(8)}]},chat,org),/ambiguous/);
assert.throws(()=>N.current({...raw,chat_messages:[prompt,{...next,parent_message_uuid:id(99)}]},chat,org),/missing ancestor/);
assert.throws(()=>N.current({...raw,chat_messages:[{...prompt,parent_message_uuid:b},answer]},chat,org),/cycle/);
assert.throws(()=>N.current({...raw,chat_messages:[prompt,prompt]},chat,org),/duplicate/);
assert.throws(()=>N.current({...raw,current_leaf_message_uuid:id(99)},chat,org),/missing ancestor/);
assert.throws(()=>N.current({...raw,is_temporary:true},chat,org),/eligibility/);
assert.throws(()=>N.current({...raw,uuid:id(99)},chat,org),/identity/);
// An explicit active leaf is not replaced by a completed descendant just because
// there is only one child in this response.
result=N.current({...full,current_leaf_message_uuid:a},chat,org);assert.equal(result.messages.length,1);assert.equal(result.current.status,'pending');

const calls=[],account={uuid:user,is_verified:true,memberships:[{organization:{uuid:org,name:'Fixture workspace'}}]};
let body=raw,afterBody=null;
const box={URL,AbortSignal,document:{cookie:'lastActiveOrg='+org,title:'Current fixture - Claude'},location:{origin:'https://claude.ai',pathname:'/chat/'+chat},performance:{getEntriesByType:()=>[]},fetch:async(path,opt)=>{
 calls.push(path);assert(!opt.method||opt.method==='GET');assert.equal(opt.redirect,'error');assert.equal(opt.cache,'no-store');
 if(path.startsWith('/api/account?'))return new Response(JSON.stringify(account),{headers:{'content-type':'application/json'}});
 if(path.startsWith('/api/organizations/'+org+'/chat_conversations/'+chat+'?')){
  assert(path.includes('consistency=strong'));assert(path.includes('return_dangling_human_message=true'));
  const copy=JSON.stringify(body);afterBody?.();return new Response(copy,{headers:{'content-type':'application/json'}});
 }
 throw Error('Unexpected fan-out endpoint');
}};
box.TextEncoder=TextEncoder;box.Uint8Array=Uint8Array;vm.createContext(box);for(const p of ['lib/hash.js','contracts/artifact-observation.js','lib/conversation-observation.js','providers/claude/normalize.js','providers/claude/api.js'])vm.runInContext(fs.readFileSync(__dirname+'/../'+p,'utf8'),box);
(async()=>{
 const api=box.CAEProviderReadApi,scope=user+'_'+org;
 let read=await api.readCurrent({id:chat},scope);assert.equal(read.current.status,'pending');assert.equal(calls.length,3,'two identity checks and one chat GET');
 assert.equal(calls.filter(p=>p.includes('/chat_conversations/')).length,1);
 await assert.rejects(api.getChat({id:chat},scope),/active branch unavailable/);
 body=full;read=await api.readCurrent({id:chat},scope);assert.equal(read.current.status,'complete');
 body={...full,chat_messages:[prompt,answer,message(id(88),a,'assistant','Other branch','end_turn')]};
 const path=await api.observeConversation({id:chat},scope,{requireCurrent:true});assert.equal(path.content.data.paths.length,1);assert(!JSON.stringify(path).includes('Other branch'));
 const graph=await api.observeConversation({id:chat},scope,{scope:'observed_graph',requireCurrent:true});assert.equal(graph.content.data.paths.length,2);assert.equal(box.CAEConversationObservation.project(graph).messages.at(-1).content,'Fixture answer');
 body=full;
 const before=calls.length;await assert.rejects(api.readCurrent({id:chat},'foreign'),/workspace changed/i);assert.equal(calls.length,before+1,'foreign account cannot request chat');
 box.location.pathname='/chat/'+id(99);await assert.rejects(api.readCurrent({id:chat},scope),/Current conversation changed/);
 box.location.pathname='/chat/'+chat;afterBody=()=>{box.location.pathname='/chat/'+id(99);};await assert.rejects(api.readCurrent({id:chat},scope),/Current conversation changed/);
 box.location.pathname='/chat/'+chat;afterBody=()=>{account.uuid=id(77);};await assert.rejects(api.readCurrent({id:chat},scope),/workspace changed/i);
 assert(!calls.some(p=>/wiggle|projects|chat_conversations_v2|memory/.test(p)),'Current never traverses inventories or Memory');
 console.log('PASS: Claude read-only Current pending/streaming/complete views, strict archive isolation, ambiguous/cyclic branch rejection, lightweight scoped reads and route/account race protection');
})().catch(e=>{console.error(e);process.exitCode=1;});
