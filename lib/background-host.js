/* Common Worker composition. Provider identities are resolved from trusted
 * tab metadata, never a signal payload. Commands with write authority are UI-only
 * at the worker ingress. A provider port owns policy and capabilities. */
(function(root){'use strict';
 function create({registry,ports,getTab}){
  const map=new Map();for(const p of ports){if(!p||!registry.get(p.id)||map.has(p.id))throw Error('Invalid background provider port.');map.set(p.id,p);}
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
  function startup(){return Promise.allSettled([...map.values()].map(p=>Promise.resolve().then(()=>p.startup?.())));}
  function alarm(name){for(const p of map.values())if(p.alarm===name)return Promise.resolve().then(()=>p.tick());return Promise.resolve();}
  function observeAccess(event){for(const p of map.values())try{p.observeAccess?.(event);}catch{}}
  return Object.freeze({port,command,armTab,hint,legacySignal,startup,alarm,observeAccess,capabilities:id=>requirePort(id).capabilities});
 }
 root.CAEBackgroundHostFactory={create};if(typeof module!=='undefined')module.exports={create};
})(globalThis);
