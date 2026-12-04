'use strict';
const assert=require('node:assert/strict');
const N=require('../lib/normalize.js'),E=require('../lib/export-selection.js');
const marker='\uE200image_group\uE202{"query":["unresolved search"]}\uE201';
const url='https://cdn.example.org/display.jpg', thumb='https://cdn.example.org/thumb.jpg', original='https://images.example.org/original.jpg', page='https://example.org/article';
const group={type:'image_group',matched_text:marker,images:[{alt:'First [photo]',image_result:{content_url:url,thumbnail_url:thumb,original_content_url:original,source_page_url:page}},{image_result:{title:'Second',content_url:'https://cdn.example.org/two.png'}},{alt:'Unavailable',image_result:{content_url:'https://cdn.example.org/private.jpg?X-Amz-Signature=secret-value',thumbnail_url:'blob:https://chatgpt.com/uuid',original_content_url:'https://user:pass@example.org/x',source_url:'https://example.org/missing'},safe_urls:['https://example.org/reference','javascript:alert(1)']}],safe_urls:['https://example.org/group']};
function probe(content,refs=[]){
 const raw={id:'12345678-1234-1234-1234-123456789abc',title:'External media',current_node:'answer',mapping:{
 prompt:{id:'prompt',parent:null,children:['answer'],message:{author:{role:'user'},content:{content_type:'text',parts:['Question']},metadata:{attachments:[{id:'file_upload',name:'input.txt',mime_type:'text/plain',size:3}]}}},
 answer:{id:'answer',parent:'prompt',children:[],message:{author:{role:'assistant'},channel:'final',content:{content_type:'text',parts:[content]},metadata:{content_references:refs}}}}};
 const chat=N.normalizeChat(raw),answer=chat.messages.find(m=>m.id==='answer');
 const options={exportedAt:'2026-11-25T00:00:00Z',timeZone:'UTC'};
 const full=N.renderMarkdown(chat,options),selected=N.renderMarkdown(chat,{...options,exportSelection:{...E.DEFAULTS,completeConversation:false,conversationId:chat.id,branchNode:'answer',messageIds:['answer']}});
 return {chat,answer,full,selected,options};
}
const {chat,answer,full,selected,options}=probe('Before\n'+marker+'\nAfter',[group]);
assert.equal(answer.externalMedia.length,1);const media=answer.externalMedia[0];
assert.equal(media.status,'partial');assert.deepEqual(media.items.map(x=>x.status),['resolved','resolved','unresolved']);
assert.equal(media.items[0].displayImageUrl,url);assert.equal(media.items[0].originalImageUrl,original);assert.equal(media.items[0].sourcePageUrl,page);assert.equal(media.items[2].displayImageUrl,'');assert.equal(media.items[2].thumbnailUrl,'');
for(const text of [full,selected]){for(const value of [url,thumb,original,page,'External illustration unavailable: Unavailable','Unclassified media reference','https://example.org/group'])assert(text.includes(value),value);assert(text.indexOf(url)<text.indexOf('two.png')&&text.indexOf('two.png')<text.indexOf('External illustration unavailable'));assert(!text.includes('secret-value')&&!text.includes('user:pass')&&!text.includes('blob:')&&!text.includes('javascript:'));assert(!text.includes(marker));assert(text.includes('External illustration groups incomplete'));}
assert.equal(E.attachments(chat,E.DEFAULTS).length,1);assert(!N.renderMarkdown(chat,{...options,exportSelection:{...E.DEFAULTS,questions:false,answers:false,thinking:false}}).includes(url));
assert.equal(probe(marker).answer.externalMedia[0].status,'unresolved');
const ambiguous=probe(marker+'\n'+marker,[group]);assert.deepEqual(ambiguous.answer.externalMedia.map(x=>x.status),['unresolved','unresolved']);assert(!ambiguous.answer.content.includes(url));
const located=probe(marker+'\n'+marker,[{...group,start_idx:0,end_idx:marker.length}]);assert.deepEqual(located.answer.externalMedia.map(x=>x.status),['partial','unresolved']);
const code=probe('```text\n'+marker+'\n```\n`'+marker+'`',[group]);assert.equal(code.answer.externalMedia,undefined);assert(code.answer.content.includes(marker));assert(!code.answer.content.includes(url));
const linked='[![Photo](https://example.org/old.jpg)](https://example.org/old)';assert.equal(probe(linked).answer.content,linked);
const fallback=probe(marker,[{type:'image_group',matched_text:marker,safe_urls:['https://example.org/unknown']}]);assert.equal(fallback.answer.externalMedia[0].status,'unresolved');assert(fallback.answer.content.includes('Unclassified media reference'));assert(!fallback.answer.content.includes('!['));
console.log('PASS: ordered external media, provenance, partial/ambiguous groups, code, URL filtering, full and selected Markdown, attachment isolation');
