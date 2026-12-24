/* Common admitted-path graph. Adapters provide only topology and normalized
 * visible branch content, never raw provider payloads. Stable occurrence
 * addresses are distinct from content variants and selected path. */
(function(root){'use strict';
 const A=()=>root.CAEArtifactObservation||(typeof require==='function'?require('../contracts/artifact-observation.js'):null);
 const KIND='cae.conversation',MESSAGE='cae.conversation.message',EDGE='cae.conversation.visible_predecessor',CONTEXT='cae.conversation.path_context',MAX_NODES=12000,MAX_PATHS=24,MAX_STEPS=40000;
 const fail=(m,code='INCOMPLETE_CONTENT')=>{throw Object.assign(Error(m),{code});};
 const tri=x=>typeof x==='boolean'?x:null;
 const opaque=x=>typeof x==='string'&&x.length>0&&x.length<=512&&!/[\x00-\x1f\x7f]/.test(x);
 const safeComponentPath=x=>typeof x==='string'&&x.startsWith('/mnt/user-data/')&&x.length<=500&&!/[\\\x00-\x1f\x7f]/.test(x)&&x.slice(1).split('/').every(v=>v&&v!=='.'&&v!=='..');
 const validComponents=v=>Array.isArray(v)&&v.length<=5000&&v.every(x=>x&&safeComponentPath(x.path));
 const cmp=(a,b)=>a<b?-1:a>b?1:0;
 const pick=(x,keys)=>Object.fromEntries(keys.filter(k=>x[k]!==undefined).map(k=>[k,x[k]]));
 const copy=x=>JSON.parse(JSON.stringify(x));
 const metadataKeys=['title','source','created','updated','projectId','projectName','gptId','gptName','archived','archiveStateKnown','archiveObserved','projectMembershipKnown'];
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
  // Admitted normalized references, not transport credentials or URLs. A
  // sandbox path is a reference only; the provider must revalidate acquisition.
  out.attachments=(Array.isArray(m.attachments)?m.attachments:[]).map(x=>{
   const r=pick(x,['key','messageId','fileId','resourceId','name','origin','sizeBytes','mimeType','mediaClass','relationship']);
   if(x.sandboxPath===null||x.sandboxPath==='')r.sandboxPath=x.sandboxPath;
   else if(typeof x.sandboxPath==='string'&&x.sandboxPath.startsWith('/mnt/data/')&&x.sandboxPath.length<=2048&&!/[\\\x00-\x1f\x7f?#]/.test(x.sandboxPath)&&x.sandboxPath.split('/').slice(1).every(s=>s&&s!=='.'&&s!=='..'))r.sandboxPath=x.sandboxPath;
   return r;
  });
  if(Array.isArray(m.externalMedia))out.externalMedia=m.externalMedia.map(g=>({...pick(g,['id','kind','status','occurrence','safeUrls']),items:(g.items||[]).map(x=>pick(x,['alt','status','displayImageUrl','thumbnailUrl','originalImageUrl','sourcePageUrl','safeUrls']))}));
  if(Array.isArray(m.structuredBlocks))out.structuredBlocks=m.structuredBlocks.filter(x=>['markdown','native_document'].includes(x?.type)).map(x=>({...pick(x,['type','kind','providerDocumentId','title','format','text','contentType','observationId']),...(x.type==='native_document'&&x.nativeEvidence!==undefined?{nativeEvidence:A().nativeDocumentEvidence(x.nativeEvidence)}:{})}));
  if(Array.isArray(m.visibleToolActivity))out.visibleToolActivity=m.visibleToolActivity.filter(x=>x?.visibility==='user_visible').map(x=>({...pick(x,['operationId','visibility','status','language','toolLabel','code']),outputs:(x.outputs||[]).map(o=>pick(o,['kind','text']))}));
  return copy(out);
 }
 function capture({identity,topology,active,scope='selected_path',decode,relations=[],selected=null}){
  const a=A();a.identity(identity);if(identity.kind!==KIND||typeof decode!=='function')fail('Conversation observation decoder required.');
  const plan=selected?{paths:[{leaf:active,nodes:selected.sourceIds}],admittedGraphComplete:null}:selectPaths(topology,active,scope),elements=new Map(),edges=new Map(),fragments=[],fragmentLinks=[],paths=[];let metadata=null,providerUpdated=null,admitted=plan.admittedGraphComplete,budget=0;
  for(const p of plan.paths){
   let c;try{c=decode(p.leaf,p.nodes);if(c?.id!==identity.artifactId||c.branchNode!==p.leaf||!Array.isArray(c.messages))fail('Decoded branch identity differs.');}catch(e){if(p.leaf===active)throw e;admitted=false;continue;}
   const seen=new Set(),allowed=new Set(p.nodes),items=[],pending=[],sourceNodes=[];let bytes=0,gap=false;
   try{for(const raw of c.messages){const m=message(raw),source=m.sourceMessageId||m.id;
    if(!allowed.has(source)||seen.has(m.id))fail('Occurrence outside admitted source path.');seen.add(m.id);
    const id='message-'+a.digest([source,m.id]),v=a.digest(m),f=raw.sourceFragments===undefined?[]:a.validateSourceFragments(raw.sourceFragments);
    bytes+=JSON.stringify(m).length+JSON.stringify(f).length;if(m.role!=='thinking'&&a.hasSourceGap(f))gap=true;
    if(budget+bytes>a.MAX_JSON/2)fail('Observed graph text limit.','OBSERVATION_LIMIT');
    pending.push({id,source,messageId:m.id,variant:{id:v,value:m},fragments:f});items.push({elementId:id,variantId:v});if(sourceNodes.at(-1)!==source)sourceNodes.push(source);
   }if((!items.length&&!(selected?.purpose==='current'&&active===null))||new Set(sourceNodes).size!==sourceNodes.length)fail('No unambiguous admitted messages on branch.');}catch(e){if(p.leaf===active)throw e;admitted=false;continue;}
   budget+=bytes;
   for(const m of pending){let e=elements.get(m.id);if(!e){e={id:m.id,type:MESSAGE,version:1,requiredFor:[],data:{sourceId:m.source,messageId:m.messageId,variants:[]}};elements.set(m.id,e);}if(!e.data.variants.some(v=>v.id===m.variant.id))e.data.variants.push(m.variant);
    for(const f of m.fragments){const id='fragment-'+a.digest([p.leaf,m.id,f.ordinal]);
     fragments.push({id,type:a.FRAGMENT,version:1,ownership:'provider',requiredFor:[],data:{leaf:p.leaf,variantId:m.variant.id,fragment:copy(f)}});
     fragmentLinks.push({id:'fragment-link-'+a.digest([m.id,id]),type:a.FRAGMENT_LINK,version:1,ownership:'provider',requiredFor:[],from:m.id,target:{kind:'local',elementId:id},data:{}});
    }
   }
   // Visible predecessor, not an invented raw parent or hidden node.
   for(let i=1;i<items.length;i++){const from=items[i-1].elementId,target=items[i].elementId,id='edge-'+a.digest([from,target]);if(!edges.has(id))edges.set(id,{id,type:EDGE,version:1,requiredFor:[],ownership:'provider',from,target:{kind:'local',elementId:target},data:{evidence:'ordered_normalized_path'}});}
   const coverage={dialogue:gap?false:tri(c.completeness?.conversation),references:tri(c.resourceReferencesComplete),metadata:tri(c.completeness?.metadata)};
   paths.push({leaf:p.leaf,items,sourceNodes,coverage});
   if(p.leaf===active){metadata=copy(pick(c,metadataKeys));providerUpdated=typeof c.updated==='string'?c.updated:null;}
  }
  const chosen=paths.find(p=>p.leaf===active);if(!chosen)fail('Selected branch not captured.');
  paths.sort((x,y)=>cmp(x.leaf,y.leaf));for(const e of elements.values())e.data.variants.sort((x,y)=>cmp(x.id,y.id));
  const extensions=selected?[{id:'selected-context',type:CONTEXT,version:1,ownership:'provider',requiredFor:['project_conversation'],data:{...selected.context,...(chosen.coverage.dialogue===false?{complete:false}:{})}}]:[];
  return validate(a.make({identity,content:{type:KIND,version:1,data:{scope,active,activeEvidence:selected?.activeEvidence||'provider',admittedGraphComplete:admitted,paths}},metadata,
   coverage:{dialogue:chosen.coverage.dialogue,graph:scope==='observed_graph'&&admitted===false?false:null,references:chosen.coverage.references,inventory:selected?selected.context.inventoryComplete:null,originals:null,metadata:chosen.coverage.metadata},
   elements:[...elements.values()].sort((x,y)=>cmp(x.id,y.id)),relations:[...edges.values(),...relations,...fragmentLinks].sort((x,y)=>cmp(x.id,y.id)),extensions:[...extensions,...fragments],providerUpdated}));
 }
 // The adapter has already verified the selected path (or a read-only pending
 // Current chain). Preserve its normalized representations, never raw nodes.
 // No alternative paths or unplaced inventory objects enter this projection.
 function captureSelected({identity,chat,sourceIds,purpose,activeEvidence='provider'}){
  if(!['current','download','archive'].includes(purpose)||!['provider','pending_chain','empty_pending'].includes(activeEvidence)||!Array.isArray(sourceIds)||sourceIds.length>MAX_NODES||new Set(sourceIds).size!==sourceIds.length||sourceIds.some(x=>!opaque(x)))fail('Invalid selected path evidence.');
  if(chat?.id!==identity.artifactId||!Array.isArray(chat.messages)||chat.messages.length>MAX_NODES)fail('Invalid selected path identity.');
  if(purpose!=='current'&&(activeEvidence!=='provider'||chat.current?.readOnly===true||!opaque(chat.branchNode)))fail('A verified non-preview branch is required.');
  if(purpose==='current'&&(!['pending','streaming','complete'].includes(chat.current?.status)||chat.current?.readOnly!==true))fail('Current view evidence required.');
  if(activeEvidence==='empty_pending'&&(chat.branchNode!==null||chat.messages.length||chat.current?.status!=='pending')||activeEvidence!=='empty_pending'&&(!opaque(chat.branchNode)||!sourceIds.includes(chat.branchNode)))fail('Selected branch identity unavailable.');
  const admitted=new Set(chat.messages.map(m=>m.sourceMessageId||m.id)),resources=[];let omitted=0;
  for(const r of Array.isArray(chat.resources)?chat.resources:[]){
   const placements=(r.placements||[]).filter(x=>x?.chatId===chat.id&&(admitted.has(x.messageId)||x.messageId==null||x.messageId==='')).map(x=>pick(x,['chatId','messageId','projectId']));
   if(!placements.length){omitted++;continue;}
   const resource={...(r.representation==='observed_output'?{leaf:chat.branchNode}:{}),...pick(r,['id','fileId','kind','name','origin','size','mime','created','updated','representation','requestable','identityConflict','projectId','project','componentCount','contentLength','estimatedTokens']),placements};
   if(purpose==='archive'&&r.components!==undefined){if(!validComponents(r.components))fail('Invalid resource component paths.','OBSERVATION_SCOPE');resource.components=r.components.map(x=>pick(x,['path','size','mime']));}
   if(typeof resource.id!=='string'||typeof resource.name!=='string')fail('Invalid selected resource reference.');
   // A chat-level catalog entry is not an observed message attachment.
   // Complete-conversation projection may report it, never acquire its bytes.
   if(!placements.some(x=>admitted.has(x.messageId))){resource.representation='metadata_only';resource.requestable=false;}
   resources.push(resource);
  }
  const messageWarnings=chat.messages.filter(m=>Array.isArray(m.contentWarnings)&&m.contentWarnings.length).map(m=>({messageId:m.id,warnings:m.contentWarnings.filter(w=>typeof w==='string'&&w.length<=4096).slice(0,100)}));
  const context={purpose,activeEvidence,resources,...(messageWarnings.length?{messageWarnings}:{}),resourcesComplete:omitted?false:tri(chat.completeness?.resources),inventoryComplete:omitted?false:tri(chat.resourceInventoryComplete),
   complete:omitted||chat.completeness?.conversation===false?false:tri(chat.complete),warnings:[...new Set([...(chat.warnings||[]).filter(x=>typeof x==='string'),...(omitted?['Unplaced conversation resources excluded from selected path; original acquisition not certified.']:[])])],
   excludedCategories:[...new Set(['account_and_project_memory',...(chat.excludedCategories||[]).filter(x=>typeof x==='string')])],omittedResources:omitted,
   toolActivityCoverage:typeof chat.toolActivityCoverage==='string'?chat.toolActivityCoverage:null,normalizerVersion:typeof chat.normalizerVersion==='string'?chat.normalizerVersion:null,
   current:purpose==='current'?{status:chat.current.status,readOnly:true,branchSource:activeEvidence==='pending_chain'?'pending_chain':'provider'}:null,transient:purpose==='current'?chat.transient===true:false};
  return capture({identity,active:chat.branchNode,scope:'selected_path',decode:()=>chat,selected:{sourceIds,purpose,activeEvidence,context}});
 }
 // Index only known fragment records. Unknown optional extensions remain
 // opaque to this reader and survive through the artifact codec unchanged.
 function sourceFragmentIndex(doc){
  const a=A(),index=new Map(),extensions=new Map(doc.extensions.filter(e=>e.type===a.FRAGMENT&&e.version===1).map(e=>[e.id,e])),linked=new Set(),paths=new Map(doc.content.data.paths.map(p=>[p.leaf,{path:p,items:new Map(p.items.map(r=>[r.elementId,r]))}])),elements=new Map(doc.elements.map(e=>[e.id,e]));
  for(const link of doc.relations){if(link.type!==a.FRAGMENT_LINK||link.version!==1)continue;
   const e=extensions.get(link.target?.elementId),d=e?.data,f=d?.fragment,row=paths.get(d?.leaf),p=row?.path,m=elements.get(link.from),item=row?.items.get(link.from);
   if(!e||!item||item.variantId!==d.variantId||m?.type!==MESSAGE||linked.has(e.id)||e.ownership!=='provider'||link.ownership!=='provider'||link.target.kind!=='local'||e.requiredFor.length||link.requiredFor.length||!link.data||typeof link.data!=='object'||Array.isArray(link.data)||Object.keys(link.data).length||Object.keys(d).sort().join(',')!=='fragment,leaf,variantId')fail('Invalid source fragment placement.');
   a.validateSourceFragments([f]);
   if(e.id!=='fragment-'+a.digest([p.leaf,m.id,f.ordinal])||link.id!=='fragment-link-'+a.digest([m.id,e.id]))fail('Invalid source fragment address.');
   linked.add(e.id);const key=JSON.stringify([p.leaf,m.id]),list=index.get(key)||[];list.push(f);index.set(key,list);
   const role=m.data.variants.find(v=>v.id===item.variantId)?.value.role;if(role!=='thinking'&&f.disposition!=='excluded'&&p.coverage.dialogue!==false)fail('Unresolved source cannot certify dialogue.');
  }
  if(linked.size!==extensions.size)fail('Unlinked source fragment.');
  function order(x,y){for(let i=0;i<Math.min(x.ordinal.length,y.ordinal.length);i++)if(x.ordinal[i]!==y.ordinal[i])return x.ordinal[i]-y.ordinal[i];return x.ordinal.length-y.ordinal.length;}
  for(const list of index.values()){list.sort(order);a.validateSourceFragments(list);}return index;
 }
 function validate(doc,expectedIdentity=null){
  const a=A();a.validate(doc,{expectedIdentity});if(doc.identity.kind!==KIND||doc.content.type!==KIND||doc.content.version!==1)fail('Unsupported conversation observation.','OBSERVATION_UNSUPPORTED');
  const contexts=doc.extensions.filter(x=>x.type===CONTEXT&&x.version===1);if(contexts.length>1)fail('Duplicate selected context.');
  const ctx=contexts[0]?.data||null,g=doc.content.data;
  if(ctx&&(!['current','download','archive'].includes(ctx.purpose)||contexts[0].id!=='selected-context'||contexts[0].ownership!=='provider'||!contexts[0].requiredFor.includes('project_conversation')||g?.scope!=='selected_path'||ctx.activeEvidence!==g.activeEvidence||!Array.isArray(ctx.resources)||!Array.isArray(ctx.warnings)||!Array.isArray(ctx.excludedCategories)||!['resourcesComplete','inventoryComplete','complete'].every(k=>ctx[k]===null||typeof ctx[k]==='boolean')||ctx.purpose!=='current'&&(ctx.current!==null||ctx.transient===true||g.activeEvidence!=='provider')||ctx.purpose==='current'&&(!['pending','streaming','complete'].includes(ctx.current?.status)||ctx.current.readOnly!==true)))fail('Invalid selected context.');
  const empty=ctx?.purpose==='current'&&ctx.current.status==='pending'&&g?.activeEvidence==='empty_pending'&&g.active===null;
  if(!g||!['selected_path','observed_graph'].includes(g.scope)||(!ctx&&g.activeEvidence!=='provider')||!['provider','pending_chain','empty_pending'].includes(g.activeEvidence)||(!opaque(g.active)&&!empty)||!Array.isArray(g.paths)||!g.paths.length||g.paths.length>MAX_PATHS||g.scope==='selected_path'&&(g.paths.length!==1||g.admittedGraphComplete!==null)||g.scope==='observed_graph'&&typeof g.admittedGraphComplete!=='boolean')fail('Invalid admitted conversation paths.');
  const byId=new Map(doc.elements.map(e=>[e.id,e])),leaves=new Set();
  for(const p of g.paths){if(!p||(!opaque(p.leaf)&&!(empty&&p.leaf===null))||leaves.has(p.leaf)||!Array.isArray(p.items)||(!p.items.length&&!empty)||p.items.length>MAX_NODES||!Array.isArray(p.sourceNodes)||!p.coverage)fail('Invalid path identity.');leaves.add(p.leaf);const seen=new Set(),sources=[];
   for(const r of p.items){const e=byId.get(r?.elementId);if(!e||e.type!==MESSAGE||e.version!==1||!Array.isArray(e.data?.variants)||seen.has(e.id))fail('Invalid path occurrence.');seen.add(e.id);
    const v=e.data.variants.find(x=>x.id===r.variantId);if(!v||a.digest(v.value)!==v.id||e.id!=='message-'+a.digest([e.data.sourceId,e.data.messageId])||v.value.id!==e.data.messageId||(v.value.sourceMessageId||v.value.id)!==e.data.sourceId||a.canonical(message(v.value))!==a.canonical(v.value))fail('Invalid occurrence revision.');
    if(sources.at(-1)!==e.data.sourceId)sources.push(e.data.sourceId);
   }
   if(a.canonical(sources)!==a.canonical(p.sourceNodes)||new Set(sources).size!==sources.length||['dialogue','references','metadata'].some(k=>p.coverage[k]!==null&&typeof p.coverage[k]!=='boolean'))fail('Invalid path evidence.');
  }
  if(!leaves.has(g.active))fail('Active path unavailable.');
  const p=g.paths.find(x=>x.leaf===g.active);
  if(doc.coverage.dialogue!==p.coverage.dialogue||doc.coverage.references!==p.coverage.references||doc.coverage.metadata!==p.coverage.metadata||doc.coverage.graph!==(g.scope==='observed_graph'&&g.admittedGraphComplete===false?false:null)||doc.coverage.inventory!==(ctx?ctx.inventoryComplete:null)||doc.coverage.originals!==null)fail('Unsupported positive observation coverage.');
  if(ctx){if(ctx.resources.some(r=>!r||r.components!==undefined&&!validComponents(r.components)))fail('Invalid resource component paths.','OBSERVATION_SCOPE');if(ctx.messageWarnings!==undefined){const ids=new Set(p.items.map(r=>byId.get(r.elementId).data.messageId)),seen=new Set();if(!Array.isArray(ctx.messageWarnings)||ctx.messageWarnings.length>MAX_NODES||ctx.messageWarnings.some(r=>!r||Object.keys(r).sort().join(',')!=='messageId,warnings'||!ids.has(r.messageId)||seen.has(r.messageId)||!seen.add(r.messageId)||!Array.isArray(r.warnings)||r.warnings.length>100||r.warnings.some(w=>typeof w!=='string'||w.length>4096)))fail('Invalid scoped content warnings.');}const ids=new Set(p.sourceNodes);if(ctx.resources.some(r=>!Array.isArray(r.placements)||!r.placements.length||r.placements.some(x=>x.chatId!==doc.identity.artifactId||!ids.has(x.messageId)&&x.messageId!=null&&x.messageId!=='')))fail('Resource outside selected path.','OBSERVATION_SCOPE');if(ctx.resources.some(r=>!r.placements.some(x=>ids.has(x.messageId))&&(r.representation!=='metadata_only'||r.requestable!==false)))fail('Unplaced resource cannot authorize original acquisition.','OBSERVATION_SCOPE');if(ctx.purpose==='current'&&ctx.current.status!=='complete'&&p.coverage.dialogue===true)fail('Transient path cannot certify completeness.');}
  sourceFragmentIndex(doc);if(ctx&&p.coverage.dialogue===false&&ctx.complete===true)fail('Incomplete dialogue cannot certify capture.');
  return doc;
 }
 function project(doc,{leaf=null,expectedIdentity=null}={}){
  const a=A();validate(doc,expectedIdentity);a.requireKnown(doc,'project_conversation',(t,v)=>v===1&&[MESSAGE,EDGE,CONTEXT].includes(t));
  const g=doc.content.data,p=g.paths.find(x=>x.leaf===(leaf??g.active));if(!p)fail('Requested path was not observed.','SELECTION_CHANGED');
  const byId=new Map(doc.elements.map(e=>[e.id,e]));
  const ctx=doc.extensions.find(x=>x.type===CONTEXT&&x.version===1)?.data,fragments=sourceFragmentIndex(doc),messageWarnings=new Map((ctx?.messageWarnings||[]).map(r=>[r.messageId,r.warnings]));
  return {...copy(pick(doc.metadata,metadataKeys)),id:doc.identity.artifactId,branchNode:p.leaf,messages:p.items.map(r=>{const m=message(byId.get(r.elementId).data.variants.find(v=>v.id===r.variantId).value),f=fragments.get(JSON.stringify([p.leaf,r.elementId]));const w=messageWarnings.get(m.id);return {...m,...(f?.length?{sourceFragments:copy(f)}:{}),...(w?.length?{contentWarnings:copy(w)}:{})};}),
   warnings:[...new Set([...(ctx?.warnings||[]),...(p.coverage.dialogue===false?['Selected dialogue is incomplete.']:[])])],
   complete:ctx?ctx.complete:false,observationCoverage:{dialogue:p.coverage.dialogue,graph:null,references:p.coverage.references,inventory:ctx?.inventoryComplete??null,originals:null,metadata:p.coverage.metadata},completeness:{conversation:p.coverage.dialogue,resources:ctx?.resourcesComplete??null,metadata:p.coverage.metadata},resourceReferencesComplete:p.coverage.references,resourceInventoryComplete:ctx?.inventoryComplete??null,
   excludedCategories:ctx?.excludedCategories||['account_and_project_memory'],...(ctx?{resources:copy(ctx.resources),toolActivityCoverage:ctx.toolActivityCoverage,normalizerVersion:ctx.normalizerVersion,...(ctx.current?{current:copy(ctx.current),transient:ctx.transient}:{})}:{})};
 }
 // One common validated projection boundary for UI and durable jobs.
 async function readProjection({providerId,workspaceId,conversationId,purpose,read}){
  const observation=await read(),expectedIdentity={providerId,workspaceId,kind:KIND,artifactId:conversationId,namespace:null};
  const chat=project(observation,{expectedIdentity});
  const ctx=observation.extensions.find(x=>x.type===CONTEXT&&x.version===1)?.data;
  if(ctx?.purpose!==purpose)fail('Observation purpose differs.','OBSERVATION_SCOPE');
  return {observation,chat};
 }
 const api=Object.freeze({KIND,MAX_NODES,MAX_PATHS,selectPaths,capture,captureSelected,validate,project,readProjection});root.CAEConversationObservation=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
