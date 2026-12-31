/* The page owns the session. There is no externally callable message handler. */
(()=>{
'use strict';
const $=id=>document.getElementById(id),H=CAERebuildHost,bar=document.querySelector('progress');
let source,target,spaces=[],host,store,plan,controller,busy=false,prior=null,session=null,rows=[];
const current=()=>spaces[$('space').selectedIndex];
const status=t=>$('status').textContent=t;
const show=(id,on)=>$(id).hidden=!on;
function reset(){
 host=null;plan=null;rows=[];$('choices').replaceChildren();
 for(const id of ['review','approval','result'])show(id,false);
 $('retry').textContent='';$('details').textContent='';$('consent').checked=false;
}
function controls(){
 for(const el of document.querySelectorAll('input,button,select'))el.disabled=busy||el.dataset.fixed==='1';
 $('target').disabled=busy||!current();$('compare').disabled=busy||!current()||!target;
 $('space').disabled=busy||!spaces.length;
 $('start').disabled=busy||!plan||!$('consent').checked;
 $('forget').disabled=busy||!$('discard').checked;
 $('stop').disabled=false;show('stop',busy);
}
const errors={
 PICK_CANCELLED:'Folder selection cancelled. No transfer started.',
 CONVERSATION_PAGED:'Only part of the conversation was returned. No complete graph available.',
 GRAPH_UNAVAILABLE:'Conversation has no verified branch tree.',
 READABLE_EVIDENCE:'Folder safety check failed. Inspect remembered Vault and output folders for overlap. Keep the source intact.',
 ROOT_OVERLAP:'Source and destination must be separate folders. Neither may contain the other.',
 SOURCE_BOUND:'The v2 source overlaps a remembered Vault, output or job folder. Use a separate local copy of v2.',
 TARGET_BOUND:'The destination overlaps a remembered Vault, output or job folder. Choose a separate destination.',
 ROOT_UNVERIFIED:'Cannot verify folder separation. Check access to both folders and remembered folders.',
 STALE_PLAN:'The source or provider inventory changed. Review a new plan. An earlier session cannot be expanded.',
 SOURCE_CHANGED:'The source changed. Inspect it again.',WAIT_TAB:'Open a signed-in tab for this workspace and compare again.',
 TARGET_NOT_EMPTY:'Choose an empty destination or the original session folder.',TARGET_OWNER:'This destination belongs to another source or workspace.',
 FOREIGN_RECORD:'Unexpected record. Preserve both folders for review.',STALE_ACTION:'Another operation changed the checkpoint. Reselect both folders.',
 SELECTION:'Select 1–10,000 valid operations. Originals require the catalog.',API_COOLDOWN:'The provider requested a delay. Retry later.',
 STOPPED:'Stopped. Keep both folders. To resume, select them again.',VAULT_BUSY:'Writer busy. Compare again after the current operation.'};
async function task(label,fn){
 if(busy)return;
 busy=true;controls();status(label);
 try{await fn()}
 catch(e){
  const code=e.name==='AbortError'?'PICK_CANCELLED':controller?.signal.aborted?'STOPPED':e.code;
  const relation={same:'same folder',contains:'contains the other folder',inside:'inside the other folder'}[e.relation];
  const which={ROOT_OVERLAP:'v2 relative to destination',SOURCE_BOUND:'v2 relative to remembered folder',TARGET_BOUND:'destination relative to remembered folder'}[code];
  status(which&&relation?code+' · '+which+' · '+relation+'. '+errors[code]:errors[code]||('Stopped · '+(/^[A-Z0-9_]{2,60}$/i.test(code||'')?code:e.name)+'. Preserve both folders. Reselect them to review or resume.'));
  reset();
 }finally{busy=false;bar.hidden=true;controls()}
}
function clearTarget(){
 target=null;prior=null;session=null;$('to').textContent='';$('prior').textContent='';show('forgetBox',false);
 for(const k of ['config','catalog']){$(k).checked=false;$(k).dataset.fixed='0'}
 reset();
}
$('source').onclick=()=>task('Reading registered workspaces…',async()=>{
 controller=new AbortController();clearTarget();spaces=[];$('space').replaceChildren();$('from').textContent='';
 source=await showDirectoryPicker({mode:'read'});
 spaces=await H.inventory(source,controller.signal);
 for(const w of spaces)$('space').append(new Option(w.prefix+' · '+w.account.slice(0,8)));
 $('from').textContent=source.name;status('Local inventory ready. Select one workspace and a separate folder.');
});
$('space').onchange=()=>{clearTarget();controls()};
$('target').onclick=()=>task('Checking folder isolation…',async()=>{
 clearTarget();controller=new AbortController();
 const t=await showDirectoryPicker({mode:'read'});
 await H.separate(source,t);const w=current(),writer=CAEProviderJobProfiles[w.provider].writer();
 const roots=await Promise.all([source,t].map(h=>writer.physicalRootIdentity(h)));
 CAERebuildProcess.requireOK(roots.every(Boolean),'ROOT_ID');
 store ||=await CAERebuildStore.open();session=store.session(roots[1]);
 prior=await session.load();
 if(prior){
  CAERebuildProcess.requireOK(prior.roots[0]===roots[0]&&prior.scope.workspaceId===w.account&&prior.scope.providerId===w.provider,'TARGET_OWNER');
  for(const k of ['config','catalog']){$(k).checked=prior.options[k];$(k).dataset.fixed='1'}
  $('prior').textContent='Saved session · '+(await session.proofs(prior)).size+' of '+prior.selection.length+' operations acknowledged. Compare again to resume or verify.';
  $('discard').checked=false;show('forgetBox',true);
 }else for await(const _ of t.entries())CAERebuildProcess.requireOK(false,'TARGET_NOT_EMPTY');
 target=t;$('to').textContent=t.name;status('Folders checked. No archive writes.');
});
$('discard').onchange=controls;
$('forget').onclick=()=>task('Discarding checkpoint…',async()=>{
 if(!prior||!$('discard').checked)return;
 await navigator.locks.request('cae.rebuild.'+prior.roots[1],{ifAvailable:true},async lock=>{
  CAERebuildProcess.requireOK(lock,'BUSY');await session.forget(prior);
 });
 clearTarget();status('Checkpoint discarded. No files changed.');
});
for(const k of ['catalog','config'])$(k).onchange=()=>{reset();controls()};
function selected(){return rows.filter(x=>x.box.checked).map(x=>x.key)}
function size(){
 const all=rows.filter(x=>x.box.checked),files=all.filter(x=>x.file);
 return all.length+' operations · '+files.length+' originals · up to '+files.reduce((n,x)=>n+(x.file.size??x.file.cap),0).toLocaleString()+
  ' bytes for originals ('+files.filter(x=>x.file.size==null).length+' unknown sizes). Chat and metadata sizes unknown.';
}
function changed(){
 const enabled=rows.some(x=>x.key==='catalog'&&x.box.checked);
 for(const b of document.querySelectorAll('button'))if(b.dataset.originals)b.dataset.fixed=prior||!enabled?'1':'0';
 for(const x of rows)if(x.file){
  if(!enabled)x.box.checked=false;
  x.box.dataset.fixed=prior||!enabled?'1':'0';
 }
 $('size').textContent=size();plan=null;show('approval',false);$('consent').checked=false;controls();
}
function render(v){
 const c=v.compare,old=new Set(prior?.selection);
 $('coverage').textContent='Chats · '+(c.complete?'complete list':'partial list')+' · '+c.missing+' absent from list (no deletion inferred) · '+c.blocked+' protected · '+c.chats.filter(x=>!x.existing).length+' new to this index. '+
  (v.catalog?'Files · '+(v.catalog.complete?'complete':'partial')+' · '+(v.files.size-c.originals.length)+' unavailable or protected. ':'')+
  'Missing local indexes · '+(v.workspace.missingIndexes.join(', ')||'none');
 $('policy').textContent=JSON.stringify(v.workspace.policy,null,2)+'\nMissing or unsupported fields are unknown. All background categories remain off.';
 const out=$('choices');
 function group(title,items){
  if(!items.length)return;
  const d=document.createElement('details'),s=document.createElement('summary'),div=document.createElement('div');
  s.textContent=title+' ('+items.length+')';d.open=items.length<8;div.className='scroll';d.append(s);out.append(d);
  const boxes=[];
  if(!prior&&items.length>1)for(const [label,value] of [['Select group',true],['Clear group',false]]){
   const b=document.createElement('button');b.textContent=items[0].file?(value?'Select all eligible originals':'Clear originals'):label;
   if(items[0].file)b.dataset.originals='1';
   b.onclick=()=>{for(const x of boxes)if(!x.disabled)x.checked=value;changed()};d.append(b);
  }
  for(const x of items){
   const l=document.createElement('label'),box=document.createElement('input');
   box.type='checkbox';box.checked=old.has(x.key);box.dataset.fixed=prior?'1':'0';box.onchange=changed;
   boxes.push(box);rows.push({...x,box});l.append(box,x.label);div.append(l);
  }
  d.append(div);
 }
 for(const existing of [true,false])group(existing?'Chats matching v2 IDs':'Other provider chats',
  c.chats.filter(x=>x.existing===existing).map(x=>({key:'chat/'+x.id,label:x.title+' · '+x.id.slice(-8)+(x.local?' · local '+x.local:'')})));
 if(v.config)group('Configuration',[{key:'config',label:'Save '+v.config.sections.length+' available sections'}]);
 if(v.catalog){
  group('Files',[{key:'catalog',label:'Save full workspace inventory (metadata)'}]);
  group('Originals · select inventory first',c.originals.map(x=>({key:'file/'+x.id,file:x,label:(x.name||'Unnamed')+' · '+(x.size??'unknown')+' B · '+x.id.slice(-8)})));
 }
 show('review',true);changed();
}
$('compare').onclick=()=>task('Reading approved metadata…',async()=>{
 reset();controller=new AbortController();
 host=await H.open({source,target,workspace:current(),options:{catalog:$('catalog').checked,config:$('config').checked},store,signal:controller.signal});
 CAERebuildProcess.requireOK((host.saved?.revision??0)===(prior?.revision??0),'STALE_ACTION');
 render(host.view);status('Review the explicit selection. Nothing written to either folder.');
});
$('plan').onclick=()=>{
 try{
  plan=host.preview(selected());$('consent').checked=false;
  $('summary').textContent=current().prefix+' → '+target.name+' · '+size()+' Plan '+plan.fingerprint.slice(0,16);
  $('start').textContent=prior?'Resume and verify':'Start rebuild';show('approval',true);controls();status('Plan ready for confirmation.');
 }catch(e){status(errors[e.code]||'Plan unavailable. Compare again.')}
};
$('consent').onchange=controls;
$('start').onclick=()=>task('Requesting access…',async()=>{
 if(!plan||!$('consent').checked)return;
 CAERebuildProcess.requireOK(await target.requestPermission({mode:'readwrite'})==='granted','VAULT_PERMISSION_REQUIRED');
 let r;
 try{
  r=await host.execute(plan,(phase,n,total)=>{
   bar.hidden=false;bar.max=total;bar.value=n;status(phase+' · '+n+' / '+total);
  });
 }finally{
  // A failed or stopped run can have committed durable changes in this very tab.
  // Reload for a fresh preview only. Execution still requires a new plan and CAS.
  try{
   const latest=await session.load();
   if(latest){
    prior=latest;
    for(const k of ['config','catalog']){$(k).checked=prior.options[k];$(k).dataset.fixed='1'}
    $('prior').textContent='Saved session · '+(await session.proofs(prior)).size+' of '+prior.selection.length+' verified. Compare again to retry the rest.';
    $('discard').checked=false;show('forgetBox',true);
   }
  }catch{clearTarget();throw Error('Checkpoint read failed')}
 }
 if(r.retry.length)reset();else clearTarget();
 show('result',true);
 $('retry').textContent=r.retry.map(x=>x.reason+' · '+(x.detail||'Review dialogue')+' · '+x.title+' · '+x.id.slice(-8)).join('\n');
 for(const [i,x] of r.retry.entries()){
  if(!x.partialText)continue;
  const link=document.createElement('button');
  link.textContent='Download partial text #'+(i+1)+' · private JSON, outside Vault';
  link.onclick=()=>{
   const url=URL.createObjectURL(new Blob([x.partialText],{type:'application/json'}));
   try{
    const a=document.createElement('a');a.download='CAE-incomplete-'+(i+1)+'.json';a.href=url;a.click();
   }finally{setTimeout(()=>URL.revokeObjectURL(url),30000)}
  };
  $('retry').append(document.createElement('br'),link);
 }
 $('totals').textContent=r.records+' operations verified · '+r.graphs+' complete and '+r.partialGraphs+' partial or uncertain graphs · '+r.links+' original links · '+r.uniqueBytes+' unique bytes. Legacy positions · '+JSON.stringify(r.counts);
 $('details').textContent=r.positions.map(x=>x.status+' · '+x.path).join('\n');
 status(r.retry.length?'Partial · '+r.retry.length+' chats deferred, no records written for them. Compare again to retry.':'Selected records verified. Historical coverage remains partial. Keep the v2 folder.');
});
$('stop').onclick=()=>{controller?.abort();status('Stopping…')};
controls();
})();
