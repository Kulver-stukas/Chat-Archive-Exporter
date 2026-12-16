/* Shared extension-owned confirmation; directory and permission dialogs remain browser-owned. */
(function(root){'use strict';
 let pending=false;
 function confirm({kind,folder,workspace,perform}){
  if(pending)return Promise.resolve(null);
  if(!['change','disconnect'].includes(kind)||typeof perform!=='function')return Promise.reject(Error('Invalid Vault action.'));
  pending=true;
  const d=document.createElement('dialog');d.id='vaultActionConfirm';
  d.setAttribute('aria-labelledby','vaultActionTitle');d.setAttribute('aria-describedby','vaultActionContext vaultActionDescription');
  d.innerHTML='<h2 id="vaultActionTitle"></h2><p id="vaultActionContext"></p><p id="vaultActionDescription"></p><div class="actions"><button type="button" value="cancel" autofocus>Cancel</button><button type="button" value="confirm" class="primary"></button></div>';
  const change=kind==='change',cancel=d.querySelector('[value=cancel]'),ok=d.querySelector('[value=confirm]');
  d.querySelector('#vaultActionTitle').textContent=change?'Change Vault?':'Disconnect Vault?';
  d.querySelector('#vaultActionContext').textContent=[workspace,folder?'Vault: '+folder:''].filter(Boolean).join(' · ');
  d.querySelector('#vaultActionDescription').textContent=change?'Existing archive files and retained work stay with their original folder.':'Archive files and retained captures stay with their original folder. Unresolved receipts are not deleted.';
  ok.textContent=change?'Choose folder…':'Disconnect';
  return new Promise((resolve,reject)=>{
   let settled=false;
   const finish=approved=>{
    if(settled)return;settled=true;
    if(d.open)d.close();d.remove();
    if(!approved){resolve(null);return;}
    // Run synchronously inside the confirmation click. A close event, timer,
    // remote round-trip, or asynchronous verification may lose user activation.
    try{resolve(perform());}catch(e){reject(e);}
   };
   cancel.addEventListener('click',()=>finish(false));
   ok.addEventListener('click',()=>finish(true));
   d.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
   d.addEventListener('close',()=>finish(false),{once:true});
   try{document.body.append(d);d.showModal();cancel.focus();}
   catch(e){d.remove();reject(e);}
  }).finally(()=>{pending=false;});
 }
 async function pickDirectory(){
  if(typeof root.showDirectoryPicker!=='function')throw Error('Directory picker unavailable. Open persistent Settings in a tab.');
  try{return await root.showDirectoryPicker({id:'chat-archive-exporter-vault',mode:'readwrite'});}
  catch(e){if(e?.name==='AbortError')return null;throw e;}
 }
 root.CAEUIVaultDialog=Object.freeze({confirm,pickDirectory});
})(globalThis);
