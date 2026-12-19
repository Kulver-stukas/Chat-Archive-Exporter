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
const settings={},lockNames=new Set(),pins=new WeakMap();
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{async request(name,options,fn){if(typeof options==='function'){fn=options;options={};}if(lockNames.has(name))return fn(null);lockNames.add(name);try{return await fn({name});}finally{lockNames.delete(name);}}}}});
globalThis.chrome={storage:{local:{async get(key){return {[key]:settings[key]};},async set(o){Object.assign(settings,o);}}},runtime:{getManifest:()=>({version:'0.2.2.72'})}};
let seq=0,hook=null;
const missing=()=>Object.assign(Error('missing'),{name:'NotFoundError'}),wrong=()=>Object.assign(Error('wrong type'),{name:'TypeMismatchError'});
class File{
 constructor(){this.kind='file';this.data=new Uint8Array();this.modified=++seq;this.writing=false;}
 async getFile(){return Object.assign(new Blob([this.data]),{lastModified:this.modified});}
 async isSameEntry(x){return this===x;}
 async createWritable(o){assert.equal(o.mode,'exclusive');if(this.writing)throw Error('busy stream');this.writing=true;let pending=null;
  return {write:async body=>{pending=typeof body==='string'?new TextEncoder().encode(body):new Uint8Array(body);await hook?.(this,'write');},
   close:async()=>{this.data=pending;this.modified=++seq;this.writing=false;},abort:async()=>{this.writing=false;}};
 }
}
class Dir{
 constructor(){this.kind='directory';this.children=new Map();this.permission='granted';}
 async queryPermission(){return this.permission;}
 async isSameEntry(x){return this===x;}
 async resolve(x){if(x===this)return [];for(const [name,e] of this.children){if(e===x)return [name];if(e.kind==='directory'){const sub=await e.resolve(x);if(sub)return [name,...sub];}}return null;}
 async *entries(){yield* this.children.entries();}
 async getDirectoryHandle(n,{create=false}={}){if(!this.children.has(n)){if(!create)throw missing();this.children.set(n,new Dir());}const h=this.children.get(n);if(h.kind!=='directory')throw wrong();return h;}
 async getFileHandle(n,{create=false}={}){if(!this.children.has(n)){if(!create)throw missing();this.children.set(n,new File());}const h=this.children.get(n);if(h.kind!=='file')throw wrong();return h;}
 async removeEntry(n){if(!this.children.delete(n))throw missing();}
}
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
const mutate=(h,value)=>{h.data=typeof value==='string'?new TextEncoder().encode(value):value;h.modified=++seq;};
module.exports={assert,V,A,C,R,F,RF,fixtures,capture,writer,access,target,runtime,newDir,list,entry,overwrite,mutate,setHook:x=>{hook=x;}};
