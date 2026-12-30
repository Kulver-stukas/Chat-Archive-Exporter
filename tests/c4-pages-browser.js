// Run on the three installed surfaces without a provider, directory or network.
(()=> {
 const check=(ok,msg)=>{if(!ok)throw Error('C4 '+msg);};
 const C=CAEPageContract,P=CAEPageController,V=CAEPageViews;
 check(C.owner('trashMove')==='trashSection'&&P.policy(),'policy and section ownership');
 const model=V.workspace({submitButton:()=>document.createElement('button'),downloadConfig(){}},()=>false);
 const area=document.createElement('div');
 const actions=C.sections.librarySection.map(name=>{
  const b=document.createElement('button');b.dataset.workingVault=name;return b;
 });
 model.mount('librarySection',area,actions,document.createElement('select'));
 model.showCatalog({rows:[{name:'test',project:'project',key:'a'}],eligible:1,excluded:0});
 const file=area.querySelector('[data-catalog-choice]');file.checked=true;file.dispatchEvent(new Event('change'));
 check(model.catalogReview.selected.has('a'),'checked file');
 const search=area.querySelector('input[type=search]');search.value='absent';search.dispatchEvent(new Event('input'));
 check(!model.catalogReview.selected.size,'filter clears selection');
 model.showConfig({sections:[{title:'text',body:'<b>sample</b>'}]});
 check(model.configView.querySelector('pre').textContent==='<b>sample</b>'&&!model.configView.querySelector('b'),'plain text');
 model.showConfig({saved:'now',sections:[{scope:'account',title:'Account',body:'A'},{scope:'project',project:'p',title:'Project',body:'P'}]});
 model.openProject('p');
 check(model.configView.querySelector('pre').textContent==='P','project selection');
 check(model.configView.querySelectorAll('.configuration-tabs button:disabled').length===2,'absent sections');
 model.showLocal({token:'review',rows:[{key:'item',name:'item',kind:'chat',trashed:true}]});
 const item=model.localList.querySelector('[data-local-choice=restore]');item.checked=true;item.dispatchEvent(new Event('change'));
 check(model.selection.selected.has('item'),'local restore selection');
 return true;
})
