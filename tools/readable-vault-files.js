'use strict';
// Developer-only projection output port for isolated filesystem roots.
// No service files in the readable directory. Pin physical root and path;
// compare exact bytes before replacement. Non-cooperating filesystem races
// still require production FSA/Windows qualification.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const A=require('../contracts/artifact-observation');
const V=require('./vault-v3-file-backend');
const {safe}=require('../lib/paths');
const absent=e=>e?.code==='ENOENT';
const stat=p=>{try{return fs.lstatSync(p);}catch(e){if(absent(e))return null;throw e;}};
const ordinary=p=>{const s=stat(p);if(!s?.isDirectory()||s.isSymbolicLink())throw Error('Non-directory or alias in readable path.');return s;};
const equal=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const inside=(a,b)=>{const r=path.relative(a,b);return !r||!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r);};
const digest=s=>s===null?null:A.textDigest(s);
function bind(canonical,folder,identity,format,{title,projectName,projectId}={}){
 const io=V.opened(canonical);A.identity(identity);if(identity.kind!=='cae.conversation'||!['md','html'].includes(format))throw Error('Invalid readable scope.');
 const root=fs.realpathSync(folder),c=fs.realpathSync(canonical);
 if(inside(root,c)||inside(c,root))throw Error('Canonical and readable roots must be disjoint.');
 const pin=ordinary(root),canonicalPin=ordinary(c);
 if(pin.dev!==canonicalPin.dev)throw Error('Reference projection requires same-volume roots; production FSA is separate.');
 const name=(v,id)=>safe(String(v||'Untitled'),72)+' ['+A.digest(id).slice(0,16)+']';
 const parts=[safe(identity.providerId,32),name(identity.workspaceId,[identity.providerId,identity.workspaceId,identity.namespace]),
  ...(projectId?['Projects',name(projectName,projectId)]:['Chats']),name(title,identity)+'.'+format];
 for(const s of parts)if(!s||s==='.'||s==='..'||/[\\/\x00-\x1f]/.test(s))throw Error('Unsafe readable path.');
 const file=path.join(root,...parts),key=A.digest([root,pin.dev,pin.ino,parts]);
 function assertRoot(){io.assertBound();if(!equal(ordinary(c),canonicalPin)||!equal(ordinary(root),pin))throw Error('Readable root changed.');}
 function parents(create=false){assertRoot();let p=root;for(const n of parts.slice(0,-1)){p=path.join(p,n);if(!stat(p)){if(!create)return false;try{fs.mkdirSync(p);}catch(e){if(e.code!=='EEXIST')throw e;}}ordinary(p);}return true;}
 async function read(){
  if(!parents())return null;const s=stat(file);if(!s)return null;
  if(!s.isFile()||s.isSymbolicLink()||s.size>A.MAX_LOCAL_TEXT)throw Error('Unreadable or oversized managed target.');
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  try{const before=fs.fstatSync(fd);if(!equal(before,s))throw Error('Readable target changed.');
   const b=fs.readFileSync(fd),after=fs.fstatSync(fd);
   if(b.length>A.MAX_LOCAL_TEXT||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs)throw Error('Readable target changed.');
   return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);
  }finally{fs.closeSync(fd);}
 }
 async function replace(expected,text,check=()=>{}){
  await check();
  if(digest(await read())!==expected)return false;
  parents(true);
  const stage=path.join(c,'.cae','readable-stage');
  if(!stat(stage)){try{fs.mkdirSync(stage);}catch(e){if(e.code!=='EEXIST')throw e;}}ordinary(stage);
  const temp=path.join(stage,'stage-'+crypto.randomUUID());
  const fd=fs.openSync(temp,'wx',0o600);
  try{fs.writeFileSync(fd,text,'utf8');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  try{
   await check();
   if(digest(await read())!==expected)return false;
   // Absent target: exclusive creation. Existing target: checked replacement
   // with a narrow unavoidable external-process race (reference only).
   if(expected===null)fs.linkSync(temp,file);
   else fs.renameSync(temp,file);
   return digest(await read())===digest(text);
  }finally{if(stat(temp))fs.unlinkSync(temp);}
 }
 return Object.freeze({key,path:file,read,replace});
}
module.exports=Object.freeze({bind});
