'use strict';
const {assert,C,F,access,newDir,runtime}=require('./fsa-v3-fixture');
require('../contracts/provider');
require('../lib/working-vault');
require('../providers/claude/api');
const api=global.CAEProviderReadApi,W=global.CAEWorkingVault,N=global.CAEClaudeNormalize;
const uid=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0');
const [org,chat,q,a,b]=[1,2,3,4,5].map(uid),path='/mnt/user-data/outputs/note.md';
const branch=(uuid,text)=>({uuid,parent_message_uuid:q,sender:'assistant',stop_reason:'end_turn',content:[
 {type:'tool_use',name:'create_file',id:'write'+text,input:{path,file_text:text}},
 {type:'tool_result',tool_use_id:'write'+text,is_error:false},
 {type:'tool_use',name:'present_files',id:'show'+text,input:{}},
 {type:'tool_result',tool_use_id:'show'+text,is_error:false,content:[{type:'local_resource',file_path:path,mime_type:'text/markdown',name:'note.md'}]}]});
for(const [leaf,marker] of [[a,'ALPHA'],[b,'BETA']]){
 const raw={uuid:chat,name:'fixture',updated_at:'2026-12-20T10:00:00Z',is_temporary:false,is_archived:false,project_uuid:null,current_leaf_message_uuid:leaf,
  chat_messages:[{uuid:q,parent_message_uuid:null,sender:'human',content:[{type:'text',text:'input'}]},branch(a,'ALPHA'),branch(b,'BETA')]};
 const c=N.conversation(raw,chat,org),rows=[{id:'path',kind:'Conversation file',components:[{path}],placements:[],size:4,mime:'text/markdown'}];
 N.correlateLocalResources(c,rows);
 assert.ok(!rows[0].observedOutput);assert.equal(rows[0].placements.length,0);
 assert.deepEqual(c.messages.flatMap(m=>m.structuredBlocks||[]).filter(t=>t.type==='native_document').map(t=>t.text),[marker]);
 const doc=N.observeSelected(raw,c,chat,uid(80)+'_'+org,'archive');
 assert.ok(JSON.stringify(C.encode(doc)).includes(marker));
}
console.log('PASS Claude shared output path, branch-scoped source and CSD');
{
 const filename='/mnt/user-data/uploads/sample.png';
 const input={uuid:q,parent_message_uuid:null,sender:'human',content:[{type:'text',text:'x'}],files_v2:[
  {file_uuid:a,file_kind:'image',file_name:'sample.png',path:filename,preview_url:'private-preview'},
  {file_uuid:b,file_kind:'image',file_name:'sample.png'}]};
 const raw={uuid:chat,name:'fixture',is_temporary:false,current_leaf_message_uuid:q,chat_messages:[input]};
 const c=N.conversation(raw,chat,org);
 N.correlateUploads(raw,c,[{components:[{path:filename}],size:852,mime:'image/png',placements:[]}]);
 assert.equal(c.resources.length,2);assert.equal(c.resources[0].representation,'original');
 assert.equal(c.resources[1].representation,'metadata_only');assert.ok(!JSON.stringify(c).includes('private-preview'));
}
