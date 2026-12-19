'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
require('../lib/hash');const A=require('../contracts/artifact-observation'),C=require('../lib/csd-artifact'),S=require('../lib/archive-storage-port');
const zip=path.join(__dirname,'fixtures/gem-a4/CAE-GEM-A4.zip');
assert.equal(createHash('sha256').update(fs.readFileSync(zip)).digest('hex'),'f7c6483ab8e0c7bdb90213ef5fabfd09262fbbddd0354c88812591ef29e22f9a');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cae-a414-'));
const json=f=>JSON.parse(fs.readFileSync(path.join(tmp,f),'utf8'));
const supported=(type,version)=>version===1&&['cae.test.report','cae.test.dataset','cae.test.sources','cae.test.child','cae.test.placement','cae.test.link','cae.storage.binary'].includes(type);
const coverage=Object.fromEntries(A.dimensions.map(x=>[x,null]));
const id=(ns,kind,artifactId)=>({providerId:'gemini',workspaceId:'same-test-viewer',namespace:ns,kind,artifactId});
const record=(identity,data,relations=[],extensions=[],type=identity.kind)=>C.encode(A.make({identity,content:{type,version:1,data},coverage,metadata:{title:'fixture'},relations,extensions}));
const link=(n,target,rev,required=true)=>({id:n,type:'cae.test.link',version:1,ownership:'provider',data:{},requiredFor:required?['verify','publish']:[],from:null,target:{kind:'artifact',identity:target,revisionId:rev,elementId:null}});
function fixtureBackend(durable){
 return {id:'fixture-artifacts',artifacts:{lossless:true,retainPredecessor:true,supports:supported},async open(scope){
  return {async assertBound(){},async read(identity,revision){
   const rows=durable.get(A.canonical(identity))||[];return rows.find(x=>x.revision===revision)||(revision===null?rows.at(-1):null)||null;
  },async commit({identity,text,expectedRevision}){
   assert.equal(identity.namespace,scope.namespace);const k=A.canonical(identity),rows=durable.get(k)||[];
   if((rows.at(-1)?.revision??null)!==expectedRevision)return {status:'conflict',code:'REVISION_CHANGED'};
   const revision=C.parse(text).integrity.recordSha256;rows.push({revision,text});durable.set(k,rows);return {status:'saved',revision};
  }};
 }};
}
(async()=>{
 execFileSync(process.env.PYTHON||'python3',['-I','-m','zipfile','-e',zip,tmp]);
 const base=json('report.json'),sources=json('sources.json'),projects=json('objects/02-projects.json'),rawMethods=json('objects/03-methods.json'),methods=require('./gem-a4-adapter').methods([rawMethods,structuredClone(rawMethods)]),bytes=fs.readFileSync(path.join(tmp,'objects/01-illustration.jpg'));
 const binary={base64:bytes.toString('base64'),bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 const responsive=require('./gem-a4-adapter'),alternate=structuredClone(rawMethods);
 assert.deepEqual(responsive.methods([alternate,rawMethods]),methods);
 alternate.matrix[2].rows[3][0].note+=' changed';
 assert.throws(()=>responsive.methods([alternate,rawMethods]),/Conflicting/);
 assert.throws(()=>responsive.methods([rawMethods,alternate]),/Conflicting/);
 const control=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/gem-a4/surfaces.json'),'utf8')).control;
 for(const order of control.runs){
  const durable=new Map(),create=()=>S.createArtifactStorage({backends:[fixtureBackend(durable)],active:'fixture-artifacts'});
  let service=create(),prior=new Map();
  for(const name of order){
   const scope=name==='owner'?'owner-workspace-A':'share-publication-B',identity=id(scope,'cae.test.report','R'),p=await service.bind({...identity});
   const children=[
    record(id(scope,'cae.storage.binary','illustration'),binary),
    record(id(scope,'cae.test.dataset','projects'),projects),
    record(id(scope,'cae.test.dataset','methods'),methods),
    record(id(scope,'cae.test.sources','sources'),sources),
    record(id(scope,'cae.test.child','X'),control[name].child)
   ];
   if(control[name].companion){const b=Buffer.from(control[name].companion);children.push(record(id(scope,'cae.storage.binary','companion'),{base64:b.toString('base64'),bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')}));}
   const relations=[];for(const child of children){const r=await p.publish(child,{requireComplete:true});assert(['saved','skipped'].includes(r.status));relations.push(link('link-'+child.artifact.identity.artifactId,child.artifact.identity,r.revision));}
   const body=record(identity,base,relations);
   const r=await p.publish(body,{requireComplete:true});assert.equal(r.status,prior.has(scope)?'skipped':'saved');
   const reread=await p.read(identity);assert.equal(reread.state,'verified');assert.deepEqual(reread.record.artifact.content.data,base);
   const projection=await p.resolve(reread.record);assert(projection.complete);assert.equal(projection.manifest.length,relations.length);
   for(const child of children){const x=await p.read(child.artifact.identity);assert.deepEqual(x.record,child);}
   assert.equal(base.blocks.length,47);assert.equal(base.citationGroups.length,175);assert.equal(sources.length,150);
   assert.equal((await p.read(id(scope,'cae.storage.binary','illustration'))).record.artifact.content.data.bytes,157455);
   if(prior.has(scope))assert.equal(service.compare(prior.get(scope).projection,projection).relation,'equal');
   prior.set(scope,{record:body,revision:r.revision,projection});
   // Keep only persisted records across a simulated process restart.
   service=create();
  }
  const owner=prior.get('owner-workspace-A'),share=prior.get('share-publication-B');
  assert.equal(service.compare(owner.projection,share.projection).relation,'unknown');
  const s=await service.bind({...share.record.artifact.identity}),o=await service.bind({...owner.record.artifact.identity});
  await assert.rejects(s.read(id('owner-workspace-A','cae.test.child','X')),/outside bound/);
  const scope=share.record.artifact.identity.namespace,rels=share.record.artifact.relations;
  const missing=record(share.record.artifact.identity,base,[...rels,link('missing-child',id(scope,'cae.test.child','missing'),'missing-r')]);
  const gap=await s.resolve(missing);assert.equal(gap.complete,false);assert(gap.gaps.some(x=>x.state==='missing'&&x.occurrence==='missing-child'));assert.equal((await s.publish(missing,{expectedRevision:share.revision,requireComplete:true})).status,'conflict');
  const foreign=record(share.record.artifact.identity,base,[...rels,link('foreign',id('owner-workspace-A','cae.test.child','X'),owner.revision)]);
  assert((await s.resolve(foreign)).gaps.some(x=>x.state==='outside_scope'));
  const cycle=record(share.record.artifact.identity,base,[...rels,link('cycle',share.record.artifact.identity,share.revision)]);
  assert((await s.resolve(cycle)).gaps.some(x=>x.state==='cycle'));
  // Inactive dataset data changes; old report and dependency revision remain.
  const mId=id(scope,'cae.test.dataset','methods'),oldM=await s.read(mId),changed=structuredClone(methods);
  changed.matrix.find(x=>x.id==='grok').rows[0][0].note='Inactive explanation edit';
  const mr=await s.publish(record(mId,changed),{expectedRevision:oldM.revision});assert.equal(mr.status,'saved');
  const changedDoc=record(share.record.artifact.identity,base,rels.map(x=>x.target.identity.artifactId==='methods'?link(x.id,mId,mr.revision):x));
  const next=await s.publish(changedDoc,{expectedRevision:share.revision,requireComplete:true});assert.equal(next.status,'saved');assert.equal(service.compare(share.projection,next.dependencies).relation,'different');
  assert.deepEqual((await s.read(share.record.artifact.identity,share.revision)).record,share.record);
  assert.deepEqual((await o.read(owner.record.artifact.identity)).record,owner.record);
  // Optional unknown extension survives title edit. A required one blocks.
  const ext={id:'opaque',type:'future.example',version:99,data:{payload:'retain exactly'},requiredFor:[],ownership:'provider'};
  const opaque=record(share.record.artifact.identity,base,changedDoc.artifact.relations,[ext]);
  const edited=C.editTitle(opaque,'changed title',supported);assert.deepEqual(edited.artifact.extensions,[ext]);
  const persisted=await s.publish(edited,{expectedRevision:next.revision,requireComplete:true});assert.equal(persisted.status,'saved');assert.deepEqual((await s.read(edited.artifact.identity)).record.artifact.extensions,[ext]);
  const required=record(share.record.artifact.identity,base,changedDoc.artifact.relations,[{...ext,requiredFor:['verify','publish']}]);
  assert(!(await s.resolve(required)).complete);await assert.rejects(s.publish(required,{expectedRevision:persisted.revision}),/Unsupported required/);
  const imageId=id(scope,'cae.storage.binary','illustration'),savedImage=durable.get(A.canonical(imageId)).at(-1);
  savedImage.text=C.serialize(record(imageId,{...binary,sha256:'0'.repeat(64)}));
  assert.equal((await s.read(imageId)).state,'corrupt');
  const damaged=await s.resolve(changedDoc);assert(damaged.gaps.some(x=>x.state==='corrupt'&&x.occurrence==='link-illustration'));assert(!damaged.complete);
 }
 const legacy=S.createArtifactStorage({backends:[{id:'vault-v2',open:()=>{throw Error('Must not open unsupported typed backend');}}],active:'vault-v2'});
 await assert.rejects(legacy.bind({providerId:'gemini',workspaceId:'same-test-viewer'}),/not implemented/);
 console.log('PASS GEM-A4 registered typed storage subset: exact fixture readback, dependency change, old revision, missing/corrupt/cycle, unknown semantics, owner/share both orders and reload; v2 typed storage refused');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));
