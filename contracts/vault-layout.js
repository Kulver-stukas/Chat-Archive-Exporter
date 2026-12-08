/* Provider-independent v2 naming and path contract.
 * Callers supply normalized identities and opaque stable tokens. No network,
 * browser, provider ID patterns, plan inference or filesystem access. */
(function(root){
'use strict';
const schemaVersion=2;
const fold=x=>String(x).normalize('NFC').toLowerCase();
const safeId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{3,150}$/.test(x);
function segment(value,max=96){
  let s=String(value||'').normalize('NFC')
    .replace(/[\u0000-\u001f\u007f\\/:*?"<>|\u202a-\u202e\u2066-\u2069\u200b-\u200f]/g,'_')
    .replace(/\s+/gu,'_').replace(/_+/g,'_').replace(/^[. _]+|[. _]+$/g,'');
  if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s))s='_'+s;
  return Array.from(s).slice(0,max).join('').replace(/[. _]+$/g,'')||'Unnamed';
}
function allocate({label,token,side='suffix',occupied=[],prefix='',infix='',max=160}){
  if(!safeId(token))throw Error('Invalid naming token.');
  const used=new Set(occupied.map(fold));
  const first=Math.min(8,token.length);
  for(let length=first;length<=token.length;length++){
    const short_id=side==='prefix'?token.slice(0,length):token.slice(-length);
    const name=segment(label,Math.max(16,max-prefix.length-infix.length-short_id.length-2));
    const directory_name=prefix+name+infix+'_'+short_id;
    // Reserve both full path and short ID within the relevant namespace.
    if(!used.has(fold(directory_name))&&![...used].some(x=>x.endsWith('_'+fold(short_id))))
      return {directory_name,short_id};
  }
  throw Error('Directory name/ID collision; review the registry.');
}
const safeProvider=x=>typeof x==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(x);
function providerNamespace(provider){if(!safeProvider(provider))throw Error('Invalid provider namespace.');return provider;}
function registration(provider,account){if(typeof account!=='string'||!/^[a-zA-Z0-9_-]{3,120}$/.test(account))throw Error('Invalid workspace identity.');return '.cae/providers/'+providerNamespace(provider)+'/'+account+'.json';}
// V2 control-file bounds. Read checks raw file bytes; publication checks the
// actual UTF-8 serialization. No truncation and no implicit archive migration.
const controlMaxBytes=16*1024*1024,libraryMaxItems=15000;
function libraryError(code,reading=false){
  return Object.assign(Error(reading?'Existing Library inventory is not a valid snapshot of this workspace. It was preserved for review.':code==='LIMIT'?'Final Library inventory exceeds the supported item or UTF-8 byte limit. Last committed snapshot preserved.':'Final Library inventory is not a valid snapshot of this workspace.'),{code:reading?'VAULT_SCHEMA':code});
}
function validateLibraryPacket(packet,account,{reading=false}={}){
  if(!packet||packet.schema!=='cae.library-vault.v1'||packet.account_id!==account||
     !Array.isArray(packet.catalog?.items)||!Number.isFinite(Date.parse(packet.baseline_at||''))||
     (packet.catalog.active_scope?.account_id&&packet.catalog.active_scope.account_id!==account))throw libraryError('VAULT_SCHEMA',reading);
  if(packet.catalog.items.length>libraryMaxItems)throw libraryError('LIMIT',reading);
  return packet;
}
function validateLibraryText(text,account){
  if(typeof text!=='string')throw libraryError('VAULT_SCHEMA');
  if(new TextEncoder().encode(text).byteLength>controlMaxBytes)throw libraryError('LIMIT');
  let packet;try{packet=JSON.parse(text);}catch{throw libraryError('VAULT_SCHEMA');}
  validateLibraryPacket(packet,account);return text;
}
function serializeLibraryPacket(packet,account){
  validateLibraryPacket(packet,account);
  const text=JSON.stringify(packet,null,2)+'\n';
  if(new TextEncoder().encode(text).byteLength>controlMaxBytes)throw libraryError('LIMIT');
  return text;
}
const api={schemaVersion,segment,allocate,fold,safeId,controlMaxBytes,libraryMaxItems,validateLibraryPacket,validateLibraryText,serializeLibraryPacket,
  rootManifest:'.cae/vault.json',
  workspaceRegistration:registration,
  providerClaimRoot:provider=>'.cae/writers/'+providerNamespace(provider),
  resourceIndex:prefix=>prefix+'/.cae/resources.json',
  workspaceManifest:prefix=>prefix+'/.cae/workspace.json',
  containerIndex:prefix=>prefix+'/.cae/containers.json',
  journalDir:prefix=>prefix+'/.cae/transactions'};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.CAEVaultLayout=api;
})(globalThis);
