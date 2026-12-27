'use strict';
const assert=require('node:assert/strict');
const fake=require('./fake-idb').createFakeIndexedDB();
global.indexedDB=fake.indexedDB;global.IDBKeyRange=fake.IDBKeyRange;
require('../lib/manual-store');require('../lib/archive-job-diagnostics');
const store=global.ChatArchiveManualStore;
global.ChatArchiveProviders={legacy:{id:'chatgpt'},isLegacyUrl:()=>false};
global.CAEDialogueStorage={active:'vault-v2'};
const alarms=new Map();
chrome.alarms={get:async n=>alarms.get(n),create:async(n,v)=>alarms.set(n,v),clear:async n=>alarms.delete(n)};
chrome.runtime.sendMessage=async()=>({ok:true});
chrome.tabs={get:async()=>({id:3,url:'https://fixture.invalid',windowId:1})};
function reload(){
 delete require.cache[require.resolve('../lib/manual-jobs')];
 require('../lib/manual-jobs');return global.ChatArchiveManualJobs;
}
function fixture(provider,writer,records,config){
 const reads=[],id=records[0].artifact.identity,account=id.workspaceId;
 const scope={accountId:account,currentId:id.artifactId};
 global.CAEProviderJobProfiles={[provider]:{descriptor:{id:provider,displayName:provider},
  storage:()=>writer.storage,writer:()=>writer,wire:{observation:'CAE_OBSERVE_CONVERSATION'},
  verified:(s,a)=>s.accountId===a,matches:()=>true}};
 const rpc=()=>({close(){},async call(type,o){
  if(type==='status')return scope;
  assert.equal(type,'observation');assert.equal(o.expectedAccountId,account);
  assert.equal(o.purpose,'archive');assert.equal(o.scope,'selected_path');
  reads.push({id:o.chat.id,current:o.requireCurrent});
  return records.find(r=>r.artifact.identity.artifactId===o.chat.id).artifact;
 }});
 global.ChatArchiveJobTransport={forProvider:()=>({
  verifyTab:async()=>({scope,rpc:rpc()}),findVerified:async()=>({tabId:3,scope,rpc:rpc()}),
  readBound:async(auth,type)=>({result:type==='workspaceSnapshot'?config:records[0].artifact})})};
 reload();
 return {reads,scope};
}
module.exports={fixture,store,reload};
