// Run on the three installed surfaces without a provider, directory or network.
(()=> {
 const check=(ok,msg)=>{if(!ok)throw Error('C4 '+msg);};
 const C=CAEPageContract,P=CAEPageController,V=CAEPageViews;
 check(C.owner('trashMove')==='trashSection'&&P.policy(),'policy and section ownership');
 const model=V.workspace({submitButton:()=>document.createElement('button'),downloadConfig(){}},()=>false);
 const area=document.createElement('div');
 // Checkbox activation emits its native change event on a connected control.
 area.hidden=true;document.body.append(area);
 try{
 const actions=C.sections.librarySection.map(name=>{
  const b=document.createElement('button');b.dataset.workingVault=name;return b;
 });
 model.mount('librarySection',area,actions,document.createElement('select'));
 model.showCatalog({rows:[{name:'test',project:'project',key:'a'}],eligible:1,excluded:0});
 const file=area.querySelector('[data-catalog-choice]');file.checked=true;file.dispatchEvent(new Event('change'));
 check(model.catalogReview.selected.has('a'),'checked file');
 const search=area.querySelector('input[type=search]');search.value='absent';search.dispatchEvent(new Event('input'));
 check(!model.catalogReview.selected.size,'filter clears selection');
 model.showCatalog({rows:Array.from({length:61},(_,i)=>({key:'f'+i,name:'sample '+i,folders:i%2?'B':'A',library:true})),eligible:61,excluded:0});
 const list=area.querySelector('.group-list'),all=area.querySelector('.selection-row input');
 check(list.children.length===2&&list.querySelectorAll('input').length===60,'first file page');
 list.children[1].open=false;all.click();
 const picked=model.catalogReview.selected;
 check(picked.size===30&&picked.has('f0')&&!picked.has('f1')&&!list.children[1].open,'exclude collapsed group');
 list.nextElementSibling.click();
 check(!list.children[1].open&&list.querySelectorAll('input').length===61&&picked.size===30,'load without selection growth');
 list.children[0].open=false;
 check(model.catalogReview.hiddenCount()===30,'previous selections hidden');
 area.querySelector('.selection-row button').click();
 check(!picked.size,'clear collapsed selections');
 model.showConfig({sections:[{title:'text',body:'<b>sample</b>'}]});
 check(model.configView.querySelector('pre').textContent==='<b>sample</b>'&&!model.configView.querySelector('b'),'plain text');
 model.showConfig({saved:'now',sections:[{scope:'account',title:'Account',body:'A'},{scope:'project',project:'p',title:'Project',body:'P'}]});
 model.openProject('p');
 check(model.configView.querySelector('pre').textContent==='P','project selection');
 check(model.configView.querySelectorAll('.configuration-tabs button:disabled').length===2,'absent sections');
 model.showLocal({token:'review',rows:[{key:'item',name:'item',kind:'chat',trashed:true}]});
 const item=model.localList.querySelector('[data-local-choice=restore]');item.checked=true;item.dispatchEvent(new Event('change'));
 check(model.selection.selected.has('item'),'local restore selection');
 const probe=document.createElement('div');area.append(probe);
 let observed='';
 const sample={id:'sample',title:'T',checks:{detail:'unchecked',bits:'1001'}};
 CAEUITree.render(probe,{groups:[{id:'g',name:'Group',items:[sample]}],selected:new Set(),collapsed:new Set(),onVerify:id=>{observed=id;}});
 const btn=probe.querySelector('button[data-focus-key="verify:sample"]');
 check(btn&&btn.type==='button','revision action');
 btn.click();check(observed==='sample','revision callback');
 check(JSON.parse(probe.querySelector('.chat-row').dataset.revisionCheck).bits==='1001','one projection');
 return true;
 }finally{area.remove();}
})
