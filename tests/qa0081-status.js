// Optional. Run only after a detached interval in readable.html DevTools.
(async()=>{
 if(location.protocol!=='chrome-extension:'||location.pathname!=='/readable.html')throw Error('Open Manage mirrors');
 const safe=(s,list)=>list.includes(s)?s:'other';
 const rows=[];
 for(const r of await ChatArchiveManualStore.mirrors()){
  const {provider,account,targetId}=r;
  const s=await chrome.runtime.sendMessage({type:'CAE_LOCAL_MIRROR',action:'status',provider,account,targetId});
  const entry={provider:safe(provider,['chatgpt','claude']),enabled:s.enabled===true,off:s.state==='off',storedOff:r.state==='off',
   trigger:safe(s.trigger,['manual','alarm','startup','update']),state:safe(s.state,['current','off','checking','WAITING_FOR_ACCESS','LOCAL_EDIT','UNTRACKED_OUTPUT']),
   attemptCount:Number(s.run),interrupted:Number(s.interruptions),completed:Number(s.completed),durationMs:Number(s.duration)};
  rows.push(entry);
 }
 const alarm=!!(await chrome.alarms.get('cae.readable.af88'));
 return JSON.stringify({rows,alarm,consistent:alarm===rows.some(x=>x.enabled)&&rows.every(x=>x.enabled?!x.off:x.off&&x.storedOff)});
})()
