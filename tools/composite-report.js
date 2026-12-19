'use strict';
// Offline reference projection for the versioned test report vocabulary.
// Selection is a positive list. External companion and child records stay
// outside the report even if the aggregate links to them.
const A=require('../contracts/artifact-observation');
const C=require('../lib/csd-artifact');
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const flatten=v=>v&&typeof v==='object'?Object.entries(v).map(([k,x])=>k+' · '+flatten(x)).join('\n'):String(v);
const kinds=new Map([['sources','cae.test.sources'],['projects','cae.test.dataset'],['methods','cae.test.dataset'],['illustration','cae.storage.binary']]);
async function selected(port,result){
 const {record,revision}=result,d=record.artifact,report=d.content.data;
 if(d.content.type!=='cae.test.report'||d.content.version!==1||!Array.isArray(report.blocks))throw Error('Unsupported report.');
 const objects=Object.create(null),gaps=[],parts=[{text:report.reportTitle,heading:true}];
 const add=text=>parts.push({text});
 const own=d.identity;
 for(const [id,kind] of kinds){
  const edges=d.relations.filter(x=>x.type==='cae.test.link'&&x.version===1&&x.target.kind==='artifact'&&
   A.sameIdentity(x.target.identity,{...own,kind,artifactId:id}));
  const rev=edges[0]?.target.revisionId;
  if(!rev||edges.some(x=>x.target.revisionId!==rev||x.target.elementId!==null)){
   gaps.push({id,state:edges.length?'ambiguous':'missing'});continue;
  }
  const row=await port.read({...own,kind,artifactId:id},rev),body=row.record?.artifact.content;
  if(row.state!=='verified'||body.type!==kind||body.version!==1){
   gaps.push({id,state:row.state==='verified'?'unsupported':row.state});continue;
  }
  if(id==='illustration'&&report.objects.find(x=>x.id===id)?.sha256!==body.data.sha256){gaps.push({id,state:'digest_mismatch'});continue;}
  objects[id]={revision:rev,record:row.record};
 }
 const filters=[];
 const blockIds=new Set();
 for(const block of report.blocks){
  if(blockIds.has(block.id))throw Error('Duplicate placement identity.');
  blockIds.add(block.id);
  if(block.type!=='embed'){parts.push({text:block.markdown,heading:/^h[1-3]$/.test(block.type)});continue;}
  const id=block.object,body=objects[id]?.record.artifact.content.data;
  parts.push({text:block.title,heading:true});
  if(!body){add('['+block.id+' · '+id+' · '+(gaps.find(x=>x.id===id)?.state||'unsupported')+']');continue;}
  if(id==='illustration'){add('JPEG · '+body.bytes+' bytes · SHA-256 '+body.sha256);continue;}
  add(flatten(body.caption));
  if(id==='projects'){
   for(const tool of body.tools){
    parts.push({text:tool.name+' · '+tool.url,heading:true});
    for(const dim of body.dimensions){const cell=tool.caps[dim.key];add([dim.label,cell.level,cell.note].join(' · '));}
   }
   for(const {value:platform} of body.filters.platform)for(const {value:format} of body.filters.ff){
    const rows=body.tools.filter(t=>(platform==='all'||t.platforms.includes(platform))&&(format==='all'||t.formFactorGroups.includes(format)));
    const full=rows.reduce((sum,t)=>sum+Object.values(t.caps).filter(x=>x.level==='full').length,0);
    const visible=rows.map(t=>t.name);filters.push({platform,format,visible,full});
    add([platform,format,full,visible.join(', ')].join(' · '));
   }
   add(flatten(body.additional_note));
  }else if(id==='methods'){
   for(const group of body.matrix){
    parts.push({text:group.name,heading:true});
    group.rows.forEach((row,i)=>row.forEach((cell,j)=>add([body.dimensions[i].label,group.methods[j],cell.text,cell.note].join(' · '))));
    add(flatten(body.specifications[group.id]));
   }
   add(flatten(body.bundle));
  }else throw Error('Unsupported embedded object.');
  add(flatten(body.credits));
 }
 const sources=objects.sources?.record.artifact.content.data;
 if(sources)for(const x of sources)add('['+x.n+'] '+x.title+' · '+x.url);
 else add('[sources · unavailable]');
 // Keep exact CSD records and occurrence addresses, without returning
 // unrelated aggregate edges or identifiers from the parent envelope.
 const relations=d.relations.filter(x=>x.type==='cae.test.link'&&x.version===1&&x.target.kind==='artifact'&&
  kinds.has(x.target.identity.artifactId)&&A.sameIdentity(x.target.identity,{...own,kind:kinds.get(x.target.identity.artifactId),artifactId:x.target.identity.artifactId}));
 const csd=C.encode(A.make({identity:own,content:d.content,relations,coverage:Object.fromEntries(A.dimensions.map(k=>[k,null]))}));
 const selection={schema:'cae.report-selection.v1',identity:own,revision,csd,objects,gaps,filters,interaction:'static'};
 return {selection,parts};
}
async function project(port,result,format){
 const {selection,parts}=await selected(port,result);
 if(format==='json')return JSON.stringify(selection);
 const note='Static report. Archived image identified by checksum. Filters shown as results.';
 if(format==='markdown')return [note,...parts.map(x=>x.text.replaceAll('&','&amp;').replaceAll('<','&lt;').replace(/!\[/g,'\\!['))].join('\n\n');
 if(format!=='html')throw Error('Unsupported report format.');
 return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>Archived report</title><style>body{font:16px/1.55 system-ui;max-width:76ch;margin:auto;padding:1rem;overflow-wrap:anywhere;white-space:pre-wrap}h2{font-size:1.16rem}</style><main><small>'+note+'</small>'+
 parts.map(x=>x.heading?'<h2>'+escape(x.text)+'</h2>':'<p>'+escape(x.text)+'</p>').join('')+'</main></html>';
}
module.exports={project,selected};
