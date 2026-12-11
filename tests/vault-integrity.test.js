'use strict';
const {create}=require('../lib/vault-integrity.js');
const run=function testFixture(create){
 const A='workspace-001',B='workspace-002',P='g-p-'+'a'.repeat(32),Q='g-p-'+'b'.repeat(32),prefix='ChatGPT/Workspace_Test_001',id1='chat-00000001',id2='chat-00000002',id3='chat-00000003',id4='chat-00000004',id5='chat-00000005',id6='chat-00000006',H='a'.repeat(64),H2='b'.repeat(64);
 const file=(size,hash=H,header=null,content='')=>({kind:'file',getFile:async()=>({size,hash,header,slice:()=>({text:async()=>content})})});
 const d=entries=>({kind:'directory',async *entries(){yield* Object.entries(entries);},async getDirectoryHandle(name,opts){if(opts?.create)throw Error('write attempted');if(entries[name]?.kind!=='directory')throw Object.assign(Error('not found'),{name:'NotFoundError'});return entries[name];}});
 const good='Good ['+id1+'].md', misplaced='Moved ['+id2+'].md', dup='Duplicate ['+id1+'].md',unindexed='Orphan ['+id3+'].md',legacy='Legacy ['+id5+'].md',missing='Missing ['+id4+'].md',modified='Edited ['+id6+'].md';
 const header=id=>({conversation_id:id,project_id:P,updated:'2026-11-28T00:00:00Z'});
 const proj=d({'_project.md':file(200,H,null,'| Project ID | `'+P+'` |'),'Sources':d({'original.zip':file(500), 'orphan.bin':file(5)}),[good]:file(100,H,header(id1)),[unindexed]:file(80,H,header(id3)),[modified]:file(120,H2,header(id6))});
 const unassigned=d({[misplaced]:file(110,H,header(id2)),[dup]:file(100,H,header(id1)),[legacy]:file(90,H,header(id5))});
 const service={kind:'directory',async *entries(){throw Error('Service history must not be enumerated by payload Integrity');}};
 let overflow=false;const large={kind:'directory',async *entries(){if(overflow)for(let i=0;i<30001;i++)yield ['extra-'+i,file(1)];}};
 const physical=d({'ChatGPT':d({'Workspace_Test_001':d({'Overflow':large,'.cae':d({'transactions':service,'notebooks':service,'journal':service,'maintenance':service}),'Project Test':proj,'_Unassigned':unassigned,'Project_abcd':d({'_project.md':file(20,H,null,'| Project ID | `'+P+'` |')})})})});
 const path=(folder,name)=>prefix+'/'+folder+'/'+name, rec=(id,folder,name,bytes,project_id=P)=>({conversation_id:id,path:path(folder,name),project_id,bytes,sha256:H});
 const ledger={schema:'cae.chats.v2',account_id:A,chats:{
 [id1]:rec(id1,'Project Test',good,100),[id2]:rec(id2,'_Unassigned',misplaced,110),
 [id4]:rec(id4,'Project Test',missing,55),[id5]:rec(id5,'_Unassigned',legacy,90,''),[id6]:rec(id6,'Project Test',modified,120)}};
 // The old provider-global index is deliberately incompatible with the
 // registered v2 workspace. The active audit must never read it.
 const legacyIndex={schema:'cae.vault-index.v1',chats:{[A+'|'+id1]:rec(id1,'_Unassigned',dup,100),[B+'|foreign']:{path:'ChatGPT/Other/secret.md',bytes:999,sha256:H}},sources:{},metadata:{}};
 const resources={schema:'cae.resources.v2',account_id:A,chats:{},sources:{[A+'|source1']:{path:path('Project Test','Sources/original.zip'),project_id:P,bytes:500,sha256:H,pending:{}}},metadata:{}};
 const config={active_scope:{account_id:A},projects:{items:[{id:P,name:'Project Test'},{id:Q,name:'Other'}]}};
 const containers={schema:'cae.containers.v2',account_id:A,items:[{type:'project',id:P,directory:'Project Test'}]};
 let claims=[],hashes=0,snap=0,change=false,readFailure=false,foreign=false,unregistered=false,legacyReads=0,badScope=false;
 const storage={folderName:'ChatGPT',validAccount:x=>x===A||x===B,validPrefix:x=>/^ChatGPT\/[^/]+$/.test(x),workspaceSchema:'cae.chats.v2',indexSchema:'cae.resources.v2',
 resourceIndexPath:p=>p+'/.cae/resources.json',resourcePath:(p,k)=>p+'/'+(k==='chats'?'.cae/chats.json':'_workspace_configuration.json'),isProject:x=>/^g-p-[a-f0-9]{32}$/.test(x||''),canonical:x=>x,gptId:x=>/^g-(?!p-)/.test(x||'')?x:''};
 const V={storage,trashInfo:()=>null,validPath:x=>typeof x==='string'&&x.startsWith('ChatGPT/')&&!x.includes('..'),
 registeredWorkspace:async(_dir,account)=>!unregistered&&account===A?{account_id:A,prefix}:null,
 readJson:async(_dir,p)=>{
   if(p==='ChatGPT/.chat-archive/index.json'){legacyReads++;return legacyIndex;}
   if(p===storage.resourceIndexPath(prefix)){
     if(readFailure)throw Error('Cannot read index');
     snap++;
     if(foreign)return null;
     if(badScope)return {...resources,account_id:B};
     return change&&snap%2===0?{...resources,updated_at:'changed'}:resources;
   }
   if(p===storage.resourcePath(prefix,'chats'))return foreign?null:ledger;
   if(p===prefix+'/.cae/containers.json')return foreign?null:containers;
   if(p===storage.resourcePath(prefix,'configuration'))return foreign?null:config;
   throw Error('Unexpected index path: '+p);
 },
 inspectWriterClaims:async()=>claims,writerClaimSummary:x=>x,digestStream:async f=>{hashes++;return f.hash;},readChatHeader:async f=>f.header};
 const audit=create(V);
 const assert=(cond,why)=>{if(!cond)throw Error('FAIL: '+why);};
 return (async()=>{
 const quick=await audit.scan(physical,{accountId:A,display:'Workspace Test'});
 assert(quick.complete,'complete quick scan');assert(hashes===0,'quick must not hash');assert(quick.counts.indexed_chats===5,'registered v2 chats');assert(quick.counts.legacy_shadowed===0&&legacyReads===0,'legacy provider index not read');assert(quick.counts.missing===1,'missing indexed file');assert(quick.counts.duplicate_chats===1,'duplicate ID');assert(quick.counts.unindexed_chats===2,'orphan and duplicate path');assert(quick.counts.unindexed_resources===1,'unindexed resource');assert(quick.counts.split_projects===1,'split project');assert(quick.counts.misplaced_chats===1,'misplaced project chat');assert(quick.counts.pending_sources===1,'pending source');assert(!JSON.stringify(quick).includes('secret.md'),'no other workspace path');
 const full=await audit.scan(physical,{accountId:A,display:'Workspace Test',full:true});assert(full.counts.hash_mismatch===1,'same-size changed file');assert(full.counts.hash_verified===4,'four matching indexed files');assert(full.coverage.excluded_service_directories.length===4&&full.coverage.indexed_verification_complete&&full.coverage.service_history==='not_scanned','separate service history coverage');
 overflow=true;const resolve=async(_dir,p)=>{const relative=p.slice(prefix.length+1),[folder,...rest]=relative.split('/');const name=rest.join('/');const observed={[good]:file(100,H,header(id1)),[misplaced]:file(110,H,header(id2)),[legacy]:file(90,H,header(id5)),[modified]:file(120,H2,header(id6)),'Sources/original.zip':file(500)}[name];return observed?{handle:observed}:null;};V.lookupFile=resolve;
 const truncated=await audit.scan(physical,{accountId:A,full:true});assert(!truncated.complete&&!truncated.coverage.payload_discovery_complete&&truncated.coverage.indexed_verification_complete,'independent indexed verification despite truncated payload discovery');assert(truncated.counts.hash_verified===4&&truncated.counts.missing===1&&truncated.counts.hash_mismatch===1,'exact indexed results after cap');delete V.lookupFile;overflow=false;
 claims=[{owner:'foreign'}];const busy=await audit.scan(physical,{accountId:A,display:'Workspace Test'});assert(busy.provisional,'writer claim provisional');
 claims=[];snap=0;change=true;const changed=await audit.scan(physical,{accountId:A,display:'Workspace Test'});assert(changed.provisional&&changed.issue_counts.indexes_changed_during_scan===1,'concurrent index change');
 change=false;foreign=true;const noOwner=await audit.scan(physical,{accountId:A,display:'Workspace Test'});assert(!noOwner.complete&&noOwner.issue_counts.workspace_ownership_unverified===1&&noOwner.counts.files===0,'unverified workspace not scanned');
 foreign=false;badScope=true;const wrongOwner=await audit.scan(physical,{accountId:A});assert(!wrongOwner.complete&&wrongOwner.issue_counts.invalid_resource_index===1&&wrongOwner.counts.files===0,'reject foreign resource index');
 badScope=false;readFailure=true;const broken=await audit.scan(physical,{accountId:A});assert(!broken.complete&&broken.provisional&&broken.issue_counts.index_read_failed===1,'unreadable index reported');
 readFailure=false;unregistered=true;const unknown=await audit.scan(physical,{accountId:A});assert(!unknown.complete&&unknown.issue_counts.workspace_not_initialized===1&&unknown.counts.files===0,'unregistered workspace not scanned');
 unregistered=false;
 claims=[{owner:'foreign',workspaceId:B}];const other=await audit.scan(physical,{accountId:A});assert(!other.provisional,'unrelated workspace writer does not invalidate this scan');claims=[];
 assert(legacyReads===0,'v1 index untouched throughout');
 let cancelled=false;try{await audit.scan(physical,{accountId:A,check:()=>{throw Error('cancelled');}});}catch(e){cancelled=e.message==='cancelled';}assert(cancelled,'cancelled before scan');
 return {quick:quick.counts,full:full.counts,cases:10};
 })();
};
run(create).then(result=>console.log('PASS: Vault Integrity synthetic cases',result.cases)).catch(e=>{console.error(e);process.exitCode=1;});
