'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../providers/chatgpt/http.js'),'utf8');
const A='workspace-1',PATH='/backend-api/example';
const session=()=>Response.json({account:{id:A},accessToken:'private-test-token'});
const abortable=signal=>new Promise((resolve,reject)=>{
  if(signal.aborted){reject(new DOMException('Abort','AbortError'));return;}
  signal.addEventListener('abort',()=>reject(new DOMException('Abort','AbortError')),{once:true});
});
function env(fetcher,cookie=''){
  const calls=[],deadlines=[],sleeps=[];
  let time=10000;
  const box={document:{cookie},location:{origin:'https://chatgpt.com'},URL,AbortController,
    AbortSignal:{timeout(ms){const c=new AbortController();deadlines.push({ms,c});return c.signal;}},
    Date:class extends Date{static now(){return time;}},
    setTimeout(f,ms){sleeps.push({f,ms});return sleeps.length;},clearTimeout(){},
    fetch:async(path,opts)=>{calls.push({path,opts});return fetcher(path,opts,calls.length);}};
  vm.runInNewContext(source,box);
  return {client:box.ChatArchiveChatGPTHttp.createClient({id:'chatgpt',accountInfo:s=>({accountId:s.account.id,observed:true})}),calls,deadlines,sleeps};
}
const code=c=>e=>e.code===c;
async function waitFor(f){for(let i=0;i<100;i++){if(f())return;await new Promise(r=>setImmediate(r));}throw Error('Fixture never reached expected phase');}
(async()=>{
 let caller=new AbortController(),e=env(()=>{throw Error('unexpected fetch');});
 caller.abort();await assert.rejects(e.client.getJSON(PATH,0,{signal:caller.signal}),code('CANCELLED'));assert.equal(e.calls.length,0);
 caller=new AbortController();e=env((p,o)=>abortable(o.signal));
 let q=e.client.getJSON(PATH,0,{signal:caller.signal});await waitFor(()=>e.calls.length===1);
 caller.abort();await assert.rejects(q,code('CANCELLED'));assert.equal(e.calls.length,1);
 caller=new AbortController();e=env((p,o)=>p.includes('/auth/')?session():abortable(o.signal));
 q=e.client.getJSON(PATH,0,{signal:caller.signal});await waitFor(()=>e.calls.length===2);
 assert.deepEqual(e.deadlines.map(x=>x.ms),[20000,45000]);assert.notEqual(e.calls[1].opts.signal,caller.signal);
 e.deadlines[1].c.abort();await assert.rejects(q,code('TIMEOUT'));assert.equal(caller.signal.aborted,false);
 caller=new AbortController();e=env((p,o)=>p.includes('/auth/')?session():{ok:true,headers:new Headers({'content-type':'application/json'}),json:()=>abortable(o.signal)});
 q=e.client.getJSON(PATH,0,{signal:caller.signal});await waitFor(()=>e.calls.length===2);caller.abort();await assert.rejects(q,code('CANCELLED'));
 caller=new AbortController();e=env((p,o)=>p.includes('/auth/')?{ok:true,json:()=>abortable(o.signal)}:session());
 q=e.client.getJSON(PATH,0,{signal:caller.signal});await waitFor(()=>e.calls.length===1);e.deadlines[0].c.abort();await assert.rejects(q,code('SESSION_TIMEOUT'));
 caller=new AbortController();e=env(p=>p.includes('/auth/')?session():new Response('',{status:503,headers:{'retry-after':'1'}}));
 q=e.client.getJSON(PATH,0,{signal:caller.signal});await waitFor(()=>e.sleeps.length===1);caller.abort();await assert.rejects(q,code('CANCELLED'));assert.equal(e.calls.length,2);
 caller=new AbortController();e=env(p=>p.includes('/auth/')?session():Response.json({ok:true}));
 await e.client.getJSON(PATH);q=e.client.getJSON(PATH,0,{signal:caller.signal,background:true});await waitFor(()=>e.sleeps.length===1);caller.abort();await assert.rejects(q,code('CANCELLED'));assert.equal(e.calls.length,2);
 e=env(p=>p.includes('/auth/')?session():Response.json({ok:true}),'oai-did=%ZZ');
 assert.equal((await e.client.getJSON(PATH,0,{expectedAccountId:A})).ok,true);
 assert.equal(e.calls[1].opts.headers.Authorization,'Bearer private-test-token');assert(!('oai-device-id' in e.calls[1].opts.headers));
 await assert.rejects(e.client.getJSON(PATH,0,{expectedAccountId:'other'}),code('WORKSPACE_CHANGED'));assert.equal(e.calls.filter(x=>x.path===PATH).length,1);
 console.log('PASS: caller cancellation before network, session, headers, body, throttle and retry; independent deadlines and malformed optional cookie');
})().catch(e=>{console.error(e);process.exitCode=1;});
