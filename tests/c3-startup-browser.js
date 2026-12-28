// Run only in verify_package.py's disposable Chromium profile. Use actual
// IndexedDB handles and alarms, and race startup against already queued events.
(async()=>{
 const host=globalThis.CAEArchiveJobHost,S=globalThis.ChatArchiveManualStore;
 const check=(ok,msg)=>{if(!ok)throw Error(msg);};
 check(host.workingOnly===true,'Expected working-only job host');
 const names=['cae-background-v1','cae-manual-exports-v1','cae-library-maintenance-v1',
  'cae-library-maintenance-v2','cae-workspace-snapshot-v1','cae-resource-catalog-v1',
  'cae-service-journal-v1','cae-trash-jobs-v1','cae-background-v2','cae-provider-monitor-v1-claude'];
 const id=crypto.randomUUID(),account=crypto.randomUUID(),key='cae.migration-session.v1.'+account;
 const root=await navigator.storage.getDirectory(),dir=await root.getDirectoryHandle(id,{create:true});
 const before={schema:'cae.manual-job.v1',id,account,provider:'chatgpt',status:'queued',
  mode:'migration',destination:'vault',phase:'migration',items:[],migration:{index:1,total:2}};
 const migration={id,account,jobId:id,phase:'preparing'};
 try{
  await S.put(before);await S.bind(id,dir);
  await chrome.storage.local.set({[key]:migration});
  for(const n of names)await chrome.alarms.create(n,{delayInMinutes:30});
  const starting=host.startup();
  await Promise.all([...names.map(n=>host.alarm(n)),host.resume(),host.alarm(ChatArchiveManualJobs.ALARM)]);
  const results=await starting;
  check(results.every(r=>r.status==='fulfilled'),'Startup service failed');
  check(!await ChatArchiveManualJobs.hasActive(),'Earlier queue became runnable');
  check((await ChatArchiveManualJobs.parkedSummary(account,'chatgpt')).manual===1,'Missing retained job');
  const current=await S.get(id);
  check(JSON.stringify(before)===JSON.stringify(current),'Earlier job changed');
  check(await dir.isSameEntry(await S.directory(id)),'Earlier handle changed');
  const session=(await chrome.storage.local.get(key))[key];
  check(session?.id===id&&session.phase===migration.phase,'Migration changed');
  check(!(await chrome.alarms.getAll()).some(a=>names.includes(a.name)),'Earlier alarm rearmed');
  return 'retained';
 }finally{
  await chrome.storage.local.remove(key);await S.remove(id);
  await root.removeEntry(id,{recursive:true});
  for(const n of names)await chrome.alarms.clear(n);
 }
})
