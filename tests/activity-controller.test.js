'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const base=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(base,file),'utf8');
const id='aaaaaaaa-1111-2222-3333-444444444444';
const files=['contracts/capability-catalog.js','contracts/capabilities.js','contracts/provider.js','providers/chatgpt/capabilities.js','providers/claude/capabilities.js','providers/chatgpt/descriptor.js','providers/claude/descriptor.js','providers/registry.js',
  'contracts/background.js','providers/chatgpt/activity-profile.js','providers/claude/activity-profile.js','lib/content-runtime.js','lib/tab-activity.js'];
const denied=()=>assert.fail('Passive profile must not access runtime, DOM or scheduling during registration.');
const passive={};
for(const key of ['chrome','document','window','setTimeout','fetch'])Object.defineProperty(passive,key,{get:denied});
vm.createContext(passive);
for(const file of files.filter(x=>x.endsWith('activity-profile.js')))vm.runInContext(read(file),passive,{filename:file});
assert(Object.isFrozen(passive.CAEProviderActivityProfiles.chatgpt));
assert(Object.isFrozen(passive.CAEProviderActivityProfiles.claude));
assert.equal(passive.CAEProviderActivityProfiles.claude.conversationSignals,false);

function harness(provider='chatgpt',pathname){
  const state={now:100000,role:'assistant',text:'private baseline',stop:false,title:'private title',reject:false};
  const events={},listeners=new Set(),sent=[],timers=new Map();let nextTimer=0;
  const host=provider==='chatgpt'?'chatgpt.com':'claude.ai';
  const location={href:'https://'+host+(pathname||'/'),pathname:pathname||(provider==='chatgpt'?'/c/':'/chat/')+id,search:''};
  location.href='https://'+host+location.pathname;
  const turn={get textContent(){return state.text;},getAttribute:k=>k==='data-message-author-role'?state.role:k==='data-message-id'?'turn-'+state.role:null};
  const area={querySelectorAll:()=>[turn],querySelector:()=>state.stop?{}:null};
  const document={visibilityState:'visible',querySelector:q=>q==='main'?area:state.stop?{}:null,
    querySelectorAll:()=>[{getAttribute:()=>provider==='chatgpt'?'/c/'+id:'/chat/'+id,get textContent(){return state.title;}}],
    addEventListener:(n,f)=>events[n]=f,removeEventListener:(n,f)=>{if(events[n]===f)delete events[n];}};
  const runtime={id:'self',getManifest:()=>({version:'test'}),
    sendMessage:async m=>{sent.push(m);return {ok:true,result:state.reject?{accepted:false,reason:'unbound'}:{accepted:true}};},
    onMessage:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)}};
  const env={document,location,window:{addEventListener:(n,f)=>events[n]=f,removeEventListener:(n,f)=>{if(events[n]===f)delete events[n];}},
    chrome:{runtime},Date:{now:()=>state.now},
    setTimeout:(fn,ms)=>{const n=++nextTimer;timers.set(n,{fn,ms});return n;},clearTimeout:n=>timers.delete(n)};
  vm.createContext(env);for(const file of files)vm.runInContext(read(file),env,{filename:file});
  assert.equal(sent.length,0,'Controller module loading is inert.');assert.equal(listeners.size,0);assert.equal(timers.size,0);
  const install=()=>vm.runInContext(read('sync-watch.js'),env);
  const command=(enabled,type='CAE_ACTIVITY_WATCH',sender='self')=>{for(const f of listeners)f({type,enabled},{id:sender},()=>{});};
  const step=()=>{const entry=[...timers][0];assert(entry,'Expected a scheduled sample.');const [n,t]=entry;timers.delete(n);state.now+=t.ms;t.fn();};
  const hints=entity=>sent.filter(x=>x.type==='CAE_BACKGROUND_HINT'&&(!entity||x.event.entity===entity)).map(x=>x.event);
  return {state,events,sent,timers,env,document,location,runtime,listeners,install,command,step,hints};
}

