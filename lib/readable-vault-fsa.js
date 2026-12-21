/* File System Access projection adapter. Durable placement lives in the
 * canonical typed store; no index, sidecars, provider requests or service files
 * in the readable root. No implicit rebinding or relocation. */
(function(root){'use strict';
 const A=()=>root.CAEArtifactObservation,C=()=>root.CAECSDArtifact,F=()=>root.CAEVaultV3FSA;
 const TYPE='cae.storage.readable_placement',SCHEMA='cae.readable.placement.v1';
 const fail=(message,code='READABLE_EVIDENCE')=>{throw Object.assign(Error(message),{code});};
 const same=(a,b)=>A().canonical(a)===A().canonical(b);
 const validPart=s=>typeof s==='string'&&s.length>0&&s.length<=255&&!/[\\/:*?"<>|\x00-\x1f]/.test(s)&&!/[. ]$/.test(s)&&!['.','..'].includes(s)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s);
 function labels(identity,format,{title,projectId,projectName}={}){
  const safe=root.ChatArchivePaths.safe,name=(v,id)=>safe(String(v||'Untitled'),72)+' ['+A().digest(id).slice(0,16)+']';
  return [safe(identity.providerId,32),name(identity.workspaceId,[identity.providerId,identity.workspaceId,identity.namespace]),
   ...(projectId?['Projects',name(projectName,projectId)]:['Chats']),name(title,identity)+'.'+format];
 }
 async function disjoint(a,b){
  if(typeof a?.isSameEntry!=='function'||typeof a?.resolve!=='function'||typeof b?.resolve!=='function')fail('Root identity cannot be verified.');
  const [equal,ab,ba]=await Promise.all([a.isSameEntry(b),a.resolve(b),b.resolve(a)]);
  if(equal!==false||ab!==null||ba!==null)fail('Canonical and readable roots must be disjoint.');
 }
 async function bind(port,identity,access,readable,format,placement={}){
  A().identity(identity);
  if(identity.kind!=='cae.conversation'||!['md','html'].includes(format)||readable?.dir?.kind!=='directory'||typeof readable.check!=='function')fail('Explicit readable root binding required.');
  const f=F(),h=readable.dir,canonical=access.dir,io=await f.opened(identity,access);
  const baseCheck=async()=>{await io.assertBound();await readable.check();await f.permission(h,'read');await disjoint(canonical,h);};
  await baseCheck();
  const rootPin=await access.writer.physicalRootIdentity(h);
  if(!rootPin)fail('Physical readable root pin cannot be verified.');
  const checkRoot=async()=>{await baseCheck();if(await access.writer.physicalRootIdentity(h)!==rootPin)fail('Readable root pin changed.','READABLE_ROOT_CHANGED');};
  const source=await port.read(identity);if(source.state!=='verified')fail('Canonical conversation unavailable.');
  const id={...identity,kind:TYPE,artifactId:A().digest([identity,rootPin,format])};
  let stored=await port.read(id);
  if(stored.state==='corrupt')fail('Readable placement evidence corrupt.');
  if(stored.state==='missing'){
   await checkRoot();
   const parts=labels(identity,format,placement);
   if(!parts.every(validPart))fail('Invalid readable path.');
   const data={schema:SCHEMA,identity,rootPin,format,parts};
   const record=C().encode(A().make({identity:id,content:{type:TYPE,version:1,data},coverage:Object.fromEntries(A().dimensions.map(k=>[k,null]))}));
   const result=await port.publish(record,{expectedRevision:null,check:checkRoot});
   if(result.status!=='saved'&&result.status!=='skipped')fail('Readable placement conflict.',result.code);
   stored=await port.read(id);
  }
  const data=stored.record?.artifact.content.data,parts=data?.parts;
  if(stored.state!=='verified'||stored.record.artifact.content.type!==TYPE||stored.record.artifact.content.version!==1||
    data.schema!==SCHEMA||!same(data.identity,identity)||data.rootPin!==rootPin||data.format!==format||
    !Array.isArray(parts)||![4,5].includes(parts.length)||!parts.every(validPart)||!parts.at(-1).endsWith('.'+format))
   fail('Invalid pinned placement.');
  // An already mapped path is immutable even if the provider title changes.
  // An explicit move must first reconcile the prior managed file.
  const filename=parts.at(-1),key=A().digest([rootPin,parts,format]);
  async function parent(create=false){
   await checkRoot();let d=h;
   for(const n of parts.slice(0,-1)){d=await f.dir(d,n,create);if(!d)return null;}
   return d;
  }
  async function read(){
   const d=await parent();if(!d)return null;
   const b=await f.bytes(d,filename,A().MAX_LOCAL_TEXT);
   return b===null?null:f.decode(b);
  }
  async function replace(expected,text,check=()=>{}){
   // Reuse the same root-exclusive canonical Writer, not an output writer.
   // Imports/receipt publications acquire it independently, so avoid nesting.
   const r=await io.guarded(async guard=>{
    const verify=async()=>{await guard();await checkRoot();await f.permission(h,'readwrite');await check();};
    await verify();const current=await read();if((current===null?null:A().textDigest(current))!==expected)return false;
    const d=await parent(true);
    const verified=async()=>{await verify();const fresh=await parent();if(!fresh||!await fresh.isSameEntry(d))fail('Readable parent changed.');};
    return f.replace(d,filename,f.encode(text),expected,A().MAX_LOCAL_TEXT,verified);
   });
   if(r?.code==='VAULT_BUSY')fail('Projection writer busy.','VAULT_BUSY');
   return r===true;
  }
  return Object.freeze({key,parts:Object.freeze([...parts]),read,replace});
 }
 const api=Object.freeze({TYPE,SCHEMA,bind,disjoint});root.CAEReadableVaultFSA=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
