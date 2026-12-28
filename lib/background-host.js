/* Common Worker composition. Provider identities are resolved from trusted
 * tab metadata, never a signal payload. Commands with write authority are UI-only
 * at the worker ingress. A provider port owns policy and capabilities. */
(function(root){'use strict';
 function create({registry,ports,getTab,workingPorts=[]}){
  const map=new Map();for(const p of ports){if(!p||!registry.get(p.id)||map.has(p.id))throw Error('Invalid background provider port.');map.set(p.id,p);}
  // RETIRE IN C (R04). Share dispatch and lifecycle. Keep the tracked
  // subscriber's alarms, checkpoints and authority distinct from ordinary jobs.
  const tracked=new Map();
  for(const p of workingPorts){
   if(!registry.get(p.id)||tracked.has(p.id)||!p.alarm||[...map.values(),...tracked.values()].some(q=>q.alarm===p.alarm))
    throw Error('Invalid working monitor registration.');
   tracked.set(p.id,p);
  }
  const all=[...map.values(),...tracked.values()];
  async function working(action,{provider,account,tabId},dir){
   const p=tracked.get(provider)||map.get(provider),scope={provider,account,tabId};
   if(!p)throw Error('Working monitor unavailable.');
   if(action==='monitorStart'&&p.unified)throw Error('Use Background archiving in Settings.');
   if(action==='monitorStart'){
    if(!dir)throw Error('Original working folder required.');
    return p.enableTyped({...scope,enrollment:'tracked',development:true},dir);
   }
   if(action==='monitorPause')await p.pause(scope);
   else if(!['monitorStatus','reconnect'].includes(action))throw Error('Invalid working monitor command.');
   const state=await p.inspectCached(account);
   if(action!=='reconnect')return state;
   if(!state.enabled)return null;
   if(!dir)throw Error('Original working folder required.');
   return p.accessReady({...scope,expectedDir:dir});
  }
  const port=id=>map.get(id)||null,requirePort=id=>{const p=port(id);if(!p)throw Error('Background provider unavailable.');return p;};
  async function forTab(id){const t=await getTab(id).catch(()=>null);return t&&!t.discarded?port(registry.resolve(t.url)?.id):null;}
  async function armTab(id){const p=await forTab(id);return p?.armTab?await p.armTab(id):false;}
  async function deliver(p,id,input){if(!p?.hint||input?.schema!==root.CAEBackgroundContract.SCHEMA||input.evidence!=='hint')return {accepted:false,reason:'unsupported_hint'};let event;try{event=root.CAEBackgroundContract.event(input);}catch{return {accepted:false,reason:'invalid_event'};}return p.hint(id,event);}
  async function hint(id,provider,input){const p=await forTab(id);if(!p||p.id!==provider)return {accepted:false,reason:'provider_changed'};return deliver(p,id,input);}
  async function legacySignal(id,message){const p=await forTab(id);if(!p||p.id!==registry.legacy.id||!p.decodeLegacy)return {accepted:false,reason:'provider_changed'};let e;try{e=p.decodeLegacy(message);}catch{return {accepted:false,reason:'invalid_event'};}return e?deliver(p,id,e):{accepted:false,reason:'invalid_id'};}
  async function command(provider,action,options){const p=requirePort(provider);if(!['enable','pause','inspect','resume','accessReady','scanNow','recoverCheckpoint'].includes(action)||typeof p[action]!=='function')throw Error('Background operation unavailable.');
   if(action==='enable'){
    const modes={};for(const name of ['scope','enrollment'])if(Object.hasOwn(options||{},name))modes[name]=options[name];
    root.CAECapabilities.assertOptions(registry.get(provider).capabilityDeclaration,'monitor.chats',modes);
    if(options?.sources===true&&registry.get(provider).capabilityDeclaration.features['monitor.project_sources']?.support!=='implemented')throw Object.assign(Error('Project source monitoring is unavailable.'),{code:'CAPABILITY_MODE_UNAVAILABLE'});
   }
   return p[action](options);}
  function cached(provider,account){
   const p=requirePort(provider);
   if(typeof p.inspectCached==='function')return p.inspectCached(account);
   if(provider===registry.legacy.id)return p.inspect(account);
   throw Error('Cached monitor state unavailable.');
  }
  function startup(){return Promise.allSettled(all.map(p=>Promise.resolve().then(()=>p.startup?.())));}
  function alarm(name){for(const p of all)if(name&&p.alarm===name)return Promise.resolve().then(()=>p.tick());return Promise.resolve();}
  function observeAccess(event){for(const p of map.values())try{p.observeAccess?.(event);}catch{}}
  return Object.freeze({port,command,cached,working,armTab,hint,legacySignal,startup,alarm,observeAccess,capabilities:id=>requirePort(id).capabilities});
 }
 root.CAEBackgroundHostFactory={create};if(typeof module!=='undefined')module.exports={create};
})(globalThis);
