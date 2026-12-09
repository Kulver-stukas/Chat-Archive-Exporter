/* ChatGPT adapter: provider identity, display labels, resource taxonomy and revision policy.
 * Physical v2 naming/registry and transaction mechanisms are shared. */
(function(root){
  'use strict';
  const providerId='chatgpt',folderName='ChatGPT',controlFolder='.cae';
  const L=root.CAEVaultLayout||(typeof require==='function'?require('../../contracts/vault-layout.js'):null);
  if(!L)throw Error('Vault layout contract unavailable.');
  const validAccount=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{3,120}$/.test(id);
  const validPrefix=p=>typeof p==='string'&&/^ChatGPT\/[^/\\]+$/.test(p)&&!['chatgpt/.cae','chatgpt/.chat-archive'].includes(p.toLowerCase());
  const claimDir=L.providerClaimRoot(providerId);
  const workspaceSchema='cae.chats.v2',indexSchema='cae.resources.v2';
  const registrationPath=account=>L.workspaceRegistration(providerId,account);
  const resourceIndexPath=prefix=>L.resourceIndex(prefix);
  function resourcePath(prefix,kind){
    if(!validPrefix(prefix))throw Error('Invalid workspace folder.');
    const names={chats:'.cae/chats.json',sync:'.cae/sync.json',preferences:'.cae/preferences.json',
      configuration:'_workspace_configuration.json',personalization:'_personalization.md',library:'_Library/_inventory.json',
      libraryReport:'_Library/_download_report.json',manualActivity:'.cae/activity-manual.json',libraryActivity:'.cae/activity-library.json'};
    if(!Object.hasOwn(names,kind))throw Error('Unknown workspace resource.');return prefix+'/'+names[kind];
  }
  function resourceKeys(account,operation){
    const R=root.CAEResources||(typeof require==='function'?require('../../contracts/resources.js'):null);
    if(!R||!validAccount(account))throw Error('Verified resource scope required.');
    return [R.key(providerId,account,'workspace_tree','archive')];
  }
  function workspaceSpec(account,display,identity){
    if(!validAccount(account))throw Error('Invalid workspace identity.');
    const i=identity?.account_id===account?identity:{};
    const name=String(i.workspace_name||i.user_name||i.display_name||display||'').trim();
    const label=!name||/^(?:Current workspace|Workspace(?:[ _][a-z0-9-]+)?|ChatGPT workspace)$/i.test(name)?'Unnamed':name;
    const plans={business:'Business',team:'Business',enterprise:'Enterprise',edu:'Edu',plus:'Plus',pro:'Pro',free:'Free',go:'Go'};
    const plan=String(i.plan_type||'').toLowerCase();
    const type=Object.hasOwn(plans,plan)?plans[plan]:i.scope_type==='personal'?'Personal':i.scope_type==='workspace'?'Workspace':'Unknown';
    return {label,display_name:label,scope_type:i.scope_type||'unknown',type,token:account.replace(/-/g,''),side:'prefix',prefix:'Workspace_',infix:'_'+type};
  }
  const canonical = id => String(id || '').match(/^g-p-[a-f0-9]{32}(?=-|$)/i)?.[0] || String(id || '');
  const isProject = id => /^g-p-[a-f0-9]{32}$/i.test(canonical(id));
  const isGPT = id => /^g-(?!p-)[a-z0-9_-]{6,128}$/i.test(String(id || ''));
  const gptId = id => isGPT(id) ? String(id) : '';
  function gptLabel(id, name) {
    const value=String(name||'').trim();
    return value || ('GPT ['+String(id).slice(-10)+']');
  }
  function containerSpec(type,id,name){
    id=type==='project'?(isProject(id)?canonical(id):''):type==='gpt'?gptId(id):'';
    if(!id)return null;
    let label=String(name||'').trim();
    if(type==='project'&&(!label||/^Project_[a-z0-9]+$/i.test(label)))label='Project';
    if(type==='gpt'&&(!label||/^GPT(?: \[[a-z0-9]+\])+$/i.test(label)))label='GPT';
    return {type,id,label,fallback:['Project','GPT','Unnamed'].includes(label),token:id.replace(type==='project'?/^g-p-/i:/^g-/i,'').replace(/-/g,''),
      namespace:type==='gpt'?'_GPTs':'',side:'suffix'};
  }
  function containerSpecs(projects=[],gpts=[],chats=[]){
    const out=new Map();
    const add=x=>{if(!x)return;const k=x.type+':'+x.id;if(!out.has(k)||!['Project','GPT'].includes(x.label))out.set(k,x);};
    for(const p of projects||[])add(containerSpec('project',p.id,p.name));
    for(const g of gpts||[])add(containerSpec('gpt',g.id,g.name));
    for(const c of chats||[]){add(containerSpec('project',c.projectId,c.project));add(containerSpec('gpt',c.gptId,c.gptName));}
    return [...out.values()];
  }
  function knownProjects(rows,prefix){return rows.filter(x=>x.type==='project').map(x=>({id:x.id,name:x.display_name,path:prefix+'/'+x.directory}));}
  function createLayout(safe,workspaceName,projects=[],existingPrefix=null,registry=[]){
    if(existingPrefix!==null&&!validPrefix(existingPrefix))throw Error('Invalid existing workspace folder.');
    const prefix=existingPrefix||folderName+'/'+safe(workspaceName||'Current workspace');
    const map=new Map((registry||[]).map(x=>[x.type+':'+x.id,x]));
    const used=namespace=>[...map.values()].filter(x=>x.namespace===namespace).map(x=>x.directory_name);
    const resolve=(type,id,name)=>{
      const spec=containerSpec(type,id,name);
      if(!spec)return type==='project'?'_Unassigned':null;
      const key=type+':'+spec.id;
      if(!map.has(key)){
        const n=L.allocate({...spec,occupied:used(spec.namespace)});
        map.set(key,{...spec,...n,directory:(spec.namespace?spec.namespace+'/':'')+n.directory_name});
      }
      return map.get(key).directory;
    };
    for(const p of [...projects].sort((a,b)=>String(a.id).localeCompare(String(b.id))))resolve('project',p.id,p.name);
    const folder=(id,name)=>resolve('project',id,name);
    const projectPath=(id,name)=>prefix+'/'+folder(id,name);
    const gptPath=(id,name)=>prefix+'/'+resolve('gpt',id,name);
    return {prefix,folder,projectPath,gptPath,chatPath(item){
      const base=gptId(item.gptId)?gptPath(item.gptId,item.gptName):projectPath(item.projectId,item.project);
      const parent=item.archived===true?prefix+'/Archived/Chats/'+base.slice(prefix.length+1):base;
      return parent+'/'+safe(normalizeChatTitle(item.title)||'Untitled chat',100)+' ['+safe(item.id,80)+'].md';
    }};
  }
  function chatTimestamp(value) {
    if (value == null || value === '') return null;
    if (typeof value === 'number' || /^\d+(?:\.\d+)?$/.test(String(value).trim())) {
      const n = Number(value);
      if (!Number.isFinite(n) || n <= 0) return null;
      const ms = n < 1e11 ? n * 1000 : n;
      return ms > 0 && ms < 8.64e15 ? Math.round(ms) : null;
    }
    const ms = Date.parse(String(value));
    return Number.isFinite(ms) ? ms : null;
  }
  // Match the Markdown frontmatter representation; keep actual title changes.
  const normalizeChatTitle=value=>String(value??'').replace(/[\r\n]+/g,' ').trim();
  function chatFingerprint(chat) {
    const updated = chatTimestamp(chat?.updated);
    if (updated === null || !chat?.id) return null; // Never infer unchanged from created_at alone.
    return JSON.stringify({ id: String(chat.id), updated_ms: updated,
      title: normalizeChatTitle(chat.title), project_id: canonical(chat.projectId || ''),
      archived:Boolean(chat.archived),gpt_id:gptId(chat.gptId||''),
      gpt_name:String(chat.gptName||'') });
  }
  function projectFromHeader(fields) {
    const match = String(fields?.source || '').match(/\/g\/(g-p-[a-f0-9]{32})(?:[-/]|$)/i);
    return match ? canonical(match[1]) : '';
  }
  function revisionDifferences(item,previous){
    const listed=chatTimestamp(item?.updated);
    if(!previous)return ['unindexed'];
    if(!item)return ['updated'];
    const fields=[];
    if(listed===null||!(previous.listed_updated_ms===listed||(previous.updated_ms!==null&&previous.updated_ms!==undefined&&listed<=previous.updated_ms)))fields.push('updated');
    if(normalizeChatTitle(item.title)!==normalizeChatTitle(previous.title))fields.push('title');
    if(canonical(item.projectId||'')!==canonical(previous.project_id||''))fields.push('project_id');
    if(typeof item.archived==='boolean'&&Boolean(item.archived)!==Boolean(previous.archived))fields.push('archived');
    if(item.gptId&&gptId(item.gptId)!==gptId(previous.gpt_id))fields.push('gpt_id');
    if(item.gptName&&String(item.gptName)!==String(previous.gpt_name||''))fields.push('gpt_name');
    return fields;
  }
  function sameChatRevision(item,previous){return revisionDifferences(item,previous).length===0;}
  // Reconstruct identity only from a scoped committed receipt's opaque key,
  // never from a filename or the current contents of a Library document.
  function maintenanceSourceIdentity(key,path,prefix,account,containers){
    if(!key.startsWith(account+'|')||!path.startsWith(prefix+'/'))return null;
    const rest=key.slice(account.length+1),m=/^(library|g-p-[a-f0-9]{32}):(file[_-][a-zA-Z0-9_-]{1,120})$/i.exec(rest);
    if(!m)return null;
    const project=m[1]==='library'?null:canonical(m[1]);
    const rel=path.slice(prefix.length+1),dir=project?containers.find(r=>r.type==='project'&&r.id===project)?.directory:null;
    if(project?(!dir||!rel.startsWith(dir+'/Sources/')):!rel.startsWith('_Library/'))return null;
    return {project_id:project,file_id:m[2]};
  }
  const api=Object.freeze({providerId,folderName,controlFolder,validAccount,validPrefix,registrationPath,resourceIndexPath,claimDir,workspaceSchema,indexSchema,workspaceSpec,containerSpec,containerSpecs,knownProjects,
    resourcePath,resourceKeys,localResourceTrash:true,maintenanceSourceIdentity,canonical,isProject,isGPT,gptId,gptLabel,createLayout,chatTimestamp,chatFingerprint,projectFromHeader,normalizeChatTitle,revisionDifferences,sameChatRevision});
  root.ChatArchiveStorageProfile=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
