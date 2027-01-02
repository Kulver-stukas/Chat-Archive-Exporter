(function(N){
 'use strict';
 const {h,button,box,row}=N.views,root=document.querySelector('main'),panel=document.querySelector('article'),controls=document.querySelector('aside');
 const tabs=['current','chats','files','configuration','monitor'];
 const routes=['current.load','chats.list','files.catalogFiles','configuration.viewConfig','monitor.status','vault.accessProbe','preferences.read','diagnostics.inspect','trash.trashReview'];
 let painted=0,epoch=0,clients={},client,provider='chatgpt',lang='en',width=400,t,tab='chats',last=tab,token=0,menu='',search='',filter='all',issue='',scroll=0;
 const selected=new Set(),collapsed=new Set();
 function clear(){menu=search=issue='';filter='all';scroll=0;selected.clear();collapsed.clear()}
 function connect(){
  if(!clients[provider]){
   const c=N.fake(provider,++epoch);clients[provider]=c;
   c.port.subscribe(e=>{if(client===c&&e.event==='jobs.changed')setTimeout(()=>{if(client===c&&e.payload.revision>painted)render()},0)});
  }
  client=clients[provider];clear();render();
 }
 function go(next){if(tabs.includes(tab))last=tab;tab=next;clear();render()}
 function query(id,payload={}){return client.port.query(N.request(client.scope(),id,payload))}
 function settings(state){
  controls.textContent='';controls.append(h('small','eyebrow','CAE   /   UI-1   ·   RC-A'),h('h1','',t('title13')),h('p','',t('description')));
  function select(label,items,current,on){
   const field=h('label','field',t(label)),el=h('select');for(const [k,v] of items)el.add(new Option(v,k,false,current===k));
   el.onchange=()=>on(el.value);field.append(el);controls.append(field)
  }
  select('language',[['en','English'],['ru','Русский']],lang,v=>{lang=v;render()});
  select('provider',[['chatgpt','ChatGPT'],['claude','Claude']],provider,v=>{provider=v;connect()});
  select('size',[320,360,400,440].map(k=>[String(k),k+' px']),String(width),v=>{width=+v;render()});
  select('access',['write','readOnly','blocked'].map(k=>[k,t(k)]),state.access,v=>{client.setAccess(v);render()});
  controls.append(button(t('reset'),()=>{clients={};tab=last='chats';connect()},'reset'));
 }
 async function render(){
  const id=++token,focused=document.activeElement?.dataset?.key;
  const route=routes[[...tabs,'vault','settings','tools','trash'].indexOf(tab)];
  const params=tab==='current'?{conversationId:'chats0'}:tab==='configuration'?{snapshotId:'latest'}:tab==='tools'?{issueId:'demo'}:{};
  const [snapshot,page]=await Promise.all([query('session.snapshot'),tab==='monitor'?query('jobs.list'):query(route,params)]);
  if(token!==id)return;
  t=N.translate(lang,N.labels);
  if(snapshot.status!=='ok'||page.status!=='ok'){panel.textContent=t('UNAVAILABLE');return}
  const s=snapshot.data,data=page.data,w=s.access==='write';painted=s.revision;
  document.documentElement.lang=lang;root.style.setProperty('--width',width+'px');panel.className=(s.prefs.theme?'night ':'')+(s.prefs.density?'loose ':'')+(width<380?'narrow':'');
  settings(s);panel.textContent='';
  const header=h('header','line'),identity=h('div','grow');
  identity.append(h('b','',provider==='claude'?'Claude':'ChatGPT'),h('small','',t('sample')+' · '+t(s.access)));
  header.append(button(t('configuration'),()=>go('configuration'),'brand '+provider),identity);
  header.firstChild.textContent=provider==='claude'?'C':'G';
  for(const name of ['vault','settings','tools','trash'])header.append(button(t(name),()=>go(tab===name?last:name),tab===name?'glyph active':'glyph',name));
  panel.append(header);
  const nav=h('nav','line');
  if(tabs.includes(tab)){
   nav.setAttribute('role','tablist');
   tabs.forEach((name,i)=>{
    const b=button(t(name),()=>go(name),tab===name?'active':'');b.setAttribute('role','tab');b.setAttribute('aria-selected',tab===name);b.tabIndex=tab===name?0:-1;
    b.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();go(tabs[e.key==='Home'?0:e.key==='End'?4:(i+(e.key==='ArrowLeft'?4:1))%5])}};
    b.dataset.key='tab';nav.append(b)
   });
  }else nav.append(button(t('back'),()=>go(last),'glyph','back'),h('b','',t(tab)));
  panel.append(nav);
  const body=h('section','body'),bottom=h('div','line bottom'),message=h('div','notice');
  message.setAttribute('role','status');panel.append(message,body,bottom);
  const tell=key=>{panel.querySelector('.notice').textContent=t(key)};
  async function run(cmd,payload){
   const c=client,r=await c.port.execute(N.request(c.scope(),cmd,payload,'execute',s.revision));
   if(c!==client||id!==token)return;
   if(r.status==='error')return tell(r.error.code);
   if(cmd==='jobs.download')return tell('zip');
   menu='';selected.clear();await render()
  }
  const action=(cmd,a,extra)=>run(cmd,{items:a.map(x=>({id:x.id,revision:x.revision})),snapshotId:String(s.revision),...extra});
  const toggle=(k,v)=>{if(v)selected.add(k);else selected.delete(k);render()};
  const choose=k=>{menu=menu===k?'':k;render()};
  const review=k=>{go('monitor');issue=k};
  const task=s.jobs.find(j=>!['completed','cancelled'].includes(j.state));
  if(['chats','files','trash'].includes(tab)){
   const trash=tab==='trash',bar=h('div','line toolbar'),input=h('input','search');
   input.dataset.key='search';input.type='search';input.placeholder=t('search');input.setAttribute('aria-label',t('search'));input.value=search;input.oninput=()=>{search=input.value;scroll=0;render()};
   const select=h('select');for(const k of ['all','unsaved','problem','working','both','pending'])select.add(new Option(t(k),k,false,k===filter));
   select.onchange=()=>{filter=select.value;scroll=0;render()};bar.append(input,select);
   panel.insertBefore(bar,body);
   const matches=data.items.filter(x=>x.name.toLowerCase().includes(search.toLowerCase())&&(filter==='all'||filter===x.copy));
   const visible=matches.filter(x=>!collapsed.has(x.group)),picked=data.items.filter(x=>selected.has(x.id)),hidden=picked.filter(x=>!visible.includes(x)).length;
   const line=h('div','line selection');
   const multi=(a,label)=>{const count=a.filter(x=>selected.has(x.id)).length,b=box(label,!!count&&count===a.length,v=>{for(const x of a)v?selected.add(x.id):selected.delete(x.id);render()});b.indeterminate=count>0&&count<a.length;b.disabled=!a.length;return b};
   line.append(multi(visible,t('visible')),h('span','grow',t('visible')+' '+visible.length),h('b','',t('selected')+' '+picked.length),button(t('clear'),()=>{selected.clear();render()}));panel.insertBefore(line,body);
   for(const g of ['groupA','groupB']){
    const a=matches.filter(x=>x.group===g);if(!a.length)continue;
    const group=h('div','line group');group.append(multi(a,t(g)),button((collapsed.has(g)?'▸ ':'▾ ')+t(g),()=>{collapsed.has(g)?collapsed.delete(g):collapsed.add(g);render()},'grow'),h('small','',String(a.length)));body.append(group);
    if(!collapsed.has(g))for(const x of a)body.append(row(x,{t,menu,toggle,choose,select:selected,action,review,trash,blocked:s.access==='blocked'}));
   }
   if(!matches.length)body.append(h('p','',t('emptyList')));
   if(hidden)bottom.append(button(t('reveal')+' · '+hidden,()=>{search='';filter='all';collapsed.clear();render()},'primary'));
   else{
    if(tab==='chats')bottom.append(button(t('download')+' .zip',()=>action('jobs.download',picked,{format:'md',content:'all',destination:'download'}),'outline'));
    bottom.append(button(t(trash?'restore':task?'queue':'save')+' · '+picked.length,()=>action(trash?'trash.trashRestore':tab==='files'?'files.catalogFetch':'chats.selected',picked),'primary'));
    for(const b of bottom.children)b.disabled=!picked.length||(!w&&b.className==='primary')
   }
  }else if(tab==='current'||tab==='configuration'){
   for(const pair of data.sections||[['current',data.items[0]],['answer',data.items[1]]]){
    const el=h('details');el.open=true;el.append(h('summary','',t(pair[0])),h('p','',t(pair[1])));body.append(el)
   }
   if(data.path){
    const r=data.path;
    bottom.append(button(t('download')+' .md',()=>action('jobs.download',[r],{format:'md',content:'all',destination:'download'}),'outline'),button(t('save'),()=>run('current.save',{conversationId:r.id,revision:r.revision,branchId:'active'}),'primary'));bottom.lastChild.disabled=!w||r.trash;
   }
  }else if(tab==='monitor'){
   for(const x of s.issue.filter(x=>!issue||x.id===issue)){
    const card=h('div','card');card.append(h('b','problem',x.name),h('p','',t('issue')),button(t('retry'),()=>action(x.type==='files'?'files.catalogFetch':'chats.selected',[x]),'outline'));body.append(card)
   }
   const batch=h('section','card');body.append(batch);N.mountBatch(batch,client,lang,'sample');
   for(const j of data.jobs.slice().reverse())body.append(h('p','',j.jobId+' · '+t(j.state)+' · '+j.done+'/'+j.total));
  }else if(tab==='settings'){
   for(const name of ['density','theme']){const label=h('label','line card',t(name));label.append(box(t(name),data[name],v=>run('preferences.update',{changes:{[name]:v}})));body.append(label)}
  }else if(tab==='vault'){
   body.append(h('p','','Working Vault · '+t(data.access)),h('p','','Readable Vault · '+t('demoOnly')),button(t('monitor')+' ›',()=>go('monitor'),'outline'));
  }else body.append(h('p','',t('report')),h('p','',t('help')),h('p','',t('queue')+' · '+data.count));
  if(task){
   const area=h('div','task line'),progress=h('progress');progress.max=task.total;progress.value=task.done;progress.setAttribute('aria-label',t(task.state));
   const info=button(t(task.state)+' '+task.done+'/'+task.total,()=>go('monitor'),'grow');info.append(progress);
   const control=k=>run('jobs.'+k,{jobId:task.jobId});
   if(menu==='stop')area.append(h('b','grow',t('confirm')),button(t('no'),()=>choose('stop')),button(t('stop'),()=>control('cancel')));
   else area.append(info,button(t(task.state==='paused'?'resume':'pause'),()=>control(task.state==='paused'?'resume':'pause')),button(t('stop'),()=>choose('stop')));
   panel.append(area)
  }
  panel.append(h('footer','line','UI-1   /   '+t('sample')+'   ·   '+t('demoOnly')));
  body.scrollTop=scroll;body.onscroll=()=>{if(body.isConnected)scroll=body.scrollTop};
  if(focused)panel.querySelector(focused==='tab'?'[aria-selected=true]':'[data-key=search]')?.focus({preventScroll:true});
 }
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu)chooseOutside()});
 function chooseOutside(){menu='';render()}
 document.addEventListener('click',e=>{if(menu&&!e.target.closest('button,.inline,.task,input,select'))chooseOutside()});
 setInterval(()=>{client.tick()},1300);
 connect();
})(globalThis.CAEUI1);
