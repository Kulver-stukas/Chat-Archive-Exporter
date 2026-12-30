/* A page receives render data and explicit callbacks. No ambient browser access. */
(function(root){
 'use strict';
 const operations=Object.freeze(['session','current','inventory','observation','diagnostics']);
 function bind(target,names){
   const port={};
   for(const name of names){
     if(typeof target?.[name]!=='function')throw new TypeError('Missing page operation '+name);
     port[name]=target[name].bind(target);
   }
   return Object.freeze(port);
 }
  const groups={
   vaultSettings:['initialize','open','reconnect','forget','accessProbe'],
   currentSection:['reviewUploads'],
   allSection:['reviewSelected'],
   librarySection:['saveCatalog','inspectCatalog','catalogFiles','catalogFetch','catalogExclude','catalogInclude','catalogLimit','catalogAll','inspect','versions','append'],
   configurationSection:['liveConfig','viewConfig','savedConfig','configHistory','collection','collectionConfig','changeOutput'],
   manualActivity:['batchStatus'],
   trashSection:['trashReview','trashMove','trashRestore'],
   toolsConnection:['workspaceReview','reviewClaim','clearClaim','inventory','replicaReview']
  };

 const owners=new Map();
 for(const [section,names] of Object.entries(groups)){
  for(const name of names){
   if(owners.has(name))throw Error('Duplicate command owner '+name);
   owners.set(name,section);
  }
  Object.freeze(names);
 }
 root.CAEPageContract=Object.freeze({
  session:target=>bind(target,['sync','ready','rootId','permission','save','observe','project','verifyRevision','summary','refreshEvidence','openProject']),
  sections:Object.freeze(groups),
  owner:action=>owners.get(action),
  vault:target=>bind(target,['run','batch','retained','workingFolders','bind','clearPayload']),
  operations,reads:target=>bind(target,operations),
  views:target=>bind(target,['current','chats','workspace']),
  workspace:target=>bind(target,['submitButton','downloadConfig']),
  policy:target=>bind(target,['restrictionKey','restriction','editRule','intervals','read','confirm','commit'])
 });
})(globalThis);
