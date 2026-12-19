'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process'),{createHash}=require('node:crypto');
const V=require('../tools/vault-v3-file-backend'),A=require('../contracts/artifact-observation'),C=require('../lib/csd-artifact'),S=require('../lib/archive-storage-port');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cae-v3-files-'));
const root=(name)=>{const p=path.join(tmp,name);fs.mkdirSync(p);return p;};
const cover=Object.fromEntries(A.dimensions.map(k=>[k,null]));
const id=(ns,kind,artifactId)=>({providerId:'gemini',workspaceId:'test-viewer',namespace:ns,kind,artifactId});
const make=(identity,data,{relations=[],extensions=[],providerUpdated=null}={})=>C.encode(A.make({identity,content:{type:identity.kind,version:1,data},metadata:{title:'fixture'},coverage:cover,relations,extensions,providerUpdated}));
const supports=(t,v)=>v===1&&['cae.test.report','cae.test.dataset','cae.test.sources','cae.test.child','cae.test.link','cae.storage.binary','cae.conversation','cae.conversation.message','cae.conversation.visible_predecessor','cae.conversation.path_context'].includes(t);
const service=(folder,fault)=>S.createArtifactStorage({backends:[V.backend(folder,{supports,fault})],active:'vault-v3-files'});
const reader=(command,folder,identity=null,revision=null)=>execFileSync(process.execPath,[path.join(__dirname,'../tools/vault-v3-reader.js'),command,folder,...(identity?[JSON.stringify(identity)]:[]),...(revision?[revision]:[])],{encoding:'utf8',maxBuffer:24*1024*1024});
const link=(n,target,revision)=>({id:n,type:'cae.test.link',version:1,ownership:'provider',data:{},requiredFor:['verify','publish'],from:null,target:{kind:'artifact',identity:target,revisionId:revision,elementId:null}});
const loc=(folder,identity)=>path.join(folder,'.cae','records',A.digest(identity));
const bodyFile=(folder,identity,revision)=>path.join(loc(folder,identity),'payloads',revision+'.csd.json');
const allFiles=p=>fs.readdirSync(p,{withFileTypes:true}).flatMap(x=>x.isDirectory()?allFiles(path.join(p,x.name)):[path.join(p,x.name)]);
const digestTree=p=>allFiles(p).sort().map(f=>[path.relative(p,f),createHash('sha256').update(fs.readFileSync(f)).digest('hex')]);
(async()=>{
 const old=root('v2');fs.mkdirSync(path.join(old,'.cae'));fs.writeFileSync(path.join(old,'.cae','vault.json'),'{"schema":"cae.vault.v2","schema_version":2}\n');
 const oldBefore=digestTree(old);assert.throws(()=>V.initialize(old),/empty/);assert.throws(()=>V.opened(old),/Unsupported root/);assert.deepEqual(digestTree(old),oldBefore);
 const folder=root('faults');V.initialize(folder);
 const a=id('own','cae.test.child','X'),foreign=id('share','cae.test.child','X'),a1=make(a,{label:'v1'}),a2=make(a,{label:'v2'}),a3=make(a,{label:'v3'});
 let p=await service(folder).bind(a),q=await service(folder).bind(foreign);
 const r1=await p.publish(a1);assert.equal(r1.status,'saved');assert.equal((await p.publish(a1)).status,'skipped');
 assert.equal((await p.publish(a2)).code,'REVISION_REVIEW_REQUIRED');
 assert.equal((await p.publish(a2,{expectedRevision:'x'})).code,'REVISION_CHANGED');
 const q1=await q.publish(make(foreign,{label:'SHARE_ONLY'}));assert.equal(q1.status,'saved');
 await assert.rejects(p.read(foreign),/outside bound/);
 // Independently opened session and guard contention.
 fs.mkdirSync(path.join(folder,'.cae','writer.lock'));
 assert.equal((await p.publish(a2,{expectedRevision:r1.revision})).code,'VAULT_BUSY');
 fs.rmdirSync(path.join(folder,'.cae','writer.lock')); // only our artificial test lock
 let fault=stage=>{if(stage==='after_payload')throw Error('injected interruption before receipt');};
 p=await service(folder,fault).bind(a);await assert.rejects(p.publish(a2,{expectedRevision:r1.revision}),/injected interruption/);
 // Cold reopening old head is valid; staged bytes remain not authoritative.
 p=await service(folder).bind(a);
 assert.deepEqual((await p.read(a)).record,a1);
 assert.equal(V.opened(folder).enumerate().find(x=>x.identity?.namespace==='own').uncommittedPayloads,1);
 assert.equal((await p.publish(a3,{expectedRevision:r1.revision})).code,'UNRESOLVED_GENERATION');
 const r2=await p.publish(a2,{expectedRevision:r1.revision});assert.equal(r2.status,'saved');
 assert.equal(V.opened(folder).enumerate().find(x=>x.identity?.namespace==='own').uncommittedPayloads,0);
 assert.deepEqual((await p.read(a,r1.revision)).record,a1);
 // Interruption after receipt (before ack): retry verified same record no-op.
 p=await service(folder,s=>{if(s==='after_receipt')throw Error('injected post-commit interruption');}).bind(a);
 await assert.rejects(p.publish(a3,{expectedRevision:r2.revision}),/post-commit/);
 p=await service(folder).bind(a);const r3=await p.read(a);assert.deepEqual(r3.record,a3);
 assert.equal((await p.publish(a3)).status,'skipped');
 assert.equal((await p.publish(a3,{expectedRevision:r2.revision})).code,'REVISION_CHANGED');
 // Semantically equal recapture after a different publication has new generation
 // ID, not a content-address collision with the initial revision.
 const r4=await p.publish(a1,{expectedRevision:r3.revision});assert.equal(r4.status,'saved');assert.notEqual(r4.revision,r1.revision);
 const withLocal=make(a,{label:'v1'},{extensions:[{id:'annotation',type:'fixture.local',version:1,ownership:'local',requiredFor:[],data:{note:'retained locally'}}]});
 assert.equal(withLocal.artifact.revision.semanticSha256,a1.artifact.revision.semanticSha256);
 const r5=await p.publish(withLocal,{expectedRevision:r4.revision});assert.equal(r5.status,'saved');assert.notEqual(r5.revision,r4.revision);
 const copied=path.join(tmp,'cold-faults');fs.cpSync(folder,copied,{recursive:true});
 const rows=JSON.parse(reader('inventory',copied)).rows;assert.equal(rows.filter(x=>x.state==='verified').length,2);
 assert.deepEqual(C.parse(reader('read',copied,a,r1.revision)),a1);
 assert.deepEqual(C.parse(reader('read',copied,a)),withLocal);
 assert.equal(JSON.parse(reader('inventory',copied,{providerId:a.providerId,workspaceId:a.workspaceId,namespace:a.namespace})).rows.length,1);
 // Valid JSON whitespace edit changes physical bytes despite same CSD digest.
 fs.appendFileSync(bodyFile(copied,a,r5.revision),'\n');
 const damaged=await service(copied).bind(a);
 assert.equal((await damaged.read(a)).state,'corrupt');
 assert.equal((await damaged.publish(a2,{expectedRevision:r5.revision})).code,'ARCHIVE_EVIDENCE_MISMATCH');
 assert.deepEqual((await damaged.read(a,r2.revision)).record,a2);
 const peer=await service(copied).bind(foreign);assert.equal((await peer.read(foreign)).revision,q1.revision);
 // A removed last receipt is not silently legitimized as a stage or promoted.
 const receipt=path.join(loc(copied,a),'receipts','00000005.json');fs.unlinkSync(receipt);
 const orphan=V.opened(copied).enumerate().find(x=>x.identity?.namespace==='own');
 assert.equal(orphan.uncommittedPayloads,1);
 // Root replacement, even same-name, invalidates an already opened binding.
 const replaced=root('root-replacement');V.initialize(replaced);const bound=await service(replaced).bind(a);
 fs.renameSync(replaced,replaced+'-old');fs.mkdirSync(replaced);V.initialize(replaced);
 await assert.rejects(bound.read(a),/Root changed/);
 assert.deepEqual(digestTree(old),oldBefore);
 console.log('PASS isolated v3 files: checked generation/receipt readback, CAS, contention, pre/post-commit interruption, offline copy, historical bytes, annotations, corruption, root identity and v2 refusal.');
 // Actual two-provider observed graphs, including inactive branch edit.
 {
 require('../lib/hash');require('../lib/markdown-primitives');require('../providers/chatgpt/markdown-profile');
const O=require('../lib/conversation-observation'),G=require('../providers/chatgpt/normalize'),L=require('../providers/claude/normalize');
const gid=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0'),cid=gid(1),q=gid(2),a=gid(3),b=gid(4),c=gid(5),d=gid(6),time='2026-12-12T12:00:00Z',workspace='fixture-workspace';
const rawNode=(id,parent,role,text)=>({id,parent,children:[],message:{author:{role},status:'finished_successfully',content:{content_type:'text',parts:[text]}}});
const rawG={conversation_id:cid,title:'Graph fixture',current_node:a,create_time:1797076800,update_time:1797076800,mapping:{[q]:rawNode(q,null,'user','Question'),[a]:rawNode(a,q,'assistant','Answer A'),[b]:rawNode(b,q,'assistant','Answer B'),[c]:rawNode(c,a,'user','Follow-up A'),[d]:rawNode(d,c,'assistant','A continuation')}};
const rawL={uuid:cid,is_temporary:false,is_archived:false,project_uuid:null,name:'Graph fixture',created_at:time,updated_at:time,current_leaf_message_uuid:a,chat_messages:Object.values(rawG.mapping).map(n=>({uuid:n.id,parent_message_uuid:n.parent,sender:n.message.author.role==='user'?'human':'assistant',content:[{type:'text',text:n.message.content.parts[0]}],stop_reason:n.message.author.role==='assistant'?'end_turn':null,created_at:time}))};
const clone=x=>JSON.parse(JSON.stringify(x));

 const graphs=[G.observeConversation(rawG,cid,workspace,{scope:'observed_graph'}),L.observeConversation(rawL,cid,workspace,gid(90),{scope:'observed_graph'})];
 const storage=root('dialogue');V.initialize(storage);
 for(const graph of graphs){
  const record=C.encode(graph),identity=graph.identity,port=await service(storage).bind(identity),r=await port.publish(record);
  assert.equal(r.status,'saved');assert.deepEqual((await port.read(identity)).record,record);
  const changed=clone(graph);
  const raw=identity.providerId==='chatgpt'?clone(rawG):clone(rawL);
  let next;
  if(identity.providerId==='chatgpt'){raw.mapping[b].message.content.parts=['B changed'];next=G.observeConversation(raw,cid,workspace,{scope:'observed_graph'});}
  else{raw.chat_messages.find(m=>m.uuid===b).content[0].text='B changed';next=L.observeConversation(raw,cid,workspace,gid(90),{scope:'observed_graph'});}
  assert.notEqual(graph.revision.semanticSha256,next.revision.semanticSha256);
  assert.deepEqual(O.project(graph),O.project(next));
  const r2=await port.publish(C.encode(next),{expectedRevision:r.revision});assert.equal(r2.status,'saved');
  const copied=path.join(tmp,'cold-'+identity.providerId);fs.cpSync(storage,copied,{recursive:true});
  assert.deepEqual(C.parse(reader('read',copied,identity,r.revision)),record);
  assert.deepEqual(C.parse(reader('read',copied,identity)),C.encode(next));
  for(const format of ['json','markdown','html']){
   const output=reader(format,copied,identity);assert(output.includes('Question'));assert(output.includes('Answer A'));assert(!output.includes('Answer B'));assert(!output.includes('B changed'));assert(!output.includes('A continuation'));
  }
 }
 console.log('PASS two-provider dialogue graph cold read, inactive edit and active-only JSON/Markdown/HTML projection.');
 }
 // Independently reopen real admitted GEM-A4 data from disk only.
 const input=root('input'),zip=path.join(__dirname,'fixtures/gem-a4/CAE-GEM-A4.zip');
 assert.equal(createHash('sha256').update(fs.readFileSync(zip)).digest('hex'),'f7c6483ab8e0c7bdb90213ef5fabfd09262fbbddd0354c88812591ef29e22f9a');
 execFileSync(process.env.PYTHON||'python3',['-I','-m','zipfile','-e',zip,input]);
 const json=f=>JSON.parse(fs.readFileSync(path.join(input,f),'utf8')),report=json('report.json'),sources=json('sources.json'),projects=json('objects/02-projects.json'),rawMethods=json('objects/03-methods.json'),methods=require('./gem-a4-adapter').methods([rawMethods,structuredClone(rawMethods)]),evidence=json('evidence.json');
 const bytes=fs.readFileSync(path.join(input,'objects/01-illustration.jpg')),binary={base64:bytes.toString('base64'),bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 const responsive=require('./gem-a4-adapter'),alternate=structuredClone(rawMethods);
 assert.deepEqual(responsive.methods([alternate,rawMethods]),methods);
 alternate.matrix[2].rows[3][0].note+=' changed';
 assert.throws(()=>responsive.methods([alternate,rawMethods]),/Conflicting/);
 assert.throws(()=>responsive.methods([rawMethods,alternate]),/Conflicting/);
 const control=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/gem-a4/surfaces.json'))).control;
 const readFolders=[];
 for(const [ix,order] of control.runs.entries()){
  const storage=root('composite-'+ix);V.initialize(storage);
  const expected=new Map();
  for(const name of order){
   const ns=name==='owner'?'owner':'share',rId=id(ns,'cae.test.report','R'),port=await service(storage).bind(rId);
   const childRecords=[make(id(ns,'cae.storage.binary','illustration'),binary),make(id(ns,'cae.test.dataset','projects'),projects),make(id(ns,'cae.test.dataset','methods'),methods),make(id(ns,'cae.test.sources','sources'),sources),make(id(ns,'cae.test.child','X'),control[name].child)];
   if(control[name].companion){const b=Buffer.from(control[name].companion);childRecords.push(make(id(ns,'cae.storage.binary','companion'),{base64:b.toString('base64'),bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')}));}
   const relations=[];
   for(const child of childRecords){const r=await port.publish(child,{requireComplete:true});assert(['saved','skipped'].includes(r.status));relations.push(link('link-'+child.artifact.identity.artifactId,child.artifact.identity,r.revision));}
   const doc=make(rId,report,{relations}),r=await port.publish(doc,{requireComplete:true});
   assert.equal(r.status,expected.has(ns)?'skipped':'saved');expected.set(ns,{doc,revision:r.revision,childRecords});
  }
  const cold=path.join(tmp,'composite-cold-'+ix);fs.cpSync(storage,cold,{recursive:true});readFolders.push({cold,expected});
 }
 // Reader has only copied committed root; input/references are not passed to it.
 fs.rmSync(input,{recursive:true,force:true});
 for(const {cold,expected} of readFolders){
  // Apply each change to a fresh namespace-local copy. Never infer
  // publication access or currency from archived sibling data.
  for(const variant of control.variants)for(const reverse of [false,true]){
   const ns=reverse?(variant.surface==='owner'?'share':'owner'):variant.surface,other=ns==='owner'?'share':'owner';
   const scratch=fs.mkdtempSync(path.join(tmp,'variant-'));fs.cpSync(cold,scratch,{recursive:true});
   const own=expected.get(ns),peer=expected.get(other),rid=own.doc.artifact.identity,otherId=peer.doc.artifact.identity;
   const ownPort=await service(scratch).bind(rid),peerPort=await service(scratch).bind(otherId);
   const cid=id(ns,'cae.test.child','X'),child=await ownPort.read(cid);
   const peerBefore=await peerPort.read(otherId);
   if(variant.change==='child-unavailable'){
    fs.unlinkSync(bodyFile(scratch,cid,child.revision));
    const evidence=await ownPort.resolve(own.doc);
    assert(!evidence.complete&&evidence.gaps.some(x=>x.occurrence==='link-X'));
    assert((await peerPort.resolve(peerBefore.record)).complete);
   }else if(variant.change==='publication-inaccessible'){
    const closed=V.backend(scratch,{supports}),open=closed.open;
    closed.open=async(scope,...args)=>{if(scope.namespace===ns)throw Error('Publication unavailable');return open(scope,...args);};
    const restricted=S.createArtifactStorage({backends:[closed],active:closed.id});
    await assert.rejects(restricted.bind(rid),/Publication unavailable/);
    await assert.rejects(peerPort.read(rid),/outside bound/);
    assert.equal((await ownPort.read(rid)).revision,own.revision);
   }else if(variant.change==='newer-publication-clock'){
    const newer=make(rid,report,{relations:own.doc.artifact.relations,providerUpdated:'2031-01-01T00:00:00Z'});
    assert.equal((await ownPort.publish(newer,{expectedRevision:own.revision})).status,'saved');
   }else if(variant.change==='child-updated'){
    const changed=make(cid,{...control[ns].child,marker:'changed'});
    assert.equal((await ownPort.publish(changed,{expectedRevision:child.revision})).status,'saved');
    assert.deepEqual((await ownPort.read(cid,child.revision)).record,child.record);
   }else assert.fail('Unknown control change');
   assert.deepEqual(await peerPort.read(otherId),peerBefore);
   assert.deepEqual((await peerPort.read(id(other,'cae.test.child','X'))).record.artifact.content.data,control[other].child);
  }
  for(const [ns,values] of expected){
   const rid=values.doc.artifact.identity,read=C.parse(reader('read',cold,rid));
   assert.deepEqual(read,values.doc);
   const verify=JSON.parse(reader('verify',cold,rid));assert(verify.complete);assert.equal(verify.manifest.length,values.childRecords.length);
   const byKind=new Map();
   for(const child of values.childRecords){const id=child.artifact.identity,found=C.parse(reader('read',cold,id));assert.deepEqual(found,child);byKind.set(id.artifactId,found.artifact.content.data);}
   const r=read.artifact.content.data,pr=byKind.get('projects'),me=byKind.get('methods'),img=byKind.get('illustration');
   assert.deepEqual(r.blocks.filter(x=>x.type==='embed').map(x=>x.position),[5,8,39]);
   assert.deepEqual(r.blocks.filter(x=>x.type==='table').map(x=>x.markdown.trim().split('\n').length-2),[10,8,8,12]);
   assert.equal(r.blocks.length,47);assert.equal(r.citationGroups.length,175);assert.equal(r.citationGroups.reduce((n,x)=>n+x.targets.length,0),338);assert.equal(new Set(r.citationGroups.flatMap(x=>x.targets)).size,150);
   assert.equal(byKind.get('sources').length,150);assert.equal(createHash('sha256').update(Buffer.from(img.base64,'base64')).digest('hex'),binary.sha256);
   assert.equal(pr.tools.length*pr.dimensions.length,84);assert.equal(me.matrix.reduce((n,x)=>n+x.rows.flat().length,0),45);assert.equal(Object.keys(me.specifications).length,3);
   for(const f of evidence.projects.filters){const v=pr.tools.filter(x=>(f.platform==='all'||x.platforms.includes(f.platform))&&(f.format==='all'||x.formFactorGroups.includes(f.format)));assert.deepEqual(v.map(x=>x.name),f.visible);assert.equal(v.reduce((n,x)=>n+Object.values(x.caps).filter(y=>y.level==='full').length,0),f.full);}
   const selected=JSON.parse(reader('json',cold,rid)),md=reader('markdown',cold,rid),html=reader('html',cold,rid);
   assert.deepEqual(C.validate(selected.csd).artifact.content,read.artifact.content);assert.equal(selected.csd.artifact.relations.length,4);assert.deepEqual(selected.gaps,[]);
   assert.deepEqual(Object.keys(selected.objects).sort(),['illustration','methods','projects','sources']);
   for(const f of evidence.projects.filters){
    const row=selected.filters.find(x=>x.platform===f.platform&&x.format===f.format);
    assert.deepEqual(row.visible,f.visible);assert.equal(row.full,f.full);
   }
   const notes=[...pr.tools.flatMap(t=>Object.values(t.caps).map(x=>x.note)),...me.matrix.flatMap(t=>t.rows.flat().map(x=>x.note))];
   assert.equal(notes.length,129);
   for(const text of [...notes,...Object.values(me.specifications).map(s=>s.transport),...byKind.get('sources').map(x=>x.url)]){
    assert(md.includes(text.replaceAll('&','&amp;').replaceAll('<','&lt;')),text);
    assert(html.includes(text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')),text);
   }
   for(const marker of [...control.expected.ownerOnly,...control.expected.shareOnly])for(const view of [md,html,JSON.stringify(selected)])assert(!view.includes(marker));
   assert(!/<(script|img|iframe|link|object)\b/i.test(html));assert(html.includes(binary.sha256));
   if(process.env.CAE_A4_HTML&&ns==='owner'&&cold.endsWith('-0'))fs.writeFileSync(process.env.CAE_A4_HTML,html,{flag:'wx'});
   const methodsId=id(ns,'cae.test.dataset','methods'),methodPath=bodyFile(cold,methodsId,selected.objects.methods.revision);
   const saved=fs.readFileSync(methodPath);fs.unlinkSync(methodPath);
   const fallback=reader('html',cold,rid);assert(fallback.includes('b39 · methods · corrupt'));assert(fallback.includes(binary.sha256));
   const current=await service(cold).bind(rid);
   assert.equal((await current.recoverExact(methodsId,selected.objects.methods.revision,saved)).status,'recovered');
   assert.equal(reader('html',cold,rid),html);
   // Mutate the full report with a pinned unknown optional edge and a
   // local annotation. Preserve both through pre-receipt and lost-ack retries.
   const optional={...values.doc.artifact.relations[0],id:'optional-edge',type:'future.optional',requiredFor:[]};
   const annotation={id:'local-note',type:'fixture.local',version:1,ownership:'local',requiredFor:[],data:{note:'local annotation'}};
   const edit=make(rid,report,{relations:[...values.doc.artifact.relations,optional],extensions:[annotation]});
   for(const stage of ['after_payload','after_receipt']){
    const interrupted=await service(cold,s=>{if(s===stage)throw Error('report interrupted');}).bind(rid);
    await assert.rejects(interrupted.publish(edit,{expectedRevision:values.revision}),/report interrupted/);
    assert.deepEqual(C.parse(reader('read',cold,rid)),stage==='after_payload'?values.doc:edit);
   }
   assert.equal((await current.publish(edit)).status,'skipped');
   const edited=await current.read(rid);
   assert.deepEqual(edited.record.artifact.extensions,[annotation]);assert.deepEqual(edited.record.artifact.relations.at(-1),optional);
   assert.deepEqual((await current.read(rid,values.revision)).record,values.doc);
   assert.equal((await current.publish(values.doc,{expectedRevision:edited.revision})).code,'OPAQUE_EVIDENCE_UNPRESERVED');
   values.updated=edited.record;
   values.current=edited.revision;
   assert(!JSON.stringify(JSON.parse(reader('inventory',cold,{providerId:rid.providerId,workspaceId:rid.workspaceId,namespace:ns}))).includes(ns==='owner'?'"namespace":"share"':'"namespace":"owner"'));
  }
  // Missing exact target is a localized gap. Damage a committed image on a
  // disposable copy, verify intact sibling and other observation.
  const share=expected.get('share'),p=await service(cold).bind(share.doc.artifact.identity);
  const mid=id('share','cae.test.dataset','methods'),imgid=id('share','cae.storage.binary','illustration'),oldM=await p.read(mid);
  const change=structuredClone(oldM.record.artifact.content.data);change.matrix.find(x=>x.id==='grok').rows[0][0].note='Inactive explanation edit';
  const newM=await p.publish(make(mid,change),{expectedRevision:oldM.revision});assert.equal(newM.status,'saved');assert.deepEqual((await p.read(mid,oldM.revision)).record,oldM.record);
  const oldReport=await p.resolve(share.doc);
  const next=make(share.doc.artifact.identity,report,{relations:share.updated.artifact.relations.map(x=>x.target.identity.artifactId==='methods'?link(x.id,mid,newM.revision):x)});
  const nextR=await p.publish(next,{expectedRevision:share.current,requireComplete:true});assert.equal(nextR.status,'saved');assert.equal(service(cold).compare(oldReport,nextR.dependencies).relation,'different');
  // Multiple placements to the exact same target remain distinct occurrences.
  const duplicate=structuredClone(report);
  duplicate.citationGroups.push({...duplicate.citationGroups[0],id:'repeat-cite',ordinal:176});
  duplicate.blocks.find(x=>x.id===duplicate.citationGroups[0].block).citation_groups.push('repeat-cite');
  const repeated=make(next.artifact.identity,duplicate,{relations:[...next.artifact.relations,link('repeat-methods',mid,newM.revision)]});
  const rep=await p.publish(repeated,{expectedRevision:nextR.revision,requireComplete:true});assert.equal(rep.status,'saved');
  const cited=(await p.read(next.artifact.identity)).record.artifact.content.data.citationGroups;
  assert.equal(cited.length,176);assert.equal(new Set(cited.flatMap(x=>x.targets)).size,150);
  assert.equal(rep.dependencies.manifest.filter(x=>x.target.artifactId==='methods').length,2);
  assert.equal(new Set(rep.dependencies.manifest.filter(x=>x.target.artifactId==='methods').map(x=>x.revision)).size,1);
  const image=await p.read(imgid),imagePath=bodyFile(cold,imgid,image.revision),imageBytes=fs.readFileSync(imagePath);
  fs.appendFileSync(imagePath,'\n');
  const broken=reader('html',cold,share.doc.artifact.identity);
  assert(broken.includes('b05 · illustration · corrupt'));assert(broken.includes('Inactive explanation edit'));
  const d=await p.resolve(repeated);assert(!d.complete);assert(d.gaps.some(x=>x.occurrence==='link-illustration'&&x.state==='corrupt'));assert.equal((await p.read(mid)).state,'verified');
  assert.equal((await p.recoverExact(imgid,image.revision,imageBytes)).status,'recovered');
  assert((await p.resolve(repeated)).complete);
  const owner=await service(cold).bind(expected.get('owner').doc.artifact.identity);assert.deepEqual((await owner.read(expected.get('owner').doc.artifact.identity,expected.get('owner').revision)).record,expected.get('owner').doc);
 }
 console.log('PASS GEM-A4 subset on actual disk, both isolation orders, copied-root reader, exact baseline and 16 filter results, repeated dependency occurrence, inactive edit, localized corruption.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));
