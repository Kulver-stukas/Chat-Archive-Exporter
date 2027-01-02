/* Shared workspace coordinator. Only this layer coordinates the picker,
 * confirmation and authority checks around a live workspace command. */
(function(root){'use strict';
 const $=id=>document.getElementById(id);
 const workingViews=new WeakMap();
 function attachWorkingVault(provider,context,selectedChats,onReady=()=>{}){
  const parent=$('toolsDiagnostics');
  const anchor=$('vaultSettings')||$('currentSection')||parent;
  if(!anchor||!root.CAEPageController.hasStore()||typeof root.showDirectoryPicker!=='function')return;
  if(workingViews.has(anchor))return workingViews.get(anchor);
  const store=root.CAEPageController.vault(provider,context);
  const {downloadBlob,downloadStatus}=root.CAEUIDiagnosticExport||{
   async downloadBlob(blob,name){
    const url=URL.createObjectURL(blob);
    try{return await chrome.downloads.download({url,filename:name,conflictAction:'uniquify'});}
    finally{setTimeout(()=>URL.revokeObjectURL(url),300000);}
   },downloadStatus:(_,label)=>label+' · Download requested.'
  };
  const access=root.CAEVaultAccess.workingAccess(store,provider);
  const box=document.createElement('section');
  const add=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;box.append(el);return el;};
  add('h3','Archive diagnostics and recovery');
  const buttons=[],line=add('p','No v3 folder selected.');
  line.setAttribute('role','status');line.style.overflowWrap='anywhere';
  let binding=null,snapshot=null,busy=false,permission='unverified',project=null;
  const bound=()=>!!binding&&same(binding.context,context());
  async function localRead(action,extra={}){
   const pinned=binding,c=context(),handle=crypto.randomUUID();
   if(!bound())throw Error('Open the working folder first.');
   const valid=()=>binding===pinned&&same(c,context());
   try{
    await store.bind(handle,pinned.dir);
    if(!valid())throw Error('Workspace changed.');
    const reply=await store.run({action,...extra,provider,account:c.accountId,tabId:c.tabId,rootId:pinned.rootId,handle});
    if(!valid()||!reply?.ok||action==='chatEvidence'&&reply.result?.rootId!==pinned.rootId)
     throw Error('Saved data unavailable. Review the current folder.');
    return reply.result;
   }finally{await store.clearPayload(handle);}
  }
  const evidence=root.CAEWorkspaceState?.evidence(ids=>localRead('chatEvidence',{ids}),bound);
  root.chrome?.storage?.onChanged?.addListener?.((changes,area)=>{
   if(area!=='local'||!bound())return;
   const account=binding.context.accountId;
   if(root.CAEPageController.manualChanged?.(changes,provider,account)||
    Object.hasOwn(changes,'cae.background-monitor.v1.working-v3.'+JSON.stringify([provider,account]))||
    Object.hasOwn(changes,root.CAEUIState?.VAULT_CHANGED))evidence?.invalidate();
  });
  const choices=add('select','');choices.setAttribute('aria-label','Saved message or available file');choices.style.maxWidth='100%';
  const workspace=root.CAEPageViews.workspace({
   submitButton:()=>submit,
   async downloadConfig(result,format='md',section=null){
    const block=text=>text.split(/\r?\n/).map(x=>'    '+x).join('\n');
    const text=['# Partial configuration',block(result.saved),...result.sections.map(s=>block(s.title+'\n\n'+s.body))].join('\n\n');
    try{
     const pinned=binding;
     if(!bound()||result!==workspace.configuration)throw Error();
     const content=s=>'# Partial configuration\n\n'+block(result.saved+'\n'+s.title+'\n\n'+s.body);
     const blob=format==='zip'?await root.ChatArchiveZip.makeZip(result.sections.map((s,i)=>({
      path:String(i+1).padStart(3,'0')+'-'+s.scope+'.md',content:content(s)
     }))):new Blob([section?content(section):text],{type:'text/markdown;charset=utf-8'});
     if(!bound()||pinned!==binding||result!==workspace.configuration)throw Error();
     owner='configurationSection';
     const receipt=await downloadBlob(blob,'cae-v3-configuration.'+format);
     report(downloadStatus(receipt,'Verified configuration'));
    }catch{report('Could not download the saved configuration.');}
   }
  },()=>updateAvailability.ready());
  const {resetFiles,showFiles,catalogView,clearCatalog,showCatalog,
   localList,clearLocal,clearConfig,showConfig,showLocal}=workspace;
  const badgeKey=()=>binding&&'cae.trash.new.'+JSON.stringify([provider,binding.context.accountId,binding.rootId]);
  function paintBadge(value){
   const mark=document.getElementById('trashNewMark');
   mark?.classList?.toggle('hidden',!value);
   const button=document.getElementById('openTrash');
   if(button){button.title=value?'Trash · new local items':'Trash';button.setAttribute('aria-label',button.title)}
  }
  async function badge(value,reviewed){
   const key=badgeKey(),area=root.chrome?.storage?.local;
   if(!key||!area)return;
   try{
    if(value===undefined)value=(await area.get(key))[key];
    else if(!value){
     const latest=(await area.get(key))[key];
     if(latest&&latest!==true&&latest!==reviewed)return;
     await area.remove(key);
    }
    if(key===badgeKey())paintBadge(value);
   }catch{}
  }
  root.chrome?.storage?.onChanged?.addListener((changes,area)=>{
   const key=badgeKey();if(area==='local'&&key&&changes[key])paintBadge(changes[key].newValue);
  });
  function reset(){paintBadge(false);project=null;evidence?.clear();clearConfig();clearLocal();clearCatalog();resetFiles();snapshot=null;choices.replaceChildren();choices.hidden=true;}
  reset();
  const same=(a,b)=>a?.verified&&b?.verified&&a.tabId===b.tabId&&a.accountId===b.accountId&&a.epoch===b.epoch;
  // Each command has one owner. The file submit button travels with its review.
  const groups=root.CAEPageContract.sections;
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
      const request=store.run({
       action,provider,account:c.accountId,tabId:c.tabId,handle,rootId:saved.rootId});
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
      await remember(null);binding=null;permission='no_handle';accessLabel('');reset();report('Folders forgotten. Background subscriptions unchanged.');return;
     }
     if(action==='batchStatus'){
      const reply=await timed(store.batch({...c,rootId:binding?.rootId}),5000,'Status unavailable. Inspect before retry.');
      if(!same(c,context()))throw Error('Workspace changed.');
      report('Last workspace batch · '+JSON.stringify(reply?.progress||{state:'unknown'}));return;
     }
     const fresh=['initialize','open','reconnect'].includes(action);
     if(!fresh&&!same(binding?.context,c))throw Error('Open the v3 folder in Settings first.');
     let dir=binding?.dir,file,placement,saved,destination,checkChoices;
     const changing=action==='trashMove'||action==='trashRestore';
     if(action==='viewConfig')clearConfig();
     if(action==='catalogFiles'){clearCatalog();placement={placements:true};}
     if(action==='savedConfig')placement={localOnly:true};
     if(action==='trashReview'||fresh)clearLocal();
     if(fresh)clearConfig();
     if(changing){
      const review=workspace.selection,keys=review?[...review.selected]:[],move=action==='trashMove';
      if(!keys.length||keys.length>20||review.rows.some(x=>review.selected.has(x.key)&&x.trashed===move))
       throw Error('Select 1–20 saved items to move or 1–20 Trash items to restore.');
      if(!await ask((move?'Move ':'Restore ')+keys.length+' local items in '+dir.name+'? Only local visibility changes. No provider changes or byte deletion.')){report('Cancelled.');return;}
      checkChoices=()=>{
       if(review!==workspace.selection||keys.length!==review.selected.size||keys.some(k=>!review.selected.has(k)))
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
      const f=workspace.fileReview;
      if(!f||section!==f.section)throw Error('Review saved uploads here first.');
      const chosen=f.selected();
      const bytes=chosen.reduce((n,x)=>n+x.file.size,0);
      if(!chosen.length||chosen.length>10||bytes>64*1024*1024)throw Error('Choose 1–10 files up to 64 MiB total.');
      const review=f.groups.map(g=>({chatId:g.chatId,token:g.token,keys:chosen.filter(x=>x.g===g).map(x=>x.file.key)})).filter(x=>x.keys.length);
      if(!await ask('Fetch '+chosen.length+' selected originals ('+bytes+' B) for '+review.length+' saved paths into '+dir.name+'?'))return;
      checkChoices=()=>{
       if(f!==workspace.fileReview||!f.matches(chosen))throw Error('File selection changed.');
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
      const review=workspace.catalogReview,keys=review?[...review.selected]:[],fetch=action==='catalogFetch';
      const limit=action==='catalogLimit',all=action==='catalogAll';
      if(!review)throw Error('Review catalog originals first.');
      if(review.hiddenCount?.())throw Error('Expand groups with selected files or clear selection.');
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
       if(workspace.catalogReview!==review||review.hiddenCount?.()||JSON.stringify(keys)!==JSON.stringify([...review.selected]))
        throw Error('File selection changed. Review again.');
      };
      placement={keys,token:review.token,confirmed:true};
     }
     if(action==='saveCatalog'){
      if(!await ask('Scan Library and Project Sources for this workspace and save metadata to '+dir.name+'? Includes file and project names across the workspace, independent of the selected chats. No file downloads or monitoring.'))return;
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
     if(action==='restore')reset();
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
     const request=store.run({
      provider,account:c.accountId,tabId:c.tabId,action:action==='reconnect'?'open':changing?'trashChange':action==='trashReview'?'workspaceReview':action,handle,file,
      rootId:fresh?saved?.rootId:binding?.rootId,operationId,...placement});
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
        const r=await store.batch({...c,rootId:binding?.rootId});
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
     if(action==='liveConfig'||action==='saveCatalog'||['catalogFetch','catalogInclude','catalogExclude','catalogLimit','catalogAll'].includes(action)){
      const config=action==='liveConfig';
      if(config)clearConfig();else clearCatalog();
      try{
       if(config)showConfig(await localRead('viewConfig'));
       else showCatalog(await localRead('catalogFiles',{placements:true}));
      }catch{
       report('Operation returned '+r.state+'. Reload the saved snapshot to verify.');return;
      }
     }
     if(action==='workspaceReview'||action==='trashReview'){
      if(action==='trashReview'){showLocal(r);await badge(false,r.trashRevision)}
      report('Vault v3 · '+r.chats+' saved chats · '+r.files+' current catalog originals · '+r.trashed+' in local Trash');return;
     }
     if(changing){
      await badge();
      visited.delete('librarySection');evidence?.invalidate();clearCatalog();clearLocal();report('Local items '+r.state+' · '+r.count+'. Review again to refresh the list.');return;
     }
     if(action==='liveConfig'){
      report('Partial configuration · '+r.state+' · '+r.sections+' sections · '+r.saved);return;
     }
     if(action==='configHistory'){
      report(r.total?r.total+' saved revisions · '+r.recent.map(x=>'#'+x.generation+' '+(x.saved||'Time unavailable')).join(' · '):'No saved revisions.');return;
     }
     if(action==='viewConfig'){
      showConfig(r);if(project){workspace.openProject(project);project=null;}report('Verified partial configuration · '+r.sections.length+' sections · '+r.saved);return;
     }
     if(reviewing){
      showFiles(section,r.groups,action==='reviewUploads');
      report('Choose files below. Current file choices and chat restrictions apply. No originals fetched.');return;
     }
     if(action==='catalogFiles'){
      showCatalog(r);report('Select up to 10 files to archive.');return;
     }
     if(action==='catalogFetch'){
      report('Vault v3 · '+r.state+' · '+r.verified+' verified · '+r.newBlobs+' new blobs · '+r.reused+' reused · '+
       r.existing+' already linked · '+r.remaining+' remaining'+(r.code?' · '+r.code+' · Review again before retry.':''));return;
     }
     if(action==='catalogLimit'||action==='catalogAll'){
      report('Background scope saved · '+r.state+(r.count?' · '+r.count:'')+'. Enable originals in Settings and confirm the count.');return;
     }
     if(action==='catalogExclude'||action==='catalogInclude'){
      report('Catalog selection '+r.state+' · '+r.count+'.');return;
     }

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
     let reminder='';
     if(fresh){
      reset();
      if(saved&&saved.rootId!==r.rootId){binding=null;throw Error('Saved root changed. Reconnect refused.');}
      visited.clear();binding={dir,context:c,rootId:r.rootId,collection:saved?.output||null};void badge();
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
    }catch(e){
     line.textContent=e.name==='AbortError'?'Cancelled.':e.message;}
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
  control('liveConfig','Save live configuration','Read the available provider settings and project instructions.');
  control('initialize','Initialize empty folder','Create an isolated v3 marker in a new, empty directory.');
  control('open','Open existing v3','Verify a previously initialized v3 directory without changing the normal Vault.');
  control('save','Save to Vault v3','Save the active path and eligible uploads.');
  control('inspect','Inspect saved path','Verify the saved revision and list message placements and supported files.');
  control('versions','Fetch Frame versions and extracted text','Fetch up to 10 eligible representations, 16 MiB each and 64 MiB total. Mutable outputs require individual workspace.selection.');
  control('reviewUploads','Review saved uploads','List eligible originals of the saved current path. No file downloads.');
  control('reviewSelected','Review selected chats’ uploads','List eligible originals from up to 30 selected saved paths.');
  control('uploads','Fetch selected originals','Queue only checked files. Maximum 10 originals, 16 MiB per file and 64 MiB total. Check Monitor for results.');
  control('append','Add selected representation','Fetch a verified file or select a local copy up to 16 MiB. The saved conversation stays unchanged.');
  for(const [format,title] of [['md','Obsidian Markdown'],['html','Offline HTML']]){
   control('readable',title,'Render the inspected revision to a separate folder. Existing edits require review.',format);
  }
  control('configHistory','Configuration history','Verify up to ten recent v3 configuration revisions and show their save times.');
  control('collectionConfig','Build collection with configuration','Include the latest saved v3 configuration in offline HTML and Markdown. Earlier files remain.');
  control('collection','Build collection','Choose a separate folder for main.html, Markdown, HTML and verified attachments of current saved paths. Older outputs remain.');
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
   const disconnect=(value,retry,state=retry?'error':'no_handle')=>{
    if(!valid())return;
    owner='vaultSettings';binding=null;permission=state;reset();accessLabel(value,retry);
    report(value?'Vault v3 · '+value:'Initialize an empty folder or open an existing v3 first.');
    updateAvailability(false);
   };
   try{
    const saved=await access.inspect(c.accountId,binding?.dir);
    if(!valid())return;
    if(!saved.dir||!saved.rootId){disconnect('',false);return;}
    const {dir,rootId}=saved;
    if(binding&&(binding.rootId!==rootId||!await sameDir(dir,binding.dir))){
     disconnect('binding changed',true);return;
    }
    if(!valid())return;
    const observed=saved.permission.state;
    if(observed!=='granted'){disconnect(dir.name+' · '+observed,true,observed);return;}
    const handle=crypto.randomUUID();
    await store.bind(handle,dir);
    const clear=async()=>{try{await store.clearPayload(handle);}catch{}};
    let request;
    try{
     if(!valid())return;
     request=Promise.resolve(store.run({
      provider,account:c.accountId,tabId:c.tabId,action:'open',passive:true,handle,rootId}));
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
     reset();binding={dir,rootId,context:{...c},collection:latest.output||null};void badge();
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
  for(const section of Object.keys(groups)){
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
   workspace.mount(section,area,buttons,choices);
   if(section==='vaultSettings'&&root.chrome?.runtime?.sendMessage){
    const box=document.createElement('fieldset'),legend=document.createElement('legend'),status=document.createElement('p');
    legend.textContent='Readable Vault · local mirror';box.append(legend);
    const option=text=>{const label=document.createElement('label'),input=document.createElement('input');
     input.type='checkbox';label.append(input,' '+text);box.append(label);return input};
    function select(items){
     const el=document.createElement('select');
     for(const [value,text] of items){const opt=document.createElement('option');opt.value=value;opt.textContent=text;el.append(opt)}
     box.append(el);return el;
    }
    const mode=select([['full','Full mirror · includes private configuration'],['selective','Selective mirror']]);
    const format=select([['both','HTML + Markdown'],['md','Markdown pages'],['html','HTML pages']]);
    const projects=document.createElement('input');projects.placeholder='Project IDs, @unassigned (blank = all)';box.append(projects);
    const flags={chats:option('Conversations'),uploads:option('Uploads'),generated:option('Generated files'),library:option('Standalone Library'),sources:option('Project sources'),instructions:option('Project instructions'),config:option('Global configuration')};
    mode.onchange=()=>{for(const input of [projects,...Object.values(flags)])input.disabled=mode.value==='full'};
    mode.onchange();
    const note=document.createElement('p');
    note.textContent='Chrome remembers the folders. Choose Allow on every visit if offered for background access. Check Status before changing a mirror. Enable applies the displayed options to the selected folder. Use a dedicated empty folder for a new mirror. Updates every two minutes while Chrome runs. Removed copies stay in .retired. Local edits stop updates.';
    box.append(note);
    for(const [action,text] of [['enable','Enable mirror…'],['status','Status'],['refresh','Update now'],['disable','Disable']]){
     const b=document.createElement('button');b.type='button';b.className='small';b.textContent=text;
     b.onclick=async()=>{
      const c=context(),pin=binding;
      if(!c?.verified||(!['status','disable'].includes(action)&&!same(pin?.context,c))){status.textContent='Connect the workspace and Working Vault first.';return}
      let handle;box.disabled=true;
      try{
       if(action==='enable'){
        if(mode.value==='full'&&!root.confirm('Project all saved chats, available files, project instructions and private configuration into this local folder?'))return;
        const out=await root.showDirectoryPicker({mode:'readwrite',id:'cae-mirror'});
        if(!same(c,context())||pin!==binding)throw Error('Workspace changed.');
        handle=crypto.randomUUID();await store.bind(handle,out);
       }
       status.textContent='Checking…';
       const result=await root.chrome.runtime.sendMessage({type:'CAE_MIRROR',options:{provider,account:c.accountId,tabId:c.tabId,rootId:pin?.rootId,action,handle,mode:mode.value,format:format.value,projects:projects.value,...Object.fromEntries(Object.entries(flags).map(([k,v])=>[k,v.checked]))}});
       if(same(c,context())&&result.policy){
        mode.value=result.policy.mode;format.value=result.policy.format;projects.value=result.policy.projects.join(', ');
        for(const [k,v] of Object.entries(flags))v.checked=result.policy[k];
        mode.onchange();
       }
       status.textContent=same(c,context())?result.state+(result.residual?' · private backups retained':'')+(result.state==='WAITING_FOR_ACCESS'?' · Working '+result.sourceAccess+' · Mirror '+result.outputAccess+' · Manage mirrors to restore access':'')+(result.last?' · last success '+new Date(result.last).toLocaleString()+' · '+result.written+' written':''):'Workspace changed.';
      }catch{status.textContent='Cancelled or unavailable. Check mirror status.'}
      finally{box.disabled=false;if(handle)await store.clearPayload(handle)}
     };
     box.append(b);
    }
    status.setAttribute('role','status');box.append(status);area.append(box);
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
      const r=await store.retained(c);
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
  // Opening a page reads only the saved snapshot. No provider or write
  // command is invoked on route change, focus or reconnection.
  const visited=new Set();
  function populate(){
   if(!bound()){visited.clear();return;}
   if(busy||document.visibilityState==='hidden')return;
   for(const [section,action] of [['librarySection','catalogFiles'],['configurationSection','viewConfig']]){
    const host=$(section);
    if(!host?.isConnected||host.hidden||host.classList.contains('hidden'))continue;
    if(visited.has(section))continue;
    visited.add(section);
    if(action==='catalogFiles'?workspace.catalogReview:workspace.configuration)continue;
    void handlers.get(action)();break;
   }
  }
  if(root.MutationObserver){
   const watch=new MutationObserver(populate);
   for(const id of ['librarySection','configurationSection']){
    const host=$(id);if(host)watch.observe(host,{attributes:true,attributeFilter:['class','hidden']});
   }
  }
  let lastReady=false,heldScope,lastAccess;
  let syncBatch;
  function updateAvailability(auto=true){
   syncBatch?.();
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
   if(!ready&&workspace.catalogReview)clearCatalog();
   if(binding&&!ready&&!busy){owner='vaultSettings';binding=null;reset();line.textContent='Workspace changed. Open the corresponding v3 folder.';}
   for(const b of buttons){
    const independent=['initialize','open','reconnect','accessProbe','forget','batchStatus'].includes(b.dataset.workingVault);
    b.disabled=busy||(!ready&&!independent);
    if(b.dataset.v3Action&&!independent)b.hidden=!ready;
   }
   if(!ready&&!binding&&line.textContent==='No v3 folder selected.')line.textContent='Initialize an empty folder or open an existing v3 first.';

   report(line.textContent);
   const enabled=!!ready&&!busy;
   const actual=ready?'granted':permission;
   if(lastReady!==enabled||lastAccess!==actual){
    lastReady=enabled;lastAccess=actual;Promise.resolve().then(onReady);
   }
   if(!ready)visited.clear();
   if(enabled)Promise.resolve().then(populate);
   if(auto===true&&!busy&&!binding&&c?.verified&&!same(attempted,c))void readback(c);
  }
  updateAvailability.ready=()=>!!binding&&!busy&&same(binding.context,context());
  updateAvailability.rootId=()=>updateAvailability.ready()?binding.rootId:null;
  const monitor=$('manualActivity');
  if(monitor&&root.CAEUI1?.live&&document.body.dataset.surface==='panel'){
   const host=document.createElement('section');
   host.id='ui1Batch';monitor.append(host);
   const lang=root.navigator?.language?.startsWith('ru')?'ru':'en';
   syncBatch=root.CAEUI1.mountBatch(host,root.CAEUI1.live(provider,context,updateAvailability.rootId,store),lang,'live');
  }
  updateAvailability.permission=()=>bound()?'granted':permission;
  updateAvailability.evidence=evidence;
  updateAvailability.openProject=id=>{
   if(!bound())return;
   if(workspace.configuration)workspace.openProject(id);
   else{project=id;visited.delete('configurationSection');}
  };
  updateAvailability.save=mode=>handlers.get(mode==='current'?'save':'selected')();
  updateAvailability();
  parent?.append(box);workingViews.set(anchor,updateAvailability);return updateAvailability;
 }
 function connect(options){
  const {descriptor,context,selectedChats,onVaultReady}=options;
  const workspace=attachWorkingVault(descriptor.id,context,selectedChats,onVaultReady);
  let diagnostics;
  try{diagnostics=root.CAEProviderTools?.attach({...options,workspace});}catch{options.status('Diagnostics unavailable.');}
  if(!workspace)return diagnostics;
  const evidence=workspace.evidence;
  return root.CAEPageContract.session({
   sync(){workspace();diagnostics?.sync();},ready:workspace.ready,rootId:workspace.rootId,
   save:workspace.save,permission:workspace.permission,openProject:workspace.openProject,
   observe:(...args)=>evidence?.observe(...args),project:(c,p)=>evidence?.project(c,p)||p,
   verifyRevision:(...args)=>evidence?.verifyRevision(...args),summary:()=>evidence?.summary()||'',refreshEvidence:()=>evidence?.invalidate()
  });
 }
 root.CAEWorkspaceController=Object.freeze({attach:attachWorkingVault,connect});
})(globalThis);
