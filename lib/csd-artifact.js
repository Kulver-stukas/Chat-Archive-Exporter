/* Portable artifact CSD codec, independent of Vault layout and renderers.
 * Observation core owns typed semantics; whole record digest also covers
 * local/presentation data. Legacy CSD documents keep their own hash rules. */
(function(root){'use strict';
 const A=()=>root.CAEArtifactObservation||(typeof require==='function'?require('../contracts/artifact-observation.js'):null);
 const D=()=>root.CAEStructuredDocument||(typeof require==='function'?require('./structured-document.js'):null);
 const SCHEMA='cae.csd-artifact.v1',MAX=48*1024*1024;
 const fail=(message,code='CSD_SCHEMA')=>{throw Object.assign(Error(message),{code});};
 const copy=x=>JSON.parse(JSON.stringify(x));
 function checkObservation(observation){A().validate(observation);if(observation.identity.kind==='cae.conversation'&&observation.extensions.some(x=>x.type===A().FRAGMENT&&x.version===1)){const O=root.CAEConversationObservation||(typeof require==='function'?require('./conversation-observation.js'):null);O.validate(observation);}return observation;}
 function encode(observation){checkObservation(observation);const artifact=copy(observation);return {schema:SCHEMA,artifact,integrity:{algorithm:'cae.canonical-json-sha256.v1',recordSha256:A().digest(artifact)}};}
 function validate(record){
  if(record?.schema!==SCHEMA||Object.keys(record).length!==3||!record.artifact||record.integrity?.algorithm!=='cae.canonical-json-sha256.v1'||Object.keys(record.integrity).length!==2)fail('Unsupported artifact CSD core.');
  checkObservation(record.artifact);if(A().digest(record.artifact)!==record.integrity.recordSha256)fail('Artifact record digest mismatch.','CSD_HASH');return record;
 }
 function parse(text){if(typeof text!=='string'||text.length>MAX)fail('CSD input exceeds budget.','CSD_LIMIT');let value;try{value=JSON.parse(text);}catch{fail('Malformed CSD JSON.');}
  if(value?.schema===SCHEMA)return validate(value);
  if(value?.schema===D().SCHEMA)return D().parse(text);
  fail('Unsupported CSD core.','CSD_VERSION');
 }
 function serialize(value){if(value?.schema===D().SCHEMA)return D().serialize(value);const text=JSON.stringify(validate(value),null,2)+'\n';if(text.length>MAX)fail('CSD output exceeds budget.','CSD_LIMIT');return text;}
 function editTitle(record,title,supports){validate(record);return encode(A().editTitle(record.artifact,title,supports));}
 function project(record,options={}){validate(record);const O=root.CAEConversationObservation||(typeof require==='function'?require('./conversation-observation.js'):null);return O.project(record.artifact,options);}
 const api=Object.freeze({SCHEMA,encode,validate,parse,serialize,editTitle,project});
 root.CAECSDArtifact=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
