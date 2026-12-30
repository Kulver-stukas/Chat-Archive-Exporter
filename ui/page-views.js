/* Page renderers with injected browser actions. Form state is private to one mount. */
(function(root){
 'use strict';
 function workspace(actions,ready){
  const commands=root.CAEPageContract.workspace(actions);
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
   const submit=commands.submitButton();
   submit.dataset.uploadSection=section;
   view.append(submit);
   const selected=()=>items.filter(x=>x.box.checked);
   fileReview={section,groups,current,items,selected,matches:choice=>items.every(x=>x.box.checked===choice.includes(x))};
  }
  let catalogReview=null,configuration=null,chooseProject=null;
  const catalogView=document.createElement('fieldset');
  catalogView.hidden=true;catalogView.style.minWidth='0';
  function clearCatalog(){
   catalogReview=null;catalogView.replaceChildren();catalogView.hidden=true;
  }
  function showCatalog(result){
   clearCatalog();
   if(root.CAEWorkspacePages){catalogReview=root.CAEWorkspacePages.files(catalogView,result);return;}
   // @historical-begin
   const {token,rows,limited,allowed,eligible,excluded}=result;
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
   // @historical-end
  }
  const localList=document.createElement('fieldset'),configView=document.createElement('div');
  localList.hidden=configView.hidden=true;
  let selection=null;
  function clearLocal(){
   selection=null;localList.replaceChildren();localList.hidden=true;
  }
  function clearConfig(){
   configuration=null;chooseProject=null;configView.replaceChildren();configView.hidden=true;
  }
  function showConfig(result){
   clearConfig();configuration=result;
   if(root.CAEWorkspacePages)return chooseProject=root.CAEWorkspacePages.configuration(configView,result,(format,section)=>{
    if(configuration===result&&!configView.hidden&&ready())return commands.downloadConfig(result,format,section);
   });
   // @historical-begin
   const close=document.createElement('button');
   close.type='button';close.textContent='Close saved preview';close.addEventListener('click',clearConfig);
   const md=document.createElement('button');
   md.type='button';md.textContent='Download verified Markdown';
   md.addEventListener('click',async()=>{
    if(configView.hidden||!ready())return;
    await commands.downloadConfig(result);
   });
   configView.append(md,close);
   for(const section of result.sections){
    const details=document.createElement('details'),title=document.createElement('summary'),text=document.createElement('pre');
    details.dataset.configSection='true';title.textContent=section.title;text.textContent=section.body;text.className='configuration-text';
    details.append(title,text);configView.append(details);
   }
   configView.hidden=false;
   // @historical-end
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
  function mount(section,area,buttons,choices){
   const actions=root.CAEPageContract.sections[section];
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
   root.CAEWorkspacePages?.arrange(section,area,catalogView,configView,choices);
  }
  return Object.freeze({mount,resetFiles,filePanel,showFiles,catalogView,clearCatalog,showCatalog,
   localList,configView,clearLocal,clearConfig,showConfig,showLocal,filePanels,
   openProject:id=>chooseProject?.(id),get configuration(){return configuration;},get selection(){return selection;},get fileReview(){return fileReview;},get catalogReview(){return catalogReview;}});
 }
 function chats(model){
  const hint=document.getElementById('chatArchiveHint');
  const retained=model.rows.filter(x=>x.localOnly).length;
  hint.textContent=(model.evidence?model.evidence+' ':'')+(retained?retained+' saved chat(s) awaiting provider verification. ':'')+
    (model.incomplete?'Provider inventory incomplete. ':'')+'Current dialogue contract; graph coverage and unverified originals are reported separately.';
  hint.classList.toggle('hidden',!model.rows.length);
  return root.CAEArchiveViews.chatList(model);
 }
 function current(model){return root.CAEUIMessageList.render(model);}
 root.CAEPageViews=root.CAEPageContract.views({current,chats,workspace});
})(globalThis);
