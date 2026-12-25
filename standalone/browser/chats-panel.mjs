import {decide} from '../contracts/archive-policy.mjs'
const $=id=>document.getElementById(id)
const show=(id,value)=>{$(id).textContent=value}
const labels={access:'Background access unavailable. Reopen Current and reconnect.',idle:'Idle',listing:'Reading inventory',saving:'Processing queue',queued:'Queued',
 session:'Waiting for a signed-in provider tab',folder:'Reconnect the original folder',incomplete:'Incomplete inventory · retry scheduled',
 partial:'Some chats deferred',busy:'Vault busy · retry scheduled',pending:'Resume the pending save in Current',
 cooldown:'Provider cooldown',attention:'Check the provider session and folder · retry scheduled'}
function button(label,action){
 const b=document.createElement('button')
 b.type='button';b.textContent=label;b.onclick=action
 return b
}
export function showChats({rpc,report,context,folder,downloadFile}){
 let closed=false,draft,list,vault,state,limit=100,busy=false,serial=0
 const root=$('archive')
 $('mode').value='except';$('history').value='all'
 show('coverage','Loading chats…')
 root.hidden=false
 show('destination',(context.provider==='claude'?'Claude':'ChatGPT')+' · '+folder.name)
 $('filter').value='all';$('search').value='';$('policy').open=true
 $('catalog').replaceChildren()
 for(const id of ['result','preview','total','cutoff','progress','health'])show(id,'')
 for(const id of ['toggle','scan','more'])$(id).hidden=true
 function monitor(v){
   state=v
   const p=v.progress
   show('health',v.mode==='off'?'Off · no automatic saves':v.mode==='paused'?'Paused':
    'On · '+(labels[v.monitor.state]||'Waiting')+' · '+v.queued+' queued')
   show('progress',v.lastScan?'Scan '+v.cycle+' · '+p.completed+' saved · '+p.unchanged+' unchanged · '+p.stable+' stable · '+p.deferred+' deferred':'')
   $('toggle').hidden=v.mode==='off'
   show('toggle',v.mode==='paused'?'Resume':'Pause')
   $('scan').hidden=v.mode!=='running'||!folder.writable
   $('toggle').disabled=!folder.writable&&v.mode!=='running'
 }
 async function run(fn){
   if(busy||closed)return
   busy=true;serial++
   show('notice','');show('result','Working…')
   $('rules').disabled=true
   try{await fn();if(!closed&&$('result').textContent==='Working…')show('result','')}
   catch(e){if(!closed){show('result','');report(e)}}
   finally{busy=false;if(!closed)$('rules').disabled=!list?.complete}
 }
 async function load(){
   const v=await rpc('chats.list')
   if(closed)return
   monitor(v);draft=structuredClone(v.policy);list=v.list;vault=null
   $('filter').value='all'
   $('mode').value=draft.mode
   $('history').value=draft.from===null?'all':'now'
   show('coverage',!list.complete?'Incomplete inventory. Apply disabled.':list.limited?
    'Claude · active chats and owned active projects'+(list.archived?', archived chats.':'. Archived chats unverified.')+' Shared and archived projects may be missing.':'ChatGPT · main, archived and project chats.')
   draw()
 }
 function change(key,id,side){
   if(busy){draw();return}
   const items=new Set(draft[side][key])
   if(items.has(id))items.delete(id);else items.add(id)
   draft[side][key]=[...items]
   show('result','Unsaved changes · review and apply')
   draw()
 }
 function draw(){
   if(!list)return
   const counts={eligible:0,excluded:0,restricted:0,unavailable:0}
   const activation={scope:draft.scope,enabled:true,revision:draft.revision}
   const groups=new Map(list.projects.map(p=>[p.id,{name:p.name,rows:[]}]))
   let total=0
   const filter=$('filter').value,q=$('search').value.toLowerCase()
   for(const x of list.items){
     const d=decide(draft,x,activation)
     const kind=d.allowed?'eligible':d.exclusion?'excluded':['NOT_SELECTED','OUTSIDE_WINDOW'].includes(d.reason)?'restricted':'unavailable'
     counts[kind]++
     if(!x.title.toLowerCase().includes(q)||filter==='excluded'&&!d.exclusion||
        filter==='saved'&&!vault?.has(x.id)||filter==='missing'&&(!vault||vault.has(x.id)))continue
     total++
     const k=x.groups?.[0]||''
     if(!groups.has(k))groups.set(k,{name:k?'Project':'Other chats',rows:[]})
     groups.get(k).rows.push({x,d,kind})
   }
   show('cutoff',draft.from===null?'':'Created since '+new Date(draft.from).toLocaleString())
   show('preview',counts.eligible+' eligible · '+counts.excluded+' excluded · '+counts.restricted+' outside scope · '+counts.unavailable+' unavailable')
   $('apply').onclick=()=>run(async()=>{
     const v=await rpc('chats.apply',{policy:draft,counts})
     if(closed)return
     draft=structuredClone(v.policy);monitor(v);draw();show('result','Policy applied')
   })
   show('total',total+' chats')
   const root=$('catalog'),top=root.scrollTop
   const fragment=document.createDocumentFragment()
   let displayed=0
   function entry(parent,id,name,key,flag){
     const row=document.createElement('div');row.className='entry'
     if(id&&draft.mode==='selected'){
       const box=document.createElement('input');box.type='checkbox';box.checked=draft.included[key].includes(id)
       box.setAttribute('aria-label','Track '+name);box.onchange=()=>change(key,id,'included');row.append(box)
     }
     const title=document.createElement('span');title.textContent=name;title.title=name;row.append(title)
     if(flag){const f=document.createElement('small');f.textContent=flag;f.className='flag';row.append(f)}
     if(id){
       const blocked=draft.excluded[key].includes(id)
       const b=button(blocked?'Allow':'Exclude',()=>change(key,id,'excluded'))
       b.setAttribute('aria-label',b.textContent+' '+name);row.append(b)
     }
     parent.append(row);return row
   }
   for(const [id,g] of groups){
     if(!g.rows.length&&(filter!=='all'||q))continue
     const section=document.createElement('div')
     const head=entry(section,id,g.name+' · '+g.rows.length,'groups','')
     head.style.fontWeight='600'
     const body=document.createElement('div')
     const collapse=button('▾',e=>{body.hidden=!body.hidden;e.target.textContent=body.hidden?'▸':'▾';collapse.setAttribute('aria-expanded',String(!body.hidden))})
     collapse.setAttribute('aria-label','Toggle '+g.name)
     collapse.setAttribute('aria-expanded','true')
     head.prepend(collapse)
     section.append(body);fragment.append(section)
     for(const {x,d,kind} of g.rows){
       if(displayed>=limit)break
       displayed++
       const flag=(d.exclusion?.reasons.some(r=>r.key==='groups')?'Group ⊘ ':kind==='excluded'?'⊘ ':kind==='unavailable'?'! ':kind==='restricted'?'– ':'')+(vault?vault.has(x.id)?'✓':'○':'')
       const row=entry(body,x.id,x.title,'chats',flag)
       const menu=document.createElement('div');menu.hidden=true;menu.className='row-actions'
       const more=button('⋮',()=>{menu.hidden=!menu.hidden});more.setAttribute('aria-label','Actions for '+x.title);row.append(more)
       const label=document.createElement('small');label.textContent=x.title+' · '+kind+(x.archived?' · Archived':'')
       menu.append(label)
       for(const format of ['save','markdown','html','json'])menu.append(button(format==='save'?'Save now':format.toUpperCase(),()=>run(async()=>{
         const reply=await rpc(format==='save'?'chats.save':'chats.download',{chatId:x.id,format})
         if(closed)return
         if(reply.file){downloadFile(reply.file);show('result','Download requested. Check browser downloads.')}
         else{vault?.add(x.id);show('result',reply.state==='unchanged'?'Already saved':'Saved');draw()}
       })))
       body.append(menu)
     }
     if(displayed>=limit)break
   }
   root.replaceChildren(fragment);root.scrollTop=top
   $('more').hidden=total<=displayed
 }
 $('mode').onchange=()=>{show('result','Unsaved changes · review and apply');draft.mode=$('mode').value;draw()}
 $('history').onchange=()=>{show('result','Unsaved changes · review and apply');draft.from=$('history').value==='now'?Date.now():null;draw()}
 $('search').oninput=$('filter').onchange=()=>{limit=100;draw();if(!vault&&['saved','missing'].includes($('filter').value))$('verify').click()}
 $('more').onclick=()=>{limit+=100;draw()}
 $('verify').onclick=()=>run(async()=>{vault=new Set(await rpc('chats.verify'));if(!closed){draw();show('result',vault.size+' verified records · ✓ saved, ○ absent')}})
 $('reloadChats').onclick=()=>run(load)
 function command(name){
   return run(async()=>{
     const v=await rpc('chats.'+name,{revision:state.policy.revision})
     if(closed)return
     if(name!=='scan'&&draft&&v.policy.revision===draft.revision+1)draft.revision=v.policy.revision
     monitor(v);draw()
   })
 }
 $('toggle').onclick=()=>command(state.mode==='paused'?'resume':'pause')
 $('scan').onclick=()=>command('scan')
 $('rules').disabled=true
 for(const id of ['reloadChats','verify','search','filter'])$(id).disabled=!folder.writable
 run(async()=>{const v=await rpc('chats.status');if(!closed){
   monitor(v)
   if(folder.writable)await load()
   else show('coverage','Folder unavailable. Pause here or use Reconnect in Current.')
 }})
 const timer=setInterval(async()=>{
   if(closed||busy)return
   const ticket=serial
   try{const v=await rpc('chats.status');if(!closed&&ticket===serial)monitor(v)}
   catch(e){if(!closed&&ticket===serial)report(e)}
 },3000)
 return ()=>{closed=true;clearInterval(timer);root.hidden=true}
}
