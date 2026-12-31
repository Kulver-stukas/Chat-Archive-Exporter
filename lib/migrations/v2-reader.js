/* M1. The scan receives a read port, never a writer or a provider client. */
(function(root){
'use strict';
const hash=root.ChatArchiveHash||require('../hash');
const limit=100000, maxIndex=16*1024*1024;
const fail=code=>{throw Object.assign(Error(code),{code})};
const check=(v,c='invalid')=>{if(!v)fail(c)};
const map=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const part=s=>typeof s==='string'&&s.length>0&&s.length<=255&&!/[\\/:\x00-\x1f]/.test(s)&&!/[. ]$/.test(s);
const fold=s=>s.normalize('NFC').toLowerCase();
const valid=s=>typeof s==='string'&&s.length<=4096&&s.split('/').length<=64&&s.split('/').every(part);
const digest=s=>hash.hex(new TextEncoder().encode(s));
function readPort(dir){
 check(dir?.kind==='directory');
 async function resolve(path,leaf){
  check(valid(path),'unsafe');
  const parts=path.split('/'),name=leaf?parts.pop():null;
  let cur=dir;
  for(const p of parts)cur=await cur.getDirectoryHandle(p);
  return leaf?(await cur.getFileHandle(name)).getFile():cur;
 }
 return Object.freeze({
  file:path=>resolve(path,true),
  async list(path){
   const entries=[];
   for await(const [n,h] of (await resolve(path,false)).entries()){
    check(part(n),'unsafe');check(entries.length<limit,'limit');
    entries.push([n,h.kind]);
   }
   return entries.sort(([a],[b])=>a<b?-1:a>b?1:0);
  }
 });
}
async function scan(io,{signal,detail=false,progress=()=>{}}={}){
 const alive=()=>{if(signal?.aborted)fail('cancelled')};
 const controls=new Map(),folders=new Map(),seen=new Set(),workspaces=[],observed=new Map();
 let visited=0,entries=0,total=0;
 async function list(path,optional=false,again=false){
  alive();let rows;
  try{rows=await io.list(path)}catch(e){if(optional&&e.name==='NotFoundError')rows=[];else throw e}
  if(!again){
   entries+=rows.length;check(entries<=limit,'limit');
   folders.set(path,digest(JSON.stringify(rows)));
  }
  return rows;
 }
 async function json(path,again=false){
  alive();const f=await io.file(path);check(f.size<=maxIndex,'limit');
  const bytes=new Uint8Array(await f.arrayBuffer());alive();
  check(bytes.length===f.size,'changed');
  const h=hash.hex(bytes);
  if(again){check(controls.get(path)===h,'changed');return}
  controls.set(path,h);
  let value;
  try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{fail('invalid')}
  check(map(value));return value;
 }
 const m=await json('.cae/vault.json');
 check(m.schema==='cae.vault.v2'&&m.schema_version===2,'format');
 const providers=await list('.cae/providers');
 check(providers.length>0,'empty');
 for(const [provider,kind] of providers){
  check(kind==='directory'&&['chatgpt','claude'].includes(provider),'unsupported');
  const base='.cae/providers/'+provider;
  for(const [name,type] of await list(base)){
   check(type==='file'&&/^[a-zA-Z0-9_-]{3,120}\.json$/.test(name),'registration');
   const account=name.slice(0,-5),reg=await json(base+'/'+name),prefix=reg.prefix;
   const owns=x=>x.provider_id===provider&&x.account_id===account&&x.prefix===prefix;
   check(reg.schema==='cae.workspace-registration.v2'&&owns(reg)&&valid(prefix)&&prefix.split('/').length===2&&
    prefix.startsWith(provider==='chatgpt'?'ChatGPT/':'Claude/')&&!prefix.split('/')[1].startsWith('.'),'registration');
   check(!seen.has(fold(prefix))&&!seen.has(fold(base+'/'+name)),'ambiguous');
   seen.add(fold(prefix));seen.add(fold(base+'/'+name));
   const control=prefix+'/.cae/',manifest=await json(control+'workspace.json');
   check(manifest.schema==='cae.workspace.v2'&&owns(manifest),'owner');
   const rows=[],paths=new Map(),files=new Set(),missingIndexes=[];
   async function walk(dir){
    check(valid(dir),'unsafe');
    const names=new Set();
    for(const [n,k] of await list(dir)){
     alive();check(!names.has(fold(n)),'ambiguous');names.add(fold(n));
     if(dir===prefix&&fold(n)==='.cae')continue;
     const path=dir+'/'+n;check(valid(path),'unsafe');
     if(k==='directory')await walk(path);
     else {check(k==='file');files.add(path)}
    }
   }
   for(const [file,schema,groups] of [['chats','cae.chats.v2',['chats']],['resources','cae.resources.v2',['sources','metadata']]]){
    const path=control+file+'.json';
    let idx;
    try{idx=await json(path)}catch(e){
     if(e.name!=='NotFoundError')throw e;
     missingIndexes.push(file);controls.set(path,null);continue;
    }
    check(idx.schema===schema&&idx.account_id===account&&(!idx.provider_id||idx.provider_id===provider),'owner');
    for(const group of groups){
     check(map(idx[group]));
     for(const [key,r] of Object.entries(idx[group])){
      check(++total<=limit,'limit');
      check(map(r)&&key&&(group==='chats'?r.conversation_id===key:key.startsWith(account+'|')),'owner');
      check(valid(r.path)&&r.path.startsWith(prefix+'/')&&!fold(r.path).startsWith(fold(control)),'unsafe');
      const p=fold(r.path);
      check(!paths.has(p)||paths.get(p)===r.path,'ambiguous');paths.set(p,r.path);
      rows.push({key,fileId:r.file_id||null,project:r.project_id||null,group,path:r.path,bytes:r.bytes,sha:r.sha256,
       trash:!!(r.deleted_observed_at||r.deleted||r.purge_pending||r.path.startsWith(prefix+'/Deleted/')),
       restored:!!r.local_restore_at,backup:r.kind==='local_edit_backup'});
     }
    }
   }
   const policy={};
   if(detail)for(const [name,schema] of [['preferences','cae.workspace-preferences.v1'],['sync','cae.background-config.v1']]){
    const path=control+name+'.json';
    try{
     const p=await json(path);
     check(p.schema===schema&&p.account_id===account&&(!p.provider_id||p.provider_id===provider),'owner');
     const c=name==='sync'?p:p.chat;
     if(c)policy.chat={enabled:c.enabled===true,scope:c.scope,enrollment:c.enrollment,sources:c.sources===true,
      from:c.from??null,excluded:Array.isArray(c.excluded)?c.excluded.length:null,included:Array.isArray(c.included)?c.included.length:null};
     if(p.library)policy.library={enabled:p.library.enabled===true};
    }catch(e){if(e.name!=='NotFoundError')throw e;controls.set(path,null)}
   }
   await walk(prefix);
   workspaces.push({provider,account,policy,prefix,rows,files,missingIndexes});
  }
 }
 check(workspaces.length,'empty');
 const results=[];
 for(const {provider,account,policy,prefix,rows,files,missingIndexes} of workspaces){
  const count={chats:0,sources:0,metadata:0,verified:0,different:0,missing:0,unreadable:0,unknown:0,trash:0,restored:0,backup:0,unindexed:0,bytes:0};
  const findings=[];
  function finding(path,reason){if(findings.length<100)findings.push({path:path.slice(prefix.length+1),reason})}
  for(const row of rows){
   alive();progress(++visited,total);
   const {path,group,bytes,sha}=row;
   count[group]++;
   for(const k of ['trash','restored','backup'])if(row[k]){count[k]++;finding(path,k)}
   let status;
   if(!files.has(path))status='missing';
   else if(!Number.isSafeInteger(bytes)||bytes<0||typeof sha!=='string'||!/^[a-f0-9]{64}$/i.test(sha))status='unknown';
   else {
    if(!observed.has(path)){
     try{
      const f=await io.file(path),h=new hash.Sha256();
      for(let off=0;off<f.size;off+=1048576){
       alive();h.update(new Uint8Array(await f.slice(off,off+1048576).arrayBuffer()));
      }
      observed.set(path,{size:f.size,time:f.lastModified,sha:h.hex()});
      count.bytes+=f.size;
     }catch(e){
      alive();if(e.name==='NotAllowedError')throw e;
      observed.set(path,null);
     }
    }
    const data=observed.get(path);
    status=!data?'unreadable':data.size===bytes&&data.sha===sha.toLowerCase()?'verified':'different';
   }
   if(detail){row.status=status;row.actual=observed.get(path)?.sha||null}
   count[status]++;if(status!=='verified')finding(path,status);
  }
  const indexed=new Set(rows.map(r=>r.path));
  for(const path of files)if(!indexed.has(path)){count.unindexed++;finding(path,'unindexed')}
  results.push({provider,prefix,count,missingIndexes,findings,...(detail?{account,policy,rows,
   outside:[...files].filter(p=>!indexed.has(p)).sort(),indexes:digest(JSON.stringify([...controls].sort()))}:{})});
 }
 // Recheck after streaming. A preview never authorizes a later transfer.
 progress(total,total,true);
 for(const [path,data] of observed)if(data){
  alive();const f=await io.file(path);
  check(data.size===f.size&&data.time===f.lastModified,'changed');
 }
 for(const [path,h] of folders)check(digest(JSON.stringify(await list(path,false,true)))===h,'changed');
 for(const [path,h] of controls){
  if(h!==null)await json(path,true);
  else {try{await io.file(path)}catch(e){if(e.name==='NotFoundError')continue;throw e}fail('changed')}
 }
 alive();
 return {schema:'cae.m1.inventory.v1',providerCoverage:'unchecked',workspaces:results};
}
const api=Object.freeze({readPort,scan});
if(typeof module!=='undefined')module.exports=api;else root.CAEV2Inventory=api;
})(globalThis);
