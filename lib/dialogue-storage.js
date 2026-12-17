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
    const factories=new Map(),readers=new Map(),localReaders=new Map(),localChecks=new Map();let legacyCompatibility=null;
    const registered=archive.backendRegistry(backends);
    for(const key of registered.ids()){
      const backend=registered.get(key);
      const id=backend?.id;
      if(typeof id!=='string'||!/^[a-z][a-z0-9_.-]{0,63}$/.test(id)||
        factories.has(id)||typeof backend.open!=='function')fail('Invalid or duplicate dialogue storage backend.');
      factories.set(id,backend.open);
      if(typeof backend.enumerate==='function')readers.set(id,backend.enumerate);
      if(typeof backend.readArchived==='function')localReaders.set(id,backend.readArchived);
      if(typeof backend.checkLocal==='function')localChecks.set(id,backend.checkLocal);
      if(id===legacy)legacyCompatibility=backend.legacyCompatibility??null;
    }
    if(!factories.has(active)||!factories.has(legacy))fail('Missing active or historical dialogue backend.');

    // List views never acquire a writer or fall back to an unrelated store.
    async function enumerate({backend=active,providerId,workspaceId,access}){
      const reader=readers.get(backend);
      if(!reader||!providerId||!workspaceId)fail('Scoped dialogue enumeration unavailable.');
      const result=await reader({providerId,workspaceId},access);
      if(result?.providerId!==providerId||result.workspaceId!==workspaceId||
        !result.integrity||!result.coverage||!result.capture)fail('Invalid dialogue enumeration.');
      return result;
    }

    async function readArchived({backend=active,providerId,workspaceId,conversationId,access}){
      const reader=localReaders.get(backend);if(!reader)fail('Local archived dialogue export unavailable.','LOCAL_ARCHIVE_UNAVAILABLE');
      const id=archive.identity(providerId,workspaceId,conversationId),result=await reader(id,access);
      if(!result?.blob||!hex(result.report?.sha256)||typeof result.extension!=='string'||!/^\.[a-z0-9.]{1,20}$/.test(result.extension))fail('Invalid archived dialogue read.');
      return result;
    }
    async function checkLocal({backend=active,providerId,workspaceId,access}){
      const reader=localChecks.get(backend);if(!reader||!providerId||!workspaceId)fail('Scoped dialogue check unavailable.');
      return reader({providerId,workspaceId},access);
    }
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
      const prepared=Symbol();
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
        async function inspect(request){
          if(typeof port.inspect!=='function')fail('Dialogue inspection unavailable.');
          await port.assertBound();
          const plan=await port.inspect(identity,request);
          await port.assertBound();
          if(!['read','skip'].includes(plan?.action)||plan.action==='skip'&&!['skipped','conflict'].includes(plan.result?.status))fail('Unexpected inspection outcome.');
          if(plan.action==='skip')return {...plan,result:await verified(plan.result)};
          return plan;
        }
        async function prepare(input){
          if(typeof port.prepare!=='function')fail('Dialogue preparation unavailable.');
          await port.assertBound();
          const plan=await port.prepare(identity,input);
          await port.assertBound();
          return plan;
        }
        async function publish(input,options={}){
          const {check=()=>{},...policy}=options;
          const validate=async()=>{await check();await port.assertBound();};
          await validate();
          let outcome;
          if(input?.kind===prepared){
            // Only execute can supply an already verified and decoded stage.
            if(typeof port.commitPrepared!=='function')fail('Prepared dialogue publication unavailable.');
            outcome=await port.commitPrepared(input.record,input.stage,{...policy,check:validate});
          }else if(input?.kind==='live_observation'){
            // The existing online monitor owns a single read/commit invocation
            // under its writer guard. This is not an accepted durable stage;
            // recovery of old stages continues through execute/checkpoint.
            const {record,preparation}=input;
            if(!archive.sameIdentity(archive.recordIdentity(record),identity)||typeof port.commitPrepared!=='function')corrupt();
            if(preparation?.renderer!==policy.renderer||preparation?.out?.id!==conversationId)corrupt();
            const plan=await prepare({...preparation,record});
            await validate();
            outcome=await port.commitPrepared(record,plan,{...policy,check:validate});
          }else if(input?.kind==='checkpoint'){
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

          return verified(outcome);
        }
        async function verified(outcome){
          if(!['saved','recovered','skipped','deferred','conflict','failed'].includes(outcome?.status))
            fail('Unexpected dialogue commit result.');
          if(['VERIFIED_CURRENT','PROJECTION_UNCHANGED'].includes(outcome.code)&&outcome.status!=='skipped')fail('Invalid dialogue verification outcome.');
          if(!['saved','recovered'].includes(outcome.status)&&!['VERIFIED_CURRENT','PROJECTION_UNCHANGED'].includes(outcome.code))return outcome;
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
            revisionDigest:digest(state.revision),sha256:state.sha256,integrity:'verified',coverage,retainedScope:['projection','csd_observation'].includes(state.retainedScope)?state.retainedScope:'unknown'};
          return {...outcome,dialogueReceipt:receipt};
        }
        return Object.freeze({read,inspect,prepare,publish});
      }
      // Both schedulers delegate one complete dialogue to this command.
      // A network capture never needs a second read to resume a durable item.
      // The caller supplies the lifetime of its writer guard and its job store.
      async function execute({selection,load,prepare,stage,withBinding,acknowledge,release,check=()=>{},captureFailure}){
        const {mode,index,branchNode=null}=selection;
        if(!['current','selected'].includes(mode)||!Number.isSafeInteger(index)||index<0||
          mode==='current'&&index!==0||branchNode!==null&&(typeof branchNode!=='string'||!branchNode||branchNode.length>1024))
          fail('Invalid dialogue selection.');
        if(selection.version!==undefined&&(selection.version!==1||historical))corrupt();
        const requested={mode,index,branchNode};
        let checkpoint,replaying=false;
        const matches=record=>branchNode===null||record.identity.branchNode===branchNode;
        const stamp=record=>({schema:'cae.dialogue-command.v1',selection:requested,
          capturedBranch:record.identity.branchNode??null,semantic:record.revision.semanticSha256});
        return root.CAEArchiveJobRuntime.archiveItem({
          check,release,
          async load(){
            const saved=await load();
            // A lost pending stage must not cause a fresh provider read
            // that could silently replace the accepted branch.
            if(selection.pending!==undefined&&(!hex(selection.pending)||selection.pending!==saved?.dialogue_intent?.checksum))corrupt();
            replaying=!!saved;
            return saved;
          },
          async prepare(){
            try{
              const next=await prepare();
              if(next?.outcome)return next;
              const {record,metadata}=next;
              if(!matches(record))return {outcome:{status:'conflict',code:'SELECTION_CHANGED'}};
              const cp=archive.checkpoint(record);
              const details=seal({...metadata,internal:true,archive_checkpoint:cp.archive_checkpoint,
                sha256:cp.sha256,command:stamp(record)});
              return {blob:cp.blob,details,record};
            }catch(e){
              if(!captureFailure)throw e;
              return {outcome:captureFailure(e)};
            }
          },
          stage,
          async commit(saved){
            checkpoint=saved;
            verify(saved);
            if(selection.version===1&&(!saved.command||!saved.entryId))corrupt();
            if(selection.entryId&&saved.entryId!==selection.entryId)corrupt();
            let record=null;
            if(saved.archive_checkpoint&&(saved.command||saved.observed)){
              try{record=await archive.decodeCheckpoint(identity,saved);}
              catch(e){if(['NotReadableError','NotAllowedError','SecurityError'].includes(e.name))throw e;corrupt();}
            }
            if(saved.command&&(!record||digest(saved.command)!==digest(stamp(record))))corrupt();
            if(branchNode!==null&&(!record||!matches(record)))corrupt();
            const observed=saved.observed;
            if(saved.entryId==='observation:'+conversationId&&!observed)corrupt();
            if(observed){
              if(saved.entryId!=='observation:'+conversationId)corrupt();
              const hash=root.ChatArchiveHash.hex(new TextEncoder().encode(JSON.stringify(observed)));
              if(!record||hash!==saved.observation_sha256||observed.id!==conversationId||
                observed.updated!==record.revision.providerUpdated)corrupt();
            }
            // Validate the complete stage before any catalog side effects.
            await check();
            return withBinding(async(access,options={})=>{
              const binding=await bind(access);
              const input=observed?{kind:'observation',record,observation:observed}:
                saved.command?{kind:prepared,stage:saved,record}:{kind:'checkpoint',stage:saved};
              return binding.publish(input,{...options,check,replaying});
            },record,observed,saved);
          },
          async acknowledge(result){
            try{await acknowledge(result,checkpoint);}
            catch(e){fail('Could not acknowledge dialogue progress.','DIALOGUE_ACK_FAILED');}
          }
        });
      }
      return Object.freeze({intent,seal,verify,bind,execute});
    }
    return Object.freeze({active,item,enumerate,readArchived,checkLocal,legacyCompatibility});
  }

  root.CAEDialogueStorageRegistry=Object.freeze({create});
  // Production composition. Only this existing backend is enabled. Jobs
  // written before the registry always reopen with their original backend.
  const initial=root.CAEVaultV2Dialogue.backend;
  root.CAEDialogueStorage=create({backends:[initial],active:initial.id,legacy:initial.id});
})(globalThis);
