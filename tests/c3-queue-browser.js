// Disposable extension page only. Exercise the packaged host through UI IPC.
(async()=>{
 const S=ChatArchiveManualStore,U=CAEUIState;
 const check=(condition)=>{if(!condition)throw Error('Queue IPC or Monitor scope regression');};
 const picker=CAEUIWorkingJobs.picker(()=>{},()=>{});
 for(const provider of ['chatgpt','claude']){
   const account=crypto.randomUUID(),a=crypto.randomUUID(),b=crypto.randomUUID();
   const row=id=>({schema:'cae.manual-job.v1',provider,account,id,status:'error',phase:'chats',
    capture_contract:'artifact_observation_v1',items:[{id}],mode:'current',destination:'download',
    counts:{},created_at:new Date().toISOString(),chat_index:0});
   const read=opts=>U.archiveCommand('export','list',{provider,account,...opts});
   try{
     await S.put(row(a));await S.put({...row(b),status:'delivery_uncertain'});
     const first=await read({jobId:a});
     check(first.items.length===2&&first.job.id===a&&first.job.parkedCount===2);
     picker.render(first.job);
     const el=document.querySelector('#manualJobPicker');
     check(el.options.length===2&&!el.hidden&&el.value===a);
     el.value=b;el.dispatchEvent(new Event('change'));
     check(picker.id()===b);
     const next=await read({jobId:picker.id()});picker.render(next.job);
     check(next.job.id===b&&document.querySelector('#discardManual').hidden);
     check(!(await read({account:crypto.randomUUID()})).items.length);
     const discard=(id,acct)=>U.archiveCommand('export','dismiss',{provider,account:acct,jobId:id});
     await discard(a,crypto.randomUUID()).then(()=>check(false),()=>{});
     await discard(b,account).then(()=>check(false),()=>{});
     check((await S.get(a)).status==='error');
     await discard(a,account);
     check((await S.get(a)).status==='cancelled'&&(await S.get(b)).status==='delivery_uncertain');
   }finally{picker.clear();await S.remove(a);await S.remove(b);}
 }
 return true;
})
