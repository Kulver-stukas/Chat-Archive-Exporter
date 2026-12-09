'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),U=require('../ui/state.js'),E=require('../lib/export-selection.js');
const store={};
const storage={get:async k=>({[k]:structuredClone(store[k])}),set:async v=>Object.assign(store,structuredClone(v))};
const id=(providerId,accountId)=>({providerId,accountId});
const A=id('chatgpt','workspace-a'),B=id('claude','workspace-a'),C=id('chatgpt','workspace-b');
(async()=>{
 let ui=U.createSelectionController(storage),a=await ui.bind(A);
 a.chats.add('same-id');a.chats.add('hidden');a.projects.add('project-id');a.resources.add('same-id');
 for(const kind of ['chats','projects','resources'])assert(ui.save(kind,a[kind]));
 // Same-context navigation, partial list and unsupported tab do not erase intent.
 assert.deepEqual(U.selectionCoverage(a.chats,['same-id'],[]),{unresolved:['hidden'],hidden:['same-id']});
 assert.throws(()=>U.requireSelected(a.chats,['same-id'],'chats'),/not currently verified/);
 assert.deepEqual(U.requireSelected(a.chats,['same-id','hidden']),['same-id','hidden']);
 assert.deepEqual(U.verifiedSelection(a.chats,['same-id']),['same-id']);assert.deepEqual(U.verifiedSelection(a.chats,[]),[]);assert.deepEqual([...a.chats],['same-id','hidden']);
 ui.suspend();assert(!ui.matches(A));assert(!ui.save('chats',a.chats));
 a=await ui.bind(A);assert.deepEqual([...a.chats],['same-id','hidden']);
 // Provider round trip, document recreation and same raw IDs across workspaces.
 ui=U.createSelectionController(storage);const b=await ui.bind(B);assert.equal(b.chats.size,0);assert.equal(b.resources.size,0);
 b.chats.add('claude-only');assert(ui.save('chats',b.chats));
 const c=await ui.bind(C);assert.equal(c.chats.size,0);c.chats.add('other-account');ui.save('chats',c.chats);
 a=await ui.bind(A);assert.deepEqual([...a.chats],['same-id','hidden']);assert.deepEqual([...a.projects],['project-id']);assert.deepEqual([...a.resources],['same-id']);
 assert(!ui.save('chats',b.chats));assert(!ui.save('resources',a.chats));
 a.chats.clear();assert(ui.save('chats',a.chats));await U.flushSelections();
 ui=U.createSelectionController(storage);assert.equal((await ui.bind(A)).chats.size,0);assert.deepEqual([...(await ui.bind(B)).chats],['claude-only']);assert.deepEqual([...(await ui.bind(C)).chats],['other-account']);
 assert.equal(await ui.bind(null),null);assert(!ui.matches(C));
 // Resolve all three deferred gets, after suspension; no stale binding published.
 const pending=[];const slow=U.createSelectionController({get:k=>new Promise(r=>pending.push(()=>r({[k]:['foreign']}))),set:async()=>{}});
 const late=slow.bind(A);while(pending.length<3)await Promise.resolve();slow.suspend();pending.forEach(r=>r());assert.equal(await late,null);assert(!slow.matches(A));
 const old={id:'chat',branchNode:'answer-1',messages:[{id:'q',role:'user',content:'Prompt'},{id:'answer-1',role:'assistant',content:'One'}]};
 const next={...old,branchNode:'answer-2',messages:[old.messages[0],{id:'answer-2',role:'assistant',content:'Two'}]};
 const selected=new Set(E.rows(old,E.DEFAULTS).map(r=>r.id));
 assert.equal(E.reconcileRows(old,next,selected,new Set()).selected.size,0);
 const append={...old,branchNode:'q2',messages:[...old.messages,{id:'q2',role:'user',content:'Next'}]};
 assert(E.reconcileRows(old,append,selected,new Set()).selected.size>0);
 for(const path of ['panel.js','ui/provider-shell.js']){const code=fs.readFileSync(require('node:path').join(__dirname,'..',path),'utf8');assert(code.includes('createSelectionController'));assert(code.includes('verifiedSelection'));assert(code.includes('selectionCoverage'));}
 console.log('PASS: scoped selection, partial inventory, navigation, reload, provider/account isolation, Clear, stale read and divergent Current branch');
})().catch(e=>{console.error(e);process.exitCode=1;});
