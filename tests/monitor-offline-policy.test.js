'use strict';
const assert=require('node:assert/strict');require('../lib/archive-job-runtime.js');const A=require('../lib/archive-jobs.js');
(async()=>{
 const account='verified-account',validAccount=a=>a===account,features={'monitor.resources.metadata':{support:'implemented'}},descriptors=['old','new'].map(id=>({id,capabilityDeclaration:{features}}));
 globalThis.ChatArchiveStorageProfile={validAccount};globalThis.CAEProviderStorageProfiles={new:{profile:{validAccount}}};let probes=0;globalThis.chrome={tabs:{get:async()=>{probes++;throw Error('offline');}}};
 const actions=[],library={inspect:async a=>{assert.equal(a,account);return {enabled:true,job:{active:true}};},monitor:async(a,enabled)=>{actions.push(['old',a,enabled]);return {enabled};}},catalog={supports:id=>id==='new',inspect:async()=>({enabled:true}),monitor:async o=>{actions.push(['new',o.account,o.enabled]);return {enabled:o.enabled};}};
 const host=A.create({registry:{legacy:descriptors[0],get:id=>descriptors.find(d=>d.id===id)},background:{},library,catalog});
 for(const provider of ['old','new']){const o={provider,account},before=probes;assert.equal((await host.command('library','monitor',{...o,enabled:false})).enabled,false);assert.equal(probes,before);await assert.rejects(host.command('library','monitor',{...o,enabled:true,tabId:7}),/offline/);await assert.rejects(host.command('library','monitor',o),/Explicit/);await assert.rejects(host.command('library','monitor',{...o,account:'unknown',enabled:false}),/scope/);}
 assert.deepEqual(actions,[['old',account,false],['new',account,false]]);assert.equal(probes,2);console.log('PASS: common UI command disables saved Library policy without provider access; activation still verifies scope');
})().catch(e=>{console.error(e);process.exitCode=1;});
