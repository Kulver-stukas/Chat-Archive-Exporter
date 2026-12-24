/* Provider-neutral presentation for the four archive views. Profiles project
 * provider records to these contracts; views do not fetch or decode provider data. */
(function(root){'use strict';
 const $=id=>document.getElementById(id),txt=(id,t)=>{$(id).textContent=t;},el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!=null)n.textContent=value;return n;};
 const value=id=>$(id)?.value||'all';
 const S=()=>root.CAEStorageStatus||(typeof require==='function'?require('../contracts/storage-status.js'):null);
 function chatBadge(p,restored=false){return S().get(S().chatKey(p,restored))?.label||'';}
 const currentChat=(p,restored)=>['current','contract_current'].includes(S().chatKey(p,restored));
 function chatFilter(rows,project,{query='',container='all',archive='all',remote='all'}={}){const q=query.trim().toLocaleLowerCase();return rows.filter(c=>{const p=project(c);return (container==='all'||p.container.kind===container)&&(remote==='all'||p.remote===remote)&&(archive==='all'||archive==='excluded'&&(p.excluded||activeFilter?.rule?.excluded.includes(c.id))||archive==='saved'&&p.integrity==='verified'||archive==='unsaved'&&(p.integrity==='missing'||!p.indexed&&p.currency==='missing')||archive==='archived'&&currentChat(p,c.locallyRestored)||archive==='active'&&!currentChat(p,c.locallyRestored)&&(['missing','outdated','current'].includes(p.currency)||['missing','modified','unverified','checking'].includes(p.integrity)||S().chatKey(p,c.locallyRestored)==='contract_pending'))&&(!q||p.search.toLocaleLowerCase().includes(q));});}
 function chatFilters(){return {query:$('search')?.value||'',container:value('chatContainer'),archive:value('chatArchived'),remote:value('chatProviderState')};}
 function chatGroups(rows,projects,project,filters,{archiveLabel='Archived',emptyProjects=false}={}){
  const all=new Map(),seen=new Set(chatFilter(rows,project,filters).map(c=>c.id));
  for(const c of rows){const p=project(c),k=c.archived?'provider_archive':p.container.kind,id=k==='provider_archive'?'archived':p.container.id,key=k+':'+id;
   if(!all.has(key))all.set(key,{id:key,name:k==='provider_archive'?archiveLabel:p.container.label,entries:[],projectId:k==='project'?id:null});all.get(key).entries.push(c);}
  for(const p of projects){const key='project:'+p.id;if(!all.has(key))all.set(key,{id:key,name:'Project - '+p.name,entries:[],projectId:p.id,empty:true});}
  const groups=[];for(const [key,g] of [...all.entries()].sort((a,b)=>(Number(a[0].startsWith('provider_archive:'))-Number(b[0].startsWith('provider_archive:')))||root.ChatArchiveSort.compareGroups(a,b))){
   const visible=g.entries.filter(c=>seen.has(c.id)).sort(root.ChatArchiveSort.compareChats);if(g.entries.length&&!visible.length)continue;
   if(g.empty&&((filters.container!=='all'&&filters.container!=='project')||(filters.query&&!g.name.toLowerCase().includes(filters.query.toLowerCase()))))continue;
   groups.push({id:key,name:g.name,actionLabel:g.projectId?'Configuration':null,selectableIds:g.empty&&emptyProjects?['project:'+g.projectId]:g.entries.filter(c=>project(c).selectable).map(c=>c.id),hint:g.empty?(emptyProjects?'No conversations. Selection exports this Project configuration and Sources.':'No conversations. View Project configuration.'):null,countText:visible.length===g.entries.length?String(visible.length):`${visible.length}/${g.entries.length}`,items:visible.map(c=>{const p=project(c);return {id:c.id,title:c.title,note:[p.note,S().coverageNote(p).split(' · ').filter(x=>!['Graph coverage unknown','Originals unverified','Resource references unknown','Resource inventory unknown','Metadata coverage unknown'].includes(x)).join(' · '),['local_edit','file_missing','partial_update','checking'].includes(S().chatKey(p,c.locallyRestored))?S().get(S().chatKey(p,c.locallyRestored))?.description:null].filter(Boolean).join(' · '),selectable:p.selectable,localExport:!!p.localExport,archived:currentChat(p,c.locallyRestored),badge:chatBadge(p,c.locallyRestored),actionLabel:c.locallyRestored||c.canMoveLocal?'Move to Trash':null,moveLocal:!c.locallyRestored&&!!c.canMoveLocal,statusKey:S().chatKey(p,c.locallyRestored),reason:S().get(S().chatKey(p,c.locallyRestored))?.description||p.reason};})});
  }return groups;
 }
 // Only explicit actions change the local capture filter. Never infer inclusion
 // from a manual save or the transient selection used by Export.
 let activeFilter=null;
 function restrictions(o){
  const P=root.ChatArchiveSyncPolicy,anchor=$('chatArchiveHint');
  if(!P||!anchor?.after||!root.chrome?.storage?.local)return;
  const key=o.account&&P.restrictionKey(o.provider,o.account);
  if(activeFilter?.key!==key){
   activeFilter?.box.remove();activeFilter=null;
   if(!key)return;
   const box=el('details','configuration-item'),summary=el('summary','','Background archiving'),hint=el('p','hint'),
    mode=el('select',''),dates=el('select',''),buttons=el('div','actions'),apply=el('button','small','Apply filter');
   mode.setAttribute('aria-label','Conversation policy');dates.setAttribute('aria-label','Initial archive');
   mode.append(new Option('Everything except exclusions','except'),new Option('Selected items only','selected'));
   dates.append(new Option('Include existing items','all'),new Option('Archive from now on','new'));
   box.append(summary,el('p','hint','This browser and workspace only. Restricts future chat captures within Settings enrollment. Accepted jobs, Library and manual export are unchanged.'),mode,dates,apply,buttons,hint);
   anchor.after(box);
   const view=activeFilter={key,box,options:o};
   async function load(){
    const value=(await chrome.storage.local.get(key))[key];
    if(activeFilter!==view)return;
    if(P.restriction(value,{id:'probe'})==='invalid')throw Error('Invalid filter. Review stored settings.');
    view.value=value;
    view.rule=value||{version:1,mode:'except',from:null,included:[],excluded:[]};
    mode.value=view.rule.mode;dates.value=view.rule.from?'new':'all';
    const r=view.rule;
    summary.textContent='Background archiving · '+(r.mode==='selected'?r.included.length+' selected':'All eligible')+' · '+r.excluded.length+' excluded';
    hint.textContent=r.from?'Created after '+new Date(r.from).toLocaleString()+' · unknown creation dates skipped':'No additional date restriction.';
    view.options.redraw();
   }
   const report=e=>{hint.textContent=e.message;box.open=true;};
   async function change(action){
    if(activeFilter!==view||!view.rule||view.busy||!view.options.current())return;
    if(view.options.disabled)throw Error('Wait for a verified list.');
    const ids=view.options.rows.filter(c=>(view.options.selection?.()||view.options.selected).has(c.id)).map(c=>c.id);
    if(action&&!ids.length)throw Error('Select chats first.');
    const r=structuredClone(view.rule);
    if(action){
     const set=new Set(ids);
     for(const field of ['included','excluded'])r[field]=r[field].filter(id=>!set.has(id));
     if(action!=='reset')r[action].push(...set);
    }else{
     r.mode=mode.value;r.from=dates.value==='new'?r.from||Date.now():null;
    }
    const count=view.options.rows.filter(c=>P.restriction(r,c)==='eligible').length;
    if(!await root.CAEUIVaultDialog.ask('Background archive policy',(action?ids.length+' checked chats (including hidden selections). ':'')+count+' of '+view.options.rows.length+' loaded chats pass this filter. Existing enrollment still applies. Save for this workspace?'))return;
    view.busy=true;
    try{
     await navigator.locks.request(key,async()=>{
      const saved=(await chrome.storage.local.get(key))[key];
      if(activeFilter!==view||!view.options.current())return;
      if(JSON.stringify(saved)!==JSON.stringify(view.value)){await load();throw Error('Changed in another window. Review again.');}
      await chrome.storage.local.set({[key]:r});await load();
     });
    }finally{view.busy=false;}
   }
   apply.type='button';apply.onclick=()=>change(null).catch(report);
   for(const [label,action] of [['Include selected','included'],['Exclude selected','excluded'],['Clear overrides','reset']]){
    const b=el('button','small',label);b.type='button';b.title=label+' for checked conversations without deleting any files.';
    b.onclick=()=>change(action).catch(report);buttons.append(b);
   }
   load().catch(report);
  }
  if(!activeFilter)return;
  activeFilter.options=o;
  const r=activeFilter.rule;
  if(!r)return;
  const project=o.project;
  o.project=c=>{
   const p=project(c),decision=P.restriction(r,c);
   return {...p,excluded:decision==='excluded',note:[decision==='eligible'?'':'Background · '+decision,p.note].filter(Boolean).join(' · ')};
  };
 }
 function chatList(o){restrictions(o);const filters=chatFilters(),groups=chatGroups(o.rows,o.projects,o.project,filters,o);if(!o.collapseInitialized){o.collapsed.add('provider_archive:archived');}const target=$('groupList'),top=target.scrollTop;root.CAEUITree.render(target,{groups,selected:o.selected,collapsed:o.collapsed,onGroupAction:id=>o.onProject(id.slice(8)),onItemAction:o.onMoveRestored,onLocalExport:o.onLocalExport,onToggle:o.onToggle,onSelect:o.onSelect,disabled:o.disabled});target.scrollTop=top;return chatFilter(o.rows,o.project,filters);}
 function fileFilters(){return {query:$('librarySearch')?.value||'',context:value('libraryContextFilter'),origin:value('libraryOrigin'),media:value('libraryMedia'),archive:value('libraryArchiveFilter')};}
 function fileFilter(rows,project,{query='',context='all',origin='all',media='all',archive='all'}={}){const q=query.trim().toLowerCase();return rows.filter(f=>{const p=project(f);return !p.hidden&&(context==='all'||p.contexts.includes(context))&&(origin==='all'||p.origin===origin)&&(media==='all'||p.media===media)&&(archive==='all'||p.states.includes(archive))&&(!q||p.search.toLowerCase().includes(q));});}
 function fileGroups(rows,project,filters){const filtered=fileFilter(rows,project,filters),active=rows.filter(f=>!project(f).hidden),groups=[];for(const [o,label] of [['uploaded','Uploaded'],['generated','Generated'],['unknown','Unknown origin']])for(const [m,mlabel] of [['image','Images'],['file','Other files']]){const matches=f=>{const p=project(f);return p.origin===o&&p.media===m;},all=active.filter(matches),files=filtered.filter(matches);if(!files.length)continue;groups.push({id:o+'/'+m,name:label+' - '+mlabel,selectableIds:all.filter(f=>project(f).eligible).map(f=>f.id),countText:files.length===all.length?String(files.length):`${files.length}/${all.length}`,items:files.map(f=>{const p=project(f);return {id:f.id,title:p.title,selectable:p.selectable,archived:p.states.includes('saved'),disabled:!p.eligible,reason:p.reason,badge:S().get(p.statusKey)?.label||p.badge,statusKey:p.statusKey,note:p.note};})});}return {filtered,active,groups};}
 function fileList(o){const model=fileGroups(o.rows,o.project,fileFilters());root.CAEUITree.render($('libraryGroups'),{groups:model.groups,selected:o.selected,collapsed:o.collapsed,disabled:o.disabled,kind:'library',onToggle:o.onToggle,onSelect:o.onSelect});txt('libraryCount',`Showing ${model.filtered.length} of ${model.active.length} files`);txt('libraryWarnings',(o.warnings||[]).join('\n'));$('libraryWarnings').classList.toggle('hidden',!o.warnings?.length);return model.filtered;}
 function mainLayout(surface,mode){if(surface!=='panel')return;const h=$('librarySection')?.querySelector('h2'),r=$('refreshLibrary');if(h&&r&&!r.closest('#librarySection')){const row=el('div','row');h.replaceWith(row);row.append(h,r);}const section=mode==='all'?'allSection':mode==='library'?'librarySection':'currentSection',dest=$(section)?.querySelector('.action-bar')||$(section);if(mode==='all')dest?.prepend($('folderSection'));if($('panelBehavior'))dest?.append($('panelBehavior'));}
 // Shared service chrome. Only presentation: no provider or job commands.
 function prepareServiceUI(surface){
  const m=root.chrome?.runtime?.getManifest?.()||{};
  for(const n of document.querySelectorAll('.version'))n.textContent='v'+(m.version_name||m.version||'unknown')+(m.version_name?' ('+m.version+')':'');
  if(surface!=='popup'||$('serviceFooter-settings'))return;
  const heading=$('syncSection')?.querySelector('h2'),library=$('libraryMonitor')?.closest('label');
  if(heading)heading.textContent='Background archiving';
  if(library){library.lastChild.textContent='Monitor new file metadata';$('syncApply')?.before(library);}
  $('librarySettings')?.classList.add('popup-monitor-moved');
  for(const [id,view]of [['fullSettings','settings'],['fullTools','tools'],['fullTrash','trash']]){
   const b=$(id);if(!b)continue;
   const section=el('section','popup-service-footer hidden');section.id='serviceFooter-'+view;section.dataset.view=view;
   section.append(b);document.querySelector('main').append(section);
   b.textContent='Open full '+(view==='trash'?'Trash':view)+' in side panel \u2197';b.className='wide primary';
  }
 }
 // All four primary views use the same visibility rules and navigation state.
 function mainView(surface,view,mode){document.body.dataset.uiView=view;document.body.dataset.mode=mode;mainLayout(surface,mode);for(const node of document.querySelectorAll('[data-view]'))node.classList.toggle('hidden',node.dataset.view!==view);for(const [id,v]of [['navExport','export'],['navActivity','activity'],['navSettings','settings']]){const n=$(id);n?.classList.toggle('selected',view===v);n?.setAttribute('aria-current',view===v?'page':'false');}for(const [id,v]of [['modeCurrent','current'],['modeAll','all'],['modeLibrary','library']])$(id)?.classList.toggle('selected',view==='export'&&mode===v);$('modeMonitor')?.classList.toggle('selected',view==='activity');$('modeConfiguration')?.classList.toggle('selected',view==='configuration');for(const [id,v]of [['openSettings','settings'],['openTools','tools'],['openTrash','trash']]){const n=$(id);n?.classList.toggle('selected',view===v);n?.setAttribute('aria-pressed',String(view===v));}if(view==='export'){const panel=surface==='panel';for(const [id,visible]of [['currentSection',!panel||mode==='current'],['allSection',panel&&mode==='all'],['librarySection',panel&&mode==='library'],['inventorySection',panel&&mode==='library'],['folderSection',panel&&mode==='all']])$(id)?.classList.toggle('hidden',!visible);}}
 function selectionCount(rows,selected,chat,prefs){const eligible=rows.filter(r=>r.eligible),chosen=eligible.filter(selected),ids=[...new Set(chosen.flatMap(r=>r.messageIds))];let files=0;try{if(ids.length)files=root.ChatArchiveExportSelection.attachments(chat,{...prefs,completeConversation:false,conversationId:chat.id,branchNode:chat.branchNode,messageIds:ids}).length;}catch{}return {chosen:chosen.length,eligible:eligible.length,ids,files,label:`${chosen.length} / ${eligible.length} messages selected${files?' · '+files+' files':''}`};}
 const FORMAT_KEY='cae.export.format.v1';let chosenFormat='markdown',formatInitialized=false,formatRevision=0;
 function documentFormat(){return chosenFormat;}
 function bindDocumentFormat(onChange=()=>{}){if(formatInitialized)return;formatInitialized=true;const nodes=[...document.querySelectorAll('[data-document-format]')],normalize=v=>['markdown','json','html'].includes(v)?v:'markdown';
  const apply=v=>{chosenFormat=normalize(v);for(const n of nodes)n.value=chosenFormat;onChange(chosenFormat);};
  for(const n of nodes)n.addEventListener('change',()=>{formatRevision++;apply(n.value);root.chrome?.storage?.local?.set({[FORMAT_KEY]:chosenFormat}).catch(()=>{});});
  const revision=formatRevision;root.chrome?.storage?.local?.get(FORMAT_KEY).then(r=>{if(revision===formatRevision)apply(r[FORMAT_KEY]);}).catch(()=>{});
  root.chrome?.storage?.onChanged?.addListener((changes,area)=>{if(area==='local'&&changes[FORMAT_KEY]){formatRevision++;apply(changes[FORMAT_KEY].newValue);}});
 }
 // Destination is UI intent for a browser tab, never a browser-wide
 // preference or authority to write. Session storage survives panel recreation
 // but does not reuse a stale tab ID across browser restarts.
 const DESTINATION_KEY='cae.export.destination.v2.';
 function createDestinationController(storage,onChange=()=>{}){
  const normalize=v=>v==='vault'?'vault':'download';
  let tabId=null,value='download',generation=0,pending=null;
  const apply=v=>{value=normalize(v);onChange(value);};
  function bind(id){
   id=Number.isInteger(id)&&id>=0?id:null;
   if(tabId===id)return pending||Promise.resolve(value);
   tabId=id;const g=++generation;apply('download');
   if(id===null){pending=null;return Promise.resolve(value);}
   const key=DESTINATION_KEY+id;
   const task=Promise.resolve().then(()=>storage?.get(key)).then(r=>{if(g===generation&&tabId===id)apply(r?.[key]);}).catch(()=>{}).then(()=>value);
   pending=task;task.finally(()=>{if(pending===task)pending=null;});return task;
  }
  async function choose(v){
   if(tabId===null)return;
   const key=DESTINATION_KEY+tabId;++generation;apply(v);
   try{await storage?.set({[key]:value});}catch{/* UI intent remains local to this panel */}
  }
  function observe(changes,area){
   if(area!=='session'||tabId===null)return;
   const change=changes[DESTINATION_KEY+tabId];if(!change)return;
   ++generation;apply(change.newValue);
  }
  return {bind,choose,observe,value:()=>value,tabId:()=>tabId};
 }
 let destinationController=null;
 function bindDestination(onChange=()=>{}){
  if(destinationController)return destinationController;
  const zip=$('outputDownload'),vault=$('outputFolder');if(!zip||!vault)return null;
  const apply=value=>{vault.checked=value==='vault';zip.checked=!vault.checked;onChange();};
  destinationController=createDestinationController(root.chrome?.storage?.session,apply);
  for(const node of [zip,vault])node.addEventListener('change',()=>destinationController.choose(vault.checked?'vault':'download'));
  root.chrome?.storage?.onChanged?.addListener(destinationController.observe);
  apply('download');return destinationController;
 }
 function bindDestinationTab(tabId){return destinationController?.bind(tabId)||Promise.resolve('download');}
 function downloadLabels(prefs,selector,files=null,{zip=true}={}){const withFiles=prefs.uploadedFiles||prefs.generatedFiles,main=$('exportCurrent'),summary=$('exportContentSummary').textContent,format=documentFormat(),ext={markdown:'.md',json:'.csd.json',html:'.html'}[format],label={markdown:'MD',json:'JSON',html:'HTML'}[format];main.textContent=!prefs.completeConversation?'Select messages':withFiles&&zip&&format==='markdown'?'Download':'Download '+label;main.title=selector?'Use Download selection below; Refresh reloads the current conversation.':!prefs.completeConversation?'Open the message selector. '+summary:'Download the complete conversation. '+summary+'. '+(withFiles&&zip?'ZIP if original files are included; otherwise '+ext+'.':label+' ('+ext+').');$('exportMenuToggle').title='Export format and content settings: '+summary+'. Saved for all tabs.';if(files!==null){$('downloadMessages').textContent=files>0&&zip?'Download selection as .zip':'Download selection as '+ext;$('downloadMessages').title=files>0&&zip?`${files} file reference(s) selected. ZIP includes ${label}, obtainable originals and a report.`:'Download the selected message content as '+label+' ('+ext+').';}}
 function preferences(p){const keys=['questions','answers','thinking','uploadedFiles','generatedFiles'],labels={questions:'Question',answers:'Answers',thinking:'Thinking',uploadedFiles:'Uploaded files',generatedFiles:'Generated files'},n=keys.filter(k=>p[k]).length;$('currentSelect').checked=p.completeConversation;$('exportAll').checked=n===keys.length;$('exportAll').indeterminate=n>0&&n<keys.length;for(const node of document.querySelectorAll('[data-export-field]'))node.checked=p[node.dataset.exportField];txt('exportContentSummary',(n===keys.length?'All content':n?keys.filter(k=>p[k]).map(k=>labels[k]).join(', '):'No content selected')+(p.completeConversation?' · Complete conversation':' · Choose messages in the side panel'));}
 function configFields(target,fields,isCurrent){const C=root.CAEConfigurationDocument;for(const f of fields){const row=el('div','configuration-field');row.append(el('div','configuration-label',f.label));if(f.verbatim&&typeof f.value==='string'&&f.state!=='unknown'&&f.state!=='empty'){const body=el('pre','configuration-text',f.value),copy=el('button','small configuration-copy','Copy text');copy.type='button';copy.addEventListener('click',async()=>{if(!isCurrent())return;try{await navigator.clipboard.writeText(f.value);copy.textContent='Copied';}catch{if(!isCurrent())return;const selection=window.getSelection(),range=document.createRange();range.selectNodeContents(body);selection.removeAllRanges();selection.addRange(range);copy.textContent='Selected for copying';}});row.append(body,copy);}else if(Array.isArray(f.value)&&f.value.length){const list=el('ul','configuration-list');for(const x of f.value)list.append(el('li','',String(x)));row.append(list);}else row.append(el('div','configuration-value'+(['unknown','unavailable','empty'].includes(f.state)?' configuration-unavailable':''),C.labelValue(f)));if(f.note)row.append(el('p','hint',f.note));target.append(row);}}
 function configuration({snapshot,mode,projectId,valid,isCurrent,projectFor,projectsSupported=true}){const target=$('configurationContent');for(const [id,v]of [['configurationAccount','account'],['configurationWorkspace','workspace'],['configurationProjects','projects'],['configurationSchedules','schedules']]){$(id).classList.toggle('selected',mode===v);$(id).setAttribute('aria-pressed',String(mode===v));}$('configurationProjects').disabled=!projectsSupported;$('configurationProjectPicker').classList.toggle('hidden',mode!=='projects'||!projectsSupported);target.replaceChildren();if(!snapshot||!valid)return {projectId,model:null};for(const [key,doc] of [['Account',snapshot.accountDoc],['Workspace',snapshot.workspaceDoc],['Projects',projectsSupported],['Schedules',snapshot.schedulesDoc]]){
   const tab=$('configuration'+key);
   tab.hidden=!doc&&mode!==key.toLowerCase();
   tab.title=doc?.captured?'Snapshot captured '+doc.captured:doc?'View archived configuration':'No saved snapshot';
  }
  let model=mode==='account'?snapshot.accountDoc:mode==='schedules'?snapshot.schedulesDoc:snapshot.workspaceDoc;if(mode==='projects'){const input=$('configurationSearch').value.trim().toLocaleLowerCase(),picker=$('configurationProject'),matches=snapshot.projects.filter(p=>(p.name+' '+p.id).toLocaleLowerCase().includes(input));picker.replaceChildren(new Option('Choose a project',''));for(const p of matches)picker.append(new Option(p.name+' · '+p.id.slice(-8)+(p.doc?'':' (no saved document)'),p.id));if(!matches.some(p=>p.id===projectId))projectId=null;if(!projectId&&matches.length===1)projectId=matches[0].id;picker.value=projectId||'';model=projectFor(snapshot,projectId)?.display||null;if(!model){target.append(el('p','hint',matches.length?'Select a project to view its saved configuration.':'No matching saved projects.'));return {projectId,model};}}if(!model){target.textContent='No saved snapshot for this category.';return {projectId,model};}target.append(el('h3','configuration-title',model.title),el('p','hint','Vault snapshot · '+(model.captured||'date unknown')+' · '+model.status+' · '+model.sections.length+' sections'));for(const s of model.sections){const group=el('section','configuration-group');group.append(el('h3','',s.title));if(s.note)group.append(el('p','hint',s.note));configFields(group,s.fields,isCurrent);for(const c of s.cards||[]){const details=el('details','configuration-item');details.append(el('summary','',c.title+(c.summary?' · '+c.summary:'')));configFields(details,c.fields,isCurrent);for(const g of c.groups||[]){const extra=el('details','configuration-item');extra.append(el('summary','',g.title));configFields(extra,g.fields,isCurrent);details.append(extra);}group.append(details);}target.append(group);}if(model.notes?.length)target.append(el('p','hint',model.notes.join('\n')));if(model.original){const original=el('details','configuration-group');original.append(el('summary','','Original archived snapshot'),el('pre','configuration-text',model.original));target.append(original);}return {projectId,model};}
 // Cache publication and live publication use the same context token. A late
 // cache can enrich evidence but never replace a newer live list.
 async function cacheFirst({read,refresh,valid,onSaved,onLive,onError}){let live=false,problem=null;const cached=Promise.resolve().then(read).then(v=>{if(valid()&&v)onSaved(v,live);}).catch(()=>{});const fresh=Promise.resolve().then(refresh).then(v=>{if(valid()){live=true;onLive(v);}}).catch(e=>{problem=e;});await Promise.all([cached,fresh]);if(problem&&valid())onError(problem);}
 function localEditPolicyControl(writer,context,status){
  const section=$('vaultSettings');if(!section||typeof section.append!=='function')return ()=>{};
  const label=el('label','sync-field','Locally modified chat files'),select=el('select','');select.setAttribute('aria-label','Locally modified chat files');
  for(const [value,name] of [['preserve','Preserve and flag conflicts'],['replace','Restore verified provider revision']]){const option=el('option','',name);option.value=value;select.append(option);}label.append(select);
  const hint=el('p','hint','Vault v2 · this browser and ALL eligible chats in the connected workspace, not only selected chats. Restore first saves a verified copy of local edits in _Snapshots/LocalEdits; only exact indexed provider bytes can be restored automatically. Other conflicts are preserved.');section.append(label,hint);select.disabled=true;
  let generation=0,bound=null,changing=false;
  async function refresh(){if(changing)return;const g=++generation,c=context(),W=writer();select.disabled=true;bound=null;if(!W?.readLocalEditPolicy||!c?.dir||!c.account||!c.ready)return;try{if(!await W.registeredWorkspace(c.dir,c.account))return;const value=await W.readLocalEditPolicy(c.dir,c.account),latest=context();if(g!==generation||latest.dir!==c.dir||latest.account!==c.account||!latest.ready)return;bound=c;select.value=value;select.disabled=false;}catch{}}
  select.addEventListener('change',async()=>{const c=context(),b=bound,W=writer(),value=select.value;if(!b||!c.ready||b.dir!==c.dir||b.account!==c.account||!W)return refresh();changing=true;select.disabled=true;try{await W.setLocalEditPolicy(c.dir,c.account,value);status(value==='replace'?'Verified local restoration enabled.':'Local edits will be preserved.');}catch(e){status(e.message);}finally{changing=false;refresh();}});
  return refresh;
 }
 let timing=null;
 function backgroundSettings(provider,account,editable){
  if(root.document?.body?.dataset?.surface==='popup')return;
  const P=root.ChatArchiveSyncPolicy,anchor=$('effectiveMonitoring');
  if(!P||!anchor?.after||!root.chrome?.storage?.local)return;
  const key=account&&P.restrictionKey(provider,account);
  if(timing&&timing.key!==key){timing.box.remove();timing=null;}
  if(!key)return;
  if(timing){timing.disabled=!editable;timing.save.disabled=!editable||timing.busy;return;}
  const box=el('details','configuration-item'),heading=el('summary','','Monitoring intervals'),info=el('p','hint'),
   save=el('button','small','Apply intervals'),fields={};
  box.append(heading,el('p','hint','Local to this browser and workspace. Changes take effect after the next periodic scan. Activity, retry and settling checks run separately.'));
  function field(name,label,values,unit){
   const node=el('label','sync-field',label),input=el('select','');
   for(const n of values)input.append(new Option(n+' '+unit,String(n)));
   node.append(input);box.append(node);fields[name]=input;
  }
  field('minutes','Conversation inventory',provider==='chatgpt'?[15,30,60,120]:[2,5,15,30,60,120],'min');
  if(provider==='chatgpt')field('configHours','Account, workspace and schedules',[24,48,72],'hours');
  save.type='button';save.disabled=true;box.append(info,save);anchor.after(box);
  const t=timing={key,box,save,busy:true,disabled:!editable};
  const load=async()=>{
   const r=(await chrome.storage.local.get(key))[key];
   if(t!==timing)return;
   const times=P.intervals(provider,r);
   fields.minutes.value=String(times.chatsMs/60000);
   if(fields.configHours)fields.configHours.value=String(times.configMs/3600000);
   t.value=r;t.busy=false;save.disabled=t.disabled;
   info.textContent='Conversation filter in Chats · '+(r?.mode==='selected'?'Selected only':'All eligible')+' · '+(r?.excluded?.length||0)+' excluded';
  };
  save.onclick=async()=>{
   if(t!==timing||t.busy||t.disabled)return;
   t.busy=save.disabled=true;
   try{
    await navigator.locks.request(key,async()=>{
     const r=(await chrome.storage.local.get(key))[key];
     if(t!==timing||t.disabled)return;
     if(JSON.stringify(r)!==JSON.stringify(t.value)){await load();throw Error('Settings changed elsewhere. Review and retry.');}
     if(P.restriction(r,{id:'probe'})==='invalid')throw Error('Invalid archive filter.');
     const next=r||{version:1,mode:'except',included:[],excluded:[],from:null};
     for(const [name,input] of Object.entries(fields))next[name]=Number(input.value);
     await chrome.storage.local.set({[key]:next});await load();
     info.textContent+=' · Intervals saved';
    });
   }catch(e){info.textContent=e.message;}finally{t.busy=false;save.disabled=t.disabled;}
  };
  load().catch(e=>{info.textContent=e.message;});
 }
 const api={backgroundSettings,localEditPolicyControl,chatBadge,chatFilter,chatFilters,chatGroups,chatList,fileFilter,fileFilters,fileGroups,fileList,mainLayout,mainView,prepareServiceUI,selectionCount,downloadLabels,documentFormat,bindDocumentFormat,bindDestination,bindDestinationTab,createDestinationController,preferences,configuration,cacheFirst};root.CAEArchiveViews=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
