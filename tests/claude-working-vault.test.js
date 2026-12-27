'use strict';
const {assert,C,F,access,newDir,runtime}=require('./fsa-v3-fixture');
require('../contracts/provider');
require('../lib/working-vault');
require('../providers/claude/api');
const api=global.CAEProviderReadApi,W=global.CAEWorkingVault,N=global.CAEClaudeNormalize;
const uid=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0');
const [org,user,chat,q,a,file,art]=[1,2,3,4,5,6,7].map(uid);
const path='/mnt/user-data/outputs/one.md',out='/mnt/user-data/outputs/table.csv';
const pair=(id,name,input,result={})=>[{type:'tool_use',name,id,input},{type:'tool_result',tool_use_id:id,is_error:false,...result}];
const pub=(id,input)=>pair(id,'Artifact',{file_path:path,...input},{structured_content:{artifact_id:art,version:id}});
const content=[
 ...pair('write','create_file',{path,file_text:'A1 α $5\ncode1\n'}),
 ...pub('v1',{action:'publish'}),
 ...pub('v2',{action:'edit',edits:[{old_str:'A1',new_str:'A2'},{old_str:'code1',new_str:'code2'}]}),
 ...pair('present','present_files',{}, {content:[{type:'local_resource',file_path:out,mime_type:'text/csv',name:'table'}]})];
const updated='2026-12-20T10:00:00.000Z';
const raw={uuid:chat,name:'fixture',updated_at:updated,is_temporary:false,is_archived:false,project_uuid:null,current_leaf_message_uuid:a,chat_messages:[
 {uuid:q,parent_message_uuid:null,sender:'human',content:[{type:'text',text:'input'}],files:[{file_uuid:file,file_name:'data.csv',file_kind:'blob',path:'/mnt/user-data/uploads/data.csv'}],attachments:[{id:file,file_name:'data.csv',file_type:'text/plain',file_size:4,extracted_content:'a,b'}]},
 {uuid:a,parent_message_uuid:q,sender:'assistant',stop_reason:'end_turn',content}]};
