'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createEnvironment}=require('./manual-fixtures');
(async()=>{
  const e=createEnvironment(),V=e.box.ChatArchiveVault,account=e.account,projectId=e.pid;
  let g=await e.guardedStore(),v=g.v,prefix=g.prefix;
  const restart=async()=>{await g.release();e.reload();g=await e.guardedStore();v=g.v;assert.equal(g.prefix,prefix);};
  await v.registerContainers(V.storage.containerSpecs([{id:projectId,name:'Lab'}]));
  const projectDir=await e.containerPath('project',projectId);
  const item={...e.chat(1,'Chat'),project:'Lab',updated:'2026-11-09T15:03:47.465Z'},
    pathFor=x=>projectDir+'/'+x.title+' ['+x.id+'].md',keyFor=x=>account+'|'+x.id;
  const md=(x,o={})=>`---\ntitle: ${JSON.stringify(x.title)}\nprovider: chatgpt\nworkspace: "Workspace test"\nproject: ${JSON.stringify(o.project??x.project)}\nproject_id: ${JSON.stringify(projectId)}\nconversation_id: ${JSON.stringify(x.id)}\nsource: ${JSON.stringify('https://chatgpt.com/g/'+projectId+'/c/'+x.id)}\ncreated: ${JSON.stringify(x.created)}\nupdated: ${JSON.stringify(o.updated??x.updated)}\nexported: "2026-11-09T17:40:15.442Z"\n---\n\n# Chat\n\n## Prompt:\nOld content.\n`;
  const path=pathFor(item),key=keyFor(item),wp=V.workspaceIndexPath(prefix),sha=s=>crypto.createHash('sha256').update(s).digest('hex');
  const decide=x=>v.decideChat(x,{key:keyFor(x),path:pathFor(x)});
  const save=(x,text=md(x),remote=x)=>v.writeText(pathFor(x),text,{kind:'chats',key:keyFor(x),remoteChat:remote});
  const ledger=()=>V.readWorkspaceIndex(e.root,prefix,account);
  const raw=async(p,text)=>V.writeFile(e.root,p,text); // deliberately simulate external filesystem edits, not a normal archive operation
  assert.equal((await decide(item)).action,'fetch');
  assert.equal((await save(item)).status,'saved');
  const first=(await ledger()).chats[item.id];
  assert.equal((await ledger()).schema,V.WORKSPACE_SCHEMA);assert.equal((await ledger()).account_id,account);
  assert.equal(first.updated,item.updated);assert.equal(first.listed_updated_ms,Date.parse(item.updated));
  assert(Number.isFinite(Date.parse(first.saved_at)));assert.equal(first.sha256,sha(await e.read(path)));
  await restart();assert.equal((await decide(item)).action,'skip','repeat needs no detail fetch across sessions');
  assert.equal((await v.decideChat({...item,title:'Chat\n'},{key,path})).action,'skip','trailing newline must match Markdown title');
  assert.equal((await save(item,md(item).replace('2026-11-09T17:40:15.442Z','2026-12-09T08:56:55.792Z'))).status,'recovered','volatile export timestamp alone must not rewrite verified bytes');
  assert.equal((await ledger()).chats[item.id].sha256,first.sha256);
  assert.equal((await ledger()).chats[item.id].exported,first.exported);
  assert.equal((await decide({...item,updated:'2026-11-09T15:05:00Z'})).action,'fetch');
  assert.equal((await decide({...item,title:'Renamed'})).action,'fetch');
  assert.equal((await decide({...item,updated:null})).action,'fetch');
  const historical={...e.chat(2,'Historical chat'),project:'Lab',updated:'2026-08-10T22:17:26.666Z'},
    marked={...e.chat(3,'Marked chat'),project:'Lab',updated:'2026-11-09T15:03:47.465Z'},
    older={...e.chat(4,'Older local'),project:'Lab',updated:'2026-11-08T20:00:00Z'};
  // A v1 index is no longer implicitly imported on opening a v2 store. The
  // explicit import path is exercised by vault-v1-import-rc.test.js.
  const oldPath='ChatGPT/Workspace historical/_Unassigned/Old ['+historical.id+'].md',oldText=md(historical,{project:'Project_d-s-o-r-gate'}),
    oldIndex='ChatGPT/.chat-archive/index.json',oldIndexText=JSON.stringify({schema:'cae.vault-index.v1',chats:{[keyFor(historical)]:{path:oldPath,bytes:Buffer.byteLength(oldText),sha256:sha(oldText)}},sources:{},metadata:{}});
  await raw(oldPath,oldText);await raw(oldIndex,oldIndexText);await restart();
  assert.equal(Object.keys((await ledger()).chats).length,1,'opening v2 cannot implicitly adopt legacy records');
  assert.equal(await e.read(oldIndex),oldIndexText);assert.equal(await e.read(oldPath),oldText);
  // Model the exact verified v2 historical copy and the list/detail marker mismatch.
  assert.equal((await save(historical,oldText,{...historical,updated:null})).status,'saved');
  await save(marked,md(marked,{updated:'2026-11-01T15:03:47.465Z'}));
  await save(older,md(older,{updated:'2026-11-05T20:00:00Z'}),{...older,updated:null});
  await restart();assert.equal(Object.keys((await ledger()).chats).length,4);
  assert.equal((await ledger()).chats[historical.id].listed_updated_ms,null,'missing list marker not fabricated');
  assert.equal((await decide(historical)).action,'skip','matching YAML revision despite different display label');
  assert.equal((await ledger()).chats[historical.id].listed_updated_ms,Date.parse(historical.updated));
  assert.equal((await decide(marked)).action,'skip','verified list marker wins when detail timestamps differ');
  assert.equal((await decide(older)).action,'fetch','later provider version must fetch');
  await restart();assert.equal((await decide(historical)).action,'skip');
  const fh=(await V.lookupFile(e.root,pathFor(historical))).handle;fh.mtime+=1;
  assert.equal((await decide(historical)).action,'skip','mtime alone is not a remote revision');
  const live=(await V.lookupFile(e.root,path)).handle,mtime=live.mtime,edited=(await e.read(path)).replace('Old content','New content');
  live.bytes=new TextEncoder().encode(edited);live.mtime=mtime;
  assert.equal((await decide(item)).action,'fetch','same-size edit with unchanged mtime requires fresh provider evidence');
  assert.equal((await save(item,md(item),{...item,reconcile:true})).status,'conflict','reconciliation must preserve locally edited text');
  assert.equal(await e.read(path),edited);
  assert.equal((await v.writeText(path,md(item),{kind:'chats',key,remoteChat:item,recovery:true,protectLocal:true})).status,'conflict','buffered commit cannot overwrite same-size local edit');
  assert.equal(await e.read(path),edited);
  const newer={...item,updated:'2026-11-10T00:00:00Z'};
  const conflict=await save(newer,md(newer).replace('Old content','Verified new text'));
  assert.equal(conflict.status,'conflict');assert.equal(conflict.code,'LOCAL_EDIT');assert.equal(await e.read(path),edited);
  assert.equal((await ledger()).chats[item.id].sha256,first.sha256);
  // Restoring the exact previously indexed bytes resolves the fixture edit.
  await raw(path,md(item));assert.equal((await save(newer,md(newer).replace('Old content','Verified new text'))).status,'saved');
  assert.equal((await save(item)).status,'skipped','delayed older revision cannot roll back newer archive');
  const {dir,filename}=await V.parentDirectory(e.root,path);await dir.removeEntry(filename);
  assert.equal((await decide(newer)).action,'fetch','missing local copy must be restored');
  const unknown={...e.chat(5,'Untracked'),project:'Lab'};
  await raw(pathFor(unknown),md({...unknown,id:e.chat(6).id}));
  assert.equal((await decide(unknown)).action,'fetch');
  assert.equal((await save(unknown)).status,'conflict','unknown target with different conversation ID must not be overwritten');
  assert.equal((await ledger()).chats[unknown.id],undefined);
  await raw(pathFor(unknown),md(unknown).replace('Old content','Local draft'));
  assert.equal((await v.writeText(pathFor(unknown),md(unknown),{kind:'chats',key:keyFor(unknown),remoteChat:unknown,recovery:true,protectLocal:true})).status,'conflict','unindexed same-ID local draft not overwritten by buffer');
  assert.equal((await ledger()).chats[unknown.id],undefined);
  await assert.rejects(v.useWorkspace(prefix,'some-other-account'),/guard|workspace/i);
  const backup=await e.read(wp);await g.release();await raw(wp,'{not json');
  await assert.rejects(e.guardedStore(),/invalid JSON|JSON/i);await raw(wp,backup);
  g=await e.guardedStore();await g.release();
  assert.equal((await V.inspectWriterClaims(e.root)).length,0);
  console.log('PASS: v2 incremental index, explicit v1 boundary, restart, list/detail revision, mtime/hash, reconciliation conflict, older revision, unknown identity and corrupt ledger safety');
})().catch(e=>{console.error(e);process.exitCode=1;});
