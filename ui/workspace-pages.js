/* Saved workspace views. DOM, selection and navigation only. Commands and
 * their confirmation belong to the shared workspace controller. */
(function(root){
 'use strict';
 function el(tag,text='',style=''){
  const node=document.createElement(tag);node.textContent=text;
  if(style)node.className=style;
  return node;
 }
 function button(label,run,style='small'){
  const b=el('button',label,style);b.type='button';b.addEventListener('click',run);return b;
 }
 function input(label){
  const q=el('input');q.type='search';q.placeholder=label;q.setAttribute('aria-label',label);return q;
 }
 function select(labels){
  const menu=el('select');
  menu.setAttribute('aria-label',labels[0]);
  labels.forEach((label,i)=>menu.add(new Option(label,i?label:'')));
  return menu;
 }
 function details(title,...items){
  const d=el('details','','archive-filters');d.append(el('summary',title),...items);return d;
 }
 function arrange(section,area,catalog,config,choices){
  if(!['librarySection','configurationSection'].includes(section))return;
  const action=(name,label,style='small')=>{
   const b=area.querySelector('[data-v3-action="'+name+'"]');
   if(label)b.textContent=label;
   b.className=style;return b;
  };
  const bar=el('div','','row');
  if(section==='librarySection'){
   bar.append(action('catalogFiles','Reload saved'),action('saveCatalog','Refresh from provider'));
   const scope=details('Exclusions and background selection',action('catalogExclude','Exclude selected'),
    action('catalogInclude','Allow selected'),action('catalogLimit','Limit background to selected'),
    action('catalogAll','Reset background to all eligible'));
   const extra=details('Inventory and current chat resources',action('inspectCatalog'),action('inspect'),
    choices,action('versions'),action('append'));
   area.replaceChildren(bar,catalog,action('catalogFetch','Archive selected to Vault','primary wide'),scope,extra);
  }else{
   bar.append(action('viewConfig','Reload saved snapshot'),action('liveConfig','Refresh from provider'));
   const more=details('History and export options',action('savedConfig','Download all as TXT'),
    action('configHistory'),action('collection'),action('collectionConfig'),action('changeOutput'));
   area.replaceChildren(bar,config,more);
  }
 }
 function files(view,{rows,token,limited,allowed,eligible,excluded,coverage}){
  const q=input('Search files, folders or Projects'),list=el('div','','group-list'),summary=el('p','','hint');
  const filters=el('div','','filters'),origin=select(['All origins','Uploaded','Generated','Unknown']),
   media=select(['All types','Images','Audio','Video','Other']),area=select(['All locations','Library','Project Sources']),
   status=select(['All files','Linked','Not linked','Available','Excluded','Unavailable','Background list']);
  filters.append(origin,media,area,status);
  const controls=el('div','','row selection-row'),label=el('label','','inline-option'),toggle=el('input');
  toggle.type='checkbox';label.append(toggle,' Select visible');
  const chosen=new Set(),more=button('Show more',()=>{limit+=60;paint();});
  controls.append(label,button('Clear all',()=>{chosen.clear();paint();}));
  const linked=rows.filter(x=>x.linked===true);
  const bytes=linked.every(x=>Number.isSafeInteger(x.size)&&x.size>=0)?linked.reduce((n,x)=>n+x.size,0):null;
  const remaining=rows.filter(x=>x.linked===false&&!x.reason&&!x.excluded).length;
  const scope=(coverage||'Saved')+' inventory · '+rows.length+' files · '+(limited?allowed+' chosen':'All eligible in scope')+
   ' · '+eligible+' eligible · '+excluded+' excluded · '+linked.length+' linked originals'+
   (bytes===null?'':' ('+bytes.toLocaleString()+' B listed, before deduplication)')+
   ' · '+remaining+' available to archive · '+rows.filter(x=>x.reason).length+' unavailable';
  const hint=el('p',scope,'hint');
  let matches=rows,limit=60,shown=[];
  const groups=new Map(),owners=new Map();
  const visible=()=>shown.filter(x=>owners.get(x.key)?.open);
  const hiddenCount=()=>chosen.size-visible().filter(x=>chosen.has(x.key)).length;
  function describe(){
   const visibleRows=visible(),count=visibleRows.filter(x=>chosen.has(x.key)).length;
   const hidden=chosen.size-count;
   toggle.checked=count>0&&count===visibleRows.length;toggle.indeterminate=count>0&&!toggle.checked;toggle.disabled=!visibleRows.length;
   summary.textContent=chosen.size+' selected · '+(hidden?hidden+' hidden. Expand groups or clear selection. ':'')+matches.length+' matches · '+
    (chosen.size>10?'Reduce to 10 for archiving. ':'')+'Changing filters clears selection.';
  }
  function paint(){
   shown=matches.slice(0,limit);list.replaceChildren();
   const closed=new Set([...groups].filter(([,node])=>!node.open).map(([key])=>key));
   groups.clear();owners.clear();
   for(const x of shown){
    const group=[x.library?'Library':'',x.folders,x.projects?'Project Sources · '+(x.project||x.projects):''].filter(Boolean).join(' / ')||'Other';
    if(!groups.has(group)){
     const d=details(group);d.open=!closed.has(group);groups.set(group,d);
     d.addEventListener('toggle',()=>{if(groups.get(group)===d)describe();});list.append(d);
    }
    owners.set(x.key,groups.get(group));
    const row=el('label','','workspace-file'),check=el('input'),body=el('span',x.name);
    check.type='checkbox';check.dataset.catalogChoice='true';check.checked=chosen.has(x.key);
    check.addEventListener('change',()=>{if(check.checked)chosen.add(x.key);else chosen.delete(x.key);describe();});
    const note=[x.origin,x.size==null?'Unknown size':x.size+' B',x.linked?'Linked · saved reference':x.linked===false?'Not linked':'',
     x.reason,x.excluded?'Excluded':'',limited&&x.background?'On background list':''].filter(Boolean).join(' · ');
    body.append(el('small',note,'hint'));row.append(check,body);groups.get(group).append(row);
   }
   if(!shown.length)list.append(el('p','No matching files.','hint'));
   more.hidden=shown.length===matches.length;describe();
  }
  function filter(){
   const term=q.value.trim().toLowerCase();
   matches=rows.filter(x=>{
    const type=/^image\//i.test(x.media)?'Images':/^audio\//i.test(x.media)?'Audio':/^video\//i.test(x.media)?'Video':'Other';
    const condition={'Linked':x.linked===true,'Not linked':x.linked===false,'Available':!x.excluded&&!x.reason,
     'Excluded':x.excluded,'Unavailable':!!x.reason,'Background list':x.background};
    return (!origin.value||origin.value.toLowerCase()===(x.origin||'unknown'))&&(!media.value||media.value===type)&&
     (!area.value||(area.value==='Library'?x.library:x.projects))&&(!status.value||condition[status.value])&&
     [x.name,x.project,x.folders].join(' ').toLowerCase().includes(term);
   });
   chosen.clear();limit=60;paint();
  }
  toggle.addEventListener('change',()=>{
   for(const x of visible())if(toggle.checked)chosen.add(x.key);else chosen.delete(x.key);
   paint();
  });
  q.addEventListener('input',filter);filters.addEventListener('change',filter);
  view.append(hint,q,details('Filters',filters),controls,summary,list,more);view.hidden=false;paint();
  return {token,selected:chosen,rows,hiddenCount};
 }
 function configuration(view,result,download){
  const tabs=el('div','','configuration-tabs'),picker=el('div','','stack'),q=input('Find a saved project'),
   menu=el('select'),text=el('pre','','configuration-text'),title=el('h3'),footer=el('div','','configuration-footer stack');
  menu.setAttribute('aria-label','Project');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Configuration scope');
  const entries=result.sections,projects=entries.filter(s=>s.scope==='project');
  let current=null;
  const md=button('Download Markdown',()=>{if(current)download('md',current);},'primary');
  function display(s){
   current=s;title.textContent=s?.title||'No matching project';text.textContent=s?.body||'';md.disabled=!s;
  }
  function filter(){
   menu.replaceChildren();
   projects.forEach((s,i)=>{if([s.title,s.project].join(' ').toLowerCase().includes(q.value.trim().toLowerCase()))menu.add(new Option(s.title,i));});
   display(projects[menu.value]);
  }
  q.addEventListener('input',filter);menu.addEventListener('change',()=>display(projects[menu.value]));
  picker.append(q,menu);
  for(const [scope,name] of Object.entries({account:'Account',workspace:'Workspace',project:'Projects',schedules:'Schedules'})){
   const section=entries.find(s=>(s.scope||'account')===scope);
   const b=button(name,()=>{
    for(const t of tabs.children){t.classList.toggle('selected',t===b);t.setAttribute('aria-pressed',String(t===b));}
    picker.hidden=scope!=='project';
    if(!picker.hidden)filter();else display(section);
   });
   b.disabled=!section;if(!section)b.title='Not present in this saved snapshot';
   tabs.append(b);
  }
  footer.append(md,button('Download all configuration ZIP',()=>download('zip')));
  view.append(el('p','Partial configuration · '+entries.length+' sections · '+result.saved,'hint'),tabs,picker,title,text,footer);
  view.hidden=false;tabs.querySelector('button:enabled')?.click();
  return id=>{
   const index=projects.findIndex(s=>s.project===id);
   if(index<0){display(null);return;}
   q.value='';tabs.children[2].click();menu.value=String(index);display(projects[index]);
  };
 }
 root.CAEWorkspacePages=Object.freeze({arrange,files,configuration});
})(globalThis);
