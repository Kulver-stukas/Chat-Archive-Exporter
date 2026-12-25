'use strict';
const assert=require('node:assert/strict');
const settings={},lockNames=new Set();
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
const mutate=(h,value)=>{h.data=typeof value==='string'?new TextEncoder().encode(value):value;h.modified=++seq;};
module.exports={Dir,mutate,setHook:x=>{hook=x;}};
