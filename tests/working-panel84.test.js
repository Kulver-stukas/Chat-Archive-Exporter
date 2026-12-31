// Node 24, run from the checkout root. Mock DOM and Worker only.
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=['contracts/pages.js','lib/page-controller.js','ui/page-views.js','ui/workspace-controller.js'].map(p=>fs.readFileSync(p,'utf8')).join('\n')+'\n'+fs.readFileSync('ui/tools-service.js','utf8');
(async()=>{
for(const provider of ['chatgpt','claude']){
 const nodes=[],requests=[],pickers=[],handles=new Map();
 const hosts=new Map(),savedMarks={};let dot=false;
 hosts.set('openTrash',{setAttribute(){}});
 hosts.set('trashNewMark',{classList:{toggle:(cls,hidden)=>dot=!hidden}});
 const document={getElementById:id=>{if(!hosts.has(id))hosts.set(id,{append(){}});return hosts.get(id);},body:{dataset:{developerMode:'on'}},createElement:tag=>{
  const e={tag,style:{},dataset:{},setAttribute(){},append(){},replaceChildren(){},addEventListener(k,v){this[k]=v;}};
  nodes.push(e);return e;
 }};
 let allow=true;
 const pins=new Map();
 const events={};
 const ctx={ChatArchiveExportSelection:{flushCurrentSelections:async()=>{},archivePolicy:async()=>({stamp:'a'.repeat(64)})},CAEVaultAccess:require('../lib/vault-access.js'),addEventListener:(k,f)=>events[k]=f,document,crypto,setTimeout,clearTimeout,confirm:()=>assert.fail('native dialog'),CAEUIVaultDialog:{ask:async(t,m,perform)=>allow?perform():null},
  ChatArchiveManualStore:{workingFolders:async(p,a,v)=>v===undefined?pins.get(p+a):pins.set(p+a,v),bind:(id,h)=>handles.set(id,h),clearPayload:id=>handles.delete(id)},
  showDirectoryPicker:async({id})=>{pickers.push(id);return {name:id,kind:"directory",queryPermission:async()=>"granted"};},
  chrome:{storage:{local:{get:async()=>savedMarks,set:async x=>Object.assign(savedMarks,x),remove:async k=>delete savedMarks[k]}},runtime:{sendMessage:async({options:o})=>{
   requests.push({...o,folder:handles.get(o.file)?.name});
   if(o.action==='trashChange'){
    savedMarks['cae.trash.new.'+JSON.stringify([provider,o.account,o.rootId])]='review-revision';
    return {ok:true,result:{state:'moved',count:1}};
   }
   if(o.action==='workspaceReview')return {ok:true,result:{token:'local',trashRevision:'review-revision',rows:[{key:'key',kind:'chat',name:'Example',trashed:false}],chats:1,files:0,trashed:0}};
   if(o.action==='viewConfig')return {ok:true,result:{saved:'today',sections:[{title:'Style',body:'<b>text</b>'}]}};
   if(o.action==='catalogFiles')return {ok:true,result:{token:'catalog',rows:[{key:'proof',name:'file',project:'P',projects:1,library:true}]}};
   if(o.action==='accessProbe')return {ok:true,result:{worker:'prompt',stored:'granted',same:true}};
   if(o.action==='reviewSelected')return {ok:true,result:{groups:[{chatId:'fixture-chat',token:'proof',files:[
    {name:'same.csv',size:3,message:1,key:'first'},{name:'same.csv',size:3,message:2,key:'second'}]}]}};
   if(o.action==='rebuild'||o.action==='collectionConfig')return {ok:false,error:'fixture failure'};
   return {ok:true,result:{rootId:'root',token:'preview',eligible:6,cursor:o.action==='previewRebuild'?2:3}};
  }}}};
 vm.runInNewContext(src,ctx);
 const c={currentId:'fixture-chat',verified:true,accountId:'test',epoch:1,tabId:1};
 let selection=['fixture-chat'];
 const update=ctx.CAEWorkspaceController.attach(provider,()=>({...c}),()=>selection);
 document.getElementById('outputFolder').checked=true;
 const count=nodes.length;
 assert(!nodes.some(e=>['save','selected'].includes(e.dataset.v3Action)));
 assert.equal(update.ready(),false);
 assert.equal(ctx.CAEWorkspaceController.attach(provider,()=>({...c}),()=>['fixture-chat']),update);
 assert.equal(nodes.length,count);
 assert.deepEqual(nodes.filter(e=>e.dataset.workingVault==='readable').map(e=>e.dataset.format),['md','html']);
 const trigger=async action=>{
  const b=nodes.find(e=>e.dataset.v3Action===action);
  assert(b&&!b.disabled,action);await b.click();
 };
 document.body.dataset.developerMode='off';
 await trigger('open');
 assert(update.ready());
 await update.save('current');
 assert.equal(requests.at(-1).currentId,c.currentId);assert.equal(requests.at(-1).archive[0],'a'.repeat(64));
 const n=requests.length;allow=false;await update.save('all');assert.equal(requests.length,n);
 allow=true;await trigger('reconnect');assert.equal(requests.at(-1).action,'open');
 assert.equal(pickers.length,1);assert.equal(requests.at(-1).rootId,'root');
 await trigger('collection');await trigger('collection');
 assert.equal(pickers.filter(x=>x==='cae-collection').length,1);
 await update.save('all');
 assert.equal(requests.at(-1).ids[0],'fixture-chat');
 const press=async action=>{
  const b=nodes.find(x=>x.dataset.v3Action===action&&x.dataset.uploadSection==='allSection');
  await b.click({currentTarget:b});
 };
 await press('reviewSelected');
 const boxes=nodes.filter(x=>x.dataset.originalChoice);
 assert.equal(boxes.length,2);assert(boxes.every(x=>!x.checked));
 const beforeFiles=requests.length;await press('uploads');assert.equal(requests.length,beforeFiles);
 boxes[1].checked=true;allow=false;await press('uploads');assert.equal(requests.length,beforeFiles);
 allow=true;await press('uploads');assert.equal(requests.length,beforeFiles+1);
 assert.equal(requests.at(-1).review[0].keys.join(),'second');
 await press('uploads');assert.equal(requests.length,beforeFiles+1);
 allow=false;const initial=requests.length;await trigger('saveCatalog');assert.equal(requests.length,initial);
 allow=true;await trigger('saveCatalog');assert.equal(requests.at(-2).action,'saveCatalog');assert.equal(requests.at(-2).confirmed,true);
 assert.equal(requests.at(-1).action,'catalogFiles');assert.equal(requests.at(-1).placements,true);
 await trigger('inspectCatalog');assert.equal(requests.at(-1).action,'inspectCatalog');
 await trigger('catalogFiles');
 const check=nodes.findLast(e=>e.dataset.catalogChoice);
 assert(check);const prior=requests.length;await trigger('catalogFetch');assert.equal(requests.length,prior);
 check.checked=true;check.change();allow=false;await trigger('catalogFetch');assert.equal(requests.length,prior);
 allow=true;await trigger('catalogFetch');assert.equal(requests.at(-1).action,'catalogFiles');assert.equal(requests.at(-2).token,'catalog');
 assert.deepEqual(Array.from(requests.at(-2).keys),['proof']);
 await trigger('viewConfig');assert(nodes.some(e=>e.tag==='pre'&&e.textContent==='<b>text</b>'));
 await trigger('trashReview');const local=nodes.find(e=>e.dataset.localChoice==='move');
 local.checked=true;local.change();const start=requests.length;
 await trigger('trashRestore');assert.equal(requests.length,start);
 allow=false;await trigger('trashMove');assert.equal(requests.length,start);
 allow=true;await trigger('trashMove');assert.equal(requests.at(-1).action,'trashChange');
 assert.equal(requests.at(-1).token,'local');assert.equal(requests.at(-1).intent,'move');
 await trigger('trashMove');assert.equal(requests.length,start+1);
 assert(dot);assert.equal(Object.keys(savedMarks).length,1);
 await trigger('trashReview');assert(!dot);assert.equal(Object.keys(savedMarks).length,0);
 await trigger('liveConfig');assert.equal(requests.at(-2).action,'liveConfig');assert.equal(requests.at(-1).action,'viewConfig');
 assert(!nodes.some(x=>['monitorStart','monitorPause','monitorStatus'].includes(x.dataset.workingVault)));
 document.body.dataset.developerMode='on';
 const click=async(action,sends=true)=>{
  const button=nodes.find(e=>e.dataset.workingVault===action);
  assert(!button.disabled);const n=requests.length;await button.click();
  assert.equal(requests.length,n+Number(sends),action);assert.equal(handles.size,0);
  if(sends)assert.equal(requests.at(-1).action,action);
 };
 await trigger('collectionConfig');await trigger('initialize');
 assert.equal(requests.at(-1).action,'initialize');
 await click('open');
 for(const retired of ['previewRebuild','rebuild','defer','reconcile','preserve','resetPass','saveConfiguration'])
  assert(!nodes.some(e=>e.dataset.workingVault===retired),'retired control '+retired);
 assert(!pickers.includes('cae-v2-source'));
 c.epoch++;update();
 assert.equal(nodes.filter(e=>e.tag==='details'&&!e.dataset.configSection).length,0);
 assert.equal(nodes.filter(e=>e.dataset.configSection).length,2);
 for(const action of ['initialize','open','reconnect','accessProbe','forget']){
  const controls=nodes.filter(e=>e.dataset.v3Action===action);
  assert.equal(controls.length,1);assert.equal(controls[0].dataset.uploadSection,'vaultSettings');
 }
 c.tabId++;c.epoch++;update();
 await new Promise(r=>setImmediate(r));
 assert.equal(requests.at(-1).passive,true);assert.equal(requests.at(-1).action,'open');
 assert.equal(requests.at(-1).tabId,c.tabId);
 const countOpen=requests.length;
 update();update();assert.equal(requests.length,countOpen);
 const ask=ctx.CAEUIVaultDialog.ask;
 ctx.CAEUIVaultDialog.ask=async(t,m,perform)=>{c.epoch++;return perform();};
 await update.save('all');
 await new Promise(r=>setImmediate(r));
 assert.equal(requests.length,countOpen,'stale confirmation cannot trigger passive open');
 ctx.CAEUIVaultDialog.ask=ask;
 const saved=pins.get(provider+c.accountId);
 saved.dir.queryPermission=async()=>'prompt';
 saved.dir.requestPermission=()=>assert.fail('unsolicited prompt');
 c.epoch++;update();await new Promise(r=>setImmediate(r));
 assert.equal(requests.length,countOpen);
 assert(!update.ready());
 await trigger('accessProbe');
 assert(nodes.some(e=>e.textContent?.includes('saved only · panel prompt · worker prompt · stored granted · same entry true')));
 assert.equal(handles.size,0);
 const focus=async()=>{events.focus();events.focus();await new Promise(r=>setTimeout(r,250));};
 saved.dir.queryPermission=async()=>'granted';
 await focus();assert.equal(requests.length,countOpen+2);
 assert(!!update.ready());
 await press('reviewSelected');
 const chosen=nodes.filter(x=>x.dataset.originalChoice).at(-1);
 chosen.checked=true;
 await focus();assert(chosen.checked);
 await press('uploads');assert.equal(requests.at(-1).action,'uploads');
 const dispatched=requests.length;
 ctx.CAEUIVaultDialog.ask=async(t,m,perform)=>{selection=['replacement'];return perform();};
 await update.save('all');
 assert.equal(requests.length,dispatched,'selection changed during confirmation');
 selection=['fixture-chat'];
 ctx.CAEUIVaultDialog.ask=async(t,m,perform)=>{
  pins.set(provider+c.accountId,{...saved,dir:{...saved.dir,isSameEntry:async()=>false}});
  return perform();
 };
 await update.save('all');
 assert.equal(requests.length,dispatched,'same-name replacement cannot receive a job');
 assert(!update.ready());
 pins.set(provider+c.accountId,saved);ctx.CAEUIVaultDialog.ask=ask;
 await focus();assert(!!update.ready());
 saved.dir.queryPermission=async()=>'denied';
 await focus();assert(!update.ready());
 let answer;
 saved.dir.queryPermission=()=>new Promise(r=>{answer=r;});
 c.epoch++;update();await new Promise(r=>setImmediate(r));
 const beforeSwitch=requests.length;
 c.accountId='other';c.epoch++;update();answer('granted');await new Promise(r=>setImmediate(r));
 assert.equal(requests.length,beforeSwitch);
 assert(!update.ready());
 console.log('PASS retired controls absent, identity and epoch changes',provider);
}
})().catch(e=>{console.error(e);process.exitCode=1;});
