/* Compare the complete output to the accepted stable 0.2.0.29 runtime.
 * The original Beta 2 snapshot stays pinned by runtime-release-baseline.
 * Only random transaction/operation UUID values are normalized; receipt
 * contents, committed phases, payload bytes and index evidence are covered. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
function digests(snapshot){
 const vault={},receipts=[],ids=new Set(),ops=new Map();
 for(const [p,v] of Object.entries(snapshot.vault)){
  if(!p.includes('/.cae/transactions/')){vault[p]=v;continue;}
  const r=JSON.parse(Buffer.from(v,'base64').toString('utf8'));
  assert.match(r.id,/^[a-f0-9-]{36}$/);assert.match(r.operation_id,/^[a-f0-9-]{36}$/);assert(p.endsWith('/tx-'+r.id+'.json'));assert(!ids.has(r.id));ids.add(r.id);
  assert.equal(r.phase,'committed');assert.equal(r.account_id,'workspace-one');
  ops.set(r.operation_id,(ops.get(r.operation_id)||0)+1);
  delete r.id;delete r.operation_id;receipts.push(JSON.stringify(r));
 }
 const parts={...snapshot,vault,receipts:receipts.sort(),operations:[...ops.values()].sort((a,b)=>a-b)};
 return Object.fromEntries(Object.entries(parts).map(([k,v])=>[k,crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex')]));
}
if(require.main===module){
 require('./runtime-release-baseline').verify();
 const capture=mode=>JSON.parse(cp.execFileSync(process.execPath,[path.join(__dirname,'parity-capture.js'),path.resolve(__dirname,'..'),mode],{encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024}));
 const current=capture('current');
 assert(current.fullMarkdown.includes('[Generated image]')&&current.selectedMarkdown.includes('[Generated image]'));
 assert.deepEqual(digests(current),require('./fixtures/rev1219-image-digests.json'));
 const actual=capture('legacy-image');
 const expected=require('./fixtures/v0.2.0.29-functional-digests.json');
 // rev.12.11.3 deliberately enriches the normalized graph with observed
 // direct parents. Verify precisely those additions, then run the immutable
 // historical output comparison on the otherwise identical snapshot.
 assert.deepEqual(actual.normalized.messages.map(m=>[m.id,m.parentId??null]),[['q1',null],['t1','q1'],['i1','t1'],['a1','i1']]);
 assert.equal(digests(actual).normalized,'5fa94776de9e8ee8c1ce9bc3642bb90fb6c323f9502dd2cc3a0eb88eec510e24','Unexpected normalized graph delta');
 for(const m of actual.normalized.messages)delete m.parentId;
 assert.deepEqual(digests(actual),expected.digests,'Functional output differs from accepted stable runtime');
 console.log('PASS: stable normalized chat, full/selected Markdown, ZIP contents, exact Vault paths/bytes/indexes, committed receipt evidence and Library catalog');
}
module.exports={digests};
