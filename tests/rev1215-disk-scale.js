// Optional local filesystem trial. Run separately from bounded CI suites.
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const V=require('../tools/vault-v3-file-backend'),A=require('../contracts/artifact-observation'),C=require('../lib/csd-artifact');
const n=38000,scope={providerId:'chatgpt',workspaceId:'disk-fixture',namespace:null};
const base=fs.mkdtempSync(path.join(os.tmpdir(),'cae-disk-inventory-'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
try{
 const root_id=V.initialize(base).root_id,coverage=Object.fromEntries(A.dimensions.map(k=>[k,null]));
 const bytes=Buffer.alloc(64,42);
 const content={type:'cae.storage.binary',version:1,data:{base64:bytes.toString('base64'),bytes:bytes.length,sha256:sha(bytes)}};
 let affected;
 for(let i=0;i<n+1;i++){
  const identity={...scope,namespace:i===n?'share':null,kind:content.type,artifactId:'fixture-'+i};
  const record=C.encode(A.make({identity,content,coverage})),body=Buffer.from(C.serialize(record));
  const fields={schema:V.RECEIPT_SCHEMA,root_id,generation:1,previous:null,identity,bytes:body.length,sha256:sha(body),semantic_sha256:record.artifact.revision.semanticSha256};
  const revision=A.digest(fields),dir=path.join(base,'.cae','records',A.digest(identity));
  fs.mkdirSync(dir);for(const child of ['receipts','payloads'])fs.mkdirSync(path.join(dir,child));
  const file=path.join(dir,'payloads',revision+'.csd.json');
  fs.writeFileSync(file,body);fs.writeFileSync(path.join(dir,'receipts','00000001.json'),JSON.stringify({...fields,revision}));
  if(i===n-1)affected={file,identity};
 }
 const rows=V.opened(base).enumerate({scope});
 assert.equal(rows.length,n);assert(rows.every(x=>x.state==='verified'&&x.identity.namespace===null));
 fs.appendFileSync(affected.file,' ');
 assert.equal(V.opened(base).read(affected.identity).state,'corrupt');
 console.log('PASS offline physical filesystem inventory, 38000 verified CSD heads, excluded share, external byte drift');
}finally{fs.rmSync(base,{recursive:true,force:true});}
