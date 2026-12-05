/* Provider owns labels and projections; common UI only consumes this profile. */
(function(root){'use strict';
 const na=x=>x==null||x===''?'N/A':String(x);
 (root.CAEProviderUIProfiles ||= Object.create(null)).claude=Object.freeze({providerId:'claude',label:'Claude',logo:'icons/provider-claude.svg',scopeLine:s=>'Claude - '+na(s.userName)+' · '+na(s.organizationId?.slice(0,8)),
  chatTitle:'Conversations',chatSearch:'Search chats or Projects',containerOptions:[['all','All containers'],['project','Projects'],['unassigned','Without Project']],
  fileTitle:'Project Sources / Files',fileSearch:'Search files or Projects',fileNote:'Project Sources metadata only; original files N/A.',
  chatNote:inv=>['Active chats'+(inv?.coverage?.archivedChats===true?' and archived-query results':''),'Owned active Projects. Shared/archived Projects: N/A.'].join(' · ')+(inv?.coverage?.ownedActiveProjects===false?' Some project inventories incomplete.':''),
  archiveFilter:true,
  configNote:'Live available settings only. Account-wide personalization, schedules and Memory excluded or unavailable.',
  configSections:{account:'Account',workspace:'Workspace',projects:'Projects',schedules:'Schedules'},
  configRows:(snapshot,mode)=>mode==='projects'?snapshot.projects.map(p=>[p.name,p.instructions==null?'N/A':p.instructions]):mode==='account'?snapshot.account.filter(([k])=>k==='User'):mode==='workspace'?snapshot.account.filter(([k])=>k!=='User'):[['Schedules','N/A']],
  fileRow:f=>[f.name,[f.project,f.kind,'Size: '+(f.size==null?'N/A':f.size.toLocaleString()+' B'),...(f.contentLength==null?[]:['Content length: '+f.contentLength.toLocaleString()]),...(f.estimatedTokens==null?[]:['Estimated tokens: '+f.estimatedTokens.toLocaleString()]),'Original: N/A'].join(' · ')],
  markdownProfile:{providerId:'claude',displayName:'Claude',defaultSource:c=>'https://claude.ai/chat/'+c.id,mapSandboxLinks:s=>s}});
})(globalThis);
