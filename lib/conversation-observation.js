/* Common admitted-path graph. Adapters provide only topology and normalized
 * visible branch content, never raw provider payloads. Stable occurrence
 * addresses are distinct from content variants and selected path. */
(function(root){'use strict';
 const A=()=>root.CAEArtifactObservation||(typeof require==='function'?require('../contracts/artifact-observation.js'):null);
 const KIND='cae.conversation',MESSAGE='cae.conversation.message',EDGE='cae.conversation.visible_predecessor',MAX_NODES=12000,MAX_PATHS=24,MAX_STEPS=40000;
 const fail=(m,code='INCOMPLETE_CONTENT')=>{throw Object.assign(Error(m),{code});};
 const tri=x=>typeof x==='boolean'?x:null;
 const opaque=x=>typeof x==='string'&&x.length>0&&x.length<=512&&!/[\x00-\x1f\x7f]/.test(x);
 const cmp=(a,b)=>a<b?-1:a>b?1:0;
 const pick=(x,keys)=>Object.fromEntries(keys.filter(k=>x[k]!==undefined).map(k=>[k,x[k]]));
 const copy=x=>JSON.parse(JSON.stringify(x));
 function selectPaths(rows,active,scope){
  if(!['selected_path','observed_graph'].includes(scope))fail('Invalid observation scope.','OBSERVATION_SCOPE');
  if(!opaque(active)||!Array.isArray(rows)||rows.length>MAX_NODES)fail('Active branch unavailable or node limit reached.');
  const byId=new Map(),hasChild=new Set();let malformed=false;
  for(const r of rows){if(!r||!opaque(r.id)||byId.has(r.id))fail('Invalid or duplicate source node.');byId.set(r.id,r);if(r.parentId!==null){if(opaque(r.parentId))hasChild.add(r.parentId);else malformed=true;}}
  function path(leaf){const ids=[],seen=new Set();let at=leaf;while(at!==null){const r=byId.get(at);if(!r||seen.has(at)||ids.length>=MAX_NODES)fail('Branch has a cycle or missing ancestor.');seen.add(at);ids.push(at);at=r.parentId;}return ids.reverse();}
  const selected=path(active),paths=[{leaf:active,nodes:selected}],visited=new Set(selected);let steps=selected.length;
  if(scope==='selected_path')return {paths,admittedGraphComplete:null};
  const leaves=[...byId.keys()].filter(id=>id!==active&&!hasChild.has(id)).sort(cmp);let bounded=leaves.length>=MAX_PATHS;
  for(const leaf of leaves.slice(0,MAX_PATHS-1)){try{const ids=path(leaf);if(steps+ids.length>MAX_STEPS){bounded=true;break;}steps+=ids.length;paths.push({leaf,nodes:ids});for(const id of ids)visited.add(id);}catch{malformed=true;}}
  return {paths,admittedGraphComplete:!bounded&&!malformed&&visited.size===byId.size};
 }
 function message(m){
  if(!m||!opaque(m.id)||!['user','assistant','thinking'].includes(m.role)||typeof m.content!=='string')fail('Invalid normalized message.');
  const out=pick(m,['id','sourceMessageId','parentId','role','blockType','content','textContent','time','model','duration','legacyOmitted','selectionOnly','groupOrder','identityEvidence']);
  // References only; no transfer URLs, auth material or provider-local locators.
  out.attachments=(Array.isArray(m.attachments)?m.attachments:[]).map(x=>pick(x,['key','messageId','fileId','resourceId','name','origin','sizeBytes','mimeType','mediaClass','relationship']));
  if(Array.isArray(m.structuredBlocks))out.structuredBlocks=m.structuredBlocks.filter(x=>['markdown','native_document'].includes(x?.type)).map(x=>pick(x,['type','kind','providerDocumentId','title','format','text','contentType','observationId']));
  if(Array.isArray(m.visibleToolActivity))out.visibleToolActivity=m.visibleToolActivity.filter(x=>x?.visibility==='user_visible').map(x=>({...pick(x,['operationId','visibility','status','language','toolLabel','code']),outputs:(x.outputs||[]).map(o=>pick(o,['kind','text']))}));
  return copy(out);
 }
 function capture({identity,topology,active,scope='selected_path',decode,relations=[]}){
  const a=A();a.identity(identity);if(identity.kind!==KIND||typeof decode!=='function')fail('Conversation observation decoder required.');
  const plan=selectPaths(topology,active,scope),elements=new Map(),edges=new Map(),paths=[];let metadata=null,providerUpdated=null,admitted=plan.admittedGraphComplete,budget=0;
  for(const p of plan.paths){
   let c;try{c=decode(p.leaf,p.nodes);if(c?.id!==identity.artifactId||c.branchNode!==p.leaf||!Array.isArray(c.messages))fail('Decoded branch identity differs.');}catch(e){if(p.leaf===active)throw e;admitted=false;continue;}
   const seen=new Set(),allowed=new Set(p.nodes),items=[],pending=[],sourceNodes=[];let bytes=0;
   try{for(const raw of c.messages){const m=message(raw),source=m.sourceMessageId||m.id;
    if(!allowed.has(source)||seen.has(m.id))fail('Occurrence outside admitted source path.');seen.add(m.id);
    const id='message-'+a.digest([source,m.id]),v=a.digest(m);bytes+=JSON.stringify(m).length;
    if(budget+bytes>a.MAX_JSON/2)fail('Observed graph text limit.','OBSERVATION_LIMIT');
    pending.push({id,source,messageId:m.id,variant:{id:v,value:m}});items.push({elementId:id,variantId:v});if(sourceNodes.at(-1)!==source)sourceNodes.push(source);
   }if(!items.length||new Set(sourceNodes).size!==sourceNodes.length)fail('No unambiguous admitted messages on branch.');}catch(e){if(p.leaf===active)throw e;admitted=false;continue;}
   budget+=bytes;
   for(const m of pending){let e=elements.get(m.id);if(!e){e={id:m.id,type:MESSAGE,version:1,requiredFor:[],data:{sourceId:m.source,messageId:m.messageId,variants:[]}};elements.set(m.id,e);}if(!e.data.variants.some(v=>v.id===m.variant.id))e.data.variants.push(m.variant);}
   // Visible predecessor, not an invented raw parent or hidden node.
   for(let i=1;i<items.length;i++){const from=items[i-1].elementId,target=items[i].elementId,id='edge-'+a.digest([from,target]);if(!edges.has(id))edges.set(id,{id,type:EDGE,version:1,requiredFor:[],ownership:'provider',from,target:{kind:'local',elementId:target},data:{evidence:'ordered_normalized_path'}});}
   const coverage={dialogue:tri(c.completeness?.conversation),references:tri(c.resourceReferencesComplete),metadata:tri(c.completeness?.metadata)};
   paths.push({leaf:p.leaf,items,sourceNodes,coverage});
   if(p.leaf===active){metadata=copy(pick(c,['title','source','created','updated','projectId','projectName','gptId','gptName','archived','archiveStateKnown','archiveObserved','projectMembershipKnown']));providerUpdated=typeof c.updated==='string'?c.updated:null;}
  }
  const chosen=paths.find(p=>p.leaf===active);if(!chosen)fail('Selected branch not captured.');
  paths.sort((x,y)=>cmp(x.leaf,y.leaf));for(const e of elements.values())e.data.variants.sort((x,y)=>cmp(x.id,y.id));
  return validate(a.make({identity,content:{type:KIND,version:1,data:{scope,active,activeEvidence:'provider',admittedGraphComplete:admitted,paths}},metadata,
   coverage:{dialogue:chosen.coverage.dialogue,graph:scope==='observed_graph'&&admitted===false?false:null,references:chosen.coverage.references,inventory:null,originals:null,metadata:chosen.coverage.metadata},
   elements:[...elements.values()].sort((x,y)=>cmp(x.id,y.id)),relations:[...edges.values(),...relations].sort((x,y)=>cmp(x.id,y.id)),providerUpdated}));
 }
 function validate(doc,expectedIdentity=null){
  const a=A();a.validate(doc,{expectedIdentity});if(doc.identity.kind!==KIND||doc.content.type!==KIND||doc.content.version!==1)fail('Unsupported conversation observation.','OBSERVATION_UNSUPPORTED');
  const g=doc.content.data;if(!g||!['selected_path','observed_graph'].includes(g.scope)||g.activeEvidence!=='provider'||!opaque(g.active)||!Array.isArray(g.paths)||!g.paths.length||g.paths.length>MAX_PATHS||g.scope==='selected_path'&&(g.paths.length!==1||g.admittedGraphComplete!==null)||g.scope==='observed_graph'&&typeof g.admittedGraphComplete!=='boolean')fail('Invalid admitted conversation paths.');
  const byId=new Map(doc.elements.map(e=>[e.id,e])),leaves=new Set();
  for(const p of g.paths){if(!p||!opaque(p.leaf)||leaves.has(p.leaf)||!Array.isArray(p.items)||!p.items.length||p.items.length>MAX_NODES||!Array.isArray(p.sourceNodes)||!p.coverage)fail('Invalid path identity.');leaves.add(p.leaf);const seen=new Set(),sources=[];
   for(const r of p.items){const e=byId.get(r?.elementId);if(!e||e.type!==MESSAGE||e.version!==1||!Array.isArray(e.data?.variants)||seen.has(e.id))fail('Invalid path occurrence.');seen.add(e.id);
    const v=e.data.variants.find(x=>x.id===r.variantId);if(!v||a.digest(v.value)!==v.id||e.id!=='message-'+a.digest([e.data.sourceId,e.data.messageId])||v.value.id!==e.data.messageId||(v.value.sourceMessageId||v.value.id)!==e.data.sourceId||a.canonical(message(v.value))!==a.canonical(v.value))fail('Invalid occurrence revision.');
    if(sources.at(-1)!==e.data.sourceId)sources.push(e.data.sourceId);
   }
   if(a.canonical(sources)!==a.canonical(p.sourceNodes)||new Set(sources).size!==sources.length||['dialogue','references','metadata'].some(k=>p.coverage[k]!==null&&typeof p.coverage[k]!=='boolean'))fail('Invalid path evidence.');
  }
  if(!leaves.has(g.active))fail('Active path unavailable.');
  const p=g.paths.find(x=>x.leaf===g.active);
  if(doc.coverage.dialogue!==p.coverage.dialogue||doc.coverage.references!==p.coverage.references||doc.coverage.metadata!==p.coverage.metadata||doc.coverage.graph!==(g.scope==='observed_graph'&&g.admittedGraphComplete===false?false:null)||doc.coverage.inventory===true||doc.coverage.originals===true)fail('Unsupported positive observation coverage.');
  return doc;
 }
 function project(doc,{leaf=null,expectedIdentity=null}={}){
  const a=A();validate(doc,expectedIdentity);a.requireKnown(doc,'project_conversation',(t,v)=>v===1&&[MESSAGE,EDGE].includes(t));
  const g=doc.content.data,p=g.paths.find(x=>x.leaf===(leaf??g.active));if(!p)fail('Requested path was not observed.','SELECTION_CHANGED');
  const byId=new Map(doc.elements.map(e=>[e.id,e]));
  return {...copy(pick(doc.metadata,['title','source','created','updated','projectId','projectName','gptId','gptName','archived','archiveStateKnown','archiveObserved','projectMembershipKnown'])),id:doc.identity.artifactId,branchNode:p.leaf,messages:p.items.map(r=>message(byId.get(r.elementId).data.variants.find(v=>v.id===r.variantId).value)),warnings:p.coverage.dialogue===true?[]:['Selected dialogue completeness is not established.'],complete:false,completeness:{conversation:p.coverage.dialogue,resources:null,metadata:p.coverage.metadata},resourceReferencesComplete:p.coverage.references,resourceInventoryComplete:null,excludedCategories:['account_and_project_memory']};
 }
 const api=Object.freeze({KIND,MAX_NODES,MAX_PATHS,selectPaths,capture,validate,project});root.CAEConversationObservation=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
