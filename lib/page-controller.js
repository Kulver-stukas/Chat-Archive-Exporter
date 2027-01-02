/* Browser transport and scoped policy. No DOM. All shell reads share the same vocabulary. */
(function(root){
 'use strict';
 const contract=root.CAEPageContract;
 function reads(send){
   return contract.reads({
     session:(...args)=>send('CAE_STATUS',...args),
     inventory:(...args)=>send('CAE_LIST',...args),
     current:(...args)=>send('CAE_GET_CURRENT_CHAT',...args),
     observation:(...args)=>send('CAE_OBSERVE_CONVERSATION',...args),
     diagnostics:(...args)=>send('CAE_PROVIDER_DIAGNOSTICS',...args)
   });
 }
 function persistent(){
   const state={port:null,requests:new Map(),nextId:1};
  function call(type, data = {}, progress = null, timeoutMs = 150000) {
    if (!state.port) return Promise.reject(new Error('No ChatGPT connection. Use Reconnect.'));
    const id = state.nextId++;
    return new Promise((resolve, reject) => {
      const entry = { resolve, reject, progress, timer: setTimeout(() => {
        state.requests.delete(id); reject(new Error('Export request timed out.'));
      }, timeoutMs) };
      state.requests.set(id, entry);
      try { state.port.postMessage({ ...data, id, type }); }
      catch (error) { clearTimeout(entry.timer); state.requests.delete(id); reject(error); }
    });
  }

   function close(){
    const old=state.port;state.port=null;
    if(old)try{old.disconnect();}catch{}
    for (const pending of state.requests.values()) { clearTimeout(pending.timer); pending.reject(new Error('ChatGPT tab was disconnected.')); }
    state.requests.clear();

   }
   function open(tabId){
    close();
    const activePort=state.port=chrome.tabs.connect(tabId,{name:'CAE_API'});
    activePort.onMessage.addListener(msg => {
      if (state.port!==activePort || !msg || !state.requests.has(msg.id)) return;
      const entry = state.requests.get(msg.id);
      if (msg.progress) {
        clearTimeout(entry.timer); entry.timer = setTimeout(() => { state.requests.delete(msg.id); entry.reject(new Error('Export request timed out.')); }, 150000);
        entry.progress?.(msg.progress); return;
      }
      clearTimeout(entry.timer);
      state.requests.delete(msg.id);
      if (msg.error) { const error = new Error(msg.error); error.code = msg.errorCode; error.httpStatus = msg.httpStatus; error.retryAfterMs=msg.retryAfterMs; entry.reject(error); }
      else entry.resolve(msg.result);
    });

    return activePort;
   }
   return Object.freeze({open,close,read:reads(call)});
 }
 function rpc(tabId,type,fields={}){return new Promise((resolve,reject)=>{let port,timer,done=false;const finish=(e,v)=>{if(done)return;done=true;clearTimeout(timer);try{port?.disconnect();}catch{}e?reject(e):resolve(v);};try{port=chrome.tabs.connect(tabId,{name:'CAE_API'});timer=setTimeout(()=>finish(Error('Provider request timed out.')),120000);port.onDisconnect.addListener(()=>finish(Error(chrome.runtime.lastError?.message||'Provider disconnected.')));port.onMessage.addListener(m=>{if(m.id!==1||m.progress)return;finish(m.error?Object.assign(Error(m.error),{code:m.errorCode,httpStatus:m.httpStatus,retryAfterMs:m.retryAfterMs}):null,m.result);});port.postMessage({...fields,id:1,type});}catch(e){finish(e);}});}
 async function editPolicy(provider,account,value,edit){
  const r=await root.CAEUIState.archiveCommand('monitoring','edit',{provider,account,base:value??null,edit});
  if(r?.schema!=='cae.monitoring-edit.v1'||r.status!=='saved'||r.kind!==edit.kind)
   throw Error('Monitoring change could not be verified.');
 }

 function policy(){
   const p=root.ChatArchiveSyncPolicy;
   if(!p||!root.chrome?.storage?.local)return null;
   return contract.policy({
    restrictionKey:p.restrictionKey,restriction:p.restriction,editRule:p.editRule,intervals:p.intervals,
    async confirm(provider,base,edit,rows){
     const rule=p.editRule(provider,base,edit);
     const count=rows.filter(c=>p.restriction(rule,c)==='eligible').length;
     return root.CAEUIVaultDialog.ask('Background archive policy',(edit.ids?edit.ids.length+' checked chats (including hidden selections). ':'')+
      count+' of '+rows.length+' loaded chats pass this filter. Existing enrollment still applies. Save for this workspace?');
    },
    read:async key=>(await chrome.storage.local.get(key))[key],commit:editPolicy
   });
 }
 // Scope is checked at dispatch as well as at the UI confirmation boundary.
 function vault(provider,context){
   const store=root.ChatArchiveManualStore;
   function verify(options){
     const c=context();
     if(!c?.verified||!c.accountId||options.provider!==provider||
       options.account!==c.accountId||options.tabId!==c.tabId)
       throw Error('Workspace changed. Review again.');
   }
   return contract.vault({
     workingFolders:store.workingFolders.bind(store),bind:store.bind.bind(store),
     clearPayload:store.clearPayload.bind(store),
     run(options){
       verify(options);
       return chrome.runtime.sendMessage({type:'CAE_WORKING_VAULT',options});
     },
     batch(c){
       verify({provider,account:c.accountId,tabId:c.tabId});
       return chrome.runtime.sendMessage({type:'CAE_WORKING_BATCH_STATUS',provider,account:c.accountId,rootId:c.rootId});
     },
     retained(c){
       const options={provider,account:c.accountId,tabId:c.tabId};
       verify(options);
       return chrome.runtime.sendMessage({type:'CAE_ARCHIVE_JOB',kind:'recovery',action:'inspect',options});
     }
   });
 }
 const profile=id=>root.CAEProviderUIProfiles?.[id]||null;
 function projects(items){
  const paths=root.ChatArchivePaths;
  return items.filter(p=>paths.isProject(p.id)).map(p=>({...p,id:paths.canonical(p.id)}));
 }
 function chat(session,descriptor,c,live,delivery){
  const remote=!live?'unknown':c.archived===true?'archived':c.archived===false?'active':'unknown';
  const base={...profile(descriptor.id).chatView(c,{currency:'unknown',remote,vaultAvailable:!!session?.rootId?.()}),
   requiredCaptureContract:descriptor.dialogueCaptureRevision,selectable:!!delivery,localExport:false};
  return session?.project?.(c,base)||base;
 }
 root.CAEPageController=Object.freeze({reads,persistent,policy,vault,profile,projects,chat,
    hasStore:()=>!!root.ChatArchiveManualStore,
    manualChanged:(changes,provider,account)=>Object.hasOwn(changes,'cae.manual-status.v2.'+provider+'.'+account),
    tab:tabId=>reads((type,data)=>rpc(tabId,type,data)),
    storage:()=>root.CAEManualCommands.boundStorage(root.CAEVaultAccess,root.ChatArchiveManualStore),
    manualChange:changes=>changes['cae.manual-status.v2']
 });
})(globalThis);
