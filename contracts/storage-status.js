/* Common Storage & Writer status presentation contract. Stable keys are not
 * localized strings. Only this catalog owns list labels and explanations. */
(function(root){'use strict';
 const entries={
  current:['dialogue current','success','Current archived dialogue revision; local file verified in the last bounded sample. Resource coverage is separate. Not a full Vault audit.'],
  contract_pending:['Update pending','warning','Saved copy retained. Refresh required under the current provider capture contract.'],
  contract_current:['Up to date','success','Current observed dialogue revision captured under the current provider contract. Local integrity is checked separately.'],
  saved:['saved','success','Indexed local copy. Provider currency is not established; check local integrity separately.'],
  local_edit:['local edit','warning','Local file differs from indexed bytes.'],
  file_missing:['file missing','danger','Indexed file is absent.'],
  partial_update:['partial update','warning','Dialogue capture is incomplete or its completeness is not independently established.'],
  dialogue_unverified:['dialogue unverified','neutral','Listed revision matches verified local bytes; dialogue completeness is not established.'],
  update_available:['update available','warning','Saved revision differs from the last conversation list.'],
  unchecked:['indexed · unchecked','neutral','Indexed file has not been verified in this bounded sample.'],
  header_unreadable:['header unreadable','warning','Indexed bytes match, but the archive header cannot be parsed. Review the local archive.'],
  check_failed:['integrity check failed','warning','A local integrity check failed; no positive verification is claimed.'],
  checking:['checking…','neutral','Checking local file integrity.'],
  restored:['restored locally','success','Protected local restore. Exact saved Markdown can be downloaded if local bytes verify. Move to Trash only by explicit confirmation.'],
  unavailable:['N/A','neutral','No verified archive evidence.'],
  not_saved:['not saved','neutral','No local archived copy.'],
  size_mismatch:['size mismatch','warning','Local size differs from index.'],
  hash_mismatch:['hash mismatch','warning','Local checksum differs from index.'],
  not_indexed:['not indexed','neutral','Local copy is not indexed.'],
  pending:['pending','neutral','Archive operation is pending.'],
  conflict:['conflict','warning','Resource identity or archive evidence conflicts.'],
  failed:['failed','danger','Archive operation failed.'],
  source_saved:['saved source','success','Verified original in Project Sources Vault export.'],
  source_unverified:['source unverified','neutral','Source copy has not been verified.'],
  source:['source','neutral','Project Source reference.']
 };
 const catalog=Object.freeze(Object.fromEntries(Object.entries(entries).map(([key,[label,tone,description]])=>[key,Object.freeze({key,label,tone,description})])));
 const get=key=>Object.hasOwn(catalog,key)?catalog[key]:null;
 function chatKey(p,restored=false){
  if(p.requiredCaptureContract&&p.indexed){
   if(p.integrity==='modified')return 'local_edit';if(p.integrity==='missing')return 'file_missing';if(p.integrity==='evidence_mismatch')return 'conflict';if(['header_unreadable','check_failed'].includes(p.integrity))return p.integrity;if(restored)return 'restored';
   if(p.currency==='outdated')return 'update_available';
   if(p.captureContractRevision!==p.requiredCaptureContract)return 'contract_pending';
   if(p.captureCoverage?.conversation===false)return 'partial_update';
   if(p.currency==='current')return 'contract_current';
   return 'saved';
  }
  const integrity={modified:'local_edit',missing:'file_missing',evidence_mismatch:'conflict',header_unreadable:'header_unreadable',check_failed:'check_failed',unverified:'unchecked',checking:'checking'};
  if(Object.hasOwn(integrity,p.integrity))return integrity[p.integrity];
  if(restored)return 'restored';
  if(p.currency==='current'&&p.integrity!=='verified')return 'unchecked';
  if(p.integrity==='verified'&&p.currency!=='outdated'&&(p.captureCoverage?.conversation===false||p.captureComplete===false&&p.captureCoverage?.conversation!==true))return 'partial_update';
  if(p.currency==='current'&&p.captureCoverage?.conversation!==true)return 'dialogue_unverified';
  return ({current:'current',outdated:'update_available',saved:'saved',missing:'not_saved'})[p.currency]||(p.unavailable?'unavailable':null);
 }
 function coverageNote(p){
  if(['header_unreadable','check_failed','evidence_mismatch'].includes(p.integrity))return get(p.integrity==='evidence_mismatch'?'conflict':p.integrity).description;
  if(p.requiredCaptureContract&&p.indexed&&p.integrity!=='verified')return 'Local integrity not yet verified';
  if(p.integrity!=='verified')return '';
  if(p.captureCoverage?.conversation!==true)return [p.captureCoverage?.conversation===false?'Dialogue capture incomplete':'Dialogue completeness not established',p.integritySource==='cached'&&Number.isFinite(p.integrityCheckedAt)?'Last local verification: '+new Date(p.integrityCheckedAt).toLocaleString():null].filter(Boolean).join(' · ');
  const c=p.captureCoverage,notes=[c.graph===false?'Graph incomplete':c.graph===true?'Graph coverage established':'Graph coverage unknown'];
  if(c.references===false)notes.push('Resource references incomplete');else if(c.references!==true)notes.push('Resource references unknown');
  if(c.inventory===false)notes.push('Resource inventory incomplete');else if(c.inventory!==true)notes.push('Resource inventory unknown');
  if(c.resources===false||c.originals===false)notes.push('Resources not fully archived');else if(c.originals!==true)notes.push('Originals unverified');
  if(c.metadata===false)notes.push('Metadata incomplete');else if(c.metadata!==true)notes.push('Metadata coverage unknown');
  if(p.captureComplete===false&&![c.references,c.inventory,c.resources,c.originals,c.metadata].includes(false))notes.push('Additional capture coverage incomplete');
  if(p.integritySource==='cached'&&Number.isFinite(p.integrityCheckedAt))notes.unshift('Last local verification: '+new Date(p.integrityCheckedAt).toLocaleString());
  return notes.join(' · ');
 }
 function fileKey({local,eligible,conflict=false,failed=false,sourceVerified=false,sourceUnverified=false,source=false,unavailable=false}={}){
  if(conflict)return 'conflict';
  const localKeys={missing:'file_missing',size_mismatch:'size_mismatch',hash_mismatch:'hash_mismatch',unknown:'unavailable',unverified:'unchecked',not_indexed:'not_indexed',pending:'pending',checking:'checking'};
  if(Object.hasOwn(localKeys,local))return localKeys[local];
  if(sourceVerified)return sourceUnverified?'source_unverified':'source_saved';
  if(local==='present'||local==='indexed')return 'saved';
  if(failed)return 'failed';
  if(eligible)return 'not_saved';
  return source?'source':unavailable?'unavailable':null;
 }
 const api=Object.freeze({catalog,get,chatKey,coverageNote,fileKey});root.CAEStorageStatus=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
