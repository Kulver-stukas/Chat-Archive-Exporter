/* Reviewed semantic vocabulary. Data only: no transport, storage or UI work.
 * Service IDs identify maintained implementations, never provider claims.
 * Hook alternatives are OR-of-AND lists of existing descriptor operations. */
(function(root){
  'use strict';
  function freeze(value){
    if(value&&typeof value==='object'&&!Object.isFrozen(value)){
      for(const item of Object.values(value))freeze(item);
      Object.freeze(value);
    }
    return value;
  }
  const entry=(owner,options={})=>({owner,dependencies:[],anyDependencies:[],hooks:[],services:[],storage:false,vault:false,registration:false,facets:[],options:{},surfaces:[],...options});
  const session=['identity.session'];
  const features={
    'identity.session':entry('adapter',{hooks:[['status']],surfaces:['status']}),
    'inventory.chats':entry('adapter',{dependencies:session,hooks:[['listAll']],facets:['active_chats','archived_chats','owned_active_projects','shared_projects','archived_projects'],surfaces:['chats']}),
    'inventory.projects':entry('adapter',{dependencies:session,hooks:[['listAll','getWorkspaceSnapshot']],facets:['owned_active_projects','shared_projects','archived_projects'],surfaces:['chats','configuration']}),
    'inventory.archive':entry('adapter',{dependencies:['inventory.chats'],hooks:[['listAll']],surfaces:['chats']}),
    'inventory.containers.gpts':entry('adapter',{dependencies:['inventory.chats'],hooks:[['listAll','getWorkspaceSnapshot']],surfaces:['chats','configuration']}),
    'conversation.read':entry('adapter',{dependencies:session,hooks:[['getChat']],surfaces:['current','chats']}),
    'conversation.current':entry('adapter',{dependencies:['conversation.read'],hooks:[['readCurrent']],surfaces:['current']}),
    'conversation.thinking.visible':entry('adapter',{dependencies:['conversation.read'],hooks:[['getChat']],surfaces:['current','settings']}),
    'inventory.resources':entry('adapter',{dependencies:session,hooks:[['libraryInventory']],surfaces:['files']}),
    'resources.originals':entry('adapter',{dependencies:['inventory.resources'],hooks:[['resourceRead'],['sourceLocation','assetLocation','attachmentLocation']],surfaces:['files','current']}),
    'resources.extracted':entry('adapter',{dependencies:['inventory.resources'],hooks:[['resourceRead']],surfaces:['files','current']}),
    'resources.native_documents':entry('adapter',{dependencies:['conversation.read'],hooks:[['getChat']],surfaces:['current','files']}),
    'configuration.account':entry('adapter',{dependencies:session,hooks:[['getWorkspaceSnapshot']],surfaces:['configuration']}),
    'configuration.workspace':entry('adapter',{dependencies:session,hooks:[['getWorkspaceSnapshot']],surfaces:['configuration']}),
    'configuration.projects':entry('adapter',{dependencies:['inventory.projects'],hooks:[['getWorkspaceSnapshot']],surfaces:['configuration']}),
    'configuration.schedules':entry('adapter',{dependencies:['configuration.workspace'],hooks:[['getWorkspaceSnapshot']],surfaces:['configuration']}),
    'configuration.skills':entry('adapter',{dependencies:['configuration.workspace'],hooks:[['getWorkspaceSnapshot']],surfaces:['configuration']}),
    'export.current':entry('common',{dependencies:['conversation.current','conversation.read'],services:['renderer'],surfaces:['current']}),
    'export.selection':entry('common',{dependencies:['conversation.read'],anyDependencies:[['conversation.current'],['inventory.chats']],services:['selection','renderer'],surfaces:['current','chats']}),
    'export.workspace':entry('common',{dependencies:['inventory.chats','conversation.read'],services:['workspace_export','renderer'],surfaces:['chats']}),
    'export.download':entry('common',{services:['download'],surfaces:['current','chats','files','configuration']}),
    'export.vault':entry('common',{services:['writer'],storage:true,vault:true,surfaces:['current','chats','files','configuration']}),
    'monitor.chats':entry('combined',{dependencies:['inventory.chats','conversation.read'],services:['monitor','writer'],storage:true,vault:true,registration:true,options:{scope:['active','workspace'],enrollment:['tracked','tracked_and_new','all']},surfaces:['monitor','settings']}),
    'monitor.project_sources':entry('combined',{dependencies:['inventory.projects','configuration.projects','resources.originals'],hooks:[['backgroundPage','sourceLocation']],services:['monitor','writer'],storage:true,vault:true,registration:true,surfaces:['monitor','settings']}),
    'monitor.resources.metadata':entry('combined',{dependencies:['inventory.resources'],hooks:[['libraryPage'],['libraryInventory']],services:['resource_monitor','writer'],storage:true,vault:true,registration:true,surfaces:['monitor','files']}),
    'lifecycle.chat.deletion_observation':entry('combined',{dependencies:['inventory.chats'],hooks:[['conversationLifecycle'],['status','listAll']],services:['chat_lifecycle'],surfaces:['monitor']}),
    'lifecycle.chat.restoration_observation':entry('combined',{dependencies:['inventory.chats'],hooks:[['conversationLifecycle']],services:['chat_lifecycle'],surfaces:['monitor']}),
    'lifecycle.resource.deletion_observation':entry('combined',{dependencies:['inventory.resources'],hooks:[['libraryPage']],services:['resource_lifecycle'],surfaces:['monitor']}),
    'vault.trash.chats':entry('common',{services:['trash','writer'],storage:true,vault:true,registration:true,surfaces:['trash','chats']}),
    'vault.trash.files':entry('common',{services:['trash','writer'],storage:true,vault:true,registration:true,surfaces:['trash','files']}),
    'vault.trash.move_restored':entry('common',{dependencies:['vault.trash.chats'],services:['trash','writer'],storage:true,vault:true,registration:true,surfaces:['trash','chats']}),
    'vault.integrity':entry('common',{services:['integrity'],storage:true,vault:true,registration:true,surfaces:['tools']}),
    'vault.maintenance':entry('common',{services:['maintenance','writer'],storage:true,vault:true,registration:true,surfaces:['tools']}),
    'vault.reconciliation':entry('common',{dependencies:['inventory.chats'],services:['reconciliation','writer'],storage:true,vault:true,registration:true,surfaces:['tools']}),
    'vault.import.legacy_v1':entry('common',{services:['legacy_import','writer'],storage:true,vault:true,surfaces:['tools']}),
    'history.activity':entry('common',{services:['activity'],storage:true,vault:true,registration:true,surfaces:['monitor']}),
    'diagnostics.archive':entry('common',{services:['diagnostics'],surfaces:['monitor','tools']}),
    'settings.portable':entry('common',{services:['preferences','writer'],storage:true,vault:true,registration:true,surfaces:['settings']}),
    'ui.navigation':entry('common',{services:['navigation'],surfaces:['current','chats','files','configuration','monitor','settings','tools']})
  };
  const api=freeze({schema:'cae.feature-catalog.v1',features});
  root.CAECapabilityCatalog=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis==='object'?globalThis:this);
