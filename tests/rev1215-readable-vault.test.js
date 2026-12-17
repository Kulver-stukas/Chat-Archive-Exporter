'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
require('../lib/hash');require('../lib/markdown-primitives');require('../providers/chatgpt/markdown-profile');
const A=require('../contracts/artifact-observation'),C=require('../lib/csd-artifact'),S=require('../lib/archive-storage-port'),V=require('../tools/vault-v3-file-backend'),R=require('../lib/readable-vault'),F=require('../tools/readable-vault-files'),O=require('../lib/conversation-observation');
const G=require('../providers/chatgpt/normalize'),L=require('../providers/claude/normalize');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cae-readable-'));
const root=n=>{const p=path.join(tmp,n);fs.mkdirSync(p);return p;};
const supports=(t,v)=>v===1&&[O.KIND,'cae.conversation.message','cae.conversation.visible_predecessor','cae.conversation.path_context',R.TYPE].includes(t);
const service=folder=>S.createArtifactStorage({backends:[V.backend(folder,{supports})],active:'vault-v3-files'});
const gid=n=>'aaaaaaaa-1111-4222-8333-'+String(n).padStart(12,'0'),cid=gid(1),q=gid(2),a=gid(3),b=gid(4),c=gid(5),e=gid(6),workspace='fixture-workspace',time='2026-12-12T12:00:00Z';
const node=(id,parent,role,text)=>({id,parent,children:[],message:{author:{role},status:'finished_successfully',content:{content_type:'text',parts:[text]}}});
function rawGraph(text='Answer A',append=false){const mapping={[q]:node(q,null,'user','Question'),[a]:node(a,q,'assistant',text),[b]:node(b,q,'assistant','PRIVATE SIBLING')};
 if(append){mapping[c]=node(c,a,'user','Follow-up');mapping[e]=node(e,c,'assistant','New answer');}
 return {conversation_id:cid,title:'Fixture',current_node:append?e:a,create_time:1797076800,update_time:append?1797076801:1797076800,mapping};
}
function capture(provider,text,append){const g=rawGraph(text,append);if(provider==='chatgpt')return C.encode(G.observeConversation(g,cid,workspace,{scope:'observed_graph'}));
 const l={uuid:cid,is_temporary:false,is_archived:false,project_uuid:null,name:'Fixture',created_at:time,updated_at:time,current_leaf_message_uuid:g.current_node,chat_messages:Object.values(g.mapping).map(n=>({uuid:n.id,parent_message_uuid:n.parent,sender:n.message.author.role==='user'?'human':'assistant',content:[{type:'text',text:n.message.content.parts[0]}],stop_reason:n.message.author.role==='assistant'?'end_turn':null,created_at:time}))};
 return C.encode(L.observeConversation(l,cid,workspace,gid(90),{scope:'observed_graph'}));
}
const list=p=>fs.readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?list(path.join(p,e.name)):[path.join(p,e.name)]);
(async()=>{
 const canonical=root('canonical'),readable=root('readable'),html=root('html');V.initialize(canonical);
 assert.throws(()=>F.bind(canonical,canonical,capture('chatgpt').artifact.identity,'md'),/disjoint/);
 for(const provider of ['chatgpt','claude']){
  const original=capture(provider),id=original.artifact.identity,open=()=>service(canonical).bind(id);let port=await open();
  const first=await port.publish(original);assert.equal(first.status,'saved');
  const md=F.bind(canonical,readable,id,'md',{title:'Fixture'}),ht=F.bind(canonical,html,id,'html',{title:'Fixture'});
  assert.equal((await R.reconcile(port,id,md,'md')).state,'verified');
  const initial=fs.readFileSync(md.path,'utf8');assert(initial.includes('Answer A'));assert(!initial.includes('PRIVATE SIBLING'));
  assert.equal((await R.reconcile(port,id,ht,'html')).state,'verified');assert((await ht.read()).includes('Answer A'));
  fs.writeFileSync(md.path,initial.replace('Answer A','Corrected local answer'));
  const edit=await R.reconcile(port,id,md,'md',{now:()=>time});assert.equal(edit.state,'verified');assert.equal(edit.imported,1);
  const edited=await port.read(id),local=edited.record.artifact.extensions.find(x=>x.type===A.LOCAL_REVISION);
  assert(local);assert.equal(local.data.base.revision,first.revision);assert.equal(local.data.parent,null);
  assert.equal(edited.record.artifact.revision.semanticSha256,original.artifact.revision.semanticSha256);
  assert.notEqual(edited.record.integrity.recordSha256,original.integrity.recordSha256);
  assert.deepEqual((await port.read(id,first.revision)).record,original);assert(O.project(edited.record.artifact).messages.some(x=>x.content==='Answer A'));
  assert((await md.read()).includes('Local revision'));
  // Default archived provider projection remains unchanged. HTML uses local view
  // but corrupt HTML cannot import any user revisions.
  assert.equal((await R.reconcile(port,id,ht,'html')).state,'verified');
  const goodHtml=await ht.read();assert(goodHtml.includes('Corrected local answer'));
  fs.writeFileSync(ht.path,'CORRUPT HTML');
  assert.equal((await R.reconcile(port,id,ht,'html')).state,'verified');assert.equal(await ht.read(),goodHtml);
  assert.equal((await port.read(id)).revision,edited.revision);
  // Second edit, restart, subsequent remote append; local chain persists, and
  // the new body/whole record changes without reinterpreting provider history.
  fs.writeFileSync(md.path,(await md.read()).replace('Corrected local answer','Second local answer'));
  port=await open();assert.equal((await R.reconcile(port,id,md,'md',{now:()=>time})).imported,1);
  let head=await port.read(id);const versions=head.record.artifact.extensions.filter(x=>x.type===A.LOCAL_REVISION);
  assert.equal(versions.length,2);assert(versions.some(x=>x.data.parent===local.id));
  assert.equal((await R.reconcile(port,id,md,'md')).imported,0);
  const appended=await port.publish(capture(provider,'Answer A',true),{expectedRevision:head.revision});assert.equal(appended.status,'saved');
  head=await port.read(id);assert.equal(head.record.artifact.extensions.filter(x=>x.type===A.LOCAL_REVISION).length,2);
  assert.equal((await R.reconcile(port,id,md,'md')).state,'verified');assert((await md.read()).includes('Second local answer'));assert((await md.read()).includes('New answer'));
  // Edits outside addressable content are a separate whole-document local
  // variant. No silent overwrite, even after restart/repeated reconciliation.
  const ambiguous=(await md.read()).replace('# Fixture','# My renamed title');fs.writeFileSync(md.path,ambiguous);
  const amb=await R.reconcile(port,id,md,'md',{now:()=>time});assert.equal(amb.state,'local_review');assert.equal(amb.imported,1);assert.equal(await md.read(),ambiguous);
  const repeated=await R.reconcile(await open(),id,md,'md',{now:()=>time});assert.equal(repeated.state,'local_review');assert.equal(repeated.imported,0);
  const latest=await port.read(id);assert(latest.record.artifact.extensions.some(x=>x.type===A.LOCAL_DOCUMENT&&x.data.markdown===ambiguous));
  const proof=await port.resolve(latest.record);assert(proof.complete);assert.equal(proof.manifest.filter(x=>x.ownership==='local'&&x.state==='verified').length,3);
  const offline=require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'../tools/vault-v3-reader.js'),'readable-md',canonical,JSON.stringify(id)],{encoding:'utf8'});assert(offline.includes('Second local answer'));assert(!offline.includes('PRIVATE SIBLING'));

  // Forged local base rejected (valid structure, wrong committed leaf).
  const draft=A.localRevision(id,A.LOCAL_REVISION,{...local.data,base:{...local.data.base,revision:'bad-revision'},markdown:'fake',observedAt:time});
  const d=latest.record.artifact,candidate=C.encode(A.make({...d,extensions:[...d.extensions,draft],providerUpdated:d.revision.providerUpdated}));
  assert.equal((await port.publish(candidate,{expectedRevision:latest.revision})).code,'LOCAL_BASE_UNVERIFIED');
  // Mismatch in canonical bytes is not local edit and cannot be rewritten from
  // provider recapture or from HTML; explicit same-generation repair only.
  const io=V.opened(canonical),location=path.join(canonical,'.cae','records',A.digest(id),'payloads',latest.revision+'.csd.json'),exact=fs.readFileSync(location);
  fs.appendFileSync(location,'\n');assert.equal((await R.reconcile(port,id,ht,'html')).state,'canonical_unverified');
  assert.equal((await io.repairExact(id,latest.revision,Buffer.from('wrong'))).code,'RECOVERY_COPY_UNVERIFIED');
  assert.equal((await io.repairExact(id,latest.revision,exact)).status,'recovered');assert.deepEqual(fs.readFileSync(location),exact);
  assert.equal((await port.read(id)).record.integrity.recordSha256,latest.record.integrity.recordSha256);
  // Damage the older historical base, not current content. Local view and
  // new canonical writes must not claim the local provenance is verified.
  const oldPath=path.join(canonical,'.cae','records',A.digest(id),'payloads',first.revision+'.csd.json'),oldBytes=fs.readFileSync(oldPath);
  fs.appendFileSync(oldPath,'\n');
  const localProof=await port.resolve((await port.read(id)).record);assert(!localProof.complete);assert(localProof.gaps.some(x=>x.localIntegrity));assert(localProof.comparison,'provider digest independent of local lineage');
  assert.equal((await R.reconcile(port,id,ht,'html')).state,'local_integrity_unverified');
  assert.equal((await port.publish(capture(provider,'Different',true),{expectedRevision:latest.revision})).code,'LOCAL_BASE_UNVERIFIED');
  assert.equal((await io.repairExact(id,first.revision,oldBytes)).status,'recovered');

 }
 assert(list(readable).every(p=>p.endsWith('.md')));assert(list(html).every(p=>p.endsWith('.html')));
 console.log('PASS two-provider readable MD/HTML real disk, local versions, original hash, restart/replay, append, ambiguous preservation, forged base, HTML regenerate and exact canonical repair.');
 // Separate disposal test: interrupted delivery, target ownership, no blind
 // overwrite on pending readback race.
 const isolated=root('isolated'),output=root('output');V.initialize(isolated);const r=capture('chatgpt'),id=r.artifact.identity,p=await service(isolated).bind(id);await p.publish(r);
 const md=F.bind(isolated,output,id,'md',{title:'Fixture'});
 let killed=false;const failing={...md,replace:async(...arg)=>{const ok=await md.replace(...arg);if(ok&&!killed){killed=true;throw Error('injected after output');}return ok;}};
 await assert.rejects(R.reconcile(p,id,failing,'md'),/injected/);
 assert.equal((await R.reconcile(await service(isolated).bind(id),id,md,'md')).state,'verified');
 const other=F.bind(isolated,output,id,'html',{title:'Unowned'});await other.replace(null,'UNMANAGED');
 assert.equal((await R.reconcile(p,id,other,'html')).state,'unmanaged_output');assert.equal(await other.read(),'UNMANAGED');
 const updated=await p.read(id);await p.publish(capture('chatgpt','Answer A',true),{expectedRevision:updated.revision});
 const racer={...md,replace:async()=>{fs.appendFileSync(md.path,'EXTERNAL CHANGE');return false;}};
 assert.equal((await R.reconcile(p,id,racer,'md')).state,'output_changed');
 assert.equal((await R.reconcile(p,id,md,'md')).state,'output_changed_during_pending');assert((await md.read()).includes('EXTERNAL CHANGE'));
 assert(list(output).every(f=>f.endsWith('.md')||f.endsWith('.html')));
 console.log('PASS projection receipt recovery, unmanaged output refusal, concurrent change retained, no readable service files.');
 const forkCanonical=root('fork-canonical'),forkReadable=root('fork-readable');V.initialize(forkCanonical);
 const fp=await service(forkCanonical).bind(id),r1=await fp.publish(r),fo=F.bind(forkCanonical,forkReadable,id,'md',{title:'Fixture'});assert.equal(r1.status,'saved');
 await R.reconcile(fp,id,fo,'md');const oldEdit=(await fo.read()).replace('Answer A','Local before new provider revision');
 fs.writeFileSync(fo.path,oldEdit);
 const refreshed=await fp.publish(capture('chatgpt','New provider revision',true),{expectedRevision:r1.revision});assert.equal(refreshed.status,'saved');
 assert.equal((await R.reconcile(fp,id,fo,'md')).state,'local_review');assert.equal(await fo.read(),oldEdit);
 const fv=await fp.read(id);assert(fv.record.artifact.extensions.some(x=>x.type===A.LOCAL_REVISION&&x.data.markdown==='Local before new provider revision'));
 assert(R.build(fv.record,'md').text.includes('New provider revision'));assert(!R.build(fv.record,'md').text.includes('Local before new provider revision'));
 // Optional unknown local annotations survive a provider recapture too.
 const d=fv.record.artifact,opaque={id:'future-local',type:'future.local.annotation',version:7,ownership:'local',requiredFor:[],data:{nested:['preserve']}};
 const withOpaque=C.encode(A.make({...d,extensions:[...d.extensions,opaque],providerUpdated:d.revision.providerUpdated}));
 const added=await fp.publish(withOpaque,{expectedRevision:fv.revision});assert.equal(added.status,'saved');
 const next=await fp.publish(capture('chatgpt','A later provider revision',true),{expectedRevision:added.revision});assert.equal(next.status,'saved');
 assert.deepEqual((await fp.read(id)).record.artifact.extensions.find(x=>x.id===opaque.id),opaque);
 console.log('PASS changed-provider-variant preservation, cold historical local evidence, opaque local annotation retention.');

})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));
