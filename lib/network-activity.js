/* Browser request lifecycle observer. Only method/URL/status metadata reaches
 * passive provider rules; no body/header access, hooks, blocking or requests.
 * A normalized hint fans out to independent Current and monitor subscribers. */
(function(root){'use strict';
 function create({webRequest,registry,profiles,contract,publish,lifecycle=null,now=()=>Date.now()}){
  const registrations=[],seen=new Map(),deletions=new Map();let installed=false;
  const eligible=Object.values(profiles).filter(p=>registry.get(p.id)&&typeof p.request==='function'&&Array.isArray(p.requestUrls));
  const urls=[...new Set(eligible.flatMap(p=>[...p.requestUrls,...(lifecycle&&Array.isArray(p.deletionUrls)?p.deletionUrls:[])]))];
  // Separate worker-only channel: a content-script hint cannot supply this
  // evidence. Match request ID, tab, document and exact parsed identity.
  function observeDeletion(phase,details,provider,observation){
   const at=now(),key=provider.id+'|'+details.tabId+'|'+String(details.requestId);
   for(const [k,r]of deletions)if(r.expires<=at)deletions.delete(k);
   if(phase==='start'){
    if(deletions.has(key))return;
    if(deletions.size>=128)deletions.delete(deletions.keys().next().value);
    const scope=Promise.resolve().then(()=>lifecycle.prepare(details.tabId,provider.id,observation)).catch(()=>null);
    deletions.set(key,{scope,observation,documentId:details.documentId??null,expires:at+120000});return;
   }
   const r=deletions.get(key);if(!r)return;deletions.delete(key);
   if(phase!=='complete'||![200,204].includes(details.statusCode)||r.documentId!==(details.documentId??null)||r.observation.id!==observation.id||r.observation.organizationId!==observation.organizationId)return;
   r.scope.then(scope=>scope&&lifecycle.complete(details.tabId,provider.id,observation,scope,at)).catch(()=>{});
  }
  function observe(phase,details){
   if(!Number.isInteger(details?.tabId)||details.tabId<0||details.frameId!==0)return;
   const provider=registry.resolve(details.url),initiator=registry.resolve(details.initiator);
   // Requests from extension/background/embedded documents cannot trigger reads.
   if(!provider||initiator?.id!==provider.id)return;
   const profile=profiles[provider.id];if(typeof profile?.request!=='function')return;
   if(lifecycle&&typeof profile.deletion==='function'){
    let deletion;try{deletion=profile.deletion({url:details.url,method:details.method});}catch{return;}
    if(deletion){observeDeletion(phase,details,provider,deletion);return;}
   }
   let input;try{input=profile.request({url:details.url,method:details.method,phase,statusCode:details.statusCode});}catch{return;}
   if(!input)return;
   const at=now();for(const [key,until]of seen)if(until<=at)seen.delete(key);
   const key=provider.id+'|'+details.tabId+'|'+String(details.requestId)+'|'+phase;
   if(seen.has(key))return;
   if(seen.size>=256)seen.delete(seen.keys().next().value);
   seen.set(key,at+10*60000);
   let event;try{event=contract.event({...input,action:'activity',evidence:'hint',at});}catch{return;}
   Promise.resolve().then(()=>publish(details.tabId,provider.id,event)).catch(()=>{});
  }
  function install(){
   if(installed||!urls.length||!webRequest)return false;
   try{
    for(const [name,phase]of [['onBeforeRequest','start'],['onCompleted','complete'],['onErrorOccurred','error']]){
     const source=webRequest[name];if(typeof source?.addListener!=='function')throw Error('Request observation unavailable.');
     const fn=d=>observe(phase,d);source.addListener(fn,{urls,types:['xmlhttprequest']});registrations.push([source,fn]);
    }
    installed=true;return true;
   }catch{dispose();return false;}
  }
  function dispose(){for(const [source,fn]of registrations)try{source.removeListener(fn);}catch{}registrations.length=0;seen.clear();deletions.clear();installed=false;}
  return Object.freeze({install,dispose,observe});
 }
 root.CAENetworkActivity=Object.freeze({create});
})(globalThis);
