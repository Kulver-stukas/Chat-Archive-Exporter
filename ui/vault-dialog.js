/* Shared extension-owned confirmation; directory and permission dialogs remain browser-owned. */
(function(root){'use strict';
 const t=(key,values)=>root.CAEUIStrings.t(key,values);
 let pending=false;
 const errorName=e=>['AbortError','NotAllowedError','SecurityError','InvalidStateError','TypeError','Error'].includes(e?.name)?e.name:'Error';
 function emit(observe,stage,error){
  try{const activation=root.navigator?.userActivation?.isActive;Promise.resolve(observe?.({stage,...(error?{errorName:errorName(error)}:{}),...(typeof activation==='boolean'?{userActivation:activation}:{})})).catch(()=>{});}catch{}
 }
 function diagnostics({provider,account,surface}){
  return values=>typeof account==='string'&&account&&root.ChatArchiveVaultDiagnostics?.appendFor(provider,account,'ui_vault_dialog_'+(['popup','panel','options'].includes(surface)?surface:'unknown'),values);
 }
 function confirm({kind,folder,workspace,perform,observe,message,title,approve}){
  if(pending){emit(observe,'confirmation_busy');return Promise.resolve(null);}
  if(!['change','disconnect','recover_checkpoint','action'].includes(kind)||typeof perform!=='function')return Promise.reject(Error('Invalid Vault action.'));
  pending=true;
  const d=document.createElement('dialog');d.id='vaultActionConfirm';
  d.setAttribute('aria-labelledby','vaultActionTitle');d.setAttribute('aria-describedby','vaultActionContext vaultActionDescription');
  d.innerHTML='<h2 id="vaultActionTitle"></h2><p id="vaultActionContext"></p><p id="vaultActionDescription"></p><div class="actions"><button type="button" value="cancel" autofocus></button><button type="button" value="confirm" class="primary"></button></div>';
  const change=kind==='change',recover=kind==='recover_checkpoint',cancel=d.querySelector('[value=cancel]'),ok=d.querySelector('[value=confirm]');
  d.querySelector('#vaultActionTitle').textContent=t(recover?'checkpoint_recover_title':change?'vault_change_title':'vault_disconnect_title');
  d.querySelector('#vaultActionContext').textContent=[workspace,folder?t('vault_folder_context',{name:folder}):''].filter(Boolean).join(' · ');
  d.querySelector('#vaultActionDescription').textContent=t(recover?'checkpoint_recover_description':change?'vault_change_description':'vault_disconnect_description');
  cancel.textContent=t('vault_cancel');ok.textContent=t(recover?'checkpoint_recover_confirm':change?'vault_choose_folder':'vault_disconnect');
  if(kind==='action'){
   d.querySelector('#vaultActionTitle').textContent=title;
   d.querySelector('#vaultActionDescription').textContent=message;
   ok.textContent=approve||'Continue';
  }
  return new Promise((resolve,reject)=>{
   let settled=false;
   const finish=(approved,stage)=>{
    if(settled)return;settled=true;
    if(d.open)d.close();d.remove();emit(observe,stage);
    if(!approved){resolve(null);return;}
    // Invoke the browser picker inside the same trusted confirmation handler.
    // Logging is best-effort and never awaited. No remote round-trip.
    try{resolve(perform());}catch(e){emit(observe,'action_rejected',e);reject(e);}
   };
   cancel.addEventListener('click',()=>finish(false,'confirmation_cancel'));
   ok.addEventListener('click',()=>finish(true,'confirmation_approved'));
   d.addEventListener('cancel',e=>{e.preventDefault();finish(false,'confirmation_escape');});
   d.addEventListener('close',()=>finish(false,'confirmation_closed'),{once:true});
   try{document.body.append(d);d.showModal();cancel.focus();emit(observe,'confirmation_shown');}
   catch(e){d.remove();emit(observe,'confirmation_error',e);reject(e);}
  }).finally(()=>{pending=false;});
 }
 async function pickDirectory(observe){
  if(typeof root.showDirectoryPicker!=='function'){emit(observe,'picker_unavailable');throw Error('Directory picker unavailable. Open persistent Settings in a tab.');}
  emit(observe,'picker_open');
  try{const handle=await root.showDirectoryPicker({id:'chat-archive-exporter-vault',mode:'readwrite'});emit(observe,'picker_selected');return handle;}
  catch(e){emit(observe,e?.name==='AbortError'?'picker_abort':'picker_error',e);if(e?.name==='AbortError')return null;throw e;}
 }
 function chooseDirectory({confirmChange,folder,workspace,beforePick,observe}){
  const perform=()=>{beforePick?.();return pickDirectory(observe);};
  if(confirmChange)return confirm({kind:'change',folder,workspace,perform,observe});
  try{return perform();}catch(e){emit(observe,'action_rejected',e);return Promise.reject(e);}
 }
 function ask(title,message,perform=()=>true,approve){
  return confirm({kind:'action',title,message,perform,approve});
 }
 root.CAEUIVaultDialog=Object.freeze({ask,confirm,pickDirectory,chooseDirectory,diagnostics});
})(globalThis);
