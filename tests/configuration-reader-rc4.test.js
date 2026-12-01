'use strict';
const assert=require('node:assert/strict'),{createEnvironment}=require('./manual-fixtures');
const Zip=require('../lib/zip.js');
(async()=>{
 const e=createEnvironment(),V=e.box.ChatArchiveVault,C=e.box.CAEConfigurationDocument,F=e.box.CAEConfigurationProfiles.chatgpt,R=e.box.CAEConfigurationReader,M=e.box.ChatArchiveMeta,W=e.box.CAEConfigurationWriter;
 const A=e.account,other='g-p-22222222222222222222222222222222',time='2026-12-01T10:00:00.000Z';
 const g=await e.guardedStore(),v=g.v,prefix=g.prefix;
 await v.registerContainers(V.storage.containerSpecs([{id:e.pid,name:'Same name'},{id:other,name:'Same name'}]));
 const a=await e.containerPath('project',e.pid),b=await e.containerPath('project',other);
 const text='  Exact instructions \n\n- item | value\n\n'+String.fromCharCode(96).repeat(3)+'js\nx\n'+String.fromCharCode(96).repeat(3)+'\n';
 const raw={name_user_message:'Example | Nick',role_user_message:'Researcher',about_model_message:text,enabled:false,personality_traits:{warmth:'more',verbosity:2},disabled_tools:[],memory:'NEVER_EXPORT',other_user_message:''};
 const oldAccount='# ChatGPT user personalization\n\nSnapshot captured: '+time+'\n\n## Available settings (JSON)\n\n'+C.fenced(JSON.stringify(raw,null,2),'json')+'\n';
 const put=(path,text)=>v.writeText(path,text,{kind:'metadata',key:A+'|'+path});
 await put(prefix+'/_personalization.md',oldAccount);
 const ctx={active_scope:{account_id:A},projects_complete:true,projects:[{gizmo:{id:e.pid,display:{name:'Same name'}}},{gizmo:{id:other,display:{name:'Same name'}}}],
   installed_plugins:{status:'partial',complete:false,items:[{id:'p1',name:'Plugin',scope:'GLOBAL',status:'DISABLED',authorization:{token:'NEVER_EXPORT'}}]},
   bundled_skills:{status:'partial',complete:false,items:[{id:'s1',name:'Skill',parent_plugin_id:'p1',parent_scope:'GLOBAL'}]},schedules:{status:'complete',complete:true,items:[]}};
 await put(prefix+'/_workspace_configuration.json',M.renderWorkspaceConfiguration(ctx,time));
 const bt=String.fromCharCode(96);
 const legacy=['# Project: Same name','','| Property | Value |','|---|---|','| Project ID | '+bt+e.pid+bt+' |','| Workspace ID | '+bt+A+bt+' |',
  '| Created | unknown |','| Updated | unknown |','| Archived | no |','| Snapshot captured | '+time+' |','','## Description','','(empty)','','## Instructions','',text,'','## Display settings','',
  C.fenced(JSON.stringify({theme:'#00ffff',emoji:'book'},null,2),'json'),'','The snapshot records the project configuration at export time, not the historical instructions for individual chats.','Project and account Memory content is intentionally excluded.',''].join('\n');
 await put(a+'/_project.md',legacy);
 const fresh={id:other,workspace_id:A,name:'Same name',instructions:'Other instructions',description:'',emoji:'book',theme:'#00FF00',field_presence:{instructions:true,description:true,emoji:true,theme:true}};
 await put(b+'/_project.md',M.renderProject(fresh,time));
 const source={id:e.pid,name:'Same name',files:[],connectors:[],connector_scopes_complete:true};
 await put(a+'/_sources.md',M.renderSources(source,time));
 await g.release();
 const receipts=await V.inspectTransactions(e.root,A),snap=await R.load(e.root,A,F),again=await V.inspectTransactions(e.root,A);
 assert.equal(again.counts.committed,receipts.counts.committed,'reader makes no transactions');
 assert.equal(snap.projects.length,2);
 const fields=d=>d.sections.flatMap(s=>s.fields);
 const find=(d,l)=>fields(d).find(f=>f.label===l);
 assert.equal(find(snap.accountDoc,'Instructions for ChatGPT').value,text);
 assert.equal(find(snap.accountDoc,'Personalization enabled').value,false);
 assert.equal(find(snap.accountDoc,'Other custom instructions').state,'empty');
 assert.equal(find(snap.accountDoc,'Characteristics enabled').state,'unavailable');
 assert.equal(C.labelValue(find(snap.accountDoc,'Warm')),'More');
 assert.equal(C.labelValue(find(snap.accountDoc,'Verbosity')),'2');
 assert.equal(find(R.projectFor(snap,e.pid).doc,'Instructions').value,text);
 assert.equal(find(R.projectFor(snap,e.pid).doc,'Description').state,'unknown');
 assert.equal(find(R.projectFor(snap,other).doc,'Description').state,'empty');
 assert.equal(find(R.projectFor(snap,other).doc,'Instructions').value,'Other instructions');
 assert(!R.single(snap,'projects',other).text.includes('Example | Nick'),'project only contains project-scoped metadata');
 const entries=R.bundle(snap),names=new Set(entries.map(x=>x.path));
 assert.equal(entries.length,names.size);
 const md=R.single(snap,'account').text;
 assert(md.includes(text));assert(!md.includes('NEVER_EXPORT'));assert(md.includes('Example \\| Nick'));
 assert(entries.every(x=>!x.content.includes('NEVER_EXPORT')));
 for(const row of entries.filter(x=>x.path==='README.md'||x.path==='_workspace_configuration.md')){
   for(const link of row.content.matchAll(/\]\(([^)]+)\)/g))assert(names.has(decodeURIComponent(link[1])),'relative ZIP link resolves: '+link[1]);
 }
 const zip=await Zip.makeZip(entries);assert(zip.size>0);
 await assert.rejects(()=>R.load(e.root,'other-workspace',F),/registered v2/);
 // Checksum mismatch, not a local edited instruction displayed as verified.
 const g2=await e.guardedStore();
 const edited=await V.lookupFile(e.root,b+'/_project.md');edited.handle.bytes=new TextEncoder().encode('Locally modified');
 const damaged=await R.load(e.root,A,F);assert.equal(R.projectFor(damaged,other).doc,null);assert(damaged.warnings.some(x=>x.includes('Metadata changed locally')));
 const write=await W.write(g2.v,b+'/_project.md',M.renderProject(fresh,time),A);assert.equal(write.status,'conflict');
 await g2.release();
 console.log('PASS: offline verified configuration, same-name project IDs, legacy/typed availability, exact instructions, scoped ZIP links, no writer receipts, local edit protection');
})().catch(e=>{console.error(e);process.exitCode=1;});
