'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const base=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(base,file),'utf8');
const env=vm.createContext({URL,URLSearchParams});
for(const file of ['contracts/capability-catalog.js','contracts/capabilities.js','contracts/provider.js','providers/chatgpt/capabilities.js','providers/claude/capabilities.js','providers/chatgpt/descriptor.js','providers/claude/descriptor.js','providers/registry.js','contracts/background.js','providers/chatgpt/activity-profile.js','providers/claude/activity-profile.js','lib/network-activity.js'])vm.runInContext(read(file),env,{filename:file});
const org='aaaaaaaa-1111-4222-8333-000000000001',chat='bbbbbbbb-1111-4222-8333-000000000002';
const url=`https://claude.ai/api/organizations/${org}/chat_conversations/${chat}/completion`;
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function event(){return {listeners:new Set(),registrations:[],addListener(...args){this.registrations.push(args);this.listeners.add(args[0]);},removeListener(fn){this.listeners.delete(fn);},fire(details){for(const fn of this.listeners)fn(details);}};}
function harness(overrides={}){
 const api={onBeforeRequest:event(),onCompleted:event(),onErrorOccurred:event()},published=[];let clock=100000;
 const observer=env.CAENetworkActivity.create({webRequest:api,registry:env.ChatArchiveProviders,profiles:env.CAEProviderActivityProfiles,contract:env.CAEBackgroundContract,
  publish:async(tabId,providerId,event)=>published.push({tabId,providerId,event}),now:()=>clock,...overrides});
 const request=patch=>({tabId:7,frameId:0,requestId:'request-1',url,method:'POST',initiator:'https://claude.ai',statusCode:200,...patch});
 return {api,published,observer,request,advance:ms=>clock+=ms};
}
(async()=>{
 const h=harness();assert.equal(h.api.onBeforeRequest.listeners.size,0,'Construction is inert.');
 assert.equal(h.observer.install(),true);assert.equal(h.observer.install(),false,'Installation cannot duplicate browser listeners.');
 for(const source of Object.values(h.api)){
  assert.equal(source.listeners.size,1);const args=source.registrations[0];assert.equal(args.length,2,'No requestBody, headers or blocking extraInfoSpec.');
  assert.deepEqual(Array.from(args[1].types),['xmlhttprequest']);assert.deepEqual(Array.from(args[1].urls),['https://claude.ai/api/organizations/*/chat_conversations/*/completion']);
 }
 const metadata=h.request();for(const key of ['requestBody','requestHeaders','responseHeaders','body','headers'])Object.defineProperty(metadata,key,{get(){assert.fail('Observer accessed '+key);}});
 h.api.onBeforeRequest.fire(metadata);h.api.onBeforeRequest.fire(metadata);h.api.onCompleted.fire(metadata);h.api.onCompleted.fire(metadata);await flush();
 assert.equal(h.published.length,2,'Duplicate callbacks for a request phase collapse.');
 assert.deepEqual(h.published.map(x=>x.event.reason),['request_started','request_completed']);assert.deepEqual(h.published.map(x=>x.event.streaming),[true,false]);
 for(const x of h.published){assert.equal(x.tabId,7);assert.equal(x.providerId,'claude');assert.equal(x.event.id,chat);assert.equal(x.event.evidence,'hint');assert.equal(x.event.action,'activity');assert(!('proof' in x.event));assert(!('accountId' in x.event));assert(!('url' in x.event));}
 assert(!JSON.stringify(h.published).includes(org),'Organization in a request URL is not trusted account authority.');
 for(const [i,status]of [0,301,401,403,429,500].entries())h.api.onCompleted.fire(h.request({requestId:'failed-'+i,statusCode:status}));
 h.api.onErrorOccurred.fire(h.request({requestId:'network-error',error:'net::ERR_ABORTED'}));await flush();
 assert(h.published.slice(2).every(x=>x.event.reason==='request_failed'&&!x.event.streaming),'HTTP failure and network errors cannot claim answer completion.');
 const before=h.published.length;let rejectedId=0;
 for(const patch of [
  {tabId:-1},{tabId:1.5},{frameId:1},{frameId:undefined},{initiator:undefined},{initiator:'null'},{initiator:'chrome-extension://self'},
  {initiator:'https://foreign.invalid'},{initiator:'https://chatgpt.com'},{method:'GET'},
  {url:url.replace('/completion','')},{url:url+'/extra'},{url:url.replace('claude.ai','claude.ai.invalid')},
  {url:url.replace('https:','http:')},{url:url.replace('https://','https://user:secret@')},
  {url:url.replace(org,'invalid')},{url:url.replace(chat,'invalid')},{url:'not-a-url'}
 ])h.api.onBeforeRequest.fire(h.request({requestId:'rejected-'+(++rejectedId),...patch}));
 await flush();assert.equal(h.published.length,before,'Only the observed provider POST path from a same-provider top-level tab is accepted.');
 h.api.onBeforeRequest.fire(h.request({tabId:8}));await flush();assert.equal(h.published.length,before+1,'Request identities are separated by tab.');
 h.advance(600001);h.api.onBeforeRequest.fire(h.request());await flush();assert.equal(h.published.length,before+2,'Expired callback deduplication does not suppress later observations.');
 h.observer.dispose();for(const source of Object.values(h.api))assert.equal(source.listeners.size,0);assert.equal(h.observer.install(),true);h.observer.dispose();
 const unavailable=harness({webRequest:undefined});assert.equal(unavailable.observer.install(),false);
 const partial=harness();partial.api.onCompleted.addListener=()=>{throw Error('API unavailable');};assert.equal(partial.observer.install(),false);assert.equal(partial.api.onBeforeRequest.listeners.size,0,'Failed installation removes already registered listeners.');
 const rejected=harness({publish:async()=>{throw Error('Subscriber unavailable');}});rejected.observer.install();rejected.api.onCompleted.fire(rejected.request());await flush();rejected.observer.dispose();
 const lifecycleEvents=[],life=harness({lifecycle:{prepare:async(tab,provider,event)=>{lifecycleEvents.push(['prepare',tab,provider,event.id]);return {account:'verified'};},complete:async(tab,provider,event,scope)=>{lifecycleEvents.push(['complete',tab,provider,event.id,scope.account]);}}});
 life.observer.install();
 const del=patch=>life.request({url:url.replace('/completion',''),method:'DELETE',...patch});
 life.api.onBeforeRequest.fire(del({requestId:'ok'}));life.api.onCompleted.fire(del({requestId:'ok',statusCode:204}));await flush();assert.deepEqual(lifecycleEvents.map(x=>x[0]),['prepare','complete']);
 life.api.onCompleted.fire(del({requestId:'unmatched'}));life.api.onBeforeRequest.fire(del({requestId:'failed'}));life.api.onCompleted.fire(del({requestId:'failed',statusCode:403}));life.api.onBeforeRequest.fire(del({requestId:'other'}));life.api.onCompleted.fire(del({requestId:'other',url:url.replace('/completion','').replace(chat,org)}));await flush();assert.equal(lifecycleEvents.filter(x=>x[0]==='complete').length,1);
 assert.equal(life.published.length,0,'Deletion is never a content-message hint');life.observer.dispose();
 console.log('PASS: passive request metadata classification, narrow registration, hint-only completion, top-level/provider guards, callback deduplication and listener cleanup');
})().catch(error=>{console.error(error);process.exitCode=1;});
