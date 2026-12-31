(async graph=>{
 const expect=(v,m)=>{if(!v)throw Error('M3 '+m)};
 const parent=await navigator.storage.getDirectory();
 const dir=()=>parent.getDirectoryHandle(crypto.randomUUID(),{create:true});
 const source=await dir(),target=await dir();
 const provider='claude',account=graph.identity.workspaceId,prefix='Claude/Fixture';
 const fileId=crypto.randomUUID(),projectId=crypto.randomUUID(),chat=graph.identity.artifactId;
 async function put(path,value){
  const a=path.split('/'),last=a.pop();let h=source;
  for(const p of a)h=await h.getDirectoryHandle(p,{create:true});
  const out=await (await h.getFileHandle(last,{create:true})).createWritable();
  await out.write(JSON.stringify(value));await out.close();
 }
 const reg={provider_id:provider,account_id:account,prefix};
 await put('.cae/vault.json',{schema:'cae.vault.v2',schema_version:2});
 await put('.cae/providers/claude/'+account+'.json',{schema:'cae.workspace-registration.v2',...reg});
 await put(prefix+'/.cae/workspace.json',{schema:'cae.workspace.v2',...reg});
 await put(prefix+'/.cae/chats.json',{schema:'cae.chats.v2',account_id:account,chats:{[chat]:{conversation_id:chat,path:prefix+'/A.md'}}});
 const partial=structuredClone(graph),g=partial.content.data;
 g.paths.find(x=>x.leaf===g.active).coverage.dialogue=false;
 partial.coverage.dialogue=false;
 const gap=CAEArtifactObservation.make({...partial,providerUpdated:partial.revision.providerUpdated});
 let transfers=0,reads=0;
 const remote={verify:async()=>{},transfer:async()=>{transfers++;return Uint8Array.of(1,2,3)},read:async op=>{
  if(op==='list')return {items:[{id:chat,title:'Synthetic'}],complete:false};
  if(op==='observation'){reads++;return reads===1?gap:graph}
  if(op==='workspaceSnapshot')return {account:[['User','Fixture']],projects:[],skills:[],personalization:{locale:'en'}};
  if(op==='libraryInventory')return {complete:false,coverage:{projectSources:'active'},warnings:[],items:[{
    id:'project-file:'+fileId,fileId,projectId,name:'a.bin',size:3,kind:'File',requestable:true,
    mime:'application/octet-stream',representation:'original',placements:[{projectId}]}]};
  throw Error('Unexpected call');
 }};
 const H=CAERebuildHost,workspace=(await H.inventory(source))[0];
 for(let pass=0;pass<4;pass++){
  const store=await CAERebuildStore.open(),controller=new AbortController();
  try{
   const host=await H.open({source,target,workspace,store,signal:controller.signal,remote,options:{catalog:true,config:true}});
   const p=host.preview(['catalog','config','chat/'+chat,'file/'+host.view.compare.originals[0].id]);
   if(pass===0){
    for await(const _ of target.entries())throw Error('Preview wrote files');
    try{await host.execute(p,(phase,n)=>{if(n===1)controller.abort()});throw Error('Missing stop')}
    catch(e){expect(e.code==='STOPPED',String(e))}
   }else{
    const r=await host.execute(p,()=>{});
    if(pass===1){
     expect(r.records===3&&r.retry.length===1&&r.retry[0].id===chat&&r.links===1,'partial and remaining work');
     continue;
    }
    expect(!r.retry.length&&r.records===4&&r.links===1&&r.uniqueBytes===3,'receipts');
    expect(transfers===1&&reads===2,'duplicate');
   }
  }finally{store.close()}
 }
 return true;
})
