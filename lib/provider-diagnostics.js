/* Bounded, in-memory structural diagnostics. Never record payloads, raw paths,
 * query values, account IDs, error messages, tokens, titles or text. */
(function(root){'use strict';
 const LIMIT=200, routes={
  claude:[[/^\/api\/organizations\/[^/]+\/files\/[^/]+\/contents$/,'/api/organizations/{org}/files/{file}/contents'],[/^\/api\/organizations\/[^/]+\/conversations\/[^/]+\/wiggle\/list-files$/,'/api/organizations/{org}/conversations/{chat}/wiggle/list-files'],[/^\/api\/organizations\/[^/]+\/user_artifacts$/,'/api/organizations/{org}/user_artifacts'],[/^\/api\/frame\/artifacts$/,'/api/frame/artifacts'],[/^\/edge-api\/bootstrap\/[^/]+\/app_start$/,'/edge-api/bootstrap/{org}/app_start'],[/^\/api\/account$/,'/api/account'],[/^\/api\/organizations\/[^/]+$/,'/api/organizations/{org}'],[/^\/api\/organizations\/[^/]+\/chat_conversations_v2$/,'/api/organizations/{org}/chat_conversations_v2'],[/^\/api\/organizations\/[^/]+\/chat_conversations\/[^/]+$/,'/api/organizations/{org}/chat_conversations/{chat}'],[/^\/api\/organizations\/[^/]+\/projects_v2$/,'/api/organizations/{org}/projects_v2'],[/^\/api\/organizations\/[^/]+\/projects\/[^/]+$/,'/api/organizations/{org}/projects/{project}'],[/^\/api\/organizations\/[^/]+\/projects\/[^/]+\/(conversations_v2|docs|files)$/,'/api/organizations/{org}/projects/{project}/$1']],
  chatgpt:[[/^\/api\/auth\/session$/,'/api/auth/session'],[/^\/backend-api\/conversations$/,'/backend-api/conversations'],[/^\/backend-api\/conversation\/[^/]+$/,'/backend-api/conversation/{chat}'],[/^\/backend-api\/gizmos\/snorlax\/sidebar$/,'/backend-api/gizmos/snorlax/sidebar'],[/^\/backend-api\/gizmos\/[^/]+\/conversations$/,'/backend-api/gizmos/{project}/conversations'],[/^\/backend-api\/files\/library\/nodes$/,'/backend-api/files/library/nodes'],[/^\/backend-api\/files\/library\/files\/[^/]+\/deep-research$/,'/backend-api/files/library/files/{library_id}/deep-research'],[/^\/backend-api\/files\/download\/[^/]+$/,'/backend-api/files/download/{file}']]
 };
 const operations=new Set(['CAE_RESOURCE_READ','CAE_STATUS','CAE_GET_CHAT','CAE_GET_CURRENT_CHAT','CAE_OBSERVE_CONVERSATION','CAE_LIST','CAE_CONTEXT','CAE_LIBRARY_INVENTORY','CAE_BG_PAGE','CAE_LIBRARY_PAGE','CAE_CONVERSATION_LIFECYCLE','CAE_SOURCE_START','CAE_ASSET_START','CAE_ATTACHMENT_START']);
 const codes=new Set(['WORKSPACE_UNVERIFIED','WORKSPACE_CHANGED','INCOMPLETE_CONTENT','INCOMPLETE_INVENTORY','INVALID_RESPONSE','AUTH_REQUIRED','API_COOLDOWN','SESSION_TIMEOUT','SESSION_INVALID_RESPONSE','NETWORK_ERROR','ZIP_LIMIT','OBSERVATION_STALE','ATTACHMENT_CHANGED','PROVIDER_OPERATION_UNSUPPORTED']);
 const route=(provider,path)=>{const p=typeof path==='string'?path.split(/[?#]/,1)[0]:'';for(const [re,label]of routes[provider]||[]){if(re.test(p))return p.replace(re,label);}return 'other_provider_route';};
 const count=n=>Number.isSafeInteger(n)&&n>=0?Math.min(n,10000000):null;
 const status=n=>Number.isInteger(n)&&n>=100&&n<=599?n:null;
 function structure(type,result){const out={};if(!result||typeof result!=='object')return out;
  if(type==='CAE_STATUS'){out.verified=result.observed===true;out.currentAvailable=!!result.currentId;}
  if(['CAE_GET_CHAT','CAE_GET_CURRENT_CHAT'].includes(type)){out.messages=count(result.messages?.length);out.sourceMessages=Array.isArray(result.messages)?count(new Set(result.messages.map(m=>m.sourceMessageId||m.id)).size):null;out.thinkingBlocks=Array.isArray(result.messages)?count(result.messages.filter(m=>m.role==='thinking').length):null;out.warnings=count(result.warnings?.length);out.complete=typeof result.complete==='boolean'?result.complete:null;for(const k of ['conversation','resources','metadata'])if(typeof result.completeness?.[k]==='boolean')out[k+'Complete']=result.completeness[k];}
  if(type==='CAE_OBSERVE_CONVERSATION'){const g=result.content?.data,p=g?.paths?.find(x=>x.leaf===g.active);out.paths=count(g?.paths?.length);out.sourceMessages=count(p?.sourceNodes?.length);out.messages=count(p?.items?.length);out.dialogueComplete=result.coverage?.dialogue??null;out.referencesComplete=result.coverage?.references??null;out.inventoryComplete=result.coverage?.inventory??null;out.graphComplete=result.coverage?.graph??null;out.activeEvidence=['provider','pending_chain','empty_pending'].includes(g?.activeEvidence)?g.activeEvidence:null;}
  if(type==='CAE_GET_CURRENT_CHAT'){if(['pending','streaming','complete'].includes(result.current?.status))out.currentStatus=result.current.status;out.readOnly=result.current?.readOnly===true;}
  if(['CAE_LIST','CAE_LIBRARY_INVENTORY','CAE_BG_PAGE','CAE_LIBRARY_PAGE'].includes(type)){out.items=count((result.items||result.chats)?.length);out.projects=count(result.projects?.length);out.complete=typeof result.complete==='boolean'?result.complete:null;out.warnings=count(result.warnings?.length);if(result.coverage){out.coverage={};for(const k of ['activeChats','ownedActiveProjects','archivedChats','sharedProjects','archivedProjects'])if(typeof result.coverage[k]==='boolean'||result.coverage[k]===null)out.coverage[k]=result.coverage[k];}}
  if(type==='CAE_CONTEXT'){out.projects=count(result.projects?.length);out.complete=typeof result.complete==='boolean'?result.complete:null;}
  return out;
 }
 function create(provider){let key=null,generation=0,events=[];
  function bind(next){if(typeof next!=='string'||!next)next=null;if(next!==key){key=next;generation++;events=[];}}
  function begin(kind,name){const at=Date.now(),gen=generation;return (error,result,httpStatus)=>{if(gen!==generation)return;const e={kind,name,outcome:error?'error':'ok',httpStatus:status(httpStatus??error?.httpStatus),durationMs:Math.max(0,Math.min(3600000,Date.now()-at))};if(error)e.code=codes.has(error.code)?error.code:status(error.httpStatus)?'HTTP_ERROR':'OTHER_ERROR';if(kind==='operation'&&!error)Object.assign(e,structure(name,result));events.push(e);if(events.length>LIMIT)events.shift();};}
  async function http(path,fn){const finish=begin('http',route(provider,path));try{const r=await fn();finish(r.ok?null:{httpStatus:r.status},null,r.status);return r;}catch(e){finish(e);throw e;}}
  function operation(type){return operations.has(type)?begin('operation',type):()=>{};}
  function snapshot(expected){if(!key||key!==expected)throw Object.assign(Error('Provider diagnostic workspace is not verified.'),{code:'WORKSPACE_CHANGED'});return {schema:'cae.provider-diagnostics.v1',provider,scopeVerified:true,retention:'current verified tab scope; memory only',events:events.map(e=>({...e}))};}
  return Object.freeze({bind,http,operation,snapshot});
 }
 const collectors=new Map();const forProvider=id=>{if(!collectors.has(id))collectors.set(id,create(id));return collectors.get(id);};
 // Project again at the download boundary. Never serialize a transport reply verbatim.
 function report(provider,data){
  if(data?.schema!=='cae.provider-diagnostics.v1'||data.provider!==provider||data.scopeVerified!==true||!Array.isArray(data.events))
   throw Error('Diagnostic scope unavailable.');
  const events=[];
  for(const e of data.events.slice(-LIMIT)){
   if(!e||!['ok','error'].includes(e.outcome))continue;
   const http=e.kind==='http';
   if(!http&&(e.kind!=='operation'||!operations.has(e.name)))continue;
   const item={kind:e.kind,name:http?route(provider,e.name):e.name,outcome:e.outcome,httpStatus:status(e.httpStatus),durationMs:count(e.durationMs)};
   if(e.outcome==='error')item.code=codes.has(e.code)||e.code==='HTTP_ERROR'?e.code:'OTHER_ERROR';
   for(const k of ['messages','items','projects','sourceMessages','thinkingBlocks','warnings'])
    if(count(e[k])!==null)item[k]=count(e[k]);
   for(const k of ['complete','verified','currentAvailable','readOnly','conversationComplete','resourcesComplete','metadataComplete','dialogueComplete','referencesComplete','inventoryComplete','graphComplete'])
    if(typeof e[k]==='boolean'||e[k]===null)item[k]=e[k];
   if(['provider','pending_chain','empty_pending'].includes(e.activeEvidence))item.activeEvidence=e.activeEvidence;
   if(['pending','streaming','complete'].includes(e.currentStatus))item.currentStatus=e.currentStatus;
   if(e.coverage){item.coverage={};for(const k of ['activeChats','ownedActiveProjects','archivedChats','sharedProjects','archivedProjects'])
    if(typeof e.coverage[k]==='boolean'||e.coverage[k]===null)item.coverage[k]=e.coverage[k];}
   events.push(item);
  }
  return {schema:data.schema,provider,scopeVerified:true,events};
 }
 const api=Object.freeze({create,forProvider,route,report});root.CAEProviderDiagnostics=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
