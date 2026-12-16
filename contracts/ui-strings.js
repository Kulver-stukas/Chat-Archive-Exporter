/* UI message catalog: stable keys, pure formatter, no browser or DOM. */
(function(root){'use strict';
 const en=Object.freeze({
  monitor_parked:'Monitoring checkpoint belongs to another Vault. It is retained separately; no current Vault statistics are available.',
  monitor_unbound:'No Vault connected. Monitoring checkpoint retained separately.',
  monitor_unknown:'Monitoring checkpoint Vault identity is unverified. Current statistics unavailable.',
  library_parked:'Saved inventory belongs to another Vault. Start an inventory in the current Vault.',
  library_unbound:'No Vault connected. Previous inventory is not shown.',
  library_unknown:'Inventory Vault identity is unverified. Current inventory unavailable.',
  enrollment_unbound:'No Vault selected',
  enrollment_unknown:'Vault identity unverified',
  enrollment_unknown_status:'Monitoring settings unavailable',
  enrollment_unbound_hint:'Connect a Vault to view its Enrollment. Retained settings are not applied here.',
  enrollment_unknown_hint:'Verify the Vault identity before changing Enrollment.',
  enrollment_new_hint:'New monitor settings. Apply to enable monitoring for this Vault.',
  enrollment_parked_hint:'New Vault settings. Previous checkpoint settings remain with their original Vault.',
  vault_change_title:'Change Vault?',
  vault_disconnect_title:'Disconnect Vault?',
  vault_change_description:'Existing archive files and retained work stay with their original folder.',
  vault_disconnect_description:'Archive files and retained captures stay with their original folder. Unresolved receipts are not deleted.',
  vault_folder_context:'Vault: {name}',
  vault_cancel:'Cancel',
  vault_choose_folder:'Choose folder…',
  vault_disconnect:'Disconnect',
  vault_selection_cancelled:'Vault selection cancelled. Existing binding unchanged.',
  vault_disconnected:'Vault disconnected. Existing archive files retained.',
  original_vault:'Checkpoint Vault: {name}',
  additional_checkpoints:'Other retained monitor checkpoints: {count}',
  no_current_access:'No access check for the current Vault. Previous access checks are historical.',
  trash_unbound:'Connect a Vault to review its local Trash.',
  trash_permission:'Reconnect the current Vault to read Trash.',
  resources_coverage:'Resource inventory: {discovered} observed; {requestable} requestable; {metadataOnly} metadata-only. Inventory coverage is partial.',
  resources_unavailable:'Unavailable originals: {count}.',
  resource_capture_coverage:'Resource coverage of observed conversations: {complete} complete, {incomplete} incomplete, {unknown} unknown.'
 });
 const t=(key,values={})=>{if(!Object.hasOwn(en,key))throw Error('Unknown UI string: '+key);return en[key].replace(/\{(\w+)\}/g,(_,name)=>String(values[name]??''));};
 root.CAEUIStrings=Object.freeze({t});if(typeof module!=='undefined'&&module.exports)module.exports=root.CAEUIStrings;
})(globalThis);
