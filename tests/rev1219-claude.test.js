'use strict';
const {assert}=require('./fsa-v3-fixture');
require('../contracts/provider');
const E=require('../lib/export-selection'),O=require('../lib/conversation-observation');
require('../lib/resource-catalog');require('../lib/paths');require('../lib/zip');require('../lib/hash');require('../lib/conversation-package');require('../lib/manual-attachments');
require('../providers/claude/api');
const api=global.CAEProviderReadApi;
const id=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0');
const [org,user,c,q,a,project,f,g]=[1,2,3,4,5,6,7,8].map(id),path='/mnt/user-data/outputs/image.png';
const pic=Uint8Array.of(137,80,78,71,13,10,26,10),upload={file_uuid:f,file_name:'a.csv',file_kind:'blob',size_bytes:4};
const raw={uuid:c,is_temporary:false,current_leaf_message_uuid:a,updated_at:'2026-12-24T00:00:00Z',is_archived:false,project_uuid:null,chat_messages:[
 {uuid:q,sender:'human',parent_message_uuid:null,content:[{type:'text',text:'question'}],files:[upload],files_v2:[upload,{...upload,file_uuid:g}]},
 {uuid:a,sender:'assistant',parent_message_uuid:q,stop_reason:'end_turn',content:[{type:'text',text:'answer'},
 {type:'tool_use',name:'present_files',id:'show',input:{}},{type:'tool_result',tool_use_id:'show',is_error:false,content:[{type:'local_resource',file_path:path,name:'image.png',mime_type:'image/png'}]}]}]};
global.document={title:'Test',cookie:'lastActiveOrg='+org};global.location={origin:'https://claude.ai',pathname:'/chat/'+c};
let partial=false;
global.fetch=async(url,opts)=>{
 const json=x=>Response.json(x);
 if(url.startsWith('/api/account?'))return json({uuid:user,is_verified:true,memberships:[{organization:{uuid:org,name:'Test'}}]});
 if(url.includes('/chat_conversations/'))return json(raw);
 if(url.includes('/chat_conversations_v2'))return json({data:[],has_more:false});
 if(url.includes('/projects_v2'))return json({data:[{uuid:project,name:'Project'}],pagination:{has_more:false}});
 if(url.endsWith('/files'))return json([upload]);
 if(url.includes('/api/frame/artifacts')){assert.equal(opts.headers['X-Frame-CP'],'go');return json({artifacts:[]});}
 if(url.endsWith('/files/'+f+'/contents'))return new Response(new TextEncoder().encode('a,b\n'),{status:partial?206:200});
 if(url.endsWith('/files/'+g+'/contents'))return new Response(null,{status:404});
 if(url.includes('/wiggle/list-files'))return json({success:true,files_metadata:[{path,size:8,content_type:'image/png'}]});
 if(url.endsWith('/wiggle/download-file?path='+encodeURIComponent(path)))return new Response(pic);
 throw Error('No fixture for '+url);
};
(async()=>{
 const scope=(await api.status()).accountId;
 const inv=await api.libraryInventory(scope),file=inv.items.find(x=>x.id==='project-file:'+f);
 assert.equal((await api.resourceRead(file,scope)).bytes,4);
 partial=true;await assert.rejects(api.resourceRead(file,scope),/Partial/);partial=false;
 const read=async purpose=>O.project(await api.observeConversation({id:c},scope,{purpose}));
 const preview=await read('current'),chat=await read('download');
 assert.deepEqual(E.choices(preview,E.DEFAULTS).flatMap(x=>x.files.map(y=>y.id)),E.choices(chat,E.DEFAULTS).flatMap(x=>x.files.map(y=>y.id)));
 const prepared=global.CAEConversationPackage.prepare(chat,{selection:E.DEFAULTS,context:{providerId:'claude',conversationId:c,workspaceId:scope}});
 const A=global.ChatArchiveManualAttachments;
 const planned=A.plan(chat,E.DEFAULTS,prepared.files,'catalog',{requireOccurrence:true});
 const results=await Promise.allSettled(planned.map(a=>A.receive(a,{readResource:r=>api.resourceRead(r,scope),maxBytes:100})));
 assert.deepEqual(results.map(x=>x.status),['fulfilled','rejected','fulfilled'],JSON.stringify(results));
 assert.equal(results[2].value.result.representation,'observed_output');
 const built=await global.CAEConversationPackage.build({chat,selection:E.DEFAULTS,filename:'test',valid:()=>true,read:r=>api.resourceRead(r,scope),render:()=>chat.messages.map(m=>m.content).join(' ')});
 assert.equal(built.failed,1);assert((await built.blob.text()).includes('answer'));
 console.log('PASS project blob, mixed lists, partial ZIP, generated PNG and occurrence checks');
})().catch(e=>{console.error(e);process.exitCode=1;});
