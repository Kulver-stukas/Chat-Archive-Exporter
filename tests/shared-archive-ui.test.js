'use strict';
const assert=require('node:assert/strict');
require('../lib/sort.js');require('../lib/paths.js');require('../lib/configuration-document.js');require('../ui/provider-view.js');
require('../providers/chatgpt/ui-profile.js');require('../providers/claude/configuration-profile.js');require('../providers/claude/ui-profile.js');
const A=require('../ui/archive-views.js'),P=globalThis.CAEProviderUIProfiles;
const project='aaaaaaaa-1111-4222-8333-000000000001',gizmo='g-p-1234567890abcdef1234567890abcdef';
const model=(id,p)=>({id,title:'Example '+id,projectId:p,project:'Research',updated:'2026-12-05T00:00:00Z',archived:false});
const filters={query:'',container:'all',archive:'all',remote:'all'};
const projectOf=(p,x)=>({...p.chatView(x,{currency:'current',remote:'active',vaultAvailable:true}),integrity:'verified'});
const left=A.chatGroups([model('one',gizmo),model('two','')],[{id:gizmo,name:'Research'}],x=>projectOf(P.chatgpt,x),filters);
const right=A.chatGroups([model('one',project),model('two','')],[{id:project,name:'Research'}],x=>projectOf(P.claude,x),filters);
const shape=gs=>gs.map(g=>({name:g.name,action:g.actionLabel,items:g.items.map(x=>({id:x.id,title:x.title,badge:x.badge,selectable:x.selectable})),count:g.countText}));
assert.deepEqual(shape(left),shape(right));assert.equal(right.find(x=>x.name==='Project - Research').actionLabel,'Configuration');
assert.equal(A.chatGroups([model('one',project)],[],x=>projectOf(P.claude,x),{...filters,query:'absent'}).length,0);
const f={id:'file',name:'Image.png',mime:'image/png',mime_type:'image/png',origin:'uploaded',media_class:'image',requestable:true,archiveStatus:'indexed',archive_eligibility:{selectable:true},representation:'original'};
const files={query:'',context:'all',origin:'all',media:'all',archive:'all'};
const l=A.fileGroups([f],x=>P.chatgpt.fileView(x,{local:'present',eligible:false,statusKey:'saved'}),files),r=A.fileGroups([f],P.claude.fileView,files);
assert.deepEqual(shape(l.groups),shape(r.groups));assert.equal(r.groups[0].items[0].archived,true);assert.equal(A.fileGroups([f],P.claude.fileView,{...files,archive:'missing'}).filtered.length,0);
// Blank search must never become the literal select fallback "all".
const nodes=new Map();globalThis.document={getElementById:id=>nodes.get(id)||{value:''}};assert.equal(A.chatFilters().query,'');assert.equal(A.fileFilters().query,'');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};const flush=()=>new Promise(r=>setImmediate(r));
(async()=>{let local=deferred(),live=deferred(),events=[],valid=true;const start=()=>A.cacheFirst({read:()=>local.promise,refresh:()=>live.promise,valid:()=>valid,onSaved:(v,l)=>events.push(['saved',v,l]),onLive:v=>events.push(['live',v]),onError:e=>events.push(['error',e.message])});
let run=start();local.resolve('cached');await flush();assert.deepEqual(events,[['saved','cached',false]]);live.resolve('fresh');await run;assert.deepEqual(events,[['saved','cached',false],['live','fresh']]);
local=deferred();live=deferred();events=[];run=start();live.resolve('fresh');await flush();local.resolve('cached');await run;assert.deepEqual(events,[['live','fresh'],['saved','cached',true]]);
local=deferred();live=deferred();events=[];run=start();live.reject(Error('offline'));await flush();local.resolve('cached');await run;assert.deepEqual(events,[['saved','cached',false],['error','offline']]);
local=deferred();live=deferred();events=[];run=start();valid=false;local.resolve('wrong workspace');live.resolve('wrong workspace');await run;assert.deepEqual(events,[]);
const withSources=P.claude.configModel({
 account:[],personalization:{conversation_preferences:'  keep spacing  '},
 projects:[{id:project,name:'Research'},{id:'other',name:'Research'}],
 sources:[{id:'file-a',projectId:project,name:'A',archiveStatus:'indexed',representation:'original'},
 {id:'file-b',projectId:'other',name:'B',archiveStatus:'missing'},
 {id:'file-c',projectId:project,name:'C',archiveStatus:'trash'}]
},'scope',{saved:true});
assert.equal(withSources.accountDoc.sections[1].fields[0].value,'  keep spacing  ');
for(const [i,name] of ['A','B'].entries()){
 const sources=withSources.projects[i].display.sections[1];
 assert.equal(sources.cards.length,1);assert.equal(sources.cards[0].title,name);
}
const cfg=P.claude.configModel({account:[['User','Fixture']],projects:[{id:project,name:'Research',description:'Description',instructions:'Instructions'}]},'scope',{saved:true});assert.equal(cfg.projects[0].display.sections[0].fields.find(f=>f.label==='Instructions').value,'Instructions');assert.equal(cfg.accountDoc.status,'Saved · partial coverage');console.log('PASS: shared grouping, project action, filters, configuration model and cache publication ordering');})().catch(e=>{console.error(e);process.exitCode=1;});