const blocks=x=>N.conversation(x,chat,org).messages.flatMap(m=>m.structuredBlocks||[]).filter(b=>b.type==='native_document');
assert.deepEqual(blocks(raw).map(x=>x.text),['A1 α $5\ncode1\n','A2 α $5\ncode2\n']);
for(const change of [c=>c.splice(4,0,...pair('unsafe','bash_tool',{})),c=>c[4].input.edits[0].old_str='missing',c=>c[0].input.file_text='A1 A1 code1']){
 const x=structuredClone(raw);change(x.chat_messages[1].content);assert.equal(blocks(x).at(-1).text,null);
}
const failed=structuredClone(raw);failed.chat_messages[1].content[5].is_error=true;assert.equal(blocks(failed).length,1);
global.document={title:'Fixture',cookie:'lastActiveOrg='+org};global.location={origin:'https://claude.ai',pathname:'/chat/'+chat};
let versionMismatch=false,body='a,b\n',mime='text/csv',sourceCalls=0;
const json=value=>Response.json(value);
global.fetch=async(url,options)=>{
 if(url.startsWith('/api/account?'))return json({uuid:user,is_verified:true,memberships:[{organization:{uuid:org,name:'Test'}}]});
 if(url.includes('/chat_conversations/'))return json(raw);
 if(url.includes('/chat_conversations_v2'))return json({data:[],has_more:false});
 if(url.includes('/wiggle/list-files'))return json({success:true,files_metadata:[
  {path:out,size:body.length,content_type:mime},
  {path:'/mnt/user-data/uploads/data.csv',size:4,content_type:'text/csv'},
  {path:'/mnt/user-data/outputs/artifacts/group/index.html',size:1,content_type:'text/html'},
  {path:'/mnt/user-data/outputs/artifacts/group/code.js',size:1,content_type:'text/javascript'}]});
 if(url.endsWith('/files/'+file+'/contents')||url.endsWith('/wiggle/download-file?path='+encodeURIComponent(out)))return new Response(body,{headers:{'content-type':'application/octet-stream'}});
 if(url.startsWith('/api/frame/'+art+'?')){
  assert.equal(options.headers['X-Frame-CP'],'go');
  if(!url.includes('&ver='))return json({history:[{ver:'v1'},{ver:'v2'}]});
  return json({ver:versionMismatch?'other':url.split('&ver=')[1],live:'sibling',assetToken:'mockToken'});
 }
 if(url.startsWith('https://'+art+'.frame.claudeusercontent.com/_f/')){
  assert.equal(options.credentials,'omit');sourceCalls++;return new Response('<html></html>',{headers:{'content-type':'text/html'}});
 }
 throw Error('Unexpected fixture route.');
};
(async()=>{
 const scope=(await api.status()).accountId,record=C.encode(await api.observeConversation({id:chat},scope,{purpose:'archive',requireCurrent:true}));
 const id=record.artifact.identity,ac=access('claude',newDir());await F.initialize(ac,id);
 const p=await runtime().bind(id,ac),base=await p.publish(record);
 const snap=await W.inspect(p,id);
 assert.deepEqual(snap.resources.map(x=>x.resource.representation).sort(),['compiled_html','compiled_html','extracted_text','observed_output','original']);
 const review=()=>W.reviewOriginals(p,id,snap.revision,async()=>{});
 assert.deepEqual(await review(),{verified:0,missing:1,unchecked:0});
 const put=x=>W.append(p,id,{revision:snap.revision,...x.item,resourceId:x.resource.id},r=>api.resourceRead(r,scope),async()=>{});
 versionMismatch=true;await assert.rejects(put(snap.resources[0]),/version/);assert.equal(sourceCalls,0);
 versionMismatch=false;
 const versioned=snap.resources.find(x=>x.resource.representation==='compiled_html');
 for(const change of [{version:'latest'},{observationId:'another'},{fileId:'another'},{version:null}]){
  await assert.rejects(W.append(p,id,{revision:snap.revision,...versioned.item,resourceId:versioned.resource.id},
   r=>({id:r.id,representation:r.representation,fileId:r.fileId,observationId:r.observationId,
    version:r.version,mime:'text/html',base64:'YQ==',bytes:1,...change}),async()=>{}),/Exact publication/);
 }
 assert.equal((await p.enumerate('cae.storage.binary')).length,0);
 const interrupted={...p,publish:async(record,options)=>{
  if(record.artifact.identity.kind==='cae.storage.placement')throw Error('interrupted');
  return p.publish(record,options);
 }};
 const first=snap.resources[0];
 await assert.rejects(W.append(interrupted,id,{revision:snap.revision,...first.item,resourceId:first.resource.id},r=>api.resourceRead(r,scope),async()=>{}),/interrupted/);
 assert.equal((await p.enumerate('cae.storage.binary')).length,1);
 const before=newDir();
 assert.equal((await W.collection(p,id,ac,before,async()=>{})).placements,0);
 const main=F.decode(await F.bytes(before,'main.html',1e6));
 for(const file of main.match(/chat-\w+\.(html|md)/g)){
  const page=F.decode(await F.bytes(before,file,1e6));
  assert(page.includes('[Not archived]')&&!page.includes('asset-'));
 }
 sourceCalls=0;
 for(const x of snap.resources)assert.equal((await put(x)).state,'saved');
 assert.deepEqual(await review(),{verified:1,missing:0,unchecked:0});
 assert.equal(sourceCalls,2);
 const rows=await p.enumerate('cae.storage.binary');
 assert.equal(rows.length,3);assert.equal((await p.enumerate('cae.storage.placement')).length,5);assert(!JSON.stringify(rows).includes('mockToken'));
 assert.equal((await p.read(id)).revision,base.revision);
 const output=snap.resources.find(x=>x.resource.representation==='observed_output');
 body='BAD!';await assert.rejects(put(output),/format/);
 raw.updated_at='2026-12-20T11:00:00Z';await assert.rejects(put(output),/revision/);
 const original=snap.resources.find(x=>x.resource.representation==='original');
 await assert.rejects(api.resourceRead(original.resource,scope),/revision/);
 assert.equal((await put(original)).state,'skipped');
 assert.equal((await put(snap.resources[0])).state,'skipped');
 assert.equal(sourceCalls,2);
 raw.name='second';
 const next=C.encode(await api.observeConversation({id:chat},scope,{purpose:'archive',requireCurrent:true}));
 await p.publish(next,{expectedRevision:base.revision});
 const changed=await W.inspect(p,id);
 assert.notEqual(changed.revision,base.revision);
 const frame=changed.resources.find(x=>x.resource.representation==='compiled_html');
 const again=()=>W.append(p,id,{revision:changed.revision,...frame.item,resourceId:frame.resource.id},()=>assert.fail('unexpected network'),async()=>{});
 assert.equal((await again()).carried,true);
 assert.equal((await again()).state,'skipped');
 assert.equal((await p.enumerate('cae.storage.binary')).length,3);
 const projected=await W.collection(p,id,ac,newDir(),async()=>{});
 // Separate empty root. The queue must use Claude resourceRead with fresh
 // occurrence verification, never the ChatGPT stream or extracted fallback.
 require('../lib/export-selection');require('../lib/sync-policy');
 const {fixture,store,reload}=require('./c1-queue-fixture');
 const isolated=access('claude',newDir()),rootId=(await F.initialize(isolated,id)).root_id;
 const saved=await runtime().bind(id,isolated);await saved.publish(record);
 const handle=crypto.randomUUID();await store.bind(handle,isolated.dir);
 const assigned=fixture('claude',isolated.writer,[record]);
 chrome.storage.session={get:async()=>({})};
 global.CAEProviderJobProfiles.claude.wire.resourceRead='CAE_RESOURCE_READ';
 let reads=0;
 const rpc={close(){},async call(type,args){
  if(type==='status')return assigned.scope;
  assert.equal(type,'resourceRead');assert.equal(args.expectedAccountId,scope);
  assert.equal(args.resource.representation,'original');reads++;
  return api.resourceRead(args.resource,scope);
 }};
 global.ChatArchiveJobTransport={forProvider:()=>({verifyTab:async()=>({scope:assigned.scope,rpc}),findVerified:async()=>({tabId:3,rpc})})};
 const run=(action,extra={})=>W.run({action,provider:'claude',tabId:3,account:scope,rootId,handle,...extra});
 const group=(await run('reviewUploads')).groups[0];
 assert.equal(group.files.length,1,JSON.stringify(group));
 const submit=()=>run('uploads',{current:true,review:[{chatId:chat,token:group.token,keys:[group.files[0].key]}]});
 const jobs=reload(),stale=await submit();await jobs.tick();
 assert.match((await store.get(stale.job)).message,/Incomplete/);
 assert.equal((await saved.enumerate('cae.storage.binary')).length,0);
 raw.updated_at=updated;raw.name='fixture';body='a,b\n';
 const good=await submit();await jobs.tick();
 const final=await store.get(good.job);
 assert.equal(final.status,'completed',final.message);assert.equal(reads,2);
 assert.equal(final.typed_ack.originals.verified,1);
 assert.equal((await saved.enumerate('cae.storage.placement')).length,1);
 const [row]=await saved.enumerate('cae.storage.binary');
 assert.equal((await saved.read(row.identity)).record.artifact.content.data.base64,btoa(body));
 console.log('PASS C1 Claude original queue, stale provider refusal and independent binary readback');
 assert.equal(projected.placements,4);assert.equal(projected.inherited,3);
 console.log('PASS Claude selected replay, original, extracted, output and exact Frame placements');
})().catch(e=>{console.error(e);process.exitCode=1;});
