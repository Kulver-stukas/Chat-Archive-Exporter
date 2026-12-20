'use strict';
const fs=require('node:fs'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'cae-test-'));
process.on('exit',()=>fs.rmSync(dir,{recursive:true,force:true}));
module.exports=name=>path.join(dir,name);
