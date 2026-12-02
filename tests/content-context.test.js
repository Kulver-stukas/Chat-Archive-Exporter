'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {boot} = require('./provider-bootstrap');
const manifest = require('../manifest.json');
const entries = ['content.js','sync-watch.js','ui/widget.js'];
function run(file, box) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), box, {filename:file});
}
const invalidated = () => { throw new Error('Extension context invalidated.'); };
const box = boot({chrome:{runtime:{id:'self', getManifest:invalidated}}});
for (const file of entries) run(file,box);
assert.equal(box.__CAE_CONTENT_BOOT_VERSION,undefined);
assert.equal(box.__CAE_WATCH_BOOT_VERSION,undefined);
assert.equal(box.__caeWidgetUI,undefined);
box.chrome.runtime = {get id(){return undefined;}, getManifest(){assert.fail('no extension id');}};
for (const file of entries) run(file,box);
box.chrome.runtime = {id:'self', getManifest(){throw Error('Unexpected manifest error');}};
for (const file of entries) assert.throws(()=>run(file,box), /Unexpected manifest error/);
function event(){
  const callbacks = new Set();
  return {callbacks, addListener:cb=>callbacks.add(cb), removeListener:cb=>callbacks.delete(cb)};
}
const port = event(), messages = event(), domListeners = [], hello = [];
const runtime = {id:'self',getManifest:()=>manifest,onConnect:port,onMessage:{addListener:invalidated},sendMessage:m=>hello.push(m)};
box.chrome.runtime = runtime;
box.document = {readyState:'complete', getElementById:()=>null, addEventListener:name=>domListeners.push(name)};
box.window = {addEventListener(){}};
box.location = {href:'https://chatgpt.com/',pathname:'/',search:''};
run('content.js',box);
run('sync-watch.js',box);
assert.equal(box.__CAE_CONTENT_BOOT_VERSION,undefined);
assert.equal(box.__CAE_WATCH_BOOT_VERSION,undefined);
assert.equal(port.callbacks.size,0);
assert.equal(hello.length,0);
assert.equal(domListeners.length,0);
runtime.onMessage = messages;
for (let i=0; i<2; i++) for(const file of entries.slice(0,2)) run(file,box);
assert.equal(port.callbacks.size,1);
assert.equal(messages.callbacks.size,2);
assert.equal(hello.length,1);
const replies=[];
for(const callback of messages.callbacks) callback({type:'CAE_BRIDGE_PING'},{id:'self'},r=>replies.push(r));
assert.equal(replies.length,1);
assert.equal(replies[0].version,manifest.version);
console.log('PASS: stale startup, partial listener registration, clean reinjection and current version ping');
