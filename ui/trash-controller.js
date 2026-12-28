/* One local Trash controller for every provider and surface.
 * Read-only disk projection; mutation always uses the common worker queue.
 * The shell supplies verified identity, physical binding and maintenance policy. */
(function(root){'use strict';
 const I=root.CAELocalTrashIndex,MAX=200,QUEUE='cae.trash-jobs.v1';
 function attach({provider,legacyProvider,writer,profile,surface,binding,canWrite=()=>true,beforeMutation=async()=>{},command,notice=()=>{},status=()=>{},fail=e=>status(e.message),onChange=()=>{},onJobsChanged=()=>{}}){
  const $=id=>document.getElementById(id),txt=(id,t)=>{if($(id))$(id).textContent=t;},view=()=>document.body.dataset.uiView==='trash',full=()=>surface!=='popup',scope=binding;
  let generation=0,lastAt=0,reading=null,queued=false,busy=false,review=null,selected=new Set(),expanded=new Set(),seenKey=null,seenMarkers=new Set(),jobs=[],known=false,jobSerial=0;const renderedJobs=new Map();
  const scopeSame=(a,b)=>!!a&&!!b&&a.account===b.account&&a.context===b.context&&a.tabId===b.tabId;
  const current=b=>{const c=scope();return scopeSame(b,c)&&b.dir===c.dir&&c.permission==='granted';};
  const pending=(kind,id)=>!!review&&jobs.some(j=>j.active&&j.provider===provider&&j.accountId===review.binding.account&&j.prefix===review.prefix&&j.epoch===review.epoch&&j.pendingItems?.some(x=>x.kind===kind&&x.id===id));
  const rows=()=>review?.items||[],selectableRows=()=>rows().filter(x=>!x.action_unavailable&&!pending(x.kind,x.id)),validReview=()=>!!review&&current(review.binding)&&!!review.prefix;
  const snapshot=()=>({jobs,known});
  function marker(n){const b=$('openTrash');if(!b)return;b.classList.toggle('has-new',n>0);$('trashNewMark')?.classList.toggle('hidden',!n);b.title=n?'Trash · '+n+' new item(s)':'Trash';b.setAttribute('aria-label',b.title);}
  function line(message){txt('trashListStatus',message);notice(message);}
  function controls(){
   const list=selectableRows(),allowed=new Set(list.map(I.token));selected=new Set([...selected].filter(x=>allowed.has(x)));const n=selected.size,enabled=validReview()&&!busy&&!reading&&full()&&canWrite(review.binding);
   const all=$('trashSelectAll');if(all){all.checked=list.length>0&&n===list.length;all.indeterminate=n>0&&n<list.length;all.disabled=!enabled||!list.length||list.length>MAX;}
   txt('trashSelectedCount',n+' selected'+(n>MAX?' (max '+MAX+')':''));
   if($('restoreTrashSelected'))$('restoreTrashSelected').disabled=!enabled||!n||n>MAX||list.some(x=>selected.has(I.token(x))&&x.purge_pending);
   if($('deleteTrashSelected'))$('deleteTrashSelected').disabled=!enabled||!n||n>MAX||!$('trashConfirm');
   if($('reloadTrash'))$('reloadTrash').disabled=busy||!!reading||scope()?.permission!=='granted';
   for(const node of $('trashList')?.querySelectorAll('input[type=checkbox]')||[]){node.disabled=!enabled||!allowed.has(node.value);node.checked=selected.has(node.value);}for(const node of document.querySelectorAll('.move-restored-local'))node.disabled=busy||!!reading||!full()||!scope()?.dir||scope()?.permission!=='granted'||!canWrite(scope())||pending('chat',node.dataset.chatId);
  }
  function renderJobs(){
   const b=review?.binding,r=review,matching=validReview()?jobs.filter(j=>j.provider===provider&&j.accountId===b.account&&j.prefix===r.prefix&&j.epoch===r.epoch):[];
   const recent=root.CAEStatusContract.recentTrashJobs(matching);
   for(const id of ['trashJobs','trashMonitorJobs']){
    const target=$(id);if(!target)continue;const signature=JSON.stringify(recent),prior=renderedJobs.get(id);if(prior&&signature===prior.signature&&(!b&&!prior.binding||scopeSame(b,prior.binding)&&b.dir===prior.binding.dir))continue;
    const expandedJobs=new Set([...target.querySelectorAll('details[data-job-id][open]')].map(n=>n.dataset.jobId));target.replaceChildren();renderedJobs.set(id,{signature,binding:b});
    for(const j of recent){const el=document.createElement('div'),label=document.createElement('p');label.className='hint';label.textContent=root.CAEStatusContract.trashJobText(j);el.append(label);
     if(j.active){const cancel=document.createElement('button');cancel.className='small';cancel.textContent='Cancel remaining';cancel.addEventListener('click',async()=>{if(!current(b))return;try{await command('cancel',b,{jobId:j.id});await refreshJobs();}catch(e){fail(e);}});el.append(cancel);}
     if(j.failed||j.skipped){const details=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('ul');details.dataset.jobId=j.id;details.open=expandedJobs.has(j.id);summary.textContent=[j.failed?j.failed+' item(s) not completed':'',j.skipped?j.skipped+' already restored':''].filter(Boolean).join(' · ');for(const result of (j.results||[]).filter(x=>['failed','skipped'].includes(x.status))){const li=document.createElement('li');li.textContent=(result.kind==='file'?'File: ':'Chat: ')+(result.reason||result.status)+(result.code?' ['+result.code+']':'');body.append(li);}details.append(summary,body);el.append(details);}
     target.append(el);
    }
   }
  }
  async function refreshJobs(){
   const b=scope(),seq=++jobSerial,g=generation;if(!b?.dir){jobs=[];known=false;renderJobs();return snapshot();}
   try{const list=await command('inspect',b);if(g!==generation||seq!==jobSerial||!scopeSame(b,scope()))return snapshot();if(!Array.isArray(list))throw Error('Trash status unavailable.');const next=list.filter(j=>j.provider===provider&&j.accountId===b.account),finished=known&&next.some(j=>!j.active&&!jobs.some(old=>old.id===j.id&&!old.active&&old.status===j.status&&old.done===j.done));jobs=next;known=true;if(finished)Promise.resolve().then(onJobsChanged).catch(()=>{});}catch{if(g===generation&&seq===jobSerial&&scopeSame(b,scope()))known=false;}
   if(g===generation&&seq===jobSerial){renderJobs();onChange();}
   return snapshot();
  }
  function clearList(message='Reconnect the current Vault to read Trash.'){
   review=null;selected.clear();expanded.clear();seenKey=null;seenMarkers.clear();lastAt=0;marker(0);$('trashList')?.replaceChildren();$('restoredLocalList')?.replaceChildren();$('restoredLocalSection')?.classList.add('hidden');line(message);controls();renderJobs();
  }
  function reset(){generation++;jobSerial++;queued=false;jobs=[];known=false;renderedJobs.clear();clearList();}
  function invalidateIfChanged(){if(review&&!current(review.binding)){generation++;clearList();}}
  async function sameEntry(a,b){if(a===b)return true;if(!a||!b||typeof a.isSameEntry!=='function')return false;try{return await a.isSameEntry(b);}catch{return false;}}
  function key(b,r){const suffix=root.ChatArchiveHash.hex(new TextEncoder().encode(r.prefix+'|'+r.ledgerCreatedAt)).slice(0,24);return 'cae.ui.trash-seen.v2.'+(provider===legacyProvider?'':provider+'.')+b.account+'.'+suffix;}
  function renderList(newCount){
   const list=$('trashList');if(!list)return;list.replaceChildren();const r=review;
   if(view()&&full())for(const row of rows()){
    const t=I.token(row),entry=document.createElement('li'),check=document.createElement('input'),details=document.createElement('details'),name=document.createElement('summary'),info=document.createElement('p');
    check.type='checkbox';check.value=t;check.checked=selected.has(t);check.dataset.unavailable=String(!!row.action_unavailable);if(row.action_unavailable)check.title=row.action_unavailable;check.setAttribute('aria-label','Select '+row.title);check.addEventListener('change',()=>{check.checked?selected.add(t):selected.delete(t);controls();});
    name.textContent=(row.kind==='file'?'File · ':'Chat · ')+row.title;name.title=name.textContent;info.className='hint';
    info.textContent=(row.deletion_evidence==='presumed_deleted'?'Presumed deleted':row.deletion_evidence==='provider_flag'?'Provider-confirmed deletion':row.deletion_evidence==='user_confirmed'?'Previously confirmed locally':'Local Trash record')+' · '+new Date(row.deleted_at).toLocaleString()+' · '+row.original_path+(row.purge_pending?' · Interrupted purge; retry Delete selected.':'')+(row.action_unavailable?' · '+row.action_unavailable:'');
    details.open=expanded.has(t);details.addEventListener('toggle',()=>{details.open?expanded.add(t):expanded.delete(t);});details.append(name,info);if(!seenMarkers.has(I.marker(row)))entry.classList.add('trash-new');entry.append(check,details);list.append(entry);
   }
   const restored=review?.restored||[],restoredList=$('restoredLocalList');if(restoredList){restoredList.replaceChildren();$('restoredLocalSection')?.classList.toggle('hidden',!view()||!full()||!restored.length);txt('restoredLocalSummary','Restored local copies ('+restored.length+')');if(view()&&full())for(const row of restored){const li=document.createElement('li'),label=document.createElement('span'),button=document.createElement('button');label.textContent=row.title;button.type='button';button.className='small move-restored-local';button.dataset.chatId=row.id;button.textContent='Move to Trash';button.setAttribute('aria-label','Move restored local copy to Trash: '+row.title);button.addEventListener('click',()=>moveRestored(row.id));li.append(label,document.createTextNode(' '),button);restoredList.append(li);}}
   const chats=rows().filter(x=>x.kind==='chat').length;
   line(chats+' chat(s), '+(rows().length-chats)+' file(s) in Trash.'+(newCount?' '+newCount+' new.':'')+(r?.invalid?' '+r.invalid+' invalid index record(s) excluded.':''));
   controls();
  }
  async function read(force=false){
   const b=scope();if(!b?.dir||b.permission!=='granted'){generation++;queued=false;clearList(root.CAEUIStrings.t(b?.dir?'trash_permission':'trash_unbound'));await refreshJobs();return;}
   if(busy||reading){queued=queued||force||!scopeSame(b,review?.binding)||b.dir!==review?.binding?.dir;return reading||undefined;}
   if(!force&&review&&current(review.binding)&&Date.now()-lastAt<8000){await refreshJobs();return;}
   const g=generation,previous=review;let readTask;readTask=(async()=>{
    if(view())line('Reading the current Vault…');
    try{
     const r=await I.read(writer(),profile,b.dir,b.account);if(g!==generation||!current(b))return;
     if(!r.prefix){clearList('This workspace has no saved chat index.');await refreshJobs();return;}
     const nextKey=key(b,r),same=previous&&seenKey===nextKey&&previous.epoch===r.epoch&&await sameEntry(previous.binding.dir,b.dir);
     const saved=(await chrome.storage.local.get(nextKey))[nextKey];if(g!==generation||!current(b))return;
     if(!same){selected.clear();expanded.clear();}
     review={...r,binding:b};seenKey=nextKey;lastAt=Date.now();
     const available=new Set(r.items.filter(x=>!x.action_unavailable).map(I.token));selected=new Set([...selected].filter(x=>available.has(x)));expanded=new Set([...expanded].filter(x=>available.has(x)));
     seenMarkers=new Set(Array.isArray(saved)?saved:[]);const markers=r.items.map(I.marker),newCount=markers.filter(x=>!seenMarkers.has(x)).length;
     renderList(newCount);
     if(view()&&full()&&document.visibilityState==='visible'){
      // Only an actually rendered full view acknowledges the exact rows read.
      if(newCount||markers.length!==seenMarkers.size)await chrome.storage.local.set({[nextKey]:markers});
      if(g===generation&&current(b)&&view()&&full())marker(0);
     }else marker(newCount);
     await refreshJobs();
    }catch(e){if(g===generation&&current(b)){clearList(e.message||'Trash unavailable.');await refreshJobs();}}
   })();reading=readTask;controls();
   try{await readTask;}finally{if(reading===readTask)reading=null;controls();if(queued&&!busy){queued=false;read(true).catch(fail);}}
  }
  async function ensureBinding(b){
   if(!current(b)||!canWrite(b))throw Error('Reconnect the reviewed Vault and finish maintenance.');
   await beforeMutation(b);
   const remembered=await writer().restoreWorkspaceDirectory(b.account);
   if(!current(b)||!await sameEntry(b.dir,remembered)||!canWrite(b))throw Error('Workspace or Vault changed. Review again.');
  }
  function confirm(items){
   const d=$('trashConfirm');if(!d||d.open)return Promise.resolve(false);const files=items.filter(x=>x.kind==='file').length;
   txt('trashConfirmCount',items.length+' selected item(s): '+(items.length-files)+' conversation(s), '+files+' file(s).');d.returnValue='cancel';
   return new Promise(resolve=>{d.addEventListener('close',()=>resolve(d.returnValue==='delete'),{once:true});d.showModal();d.querySelector('[value=cancel]')?.focus();});
  }
  async function act(purge){
   const r=review,b=r?.binding,items=selectableRows().filter(x=>selected.has(I.token(x)));
   if(busy||reading||!validReview()||!canWrite(b)||!items.length||items.length>MAX||!purge&&items.some(x=>x.purge_pending))return;
   busy=true;controls();
   try{
    if(purge&&!await confirm(items))return;
    if(review!==r||!current(b)||items.some(x=>!selected.has(I.token(x))))throw Error('Trash selection changed; review again.');
    await ensureBinding(b);
    // A new worker review binds the same registered directory and epoch.
    // A long-open UI or Worker restart cannot reuse an expired review token.
    const fresh=await command('review',b);
    const tokens=new Set((fresh?.items||[]).map(I.token));
    if(fresh?.provider!==provider||fresh.accountId!==b.account||fresh.prefix!==r.prefix||fresh.epoch!==r.epoch||!fresh.reviewId||items.some(x=>!tokens.has(I.token(x))))throw Error('Trash selection changed; refresh and review again.');
    await ensureBinding(b);
    if(review!==r||!current(b)||!canWrite(b)||items.length!==selected.size||items.some(x=>!selected.has(I.token(x))))
     throw Error('Trash selection changed; review again.');
    const accepted=await command('submit',b,{requestId:crypto.randomUUID(),prefix:r.prefix,epoch:r.epoch,reviewId:fresh.reviewId,action:purge?'purge':'restore',confirmed:purge,items:items.map(I.evidence)});
    if(!accepted?.id)throw Error('Trash job not accepted.');
    if(current(b)){for(const x of items)selected.delete(I.token(x));status('Trash job accepted: '+items.length+' item(s).');queued=true;await refreshJobs();}
   }catch(e){fail(e);}finally{busy=false;controls();if(queued){queued=false;read(true).catch(fail);}}
  }
  async function moveRestored(id,unlisted=false){
   const b=scope();if(busy||reading||!full()||!b?.dir||b.permission!=='granted'||!canWrite(b)||pending('chat',id))return;
   busy=true;controls();
   try{
    await ensureBinding(b);
    const r=await I.read(writer(),profile,b.dir,b.account),item=(unlisted?r.local?.filter(x=>!x.restored_at):r.restored)?.find(x=>x.id===id);
    if(!item||!current(b))throw Error('Local copy changed; refresh the list.');
    const dialog=$('moveRestoredConfirm');if(!dialog||dialog.open)throw Error('Open the full panel to confirm.');
    txt('moveRestoredTitle',unlisted?'Move unlisted local copy to Trash?':'Move restored copy to Trash?');txt('moveRestoredName',item.title);txt('moveRestoredDescription',unlisted?'The chat was not listed by the provider. This does not establish that the provider deleted it. Only the selected local copy will be moved. No provider data will change.':'Only the local restored copy will be moved. No provider-side deletion. You can restore it again or permanently delete it from Trash.');dialog.returnValue='cancel';
    const confirmed=await new Promise(resolve=>{dialog.addEventListener('close',()=>resolve(dialog.returnValue==='move'),{once:true});dialog.showModal();dialog.querySelector('[value=cancel]')?.focus();});if(!confirmed)return;
    await ensureBinding(b);const fresh=await command(unlisted?'reviewLocal':'reviewRestored',b,unlisted?{id}:undefined),evidence=I.restoredEvidence(item);
    if(fresh?.provider!==provider||fresh.accountId!==b.account||fresh.prefix!==r.prefix||fresh.epoch!==r.epoch||!fresh.reviewId||!(fresh.items||[]).some(x=>JSON.stringify(I.restoredEvidence(x))===JSON.stringify(evidence)))throw Error('Local copy changed; review again.');
    await ensureBinding(b);
    const accepted=await command('submit',b,{requestId:crypto.randomUUID(),prefix:r.prefix,epoch:r.epoch,reviewId:fresh.reviewId,action:unlisted?'move_local':'move_restored',confirmed:true,items:[evidence]});
    if(!accepted?.id)throw Error('Trash job not accepted.');
    if(current(b)){status('Trash job accepted: 1 local copy.');queued=true;await refreshJobs();}
   }catch(e){fail(e);}finally{busy=false;controls();if(queued){queued=false;read(true).catch(fail);}}
  }
  $('trashSelectAll')?.addEventListener('change',()=>{if(!validReview()||busy||reading)return;selected=new Set($('trashSelectAll').checked&&selectableRows().length<=MAX?selectableRows().map(I.token):[]);controls();});
  $('restoreTrashSelected')?.addEventListener('click',()=>act(false).catch(fail));$('deleteTrashSelected')?.addEventListener('click',()=>act(true).catch(fail));$('reloadTrash')?.addEventListener('click',()=>read(true).catch(fail));
  chrome.storage.onChanged?.addListener((changes,area)=>{if(area!=='local')return;if(changes[QUEUE]||changes[root.CAEUIState?.VAULT_CHANGED]||seenKey&&changes[seenKey]&&!(view()&&full()))read(true).catch(fail);});
  if(full())setInterval(()=>{if(document.visibilityState==='visible')read().catch(()=>{});},30000);
  return Object.freeze({read,refreshJobs,reset,invalidateIfChanged,controls,snapshot,act,moveRestored});
 }
 root.CAEUITrashController=Object.freeze({attach});
})(globalThis);
