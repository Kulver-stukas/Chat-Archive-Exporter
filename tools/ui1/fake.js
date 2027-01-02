/* In-memory fixture. No DOM, Chrome, timers or file handles. */
(function(N){
 'use strict';
 N.fake=(provider,epoch)=>{
  const clone=value=>JSON.parse(JSON.stringify(value));
  const pin={provider,epoch,workspace:'sample',account:'sample',root:'test-'+provider};
  const rows=['Field guide','Archive layout','Offline access','Background capture','Project inventory','Source review','Conversation graph','Readable snapshots','Import notes','Data retention','Audio test','Scope and access','Release checklist','Metadata comparison'].flatMap((name,i)=>['chats','files'].map(type=>({
    id:type+i,type,revision:1,name:type==='files'?name+['.png','.md','.pdf'][i%3]:name,
    group:i<6?'groupA':'groupB',rule:i%4,copy:['both','problem','working','pending','unsaved'][Math.min(i,4)]||'unsaved',trash:i===13
  })));
  let revision=1,access='write',prefs={density:false,theme:false},seq=0;
  const listeners=new Set(),jobs=[],seen=new Map();
  function emit(target){
   revision++;
   const event={v:1,event:target+'.changed',scope:{...pin},seq:++seq,payload:{entityId:target,revision,changedFields:['state']}};
   for(const f of listeners)f(event);
  }
  const handlers={},read=(id,fn)=>handlers[id]={kind:'query',run:q=>clone({...fn(q.payload),revision})};
  function write(id,target,fn){
   handlers[id]={kind:'execute',run:q=>{
    const sig=JSON.stringify([id,q.payload,q.expectedRevision]);
    if(!q.idempotencyKey)return {errorCode:'INVALID'};
    if(access!=='write'&&['policy','trash','files','chats','current'].includes(target))return denied;
    const prev=seen.get(q.idempotencyKey);
    if(prev)return prev.sig===sig?prev.data:{errorCode:'KEY_REUSED'};
    if(q.expectedRevision!==revision)return {errorCode:'STALE_REVISION'};
    const result=fn(q.payload);
    if(result?.errorCode)return result;
    const data={revision:revision+1,...result};
    seen.set(q.idempotencyKey,{sig,data});emit(target);return data;
   }};
  }
  const active=()=>jobs.find(j=>!['completed','cancelled'].includes(j.state));
  read('session.snapshot',()=>({access,prefs,jobs,issue:rows.filter(r=>r.copy==='problem'&&!r.trash),cursor:seq}));
  read('jobs.list',()=>({jobs}));
  read('jobs.batchStatus',()=>N.normalize({state:'partial',saved:8,skipped:1,remaining:2}));
  read('chats.list',()=>({items:rows.filter(r=>r.type==='chats'&&!r.trash)}));
  read('files.catalogFiles',()=>({items:rows.filter(r=>r.type==='files'&&!r.trash)}));
  read('trash.trashReview',()=>({items:rows.filter(r=>r.trash)}));
  read('configuration.viewConfig',()=>({sections:[['personal','tone'],['instructions','prompt'],['schedule','every']]}));
  read('current.load',()=>({items:['text','answer'],path:rows[0]}));
  read('vault.accessProbe',()=>({access}));
  read('preferences.read',()=>prefs);
  read('diagnostics.inspect',()=>({count:jobs.length}));
  write('preferences.update','preferences',p=>{for(const k of ['theme','density'])if(typeof p.changes?.[k]==='boolean')prefs[k]=p.changes[k]});
  const selection=p=>p.items?.map(i=>rows.find(r=>r.id===i.id&&r.revision===i.revision));
  const denied={errorCode:'ACCESS_REQUIRED'},invalid={errorCode:'INVALID'};
  for(const [id,domain] of Object.entries({'chats.selected':'chats','files.catalogFetch':'files','jobs.download':'jobs','trash.trashMove':'trash','trash.trashRestore':'trash','policy.setCapture':'policy','current.save':'current'})){
   write(id,domain,p=>{
    const a=id==='current.save'?[rows.find(r=>r.id===p.conversationId&&r.revision===p.revision)]:selection(p);
    if(!a?.length||a.some(x=>!x||x.trash!==(id==='trash.trashRestore')))return invalid;
    if(id==='jobs.download')return {simulated:true};
    if(access!=='write')return denied;
    if(domain==='trash'||domain==='policy'){
     for(const r of a){if(domain==='policy')r.rule=p.capture?(p.projection?0:1):(p.projection?3:2);else r.trash=!r.trash;r.revision++}return {};
    }
    const jobId='q'+(jobs.length+1);
    jobs.push({jobId,state:active()?'queued':'running',done:0,total:a.length,items:a.map(x=>x.id),delay:0});
    return {jobId};
   });
  }
  for(const action of ['pause','resume','cancel'])write('jobs.'+action,'jobs',p=>{
   const j=active();if(!j||j.jobId!==p.jobId)return invalid;
   j.state=action==='cancel'?'cancelled':action==='pause'?'paused':j.delay?'cooldown':'running';
  });
  const transport=N.port(()=>pin,handlers);
  async function execute(q){
   const r=await transport.execute(q);
   if(!r.data?.jobId)return r;
   const {data,...receipt}=r;
   return {...receipt,status:'accepted',jobId:data.jobId};
  }
  return {scope:()=>({...pin}),port:{...transport,execute,subscribe:f=>{listeners.add(f);return ()=>listeners.delete(f)}},
   setAccess:value=>{access=value;emit('vault')},
   tick(){
    const j=active();if(!j||j.state==='paused')return;
    if(access!=='write'){if(j.state!=='waitingAccess'){j.state='waitingAccess';emit('jobs')}return}
    if(j.delay){j.delay--;j.state=j.delay?'cooldown':'running';emit('jobs');return}
    const r=rows.find(r=>r.id===j.items[j.done]);
    if(!r.trash){r.copy='working';r.revision++}else j.failures=(j.failures||0)+1;
    j.done++;j.state=j.done===j.total?'completed':'running';
    if(j.done===3&&j.done<j.total){j.delay=3;j.state='cooldown'}
    emit('jobs');
   }};
 };
})(globalThis.CAEUI1);
