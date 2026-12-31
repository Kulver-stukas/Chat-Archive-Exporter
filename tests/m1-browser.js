// Installed extension, disposable OPFS root. Only the folder picker is substituted.
(async()=>{
 const check=x=>{if(!x)throw Error('M1 browser invariant')};
 const root=await (await navigator.storage.getDirectory()).getDirectoryHandle(crypto.randomUUID(),{create:true});
 const files=[];
 async function put(path,value){
  const parts=path.split('/'),name=parts.pop();
  let d=root;
  for(const p of parts)d=await d.getDirectoryHandle(p,{create:true});
  const h=await d.getFileHandle(name,{create:true}),w=await h.createWritable();
  await w.write(typeof value==='string'?value:JSON.stringify(value));await w.close();
  const f=await h.getFile();files.push([h,await f.text(),f.lastModified]);
 }
 const id={provider_id:'chatgpt',account_id:'fixture',prefix:'ChatGPT/Test'};
 await put('.cae/vault.json',{schema:'cae.vault.v2',schema_version:2});
 await put('.cae/providers/chatgpt/fixture.json',{schema:'cae.workspace-registration.v2',...id});
 await put('ChatGPT/Test/.cae/workspace.json',{schema:'cae.workspace.v2',...id});
 const path='ChatGPT/Test/Local.md';
 await put('ChatGPT/Test/.cae/chats.json',{schema:'cae.chats.v2',account_id:'fixture',chats:{one:{path,conversation_id:'one',sha256:'0'.repeat(64),bytes:4,local_restore_at:'fixture'}}});
 await put(path,'edited');
 await put('ChatGPT/Test/.cae/resources.json',{schema:'cae.resources.v2',account_id:'fixture',sources:{},metadata:{}});
 let calls=0;
 window.showDirectoryPicker=async o=>{check(o.mode==='read');calls++;return root};
 const $=s=>document.querySelector(s);
 check(!document.querySelector('main section'));
 await $('#pick').onclick();
 check(calls===1&&$('main h2')?.textContent===id.prefix&&$('details')?.textContent.includes('Different size or content'));
 check($('details').textContent.includes('Locally restored'));
 for(const [h,value,time] of files){const f=await h.getFile();check(await f.text()===value&&f.lastModified===time)}
 $('#clear').click();check(!$('main section'));
 window.showDirectoryPicker=async()=>{throw new DOMException('cancel','AbortError')};
 await $('#pick').onclick();
 check(!$('#pick').disabled&&!$('main section')&&$('#status').textContent.includes('cancelled'));
 return true;
})
