"""Exercise both real provider shells with the same synthetic local Trash.
No provider requests or real filesystem changes; worker reviews exact evidence."""
from pathlib import Path
import ast,os,re,json
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
claude=next(ast.literal_eval(n.value) for n in ast.parse((root/'tests/shared-archive-ui-browser.py').read_text()).body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='mock' for t in n.targets))
fixture=r'''provider=>{
 const old=provider==='chatgpt',account=old?__ui.scope.accountId:mock.scope.accountId;
 const p=old?ChatArchiveStorageProfile:CAEProviderStorageProfiles[provider].profile,prefix=p.folderName+'/Workspace_Fixture',created='2026-12-01T00:00:00Z',epoch=JSON.stringify([created,created]);
 const chatId='dddddddd-1111-4222-8333-000000000001',fileId=account+'|library:fixture',dir={name:'Fixture Vault',isSameEntry:async other=>other===dir};
 const chat={conversation_id:chatId,title:'Deleted chat',path:prefix+'/Deleted/Chats/_Unassigned/Deleted chat.md',original_path:prefix+'/_Unassigned/Deleted chat.md',bytes:4,sha256:'a'.repeat(64),deleted_observed_at:'2026-12-06T12:00:00Z',deletion_evidence:'provider_flag'};
 const file={name:'Deleted file.txt',path:prefix+'/Deleted/Files/_Library/Deleted file.txt',original_path:prefix+'/_Library/Deleted file.txt',bytes:3,sha256:'b'.repeat(64),deleted_at:'2026-12-06T12:01:00Z',deletion_evidence:'presumed_deleted'};
 const ledger={schema:p.workspaceSchema,account_id:account,created_at:created,chats:{[chatId]:chat}},index={sources:{[fileId]:file},metadata:{}};
 const methods={restoreWorkspaceDirectory:async()=>dir,restoreDirectory:async()=>dir,permissionState:async()=>({state:'granted'}),registeredWorkspace:async()=>({prefix}),validPath:x=>typeof x==='string'&&x.startsWith(prefix+'/'),workspaceIndexPath:x=>x+'/.cae/chats.json',readJson:async(_d,path)=>path.endsWith('/chats.json')?structuredClone(ledger):{created_at:created},readIndex:async()=>structuredClone(index),verifySameDirectory:async(a,b)=>{if(a!==b)throw Error('Different Vault');}};
 let V;
 if(old){V=ChatArchiveVault;Object.assign(V,methods);ChatArchiveVaultOnboarding={...ChatArchiveVaultOnboarding,inspect:async()=>({state:'v2',legacy_state:'absent'})};CAEPortablePreferences={...CAEPortablePreferences,read:async()=>({}),write:async()=>{}};}
 else{V=methods;CAEProviderStorageProfiles.claude={...CAEProviderStorageProfiles.claude,writer:()=>V};}
 ChatArchiveVaultDiagnostics.appendFor=async()=>{};
 const calls=[],jobs=[];window.trashFixture={calls,jobs,ledger,index,account,prefix,epoch,chatId,fileId,writer:V,dir};
 const send=chrome.runtime.sendMessage;
 chrome.runtime.sendMessage=async m=>{
  if(m.type==='CAE_ARCHIVE_JOB'&&m.kind==='trash'){
   const o=m.options;calls.push(structuredClone(m));if(o.provider!==provider||o.account!==account)return {ok:false,error:'Wrong scope'};
   if(m.action==='inspect')return {ok:true,result:structuredClone(jobs)};
   if(['review','reviewRestored','reviewLocal'].includes(m.action)){const r=await CAELocalTrashIndex.read(V,p,dir,account);return {ok:true,result:{provider,accountId:account,...r,items:m.action==='reviewRestored'?r.restored:m.action==='reviewLocal'?r.local.filter(x=>x.id===o.id&&!x.restored_at):r.items,reviewId:'fresh-review'}};}
   if(m.action==='submit'){
    const r=await CAELocalTrashIndex.read(V,p,dir,account),move=['move_restored','move_local'].includes(o.action),token=move?x=>JSON.stringify(CAELocalTrashIndex.restoredEvidence(x)):CAE_LOCAL_TOKEN(),tokens=new Set((move?r.local:r.items.filter(x=>!x.action_unavailable)).map(token));
    function CAE_LOCAL_TOKEN(){return CAELocalTrashIndex.token;}
    if(o.reviewId!=='fresh-review'||o.epoch!==epoch||o.prefix!==prefix||['purge','move_restored','move_local'].includes(o.action)&&o.confirmed!==true||o.items.some(x=>!tokens.has(token(x))))return {ok:false,error:'Unverified selection'};
    for(const x of o.items){const map=x.kind==='file'?index.sources:ledger.chats,r=map[x.id];if(o.action==='restore'&&x.kind==='chat'){r.path=r.original_path;r.local_restore_at='2026-12-07T12:00:00Z';delete r.original_path;delete r.deleted_observed_at;delete r.deletion_evidence;}else if(move){r.original_path=r.path;r.path=prefix+'/Deleted/Chats/'+r.path.slice(prefix.length+1);r.deleted_observed_at='2026-12-07T12:01:00Z';r.deletion_evidence='user_confirmed';delete r.local_restore_at;}else delete map[x.id];}
    const j={provider,accountId:account,prefix,epoch,id:o.requestId,action:o.action,status:'complete',total:o.items.length,done:o.items.length,active:false,failed:0,message:'Finished selected items.',createdAt:new Date().toISOString(),finishedAt:new Date().toISOString(),finishOrder:jobs.length+1};jobs.unshift(j);chrome.storage.onChanged.fire({'cae.trash-jobs.v1':{newValue:{jobs}}},'local');return {ok:true,result:j};
   }
  }
  if(!old&&(m.type==='CAE_ARCHIVE_JOB'&&m.kind==='manual'&&m.action==='catalog')){const response=await send(m);for(const [id,r] of Object.entries(ledger.chats)){response.result.chats[id]={title:r.title,projectId:r.project_id||'',archived:false,updated:r.updated,deleted:!!r.deleted_observed_at,localRestore:!!r.local_restore_at};}return response;}
  if(!old&&(m.type==='CAE_ARCHIVE_JOB'&&m.kind==='monitor'&&m.action==='inspect'))return {ok:true,result:{enabled:true,status:'idle',alarmArmed:true,enrollment:'all',queue:0,counts:{saved:20,conflict:28},resourceConflicts:0,activeCaptureConflicts:0,...window.accessProbe}};
  return send(m);
 };
}'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CAE_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 for provider in ('chatgpt','claude'):
  for surface in ('popup','panel'):
   page=b.new_page(viewport={'width':370 if surface=='popup' else 320,'height':900},color_scheme='dark');page.set_default_timeout(12000)
   errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   raw=(root/(surface+'.html')).read_text();scripts=re.findall(r'<script\s+src="([^"]+)"',raw)
   page.set_content(re.sub(r'<script\b[^>]*>.*?</script>|<link\b[^>]*>','',raw,flags=re.S))
   page.add_style_tag(content=(root/'styles.css').read_text())
   if provider=='claude':page.add_script_tag(content=claude)
   for f in scripts+['lib/vault-onboarding.js','lib/trash-index.js','lib/library-store.js','ui/trash-controller.js','ui/snapshot-vault.js']:
    if f!='panel.js':page.add_script_tag(content=(root/('lib/vault.js' if f=='lib/working-access.js' else f)).read_text())
   if provider=='chatgpt':page.add_script_tag(content=(root/'tests/ui-fixtures.js').read_text())
   page.evaluate("m=>{chrome.runtime.getManifest=()=>m;if(!crypto.randomUUID)crypto.randomUUID=()=> 'aaaaaaaa-bbbb-4ccc-8ddd-'+String(Math.random()).slice(2,14);}",json.loads((root/'manifest.json').read_text()))
   # This fixture exercises the retained v2 renderer, including detach.
   page.evaluate("document.body.dataset.vaultGeneration='2'")
   page.evaluate(fixture,provider)
   page.add_script_tag(content=(root/'panel.js').read_text())
   page.wait_for_function("document.querySelector('#scope').textContent.includes('"+('Test workspace' if provider=='chatgpt' else 'Fixture User')+"')")
   page.wait_for_function("document.querySelector('#openTrash').classList.contains('has-new')")
   page.locator('#openTrash').click()
   page.wait_for_function("document.querySelector('#trashListStatus').textContent.includes('1 chat(s), 1 file(s) in Trash.')")
   if surface=='popup':
    assert page.locator('#fullTrash').is_visible() and page.locator('#trashView').is_hidden()
    assert page.locator('#openTrash').evaluate("e=>e.classList.contains('has-new')")
   else:
    page.wait_for_function("document.querySelectorAll('#trashList summary').length===2 && !document.querySelector('#trashSelectAll').disabled")
    assert page.locator('#trashList summary').all_text_contents()==['File · Deleted file.txt','Chat · Deleted chat']
    page.wait_for_function("!document.querySelector('#openTrash').classList.contains('has-new')")
    assert page.locator('#trashList .trash-new').count()==2
    assert not page.locator('#trashList details p').first.is_visible()
    page.locator('#trashList summary').first.click()
    assert 'Presumed deleted' in page.locator('#trashList details p').first.inner_text()
    assert page.locator('#sectionNotice .notice-dot').count()==1
    assert page.locator('#trashList li').first.locator('input').is_disabled()==(provider=='claude')
    page.locator('#trashSelectAll').check()
    page.locator('#deleteTrashSelected').click()
    assert page.locator('#trashConfirm').is_visible() and ('2 selected item(s)' if provider=='chatgpt' else '1 selected item(s)') in page.locator('#trashConfirmCount').inner_text()
    page.locator('#trashConfirm [value=cancel]').click()
    page.wait_for_function("!document.querySelector('#trashConfirm').open && !document.querySelector('#trashSelectAll').disabled")
    assert page.locator('#trashSelectAll').is_checked()
    assert not page.evaluate("trashFixture.calls.some(m=>m.action==='submit')")
    page.locator('#trashSelectAll').uncheck()
    page.locator('#trashList li').last.locator('input').check()
    page.locator('#restoreTrashSelected').click()
    page.wait_for_function("document.querySelectorAll('#trashList li').length===1 && document.querySelectorAll('#restoredLocalList li').length===1")
    assert page.locator('#trashList summary').all_text_contents()==['File · Deleted file.txt']
    page.wait_for_function("document.querySelector('#trashJobs').textContent.includes('Restore · complete · 1/1')")
    page.locator('#restoredLocalSummary').click()
    page.locator('#restoredLocalList button').click()
    assert page.locator('#moveRestoredConfirm').is_visible()
    page.locator('#moveRestoredConfirm [value=cancel]').click()
    page.wait_for_function("!document.querySelector('#moveRestoredConfirm').open && !document.querySelector('#restoredLocalList button').disabled")
    page.locator('#restoredLocalList button').click()
    page.locator('#moveRestoredConfirm [value=move]').click()
    page.wait_for_function("document.querySelectorAll('#trashList li').length===2 && document.querySelector('#restoredLocalSection').classList.contains('hidden') && !document.querySelector('#trashSelectAll').disabled")
    page.wait_for_function("document.querySelector('#trashJobs').textContent.includes('Move to Trash · complete · 1/1')")
    page.locator('#trashList li').first.locator('input').check()
    page.locator('#deleteTrashSelected').click()
    page.locator('#trashConfirm [value=delete]').click()
    page.wait_for_function("document.querySelector('#trashListStatus').textContent.includes('0 chat(s), 1 file(s) in Trash.')")
    assert page.evaluate("trashFixture.calls.filter(m=>m.action==='submit').map(m=>[m.options.action,m.options.items[0].kind])")==[['restore','chat'],['move_restored','chat'],['purge','chat']]
    page.wait_for_function("document.querySelector('#trashJobs').textContent.includes('Delete · complete · 1/1')")
    if provider=='chatgpt':
     page.locator('#trashSelectAll').check()
     page.locator('#deleteTrashSelected').click()
     page.locator('#trashConfirm [value=delete]').click()
     page.wait_for_function("document.querySelector('#trashListStatus').textContent.includes('0 chat(s), 0 file(s) in Trash.')")
    else:
     assert page.locator('#trashList li').first.locator('input').is_disabled()
    # Failed job details must remain open through repeated status reads, even
    # when progress or receipt wording changes.
    page.evaluate("""()=>{const f=trashFixture;f.jobs.unshift({id:'warning-fixture',provider:document.querySelector('#scope').textContent.includes('Fixture User')?'claude':'chatgpt',accountId:f.account,prefix:f.prefix,epoch:f.epoch,action:'restore',status:'completed_with_warnings',active:false,total:1,done:1,failed:1,message:'Warning fixture',results:[{kind:'file',status:'failed',reason:'Selection changed'}],createdAt:new Date().toISOString(),finishedAt:new Date().toISOString(),finishOrder:1000});chrome.storage.onChanged.fire({'cae.trash-jobs.v1':{}},'local');}""")
    page.wait_for_function("document.querySelector('#trashJobs details') && !document.querySelector('#reloadTrash').disabled")
    page.locator('#trashJobs details summary').click()
    assert page.locator('#trashJobs details').evaluate('e=>e.open')
    page.locator('#reloadTrash').click()
    page.wait_for_function("!document.querySelector('#reloadTrash').disabled")
    assert page.locator('#trashJobs details').evaluate('e=>e.open')
    page.evaluate("trashFixture.jobs[0].message='Updated warning';chrome.storage.onChanged.fire({'cae.trash-jobs.v1':{}},'local')")
    page.wait_for_function("document.querySelector('#trashJobs').textContent.includes('Updated warning')")
    assert page.locator('#trashJobs details').evaluate('e=>e.open')
    page.locator('#modeMonitor').click()
    page.wait_for_function("!document.querySelector('#pollingDiagnostics').disabled")
    assert page.locator('#pollingDiagnostics').is_visible()
    assert page.locator('#pollingCheckNow').is_disabled()==(provider=='chatgpt')
    if provider=='claude':
     page.evaluate("""()=>{const f=trashFixture,id='dddddddd-1111-4222-8333-000000000009';f.ledger.chats[id]={conversation_id:id,title:'Old unlisted chat',path:f.prefix+'/_Unassigned/Old unlisted chat.md',bytes:4,sha256:'a'.repeat(64),updated:'2026-12-01T00:00:00Z'};}""")
     page.locator('#modeAll').click()
     page.wait_for_function("typeof mock.pending.CAE_LIST==='function'")
     page.evaluate("mock.pending.CAE_LIST({items:[mock.cached],projects:mock.projects,complete:false})")
     button=page.get_by_role('button',name='Move unlisted local copy to Trash: Old unlisted chat')
     button.wait_for(state='visible')
     button.click()
     assert 'does not establish' in page.locator('#moveRestoredDescription').inner_text()
     page.locator('#moveRestoredConfirm [value=move]').click()
     page.wait_for_function("trashFixture.calls.some(m=>m.action==='submit'&&m.options.action==='move_local')")
     page.wait_for_function("trashFixture.ledger.chats['dddddddd-1111-4222-8333-000000000009'].deletion_evidence==='user_confirmed'")
   # Permission readback in both real controllers: the persisted directory
   # can return a fresh handle with a different actual permission state.
   page.evaluate("""()=>{const f=trashFixture,V=f.writer,old=f.dir;let granted=false;
     const fresh={name:old.name,isSameEntry:async h=>h===old||h===fresh,requestPermission:async()=>{throw Error('Passive readback requested permission');}};
     V.permissionState=async h=>({state:h===fresh&&granted?'granted':'prompt'});
     old.requestPermission=async()=>{throw Error('Passive readback requested permission');};
     window.readbackReady=()=>{granted=true;V.restoreWorkspaceDirectory=async()=>fresh;chrome.storage.onChanged.fire({[CAEUIState.VAULT_CHANGED]:{newValue:{at:Date.now()}}},'local');};
     window.readbackLost=()=>{granted=false;window.dispatchEvent(new Event('focus'));};
     window.dispatchEvent(new Event('focus'));
   }""")
   page.wait_for_function("document.querySelector('#vaultBadge').textContent.includes('confirmation required here')")
   page.evaluate("readbackReady()")
   page.wait_for_function("document.querySelector('#vaultBadge').textContent.endsWith(' - connected') && document.querySelector('#headerReconnect').classList.contains('hidden')")
   if provider=='claude' and surface=='panel':
    # QA-0041 BUG-04. Only the enabled monitor should request repair.
    page.evaluate("""()=>{window.probeMonitor=enabled=>{
      window.accessProbe={enabled,status:enabled?'waiting':'paused',alarmArmed:enabled,lastCode:'VAULT_PERMISSION_REQUIRED',access:{worker:'prompt',offscreen:'granted'}};
      chrome.storage.onChanged.fire({['cae.background-monitor.v1.working-v3.'+JSON.stringify(['claude',mock.scope.accountId])]:{}},'local');
    };probeMonitor(true)}""")
    page.wait_for_function("document.querySelector('#vaultBadge').textContent.includes('background access needs repair')")
    page.evaluate("probeMonitor(false)")
    page.wait_for_function("document.querySelector('#vaultBadge').textContent.endsWith(' - connected') && document.querySelector('#headerReconnect').classList.contains('hidden')")
    print('PASS: Claude paused permission history with a granted Vault',flush=True)
   page.evaluate("readbackLost()")
   page.wait_for_function("document.querySelector('#vaultBadge').textContent.includes('confirmation required here') && document.querySelector('#headerReconnect').textContent==='Reconnect Vault'")
   # A disconnected workspace reaches a terminal no-Vault state. Old lists,
   # pending selections and destructive controls must not survive the detach.
   page.evaluate("""()=>{trashFixture.writer.restoreWorkspaceDirectory=async()=>null;chrome.storage.onChanged.fire({[CAEUIState.VAULT_CHANGED]:{newValue:{at:Date.now()}}},'local');}""")
   page.wait_for_function("document.querySelector('#vaultBadge').textContent.includes('connect to this workspace') || document.querySelector('#vaultBadge').textContent.includes('not selected')")
   if surface!='popup':
    page.locator('#openTrash').click()
    page.wait_for_function("document.querySelector('#trashListStatus').textContent.includes('Connect a Vault to review its local Trash.')")
    assert page.locator('#trashList li').count()==0
    assert page.locator('#deleteTrashSelected').is_disabled()
   print('PASS:',provider,surface,'passive stored-handle permission readback, grant and revocation',flush=True)
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   assert not errors,errors
   print('PASS:',provider,surface,'shared scoped Trash, unread behavior, details, selection and worker jobs',flush=True)
   page.close()
 b.close()
