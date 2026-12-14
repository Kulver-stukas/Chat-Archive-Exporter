/* Composition boundary for installed services and a read-only scoped query.
 * Compatibility engines stay where they are. This snapshot is presentation
 * data; it is not accepted as authority by any command or writer. */
(function(root){'use strict';
 const K=()=>root.CAECapabilities,callable=(o,...names)=>names.every(n=>typeof o?.[n]==='function');
 function storageFor(descriptor,registry=root.ChatArchiveProviders){
  const legacy=descriptor.id===registry.legacy.id;
  const profile=legacy?root.ChatArchiveStorageProfile:root.CAEProviderStorageProfiles?.[descriptor.id]?.profile;
  const writer=legacy?root.ChatArchiveVault:root.CAEProviderStorageProfiles?.[descriptor.id]?.writer?.();
  return {profile,writer,legacy};
 }
 function servicesFor(descriptor,{registry=root.ChatArchiveProviders,background,ui=false,bindings={}}={}){
  const {writer,legacy}=storageFor(descriptor,registry),port=background?.port(descriptor.id);
  const manual=root.ChatArchiveManualJobs,snapshot=root.CAEWorkspaceSnapshot,library=root.ChatArchiveLibraryJobs;
  const services={
   renderer:callable(root.ChatArchiveMarkdown,'createRenderer')&&callable(root.CAECSDCore,'compile'),
   selection:callable(root.ChatArchiveExportSelection,'validate'),
   workspace_export:legacy?callable(manual,'submit'):callable(snapshot,'submit'),
   download:descriptor.operations.includes('observeConversation')&&callable(manual,'submit','downloadChanged'),
   writer:callable(writer,'acquireVaultGuard','restoreWorkspaceDirectory','permissionState'),
   monitor:callable(port,'enable','pause','inspect'),
   resource_monitor:legacy?callable(library,'monitor','inspect'):root.CAECatalogJobs?.supports?.(descriptor.id)===true&&callable(root.CAECatalogJobs,'monitor','inspect'),
   chat_lifecycle:legacy?descriptor.operations.includes('conversationLifecycle')&&callable(port,'hint'):callable(port,'prepareDeletion','completeDeletion'),
   resource_lifecycle:legacy&&descriptor.operations.includes('libraryPage')&&callable(library,'monitor','inspect'),
   trash:callable(root.ChatArchiveTrashJobs,'review','submitFor','inspect'),
   integrity:legacy?callable(root.ChatArchiveVaultIntegrity,'scan'):callable(root.ChatArchiveVaultIntegrity,'createForWriter'),
   maintenance:legacy&&callable(root.ChatArchiveVaultMaintenance,'build','run'),
   reconciliation:!legacy&&callable(snapshot,'review','submit'),
   legacy_import:legacy&&callable(root.ChatArchiveVaultImport,'plan','accept','runEntry'),
   activity:root.CAECommonActivity?.supports?.(descriptor.id)===true&&callable(root.CAECommonActivity,'inspect','record')||legacy&&callable(root.ChatArchiveWorkspaceActivity,'read','publish'),
   diagnostics:callable(root.ChatArchiveVaultDiagnostics,'reportFor'),
   preferences:legacy&&callable(root.CAEPortablePreferences,'read','write'),
   navigation:callable(root.CAEUINavigation,'remember','restore')
  };
  if(ui){
   // These services execute in the current foreground surface. A popup may
   // legitimately lack an Integrity/Maintenance controller loaded by a panel.
   services.download=descriptor.operations.includes('observeConversation')&&callable(root.CAEConversationPackage,'build')&&callable(root.ChatArchiveZip,'makeZip');
   services.diagnostics=callable(root.CAEProviderTools,'attach');
   if(callable(bindings.reconciliation,'review','refresh'))services.reconciliation=true;
  }
  return services;
 }
 function create({registry=root.ChatArchiveProviders,background,getTab=id=>chrome.tabs.get(id),transport=id=>root.ChatArchiveJobTransport.forProvider(id),now=()=>new Date().toISOString(),storage=descriptor=>storageFor(descriptor,registry),services=descriptor=>servicesFor(descriptor,{registry,background})}={}){
  const failure=code=>Object.assign(Error('Capability context unavailable.'),{code});
  async function inspect(o){
   const descriptor=registry.get(o?.provider),epoch=o?.context_epoch;
   if(!descriptor||!Number.isInteger(o.tabId)||!(typeof epoch==='string'&&epoch.length>0&&epoch.length<=256&&!/[\x00-\x1f\x7f]/.test(epoch)||Number.isSafeInteger(epoch)&&epoch>=0))throw failure('WORKSPACE_UNVERIFIED');
   const s=storage(descriptor),p=s.profile,V=s.writer;
   if(!(p?p.validAccount(o.account):root.ChatArchiveProviderContracts.validAccountKey(o.account)))throw failure('WORKSPACE_UNVERIFIED');
   const context={provider:descriptor.id,account_id:o.account,context_epoch:epoch,verified:false,observed_at:now()};
   const bound={compatible:p?.providerId===descriptor.id&&p.workspaceSchema==='cae.chats.v2'&&p.indexSchema==='cae.resources.v2',bound:false,permission:p?'unknown':'no_handle',rootCompatible:null,registered:false,localResourceTrash:p?.localResourceTrash===true,maintenanceIdentity:typeof p?.maintenanceSourceIdentity==='function'&&p.localResourceTrash===true};
   const observations={...context,features:{}};let error=null;
   try{
    const tab=await getTab(o.tabId);
    if(tab?.discarded||registry.resolve(tab?.url)?.id!==descriptor.id)throw failure('WAIT_TAB');
    const t=transport(descriptor.id),verify=async()=>{const found=await t.verifyTab({tabId:o.tabId,accountId:o.account,timeout:8000,ensure:false,forceStatus:true});try{if(!registry.identityFor(descriptor.id,found.scope)||found.scope.accountId!==o.account)throw failure('WORKSPACE_CHANGED');}finally{found.rpc.close();}};
    await verify();context.verified=true;
    let dir=null;
    if(p&&callable(V,'restoreWorkspaceDirectory','permissionState')){
     dir=await V.restoreWorkspaceDirectory(o.account);bound.bound=!!dir;
     const permission=await V.permissionState(dir);bound.permission=['granted','prompt','denied','no_handle'].includes(permission?.state)?permission.state:'unknown';
     if(dir&&bound.permission==='granted'){
      if(callable(V,'readJson','registeredWorkspace')){
       const manifest=await V.readJson(dir,root.CAEVaultLayout.rootManifest);
       bound.rootCompatible=manifest?manifest.schema==='cae.vault.v2'&&manifest.schema_version===2:null;
       if(bound.rootCompatible){
        const row=await V.registeredWorkspace(dir,o.account);
        if(row&&(row.schema!=='cae.workspace-registration.v2'||row.provider_id!==descriptor.id||row.account_id!==o.account||!p.validPrefix(row.prefix)))throw failure('VAULT_STALE');
        bound.registered=!!row;
       }
      }
      // Retain a physical-root check without acquiring a writer, requesting
      // permission, creating a root, or reading conversation contents.
      const after=await V.restoreWorkspaceDirectory(o.account);
      if(!after||typeof dir.isSameEntry!=='function'||!await dir.isSameEntry(after))throw failure('VAULT_CHANGED');
     }
    }
    await verify();
    if(dir&&bound.permission==='granted'){const after=await V.restoreWorkspaceDirectory(o.account);if(!after||typeof dir.isSameEntry!=='function'||!await dir.isSameEntry(after))throw failure('VAULT_CHANGED');}
   }catch(e){error=K().observationError(e);if(!context.verified||['WORKSPACE_CHANGED','WORKSPACE_UNVERIFIED','WAIT_TAB','AUTH_REQUIRED'].includes(e?.code)||e?.httpStatus===401)context.verified=false;
    for(const id of Object.keys(root.CAECapabilityCatalog.features))observations.features[id]=error;
   }
   context.observed_at=now();observations.observed_at=context.observed_at;
   const registered=services(descriptor),effective=K().resolve(descriptor.capabilityDeclaration,{context,services:registered,storage:bound,observations});
   return {schema:'cae.capability-snapshot.v1',surface:'worker',provider:descriptor.id,context,services:registered,storage:bound,observations,error,effective};
  }
  return Object.freeze({inspect});
 }
 function report(snapshot,descriptor,{registry=root.ChatArchiveProviders,ui=true,bindings={}}={}){
  if(snapshot?.schema!=='cae.capability-snapshot.v1'||snapshot.provider!==descriptor.id||snapshot.context?.provider!==descriptor.id)throw Error('Capability snapshot scope mismatch.');
  const services={...snapshot.services};if(ui)for(const [id,present]of Object.entries(servicesFor(descriptor,{registry,ui:true,bindings})))if(present)services[id]=true;
  const effective=K().resolve(descriptor.capabilityDeclaration,{context:snapshot.context,services,storage:snapshot.storage,observations:snapshot.observations});
  // Support reports contain neither account IDs, filesystem paths, resource
  // locators nor the transient foreground epoch. No raw error is copied.
  return {schema:'cae.capability-report.v1',catalog_schema:root.CAECapabilityCatalog.schema,surface:ui?'foreground_with_worker':'worker',provider:descriptor.id,scope_verified:snapshot.context.verified===true,
   declaration:descriptor.capabilityDeclaration,effective:{schema:effective.schema,observed_at:effective.observed_at,features:effective.features},query_error:snapshot.error?.reason||null};
 }
 const api=Object.freeze({create,servicesFor,storageFor,report});root.CAECapabilityRuntime=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
