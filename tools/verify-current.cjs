// Cold read only. No filenames, IDs, contents, or digests in the output.
'use strict'
const {opened}=require('./vault-v3-file-backend.js')
try {
 const rows=opened(process.argv[2]).enumerate()
 const verified=rows.filter(x=>x.state==='verified')
 const generations=verified.map(x=>x.generations).sort((a,b)=>a-b)
 const pending=verified.reduce((s,x)=>s+x.uncommittedPayloads,0)
 console.log(JSON.stringify({records:rows.length,verified:verified.length,generations,pending}))
 if(rows.length!==verified.length||pending)process.exitCode=1
} catch {
 console.log('ROOT_UNAVAILABLE_OR_INVALID')
 process.exitCode=2
}
