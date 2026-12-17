'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const id=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0'),org=id(1),user=id(2),chat=id(3);
const account={uuid:user,is_verified:true,display_name:'Fixture',memberships:[{organization:{uuid:org,name:'Workspace'}}]};
let now=Date.parse('2026-12-17T12:00:00Z'),failure=null,calls=[];
const box={URL,AbortSignal,Date:class extends Date{static now(){return now;}},document:{cookie:'lastActiveOrg='+org,title:'Fixture'},location:{origin:'https://claude.ai',pathname:'/chat/'+chat},performance:{getEntriesByType:()=>[]},fetch:async path=>{
 calls.push(path);
 if(failure&&path.includes(failure.path))return new Response('',{status:failure.status,headers:failure.header==null?{}:{'Retry-After':failure.header}});
 if(path.startsWith('/api/account?'))return Response.json(account);
 if(path.includes('chat_conversations_v2'))return Response.json({data:[],has_more:false});
 if(path.includes('projects_v2'))return Response.json({data:[],pagination:{has_more:false}});
 throw Error('Unexpected fixture path');
}};
vm.createContext(box);for(const f of ['normalize','api'])vm.runInContext(fs.readFileSync(__dirname+'/../providers/claude/'+f+'.js','utf8'),box);
(async()=>{
 const api=box.CAEProviderReadApi,scope=await api.status();
 failure={path:'archived=true',status:503,header:new Date(now+180000).toUTCString()};
 await assert.rejects(api.listAll(null,scope.accountId),e=>e.code==='API_COOLDOWN'&&e.httpStatus===503&&e.retryAfterMs===180000);
 // A partial inventory catch must not swallow the HTTP class or continue
 // issuing provider requests (including identity verification).
 let count=calls.length;now+=1000;
 await assert.rejects(api.status(),e=>e.code==='API_COOLDOWN'&&e.httpStatus===503&&e.retryAfterMs===179000);
 assert.equal(calls.length,count);
 now+=179000;failure={path:'/api/account?',status:429,header:'240'};
 await assert.rejects(api.status(),e=>e.httpStatus===429&&e.retryAfterMs===240000&&e.code==='API_COOLDOWN');
 count=calls.length;await assert.rejects(api.status(),e=>e.httpStatus===429);assert.equal(calls.length,count);
 now+=240000;failure={path:'/api/account?',status:500,header:'3000'};
 await assert.rejects(api.status(),e=>e.httpStatus===500&&!e.code);failure=null;assert.equal((await api.status()).accountId,scope.accountId);
 console.log('PASS Claude HTTP 503 date, 429 delta, no further requests during cooldown, partial inventory propagation, ordinary 500 not classified as cooldown.');
})().catch(e=>{console.error(e);process.exitCode=1;});
