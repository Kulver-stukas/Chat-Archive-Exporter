// Actual packaged MV3 worker, private OPFS and IndexedDB only. No provider
// network, user files, or injected production fault hooks.
(async function upgradeStorage(phase){
  const A=CAEArchiveStoragePort,D=CAEDialogueStorage,S=ChatArchiveManualStore;
  const key='cae.ci.upgrade.v1',opfs=await navigator.storage.getDirectory();
  const check=(v,m)=>{if(!v)throw Error(m);};
  const hash=s=>ChatArchiveHash.hex(new TextEncoder().encode(JSON.stringify(s)));
  // chrome.storage may reorder object properties. Preferences are a flat
  // typed map, not a byte-serialized document; compare every key and value.
  const prefsEqual=(a,b)=>!!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&
    Object.keys(a).every(k=>Object.hasOwn(b,k)&&Object.is(a[k],b[k]));
  const checkPrefs=(actual,expected,phase)=>check(prefsEqual(actual,expected),
    'Preferences changed ('+phase+'): expected='+JSON.stringify(expected)+' actual='+JSON.stringify(actual));
  const version=chrome.runtime.getManifest().version;
  const workspaceId='11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222';
  const conversationId='aaaaaaaa-1111-4222-8333-000000000001';
  const entryId='observation:'+conversationId;
  const make=(spec,append)=>{
    const updated=append?'2026-11-04T00:00:00Z':'2026-11-03T00:00:00Z';
    const observed={id:conversationId,title:'Upgrade fixture',created:'2026-11-02T00:00:00Z',updated,
      archived:false,projectId:'',archiveStateKnown:true,projectMembershipKnown:true,complete:true,
      completeness:{conversation:true,resources:true,metadata:true},resourceReferencesComplete:true,
      resourceInventoryComplete:true,coverageContract:1,resources:[],excludedCategories:['account_and_project_memory']};
    const messages=[{id:'q',role:'user',content:'Upgrade question'},{id:'a',role:'assistant',content:'Upgrade answer'}];
    if(append)messages.push({id:'q2',role:'user',content:'Second question'},{id:'a2',role:'assistant',content:'Second answer'});
    const record=A.capture({...observed,messages},{providerId:spec.providerId,workspaceId,conversationId,exportedAt:updated,workspace:'Fixture',legacyResourceReferences:true});
    return {record,metadata:{observed,observation_sha256:hash(observed)}};
  };
  async function execute(dir,spec,prepare,interrupt=false){
    const profile=CAEProviderJobProfiles[spec.providerId],writer=profile.writer();
    return D.item(spec).execute({selection:{mode:'current',index:0,version:1,entryId},
      load:()=>S.entry(spec.operationId,entryId),prepare,
      stage:({blob,details})=>S.stageObservation(spec.operationId,entryId,blob,details),
      withBinding:async commit=>{
        if(interrupt)throw Error('CI_STOP_AFTER_STAGE');
        const token=await writer.acquireLock(true,{rootHandle:dir,workspaceId});let release;
        try{
          release=await writer.acquireVaultGuard(dir,token,{workspaceId,jobId:spec.operationId,operation:'manual_export'});
          const prefix=await writer.resolveWorkspacePrefix(dir,writer.storage.folderName+'/Workspace_Fixture',workspaceId);
          const store=await writer.openStore(dir,{requireGuard:true,guardToken:token});await store.useWorkspace(prefix,workspaceId);
          return await commit({writer,store,prefix},{renderer:profile.renderer()});
        }finally{try{await release?.();}finally{await token();}}
      },acknowledge:async()=>{},release:()=>S.dropObservation(spec.operationId,entryId)});
  }
  if(phase==='before'){
    check(version==='0.2.2.57','Wrong producer version');
    const folder='cae-ci-upgrade-'+crypto.randomUUID(),dir=await opfs.getDirectoryHandle(folder,{create:true}),rows=[];
    const prefs=await ChatArchiveExportPreferences.patch({thinking:false,uploadedFiles:false});
    check(prefs.thinking===false&&prefs.uploadedFiles===false&&Number.isSafeInteger(prefs._revision),'Producer preference patch not applied');
    checkPrefs(await ChatArchiveExportPreferences.get(),prefs,'producer readback');
    for(const providerId of ['chatgpt','claude']){
      const spec={providerId,workspaceId,conversationId,backend:D.active,operationId:crypto.randomUUID()};
      const first=await execute(dir,spec,async()=>make(spec,false));
      check(first.status==='saved'&&first.dialogueReceipt?.integrity==='verified','Producer commit '+providerId);
      spec.operationId=crypto.randomUUID();
      try{await execute(dir,spec,async()=>make(spec,true),true);throw Error('Missing stop');}
      catch(e){if(e.message!=='CI_STOP_AFTER_STAGE')throw e;}
      const stage=await S.entry(spec.operationId,entryId);D.item(spec).verify(stage);
      rows.push({spec,prior:first.dialogueReceipt.sha256,stage:stage.sha256,command:stage.dialogue_intent.checksum});
    }
    await chrome.storage.local.set({[key]:{folder,rows,prefs,id:chrome.runtime.id}});
    checkPrefs((await chrome.storage.local.get(key))[key]?.prefs,prefs,'producer fixture roundtrip');
    return {version,id:chrome.runtime.id,providers:rows.map(r=>r.spec.providerId)};
  }
  const saved=(await chrome.storage.local.get(key))[key];
  check(version==='0.2.2.58'&&saved?.id===chrome.runtime.id,'Profile/ID/version changed');
  const prefs=await ChatArchiveExportPreferences.get();checkPrefs(prefs,saved.prefs,'consumer after upgrade');
  const dir=await opfs.getDirectoryHandle(saved.folder),providers=[];
  for(const row of saved.rows){
    const {spec}=row,writer=CAEProviderJobProfiles[spec.providerId].writer();
    const old=await writer.readArchivedChat(dir,workspaceId,conversationId);check(old.report.sha256===row.prior,'Prior bytes changed');
    const stage=await S.entry(spec.operationId,entryId);D.item(spec).verify(stage);
    check(stage.sha256===row.stage&&stage.dialogue_intent.checksum===row.command,'Checkpoint changed');
    const result=await execute(dir,spec,async()=>{throw Error('Unexpected recapture after upgrade');});
    check(result.status==='saved'&&result.dialogueReceipt?.integrity==='verified','Replay not saved '+spec.providerId);
    const current=await writer.readArchivedChat(dir,workspaceId,conversationId);
    check(current.report.sha256===result.dialogueReceipt.sha256&&current.report.sha256!==row.prior&&
      (await current.blob.text()).includes('Second answer')&&!(await S.entry(spec.operationId,entryId)),'Readback/checkpoint retirement failed');
    providers.push(spec.providerId);
  }
  await opfs.removeEntry(saved.folder,{recursive:true});await chrome.storage.local.remove(key);
  return {version,id:chrome.runtime.id,providers};
})
