// Shared projection for Configuration and verified Working Vault snapshots.
(function(root){'use strict';
 // Allowlisted identity evidence stays separate from display labels and Markdown.
 function identityEvidence(snapshot,account){
  const changes=()=>{throw Object.assign(Error('Configuration scope changed.'),{code:'WORKSPACE_CHANGED'});};
  for(const row of [snapshot,snapshot.active_scope,...(snapshot.projects||[]),...(snapshot.sources||[]),...(snapshot.skills||[])]){
   if(!row)continue;
   for(const key of ['account_id','accountId'])if(row[key]!=null&&row[key]!==account)changes();
   for(const key of ['provider_id','providerId'])if(row[key]!=null&&row[key]!=='claude')changes();
  }
  const ids=new Set();
  for(const p of snapshot.projects||[]){if(!p.id||ids.has(p.id))changes();ids.add(p.id);}
  const keys=[];
  for(const x of snapshot.skills||[])if(x.id)keys.push(['skill',x.id,x.updated??null]);
  for(const x of snapshot.sources||[])if(ids.has(x.projectId)&&x.archiveStatus!=='trash')
   keys.push(['source',x.projectId,x.id??null,x.fileId??null,x.representation??null,x.updated??null]);
  return keys.map(row=>JSON.stringify(row)).sort();
 }
 function configModel(snapshot,account,{saved=false,captured=null}={}){const C=root.CAEConfigurationDocument,rows=Array.isArray(snapshot.account)?snapshot.account:[],projects=Array.isArray(snapshot.projects)?snapshot.projects:[],fields=rs=>rs.map(([label,value])=>C.field(label,value==='N/A'?null:value,{display:value==='N/A'?'N/A':null})),opts={status:saved?'Saved · partial coverage':'Live · partial coverage',notes:Array.isArray(snapshot.warnings)?snapshot.warnings:[]},doc=(title,sections)=>C.doc(title,account,captured,sections,opts),skills=(snapshot.skills||[]).map(s=>({title:s.name,summary:s.enabled===true?'Enabled':s.enabled===false?'Disabled':'N/A',fields:[C.field('Creator',s.creatorType),C.field('User invocable',s.userInvocable)]}));
 function sources(id){
  const cards=(snapshot.sources||[]).filter(r=>id&&r.projectId===id&&r.archiveStatus!=='trash').map(r=>({
   title:r.name||r.id,summary:r.kind,fields:[C.field('Representation',r.representation),C.field('Local copy',r.archiveStatus==='indexed'?'Indexed (size checked)':r.archiveStatus)]
  }));
  return C.section('Sources',[C.field('Coverage',cards.length?'Partial saved inventory':'No verified entries. Refresh configuration in the Vault.')],{cards});
 }
 return {account,identityEvidence:identityEvidence(snapshot,account),accountDoc:doc('Account',[C.section('Account',fields(rows.filter(([k])=>k==='User'))),C.section('Personalization',[C.field('User instructions',snapshot.personalization?.conversation_preferences??null,{verbatim:true}),C.field('Work function',snapshot.personalization?.work_function??null),C.field('Locale',snapshot.personalization?.locale??null),C.field('Coverage',snapshot.coverage?.personalization||null)])]),workspaceDoc:doc('Workspace',[C.section('Workspace',fields(rows.filter(([k])=>k!=='User'))),C.section('Skills inventory',[C.field('Coverage',snapshot.coverage?.skills||null)],{cards:skills})]),schedulesDoc:doc('Schedules',[C.section('Schedules',[C.field('Availability',null)])]),projects:projects.map(p=>({id:p.id,name:p.name,doc:true,display:doc(p.name,[C.section('Project',[C.field('Name',p.name),C.field('Project ID',p.id),C.field('Description',p.description,{verbatim:true}),C.field('Instructions',p.instructions,{verbatim:true})]),sources(p.id)])}))};}
 root.CAEConfigurationProfiles=Object.assign(root.CAEConfigurationProfiles||Object.create(null),{claude:Object.freeze({providerId:'claude',configModel})});
})(globalThis);
