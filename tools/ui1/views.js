(function(N){
 'use strict';
 const icons={
  vault:'M4 3h13l4 4v14H3V3h1M8 3v6h8V3M7 21v-8h10v8',
  settings:'M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  tools:'M13 7a6 6 0 0 1 7-5l-4 5 2 2 4-3a6 6 0 0 1-8 7l-9 9-3-3 10-10z',
  trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7M14 10v7',
  both:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M5 12Q12 3 19 12Q12 21 5 12M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  working:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7',
  problem:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3l-1 2M12 17v.1',
  pending:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  blocked:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  include:'M2 12Q12-2 22 12Q12 26 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  capture:'M2 12Q12-2 22 12Q12 26 2 12M3 3l18 18',
  neither:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M5 19 19 5',
  project:'M6 4v16M16 4v16',back:'M15 5l-7 7 7 7',more:'M12 5v.4M12 12v.4M12 19v.4'
 };
 const h=(tag,cl='',text='')=>{const el=document.createElement(tag);el.className=cl;el.textContent=text;return el};
 function icon(id){
  const el=document.createElementNS('http://www.w3.org/2000/svg','svg'),p=document.createElementNS(el.namespaceURI,'path');
  el.setAttribute('viewBox','0 0 24 24');el.setAttribute('aria-hidden','true');p.setAttribute('d',icons[id]||'');el.append(p);return el
 }
 function button(text,fn,cl='',glyph){
  const b=h('button',cl,glyph?'':text);b.type='button';b.onclick=fn;
  if(glyph){b.append(icon(glyph));b.title=text;b.setAttribute('aria-label',text)}return b;
 }
 function box(title,on,fn){const b=h('input');b.type='checkbox';b.checked=on;b.setAttribute('aria-label',title);b.onchange=()=>fn(b.checked);return b}
 const rules=['include','capture','neither','project'];
 function row(x,vm){
  const {t,select,menu,choose,action,trash}=vm,el=h('div','entry'),r=h('div','row'),rule=t(rules[x.rule]);
  const status=vm.blocked?'blocked':x.copy;
  const tip=[t('copies'),t(status),rule].join(' · ');
  const title=button(x.name,()=>choose(x.id),'name');title.title=x.name+' · '+tip;
  const mark=h('span','mark '+status);mark.title=tip;mark.setAttribute('role','img');mark.setAttribute('aria-label',tip);mark.append(icon(status));
  r.append(box(x.name,select.has(x.id),v=>vm.toggle(x.id,v)),title);
  if(!trash)r.append(button(t('policy')+' · '+rule,()=>choose('p'+x.id),'glyph',rules[x.rule]));
  r.append(mark,button(t('more'),()=>choose(x.id),'glyph','more'));el.append(r);
  if(menu===x.id||menu==='p'+x.id){
   const m=h('div','inline');m.append(h('small','',tip));
   if(menu==='p'+x.id)rules.forEach((k,i)=>m.append(button((i===x.rule?'✓ ':'')+t(k),()=>action('policy.setCapture',[x],{capture:i<2,projection:i===0||i===3}))));
   else{
    if(!trash&&x.copy==='problem')m.append(button(t('review')+' ›',()=>vm.review(x.id)));
    m.append(button(t(trash?'restore':'remove'),()=>action(trash?'trash.trashRestore':'trash.trashMove',[x])));
   }
   el.append(m);
  }
  return el;
 }
 N.views={h,button,box,row};
})(globalThis.CAEUI1);
