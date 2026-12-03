/* Configuration writes use the Common Vault Writer. The reader never calls this module. */
(function(root){
'use strict';
const managed=path=>/\/_(?:workspace_configuration\.(?:json|md)|personalization\.md|schedules\.md|project\.md|sources\.md)$/.test(path||'');
const profile=()=>root.CAEConfigurationProfiles[root.ChatArchiveVault.storage.providerId];
async function write(v,path,text,account){
  const V=root.ChatArchiveVault;
  let key=account+'|'+path;
  if(!managed(path))return v.writeText(path,text,{kind:'metadata',key,recovery:true});
  const matching=Object.entries(v.index.metadata).filter(([k,r])=>k.startsWith(account+'|')&&r.path===path);
  if(matching.length>1)return {status:'conflict',path,reason:'Ambiguous metadata index; preserved for review.'};
  if(matching.length)key=matching[0][0];
  await v.recoverMetadata?.(key,path);
  const old=v.index.metadata[key],loc=await V.lookupFile(v.rootHandle,path);
  let previous=null;
  if(loc&&old){
    const file=await loc.handle.getFile();
    if(file.size!==old.bytes||file.size>16*1024*1024||await V.digestStream(file)!==old.sha256)
      return {status:'conflict',path,reason:'Locally modified metadata retained.'};
    previous=await file.text();
  }
  try{text=root.ChatArchiveMeta.mergeReadableMetadata(path,previous,text,account);}
  catch(e){return {status:'conflict',path,reason:e.message};}
  return v.writeText(path,text,{kind:'metadata',key,recovery:true,protectLocal:true});
}
async function overview(v,account,check=()=>{}){
  const reader=root.CAEConfigurationReader,C=root.CAEConfigurationDocument;
  const snapshot=await reader.load(v.rootHandle,account,profile(),{check});
  if(!snapshot.workspaceAvailable)return {status:'skipped',reason:'No verified workspace JSON; readable overview not generated.'};
  check();
  const path=snapshot.prefix+'/_workspace_configuration.md';
  // The merged JSON and indexed project documents, not a fresh provider
  // response, determine all links and status labels.
  const result=await write(v,path,C.markdown(snapshot.workspaceDoc),account);
  if(result.status==='conflict'||!snapshot.schedulesDoc)return result;
  check();const schedules=await write(v,snapshot.prefix+'/_schedules.md',C.markdown(snapshot.schedulesDoc),account);
  return schedules.status==='conflict'?schedules:result.status==='saved'?result:schedules.status==='saved'?schedules:result;
}
root.CAEConfigurationWriter=Object.freeze({managed,write,overview});
})(globalThis);
