'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const event=()=>({callbacks:[],addListener(f){this.callbacks.push(f);},removeListener(f){this.callbacks=this.callbacks.filter(x=>x!==f);}});
const id='aaaaaaaa-1111-4222-8333-444444444444';
async function exercise(provider){
 const calls=[],runtime={id:'fixture-extension',getManifest:()=>require('../manifest.json'),onConnect:event(),onMessage:event()};
 const implementation={getChat:async(item,expected)=>{calls.push(['archive',item.id,expected]);return {id:item.id,messages:[]};},readCurrent:async(item,expected)=>{calls.push(['current',item.id,expected]);return {id:item.id,current:{status:'pending',readOnly:true},messages:[]};}};
 implementation.observeConversation=async(item,expected,options)=>{
   calls.push(['observation',item.id,expected,options.scope,options.purpose]);
   if(options.purpose==='current'){
     const O=box.CAEConversationObservation;
     return O.captureSelected({identity:{providerId:provider,workspaceId:expected,kind:O.KIND,artifactId:item.id,namespace:null},chat:{id:item.id,branchNode:null,messages:[],current:{status:'pending',readOnly:true},completeness:{conversation:false}},sourceIds:[],purpose:'current',activeEvidence:'empty_pending'});
   }
   return {identity:{artifactId:item.id}};
 };
 const origin=provider==='claude'?'https://claude.ai':'https://chatgpt.com',pathname=(provider==='claude'?'/chat/':'/c/')+id;
 const box={chrome:{runtime},location:{href:origin+pathname,origin,pathname},console,setTimeout,clearTimeout,ChatArchiveApi:implementation,CAEProviderReadApi:implementation};
 box.window=box;const context=require('./provider-bootstrap').boot(box);
 const path=provider==='claude'?'lib/provider-read-bridge.js':'content.js';vm.runInContext(fs.readFileSync(__dirname+'/../'+path,'utf8'),context);
 function connect(sender){const replies=[],port={name:'CAE_API',sender:{id:sender},onMessage:event(),onDisconnect:event(),postMessage:m=>replies.push(m)};for(const cb of runtime.onConnect.callbacks)cb(port);return {port,replies};}
 assert.equal(connect('foreign-extension').port.onMessage.callbacks.length,0);
 const {port,replies}=connect(runtime.id);
 await port.onMessage.callbacks[0]({id:1,type:'CAE_GET_CURRENT_CHAT',chat:{id},expectedAccountId:'scoped-account',background:true});
 assert.equal(replies[0].result.current.readOnly,true);assert.deepEqual(calls[0],['observation',id,'scoped-account','selected_path','current']);
 await port.onMessage.callbacks[0]({id:2,type:'CAE_GET_CHAT',chat:{id},expectedAccountId:'scoped-account'});
 assert.equal(replies[1].result.current,undefined);assert.deepEqual(calls[1],['archive',id,'scoped-account']);
 await port.onMessage.callbacks[0]({id:3,type:'CAE_OBSERVE_CONVERSATION',chat:{id},expectedAccountId:'scoped-account',scope:'observed_graph'});assert.equal(replies[2].result.identity.artifactId,id);assert.deepEqual(calls[2],['observation',id,'scoped-account','observed_graph',undefined]);
 implementation.observeConversation=undefined;
 await port.onMessage.callbacks[0]({id:4,type:'CAE_GET_CURRENT_CHAT',chat:{id},expectedAccountId:'scoped-account'});
 assert.match(replies[3].error,/operation unavailable/);assert.equal(calls.length,3,'missing observation never falls back to legacy Current or archive');
 await port.onMessage.callbacks[0]({id:5,type:'CAE_OBSERVE_CONVERSATION',chat:{id},expectedAccountId:'scoped-account'});assert.match(replies[4].error,/operation unavailable/);assert.equal(calls.length,3);
 implementation.getChat=async()=>{throw Object.assign(Error('retry later'),{code:'API_COOLDOWN',httpStatus:503,retryAfterMs:600000});};
 await port.onMessage.callbacks[0]({id:6,type:'CAE_GET_CHAT',chat:{id},expectedAccountId:'scoped-account'});
 assert.equal(replies[5].errorCode,'API_COOLDOWN');assert.equal(replies[5].httpStatus,503);assert.equal(replies[5].retryAfterMs,600000);
}
(async()=>{await exercise('claude');await exercise('chatgpt');console.log('PASS: separate scoped Current/archive RPCs for both providers, foreign-port rejection and no archive fallback');})().catch(e=>{console.error(e);process.exitCode=1;});
