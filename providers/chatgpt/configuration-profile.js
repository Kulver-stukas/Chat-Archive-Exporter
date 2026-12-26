/* ChatGPT field vocabulary and explicit projections of archived settings.
 * No raw API payloads, Memory, account tokens or arbitrary nested properties. */
(function(root){
'use strict';
const C=root.CAEConfigurationDocument||(typeof require==='function'?require('../../lib/configuration-document.js'):null);
const {field:f,section:s,doc,has,scalar}=C;
const providerId='chatgpt';
const accountKeys=['about_user_message','about_model_message','name_user_message','role_user_message','traits_model_message','other_user_message',
  'personality_type_selection','personality_traits','enabled','traits_enabled','disabled_tools'];
const traitLabels={warmth:'Warm',warm:'Warm',enthusiasm:'Enthusiastic',enthusiastic:'Enthusiastic',headers_and_lists:'Headers & lists',headers_lists:'Headers & lists',emojis:'Emojis',emoji:'Emojis',verbosity:'Verbosity'};
function sanitizeAccount(raw){
  const out={};
  for(const k of accountKeys){
    if(!has(raw,k))continue;
    const value=raw[k];
    if(k==='personality_traits'){
      if(value&&typeof value==='object'&&!Array.isArray(value)){
        out[k]=Object.fromEntries(Object.keys(traitLabels).filter(t=>has(value,t)&&(scalar(value[t])||value[t]===null)).map(t=>[t,value[t]]));
      }else if(scalar(value)||value===null)out[k]=value;
    }else if(k==='disabled_tools'){
      if(Array.isArray(value))out[k]=value.filter(x=>typeof x==='string');
      else if(value===null)out[k]=null;
    }else if(scalar(value)||value===null)out[k]=value;
  }
  return out;
}
function snapshotDate(text){
  return /^Snapshot captured: ([^\r\n]+)$/m.exec(text||'')?.[1]||null;
}
function accountRecord(raw,captured){
  return {schema:'cae.account-configuration.v1',captured_at:captured||null,values:sanitizeAccount(raw),retained_fields:[]};
}
function parseAccount(text){
  const raw=C.terminalJSON(text,'Available settings (JSON)');
  if(!raw)return null;
  if(raw.schema==='cae.account-configuration.v1'){
    return {...accountRecord(raw.values,raw.captured_at||snapshotDate(text)),
      retained_fields:(Array.isArray(raw.retained_fields)?raw.retained_fields:[]).filter(k=>accountKeys.includes(k))};
  }
  if(!accountKeys.some(k=>has(raw,k))&&Object.keys(raw).length)return null;
  return accountRecord(raw,snapshotDate(text));
}
function mergeAccount(old,fresh){
  if(!old)return fresh;
  const values={...old.values,...fresh.values},retained=Object.keys(old.values).filter(k=>!has(fresh.values,k));
  // Traits are individually reported. Missing trait choices do not erase
  // verified earlier values; provenance is explicitly marked for the group.
  if(old.values.personality_traits&&typeof old.values.personality_traits==='object'&&
     fresh.values.personality_traits&&typeof fresh.values.personality_traits==='object'){
    const missing=Object.keys(old.values.personality_traits).filter(k=>!has(fresh.values.personality_traits,k));
    if(missing.length){values.personality_traits={...old.values.personality_traits,...fresh.values.personality_traits};retained.push('personality_traits');}
  }
  return {...fresh,values,retained_fields:[...new Set(retained)].sort()};
}
function accountModel(r,account,original=null){
  if(!r)return doc('Account personalization',account,null,[],{status:original?'legacy text only':'no verified capture',
    notes:original?['Field availability could not be decoded safely. The original verified text is shown below.']:[],original});
  const v=r.values||{},retained=new Set(r.retained_fields||[]);
  const a=(key,label,verbatim=false,display=null)=>f(label,v[key],{verbatim,display,note:retained.has(key)?'Retained from an earlier capture; date not established.':null});
  const traits=v.personality_traits,characteristics=[];
  if(traits&&typeof traits==='object'&&!Array.isArray(traits)){
    for(const [key,label] of Object.entries(traitLabels).filter(([key])=>has(traits,key))){
      // Only literal enumerations with a verified textual meaning are mapped;
      // numeric or other provider encodings remain literal.
      const value=traits[key],labels={more:'More',default:'Default',less:'Less'};
      characteristics.push(f(label,value,{display:has(labels,value)?labels[value]:null,
        note:retained.has('personality_traits')?'This group includes retained choices.':null}));
    }
    if(!characteristics.length)characteristics.push(a('personality_traits','Characteristics'));
  }else characteristics.push(a('personality_traits','Characteristics'));
  const personalities={default:'Default',professional:'Professional',friendly:'Friendly',candid:'Candid',quirky:'Quirky',efficient:'Efficient',nerdy:'Nerdy',cynical:'Cynical'};
  return doc('Account personalization',account,r.captured_at,[
    s('Style and tone',[a('personality_type_selection','Base style and tone',false,has(personalities,v.personality_type_selection)?personalities[v.personality_type_selection]:null),a('traits_enabled','Characteristics enabled'),...characteristics,a('traits_model_message','Model traits instructions',true)]),
    s('About you',[a('name_user_message','Nickname'),a('role_user_message','Occupation'),a('about_user_message','About you',true)]),
    s('Custom instructions',[a('enabled','Personalization enabled'),a('about_model_message','Instructions for ChatGPT',true),a('other_user_message','Other custom instructions',true)]),
    s('Other saved preferences',[a('disabled_tools','Disabled tools')])
  ],{status:r.retained_fields?.length?'partial / retained values':'saved',notes:['Only allowlisted personalization fields. Account and project Memory are excluded.']});
}
function renderAccount(r,account='Current saved account'){
  return C.markdown(accountModel(r,account))+'\n## Available settings (JSON)\n\n'+C.fenced(JSON.stringify(r,null,2),'json')+'\n';
}
const projectFields=['instructions','description','emoji','theme','created_at','updated_at','is_archived'];
function projectRecord(p,time){
  const values={};
  for(const k of projectFields){
    if((p.field_presence&&p.field_presence[k]!==true)||!has(p,k))continue;
    if(scalar(p[k])||p[k]===null){values[k]=p[k];continue;}
    if(k==='theme'&&p[k]&&typeof p[k]==='object'){
      const appearance=Object.fromEntries(['color','name','id','theme','background_color','text_color','accent_color'].filter(x=>has(p[k],x)&&scalar(p[k][x])).map(x=>[x,p[k][x]]));
      if(Object.keys(appearance).length)values[k]=JSON.stringify(appearance,null,2);
    }
  }
  return {schema:'cae.project-configuration.v1',id:p.id,workspace_id:p.workspace_id||null,name:p.name,captured_at:time,values,retained_fields:[],legacy:false};
}
function projectHeader(text){
  const h=String(text||'').split('\n').slice(0,12).join('\n');
  return {id:/^\| Project ID \| \x60([^\x60]+)\x60 \|$/m.exec(h)?.[1]||null,
    owner:/^\| Workspace ID \| \x60([^\x60]*)\x60 \|$/m.exec(h)?.[1]||null,
    name:/^# Project: ([^\r\n]+)$/m.exec(h)?.[1]||null,captured:/^\| Snapshot captured \| ([^\r\n|]+) \|$/m.exec(h)?.[1]||null};
}
function parseProject(text,id,account){
  const h=projectHeader(text);
  if(h.id!==id||h.owner&&h.owner!==account)return null;
  const typed=C.terminalJSON(text,'Project configuration (JSON)');
  if(typed){
    if(typed.schema!=='cae.project-configuration.v1'||typed.id!==id||typed.workspace_id&&typed.workspace_id!==account)return null;
    return {...projectRecord({id,workspace_id:typed.workspace_id,name:typed.name||h.name,...Object.fromEntries(projectFields.filter(k=>has(typed.values,k)).map(k=>[k,typed.values[k]]))},typed.captured_at||h.captured),
      retained_fields:(Array.isArray(typed.retained_fields)?typed.retained_fields:[]).filter(x=>projectFields.includes(x))};
  }
  // Old Markdown used unescaped section delimiters and merged missing with
  // empty. Decode only unambiguous layout, keep original in case of ambiguity.
  const markers=['\n## Description\n\n','\n\n## Instructions\n\n','\n\n## Display settings\n\n'];
  const offsets=markers.map(m=>text.indexOf(m));
  const ok=offsets.every((at,i)=>at>=0&&text.indexOf(markers[i],at+1)===-1&&(!i||at>offsets[i-1]));
  const values={};
  if(ok){
    values.description=text.slice(offsets[0]+markers[0].length,offsets[1]);
    values.instructions=text.slice(offsets[1]+markers[1].length,offsets[2]);
    const end=text.indexOf('\n\nThe snapshot records',offsets[2]);
    if(end>=0){
      const tail=text.slice(offsets[2]+markers[2].length,end);
      const m=/^(\x60{3,})json\n([\s\S]*)\n(\x60{3,})$/.exec(tail);
      try{if(m&&m[1]===m[3]){const display=JSON.parse(m[2]);for(const k of ['emoji','theme'])if(scalar(display[k])||display[k]===null)values[k]=display[k];}}catch{}
    }
  }
  for(const [k,l] of [['created_at','Created'],['updated_at','Updated'],['is_archived','Archived']]){
    const x=new RegExp('^\\| '+l+' \\| ([^\\r\\n|]+) \\|$','m').exec(text.split('\n').slice(0,12).join('\n'))?.[1];
    if(x&&x!=='unknown')values[k]=k==='is_archived'?(x==='yes'?true:x==='no'?false:null):x;
  }
  return {schema:'cae.project-configuration.v1',id,workspace_id:h.owner,name:h.name,captured_at:h.captured,values,legacy:true,
    retained_fields:[],ambiguous:!ok,original:text};
}
function mergeProject(old,fresh){
  if(!old)return fresh;
  const retained=Object.keys(old.values).filter(k=>!has(fresh.values,k)&&(!old.legacy||old.values[k]!=='(empty)'&&old.values[k]!=null));
  return {...fresh,values:{...Object.fromEntries(retained.map(k=>[k,old.values[k]])),...fresh.values},retained_fields:retained.sort()};
}
function projectModel(r,account,options={}){
  const v=r.values||{};
  const p=(k,label,verbatim=false)=>f(label,v[k],{verbatim,state:r.legacy&&(v[k]==='(empty)'||v[k]==null)?'unknown':undefined,
    note:r.retained_fields?.includes(k)?'Retained from an earlier capture.':null});
  const sections=[s('Project instructions',[p('instructions','Instructions',true)]),s('Description',[p('description','Description',true)]),
    s('Appearance',[p('emoji','Emoji'),p('theme','Theme')]),s('Project details',[f('Project ID',r.id),p('created_at','Created'),p('updated_at','Updated'),p('is_archived','Archived')])];
  if(options.source)sections.push(s('Saved source inventory',[f('Source inventory',options.source.label,{target:options.source.target})],
    {note:options.source.note||null}));
  return doc('Project: '+(r.name||r.id),account,r.captured_at,sections,{status:r.legacy?'legacy snapshot / field availability may be unknown':r.retained_fields?.length?'partial / retained values':'saved',
    notes:['Project-specific settings only. Account instructions and Memory are not included.'],original:r.original||null});
}
// Preserve the v2 project identity header for Maintenance and migration.
function renderProjectRecord(r){
  const v=r.values||{},name=String(r.name||'Unnamed project').replace(/[\r\n]/g,' ');
  const lines=['# Project: '+name,'','| Property | Value |','|---|---|',
    '| Project ID | \x60'+r.id+'\x60 |','| Workspace ID | \x60'+(r.workspace_id||'')+'\x60 |',
    '| Created | '+(v.created_at||'unknown')+' |','| Updated | '+(v.updated_at||'unknown')+' |',
    '| Archived | '+(v.is_archived===true?'yes':v.is_archived===false?'no':'unknown')+' |','| Snapshot captured | '+r.captured_at+' |','',
    C.sectionsMarkdown(projectModel(r,r.workspace_id||'Current saved workspace')),'## Project configuration (JSON)','',C.fenced(JSON.stringify(r,null,2),'json'),''];
  return lines.join('\n');
}
const inventory=[
 ['projects','Projects',['id','name','created_at','updated_at']],
 ['custom_gpts','GPTs',['id','name','description','author','source']],
 ['plugins','Installed plugins',['id','name','developer','scope','status','installed_at','version','disabled_skill_names']],
 ['skills','Bundled skills',['id','display_name','name','description','parent_plugin_name','parent_plugin_id','parent_scope']],
 ['standalone_skills','Standalone skills',['id','name']],
 ['schedules','Schedules',['id','title','prompt','schedule','timezone','bucket','status','is_enabled','timing_mode','executor','thread_mode','conversation_id']],
 ['connected_app_scopes','Project connector scopes',['project_id','connector_type','display_name','scope_type','scope_id','last_sync_status']]
];
const labels={id:'ID',name:'Name',title:'Title',display_name:'Display name',created_at:'Created',updated_at:'Updated',description:'Description',author:'Author',source:'Observed in',developer:'Developer',scope:'Scope',status:'Status',installed_at:'Installed',version:'Version',disabled_skill_names:'Disabled skills',parent_plugin_name:'Plugin',parent_plugin_id:'Plugin ID',parent_scope:'Installation scope',prompt:'Instructions',schedule:'Schedule rule',timezone:'Time zone',bucket:'List',is_enabled:'Enabled',timing_mode:'Timing mode',executor:'Executor',thread_mode:'Thread mode',conversation_id:'Conversation ID',project_id:'Project ID',connector_type:'Connector',scope_type:'Scope type',scope_id:'Scope ID',last_sync_status:'Last sync status'};
// Provider adapter supplies the normalized task fields. Shared UI and Markdown
// consume the same document, with no provider calls or task execution.
function schedulesModel(raw,account){
  if(raw&&(raw.schema!=='cae.workspace-configuration.v1'||raw.active_scope?.account_id!==account))throw Error('Workspace snapshot identity mismatch.');
  const inv=raw?.schedules,rows=Array.isArray(inv?.items)?inv.items:null;
  const retained=!!(inv?.retained_from_previous_complete_snapshot||inv?.retained_from_previous_snapshot);
  const cards=[];
  for(const row of rows||[]){
    if(!row||typeof row.id!=='string'||row.workspace_id&&row.workspace_id!==account)continue;
    const r=C.scheduleRule(row.schedule),state=row.is_enabled===true?'Enabled':row.is_enabled===false?'Disabled':row.bucket==='paused'?'Paused (provider list)':row.bucket==='finished'?'Finished (provider list)':row.status||null;
    const advanced=[f('Task ID',row.id),f('Provider list',row.bucket),f('Provider status',row.status),f('Explicit enabled',row.is_enabled),f('Notifications enabled',row.notifications_enabled),f('Email enabled',row.email_enabled),f('Timing mode',row.timing_mode),f('Executor',row.executor),f('Thread mode',row.thread_mode),f('Updated',row.updated_at),f('Conversation ID',row.conversation_id),f('Page ID',row.page_id)];
    const comp=row.schedule_components;
    for(const k of ['frequency','start_time','by_day','by_month_day','by_month','by_hour','by_minute'])if(has(comp,k)&&scalar(comp[k]))advanced.push(f('Provider component: '+k,comp[k]));
    if(Array.isArray(row.triggers))advanced.push(f('Trigger references',row.triggers.filter(t=>t&&typeof t==='object').map(t=>[t.type,t.name].filter(x=>typeof x==='string').join(' · '))));
    cards.push({title:String(row.title||row.id),summary:state||'Status not returned',fields:[f('Status',state),f('Repeat task',r.repeat),f('Repeat',r.frequency,{note:r.note}),f('Start date',r.start),f('Time (DTSTART)',r.time),f('Time zone',r.timezone||row.timezone),f('End repeat',r.end),f('Next run',row.next_run_at),f('Instructions',row.prompt,{verbatim:true})],groups:[{title:'Advanced settings',fields:advanced},{title:'Original schedule rule',fields:[f('Schedule rule',row.schedule,{verbatim:true})]}]});
  }
  const coverage=inv?.status||'not_enumerated';
  const fields=[f('Inventory status',coverage),f('Entries',rows===null?null:cards.length)];
  for(const b of inv?.buckets||[])if(['scheduled','paused','finished'].includes(b.bucket))fields.push(f(b.bucket+' coverage',b.status));
  return doc('Scheduled tasks',account,raw?.captured_at,[s('Tasks',fields,{cards,note:(retained?'Retained from earlier capture. ':'')+(inv?.complete===true?'Complete saved inventory.':'Partial or unavailable inventory; absence is not proof of deletion.')})],{status:!raw?'no verified capture':retained?'retained / see coverage':'saved / see coverage',notes:['Read-only snapshot. No task execution, modification or inferred next run.']});
}
function workspaceModel(raw,account,projects=[]){
  if(raw&&(raw.schema!=='cae.workspace-configuration.v1'||raw.active_scope?.account_id!==account))throw Error('Workspace snapshot identity mismatch.');
  const projectMap=new Map(projects.map(p=>[p.id,p]));
  const sections=[];
  const id=raw?.identity;
  sections.push(s('Workspace identity',[f('Display name',id?.display_name),f('User name',id?.user_name),f('Workspace name',id?.workspace_name),f('Scope type',raw?.active_scope?.scope_type),f('Identity coverage',id?.status)]));
  for(const [key,title,keys] of inventory){
    if(key==='schedules'){const d=schedulesModel(raw,account);sections.push({...d.sections[0],title:'Schedules'});continue;}
    const section=raw?.[key],items=Array.isArray(section?.items)?section.items:[],coverage=section?.status||'not_enumerated';
    const note=(section?.complete===true?'Complete inventory. ':coverage==='not_enumerated'?'Not enumerated. ':'Coverage: '+coverage+'. ')+
      (section?.retained_from_previous_complete_snapshot||section?.retained_from_previous_snapshot?'Retained from an earlier snapshot; individual capture date may be unknown. ':'')+
      (key==='custom_gpts'?'Observed/bootstrap entries do not prove an owned-GPT inventory.':key==='skills'?'References bundled with explicitly installed plugins; not skill contents.':'');
    const cards=[];
    for(const row of items){
      if(!row||typeof row!=='object')continue;
      if(row.workspace_id&&row.workspace_id!==account)continue;
      const fs=keys.filter(k=>has(row,k)).map(k=>f(labels[k]||k,row[k],{verbatim:['prompt','schedule','description'].includes(k)}));
      if(key==='projects'){
        const p=projectMap.get(row.id);
        fs.push(f('Saved project document',p?.doc&&p.relative?p.relative:'Not available',{target:p?.doc?p.relative:null}));
      }
      cards.push({title:String(row.display_name||row.name||row.title||row.id||row.scope_id||'Unnamed item'),fields:fs});
    }
    if(key==='projects'){
      const listed=new Set(items.map(x=>x.id));
      for(const p of projects)if(!listed.has(p.id))cards.push({title:p.name,fields:[f('Project ID',p.id),f('Saved project document',p.doc&&p.relative?p.relative:'Not available',{target:p.doc?p.relative:null}),f('Provider listing','Not in this saved inventory; local record retained')]});
    }
    const fields=[f('Inventory status',coverage),f('Entries',Array.isArray(section?.items)?section.items.length:undefined)];
    if(key==='plugins'&&Array.isArray(section?.scopes))for(const x of section.scopes)if(['GLOBAL','WORKSPACE'].includes(x.scope))fields.push(f(x.scope+' coverage',x.status));
    sections.push(s(title,fields,{note,cards}));
  }
  return doc('Workspace configuration',account,raw?.captured_at,sections,{status:raw?'saved inventory / see per-section coverage':'no verified capture',notes:['Global plugin installations and workspace installations have different scopes. OAuth authorization is not inferred. No account or project Memory.']});
}
function sourceSummary(text,id){
  const raw=C.terminalJSON(text,'Machine-readable inventory');
  if(raw?.schema!=='cae.project-sources.v1'||raw.project_id!==id)return null;
  const fields=[f('Snapshot captured',raw.captured_at),f('File entries',Array.isArray(raw.files)?raw.files.length:undefined),f('Connector scopes',Array.isArray(raw.connector_scopes)?raw.connector_scopes.length:undefined),
    f('Connector coverage',raw.connector_scopes_complete===true?'Complete':raw.connector_scopes_complete===false?'Partial':undefined)];
  const cards=[];
  for(const x of Array.isArray(raw.files)?raw.files:[])cards.push({title:String(x.name||x.file_id||'Unnamed source'),fields:[f('Category',x.category),f('Download status',x.download_status),f('Saved path',x.local_path),f('File ID',x.file_id)]});
  for(const x of Array.isArray(raw.connector_scopes)?raw.connector_scopes:[])cards.push({title:String(x.name||x.scope_id||'Connector source'),fields:[f('Connector',x.provider),f('Scope',x.scope_type),f('Last sync status',x.last_sync_status),f('Download status',x.download_status)]});
  return s('Sources',fields,{cards});
}
function liveModel(snapshot,account){
  if(snapshot?.active_scope?.account_id!==account)throw Error('Configuration scope changed.');
  const meta=root.ChatArchiveMeta;
  const raw=JSON.parse(meta.renderWorkspaceConfiguration(snapshot,null));
  const projects=(snapshot.projects||[]).map(x=>meta.normalizeProject(x)).filter(x=>x?.id).map(p=>{
    if(p.workspace_id&&p.workspace_id!==account)throw Error('Project scope changed.');
    return {id:p.id,name:p.name,doc:projectModel(projectRecord(p,null),account)};
  });
  const identityEvidence=[];
  for(const row of snapshot.projects||[]){
    const p=meta.normalizeProject(row);
    if(!p?.id)continue;
    for(const x of p.files||[]){
      if(x.project_save?.project_id&&x.project_save.project_id!==p.id)throw Error('Project source scope changed.');
      identityEvidence.push(JSON.stringify(['source',p.id,x.file_id,x.id,x.name,x.size_bytes]));
    }
  }
  return {projects,identityEvidence:identityEvidence.sort(),accountDoc:snapshot.personalization?accountModel(accountRecord(snapshot.personalization,null),account):null,
   workspaceDoc:workspaceModel(raw,account,projects),schedulesDoc:schedulesModel(raw,account)};
}
const api={providerId,liveModel,accountKeys,sanitizeAccount,accountRecord,parseAccount,mergeAccount,accountModel,renderAccount,projectRecord,parseProject,mergeProject,projectModel,renderProjectRecord,workspaceModel,schedulesModel,sourceSummary};
root.CAEConfigurationProfiles=Object.assign(root.CAEConfigurationProfiles||Object.create(null),{[providerId]:Object.freeze(api)});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
