'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const A=require('../lib/common-activity'),U=require('../ui/archive-views');
(async()=>{
 const db={},writes=[],read=async k=>({[k]:db[k]}),storage={get:read,set:async x=>{writes.push(x);Object.assign(db,x);}};
 const a=U.createDestinationController(storage),b=U.createDestinationController(storage);
 await a.bind(11);await b.bind(22);await a.choose('vault');
 assert.equal(a.value(),'vault');assert.equal(b.value(),'download');
 const k=Object.keys(writes[0])[0];assert.equal(k,'cae.export.destination.v2.11');
 b.observe({[k]:{newValue:'vault'}},'session');assert.equal(b.value(),'download');
 await a.bind(22);assert.equal(a.value(),'download');await a.bind(11);assert.equal(a.value(),'vault');
 const reopen=U.createDestinationController(storage);await reopen.bind(11);assert.equal(reopen.value(),'vault');
 let resolve;const slow=U.createDestinationController({get:key=>key.endsWith('.11')?new Promise(r=>{resolve=r;}):read(key),set:storage.set});
 const late=slow.bind(11);await Promise.resolve();await slow.bind(22);resolve({[k]:'vault'});await late;assert.equal(slow.value(),'download');
 let finish;const race=U.createDestinationController({get:()=>new Promise(r=>{finish=r;}),set:storage.set});const init=race.bind(33);await Promise.resolve();await race.choose('vault');finish({});await init;assert.equal(race.value(),'vault');
 await a.bind(null);await a.choose('vault');assert.equal(a.value(),'download');assert.equal(a.tabId(),null);
 assert(!Object.keys(db).includes('cae.export.destination.v1'));
 const results=await A.readSources([{origin:'common',coverage:'summary',read:()=>[1]},{origin:'snapshot',coverage:'latest',read:()=>null},{origin:'legacy',coverage:'legacy',read:null},{origin:'catalog',coverage:'metadata',read:()=>new Promise(()=>{})},{origin:'polling',coverage:'native',read:()=>Promise.reject(Error('secret'))}],15);
 assert.deepEqual(results.map(x=>x.status),['read','empty','not_applicable','unavailable','unavailable']);assert.equal(results[3].code,'TIMEOUT');assert.equal(results[4].code,'UNAVAILABLE');assert(!JSON.stringify(results).includes('secret'));
 // UI-side timeout uses the same bounded result discipline.
 const box={setTimeout,clearTimeout,Promise,document:{getElementById:()=>null}};
 vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../ui/tools-service.js'),'utf8'),box);
 await assert.rejects(box.CAEUIDiagnosticExport.diagnosticDeadline(()=>new Promise(()=>{}),10),e=>e.code==='TIMEOUT');
 assert.equal(await box.CAEUIDiagnosticExport.diagnosticDeadline(()=>42,100),42);
 console.log('PASS: tab-scoped session destination, recreation, stale read and change isolation; bounded diagnostic reads and explicit missing source evidence');
})().catch(e=>{console.error(e);process.exitCode=1;});
