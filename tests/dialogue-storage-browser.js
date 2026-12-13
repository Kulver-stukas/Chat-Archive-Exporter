// Playwright evaluates this expression in the packaged MV3 worker. Only a
// private, disposable OPFS directory and synthetic provider records are used.
(async function dialogueStorageSmoke(){
  const A=globalThis.CAEArchiveStoragePort,D=globalThis.CAEDialogueStorage,S=globalThis.ChatArchiveManualStore;
  const opfs=await navigator.storage.getDirectory(),folder='cae-ci-dialogue-'+crypto.randomUUID();
  const rootHandle=await opfs.getDirectoryHandle(folder,{create:true});
  const workspaceId='11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222';
  const conversationId='aaaaaaaa-1111-4222-8333-000000000001',key='observation:'+conversationId;
  const completed=[];
  try{
    for(const providerId of ['chatgpt','claude']){
      const profile=globalThis.CAEProviderJobProfiles[providerId],writer=profile.writer();
      const operationId=crypto.randomUUID(),spec={operationId,providerId,workspaceId,conversationId,backend:D.active};
      const updated='2026-11-03T00:00:00Z';
      const observed={id:conversationId,title:'Synthetic test',created:'2026-11-02T00:00:00Z',updated,
        archived:false,projectId:'',archiveStateKnown:true,projectMembershipKnown:true,complete:true,
        completeness:{conversation:true,resources:true,metadata:true},resourceReferencesComplete:true,
        resourceInventoryComplete:true,coverageContract:1,resources:[],excludedCategories:['account_and_project_memory']};
      const record=A.capture({...observed,messages:[
        {id:'q',role:'user',content:'Test question'},{id:'a',role:'assistant',content:'Test answer'}]},
        {providerId,workspaceId,conversationId,exportedAt:updated,workspace:'Fixture',legacyResourceReferences:true});
      const cp=A.checkpoint(record);
      await S.stageObservation(operationId,key,cp.blob,D.item(spec).seal({internal:true,
        archive_checkpoint:cp.archive_checkpoint,sha256:cp.sha256,observed}));
      async function publish(){
        const item=D.item(spec),stage=await S.entry(operationId,key);
        item.verify(stage);
        const restored=await A.decodeCheckpoint(item.intent.identity,stage);
        const token=await writer.acquireLock(true,{rootHandle,workspaceId});
        let release;
        try{
          release=await writer.acquireVaultGuard(rootHandle,token,{workspaceId,jobId:operationId,operation:'manual_export'});
          const prefix=await writer.resolveWorkspacePrefix(rootHandle,writer.storage.folderName+'/Workspace_Fixture',workspaceId);
          const store=await writer.openStore(rootHandle,{requireGuard:true,guardToken:token});
          await store.useWorkspace(prefix,workspaceId);
          const binding=await item.bind({writer,store,prefix});
          return await binding.publish({kind:'observation',record:restored,observation:stage.observed},{renderer:profile.renderer()});
        }finally{try{await release?.();}finally{await token();}}
      }
      // Reopen the same IndexedDB checkpoint with a fresh guard and store.
      // No progress has been acknowledged between the two attempts.
      try{
        const first=await publish(),second=await publish(),receipt=second.dialogueReceipt;
        if(first.status!=='saved'||second.code!=='VERIFIED_CURRENT'||receipt?.integrity!=='verified'||
          receipt.identity.providerId!==providerId||receipt.coverage.dialogue!==true||
          receipt.coverage.graph!==null||first.dialogueReceipt?.sha256!==receipt.sha256||
          first.dialogueReceipt.revisionDigest!==receipt.revisionDigest)throw Error('Unverified replay for '+providerId);
        // A second operation uses the full current command. Deliberately
        // lose its progress acknowledgement, then reopen IndexedDB under
        // a different guard without obtaining another capture.
        await S.dropObservation(operationId,key);
        const commandId=crypto.randomUUID();
        let captures=0,interrupted=false;
        async function execute(){
          const item=D.item({...spec,operationId:commandId});
          return item.execute({
            selection:{mode:'current',index:0,version:1,entryId:key},
            load:()=>S.entry(commandId,key),
            prepare:async()=>{
              if(++captures!==1)throw Error('Repeated capture');
              const observation_sha256=ChatArchiveHash.hex(new TextEncoder().encode(JSON.stringify(observed)));
              return {record,metadata:{observed,observation_sha256}};
            },
            stage:({blob,details})=>S.stageObservation(commandId,key,blob,details),
            withBinding:async commit=>{
              const lock=await writer.acquireLock(true,{rootHandle,workspaceId});
              let unlock;
              try{
                unlock=await writer.acquireVaultGuard(rootHandle,lock,{workspaceId,jobId:commandId,operation:'manual_export'});
                const prefix=await writer.resolveWorkspacePrefix(rootHandle,writer.storage.folderName+'/Workspace_Fixture',workspaceId);
                const store=await writer.openStore(rootHandle,{requireGuard:true,guardToken:lock});
                await store.useWorkspace(prefix,workspaceId);
                return await commit({writer,store,prefix},{renderer:profile.renderer()});
              }finally{try{await unlock?.();}finally{await lock();}}
            },
            acknowledge:async()=>{if(!interrupted)throw Error('simulated acknowledgement failure');},
            release:()=>S.dropObservation(commandId,key)
          });
        }
        try{await execute();}catch(e){if(e.code!=='DIALOGUE_ACK_FAILED')throw e;interrupted=true;}
        if(!interrupted||!(await S.entry(commandId,key))?.command)throw Error('Missing pending command');
        const recovered=await execute();
        if(recovered.dialogueReceipt?.sha256!==receipt.sha256||captures!==1||await S.entry(commandId,key))
          throw Error('Command replay did not preserve payload');
        completed.push(providerId);
      }finally{await S.dropObservation(operationId,key);}
    }
  }finally{await opfs.removeEntry(folder,{recursive:true});}
  return completed;
})
