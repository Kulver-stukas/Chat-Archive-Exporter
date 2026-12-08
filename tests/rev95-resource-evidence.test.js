'use strict';
const assert=require('node:assert/strict'),C=require('../lib/resource-catalog.js');require('../providers/chatgpt/library-inventory.js');require('../providers/claude/ui-profile.js');
function exercise(C,I,P,assert){
 const original={id:'file:1',fileId:'1',name:'same.png',kind:'Chat file',origin:'uploaded',representation:'original',requestable:true,mime:'image/png',size:12,placements:[{chatId:'chat-1',messageId:'msg-1'}]};
 const weak={...original,name:'weak name',kind:'Metadata',origin:'unknown',representation:'metadata_only',requestable:false,mime:null,size:null,placements:[{chatId:'chat-2'}]};
 for(const rows of [[original,weak],[weak,original]]){const m=C.merge(rows);assert(m.length===1&&m[0].representation==='original'&&m[0].requestable&&m[0].origin==='uploaded'&&m[0].name==='same.png'&&m[0].kind==='Chat file'&&m[0].mime==='image/png'&&m[0].size===12&&m[0].placements.length===2,'same-ID strong evidence and all placements retained');}
 const component={id:'wiggle:chat-1:abc',name:'same.png',kind:'Conversation file',origin:'unknown',representation:'metadata_only',requestable:false,componentCount:1,size:12,components:[{path:'/mnt/user-data/uploads/same.png',mime:'image/png',size:12}],placements:[{chatId:'chat-1'}]};
 assert(C.merge([original,component]).length===2,'different identities never merged by name/size');
 assert(C.merge([original,{...weak,size:999}])[0].identityConflict,'conflicting verified metadata not silently accepted');
 const v=P.fileView(component);assert(v.media==='image'&&!v.eligible&&!v.selectable&&v.note.includes('metadata only')&&v.reason.includes('unverified'),'old component-only catalog classification, not original');
 const artifact={...component,kind:'Artifact components',componentCount:2,components:[...component.components,{path:'/mnt/user-data/style.css',mime:'text/css',size:1}]};
 assert(P.fileView(artifact).media==='file','artifact bundle not classified by a single component');
 const g='s_gallery1',f='file_00000000000000000000000000000001',f2='file_00000000000000000000000000000002',unresolved=I.fromImage({id:g,title:'Image title'}),positive=I.fromImage({id:g,file_id:f});
 assert(I.buildCatalog([],[unresolved,positive]).items.length===1,'one observed exact gallery ID maps unambiguously to one file');
 assert(I.buildCatalog([],[unresolved,positive]).items[0].file_id===f,'actual positive original identity retained');
 assert(I.buildCatalog([],[unresolved,positive]).items[0].name==='Image title','gallery metadata retained');
 assert(I.buildCatalog([],[unresolved,positive,I.fromImage({id:g,file_id:f2})]).items.length===3,'conflicting file IDs are not guessed or dropped');
 const old=I.buildCatalog([],[positive]);
 assert(I.uncertainGalleryFiles(old,[unresolved],[]).join()===f,'previous exact gallery linkage gives absence hold only');
 assert(I.uncertainGalleryFiles(old,[unresolved],[f]).length===0,'fresh positive evidence remains authoritative');
 assert(I.uncertainGalleryFiles(old,[I.fromImage({id:'s_othergallery'})],[]).length===0,'unknown unrelated gallery does not block all files');
 assert(I.uncertainGalleryFiles(old,[],[]).length===0,'absent gallery does not create a hold');
}
exercise(C,globalThis.ChatArchiveLibraryInventory,globalThis.CAEProviderUIProfiles.claude,assert);
console.log('PASS: same-ID evidence, distinct components, MIME projection, gallery identity and scoped absence holds');