async function main(){
  const h=harness();h.install();h.install();
  assert.equal(h.sent.length,1);assert.equal(h.sent[0].type,'CAE_ACTIVITY_HELLO');
  assert.equal(h.listeners.size,1);assert.equal(h.timers.size,0,'No sampling before Worker opt-in.');
  h.command(true,'CAE_ACTIVITY_WATCH','foreign');assert.equal(h.timers.size,0);
  h.command(true);assert.equal(h.timers.size,1);assert.equal(h.hints('conversation').at(-1).streaming,false);
  for(let i=0;i<4;i++)h.step();assert.equal(h.hints('conversation').length,1,'Stable baseline is not resent.');
  h.state.role='user';h.state.text='private new prompt';h.step();assert.equal(h.hints('conversation').at(-1).streaming,true);
  h.state.role='assistant';h.state.text='private first chunk';h.step();assert.equal(h.hints('conversation').at(-1).streaming,true);
  h.state.text='private last chunk';h.step();for(let i=0;i<5;i++)h.step();
  assert.equal(h.hints('conversation').at(-1).streaming,false);
  assert.equal(h.hints('conversation').at(-1).id,id);
  assert(h.hints().every(x=>x.schema==='cae.background-event.v1'&&x.evidence==='hint'&&x.action==='activity'));
  assert(!JSON.stringify(h.sent).includes('private'),'No message text or sidebar titles in transport.');
  h.document.visibilityState='hidden';h.state.stop=true;h.events.visibilitychange();assert.equal(h.timers.size,1);
  const workspaceCount=h.hints('workspace').length;
  h.state.stop=false;for(let i=0;i<9&&h.timers.size;i++)h.step();
  assert.equal(h.hints('workspace').length,workspaceCount,'No hidden workspace heartbeat.');
  assert.equal(h.timers.size,0,'Finished hidden tab releases the sampler.');
  h.command(true,'CAE_SYNC_WATCH');assert.equal(h.timers.size,1,'Legacy opt-in alias is preserved only for compatibility.');
  h.command(false);assert.equal(h.timers.size,0);

  const temp=harness();temp.location.search='?temporary-chat=true';temp.install();temp.command(true);
  assert.equal(temp.hints('conversation').length,0,'Temporary chat cannot emit conversation observations.');temp.command(false);

  const c=harness('claude');c.install();c.command(true,'CAE_SYNC_WATCH');assert.equal(c.timers.size,0,'Claude does not inherit the legacy wire.');
  c.command(true);assert.equal(c.hints().at(-1).reason,'visible');assert.equal(c.hints('conversation').length,0);
  c.state.text='private Claude response';for(let i=0;i<4;i++)c.step();
  assert.equal(c.hints().length,1,'No unverified Claude completion heuristic.');
  c.step();assert.equal(c.hints().at(-1).reason,'heartbeat');
  c.state.title='private renamed Claude chat';c.step();assert.equal(c.hints().at(-1).reason,'sidebar');
  c.location.pathname='/';c.step();assert.equal(c.hints().at(-1).reason,'route');
  assert(!JSON.stringify(c.sent).includes('private'));assert(!JSON.stringify(c.sent).includes(id));
  c.state.reject=true;await Promise.resolve();
  const initialHello=c.sent.filter(x=>x.type==='CAE_ACTIVITY_HELLO').length;
  for(let i=0;i<30;i++){c.state.title+='x';c.step();await Promise.resolve();await Promise.resolve();}
  assert(c.sent.filter(x=>x.type==='CAE_ACTIVITY_HELLO').length-initialHello<=3,'Rejected events cannot cause a handshake every 3 seconds.');
  c.command(false);assert.equal(c.timers.size,0);

  const stale=harness();stale.runtime.onMessage.addListener=()=>{throw Error('Extension context invalidated.');};stale.install();
  assert.equal(stale.env.__CAE_WATCH_BOOT_VERSION,undefined);assert.equal(Object.keys(stale.events).length,0);assert.equal(stale.sent.length,0);
  stale.runtime.onMessage.addListener=f=>stale.listeners.add(f);stale.install();
  assert.equal(stale.sent.length,1);assert.equal(stale.listeners.size,1);
  const foreign=harness();foreign.location.href='https://unsupported.invalid/';foreign.install();
  assert.equal(foreign.listeners.size,0);assert.equal(foreign.sent.length,0,'No profile fallback on an unsupported host.');
  console.log('PASS: passive activity profiles, opt-in common lifecycle, normalized hints, ChatGPT settling parity, route/sidebar-only Claude, bounded rebinding, temporary/hidden/stale-context safeguards');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
