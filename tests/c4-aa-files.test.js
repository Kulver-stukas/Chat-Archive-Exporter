'use strict';
const assert=require('node:assert/strict'),dir=require('node:path').resolve(process.argv[2]||__dirname+'/..');
class N{
 constructor(tag){Object.assign(this,{tag,children:[],dataset:{},listeners:{},style:{},classList:{toggle(){}},value:'',checked:false,hidden:false});}
 setAttribute(k,v){this[k]=v}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes;this.value=''}
 add(node){if(!this.children.length)this.value=node.value;this.append(node)}
 addEventListener(name,fn){this.listeners[name]=fn}
 fire(k){this.listeners[k]?.()}
 click(){if(!this.disabled)this.fire('click')}
 querySelector(sel){assert.equal(sel,'button:enabled');return this.children.find(x=>x.tag==='button'&&!x.disabled)}
}
globalThis.document={createElement:tag=>new N(tag)};
globalThis.Option=class extends N{constructor(label,val){super('option');this.value=String(val);this.textContent=label}};
for(const f of ['contracts/pages.js','ui/workspace-pages.js','ui/page-views.js'])require(dir+'/'+f);
let got=[],ready=true;
const w=CAEPageViews.workspace({submitButton(){},downloadConfig:(r,f,s)=>got.push([f,s?.title])},()=>ready);
for(const size of [0,1,2,52,61,121]){
 const rows=Array.from({length:size},(_,i)=>({key:'id'+i,library:true,folders:i%2?'One':'Two',name:'item-'+i,origin:'uploaded',media:'image/png',linked:i===0,reason:i===1&&size>2?'metadata only':null}));
 w.showCatalog({rows,eligible:size,excluded:0});
 const [hint,q,filters,controls,summary,list,more]=w.catalogView.children;
 const toggle=controls.children[0].children[0],selected=w.catalogReview.selected;
 toggle.checked=true;toggle.fire('change');assert.equal(selected.size,Math.min(size,60));
 if(size>60){more.click();assert.equal(selected.size,60);assert.equal(toggle.indeterminate,true)}
 controls.children[1].click();assert.equal(selected.size,0);
 if(size>1){
  list.children[1].open=false;
  toggle.checked=true;toggle.fire('change');
  assert(!selected.has('id1')&&selected.has('id0'));
  assert.equal(list.children[1].open,false);
  assert.equal(w.catalogReview.hiddenCount(),0);
  list.children[0].open=false;list.children[0].fire('toggle');
  assert.equal(w.catalogReview.hiddenCount(),selected.size);
  assert.equal(toggle.disabled,true);
  assert.match(summary.textContent,/hidden/);
  filters.children[1].children[3].value='Linked';filters.children[1].fire('change');assert.equal(selected.size,0);assert.match(summary.textContent,/1 matches/);
  q.value='absent';q.fire('input');assert.match(summary.textContent,/0 matches/);
 }
}
const make=(scope,title,project)=>({scope,title,project,body:'<i>'+title+'</i>'});
w.showConfig({saved:'today',sections:[make('account','Account'),make('project','aaa','1'),make('project','bbb','2')]});
const [hint,tabs,picker,heading,pre,footer]=w.configView.children;
const [q,menu]=picker.children;
assert.equal(tabs.children.filter(b=>b.disabled).length,2);
assert.equal(pre.textContent,'<i>Account</i>');
w.openProject('2');assert.equal(heading.textContent,'bbb');footer.children[0].click();
q.value='missing';q.fire('input');assert(footer.children[0].disabled);assert.equal(pre.textContent,'');
q.value='aaa';q.fire('input');assert.equal(heading.textContent,'aaa');footer.children[0].click();
footer.children[1].click();ready=false;footer.children[0].click();w.clearConfig();ready=true;footer.children[1].click();
assert.deepEqual(got,[['md','bbb'],['md','aaa'],['zip',undefined]]);
console.log('PASS page state and download intents, no real browser or output bytes');
