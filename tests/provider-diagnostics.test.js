'use strict';
const assert=require('node:assert/strict'),D=require('../lib/provider-diagnostics'),V=require('../ui/provider-view');
(async()=>{
 const x=D.create('claude'),a='secret-account',b='other-account';x.bind(a);
 await x.http('/api/organizations/'+a+'/chat_conversations/secret-chat?token=SECRET',async()=>({ok:true,status:200}));
 x.operation('CAE_GET_CHAT')(null,{messages:[{id:'private-id',role:'assistant',content:'PRIVATE BODY'},{id:'private-block',sourceMessageId:'private-id',role:'thinking',content:'PRIVATE THINKING'}],warnings:['PRIVATE WARNING'],complete:false,completeness:{conversation:true,resources:false,metadata:true}});
 x.operation('CAE_LIST')(null,{items:[{id:'PRIVATE RECORD',title:'PRIVATE TITLE'}],projects:[],coverage:{activeChats:true,archivedChats:false,custom:'SECRET'},complete:false});
 x.operation('CAE_GET_CHAT')({message:'SECRET HTTP path',code:'secret-code',httpStatus:403});
 const report=x.snapshot(a),str=JSON.stringify(report);for(const s of ['secret-account','secret-chat','SECRET','PRIVATE','private-id','secret-code','private-block'])assert(!str.includes(s),s);
 assert.equal(report.events[0].name,'/api/organizations/{org}/chat_conversations/{chat}');assert.equal(report.events[1].conversationComplete,true);assert.equal(report.events[1].resourcesComplete,false);assert.deepEqual(report.events[2].coverage,{activeChats:true,archivedChats:false});assert.equal(report.events[3].code,'HTTP_ERROR');
 await x.http('/unknown/private-path?secret=1',async()=>({ok:true,status:200}));assert.equal(x.snapshot(a).events.at(-1).name,'other_provider_route');
 x.operation('CAE_GET_CURRENT_CHAT')(null,{id:'PRIVATE CHAT',messages:[{id:'PRIVATE MESSAGE',content:'PRIVATE TEXT'}],current:{status:'streaming',readOnly:true,branchSource:'PRIVATE'},transient:true});const current=x.snapshot(a).events.at(-1);assert.equal(current.currentStatus,'streaming');assert.equal(current.readOnly,true);assert.equal(current.messages,1);assert(!JSON.stringify(current).includes('PRIVATE'));
 const delayed=x.operation('CAE_GET_CHAT');x.bind(b);delayed(null,{messages:[{id:'prior',content:'secret'}]});assert.equal(x.snapshot(b).events.length,0);assert.throws(()=>x.snapshot(a),/not verified/);
 for(let i=0;i<220;i++)x.operation('CAE_STATUS')(null,{observed:true});assert.equal(x.snapshot(b).events.length,200);x.bind(null);assert.throws(()=>x.snapshot(b));
 assert.equal(D.route('chatgpt','/backend-api/files/download/private?gizmo_id=secret'),'/backend-api/files/download/{file}');
 const chat={messages:[{id:'a',sourceMessageId:'s1'},{id:'b',sourceMessageId:'s1'},{id:'c',sourceMessageId:'s2'}],complete:false,completeness:{conversation:true,resources:false},excludedCategories:['memory_tool_payloads']};assert.deepEqual(V.selectedCount(chat,new Set(['a','b','c'])),{messages:2,blocks:3,label:'2 messages selected · 3 blocks'});assert(V.captureMetadata(chat,null).includes('capture_conversation_complete: true'));assert(V.captureMetadata(chat,null).includes('capture_resources_complete: false'));
 assert.equal(V.date('invalid'),'N/A');assert.equal(V.filterConversations([{id:1,archived:true},{id:2,archived:false},{id:3,archived:null}],{providerState:'archived'})[0].id,1);
 assert(V.configMarkdown('claude','Projects',[['Example','Instructions']], 'Limited').includes('Instructions'));console.log('PASS: structural privacy, templated routes, bounded ring, stale-scope invalidation, shared UI projection');
})().catch(e=>{console.error(e);process.exitCode=1;});
