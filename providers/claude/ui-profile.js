/* Provider owns labels and projections; common UI only consumes this profile. */
(function(root){'use strict';
 const na=x=>x==null||x===''?'N/A':String(x);
 (root.CAEProviderUIProfiles ||= Object.create(null)).claude=Object.freeze({providerId:'claude',label:'Claude',logo:'icons/provider-claude.svg',scopeLine:s=>'Claude - '+na(s.userName)+' · '+na(s.organizationId?.slice(0,8)),
  chatTitle:'Conversations',chatSearch:'Search chats or Projects',containerOptions:[['all','All containers'],['project','Projects'],['unassigned','Without Project']],
  fileTitle:'Files / Artifacts',fileSearch:'Search files or Projects',fileNote:'Project sources, artifact catalogs and discovered chat files. Inventory is partial.',
  chatNote:inv=>['Active chats'+(inv?.coverage?.archivedChats===true?' and archived-query results':''),'Owned active Projects. Shared/archived Projects: N/A.'].join(' · ')+(inv?.coverage?.ownedActiveProjects===false?' Some project inventories incomplete.':''),
  archiveFilter:true,
  configNote:'Live available settings only. Account-wide personalization, schedules and Memory excluded or unavailable.',
  configSections:{account:'Account',workspace:'Workspace',projects:'Projects',schedules:'Schedules'},
  configRows:(snapshot,mode)=>mode==='projects'?snapshot.projects.map(p=>[p.name,p.instructions==null?'N/A':p.instructions]):mode==='account'?snapshot.account.filter(([k])=>k==='User'):mode==='workspace'?[...snapshot.account.filter(([k])=>k!=='User'),['Skills inventory',snapshot.coverage?.skills==='observed_inventory'||snapshot.coverage?.skills==='partial'?(snapshot.skills?.map(x=>x.name+' · '+(x.enabled===true?'Enabled':x.enabled===false?'Disabled':'N/A')).join('\n')||'(empty observed inventory)'):'N/A']]:[['Schedules','N/A']],
  fileRow:f=>[f.name,[f.project||'',f.kind,'Size: '+(f.size==null?'N/A':f.size.toLocaleString()+' B'),...(f.contentLength==null?[]:['Content length: '+f.contentLength.toLocaleString()]),...(f.estimatedTokens==null?[]:['Estimated tokens: '+f.estimatedTokens.toLocaleString()]),f.representation==='original'?'Original: requestable':f.representation==='extracted_text'?'Extracted text: requestable':'Original: N/A',...(f.componentCount==null?[]:[f.componentCount+' components'])].join(' · ')],
  markdownProfile:{providerId:'claude',displayName:'Claude',defaultSource:c=>'https://claude.ai/chat/'+c.id,mapSandboxLinks:s=>s}});
})(globalThis);
