'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const M=require(path.resolve(process.argv[2]||__dirname+'/..','lib/migrations/v2-reader.js'));
const {createEnvironment,Dir}=require('./manual-fixtures');
const hash=require('../lib/hash');
async function put(root,p,value){
 const parts=p.split('/'),last=parts.pop();
 for(const part of parts)root=await root.getDirectoryHandle(part,{create:true});
 const f=await root.getFileHandle(last,{create:true});
 f.bytes=new TextEncoder().encode(typeof value==='string'?value:JSON.stringify(value));return f;
}
function snapshot(dir){
 return [...dir.children].map(([n,h])=>[n,h.kind==='file'?[h.mtime,hash.hex(h.bytes)]:snapshot(h)]);
}
(async()=>{
 const e=createEnvironment();
 await e.submit(e.opts('test-v2-archive-01'));await e.drain();
 const io=M.readPort(e.root),base=snapshot(e.root);
 assert.deepEqual(Object.keys(io),['file','list']);
 const real=await M.scan(io),w=real.workspaces[0];
 assert.equal(w.count.chats,1);assert.equal(w.count.verified,w.count.chats+w.count.metadata);
 assert.deepEqual(snapshot(e.root),base);
 const account_id=crypto.randomUUID()+'_'+crypto.randomUUID(),prefix='Claude/Fixture',provider_id='claude';
 const identity={account_id,prefix,provider_id};
 await put(e.root,'.cae/providers/claude/'+account_id+'.json',{schema:'cae.workspace-registration.v2',...identity});
 await put(e.root,prefix+'/.cae/workspace.json',{schema:'cae.workspace.v2',...identity});
 const p=prefix+'/.cae/chats.json',chats={},control={schema:'cae.chats.v2',account_id,chats};
 for(const [k,folder,value] of [['a','Project','edited'],['b','Deleted','abc'],['c','Third',null],['d','Fourth','xyz']]){
  const file=prefix+'/'+folder+'/same.md';
  if(value)await put(e.root,file,value);
  chats[k]={conversation_id:k,path:file,bytes:3,sha256:hash.hex(new TextEncoder().encode('abc'))};
 }
 chats.a.local_restore_at='2026-01-01';
 await put(e.root,p,control);await put(e.root,prefix+'/loose','orphan');
 const before=snapshot(e.root);
 const report=await M.scan(io),c=report.workspaces.find(x=>x.provider==='claude');
 assert.deepEqual(c.missingIndexes,['resources']);
 assert.deepEqual([c.count.different,c.count.trash,c.count.missing,c.count.restored,c.count.verified,c.count.unindexed],[2,1,1,1,1,1]);
 assert.deepEqual(snapshot(e.root),before);
 const abort=new AbortController();
 await assert.rejects(M.scan(io,{signal:abort.signal,progress:()=>abort.abort()}),{code:'cancelled'});
 const denied={...io,file:name=>name===chats.a.path?Promise.reject(Object.assign(Error(),{name:'NotAllowedError'})):io.file(name)};
 await assert.rejects(M.scan(denied),{name:'NotAllowedError'});
 let i=0;
 await assert.rejects(M.scan({...io,file:name=>name===p&&i++?new Blob(['{}']):io.file(name)}),{code:'changed'});
 assert.deepEqual(snapshot(e.root),before);
 for(const bad of ['Claude/Fixture/../escape','ChatGPT/Elsewhere/file','Claude/Fixture/.cae/workspace.json']){
  chats.a.path=bad;await put(e.root,p,control);await assert.rejects(M.scan(io),{code:'unsafe'});
 }
 await put(e.root,p,{...control,account_id:'foreign'});await assert.rejects(M.scan(io),{code:'owner'});
 const v3=new Dir();await put(v3,'.cae/vault.json',{schema:'v3'});await assert.rejects(M.scan(M.readPort(v3)),{code:'format'});
 for(const f of ['lib/migrations/v2-reader.js','ui/inventory-v2.js']){
  const code=fs.readFileSync(path.resolve(process.argv[2]||__dirname+'/..',f),'utf8');
  assert.doesNotMatch(code,/createWritable|removeEntry|create:\s*true|readwrite|XMLHttpRequest|fetch\(|chrome\.|indexedDB|localStorage/);
 }
 console.log('PASS M1 historical writer, two providers, R5, missing index, orphan, Trash, identity, drift, cancel, access loss, unchanged tree');
})().catch(e=>{console.error(e);process.exitCode=1});
