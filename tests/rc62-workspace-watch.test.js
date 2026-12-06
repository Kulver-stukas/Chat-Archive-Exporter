'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
let now=100000,listener,seq=0,title='Private chat name';const sent=[],events={},timers=new Map();
const id='aaaaaaaa-1111-2222-3333-444444444444';
const loc={href:'https://chatgpt.com/',pathname:'/',search:''};
const doc={visibilityState:'visible',querySelector:()=>null,querySelectorAll:()=>[{getAttribute:()=>'/c/'+id,get textContent(){return title;}}],addEventListener:(n,f)=>events[n]=f};
const env={document:doc,location:loc,window:{addEventListener:(n,f)=>events[n]=f},Date:{now:()=>now},chrome:{runtime:{id:'self',getManifest:()=>require('../manifest.json'),sendMessage:async x=>{sent.push(x);return {ok:true,result:{accepted:true}};},onMessage:{addListener:f=>listener=f}}},setTimeout:(fn,ms)=>{const n=++seq;timers.set(n,{fn,ms});return n;},clearTimeout:n=>timers.delete(n)};
vm.runInContext(fs.readFileSync(__dirname+'/../sync-watch.js','utf8'),require('./provider-bootstrap').boot(env));
assert.equal(timers.size,0);listener({type:'CAE_SYNC_WATCH',enabled:true},{id:'self'},()=>{});
const signals=()=>sent.filter(x=>x.event?.entity==='workspace').map(x=>x.event);
function sample(){const [n,t]=[...timers.entries()][0];timers.delete(n);now+=t.ms;t.fn();}
assert.equal(signals().at(-1).reason,'visible');for(let i=0;i<4;i++)sample();assert.equal(signals().length,1);sample();assert.equal(signals().at(-1).reason,'heartbeat');
title='Renamed private chat';sample();assert.equal(signals().at(-1).reason,'sidebar');loc.pathname='/g/g-p-11111111111111111111111111111111/project';sample();assert.equal(signals().at(-1).reason,'route');
assert(!JSON.stringify(signals()).includes(title));assert(!JSON.stringify(signals()).includes(id));
const before=signals().length;doc.visibilityState='hidden';events.visibilitychange();sample();assert.equal(signals().length,before);
listener({type:'CAE_SYNC_WATCH',enabled:false},{id:'self'},()=>{});assert.equal(timers.size,0);
console.log('PASS: foreground route and sidebar change, 15s heartbeat, no titles/URLs in signals, no hidden heartbeat or monitoring before opt-in');
