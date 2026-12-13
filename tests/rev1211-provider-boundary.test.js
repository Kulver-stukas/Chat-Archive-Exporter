'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const baseline=require('./fixtures/rev1211-provider-boundary-baseline.json');
function hits(s){
  const out={};
  for(const l of s.split('\n'))for(const m of l.matchAll(new RegExp(baseline.pattern,'g')))out[m[0]]=(out[m[0]]||0)+1;
  return out;
}
function check(s,allowed){
  for(const [token,count] of Object.entries(hits(s)))assert.ok(count<=(allowed[token]||0),'Unexpected direct provider dependency: '+token);
}
for(const [file,allowed] of Object.entries(baseline.files))check(fs.readFileSync(path.resolve(__dirname,'..',file),'utf8'),allowed);
for(const s of ["globalThis.ChatArchiveChatGPTNormalize(x)", "require('../providers/claude/api.js')", "if(providerId==='chatgpt'){}"])assert.throws(()=>check(s,{}),/Unexpected direct provider dependency/);
for(const file of ['contracts/artifact-observation.js','lib/conversation-observation.js','lib/csd-artifact.js'])check(fs.readFileSync(path.resolve(__dirname,'..',file),'utf8'),baseline.files[file]||{});
console.log('rev12.11 initial provider dependency fence: OK');
