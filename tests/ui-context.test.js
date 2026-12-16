'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {openSettingsTab}=require('../ui/navigation');
const registry={resolve:u=>typeof u==='string'&&u.startsWith('https://chatgpt.com/')?{id:'chatgpt'}:typeof u==='string'&&u.startsWith('https://claude.ai/')?{id:'claude'}:null};
function fixture({provider='claude',existing=[],close='ok',active=true,change=false}={}){
 const log=[],url='https://'+(provider==='claude'?'claude.ai':'chatgpt.com')+'/chat/1';
 const source={id:7,windowId:2,url,active};let gets=0;
 const tabs={
  get:async()=>{gets++;return {...source,active:active&&!(change&&gets>1)};},
  query:async q=>{assert.deepEqual(q,{windowId:2});return existing;},
  create:async opts=>{log.push(['create',opts]);return {id:19};},
  update:async(id,opts)=>{log.push(['update',id,opts]);return {id};}
 };
 const sidePanel=close==='absent'?{}:{close:async opts=>{log.push(['close',opts]);if(close==='fail')throw Error('not open');}};
 return {args:{tabs,sidePanel,runtime:{getURL:p=>'chrome-extension://cae/'+p},registry,tabId:7,providerId:provider},log};
}
for(const provider of ['chatgpt','claude'])test('Settings handoff creates pinned tab then closes panel: '+provider,async()=>{
 const {args,log}=fixture({provider});
 assert.deepEqual(await openSettingsTab(args),{tabId:19,closed:true});
 assert.deepEqual(log,[['create',{url:'chrome-extension://cae/options.html?tab=7#settings',windowId:2,active:true}],['close',{windowId:2}]]);
});
test('reuse only exact source Settings tab in the source window',async()=>{
 const {args,log}=fixture({existing:[{id:12,url:'chrome-extension://cae/options.html?tab=8#settings'},{id:13,url:'https://cae/options.html?tab=7'},{id:15,url:'chrome-extension://other/options.html?tab=7'},{id:16,url:'chrome-extension://cae/options.html?tab=7#trash'}]});
 assert.deepEqual(await openSettingsTab(args),{tabId:16,closed:true});
 assert.deepEqual(log,[['update',16,{url:'chrome-extension://cae/options.html?tab=7#settings',active:true}],['close',{windowId:2}]]);
});
test('no handoff for stale, inactive or unsupported source',async()=>{
 for(const opts of [{active:false},{change:true}]){
  const {args,log}=fixture(opts);await assert.rejects(openSettingsTab(args),/Active provider tab changed/);assert.deepEqual(log,[]);
 }
 const {args,log}=fixture();await assert.rejects(openSettingsTab({...args,providerId:'chatgpt'}),/Active provider tab changed/);
 await assert.rejects(openSettingsTab({...args,registry:{resolve:()=>null}}),/Active provider tab changed/);
 await assert.rejects(openSettingsTab({...args,tabId:0}),/Activate a supported/);assert.deepEqual(log,[]);
});
test('older Chrome or close failure does not discard opened Settings',async()=>{
 for(const close of ['absent','fail']){
  const {args,log}=fixture({close});assert.deepEqual(await openSettingsTab(args),{tabId:19,closed:false});assert.equal(log[0][0],'create');
 }
});
test('failed navigation must not close the current panel',async()=>{
 const {args,log}=fixture();args.tabs.create=async()=>{throw Error('navigation failed');};await assert.rejects(openSettingsTab(args),/navigation failed/);assert.deepEqual(log,[]);
});
