/* One foreground owner. The host supplies fresh evidence, never a UI-authored cursor. */
(function(root){
'use strict';
function requireOK(value,code='CONFLICT'){
 if(!value)throw Object.assign(Error(code),{code});
}
function transition(s,event){
 const next={
  ready:{confirm:'preparing'},preparing:{bound:'transferring'},
  transferring:{next:'transferring',end:'verifying'},verifying:{verified:'reconciled'}
 }[s.phase]?.[event];
 requireOK(next,'STALE_ACTION');
 return {...s,phase:next,cursor:s.cursor+Number(event==='next')};
}
function createV2ToV3Orchestrator({discovery,uiProtocol,commands,stateStore}){
 let busy=false;
 async function run(plan,signal){
  requireOK(!busy,'BUSY');busy=true;
  try{
   const check=()=>requireOK(!signal.aborted,'STOPPED');
   const progress=s=>uiProtocol.update(s.phase,s.cursor,plan.operations.length);
   let state=transition({phase:'ready',cursor:0},'confirm');progress(state);
   check();await discovery.revalidate(plan);check();
   let saved=await stateStore.load();
   requireOK((saved?.revision??0)===plan.revision,'STALE_ACTION');
   if(saved)requireOK(saved.fingerprint===plan.fingerprint&&saved.rootId,'STALE_PLAN');
   await commands.prepareTarget(saved,check);
   if(!saved)saved=await stateStore.begin(plan);
   state=transition(state,'bound');
   const proofs=await stateStore.proofs(saved);
   await commands.audit(proofs,saved.pending);
   const deferred=new Map();
   // An earlier gap may precede a staged item. Reconcile the in-flight item first.
   const order=saved.pending?[saved.pending,...plan.operations.filter(k=>k!==saved.pending)]:plan.operations;
   requireOK(!saved.pending||!proofs.has(saved.pending));
   for(const op of order){
    check();progress(state);
    let proof=proofs.get(op);
    if(!proof){
     requireOK(!saved.pending||saved.pending===op);
     let staged=await stateStore.staged(saved,op);
     if(!staged){
      staged=await commands.capture(op,proofs,check);
      check();
      if(staged?.defer){
       requireOK(op.startsWith('chat/')&&['DIALOGUE_INCOMPLETE','DIALOGUE_UNKNOWN'].includes(staged.defer));
       deferred.set(op,staged.defer);state=transition(state,'next');continue;
      }
      saved=await stateStore.stage(saved,op,staged);
     }
     check();
     proof=await commands.publish(op,staged,check);
     // A completed publication must be acknowledged even if Stop was just pressed.
     await commands.verify(op,proof);
     saved=await stateStore.accept(saved,op,proof);
     proofs.set(op,proof);
    }else await commands.verify(op,proof);
    state=transition(state,'next');
   }
   requireOK(proofs.size+deferred.size===plan.operations.length&&!saved.pending);
   state=transition(state,'end');progress(state);
   check();await commands.audit(proofs,null);
   for(const [op,p] of proofs){check();await commands.verify(op,p)}
   await discovery.finish(plan);check();
   const report=commands.reconcile(proofs,deferred);
   await stateStore.finish(saved,report.counts,deferred);
   progress(transition(state,'verified'));return report;
  }finally{busy=false}
 }
 return {run};
}
root.CAERebuildProcess={createV2ToV3Orchestrator,transition,requireOK};
})(globalThis);
