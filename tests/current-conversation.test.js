'use strict';
const assert=require('node:assert/strict');
const C=require('../lib/current-conversation.js');
function fixture(){
 let now=100000,sequence=0,visible=true,scope={providerId:'claude',tabId:7,accountId:'workspace',conversationId:'chat',epoch:1};
 const timers=new Map(),calls=[],paint=[],errors=[],busy=[],sent=[],listeners=new Set();
 const runtime={id:'extension',sendMessage:m=>{sent.push(m);return Promise.resolve({ok:true});},onMessage:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)}};
 const current=C.create({context:()=>visible?{...scope}:null,read:b=>new Promise((resolve,reject)=>calls.push({b,resolve,reject})),
  apply:(r,b)=>paint.push({r,b}),onError:e=>errors.push(e),onBusy:b=>busy.push(b),runtime,subscriberId:'fixture-current',
  now:()=>now,schedule:(fn,ms)=>{const id=++sequence;timers.set(id,{fn,at:now+ms});return id;},cancel:id=>timers.delete(id)});
 async function advance(ms){now+=ms;for(const [id,t] of [...timers])if(t.at<=now){timers.delete(id);t.fn();}await Promise.resolve();await Promise.resolve();}
 const event=(fields={})=>({type:'CAE_CURRENT_ACTIVITY',providerId:'claude',tabId:7,event:{entity:'conversation',action:'activity',evidence:'hint',id:'chat',reason:'request_completed',...fields}});
 return {current,calls,paint,errors,busy,sent,timers,listeners,event,advance,now:()=>now,visible:v=>visible=v,
  scope:patch=>Object.assign(scope,patch),dispatch:(message,sender={id:'extension'})=>{for(const f of listeners)f(message,sender);}};
}
(async()=>{
 const x=fixture();x.current.schedule();
 assert.equal(x.sent.length,1);assert.equal(x.sent[0].type,'CAE_CURRENT_WATCH');assert.equal(x.sent[0].enabled,true);
 assert(!x.sent.some(m=>m.type.includes('SYNC')||m.type.includes('BACKGROUND')),'Current never starts monitoring');
 await x.advance(15000);assert.equal(x.calls.length,1,'idle Current reads without monitoring/Vault');
 x.calls[0].resolve({id:'chat',current:{status:'pending'},messages:[{id:'q',content:'Question'}]});await x.advance(0);
 assert.equal(x.paint.length,1);await x.advance(2999);assert.equal(x.calls.length,1);await x.advance(1);assert.equal(x.calls.length,2,'pending response uses fast read cadence');
 x.dispatch(x.event({reason:'request_started',streaming:true}));x.dispatch(x.event());
 assert.equal(x.calls.length,2,'in-flight signals coalesce');
 x.calls[1].resolve({id:'chat',current:{status:'complete'}});await x.advance(0);await x.advance(1000);assert.equal(x.calls.length,3,'completion during a read produces one follow-up');
 x.scope({accountId:'another'});x.calls[2].resolve({id:'chat',current:{status:'complete'}});await x.advance(0);assert.equal(x.paint.length,2,'account switch rejects a late response');
 const before=x.calls.length;x.visible(false);x.current.schedule(0);await x.advance(60000);assert.equal(x.calls.length,before,'hidden Current has no periodic reads');
 assert.equal(x.sent.at(-1).enabled,false,'hidden Current releases observer lease');
 x.current.dispose();assert.equal(x.listeners.size,0);assert.equal(x.timers.size,0);

 const y=fixture();y.current.schedule();y.dispatch(y.event(),{id:'other-extension'});await y.advance(300);assert.equal(y.calls.length,0);
 y.dispatch({...y.event(),tabId:9});y.dispatch({...y.event(),providerId:'chatgpt'});y.dispatch(y.event({id:'other-chat'}));y.dispatch(y.event({entity:'workspace',id:'workspace',reason:'heartbeat'}));
 await y.advance(1000);assert.equal(y.calls.length,0,'other tab/provider/chat and heartbeats cannot trigger reads');
 y.dispatch(y.event({reason:'request_started',streaming:true}));await y.advance(300);assert.equal(y.calls.length,1);
 y.calls[0].reject(Object.assign(Error('rate limited'),{httpStatus:429,retryAfterMs:360000}));await y.advance(0);
 y.dispatch(y.event());await y.advance(30000);assert.equal(y.calls.length,1,'events respect provider cooldown');assert.equal(y.errors.length,1);
 assert(y.sent.filter(m=>m.enabled).length>=2,'observation lease renews during read backoff');
 y.visible(false);y.current.stop();y.visible(true);y.current.schedule(0);await y.advance(0);assert.equal(y.calls.length,1,'hide/show does not reset rate-limit cooldown');
 await y.advance(330000);assert.equal(y.calls.length,2,'server retry deadline resumes Current');
 y.current.stop();y.calls[1].resolve({id:'chat'});await y.advance(0);assert.equal(y.paint.length,0,'export/pause epoch rejects late data');y.current.dispose();

 const z=fixture();z.current.schedule(0);await z.advance(0);assert.equal(z.calls.length,1);
 z.visible(false);z.current.stop();z.visible(true);z.current.schedule(0);assert.equal(z.calls.length,1,'paused in-flight read cannot overlap a new one');
 z.calls[0].resolve({id:'chat'});await z.advance(0);assert.equal(z.paint.length,0);await z.advance(15000);assert.equal(z.calls.length,2);z.current.dispose();
 assert(C.regresses({id:'chat',messages:[{id:'q',content:'Q'},{id:'a',content:'A'}]}, {id:'chat',current:{status:'pending'},messages:[{id:'q',content:'Q'}]}));
 assert(!C.regresses({id:'chat',messages:[{id:'q',content:'Q'}]}, {id:'chat',current:{status:'pending'},messages:[{id:'edited',content:'Changed'}]}));
 assert(C.regresses({id:'chat',messages:[{id:'a',role:'assistant',textContent:'The complete answer'}]}, {id:'chat',current:{status:'streaming'},messages:[{id:'a',role:'assistant',textContent:'The complete'}]}),'older text prefix cannot erase an already observed response');
 assert(!C.regresses({id:'chat',messages:[{id:'a',role:'assistant',content:'First response'}]}, {id:'chat',current:{status:'streaming'},messages:[{id:'a',role:'assistant',content:'Changed response'}]}),'distinct edits do not get treated as a truncated prefix');
 const stalled=fixture(),snapshot={id:'chat',current:{status:'pending'},messages:[{id:'q',content:'Unchanged prompt'}]};
 stalled.current.schedule(0);await stalled.advance(0);stalled.calls[0].resolve(snapshot);await stalled.advance(0);
 await stalled.advance(C.POLICY.activeWindowMs+1);assert.equal(stalled.calls.length,2);stalled.calls[1].resolve(snapshot);await stalled.advance(0);
 await stalled.advance(3000);assert.equal(stalled.calls.length,2,'unchanged pending response stops fast polling after bounded window');
 await stalled.advance(12000);assert.equal(stalled.calls.length,3);stalled.current.dispose();
 console.log('PASS: shared Current scheduling, event/lease isolation, stale guards and retry cadence');
})().catch(e=>{console.error(e);process.exitCode=1;});
