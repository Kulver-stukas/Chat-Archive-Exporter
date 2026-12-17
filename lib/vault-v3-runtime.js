/* Common browser composition: registered typed backend, explicitly scoped
 * development access only. Ordinary v2 dialogue jobs remain unchanged.
 * No message route, migration, automatic scheduler, or UI activation. */
(function(root){'use strict';
 const F=root.CAEVaultV3FSA,R=root.CAEReadableVault,RF=root.CAEReadableVaultFSA,S=root.CAEArchiveStoragePort;
 const known=new Set(['cae.conversation','cae.conversation.message','cae.conversation.visible_predecessor','cae.conversation.path_context',
  'cae.storage.binary',R.TYPE,RF.TYPE]);
 const supports=(type,version)=>version===1&&known.has(type);
 function create({fault}={}){
  const legacy={id:'vault-v2',open:()=>{throw Error('Typed artifacts unsupported by V2; use existing dialogue registry.');}};
  const storage=S.createArtifactStorage({backends:[legacy,F.backend({supports,fault})],active:'vault-v2'});
  // The trusted caller is responsible for persisted development-handle pins
  // and scope verification; ordinary user-selected V2 roots never reach here.
  async function bind(identity,access){
   return storage.bind({...identity,backend:'vault-v3-fsa',access});
  }
  async function reconcileReadable(identity,access,readable,format,placement,options={}){
   const port=await bind(identity,access),output=await RF.bind(port,identity,access,readable,format,placement);
   // Serializes reconciliation, not physical writes; all mutation still goes
   // through common writer/Storage Port. No new provider or scheduler.
   if(!root.navigator?.locks)throw Error('Readable reconciliation admission unavailable.');
   return root.navigator.locks.request('cae-readable-reconcile:'+output.key,{mode:'exclusive',ifAvailable:true},async lock=>{
    if(!lock)return {state:'busy'};
    return R.reconcile(port,identity,output,format,{...options,check:async()=>{await access.check();await readable.check();await options.check?.();}});
   });
  }
  return Object.freeze({storage,bind,reconcileReadable});
 }
 root.CAEVaultV3Runtime=Object.freeze({create});
})(globalThis);
