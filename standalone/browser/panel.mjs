import {grant,lookup} from './directory-access.mjs'
import {showChats} from './chats-panel.mjs'
import {mount} from '../ui/shell.mjs'
import {translate} from '../ui/en.mjs'
import {candidateKey} from './folders.mjs'
const db=CAEWriterCoordinator.browser
const $=id=>document.getElementById(id)
const popup=location.pathname==='/popup.html'
if(popup){document.body.className='popup';$('expand').hidden=false}
const errors={
 PAUSE_FIRST:'Pause background archiving in Chats before switching folders.',
 ACCESS_DOCUMENT:'Background access could not be verified. Reopen Current and reconnect the folder.',
 STALE_POLICY:'Settings changed in another panel. Refresh before applying.',
 PREVIEW_CHANGED:'The inventory changed. Refresh and review the new counts.',
 INCOMPLETE_INVENTORY:'The provider returned an incomplete list. Retry later.',
 VAULT_BUSY:'Another save or folder operation is in progress. Wait for it to finish and try again.',
 V3_LIMIT:'This Vault exceeds a supported limit. Check the folder and file sizes, or choose an empty test folder.',
 NO_CHAT:'Open a signed-in ChatGPT or Claude conversation, then refresh.',
 SCOPE_CHANGED:'The conversation or workspace changed. Refresh to continue.',
 VAULT_PERMISSION_REQUIRED:'Use Reconnect. To continue with all CAE windows closed, choose Allow on every visit if offered.',
 V3_OWNER_MISMATCH:'This folder belongs to a different provider or workspace.',
 V3_UNSUPPORTED:'Choose an empty folder for a new Vault or open a compatible test Vault.',
 PENDING:'Resume the pending save before switching folders.',
 PENDING_OTHER_CHAT:'Open the conversation with the unfinished save first.',
 SELECTION_CHANGED:'The conversation changed. Reload the message list.',
 INCOMPLETE_CONTENT:'The dialogue is incomplete. Wait for the reply to finish, then retry.',
 API_COOLDOWN:'The provider requested a delay. Try again later.',
 AUTH_REQUIRED:'Sign in and refresh the conversation.',
 EMPTY_SELECTION:'Select at least one message.',
 RELOAD:'Reload the provider tab and refresh here.'
}
let choosing=false,stopChats,context,folder,handle,list,shell,epoch=0
function report(e){
 $('notice').textContent=e.name==='AbortError'?'Cancelled.':errors[e.message]||'Could not complete this action. Refresh and try again.'
}
async function rpc(action,extra={},requestId=crypto.randomUUID()){
 const reply=await chrome.runtime.sendMessage({type:'CURRENT_REQUEST',version:1,action,requestId,context,rootId:folder?.rootId,...extra})
 if(reply?.requestId!==requestId||reply.error)throw Error(reply?.error||'RELOAD')
 return reply.value
}
function state(){
 const partial=$('partial').checked
 const selected=[...$('rows').querySelectorAll('input:checked')].map(x=>x.value)
 $('count').textContent=partial&&list?selected.length+' / '+list.rows.length:''
 const [download,save]=$('controls').querySelectorAll(':scope > button')
 if(download)download.disabled=!context||partial&&!selected.length
 if(save)save.disabled=!context||!folder?.writable||folder.pending||partial
 return selected
}
function downloadFile(file){
   const {name,text,mime}=file
   const url=URL.createObjectURL(new Blob([text],{type:mime}))
   const a=document.createElement('a')
   a.href=url;a.download=name;a.click()
   setTimeout(()=>URL.revokeObjectURL(url),30000)
}
const bridge={async request(msg){
 const {action,requestId}=msg
 const reply=model=>({version:1,screen:'current',requestId,model})
 if(action==='view')return reply({download:!!context,save:!!folder?.writable&&!folder.pending})
 $('notice').textContent=''
 const generation=epoch
 const selection=$('partial').checked?{digest:list?.digest,ids:state()}:null
 $('choices').disabled=true
 try{
  const model=await rpc(action,{format:$('format').value,selection},requestId)
  if(generation!==epoch)return reply({state:'retry'})
  if(model.file){
   downloadFile(model.file)
   model.state='handed'
  }
  return reply(model)
 }catch(e){if(generation===epoch)report(e);return reply({state:'retry'})}
 finally{if(generation===epoch)$('choices').disabled=false}
}}
function showFolder(){
 $('hint').classList.remove('folder-error')
 $('folder').textContent=!context?'Select a conversation':folder?.writable?folder.name:folder?.name?folder.name+' · Check access':'Disconnected'
 $('hint').textContent=popup?'Use the side panel to connect a folder.':folder?.pending?'An unfinished save needs recovery.':folder?.writable?'Save the full path. Message selection applies to downloads only.':errors[folder?.code]||'Use a separate empty test folder for each workspace.'
 $('folders').hidden=popup||!context
 $('recover').hidden=!folder?.pending
 $('reconnect').hidden=!handle||folder?.code!=='VAULT_PERMISSION_REQUIRED'
}
async function refresh(){
 const n=++epoch
 stopChats?.();stopChats=null;document.body.classList.remove('chats');
 shell?.dispose();context=folder=handle=list=null
 $('notice').textContent=$('workspace').textContent=$('rows').textContent=''
 $('provider').textContent='Current chat';$('title').textContent='Connecting…'
 $('logo').hidden=$('selection').hidden=$('choices').disabled=$('full').checked=true
 showFolder()
 try{
  const data=await rpc('context')
  if(n!==epoch)return
  context=data.context;folder=data.folder
  $('workspace').textContent=context.label
  $('title').textContent=context.title||'Current chat'
  $('provider').textContent=context.provider==='claude'?'Claude':'ChatGPT'
  $('logo').src='icons/provider-'+context.provider+'.svg';$('logo').hidden=false
  $('choices').disabled=false
  const saved=await lookup(db,context)
  if(n!==epoch)return
  handle=saved?.dir
 }catch(e){if(n!==epoch)return;$('title').textContent='No active conversation';report(e)}
 showFolder()
 shell=mount($('controls'),{bridge,settled:state,scope:context,t:translate,chats:!popup&&!!context,open:screen=>{
   if(screen==='current')return refresh()
   if(stopChats||n!==epoch)return
   if(!folder?.rootId){$('notice').textContent='Connect a Working Vault below before opening Chats.';return}
   document.body.classList.add('chats')
   $('notice').textContent=''
   stopChats=showChats({rpc,report,folder,context,downloadFile})
 },surface:popup?'popup':'panel'})
 await shell.ready;state()
}
async function choose(action){
 if(choosing)return
 choosing=true
 const n=epoch
 const id=crypto.randomUUID()
 try{
  let dir
  if(action==='reconnect'){
   if(!folder?.rootId||!handle)throw Error('VAULT_PERMISSION_REQUIRED')
   dir=handle
   await grant(dir)
  }else dir=await showDirectoryPicker({mode:'readwrite'})
  if(epoch!==n)return
  await db.transact('readwrite',s=>s.put(dir,candidateKey(id)))
  await rpc(action,{},id)
  if(epoch!==n)return
  await refresh()
 }catch(e){report(e);$('hint').textContent=$('notice').textContent;$('hint').classList.add('folder-error');$('hint').scrollIntoView({block:'nearest'})}
 finally{choosing=false;await db.transact('readwrite',s=>s.delete(candidateKey(id)))}
}
for(const key of ['initialize','open','reconnect'])$(key).onclick=()=>choose(key)
$('recover').onclick=async()=>{try{await rpc('recover');await refresh();$('notice').textContent='Save verified.'}catch(e){report(e)}}
$('refresh').onclick=refresh
$('expand').onclick=async()=>{try{const win=await chrome.windows.getCurrent();await chrome.sidePanel.open({windowId:win.id});window.close()}catch(e){report(e)}}
$('full').onchange=()=>{$('selection').hidden=true;state()}
$('partial').onchange=async()=>{
 const n=epoch
 $('selection').hidden=false
 if(list){state();return}
 $('notice').textContent='Loading messages…';state()
 try{
  const result=await rpc('select')
  if(n!==epoch)return
  list=result
  const fragment=document.createDocumentFragment()
  for(const row of list.rows){
   const label=document.createElement('label'),input=document.createElement('input'),role=document.createElement('small'),preview=document.createElement('span')
   input.type='checkbox';input.checked=true;input.value=row.id
   role.textContent=row.role;preview.textContent=row.text||'Attachment'
   label.append(input,role,preview);fragment.append(label)
  }
  $('rows').replaceChildren(fragment);$('notice').textContent='';state()
 }catch(e){report(e);$('full').click()}
}
$('rows').oninput=state
for(const id of ['all','none'])$(id).onclick=()=>{for(const x of $('rows').querySelectorAll('input'))x.checked=id==='all';state()}
window.addEventListener('focus',async()=>{
 const n=epoch
 if(!context||!handle||stopChats||choosing)return
 try{
   const data=await rpc('context')
   if(n!==epoch)return
   if(data.folder?.writable!==folder?.writable||data.folder?.rootId!==folder?.rootId||
      data.context.tab!==context.tab||data.context.id!==context.id||
      data.context.workspace!==context.workspace||data.context.account!==context.account)await refresh()
 }catch{}
})
chrome.tabs.onActivated.addListener(()=>refresh())
chrome.tabs.onUpdated.addListener((id,change)=>{if(context?.tab===id&&change.url)refresh()})
refresh()
