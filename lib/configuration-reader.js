/* Read only indexed and checksum-verified metadata under one registered
 * Workspace. No openStore(), create directory, chat body or original bytes. */
(function(root){
'use strict';
const C=root.CAEConfigurationDocument||(typeof require==='function'?require('./configuration-document.js'):null);
async function load(dir,account,profile,{check=()=>{}}={}){
  const V=root.ChatArchiveVault,L=root.CAEVaultLayout;
  if(!dir||!profile||profile.providerId!==V.storage.providerId||!V.storage.validAccount(account))throw Error('Verified workspace binding required.');
  if(await dir.queryPermission({mode:'read'})!=='granted')throw Error('Read access to the existing Vault is required.');
  check();
  const reg=await V.registeredWorkspace(dir,account);check();
  if(!reg)throw Error('No registered v2 archive for this workspace.');
  const prefix=reg.prefix,idx=await V.readIndex(dir,prefix,account,true);check();
  const rows=new Map(),warnings=[];
  for(const r of Object.values(idx.data.metadata)){
    if(rows.has(r.path))rows.set(r.path,null);else rows.set(r.path,r);
  }
  let bytes=0;
  async function read(path){
    check();
    if(!V.validPath(path)||!path.startsWith(prefix+'/'))throw Error('Invalid metadata path.');
    const r=rows.get(path);
    if(!r||!Number.isSafeInteger(r.bytes)||r.bytes<0||r.bytes>16*1024*1024||!(/^[a-f0-9]{64}$/i.test(r.sha256||''))){
      if(rows.has(path))warnings.push('Invalid indexed metadata: '+path.slice(prefix.length+1));return null;
    }
    const loc=await V.lookupFile(dir,path);check();
    if(!loc){warnings.push('Indexed metadata missing: '+path.slice(prefix.length+1));return null;}
    const file=await loc.handle.getFile();check();
    if(file.size!==r.bytes){warnings.push('Metadata changed locally: '+path.slice(prefix.length+1));return null;}
    bytes+=file.size;if(bytes>48*1024*1024)throw Error('Configuration exceeds the safe read budget.');
    const data=new Uint8Array(await file.arrayBuffer());check();
    if(root.ChatArchiveHash.hex(data)!==r.sha256){warnings.push('Metadata checksum mismatch: '+path.slice(prefix.length+1));return null;}
    return new TextDecoder('utf-8',{fatal:true}).decode(data);
  }
  const cfgText=await read(prefix+'/_workspace_configuration.json');
  let raw=null;
  if(cfgText!==null){
    try{raw=JSON.parse(cfgText);if(raw?.schema!=='cae.workspace-configuration.v1'||raw.active_scope?.account_id!==account)throw Error('identity');}
    catch{raw=null;warnings.push('Workspace configuration schema or ownership not verified.');}
  }
  const accountText=await read(prefix+'/_personalization.md'),accountData=profile.parseAccount(accountText);
  const accountDoc=profile.accountModel(accountData,account,accountText&&!accountData?accountText:null);
  const registry=await V.readJson(dir,L.containerIndex(prefix));check();
  if(registry&&(registry.schema!=='cae.containers.v2'||registry.account_id!==account||!Array.isArray(registry.items)))throw Error('Invalid workspace container registry.');
  const projects=[],ids=new Set(),dirs=new Set();
  for(const row of registry?.items||[]){
    if(row.type!=='project')continue;
    const spec=V.storage.containerSpec('project',row.id,row.display_name);
    if(!spec||row.id!==spec.id||row.namespace!==''||row.directory!==row.directory_name||row.directory.includes('/')||
       !V.validPath(prefix+'/'+row.directory+'/_project.md')||ids.has(row.id)||dirs.has(L.fold(row.directory)))
      throw Error('Invalid or ambiguous project registry.');
    ids.add(row.id);dirs.add(L.fold(row.directory));
    if(ids.size>2000)throw Error('Project inventory exceeds the safe read limit.');
    const relative=row.directory+'/_project.md',sourceRelative=row.directory+'/_sources.md';
    const projectText=await read(prefix+'/'+relative),sourceText=await read(prefix+'/'+sourceRelative);
    const record=projectText===null?null:profile.parseProject(projectText,row.id,account);
    if(projectText!==null&&!record)warnings.push('Project snapshot ownership not verified: '+relative);
    const sources=sourceText!==null?profile.sourceSummary(sourceText,row.id):null;
    if(sourceText!==null&&!sources)warnings.push('Project source inventory identity not verified: '+sourceRelative);
    const model=record?profile.projectModel(record,account):C.doc('Project: '+(row.display_name||row.id),account,null,[],{status:'no verified project capture'});
    if(sources)model.sections.push(sources);
    projects.push({id:row.id,name:record?.name||row.display_name||row.id,relative,sourceRelative,doc:record?model:null,display:model,
      sourceText:sources?sourceText:null});
  }
  // Projects known to the saved provider inventory but not yet archived
  // must be shown as missing, not silently omitted or assigned a guessed path.
  for(const row of Array.isArray(raw?.projects?.items)?raw.projects.items:[]){
    if(!V.storage.isProject(row?.id)||ids.has(row.id))continue;
    ids.add(row.id);projects.push({id:row.id,name:row.name||row.id,relative:null,sourceRelative:null,doc:null,
      display:C.doc('Project: '+(row.name||row.id),account,null,[],{status:'project listed, no verified saved document'}),sourceText:null});
  }
  const current=await V.readIndex(dir,prefix,account,true);check();
  if(current.evidence?.sha256!==idx.evidence?.sha256)throw Error('Vault index changed during reading. Reload saved configuration.');
  const afterRegistry=await V.readJson(dir,L.containerIndex(prefix));check();
  if(JSON.stringify(afterRegistry)!==JSON.stringify(registry))throw Error('Project registry changed during reading. Reload saved configuration.');
  const after=await V.registeredWorkspace(dir,account);check();
  if(after?.prefix!==prefix)throw Error('Workspace registration changed during reading.');
  const workspaceDoc=profile.workspaceModel(raw,account,projects),schedulesDoc=profile.schedulesModel?.(raw,account)||null;
  // RETIRE IN C (R07). Compare only verified source inventories, never paths or free text.
  const identityEvidence=[];
  for(const project of projects){
    if(!project.sourceText)continue;
    const inv=C.terminalJSON(project.sourceText,'Machine-readable inventory');
    if(inv?.project_id!==project.id)throw Error('Project source scope changed.');
    for(const x of Array.isArray(inv.files)?inv.files:[])identityEvidence.push(JSON.stringify(['source',project.id,x.file_id,x.id,x.name,x.size_bytes]));
  }
  return {account,prefix,accountData,accountDoc,workspaceDoc,schedulesDoc,projects,warnings,workspaceAvailable:!!raw,identityEvidence:identityEvidence.sort()};
}
function projectFor(snapshot,id){return snapshot?.projects.find(p=>p.id===id)||null;}
function single(snapshot,scope,id){
  const p=scope==='projects'?projectFor(snapshot,id):null;
  const d=scope==='account'?snapshot.accountDoc:scope==='workspace'?snapshot.workspaceDoc:scope==='schedules'?snapshot.schedulesDoc:p?.doc;
  if(!d||scope==='account'&&!snapshot.accountData&&!d.original||scope==='schedules'&&!snapshot.workspaceAvailable||scope==='workspace'&&!snapshot.workspaceAvailable&&!snapshot.projects.some(p=>p.doc))throw Error('No verified saved document for this selection.');
  return {name:scope==='account'?'_personalization.md':scope==='workspace'?'_workspace_configuration.md':scope==='schedules'?'_schedules.md':'_project_'+p.id.slice(-12)+'.md',text:C.markdown(d,{links:false})};
}
function bundle(snapshot){
  const entries=[],add=(path,content)=>entries.push({path,content});
  add('_workspace_configuration.md',C.markdown(snapshot.workspaceDoc));
  if(snapshot.workspaceAvailable&&snapshot.schedulesDoc)add('_schedules.md',C.markdown(snapshot.schedulesDoc));
  if(snapshot.accountData||snapshot.accountDoc.original)add('_personalization.md',C.markdown(snapshot.accountDoc));
  for(const p of snapshot.projects){
    if(p.doc&&p.relative){
      const d={...p.doc,sections:[...p.doc.sections]};
      if(p.sourceText)d.sections.push(C.section('Full saved source inventory',[C.field('Source inventory','_sources.md',{target:'_sources.md'})]));
      add(p.relative,C.markdown(d));
    }
    if(p.sourceText&&p.sourceRelative)add(p.sourceRelative,p.sourceText);
  }
  const overview=C.doc('Archived configuration',snapshot.account,snapshot.workspaceDoc.captured,[
    C.section('Documents',entries.filter(e=>e.path.endsWith('/_project.md')||!e.path.includes('/')).map(e=>C.field(e.path,e.path,{target:e.path})))],
    {notes:['Metadata only. No chat bodies or original attachments included.',...snapshot.warnings]});
  add('README.md',C.markdown(overview));
  return entries;
}
const api={load,projectFor,single,bundle};
root.CAEConfigurationReader=Object.freeze(api);
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
