/* Shared Tools presentation, support reports, and browser-local preference.
 * Existing service handlers remain responsible for authority and confirmation. */
(function(root){'use strict';
 const KEY='cae.tools.developerMode.v1', $=id=>document.getElementById(id);
 const safeCode=c=>typeof c==='string'&&/^(?:WORKSPACE_(?:UNVERIFIED|CHANGED)|AUTH_REQUIRED|API_COOLDOWN|SESSION_TIMEOUT|SESSION_INVALID_RESPONSE|NETWORK_ERROR|INVALID_RESPONSE|INCOMPLETE_CONTENT|INCOMPLETE_INVENTORY|TAB_UNAVAILABLE|BRIDGE_UNAVAILABLE|VAULT_BUSY|VAULT_PERMISSION_REQUIRED|HTTP_[1-5][0-9]{2})$/.test(c)?c:null;
 function apply(enabled){document.body.dataset.developerMode=enabled?'on':'off';if($('developerMode'))$('developerMode').checked=enabled;}
 // The same envelope/name/transaction projection for every provider surface.
 function filename(provider,name,at=new Date()){const p=/^[a-z][a-z0-9_-]*$/.test(provider)?provider:'unknown';const n=String(name).replace(/^CAE-/i,'').replace(new RegExp('-'+p+'$'),'').replace(/[^a-zA-Z0-9_-]/g,'-');return 'CAE-'+n+'-'+p+'-'+at.toISOString().replace(/[:.]/g,'-')+'.json';}
 function downloadJSON(provider,name,value,{serialized=false}={}){const body=serialized?value:JSON.stringify(value,null,2)+'\n';const url=URL.createObjectURL(new Blob([body],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=filename(provider,name);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
 async function writerTransactions(V,dir,account,{check=()=>{}}={}){check();let report;if(V.inspectTransactionPage){const start=Date.now();for(let n=0;n<24;n++){check();report=await V.inspectTransactionPage(dir,account,{check});if(!report.progress?.more||report.progress.rosterChanged||Date.now()-start>=20000)break;}}else report=await V.inspectTransactions(dir,account,{check});check();const rows=await V.inspectWriterClaims(dir);check();report.writer_claims=V.writerClaimSummary(rows,account);if(V.writerDiagnostics){try{report.writer_diagnostics=await V.writerDiagnostics(dir,account);}catch{report.writer_diagnostics={status:'unavailable'};}check();}if(V.journalStatus)try{report.service_journal=await V.journalStatus(dir,account);}catch{report.service_journal={status:'unavailable'};}check();report.extension_version=chrome.runtime.getManifest().version;return report;}
 function trashCommitted(changes,provider,account){
  if(!account)return false;
  if(provider==='chatgpt'){const ch=changes['cae.background.v2'],before=ch?.oldValue?.workspaces?.[account]?.trash_revision||0,after=ch?.newValue?.workspaces?.[account]?.trash_revision||0;if(after>before)return true;}
  const change=changes['cae.trash-jobs.v1'];if(!change)return false;
  const rows=v=>(Array.isArray(v?.jobs)?v.jobs:[]).filter(j=>(j.provider||'chatgpt')===provider&&(j.account??j.accountId)===account);
  const success=j=>Array.isArray(j.results)?j.results.filter(r=>['saved','deleted','recovered'].includes(r.status)).length:Number(j.saved)||0;
  const before=new Map(rows(change.oldValue).map(j=>[j.id,success(j)]));
  return rows(change.newValue).some(j=>success(j)>(before.get(j.id)||0));
 }
 function diagnosticDeadline(read,ms=30000){
  let timer;return Promise.race([Promise.resolve().then(read),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('Diagnostic read timed out.'),{code:'TIMEOUT'})),ms);})]).finally(()=>clearTimeout(timer));
 }
 async function archiveJobDiagnostics({binding,check=()=>{},send=message=>chrome.runtime.sendMessage(message),download=downloadJSON}){
  const {provider,account,tabId}=binding||{};
  if(!provider||!account||!Number.isInteger(tabId))throw Error('Verify the current Workspace first.');
  check();const reply=await diagnosticDeadline(()=>send({type:'CAE_ARCHIVE_JOB',kind:'diagnostics',action:'inspect',options:{provider,account,tabId}}));check();
  const report=reply?.result;if(!reply?.ok||report?.schema!=='cae.archive-job-diagnostics.v1'||report.provider!==provider||report.account_id!==account)throw Error('Manual job diagnostics unavailable.');
  download(provider,'manual-job-diagnostics',report);return report;
 }
 function bindArchiveJobDiagnostics(button,{binding,check,fail,status=()=>{},download}){
  if(!button)return;let busy=false;button.addEventListener('click',async()=>{if(busy)return;busy=true;button.disabled=true;try{
   const b=binding();await archiveJobDiagnostics({binding:b,check:()=>check(b),download});status('Archive job diagnostics download started.');
  }catch(e){fail(e);}finally{busy=false;button.disabled=false;}});
 }
 function attachHistory({descriptor,context,status}){
  const host=$('manualActivity');if(!host||typeof document.createElement!=='function')return null;
  const provider=descriptor.id,box=document.createElement('details'),heading=document.createElement('summary'),line=document.createElement('p'),actions=document.createElement('div'),refresh=document.createElement('button'),download=document.createElement('button'),rows=document.createElement('pre');
  box.id='commonActivityHistory';heading.textContent='Activity history (common summary)';line.className='hint';actions.className='actions';refresh.className=download.className='small';refresh.type=download.type='button';refresh.textContent='Refresh activity history';download.textContent='Download activity history';rows.className='log';rows.id='commonActivityRows';actions.append(refresh,download);box.append(heading,line,actions,rows);host.append(box);
  let bound=null,report=null,serial=0,busy=false;
  const binding=()=>{const c=context();return c.verified&&Number.isInteger(c.tabId)&&c.accountId?{provider,account:c.accountId,tabId:c.tabId,context_epoch:c.epoch}:null;};
  const equal=(a,b)=>(!a&&!b)||a&&b&&a.account===b.account&&a.tabId===b.tabId&&a.context_epoch===b.context_epoch;
  function sync(){const b=binding();if(!equal(b,bound)){bound=b;serial++;busy=false;report=null;rows.textContent='';line.textContent=b?'Open or refresh to read recorded activity.':'Verify workspace to read history.';}refresh.disabled=!b||busy;download.disabled=!b||busy;}
  async function read(save=false){sync();const b=bound;if(!b||busy)return;const n=++serial;busy=true;refresh.disabled=download.disabled=true;line.textContent='Reading recorded activity…';
   try{const reply=await diagnosticDeadline(()=>chrome.runtime.sendMessage({type:'CAE_ACTIVITY_HISTORY',options:b}));if(n!==serial||!equal(b,binding()))return;const r=reply?.result;if(!reply?.ok||r?.schema!=='cae.archive-activity.v1'||r.provider!==provider||r.account_id!==b.account||r.context_epoch!==b.context_epoch||!Array.isArray(r.events))throw Error('Activity history unavailable.');
    report=r;const state=Object.entries(r.current||{}).map(([k,x])=>k+': '+(!x.known?'unknown':(x.status||'idle')+(x.requires_action?' (attention required)':x.waiting?' (automatic retry)':'')));
    const sources=Object.entries(r.source_coverage||{}).map(([k,x])=>k+': '+x.status+' · '+x.origin+' · '+x.coverage+(x.code?' · '+x.code:''));
    rows.textContent=[...state,'',...sources,'',...r.events.slice().reverse().map(e=>[e.at,e.subsystem,e.operation,e.status,e.code,e.partial_saved?'partial saved':null].filter(Boolean).join(' · '))].join('\n');
    line.textContent=r.events.length+' retained events · '+(r.source_errors?.length?'partial read: '+r.source_errors.join(', '):'sources read')+'. Common summary only; see native diagnostics for details.';
    if(save){const {context_epoch,...packet}=report;downloadJSON(provider,'activity-history',packet);status('Activity history download started.');}
   }catch(e){if(n===serial&&equal(b,binding())){report=null;rows.textContent='';line.textContent=e?.code==='TIMEOUT'?'Activity history timed out. Refresh to retry.':'Activity history unavailable. Reconnect and retry.';}}
   finally{if(n===serial){busy=false;sync();}}
  }
  box.addEventListener('toggle',()=>{if(box.open)read();});refresh.addEventListener('click',()=>read());download.addEventListener('click',()=>read(true));
  chrome.storage.onChanged?.addListener((changes,area)=>{sync();if(area==='local'&&bound&&Object.hasOwn(changes,'cae.archive-activity.v1.'+JSON.stringify([provider,bound.account]))&&report&&!busy)line.textContent='New activity recorded. Refresh to update history.';});
  line.textContent='Verify workspace to read history.';sync();return {sync};
 }
 // A browser download receipt is evidence of admission/delivery, not of
 // inspecting the destination file. Never repeat an uncertain submission.
 async function downloadBlob(blob,name,{api=chrome.downloads}={}){
  const url=URL.createObjectURL(blob);let release=false;
  try{
   if(typeof api?.download!=='function'){
    const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);release=true;return {id:null,state:'unobservable'};
   }
   const id=await api.download({url,filename:name,saveAs:false,conflictAction:'uniquify'});
   let row=null;if(Number.isInteger(id)&&typeof api.search==='function')try{row=(await diagnosticDeadline(()=>api.search({id}),3000))?.find(r=>r.id===id)||null;}catch{}
   const state=root.CAEConversationPackage.downloadObservation(row);
   setTimeout(()=>URL.revokeObjectURL(url),['complete','interrupted'].includes(state)?1000:300000);release=true;
   return {id:Number.isInteger(id)?id:null,state};
  }finally{if(!release)URL.revokeObjectURL(url);}
 }
 function downloadStatus(r,label='Export'){
  const suffix=Number.isInteger(r.id)?' (Chrome download #'+r.id+')':'';
  return label+': '+({complete:'download completed',interrupted:'download interrupted',in_progress:'download accepted; in progress',unobservable:'download requested; completion unverified'}[r.state]||'delivery unverified')+suffix+'.';
 }
 root.CAEUIDiagnosticExport=Object.freeze({filename,downloadJSON,downloadBlob,downloadStatus,writerTransactions,trashCommitted,diagnosticDeadline,archiveJobDiagnostics,bindArchiveJobDiagnostics});

 const workingViews=new WeakMap();
 function attachWorkingVault(provider,context,selectedChats,onReady=()=>{}){
  const parent=$('toolsDiagnostics'),store=root.ChatArchiveManualStore;
  const anchor=$('vaultSettings')||parent;
  if(!anchor||!store||typeof root.showDirectoryPicker!=='function')return;
  if(workingViews.has(anchor))return workingViews.get(anchor);
  const access=root.CAEVaultAccess.workingAccess(store,provider);
  const box=document.createElement('section');
  const add=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;box.append(el);return el;};
  add('h3','Archive diagnostics and recovery');
  const buttons=[],line=add('p','No v3 folder selected.');
  line.setAttribute('role','status');line.style.overflowWrap='anywhere';
  let binding=null,snapshot=null,busy=false;
  const choices=add('select','');choices.setAttribute('aria-label','Saved message or available file');choices.style.maxWidth='100%';
  const filePanels=new Map();
  let fileReview=null;
  function resetFiles(){
   fileReview=null;
   for(const view of filePanels.values()){view.replaceChildren();view.hidden=true;}
  }
  function filePanel(section){
   const view=document.createElement('fieldset');view.hidden=true;
   view.style.maxHeight='18rem';view.style.overflow='auto';view.style.minWidth='0';
   filePanels.set(section,view);return view;
  }
  function showFiles(section,groups,current){
   resetFiles();
   const view=filePanels.get(section),items=[];
   const legend=document.createElement('legend');legend.textContent='Choose originals · up to 10 files / 64 MiB';
   view.append(legend);view.hidden=false;
   for(const [n,g] of groups.entries()){
    const name=document.createElement('p');
    name.textContent=(n+1)+'. '+(g.title||'Saved path')+' · '+(g.reason||g.files.length+' eligible')+
     (g.omitted?' · '+g.omitted+' filtered':'');
    view.append(name);
    for(const file of g.files){
     const row=document.createElement('label'),box=document.createElement('input'),text=document.createElement('span');
     row.style.display='block';row.style.overflowWrap='anywhere';
     box.type='checkbox';box.checked=false;box.dataset.originalChoice='true';
     text.textContent=' Message '+file.message+' · '+file.name+' · '+file.size+' B';
     row.append(box,text);view.append(row);items.push({box,file,g});
    }
   }
   submit.dataset.uploadSection=section;
   view.append(submit);
   fileReview={section,groups,current,items};
  }
  let catalogReview=null;
  const catalogView=document.createElement('fieldset');
  catalogView.hidden=true;catalogView.style.minWidth='0';
  function clearCatalog(){
   catalogReview=null;catalogView.replaceChildren();catalogView.hidden=true;
  }
  function showCatalog({token,rows,limited,allowed,eligible,excluded}){
   clearCatalog();
   const search=document.createElement('input'),list=document.createElement('div'),summary=document.createElement('p');
   const legend=document.createElement('legend');legend.textContent='Catalog originals · Vault v3';
   search.type='search';search.placeholder='Filter by file or project';search.setAttribute('aria-label',search.placeholder);
   list.style.maxHeight='18rem';list.style.overflow='auto';
   const selected=new Set();
   const more=document.createElement('button');more.type='button';more.textContent='Show more';
   let cursor=0,filtered=rows;
   const describe=()=>{summary.textContent=(limited?'Background list: '+allowed+' chosen':'Background scope: all eligible')+' · '+eligible+' eligible · '+excluded+' excluded. '+selected.size+' selected · '+filtered.length+' matches · filter changes clear selection';};
   function page(){
    const end=Math.min(filtered.length,cursor+60);
    for(;cursor<end;cursor++){
     const x=filtered[cursor],label=document.createElement('label'),box=document.createElement('input'),text=document.createElement('span');
     box.type='checkbox';box.checked=false;box.dataset.catalogChoice='true';
     box.addEventListener('change',()=>{if(box.checked)selected.add(x.key);else selected.delete(x.key);describe();});
     label.style.display='block';label.style.overflowWrap='anywhere';
     const area=[x.library?'Library':'',x.projects?'Sources ('+x.projects+') '+x.project:''].filter(Boolean).join(' + ');
     text.textContent=' '+[x.name,area,x.size===null?'size unknown':x.size+' B',x.origin,x.reason,limited&&x.background?'on background list':'',x.excluded?'excluded':''].filter(Boolean).join(' · ');
     label.append(box,text);list.append(label);
    }
    more.hidden=cursor>=filtered.length;describe();
   }
   more.addEventListener('click',page);
   search.addEventListener('input',()=>{
    const q=search.value.trim().toLowerCase();
    filtered=rows.filter(x=>(x.name+' '+x.project).toLowerCase().includes(q));
    selected.clear();cursor=0;list.replaceChildren();page();
   });
   catalogView.append(legend,search,summary,list,more);catalogView.hidden=false;
   catalogReview={token,selected,rows};page();
  }
  const localList=document.createElement('fieldset'),configView=document.createElement('div');
  localList.hidden=configView.hidden=true;
  let selection=null;
  function clearLocal(){
   selection=null;localList.replaceChildren();localList.hidden=true;
  }
  function clearConfig(){
   configView.replaceChildren();configView.hidden=true;
  }
  function showConfig(result){
   clearConfig();
   const close=document.createElement('button');
   close.type='button';close.textContent='Close saved preview';close.addEventListener('click',clearConfig);
   const md=document.createElement('button');
   md.type='button';md.textContent='Download verified Markdown';
   md.addEventListener('click',async()=>{
    if(configView.hidden||!updateAvailability.ready())return;
    const block=text=>text.split(/\r?\n/).map(x=>'    '+x).join('\n');
    const text=['# Partial configuration',block(result.saved),...result.sections.map(s=>block(s.title+'\n\n'+s.body))].join('\n\n');
    try{
     const receipt=await downloadBlob(new Blob([text],{type:'text/markdown;charset=utf-8'}),'cae-v3-configuration.md');
     report(downloadStatus(receipt,'Verified configuration'));
    }catch{report('Could not download the saved configuration.');}
   });
   configView.append(md,close);
   for(const section of result.sections){
    const details=document.createElement('details'),title=document.createElement('summary'),text=document.createElement('pre');
    details.dataset.configSection='true';title.textContent=section.title;text.textContent=section.body;text.className='configuration-text';
    details.append(title,text);configView.append(details);
   }
   configView.hidden=false;
  }
  function showLocal({rows,token}){
   clearLocal();
   const legend=document.createElement('legend'),search=document.createElement('input');
   const list=document.createElement('div'),more=document.createElement('button');
   search.type='search';search.placeholder='Filter by saved name';search.setAttribute('aria-label',search.placeholder);
   more.type='button';more.textContent='Show more';
   const selected=new Set();selection={selected,token,rows};
   let filtered=rows,cursor=0;
   const describe=()=>{legend.textContent=selected.size+' selected · '+filtered.length+' matches · filter clears selection';};
   function page(){
    const end=Math.min(cursor+50,filtered.length);
    for(;cursor<end;cursor++){
     const item=filtered[cursor],box=document.createElement('input'),label=document.createElement('label');
     box.type='checkbox';box.dataset.localChoice=item.trashed?'restore':'move';
     box.addEventListener('change',()=>{if(box.checked)selected.add(item.key);else selected.delete(item.key);describe();});
     const text=document.createElement('span');
     text.textContent=' '+(item.trashed?'Trash':'Saved')+' · '+item.kind+' · '+item.name;
     label.append(box,text);list.append(label);
    }
    more.hidden=cursor>=filtered.length;describe();
   }
   search.addEventListener('input',()=>{
    selected.clear();cursor=0;list.replaceChildren();
    filtered=rows.filter(x=>x.name.toLowerCase().includes(search.value.toLowerCase()));page();
   });
   more.addEventListener('click',page);
   localList.append(legend,search,list,more);localList.hidden=false;page();
  }
  function reset(){clearConfig();clearLocal();clearCatalog();resetFiles();snapshot=null;choices.replaceChildren();choices.hidden=true;}
  reset();
  const same=(a,b)=>a?.verified&&b?.verified&&a.tabId===b.tabId&&a.accountId===b.accountId&&a.epoch===b.epoch;
  // Each command has one owner. The file submit button travels with its review.
  const groups={
   vaultSettings:['initialize','open','reconnect','forget','accessProbe'],
   currentSection:['reviewUploads'],
   allSection:['reviewSelected'],
   librarySection:['saveCatalog','inspectCatalog','catalogFiles','catalogFetch','catalogExclude','catalogInclude','catalogLimit','catalogAll','inspect','versions','append'],
   configurationSection:['liveConfig','viewConfig','savedConfig','configHistory','collection','collectionConfig','changeOutput'],
   manualActivity:['batchStatus'],
   trashSection:['trashReview','trashMove','trashRestore'],
   toolsConnection:['workspaceReview','reviewClaim','clearClaim','inventory','replicaReview']
  };
  const standard=new Set([...Object.values(groups).flat(),'uploads','save','selected']),messages=new Map(),handlers=new Map();
  let owner='vaultSettings';
  function report(value){
   line.textContent=value;
   for(const [section,el] of messages){
    el.hidden=section!==owner||!value;
    el.textContent=el.hidden?'':value;
   }
  }
  const timed=(promise,ms,reason)=>new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error(reason)),ms);
   Promise.resolve(promise).then(resolve,reject).finally(()=>clearTimeout(timer));
  });
  function control(action,label,hint,format=null){
   const key=format? action+':'+format : action;
   const ordinary=action==='selected'||action==='save';
   const button=ordinary?null:add('button',label);
   if(button){button.type='button';button.title=hint;button.className='small wide';button.dataset.workingVault=action;buttons.push(button);}
   const invoke=async(event)=>{
    const section=ordinary?(action==='save'?'currentSection':'allSection'):(event?.currentTarget?.dataset?.uploadSection||button.dataset.uploadSection||'tools');
    const reviewing=action==='reviewUploads'||action==='reviewSelected';
    if(busy)return;
    owner=section;generation++;busy=true;updateAvailability(false);
    const c=context(),temp=[];
    const ask=async(message,perform)=>{
     const result=await root.CAEUIVaultDialog.ask(label,message,()=>{
      if(!same(c,context()))throw Error('Workspace changed. Confirm again.');
      return perform?perform():true;
     });
     if(!result)report('Cancelled.');
     return result;
    };
    const remember=async value=>{
     if(!same(c,context()))throw Error('Workspace changed.');
     await store.workingFolders(provider,c.accountId,value);
    };
    const permit=async dir=>{
     if(await access.permission(dir)==='granted')return;
     const answer=await ask('Allow access to the previously selected folder “'+dir.name+'”?',()=>access.grant(dir));
     if(!answer)throw Error('Access request cancelled.');
    };
    const keep=async h=>{const id=crypto.randomUUID();temp.push(id);await store.bind(id,h);return id;};
    try{
     report(label+'…');
     if(!c.verified)throw Error('Verify the workspace first.');
     if(!standard.has(action)&&document.body.dataset.developerMode!=='on')throw Error('Enable Developer mode.');
     if(action==='accessProbe'){
      const saved=await store.workingFolders(provider,c.accountId);
      if(!saved?.dir||!saved.rootId)throw Error('No saved v3 binding.');
      const live=same(binding?.context,c)?binding.dir:null,dir=live||saved.dir;
      const panel=await access.permission(dir);
      const handle=await keep(dir);if(!same(c,context()))throw Error('Workspace changed.');
      const request=chrome.runtime.sendMessage({type:'CAE_WORKING_VAULT',options:{
       action,provider,account:c.accountId,tabId:c.tabId,handle,rootId:saved.rootId}});
      temp.pop();
      const clear=()=>{void Promise.resolve(store.clearPayload(handle)).catch(()=>{});};
      request.then(clear,clear);
      const response=await timed(request,15000,'Access check timed out.');
      if(!same(c,context()))throw Error('Workspace changed.');
      if(!response?.ok)throw Error('Cannot verify access in this workspace.');
      const {worker,stored,same:match}=response.result;
      report('v3 · '+(live?'bound':'saved only')+' · panel '+panel+' · worker '+worker+' · stored '+stored+' · same entry '+match);
      return;
     }
     if(action==='forget'){
      if(!await ask('Forget the saved v3 and collection folders for this workspace? Files and background subscriptions are retained.'))return;
      await remember(null);binding=null;accessLabel('');reset();report('Folders forgotten. Background subscriptions unchanged.');return;
     }
     if(action==='batchStatus'){
      const reply=await timed(chrome.runtime.sendMessage({type:'CAE_WORKING_BATCH_STATUS',provider,account:c.accountId}),5000,'Status unavailable. Inspect before retry.');
      if(!same(c,context()))throw Error('Workspace changed.');
      report('Last workspace batch · '+JSON.stringify(reply?.progress||{state:'unknown'}));return;
     }
     const fresh=['initialize','open','reconnect'].includes(action);
     if(!fresh&&!same(binding?.context,c))throw Error('Open the v3 folder in Settings first.');
     let dir=binding?.dir,file,placement,saved,destination,checkChoices;
     const changing=action==='trashMove'||action==='trashRestore';
     if(action==='viewConfig'||action==='liveConfig')clearConfig();
     if(action==='trashReview'||fresh)clearLocal();
     if(fresh)clearConfig();
     if(changing){
      const review=selection,keys=review?[...review.selected]:[],move=action==='trashMove';
      if(!keys.length||keys.length>20||review.rows.some(x=>review.selected.has(x.key)&&x.trashed===move))
       throw Error('Select 1–20 saved items to move or 1–20 Trash items to restore.');
      if(!await ask((move?'Move ':'Restore ')+keys.length+' local items in '+dir.name+'? Only local visibility changes. No provider changes or byte deletion.')){report('Cancelled.');return;}
      checkChoices=()=>{
       if(review!==selection||keys.length!==review.selected.size||keys.some(k=>!review.selected.has(k)))
        throw Error('Local selection changed. Review again.');
      };
      placement={token:review.token,keys,confirmed:true,intent:move?'move':'restore'};
     }
     if(action==='changeOutput'){
      await access.verify(c.accountId,binding);
      await remember({dir,rootId:binding.rootId});binding.collection=null;
      report('Next collection will ask for a new folder. Existing files retained.');return;
     }
     if(action==='reconnect'){
      saved=await store.workingFolders(provider,c.accountId);
      if(!saved?.dir||!saved.rootId)throw Error('No saved folder here. Use Open existing v3.');
      dir=saved.dir;await permit(dir);
      const latest=await store.workingFolders(provider,c.accountId);
      if(!same(c,context())||latest?.rootId!==saved.rootId||!await sameDir(dir,latest.dir))
       throw Error('Saved v3 binding changed. Review the folder again.');
     }else if(fresh){
      dir=await root.showDirectoryPicker({mode:'readwrite',id:'cae-working-v3'});
      if(action==='initialize'&&!await ask('Initialize the empty folder “'+dir.name+'” for Vault v3?')){report('Initialization cancelled.');return;}
     }
     if(reviewing||action==='uploads')await root.ChatArchiveExportSelection?.flushCurrentSelections();
     if(reviewing||action==='selected')resetFiles();
     if(action==='reviewSelected')placement={ids:Array.from(selectedChats())};
     if(action==='uploads'){
      const f=fileReview;
      if(!f||section!==f.section)throw Error('Review saved uploads here first.');
      const chosen=f.items.filter(x=>x.box.checked);
      const bytes=chosen.reduce((n,x)=>n+x.file.size,0);
      if(!chosen.length||chosen.length>10||bytes>64*1024*1024)throw Error('Choose 1–10 files up to 64 MiB total.');
      const review=f.groups.map(g=>({chatId:g.chatId,token:g.token,keys:chosen.filter(x=>x.g===g).map(x=>x.file.key)})).filter(x=>x.keys.length);
      if(!await ask('Fetch '+chosen.length+' selected originals ('+bytes+' B) for '+review.length+' saved paths into '+dir.name+'?'))return;
      checkChoices=()=>{
       if(f!==fileReview||f.items.some(x=>x.box.checked!==chosen.includes(x)))throw Error('File selection changed.');
       if(!f.current&&JSON.stringify(Array.from(selectedChats()))!==JSON.stringify(f.groups.map(g=>g.chatId)))
        throw Error('Chat selection changed. Review again.');
      };
      placement={current:f.current,review};
     }
     if(ordinary){
      const single=action==='save',E=root.ChatArchiveExportSelection;
      const ids=single?[c.currentId]:Array.from(selectedChats());
      if(!ids.length||ids.length>30||ids.some(id=>!id))throw Error('Select 1–30 available provider chats.');
      await E.flushCurrentSelections();
      const archive=await Promise.all(ids.map(async id=>(await E.archivePolicy(provider,c.accountId,id)).stamp));
      if(!same(c,context()))throw Error('Workspace changed.');
      if(!single&&!await ask('Save '+ids.length+' complete paths and eligible user uploads to Vault v3 in '+dir.name+'? File choices and exclusions apply to uploads.'))return;
      checkChoices=()=>{
       if(single?context()?.currentId!==c.currentId:!$('outputFolder').checked||JSON.stringify(ids)!==JSON.stringify(Array.from(selectedChats())))
        throw Error('Chat selection or destination changed. Review again.');
      };
      placement=single?{currentId:c.currentId,branchNode:c.branchNode||null,archive}:{ids,archive};
     }
     if(['catalogFetch','catalogExclude','catalogInclude','catalogLimit','catalogAll'].includes(action)){
      const review=catalogReview,keys=review?[...review.selected]:[],fetch=action==='catalogFetch';
      const limit=action==='catalogLimit',all=action==='catalogAll';
      if(!review)throw Error('Review catalog originals first.');
      if(all&&keys.length)throw Error('Clear the selection before resetting the background scope.');
      if(!all&&(!keys.length||keys.length>(fetch?10:10000)))
       throw Error(fetch?'Choose 1–10 files to fetch.':'Choose 1–10,000 files to update the policy.');
      const picked=review.rows.filter(x=>review.selected.has(x.key));
      if((fetch||limit)&&picked.some(x=>x.excluded||x.reason))throw Error('Uncheck excluded or unavailable files.');
      const message=limit?'Limit background originals to these '+keys.length+' files in this workspace? Other files, including new files, stay metadata only. Manual Fetch and chat settings are separate.':
       all?'Reset the background scope to all eligible current and future originals? Exclusions remain. Apply in Settings to enable downloads.':
       fetch?'Recheck the provider inventory and fetch '+keys.length+' selected originals to '+dir.name+'? Up to 64 MiB per batch.':
       (action==='catalogExclude'?'Exclude ':'Allow ')+keys.length+' files across Library and Project Sources in this browser workspace? Existing copies remain. Chat settings are separate.';
      if(!await ask(message))return;
      checkChoices=()=>{
       if(catalogReview!==review||JSON.stringify(keys)!==JSON.stringify([...review.selected]))
        throw Error('File selection changed. Review again.');
      };
      placement={keys,token:review.token,confirmed:true};
     }
     if(action==='saveCatalog'){
      if(!await ask('Scan Library and Project Sources for this workspace and save metadata to '+dir.name+'? Includes file and project names across the workspace, independent of chat selection. No file downloads or monitoring.'))return;
      placement={confirmed:true};
     }
     if(action==='clearClaim'){
      const token=binding.claimToken;delete binding.claimToken;
      if(!token)throw Error('Check v3 writer claims first.');
      if(!await ask('Remove one reviewed empty claim from this installation in '+dir.name+'? Confirm that all writers on every device and profile have stopped. Do not proceed if unsure.'))return;
      placement={token,confirmed:true};
     }
     if(action==='savedConfig')placement={localOnly:true};
     if(action==='savedConfig'&&!await ask('Download the last verified partial configuration from '+dir.name+'? It can contain private instructions.'))return;
     if(action==='liveConfig'&&!await ask('Read current settings and project instructions from this provider and save a partial snapshot to '+dir.name+'?')){report('Cancelled.');return;}
     if(action==='previewRebuild'){
      binding.preview=null;
      binding.source=await root.showDirectoryPicker({mode:'read',id:'cae-v2-source'});
      file=await keep(binding.source);
     }
     if(['policyCompare','policyExport','resetPass'].includes(action)){
      if(!binding.preview)throw Error('Preview the v2 index first.');
      placement={token:binding.preview.token};
      if(action==='resetPass'&&!await ask('Forget local progress? Keep all files in both Vaults.')){line.textContent='Cancelled. No files or progress changed.';return;}
      if(action==='policyCompare'){
       const [picked]=await root.showOpenFilePicker({multiple:false});
       const input=await picked.getFile();
       if(input.size>1024*1024)throw Error('Preview too large.');
       placement.document=JSON.parse(await input.text());
      }
      file=await keep(binding.source);
     }
     if(['defer','reconcile','preserve'].includes(action)){
      const p=binding.preview;
      if(!p||!p.eligible||(action==='defer'&&p.needsRefresh))throw Error('Preview the v2 index first.');
      const cursor=action==='defer'?p.cursor:(p[action]||0);
      if(cursor>=p.eligible)throw Error('Pass finished. Preview again to restart.');
      if(action==='defer'&&!await ask('Defer index item '+(cursor+1)+'? This will not capture or delete it. Use reconciliation to find gaps.'))return;
      placement={token:p.token,cursor};
      if(action==='preserve'){
       const output=await ask('Copy verified missing v2 Markdown to Legacy Archive? The source stays unchanged.',
        ()=>binding.output||root.showDirectoryPicker({mode:'readwrite',id:'cae-legacy-archive'}));
       if(!output)return;
       binding.output=output;
       placement.output=await keep(binding.output);
      }
      file=await keep(binding.source);
     }
     if(action==='rebuild'){
      const p=binding.preview;
      if(!p||p.needsRefresh||p.cursor>=p.eligible)throw Error('Preview an eligible v2 index first.');
      if(!await ask('Read up to 3 indexed conversations from the provider, including past history, into '+dir.name+'? Existing v3 entries will be skipped. No activation or file downloads.'))return;
      file=await keep(binding.source);
      placement={token:p.token,cursor:p.cursor};
     }
     if(action==='saveConfiguration'&&!await ask('Save a partial copy of indexed configuration, including personal and project instructions, to this test v3?'))return;
     if(['collection','collectionConfig'].includes(action)){
      const pick=()=>binding.collection||root.showDirectoryPicker({mode:'readwrite',id:'cae-collection'});
      destination=action==='collectionConfig'?await ask('Include private instructions in '+(binding.collection?.name||'the chosen collection')+'? Existing copies remain.',pick):await pick();
      if(!destination)return;
      if(binding.collection)await permit(destination);
      file=await keep(destination);
     }
     if(action==='readable'){
      if(!snapshot)throw Error('Inspect a saved path first.');
      placement={revision:snapshot.revision,chatId:snapshot.chatId,format:button.dataset.format};
      const destination=await root.showDirectoryPicker({mode:'readwrite',id:'cae-readable-v1'});
      file=await keep(destination);
     }
     if(action==='versions'){
      if(!snapshot)throw Error('Inspect a saved path first.');
      placement={chatId:snapshot.chatId,revision:snapshot.revision};
     }
     if(action==='append'){
      const choice=choices.selectedOptions[0]?.entry;
      if(!choice||!snapshot)throw Error('Inspect the saved conversation and select a message or file.');
      placement={...choice.item,resourceId:choice.id,revision:snapshot.revision,chatId:snapshot.chatId};
     }
     if(action==='restore'||action==='append'&&!placement.resourceId){
      const [selected]=await root.showOpenFilePicker({multiple:false});
      if(action==='restore'){
       if(!await ask('Restore the exact generation from '+selected.name+'? Damaged bytes will be retained.'))return;
       placement={...placement,confirmed:true};
      }
      file=await keep(selected);
     }
     if(['save','restore','inspect'].includes(action))reset();
     if(['collection','collectionConfig','readable'].includes(action)&&binding.source)
      placement={...placement,source:await keep(binding.source)};
     if(!fresh||saved){
      try{await access.verify(c.accountId,saved||binding);}
      catch(e){binding=null;reset();accessLabel('check saved folder',true);throw e;}
     }
     const handle=await keep(dir);
     if(!same(c,context()))throw Error('Workspace changed.');
     checkChoices?.();
     report(label+' · Working…');
     const batch=action==='versions',operationId=crypto.randomUUID();
     const request=chrome.runtime.sendMessage({type:'CAE_WORKING_VAULT',options:{
      provider,account:c.accountId,tabId:c.tabId,action:action==='reconnect'?'open':changing?'trashChange':action==='trashReview'?'workspaceReview':action,handle,file,
      rootId:fresh?saved?.rootId:binding?.rootId,operationId,...placement}});
     let response;
     if(!batch){
      // An expired UI wait cannot cancel a running writer or revoke its handles.
      const owned=temp.splice(0);
      const clear=()=>{void Promise.allSettled(owned.map(async id=>store.clearPayload(id)));};
      request.then(clear,clear);
      const limit=['inspect','open','reconnect','initialize'].includes(action)?60000:180000;
      response=await timed(request,limit,'No final reply for '+label+'. Check Monitor and disk before retrying. The operation may still complete.');
     }
     else{
      // The Worker owns the temporary batch handle until settlement.
      temp.splice(temp.indexOf(handle),1);
      let alive=true,started=Date.now();
      const poll=async()=>{
       try{
        const r=await chrome.runtime.sendMessage({type:'CAE_WORKING_BATCH_STATUS',provider,account:c.accountId});
        if(alive&&same(c,context())&&r?.progress?.operationId===operationId)
         report(label+' · '+Math.floor((Date.now()-started)/1000)+' s · '+JSON.stringify(r.progress));
       }catch{}
      };
      const timer=setInterval(poll,3000);
      try{response=await timed(request,90000,'No final reply yet. Check batch status before retry. The Worker may still be writing.');}
      finally{alive=false;clearInterval(timer);}
     }
     if(!same(c,context())){binding=null;reset();throw Error('Workspace changed. Check the original folder.');}
     if(!response?.ok){if(changing)clearLocal();throw Error(response?.error||'Working Vault unavailable.');}
     const r=response.result;
     if(action==='workspaceReview'||action==='trashReview'){
      if(action==='trashReview')showLocal(r);
      report('Vault v3 · '+r.chats+' saved chats · '+r.files+' current catalog originals · '+r.trashed+' in local Trash');return;
     }
     if(changing){
      clearCatalog();clearLocal();report('Local items '+r.state+' · '+r.count+'. Review again to refresh the list.');return;
     }
     if(action==='viewConfig'){
      showConfig(r);report('Verified partial configuration · '+r.sections.length+' sections · '+r.saved);return;
     }
     if(reviewing){
      showFiles(section,r.groups,action==='reviewUploads');
      report('Choose files below. Current file choices and chat restrictions apply. No originals fetched.');return;
     }
     if(action==='catalogFiles'){
      showCatalog(r);report('Choose files in the v3 list. No files selected by default.');return;
     }
     if(action==='catalogFetch'){
      clearCatalog();
      report('Vault v3 · '+r.state+' · '+r.verified+' verified · '+r.newBlobs+' new blobs · '+r.reused+' reused · '+
       r.existing+' already linked · '+r.remaining+' remaining'+(r.code?' · '+r.code+' · Review again before retry.':''));return;
     }
     if(action==='catalogLimit'||action==='catalogAll'){
      clearCatalog();report('Background scope saved · '+r.state+(r.count?' · '+r.count:'')+'. Enable originals in Settings and confirm the count.');return;
     }
     if(action==='catalogExclude'||action==='catalogInclude'){
      clearCatalog();report('Catalog selection '+r.state+' · '+r.count+'. Review again to see exclusions.');return;
     }
     if(action==='saveCatalog')clearCatalog();
     if(action==='saveCatalog'||action==='inspectCatalog'){
      report(r.state==='missing'?'No saved v3 inventory.':
       'Vault v3 · '+r.state+' · '+r.coverage+' inventory · '+r.records+' records · '+r.folders+' folders · '+
       r.sources+' sources in '+r.projects+' projects · '+r.conflicts+' conflicts · metadata only · '+r.saved);
      return;
     }
     if(action==='reviewClaim'){
      binding.claimToken=r.token;
      report(r.token?'One empty claim from this installation. Verify all writers have stopped before removal.':
       r.count?'Protected claims found. Do not delete.':'No v3 writer claims.');return;
     }
     if(action==='savedConfig'){
      const body=['Partial configuration · '+r.source+' · '+r.saved,...r.sections.map(s=>s.title+'\n'+s.body)].join('\n\n');
      const receipt=await downloadBlob(new Blob([body],{type:'text/plain;charset=utf-8'}),'cae-v3-configuration.txt');
      report(downloadStatus(receipt,'Verified partial configuration · '+r.sections.length+' sections'));return;
     }
     if(action==='uploads')resetFiles();
     if(action==='policyExport'){
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([JSON.stringify(r.document,null,2)],{type:'application/json'}));
      a.download='cae-policy-preview.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      delete r.document;
     }
     if(action==='resetPass'){binding.preview={...binding.preview,cursor:0,preserve:0,reconcile:0,needsRefresh:false};binding.output=null;}
     if(action==='previewRebuild'){binding.preview=r;binding.output=null;}
     if(['reconcile','preserve'].includes(action))binding.preview[action]=r.cursor;
     if(['rebuild','defer'].includes(action))binding.preview.cursor=r.cursor;
     let reminder='';
     if(fresh){
      reset();
      if(saved&&saved.rootId!==r.rootId){binding=null;throw Error('Saved root changed. Reconnect refused.');}
      binding={dir,context:c,rootId:r.rootId,collection:saved?.output||null};
      accessLabel(dir.name+' · connected');
      if(!saved)try{await remember({dir,rootId:r.rootId});}catch{
      binding=null;accessLabel('binding unavailable',false);
      throw Error('Could not remember the verified folder. Open it again before saving.');
     }
     }
     if(destination){
      binding.collection=destination;
      try{await remember({dir,rootId:binding.rootId,output:destination});}catch{reminder=' · Output not remembered.';}
     }
     if(action==='inspect'&&r.state==='verified'){
      snapshot=r;
      const option=(text,entry)=>{const o=new Option(text);o.entry=entry;choices.add(o);};
      for(const x of r.resources)if(x.representation!=='original')option(x.representation+' · '+x.name,x);
      r.items.forEach((item,i)=>option('Local copy · '+(i+1)+' · '+item.role+' · '+item.sourceId.slice(-8),{item}));
      choices.hidden=!choices.length;
     }
     if(r.job){
      const count=action==='uploads'?r.originals+' originals':(r.total||1)+' chat(s)';
      const hint=ordinary?' · Includes eligible user uploads.':'';
      report(dir.name+' · '+count+' · '+r.state+' · Check Monitor for verification.'+hint);
      return r.job;
     }
     if(fresh){report(dir.name+' · connected'+reminder);return;}
     const {items,resources,chatId,rootId,token,policyDigest,...info}=r;
     line.textContent=dir.name+(destination?' → '+destination.name:'')+' · '+JSON.stringify(info)+reminder+
      (items?' · '+items.length+' messages, '+resources.length+' available representations.':'');
    }catch(e){if(action==='rebuild'&&binding?.preview)binding.preview.needsRefresh=true;
     line.textContent=e.name==='AbortError'?'Cancelled.':e.message+(action==='rebuild'?' Preview again before continuing.':'');}
    finally{
     // Never let a stale confirmation dispatch another command from finally.
     // A real tab change is restored by the next verified UI sync.
     busy=false;updateAvailability(false);
     if(pending){pending=false;schedule();}
     void Promise.allSettled(temp.map(async id=>store.clearPayload(id)));
    }
   };
   if(format)button.dataset.format=format;
   if(handlers.has(key))throw Error('Duplicate Working Vault command.');
   handlers.set(key,invoke);button?.addEventListener('click',invoke);
  }
  control('viewConfig','View saved configuration','Read verified v3 sections locally. May contain private instructions.');
  control('workspaceReview','Check saved workspace','Count saved chats, current original placements and local Trash. Does not scan the provider.');
  control('trashReview','Review saved items and Trash','Read the saved v3 workspace. No provider requests.');
  control('trashMove','Move selected to local Trash','Hide selected items locally without deleting their bytes.');
  control('trashRestore','Restore selected locally','Make saved items visible again in this v3 workspace.');
  control('catalogFiles','Review catalog originals','Show files from the saved v3 inventory. Filter by file or project. No original downloads until confirmed.');
  control('catalogFetch','Fetch checked catalog originals','Verify and save up to 10 selected files. Existing verified links are skipped.');
  control('catalogLimit','Limit background to checked files','Save only these eligible files for scheduled downloads. New files remain metadata only.');
  control('catalogAll','Reset background scope to all eligible','Restore existing and future files. Exclusions remain.');
  control('catalogExclude','Exclude checked files','Block catalog transfers for these files and their project aliases.');
  control('catalogInclude','Allow checked files','Remove catalog exclusions without downloading.');
  control('saveCatalog','Save Library and Project Sources inventory to v3','Scan workspace metadata only. No original downloads.');
  control('inspectCatalog','Check saved v3 inventory','Verify the saved inventory without scanning files at the provider.');
  control('accessProbe','Check v3 access','Compare read/write permission in this panel and the worker without requesting access.');
  control('reconnect','Reconnect saved v3','Reuse the last verified workspace folder and its collection destination.');
  control('changeOutput','Change collection folder','Forget the current output. Pick another folder on the next build.');
  control('forget','Forget v3 folders','Remove local shortcuts only. Pause monitoring separately.');
  control('batchStatus','Check batch status','Last resource batch in this workspace. Reinspect the original chat after interruption.');
  control('selected','Save selection to Vault v3','Save complete paths and eligible uploads.');
  control('savedConfig','Download saved configuration','Read verified v3 sections as plain text. May contain private instructions.');
  control('liveConfig','Save live configuration','Read the provider directly. No saved v2 configuration required.');
  control('initialize','Initialize empty folder','Create an isolated v3 marker in a new, empty directory.');
  control('open','Open existing v3','Verify a previously initialized v3 directory without changing the normal Vault.');
  control('save','Save to Vault v3','Save the active path and eligible uploads.');
  control('inspect','Inspect saved path','Verify the saved revision and list message placements and supported files.');
  control('versions','Fetch Frame versions and extracted text','Fetch up to 10 eligible representations, 16 MiB each and 64 MiB total. Mutable outputs require individual selection.');
  control('reviewUploads','Review saved uploads','List eligible originals of the saved current path. No file downloads.');
  control('reviewSelected','Review selected chats’ uploads','List eligible originals from up to 30 selected saved paths.');
  control('uploads','Fetch selected originals','Queue only checked files. Maximum 10 originals, 16 MiB per file and 64 MiB total. Check Monitor for results.');
  control('append','Add selected representation','Fetch a verified file or select a local copy up to 16 MiB. The saved conversation stays unchanged.');
  for(const [format,title] of [['md','Obsidian Markdown'],['html','Offline HTML']]){
   control('readable',title,'Render the inspected revision to a separate folder. Existing edits require review.',format);
  }
  control('saveConfiguration','Copy indexed v2 configuration to v3','Copy verified saved settings, including private instructions. Unchanged content keeps its revision.');
  control('configHistory','Configuration history','Verify up to ten recent v3 configuration revisions and show their save times.');
  control('collectionConfig','Build collection with configuration','Include the latest saved v3 configuration in offline HTML and Markdown. Earlier files remain.');
  control('collection','Build collection','Choose a separate folder for main.html, Markdown, HTML and verified attachments of current saved paths. Older outputs remain.');
  control('previewRebuild','Preview v2 rebuild','Select a separate read-only v2 source. Only indexed chats within current local restrictions are eligible.');
  control('rebuild','Rebuild next batch','Capture up to three selected paths. Repeat preview after interruption. Existing entries stay unchanged.');
  control('policyExport','Export restriction preview','Local JSON includes chat IDs. Keep private. No monitoring credentials or activation.');
  control('policyCompare','Compare restriction preview','Compare inclusion changes for this workspace and root. Never applies the file.');
  control('resetPass','Reset rebuild progress','Forget this local cursor only. No files removed. Normal saves stay on v2.');
  control('defer','Defer next indexed chat','After an error, preview again to locate the first unfinished item. Defer only that item.');
  control('reconcile','Reconcile next batch','Check three eligible indexed v2 files and current v3 records. Matching timestamps do not certify identical contents.');
  control('preserve','Copy missing to Legacy Archive','Separate pass. Choose a separate folder to keep verified missing Markdown copies. Edited files, Trash and attachments stay in v2.');
  control('replicaReview','Check current chat receipts','Read-only check of receipt copies and payload hashes. Never selects a winning replica.');
  control('reviewClaim','Check v3 writer claims','Inspect without modifying files.');
  control('clearClaim','Remove reviewed empty claim','Only for one interrupted writer from this installation. Confirm all writers stopped.');
  control('inventory','Check generations / continue','Verify a bounded batch of generations. Repeat until complete.');
  control('review','Review retention','Read local job pins and dependencies. No deletion or compaction.');
  control('restore','Restore exact generation','Select a backup named with its revision and .csd.json. Only existing matching receipts authorize repair.');
  // One dispatcher and one binding for the whole panel, including Developer Tools.
  // One workspace binding across all sections. No picker or permission
  // request may run on startup, tab activation, focus or page restoration.
  let attempted=null,generation=0,pending=false,timer;
  if(document.body.dataset.vaultGeneration==='3'){
   const retired=new Set(['saveConfiguration','previewRebuild','rebuild','resetPass','defer','reconcile','preserve']);
   for(const b of buttons)if(retired.has(b.dataset.workingVault))b.remove();
  }
  const {sameDir}=access;
  const banner=document.createElement('div'),label=document.createElement('span'),restore=document.createElement('button');
  banner.className='connection-row';banner.hidden=true;
  label.style.overflowWrap='anywhere';label.setAttribute('role','status');
  restore.type='button';restore.className='small required-action';restore.textContent='Reconnect v3';
  restore.dataset.uploadSection='vaultSettings';
  restore.addEventListener('click',handlers.get('reconnect'));
  banner.append(label,restore);
  document.querySelector?.('.panel-head')?.append(banner);
  function accessLabel(value,action=false){
   label.textContent=value?'Vault v3 · '+value:'';
   banner.hidden=!value;banner.style.display=value?'':'none';
   restore.hidden=!action;restore.style.display=action?'':'none';
  }
  accessLabel('');
  function schedule(){
   clearTimeout(timer);
   timer=setTimeout(()=>{
    if(busy){pending=true;return;}
    const c=context();
    if(c?.verified&&document.visibilityState!=='hidden')void readback(c);
   },160);
  }
  async function readback(c){
   const ticket=++generation;
   attempted={...c};
   const valid=()=>ticket===generation&&!busy&&same(c,context());
   const disconnect=(value,retry)=>{
    if(!valid())return;
    owner='vaultSettings';binding=null;reset();accessLabel(value,retry);
    report(value?'Vault v3 · '+value:'Initialize an empty folder or open an existing v3 first.');
    updateAvailability(false);
   };
   try{
    const saved=await access.inspect(c.accountId,binding?.dir);
    if(!valid())return;
    if(!saved.dir||!saved.rootId){if(binding||!banner.hidden)disconnect('',false);return;}
    const {dir,rootId}=saved;
    if(binding&&(binding.rootId!==rootId||!await sameDir(dir,binding.dir))){
     disconnect('binding changed',true);return;
    }
    if(!valid())return;
    const permission=saved.permission.state;
    if(permission!=='granted'){disconnect(dir.name+' · '+permission,true);return;}
    const handle=crypto.randomUUID();
    await store.bind(handle,dir);
    const clear=async()=>{try{await store.clearPayload(handle);}catch{}};
    let request;
    try{
     if(!valid())return;
     request=Promise.resolve(chrome.runtime.sendMessage({type:'CAE_WORKING_VAULT',options:{
      provider,account:c.accountId,tabId:c.tabId,action:'open',passive:true,handle,rootId}}));
    }finally{if(request)request.then(clear,clear);else await clear();}
    const reply=await timed(request,8000,'Access check timed out.');
    if(!valid())return;
    if(!reply?.ok||reply.result?.rootId!==rootId){
     disconnect(reply?.code==='VAULT_PERMISSION_REQUIRED'?'permission required':'check saved folder',true);return;
    }
    const latest=await store.workingFolders(provider,c.accountId);
    if(latest?.rootId!==rootId||!await sameDir(dir,latest.dir)){disconnect('binding changed',true);return;}
    const unchanged=binding&&same(binding.context,c)&&binding.rootId===rootId&&await sameDir(dir,binding.dir);
    if(!valid())return;
    if(!unchanged){
     reset();binding={dir,rootId,context:{...c},collection:latest.output||null};
     owner='vaultSettings';report(dir.name+' · connected');
    }
    accessLabel(dir.name+' · connected');updateAvailability(false);
   }catch{disconnect('access check failed',true);}
  }
  root.addEventListener?.('focus',schedule);
  root.addEventListener?.('pageshow',schedule);
  document.addEventListener?.('visibilitychange',()=>{if(document.visibilityState==='visible')schedule();});
  // This preference belongs to the open panel, including provider reloads.
  const keep=$('keepPanelOpen');
  if(document.body.dataset.surface==='panel'&&keep?.addEventListener){
   const key='cae.panel.keepOpen';
   try{if(root.sessionStorage.getItem(key)==='yes')keep.checked=true;}catch{}
   keep.addEventListener('change',()=>{try{root.sessionStorage.setItem(key,keep.checked?'yes':'no');}catch{}});
  }
  const submit=buttons.find(b=>b.dataset.workingVault==='uploads');
  submit.dataset.v3Action='uploads';
  submit.remove?.();
  for(const [section,actions] of Object.entries(groups)){
   const host=$(section);if(!host?.append)continue;
   const area=document.createElement('div'),message=document.createElement('p');
   area.className='vault-commands';
   if(section==='vaultSettings'){
    const title=document.createElement('h3'),hint=document.createElement('p');
    title.textContent='Vault v3';
    if(document.body.dataset.vaultGeneration==='3'){
     const heading=host.querySelector('h2');
     if(heading)heading.textContent='Working folder';
    }
    hint.className='hint';
    hint.textContent='Current, Chats, Library, Configuration, Tools and local Trash share this folder. Older archives stay separate.';
    area.append(title,hint);
   }
   message.className='hint';message.style.overflowWrap='anywhere';message.setAttribute('role','status');
   messages.set(section,message);
   for(const action of actions){
    const button=buttons.find(b=>b.dataset.workingVault===action);
    if(!button||button.dataset.v3Action)throw Error('Missing or duplicate Vault command.');
    if(action==='append')area.append(choices);
    button.dataset.uploadSection=section;button.dataset.v3Action=action;
    area.append(button);
    if(action==='catalogFiles')area.append(catalogView);
    if(action==='viewConfig')area.append(configView);
    if(action==='trashReview'){
     const note=document.createElement('p');note.className='hint';
     note.textContent='Vault v3 · Moved chats are omitted from new collections. Moved catalog files are blocked for retrieval. This retains all revisions, shared bytes and earlier exports. Chat monitoring and uploads are independent.';
     area.append(note,localList);
    }
    if(action==='reviewUploads'||action==='reviewSelected')area.append(filePanel(section));
   }
   if(section==='toolsConnection'&&document.body.dataset.vaultGeneration==='3'){
    const review=document.createElement('button'),summary=document.createElement('p');
    summary.dataset.held='true';
    review.textContent='Check retained manual jobs';review.className='small';review.type='button';
    summary.className='hint';summary.setAttribute('role','status');
    summary.textContent='Earlier Vault queues are retained. This build does not run migrations or resume v2 writes.';
    review.addEventListener('click',async()=>{
     const c=context();if(!c?.verified)return;
     review.disabled=true;
     try{
      const r=await chrome.runtime.sendMessage({type:'CAE_ARCHIVE_JOB',kind:'recovery',action:'inspect',
       options:{provider,account:c.accountId,tabId:c.tabId}});
      if(!r?.ok||!Number.isSafeInteger(r.result?.manual)||r.result.manual<0||!same(c,context()))throw Error();
      summary.textContent=r.result.manual+' pending manual jobs held outside this queue. No files opened.';
     }catch{summary.textContent='Review unavailable. Check the current workspace.';}
     finally{review.disabled=false;}
    });
    area.append(review,summary);
   }
   if(['librarySection','configurationSection','toolsConnection','trashSection'].includes(section)){
    const hint=document.createElement('p');hint.dataset.serviceHint='true';hint.className='hint';hint.hidden=true;
    hint.textContent='Connect Vault v3 in Settings to use saved workspace data.';area.append(hint);
   }
   area.append(message);host.append(area);
  }
  let lastReady=false,heldScope;
  function updateAvailability(auto=true){
   const c=context();
   restore.disabled=busy||!c?.verified;
   if(attempted&&!same(attempted,c)){generation++;attempted=null;accessLabel('');}
   if(binding&&!same(binding.context,c))accessLabel('');
   const ready=binding&&same(binding.context,c);
   const isolated=document.body.dataset.vaultGeneration==='3'||c?.verified&&c.vaultBound===false;
   document.body.dataset.workspaceServices=isolated?'v3':'compatible';
   localList.disabled=catalogView.disabled=busy;
   if(!ready){clearLocal();clearConfig();}
   if(heldScope!==c?.accountId){
    const held=document.querySelector?.('[data-held]');
    if(held)held.textContent='Earlier Vault queues are retained. This build does not run migrations or resume v2 writes.';
    heldScope=c?.accountId;
   }
   for(const [section,message] of messages){
   if(['librarySection','configurationSection','toolsConnection','trashSection'].includes(section)){
     const hint=message.parentElement?.querySelector?.('[data-service-hint]');
     if(hint)hint.hidden=!!ready||!isolated;
    }
   }
   if(!ready&&catalogReview)clearCatalog();
   if(binding&&!ready&&!busy){owner='vaultSettings';binding=null;reset();line.textContent='Workspace changed. Open the corresponding v3 folder.';}
   for(const b of buttons){
    const independent=['initialize','open','reconnect','accessProbe','forget','batchStatus'].includes(b.dataset.workingVault);
    b.disabled=busy||(!ready&&!independent);
    if(b.dataset.v3Action&&!independent)b.hidden=!ready;
   }
   if(!ready&&!binding&&line.textContent==='No v3 folder selected.')line.textContent='Initialize an empty folder or open an existing v3 first.';

   report(line.textContent);
   const enabled=!!ready&&!busy;
   if(lastReady!==enabled){lastReady=enabled;Promise.resolve().then(onReady);}
   if(auto===true&&!busy&&!binding&&c?.verified&&!same(attempted,c))void readback(c);
  }
  updateAvailability.ready=()=>!!binding&&!busy&&same(binding.context,context());
  updateAvailability.rootId=()=>updateAvailability.ready()?binding.rootId:null;
  updateAvailability.save=mode=>handlers.get(mode==='current'?'save':'selected')();
  updateAvailability();
  parent?.append(box);workingViews.set(anchor,updateAvailability);return updateAvailability;
 }
 function attach({descriptor,context,read,status,selectedChats,onVaultReady,readCurrent=null,capabilityServices={}}){
  const history=attachHistory({descriptor,context,status}),journal=root.CAEUIJournalMaintenance?.attach({descriptor,context,status});
  const provider=descriptor.id;
  const syncWorking=attachWorkingVault(provider,context,selectedChats,onVaultReady);
  const services={
   sync(){history?.sync();journal?.sync();syncWorking?.();},
   ready:()=>syncWorking?.ready()===true,
   rootId:()=>syncWorking?.rootId?.()||null,
   save:mode=>syncWorking?.save(mode)
  };
  const toggle=$('developerMode');if(!toggle)return services;
  $('toolsDiagnostics')?.addEventListener('click',event=>{
   if(document.body.dataset.developerMode!=='on'){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  apply(false);let changing=false;chrome.storage.local.get(KEY).then(v=>{if(!changing)apply(v[KEY]===true);}).catch(()=>{});
  toggle.addEventListener('change',async()=>{changing=true;const value=toggle.checked;toggle.disabled=true;try{await chrome.storage.local.set({[KEY]:value});apply(value);}catch{apply(!value);status('Developer mode preference could not be saved.');}finally{toggle.disabled=false;changing=false;}});
  chrome.storage.onChanged?.addListener((changes,area)=>{if(area==='local'&&Object.hasOwn(changes,KEY))apply(changes[KEY].newValue===true);});
  async function collect(detail){const local=context();const report={schema:'cae.support-report.v1',extensionVersion:chrome.runtime.getManifest().version,provider,capabilities:descriptor.capabilities,exportedAt:new Date().toISOString(),workspaceVerified:local.verified===true,online:navigator.onLine!==false,connectionCode:safeCode(local.connectionCode),bridgeConnected:local.connected===true,vaultBound:local.vaultBound===true,vaultPermission:['granted','prompt','denied'].includes(local.permission)?local.permission:'N/A',monitoring:typeof local.monitoring==='boolean'?local.monitoring:null,diagnosticsAvailable:false};
   const current=()=>{const c=context();return c.accountId===local.accountId&&c.epoch===local.epoch&&c.tabId===local.tabId&&c.verified===local.verified;};
   report.capabilityContract={schema:'cae.capability-report.v1',provider,declaration:descriptor.capabilityDeclaration,effective:null,scope_verified:false,query_error:local.verified?'CAPABILITY_QUERY_UNAVAILABLE':'WORKSPACE_UNVERIFIED'};
   if(local.verified&&Number.isInteger(local.tabId)&&root.CAECapabilityRuntime){
    try{
     const reply=await chrome.runtime.sendMessage({type:'CAE_CAPABILITIES',options:{provider,account:local.accountId,tabId:local.tabId,context_epoch:local.epoch}});
     if(!current())throw Error('Capability context changed.');
     const snapshot=reply?.result;
     if(!reply?.ok||snapshot?.context?.account_id!==local.accountId||snapshot.context.context_epoch!==local.epoch)throw Error('Capability snapshot unavailable.');
     report.capabilityContract=root.CAECapabilityRuntime.report(snapshot,descriptor,{bindings:capabilityServices});
    }catch{if(!current())throw Error('Capability context changed.');report.capabilityContract.query_error='CAPABILITY_QUERY_UNAVAILABLE';}
   }
   if(local.verified){try{const data=await read(local);if(!current()||data?.schema!=='cae.provider-diagnostics.v1'||data.provider!==provider||data.scopeVerified!==true)throw Error('Diagnostic scope unavailable');report.diagnosticsAvailable=true;const events=Array.isArray(data.events)?data.events:[];report.summary={events:events.length,errors:events.filter(e=>e.outcome==='error').length,operations:events.filter(e=>e.kind==='operation').length,http:events.filter(e=>e.kind==='http').length};if(detail)report.providerDiagnostics=root.CAEProviderDiagnostics.report(provider,data);}catch{if(!current())throw Error('Diagnostic context changed.');report.reason='provider_diagnostics_unavailable';}}
   else report.reason='workspace_unverified';return JSON.stringify(report,null,2)+'\n';
  }
  const download=(text,name)=>downloadJSON(provider,name,text,{serialized:true});
  const button=(id,fn)=>$(id)?.addEventListener('click',async()=>{const b=$(id);b.disabled=true;try{await fn();}catch{status('Diagnostic report unavailable. Reconnect the provider and retry.');}finally{b.disabled=false;}});
  button('downloadSupportReport',async()=>{download(await collect(false),'support');status('Support report download started.');});
  const developer=async()=>!changing&&(await chrome.storage.local.get(KEY))[KEY]===true&&document.body.dataset.developerMode==='on';
  button('downloadProviderDiagnostics',async()=>{
   if(!await developer())return;
   const text=await collect(true);
   if(!await developer())return;
   download(text,'provider-diagnostics');status('Provider diagnostics download started.');
  });
  const csd=$('downloadCurrentCSD');
  if(csd){
   csd.disabled=typeof readCurrent!=='function'||!root.CAECSDPreview;
   csd.addEventListener('click',async()=>{if(csd.disabled||document.body.dataset.developerMode!=='on')return;csd.disabled=true;try{
    status('Reading the current conversation for CSD preview…');
    const snapshot=await readCurrent();
    if(document.body.dataset.developerMode!=='on')throw Error('Developer mode was disabled.');
    const result=await root.CAECSDPreview.buildPackage(snapshot.chat,{providerId:provider,workspace:snapshot.workspace,workspaceId:snapshot.workspaceId,exportedAt:new Date().toISOString()});
    await snapshot.verify();if(document.body.dataset.developerMode!=='on')throw Error('Developer mode was disabled.');
    const title=String(result.document.title||'conversation').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/[.\s]+$/g,'').trim();
    const receipt=await downloadBlob(result.blob,'CAE-CSD-'+provider+'-'+(Array.from(title).slice(0,80).join('')||'conversation')+'.zip');
    status(downloadStatus(receipt,'CSD and HTML')+' Attachment metadata only.');
   }catch(e){status('CSD preview not exported: '+String(e?.message||'Unavailable'));}finally{csd.disabled=false;}});
  }
  button('copySupportReport',async()=>{const text=await collect(false);try{await navigator.clipboard.writeText(text);status('Support report copied.');}catch{const area=$('supportReportText');area.value=text;area.classList.remove('hidden');area.focus();area.select();status('Select and copy the support report.');}});
  return services;
 }
 root.CAEProviderTools=Object.freeze({attach,KEY});
})(globalThis);
