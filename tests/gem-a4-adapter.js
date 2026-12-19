'use strict';
// Local test adapter for paired responsive observations. A conflict is
// terminal for this dataset, not a reason to prefer the visible copy.
const A=require('../contracts/artifact-observation');
function methods(copies){
 if(!Array.isArray(copies)||!copies.length||copies.length>2)throw Error('Missing or excessive layout copies');
 const first=copies[0];
 for(const x of copies){
  if(x?.id!=='methods'||x.matrix?.length!==3||new Set(x.matrix.map(g=>g.id)).size!==3||
     x.matrix.some(g=>!x.specifications[g.id]||g.rows.length!==5||g.rows.some(r=>r.length!==3||r.some(c=>!c.note))))
   throw Error('Incomplete layout evidence');
  if(A.digest(x)!==A.digest(first))throw Error('Conflicting responsive copies');
 }
 return structuredClone(first);
}
module.exports={methods};
