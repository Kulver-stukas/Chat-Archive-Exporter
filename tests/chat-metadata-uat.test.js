'use strict';
const assert=require('node:assert/strict'),{createEnvironment}=require('./manual-fixtures');
(async()=>{
 const e=createEnvironment();
 const basic={...e.chat(1,'My chat'),archived:false};
 await e.submit(e.opts('chat-metadata-first-123456',[basic]));
 let j=await e.drain();assert.equal(j.status,'completed');
 const idx=await e.workspacePath('.cae/chats.json');
 let ledger=JSON.parse(await e.read(idx));const firstPath=ledger.chats[basic.id].path;
 assert.equal(ledger.chats[basic.id].archived,false);
 assert((await e.read(firstPath)).includes('archived: false'));
 // Archiving the chat in ChatGPT does not change its updated timestamp.
 await e.submit(e.opts('chat-metadata-archive-12345',[{...basic,archived:true}]));
 j=await e.drain();assert.equal(j.status,'completed');
 ledger=JSON.parse(await e.read(idx));
 const archivedPath=ledger.chats[basic.id].path;
 assert(archivedPath.includes("/Archived/Chats/"));
 assert.equal(ledger.chats[basic.id].archive_original_path,firstPath);
 assert.equal(await e.box.ChatArchiveVault.lookupFile(e.root,firstPath),null);
 assert.equal(ledger.chats[basic.id].archived,true);
 assert((await e.read(archivedPath)).includes('archived: true'));
 // v2 relocates verified chats when their container changes.
 const unassigned={...basic,archived:true,project:'',projectId:'',containerObserved:true};
 await e.submit(e.opts('chat-metadata-unassign-1234',[unassigned]));
 j=await e.drain();assert.equal(j.status,'completed');
 ledger=JSON.parse(await e.read(idx));
 assert.equal(ledger.chats[basic.id].project_id,'');
 const movedPath=ledger.chats[basic.id].path;
 assert.notEqual(movedPath,firstPath);assert(movedPath.includes('/_Unassigned/'));
 assert.equal(await e.box.ChatArchiveVault.lookupFile(e.root,archivedPath),null,'verified old chat path removed after commit');
 assert((await e.read(movedPath)).includes('project_id: ""'));
 // A title change updates the front matter, while the disk path remains stable.
 await e.submit(e.opts('chat-metadata-rename-12345',[{...unassigned,title:'Renamed chat'}]));
 j=await e.drain();assert.equal(j.status,'completed');
 ledger=JSON.parse(await e.read(idx));
 assert.equal(ledger.chats[basic.id].path,movedPath);
 assert.equal(ledger.chats[basic.id].title,'Renamed chat');
 assert((await e.read(movedPath)).includes('title: "Renamed chat"'));
 await e.submit(e.opts('chat-metadata-unarchive-12345',[{...unassigned,archived:false,title:'Renamed chat'}]));
 j=await e.drain();assert.equal(j.status,'completed');
 ledger=JSON.parse(await e.read(idx));assert(!ledger.chats[basic.id].path.includes('/Archived/'));assert.equal(ledger.chats[basic.id].archived,false);
 assert.equal(await e.box.ChatArchiveVault.lookupFile(e.root,movedPath),null);
 console.log('PASS: archive flag, Project removal and renamed title update the YAML/index with verified v2 relocation and stable rename path');
})().catch(e=>{console.error(e);process.exitCode=1;});
