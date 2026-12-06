/* Provider-independent monitoring vocabulary. A hint is never proof of a
 * lifecycle transition; only a scope-verified API observation can be evidence.
 * No DOM, transport, storage, content, or provider URLs in this contract. */
(function(root){'use strict';
 const SCHEMA='cae.background-event.v1';
 const entities=Object.freeze(['workspace','conversation','resource','document','project']);
 const actions=Object.freeze(['activity','discovered','created','updated','moved','archived','unarchived','deleted','restored','missing','invalidated']);
 const opaque=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\x00-\x1f\x7f]/.test(x);
 function event(input){
  if(!input||!entities.includes(input.entity)||!actions.includes(input.action)||!['hint','observed'].includes(input.evidence)||!opaque(input.id)||!Number.isFinite(input.at)||input.at<0)throw Error('Invalid background event.');
  if(input.evidence==='observed'&&['deleted','restored'].includes(input.action)&&!['provider_lifecycle','provider_event'].includes(input.proof))throw Error('Explicit lifecycle evidence required.');
  const result={schema:SCHEMA,entity:input.entity,action:input.action,evidence:input.evidence,id:input.id,at:input.at};
  if(input.evidence==='observed'&&['provider_inventory','provider_detail','provider_lifecycle','provider_event'].includes(input.proof))result.proof=input.proof;
  if(['report','artifact','canvas','writing_block','file','image','source'].includes(input.kind))result.kind=input.kind;
  if(input.parentId!=null){if(!opaque(input.parentId))throw Error('Invalid event parent.');result.parentId=input.parentId;}
  if(input.revision!=null){if(!opaque(input.revision))throw Error('Invalid event revision.');result.revision=input.revision;}
  if(input.projectId!=null){if(input.projectId!==''&&!opaque(input.projectId))throw Error('Invalid event project.');result.projectId=input.projectId;}
  if(typeof input.streaming==='boolean')result.streaming=input.streaming;
  if(typeof input.initial==='boolean')result.initial=input.initial;
  if(opaque(input.signature))result.signature=input.signature.slice(0,200);
  if(['route','sidebar','visible','heartbeat','inventory','detail','request_started','request_completed','request_failed'].includes(input.reason))result.reason=input.reason;
  return Object.freeze(result);
 }
 function identity(providerId,accountId){return root.ChatArchiveProviderContracts.identityKey({providerId,accountId});}
 // Inventory absence, even from a complete list, is only a request for more
 // evidence. An actual deletion/restoration requires separate verified proof.
 function changes(previous,current,now){
  const result=[],seen=new Set();
  for(const item of current){if(!opaque(item?.id)||seen.has(item.id))throw Error('Invalid inventory identity.');seen.add(item.id);const prior=previous.get(item.id);const emit=action=>result.push(event({entity:'conversation',action,id:item.id,at:now,evidence:'observed',proof:'provider_inventory',reason:'inventory'}));
   if(!prior){emit('discovered');continue;}
   if(item.updated!=null&&item.updated!==prior.updated&&(!Number.isFinite(Date.parse(item.updated))||Date.parse(item.updated)!==Date.parse(prior.updated))||item.title!==prior.title)emit('updated');
   if(item.projectMembershipKnown===true&&prior.projectMembershipKnown===true&&item.projectId!==prior.projectId)emit('moved');
   if(typeof item.archived==='boolean'&&typeof prior.archived==='boolean'&&item.archived!==prior.archived)emit(item.archived?'archived':'unarchived');
  }
  return result;
 }
 const api=Object.freeze({SCHEMA,entities,actions,event,identity,changes});root.CAEBackgroundContract=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
