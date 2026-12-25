'use strict';
// Node 18 has WebCrypto but may not expose it globally. Runtime stays browser-only.
if(!globalThis.crypto)globalThis.crypto=require('node:crypto').webcrypto;
// Deterministic async FSA-shaped fixture, actual common writer and typed
// storage registry. Native Chromium/OPFS qualification is a separate test.
const assert=require('node:assert/strict');
require('../contracts/resources');require('../contracts/vault-layout');require('../providers/chatgpt/storage-profile');require('../providers/claude/storage-profile');require('../lib/hash');require('../lib/paths');require('../lib/writer-coordinator');
const V=require('../lib/vault'),A=require('../contracts/artifact-observation'),C=require('../lib/csd-artifact');
require('../lib/archive-job-runtime');require('../lib/archive-storage-port');require('../lib/markdown-primitives');require('../providers/chatgpt/markdown-profile');
const R=require('../lib/readable-vault'),F=require('../lib/vault-v3-fsa'),RF=require('../lib/readable-vault-fsa');require('../lib/vault-v3-runtime');
const fixtures=require('./readable-vault-fixtures'),capture=p=>fixtures.capture(p,undefined,false,{browserScope:true});
const {Dir,mutate,setHook}=require('./standalone-fsa'),pins=new WeakMap();
const writer=provider=>{
 const base=provider==='chatgpt'?V:globalThis.CAEProviderStorageProfiles.claude.writer();
 // Only IndexedDB native physical handle identity is simulated. Common
 // writer uses its conservative global lock fallback without IndexedDB.
 return {...base,physicalRootIdentity:async h=>{if(!pins.has(h))pins.set(h,crypto.randomUUID());return pins.get(h);}};
};
const access=(provider,dir,check=async()=>{})=>({development:true,dir,writer:writer(provider),check});
const target=(dir,check=async()=>{})=>({dir,check});
const runtime=()=>globalThis.CAEVaultV3Runtime.create(),newDir=()=>new Dir();
const list=async(d,prefix='')=>{const rows=[];for await(const [name,e] of d.entries())if(e.kind==='directory')rows.push(...await list(e,prefix+name+'/'));else rows.push(prefix+name);return rows;};
async function entry(d,parts){for(const n of parts.slice(0,-1))d=await d.getDirectoryHandle(n);return d.getFileHandle(parts.at(-1));}
const overwrite=async(h,text)=>{const w=await h.createWritable({mode:'exclusive'});await w.write(text);await w.close();};
module.exports={assert,V,A,C,R,F,RF,fixtures,capture,writer,access,target,runtime,newDir,list,entry,overwrite,mutate,setHook};
