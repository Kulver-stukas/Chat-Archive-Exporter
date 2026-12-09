#!/usr/bin/env node
'use strict';
// Standalone, read-only reference consumer. No browser, Vault or provider code.
const fs=require('node:fs'),D=require('../lib/structured-document'),C=require('../lib/csd-core');
try{
 const [command,file,anchor]=process.argv.slice(2);
 if(!file||!['validate','resolve','markdown','html','json'].includes(command))throw Error('Usage: node tools/csd-reader.js validate|resolve|markdown|html|json FILE [ANCHOR]');
 if(fs.statSync(file).size>D.MAX_JSON)throw Error('Input exceeds 48 MiB.');
 const doc=D.parse(fs.readFileSync(file,'utf8'));
 if(command==='validate'){console.log(JSON.stringify({valid:true,schema:doc.schema,semanticVersion:doc.semanticVersion??1,identity:doc.identity,revision:doc.revision??null,coverage:doc.capture??doc.completeness,messages:doc.messages.length,sections:doc.sections.length},null,2));}
 else if(command==='resolve'){if(!anchor)throw Error('Supply an address.');const item=D.resolve(doc,anchor);if(!item)throw Error('Address not found.');console.log(JSON.stringify(item,null,2));}
 else process.stdout.write(C.renderPortable(doc,command).text);
}catch(e){console.error((e.code?e.code+': ':'')+e.message);process.exitCode=1;}
