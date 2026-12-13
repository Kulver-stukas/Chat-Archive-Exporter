/* Common dialogue commit boundary. Only bundled factories can be registered.
 * The controller owns job scheduling and durable acknowledgement. A binding
 * lives only inside the caller's existing writer guard. */
(function(root){
  'use strict';
  const archive=root.CAEArchiveStoragePort;
  const digest=value=>root.CAEStructuredDocument.digest(value);
  const fail=(message,code='INVALID_STORAGE_CONTRACT')=>{throw Object.assign(Error(message),{code});};
  const corrupt=()=>fail('Dialogue checkpoint does not match the accepted job.','STAGED_CHECKSUM');
  const dimensions=['dialogue','graph','resources','references','inventory','originals','metadata'];
  const hex=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);

  function create({backends,active,legacy}){
    const factories=new Map();
    for(const backend of backends){
      const id=backend?.id;
      if(typeof id!=='string'||!/^[a-z][a-z0-9_.-]{0,63}$/.test(id)||
        factories.has(id)||typeof backend.open!=='function')fail('Invalid or duplicate dialogue storage backend.');
      factories.set(id,backend.open);
    }
    if(!factories.has(active)||!factories.has(legacy))fail('Missing active or historical dialogue backend.');

    function item({operationId,backend,providerId,workspaceId,conversationId}){
      const historical=backend===undefined;
      const backendId=historical?legacy:backend;
      const open=factories.get(backendId);
      if(!open||typeof operationId!=='string'||!/^[a-zA-Z0-9_-]{1,120}$/.test(operationId))
        fail('Unsupported dialogue backend or operation.');
      const identity=Object.freeze(archive.identity(providerId,workspaceId,conversationId));
      const intent=Object.freeze({schema:'cae.dialogue-intent.v1',backendId,operationId,identity});

      // Bind all staged metadata, including placement and restore evidence,
      // to the job. The existing codec separately verifies the actual bytes.
      function checksum(stage){
        const {key,entryId,jobId,blob,dialogue_intent,...metadata}=stage;
        return digest({intent,metadata});
      }
      function seal(metadata){
        if(historical)return metadata;
        if(metadata?.archive_checkpoint!=='cae.archive-record.v1'||!hex(metadata.sha256))corrupt();
        return {...metadata,dialogue_intent:{...intent,checksum:checksum(metadata)}};
      }
      function verify(stage){
        if(!stage||stage.jobId!==operationId)corrupt();
        if(stage.entryId!==undefined&&(!['chat:'+conversationId,'observation:'+conversationId].includes(stage.entryId)||
          stage.key!==operationId+'|'+stage.entryId))corrupt();
        if(historical){
          if(stage.dialogue_intent!==undefined)corrupt();
          return;
        }
        const {checksum:stored,...saved}=stage.dialogue_intent||{};
        if(stage.archive_checkpoint!=='cae.archive-record.v1'||!hex(stage.sha256)||
          digest(saved)!==digest(intent)||stored!==checksum(stage))corrupt();
      }
      async function bind(access){
        const port=await open(intent,access);
        if(port?.schema!==archive.SCHEMA||!['assertIdentity','assertBound','read','commit'].every(k=>typeof port[k]==='function'))
          fail('Incomplete dialogue storage port.');
        port.assertIdentity(identity);
        await port.assertBound();
        async function read(){
          await port.assertBound();
          const state=await port.read(identity,{integrity:true});
          await port.assertBound();
          return state;
        }
        async function publish(input,options={}){
          const {check=()=>{},...policy}=options;
          const validate=async()=>{await check();await port.assertBound();};
          await validate();
          let outcome;
          if(input?.kind==='checkpoint'){
            verify(input.stage);
            if(typeof port.commitCheckpoint!=='function')fail('Checkpoint operation unavailable.');
            outcome=await port.commitCheckpoint(identity,input.stage,{...policy,check:validate});
          }else if(input?.kind==='observation'){
            const {record,observation}=input;
            if(record?.identity?.conversationId!==conversationId||record.identity.workspaceId!==workspaceId||
              record.identity.providerId!==providerId)corrupt();
            if(!['inspectObservation','writeCandidate','preserveCoverage'].every(k=>typeof port[k]==='function'))
              fail('Observation operation unavailable.');
            outcome=await archive.archiveObserved(port,record,{...policy,observation,check:validate});
          }else fail('Unknown dialogue operation.');

          if(!['saved','recovered','skipped','deferred','conflict','failed'].includes(outcome?.status))
            fail('Unexpected dialogue commit result.');
          if(outcome.code==='VERIFIED_CURRENT'&&outcome.status!=='skipped')fail('Invalid dialogue verification outcome.');
          if(!['saved','recovered'].includes(outcome.status)&&outcome.code!=='VERIFIED_CURRENT')return outcome;
          // A late cancellation cannot undo a published write. Finish verification
          // under the same guard before advancing the cursor or releasing the stage.
          let state;
          try{state=await read();}
          catch(error){
            // Never turn an I/O failure after publication into an acknowledged
            // per-item failure. Preserve permission and writer recovery policy.
            if(['VAULT_GUARD_UNAVAILABLE','VAULT_GUARD_RELEASE','VAULT_STALE','VAULT_BUSY',
              'VAULT_PERMISSION_REQUIRED','VAULT_JOURNAL','WORKSPACE_CHANGED'].includes(error?.code)||
              ['NotAllowedError','SecurityError','QuotaExceededError'].includes(error?.name))throw error;
            fail('Dialogue readback failed.','VAULT_DISK_VERIFY');
          }
          if(state?.integrity!=='verified'||state.exists===false||state.revisionChanged||state.lifecycleBlocked||
            !state.revision||!hex(state.sha256)||outcome.sha256!==state.sha256)
            fail('Dialogue publication could not be verified.','VAULT_DISK_VERIFY');
          const coverage=Object.fromEntries(dimensions.map(k=>[k,typeof state.coverage?.[k]==='boolean'?state.coverage[k]:null]));
          const receipt={schema:'cae.dialogue-receipt.v1',backendId,operationId,identity,
            revisionDigest:digest(state.revision),sha256:state.sha256,integrity:'verified',coverage};
          return {...outcome,dialogueReceipt:receipt};
        }
        return Object.freeze({read,publish});
      }
      return Object.freeze({intent,seal,verify,bind});
    }
    return Object.freeze({active,item});
  }

  root.CAEDialogueStorageRegistry=Object.freeze({create});
  // Production composition. Only this existing backend is enabled. Jobs
  // written before the registry always reopen with their original backend.
  const initial=archive.dialogueBackend;
  root.CAEDialogueStorage=create({backends:[initial],active:initial.id,legacy:initial.id});
})(globalThis);
