(()=>{
 'use strict';
 const $=q=>document.querySelector(q),out=$('main'),bar=$('progress'),msg=$('#status');
 const pick=$('#pick'),cancel=$('#cancel'),clear=$('#clear');
 const add=(p,tag,text='')=>{const e=document.createElement(tag);e.textContent=text;p.append(e);return e};
 const labels={chats:'Chat records',sources:'Source records',metadata:'Metadata records',verified:'Matching size and SHA-256',different:'Different size or content',missing:'Missing files',unreadable:'Read errors',unknown:'Insufficient evidence',trash:'Deleted or pending deletion',restored:'Locally restored',backup:'Local edit backups',unindexed:'Files outside these indexes',bytes:'Bytes checked (unique paths)'};
 const errors={changed:'The source changed. Pause writers and scan a stable copy.',format:'Unsupported Vault format.',owner:'Index or workspace identity mismatch.',unsafe:'Unsafe path in this source.',ambiguous:'Conflicting names or registrations.',empty:'No registered workspaces.',limit:'Inventory limit reached. No partial result accepted.',unsupported:'Unsupported provider registration.',registration:'Invalid workspace registration.',invalid:'Invalid v2 control data.',cancelled:'Scan cancelled.'};
 function draw(report){
  for(const w of report.workspaces){
   const s=add(out,'section');add(s,'h2',w.prefix);
   if(w.missingIndexes.length)add(s,'p','Missing indexes · '+w.missingIndexes.join(', '));
   const table=add(s,'table');
   for(const [key,label] of Object.entries(labels)){
    const row=add(table,'tr');add(row,'th',label);add(row,'td',w.count[key].toLocaleString());
   }
   if(w.findings.length){
    const details=add(s,'details');add(details,'summary','Review local paths · up to 100 findings');
    const list=add(details,'ul');
    for(const r of w.findings)add(list,'li',labels[r.reason]+' · '+r.path);
   }
  }
  add(out,'p','Deleted, restored and backup flags can overlap with byte checks. Unindexed files may include normal exports. Provider availability, origin and migration eligibility remain unverified.');
 }
 let controller;
 function reset(){out.replaceChildren();clear.disabled=true;msg.textContent='Ready to inspect a local folder.'}
 clear.onclick=reset;
 cancel.onclick=()=>{controller?.abort();cancel.disabled=true;msg.textContent='Cancelling…'};
 window.addEventListener('pagehide',()=>{controller?.abort();reset()});
 pick.onclick=async()=>{
  if(controller)return;
  reset();controller=new AbortController();pick.disabled=true;
  try{
   const dir=await window.showDirectoryPicker({mode:'read'});
   cancel.disabled=false;bar.hidden=false;bar.removeAttribute('value');msg.textContent='Checking registrations and indexes…';
   const report=await CAEV2Inventory.scan(CAEV2Inventory.readPort(dir),{signal:controller.signal,progress(i,n,last){
    bar.max=n||1;bar.value=i;
    msg.textContent=last?'Rechecking source stability…':'Checking record '+i+' of '+n;
   }});
   draw(report);clear.disabled=false;
   msg.textContent='Local scan finished · '+report.workspaces.length+' workspace(s). Review counts below.';
  }catch(e){
   out.replaceChildren();
   msg.textContent=errors[e.code]||({AbortError:'Selection cancelled.',NotAllowedError:'Read access denied.',NotFoundError:'Missing v2 controls or folder changed.'})[e.name]||'Could not verify this v2 folder.';
  }finally{controller=null;cancel.disabled=true;pick.disabled=false;bar.hidden=true}
 };
})();
