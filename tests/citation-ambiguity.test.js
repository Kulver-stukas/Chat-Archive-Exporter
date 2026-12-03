'use strict';
const assert=require('node:assert/strict');
const N=require('../lib/normalize.js'),E=require('../lib/export-selection.js');
const marker=ids=>'\uE200cite\uE202'+ids.join('\uE202')+'\uE201';
const A={ref_id:'A',title:'First',url:'https://example.org/a'},B={title:'Second',url:'https://example.org/b'};
const linkA='[First](<https://example.org/a>)',linkB='[Second](<https://example.org/b>)';
function probe(ids,items){
  const text=marker(ids),content='| Source | Evidence |\n|---|---|\n| test | '+text+' |';
  const meta={content_references:[{type:'grouped_webpages',matched_text:text,items}]};
  const raw={id:'citation-fixture',title:'Citation fixture',current_node:'answer',mapping:{
    answer:{id:'answer',parent:null,children:[],message:{author:{role:'assistant'},channel:'final',
      content:{content_type:'text',parts:[content]},metadata:meta,create_time:1760000000}}
  }};
  const chat=N.normalizeChat(raw);
  assert.equal(chat.messages.length,1);
  const body=chat.messages[0].content;
  const full=N.renderMarkdown(chat,{exportedAt:'2026-11-25T00:00:00Z'});
  const selected=N.renderMarkdown(chat,{exportedAt:'2026-11-25T00:00:00Z',exportSelection:{...E.DEFAULTS,
    completeConversation:false,conversationId:chat.id,branchNode:'answer',messageIds:['answer']}});
  for(const md of [full,selected]){
    assert(md.includes(body),'normalized table cell survives both render paths');
    for(const w of chat.warnings)assert(md.includes(w),'visible export warning '+w);
  }
  return {body,warnings:chat.warnings};
}
const first=probe(['A'],[A,{...B,ref_id:'A'}]),second=probe(['A'],[{...B,ref_id:'A'},A]);
assert.equal(first.body,second.body,'conflicting item order cannot select a destination');
for(const r of [first,second]){
  assert(r.body.includes('Ambiguous citation: A'));
  assert(r.body.includes('Unattributed sources: '+linkA+'; '+linkB));
  assert(r.body.includes(marker(['A'])));
  assert(r.warnings.some(w=>w.includes('Ambiguous web citation IDs: A')));
}
const repeated=probe(['A'],[A,{...A}]);
assert(repeated.body.includes('('+linkA+')'));
assert.equal(repeated.warnings.length,0);
const mixed=probe(['A','B'],[A,B]);
assert(mixed.body.includes(linkA+'; Unattributed sources: '+linkB));
assert(mixed.body.includes(marker(['B'])));
assert(mixed.warnings.some(w=>w.includes('Unresolved web citation IDs: B')));
const bound=probe(['A','B'],[A,{...B,ref_id:'B'}]);
assert(bound.body.includes('('+linkA+'; '+linkB+')'));
assert.equal(bound.warnings.length,0);
const positional=probe(['A','B'],[{...A,ref_id:undefined},B]);
assert(positional.body.includes('('+linkA+'; '+linkB+')'));
assert.equal(positional.warnings.length,0);
const same=probe(['A','B'],[A,{...B,ref_id:'B'},B]);
assert.equal(same.body,bound.body);
assert.equal(same.warnings.length,0);
console.log('PASS: citation ambiguity, unbound URLs, duplicates, positional order, full and selected Markdown');
