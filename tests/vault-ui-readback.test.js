'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),A=require('../lib/vault-access.js'),U=require('../ui/state.js');
function fixture(){
 let calls={read:0,ask:0,write:0},bound=null,candidate=null;
 const handle=(root,permission)=>({root,name:'Same name',permission,isSameEntry:async other=>other?.root===root,requestPermission:async()=>{calls.ask++;return 'granted';}});
 const writer={restoreWorkspaceDirectory:async account=>{assert.equal(account,'verified-workspace');calls.read++;return bound;},restoreDirectory:async()=>candidate,permissionState:async h=>({state:h.permission}),rememberWorkspaceDirectory:async()=>{calls.write++;},rememberDirectory:async()=>{calls.write++;}};
 return {calls,handle,writer,binding(d,c=d){bound=d;candidate=c;}};
}
test('passive readback adopts fresh stored handle when the old one has a stale permission',async()=>{
 const f=fixture(),old=f.handle('A','prompt'),fresh=f.handle('A','granted');f.binding(fresh);
 const v=await A.refreshLookup(f.writer,'verified-workspace',old);
 assert.equal(v.dir,fresh);assert.equal(v.candidate,fresh);assert.equal(v.permission.state,'granted');
 assert.equal(f.calls.read,1);assert.equal(f.calls.ask,0);assert.equal(f.calls.write,0);
});
test('fresh permission loss overrides a previously granted object',async()=>{
 const f=fixture(),old=f.handle('A','granted'),fresh=f.handle('A','prompt');f.binding(fresh);
 const v=await A.refreshLookup(f.writer,'verified-workspace',old);assert.equal(v.dir,fresh);assert.equal(v.permission.state,'prompt');assert.equal(f.calls.ask,0);
});
test('preserve exact same entry with matching permission; never equate names',async()=>{
 const f=fixture(),old=f.handle('A','granted'),clone=f.handle('A','granted'),other=f.handle('B','granted');f.binding(clone);
 assert.equal((await A.refreshLookup(f.writer,'verified-workspace',old)).dir,old);
 f.binding(other);assert.equal((await A.refreshLookup(f.writer,'verified-workspace',old)).dir,other);
 f.binding(null,old);const v=await A.refreshLookup(f.writer,'verified-workspace',old);
 assert.equal(v.dir,null);assert.equal(v.candidate,old);assert.equal(v.permission.state,'no_handle');assert.equal(f.calls.write,0);assert.equal(f.calls.ask,0);
});
test('UI distinguishes real permission prompt, background repair and healthy binding',()=>{
 const dir={name:'Vault'};
 let v=U.vaultPresentation({dir,permission:'prompt',verified:true});assert.equal(v.reconnectLabel,'Reconnect Vault');assert.equal(v.reconnectHidden,false);
 v=U.vaultPresentation({dir,permission:'granted',verified:true,repair:true});assert.equal(v.reconnectLabel,'Repair background access');assert.equal(v.reconnectHidden,false);
 v=U.vaultPresentation({dir,permission:'granted',verified:true,repair:false});assert.equal(v.reconnectHidden,true);
});
