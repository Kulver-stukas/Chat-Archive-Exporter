'use strict';
const assert=require('node:assert/strict'),{createEnvironment,Dir}=require('./manual-fixtures'),A=require('../ui/archive-views'),P=require('../lib/conversation-package');
(async()=>{
 const e=createEnvironment(),item=e.chat(1),V=e.box.ChatArchiveVault;
 await V.rememberWorkspaceDirectory(e.account,e.root);
 await e.submit(e.opts('job-rev123-seed-12345',[item]));assert.match((await e.drain()).status,/^completed/);
 const reg=await V.registeredWorkspace(e.root,e.account),records=(await V.readWorkspaceIndex(e.root,reg.prefix,e.account)).chats,rec=records[item.id],body=await e.read(rec.path);
 const sample=()=>V.sampleChatIntegrity(e.root,reg.prefix,records),loc=await V.lookupFile(e.root,rec.path),edit=async text=>{const w=await loc.handle.createWritable();await w.write(text);await w.close();};
 assert.equal((await sample())[item.id],'verified');await edit(body.replace('Prompt','Xrompt'));assert.equal((await sample())[item.id],'modified');
 assert.equal(A.chatBadge({currency:'current',integrity:'modified'}),'local edit');assert.equal(A.chatBadge({currency:'current',integrity:'missing'}),'file missing');assert.equal(A.chatBadge({currency:'current',integrity:'unverified'}),'indexed · unchecked');assert.equal(A.chatBadge({currency:'current',integrity:'verified'}),'dialogue unverified');
 assert.equal(await V.readLocalEditPolicy(e.root,e.account),'preserve');await V.setLocalEditPolicy(e.root,e.account,'replace');assert.equal(await V.readLocalEditPolicy(e.root,e.account),'replace');assert.equal(await V.readLocalEditPolicy(new Dir(),e.account),'preserve');
 // Exercise the actual guarded writer with exact indexed provider bytes, not a synthetic overwrite flag.
 const lock=await V.acquireLock(true,{rootHandle:e.root,workspaceId:e.account});let release;try{release=await V.acquireVaultGuard(e.root,lock,{workspaceId:e.account,operation:'manual_export'});const s=await V.openStore(e.root,{requireGuard:true,guardToken:lock});await s.useWorkspace(reg.prefix,e.account);
 const remote={...item,updated:rec.updated,providerReadAt:e.box.Date.now()};const opts={kind:'chats',key:e.account+'|'+item.id,remoteChat:remote,protectLocal:true};
 const wrong=await s.writeText(rec.path,body+'\nDifferent provider body\n',opts);assert.equal(wrong.code,'LOCAL_EDIT');
 const repaired=await s.writeText(rec.path,body,opts);assert.equal(repaired.code,'LOCAL_EDIT_REPLACED');assert.equal(await e.read(rec.path),body);assert(repaired.local_backup_path.includes('/_Snapshots/LocalEdits/'));assert.equal(await e.read(repaired.local_backup_path),body.replace('Prompt','Xrompt'));const backup=Object.values(s.index.metadata).find(x=>x.path===repaired.local_backup_path);assert.equal(backup.sha256,repaired.previous_sha256);
 }finally{await release?.();await lock();}
 assert.equal((await sample())[item.id],'verified');await V.setLocalEditPolicy(e.root,e.account,'preserve');assert.equal(await V.readLocalEditPolicy(e.root,e.account),'preserve');
 await loc.dir.removeEntry(loc.filename);assert.equal((await sample())[item.id],'missing');
 const report=P.batchReport({selectionCount:2,prepared:2,failed:0,captureCounts:{complete:1,incomplete:1}});assert.equal(report.delivery_preparation_complete,true);assert.equal(report.browser_delivery,'not_yet_observed');assert.deepEqual(report.capture_counts,{complete:1,incomplete:1,unknown:0});assert.equal(P.captureStatus({complete:false}),'incomplete');assert.equal(P.captureStatus({}),'unknown');
 console.log('PASS: exact restoration opt-in and bound scope; conflicting new body preserved; local file evidence; independent delivery and capture coverage');
})().catch(e=>{console.error(e);process.exitCode=1;});
