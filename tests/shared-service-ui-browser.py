"""Shared service chrome exercised with actual controllers in Chromium.
Synthetic accounts, no provider API or physical Vault access.
"""
from pathlib import Path
import ast,json,os,re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
claude=next(ast.literal_eval(n.value) for n in ast.parse((root/'tests/shared-archive-ui-browser.py').read_text()).body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='mock' for t in n.targets))
# The isolated run uses exactly the test and Store runtime projection.
import sys
sys.path.insert(0,str(root/'tools'))
from retirement import runtime_bytes
def script(path,isolated):
 data=(root/path).read_bytes()
 return (runtime_bytes(path,data) if isolated else data).decode()
manifest=json.loads((root/'manifest.json').read_text())
version='v'+manifest['version_name']+' ('+manifest['version']+')'
patch=r'''(()=>{let state={enabled:true,status:'idle',alarmArmed:true,enrollment:'tracked_and_new',queue:0,counts:{saved:4},events:[],scanIntervalMs:120000,settleMs:60000};const send=chrome.runtime.sendMessage;chrome.runtime.sendMessage=async m=>{if((m.type==='CAE_ARCHIVE_JOB'&&m.kind==='monitor'&&m.action==='inspect'))return {ok:true,result:state};if(m.type==='CAE_ARCHIVE_JOB'&&m.kind==='library')return {ok:true,result:{enabled:false,baseline_at:null,job:null,events:[]}};return send(m);};})();'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CAE_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 layouts={}
 for provider in ('chatgpt','claude'):
  for variant in ('popup','panel','options','isolated'):
   isolated=variant=='isolated'
   surface='panel' if isolated else variant
   width=370 if surface=='popup' else 320 if surface=='panel' else 620
   page=b.new_page(viewport={'width':width,'height':900},color_scheme='dark');page.set_default_timeout(8000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   raw=script(surface+'.html',isolated);scripts=re.findall(r'<script\s+src="([^"]+)"',raw)
   html=re.sub(r'<script\b[^>]*>.*?</script>|<link\b[^>]*>','',raw,flags=re.S)
   if surface=="options":
    # Standalone Settings intentionally has no workspace; use the verified source tab.
    tab_id=11 if provider=="chatgpt" else 1
    page.route("https://cae.test/**",lambda route:route.fulfill(body=html,content_type="text/html") if route.request.is_navigation_request() else route.fulfill(status=404,body=""))
    page.goto(f"https://cae.test/options.html?tab={tab_id}")
   else:page.set_content(html)
   page.add_style_tag(content=(root/"styles.css").read_text())
   page.add_script_tag(content=(root/'tests/ui-fixtures.js').read_text() if provider=='chatgpt' else claude)
   if provider=='claude':page.add_script_tag(content=patch)
   page.evaluate('(m)=>{chrome.runtime.getManifest=()=>m;if(!crypto.randomUUID)crypto.randomUUID=()=>"aaaaaaaa-bbbb-4ccc-8ddd-"+String(Math.random()).slice(2,14);}',manifest)
   if not isolated: scripts.extend(['lib/vault-onboarding.js','lib/trash-index.js','lib/library-store.js','ui/trash-controller.js','ui/snapshot-vault.js'])
   for f in scripts:
    if f=='panel.js':continue
    if not isolated and f=='lib/working-access.js':f='lib/vault.js'
    if provider=='chatgpt' and f in ('lib/vault.js','lib/manual-store.js','lib/library-store.js'):continue
    page.add_script_tag(content=script(f,isolated))
   if provider=='claude':page.evaluate("""()=>{const original=CAEProviderStorageProfiles.claude,h={name:'Fixture Vault'};CAEProviderStorageProfiles.claude={...original,writer:()=>({restoreWorkspaceDirectory:async()=>h,restoreDirectory:async()=>h,permissionState:async()=>({state:'granted'})})};ChatArchiveVaultDiagnostics.appendFor=async()=>{};}""")
   else:page.evaluate("""()=>{ChatArchiveVaultDiagnostics.appendFor=async()=>{};__ui.sync={enabled:true,status:'idle',scope:'active',enrollment:'tracked_and_new',sources:false};CAEPortablePreferences={...CAEPortablePreferences,read:async()=>({}),write:async()=>{}};window.ChatArchiveVaultOnboarding={...window.ChatArchiveVaultOnboarding,inspect:async()=>({state:'v2',legacy_state:'absent'})};}""")
   page.evaluate('''()=>{
    if(!crypto.randomUUID)crypto.randomUUID=()=>"aaaaaaaa-bbbb-4ccc-8ddd-"+String(Math.random()).slice(2,14);
    window.showDirectoryPicker=()=>{throw Error('Unexpected picker')};
    const dir={name:'W',kind:'directory',queryPermission:async()=>'granted'};
    ChatArchiveManualStore.workingFolders=async()=>({dir,rootId:'root'});
    ChatArchiveManualStore.bind=async()=>{};ChatArchiveManualStore.clearPayload=async()=>{};
    const send=chrome.runtime.sendMessage;
    chrome.runtime.sendMessage=async m=>m.type==='CAE_WORKING_VAULT'&&m.options.passive?{ok:true,result:{rootId:'root'}}:send(m);
   }''')
   if provider=='chatgpt' and surface in ('options','panel'):
    # QA-0066A Q01 starts with an active metadata subscription and no byte grant.
    page.evaluate("""()=>{
     Object.assign(__ui.lib,{enabled:true,catalogV3:true,originals:false,alarmArmed:true,phase:'complete',job:null});
     const send=chrome.runtime.sendMessage;
     window.scopeCalls=[];
     chrome.runtime.sendMessage=async m=>{
      if(m.type!=='CAE_ARCHIVE_JOB')return send(m);
      if(m.kind==='library'&&m.action==='preview'){
       scopeCalls.push(m);
       return {ok:true,result:{token:'scope-'+scopeCalls.length,limited:true,allowed:2,eligible:2,excluded:0,total:49}};
      }
      if(m.kind==='monitoring'&&m.action==='apply'){
       scopeCalls.push(m);
       if(m.options.catalogApproval!=='scope-2')return {ok:false,error:'POLICY_CHANGED'};
       Object.assign(__ui.lib,{originals:true,limited:true,allowed:2,phase:'queued'});
       return {ok:true,result:{schema:'cae.monitoring-unit.v1',status:'complete',desired:m.options.desired,
        lanes:{chat:{state:'effective'},library:{state:'effective'}},effective:{chat:__ui.sync,library:__ui.lib}}};
      }
      return send(m);
     };
    }""")
   if not isolated:
    # Preserve the dual-binding layout tests alongside the packaged startup test.
    page.evaluate("document.body.dataset.vaultGeneration='2'")
   if isolated:
    page.evaluate("""provider=>{
     if(document.body.dataset.vaultGeneration!=='3')throw Error('Missing startup policy');
     window.legacyProbes=0;
     const oldHandle=async()=>{legacyProbes++;return {name:'Earlier',kind:'directory',queryPermission:async()=>'granted'};};
     if(provider==='chatgpt'){
      window.ChatArchiveVault={...ChatArchiveVault,restoreWorkspaceDirectory:oldHandle,restoreDirectory:oldHandle};
     }else{
      const original=CAEProviderStorageProfiles.claude;
      CAEProviderStorageProfiles.claude={...original,writer:()=>({...original.writer(),restoreWorkspaceDirectory:oldHandle,restoreDirectory:oldHandle})};
     }
     window.serviceCalls=[];
     const send=chrome.runtime.sendMessage;
     chrome.runtime.sendMessage=async m=>{
      if(m.type==='CAE_ARCHIVE_JOB'&&m.kind==='recovery'){
       if(m.options.provider!==provider||!m.options.account||m.action!=='inspect')throw Error('invalid review');
       return {ok:true,result:{manual:2,automaticReplay:false}};
      }
      if(m.type!=='CAE_WORKING_VAULT'||m.options.passive)return send(m);
      const o=m.options;
      if(o.rootId!=='root'||o.provider!==provider)throw Error('bad service binding');
      serviceCalls.push(o.action);
      if(o.action==='catalogFiles')return {ok:true,result:{rows:[{key:'first',name:'One',library:true}],token:'t',eligible:1,excluded:0}};
      if(o.action==='workspaceReview')return {ok:true,result:{rows:[{key:'saved',kind:'chat',name:'One',trashed:false}],token:'t',chats:1,files:0,trashed:0}};
      if(o.action==='viewConfig')return {ok:true,result:{saved:'now',sections:[{title:'Settings',body:'<b>Text</b>'}]}};
      throw Error('Unexpected service command');
     };
    }""",provider)
   page.add_script_tag(content=script('panel.js',isolated))
   try:page.wait_for_function("document.querySelector('#scope').textContent.includes('"+('Test workspace' if provider=='chatgpt' else 'Fixture User')+"')")
   except Exception as exc:raise AssertionError((provider,surface,page.locator('#scope').inner_text(),errors)) from exc
   if isolated:
    page.wait_for_function("document.body.dataset.workspaceServices==='v3' && !document.querySelector('[data-v3-action=trashReview]').disabled")
    def service(action):
     button=page.locator('[data-v3-action='+action+']')
     button.click()
    page.locator('#modeLibrary').click()
    # Opening the page reads only the previously saved catalog.
    page.locator('[data-catalog-choice]').wait_for()
    assert page.locator('#libraryArchive').count()==0
    page.locator('#modeConfiguration').click()
    preview=page.locator('#configurationSection .vault-commands pre')
    preview.wait_for()
    assert preview.inner_text()=='<b>Text</b>'
    assert preview.locator('b').count()==0
    assert page.locator('#configurationSection .configuration-tabs .selected').inner_text()=='Account'
    assert page.locator('#configurationReload').count()==0
    page.locator('#openTools').click()
    page.get_by_role('button',name='Check retained manual jobs').click()
    page.wait_for_function("document.querySelector('[data-held]').textContent.startsWith('2 pending')")
    service('workspaceReview')
    page.locator('#openTrash').click()
    service('trashReview')
    page.locator('[data-local-choice=move]').check()
    service('trashMove')
    page.locator('#vaultActionConfirm[open] [value=cancel]').click()
    assert page.locator('#deleteTrashSelected').count()==0
    assert page.evaluate("serviceCalls.join(',')==='catalogFiles,viewConfig,workspaceReview,workspaceReview'"),page.evaluate("serviceCalls")
    assert page.locator('#pickFolder,#folderControls,#toolsJournal,#toolsMaintenance,#toolsReconciliation,#reviewWriterClaims,#libraryPickVault').count()==0
    assert not errors,errors
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    page.wait_for_timeout(500)
    assert page.evaluate("legacyProbes===0"),'a v2 handle was queried during startup or focus'
    assert page.locator('#headerReconnect').count()==0
    assert page.locator('[data-working-vault=previewRebuild]').count()==0
    page.close();print('PASS',provider,'v3-only Library, Configuration, Tools and local Trash cancellation',flush=True)
    continue
   if surface=="options":assert page.evaluate("document.body.dataset.uiView")=="settings",provider
   if page.evaluate("document.body.dataset.uiView")!='settings':page.locator('#openSettings').click()
   page.wait_for_function("document.body.dataset.uiView==='settings' && document.querySelector('.version').textContent.length>0")
   page.wait_for_function("!document.querySelector('#syncEnabled').disabled")
   assert page.locator('.version').is_visible() and page.locator('.version').inner_text()==version
   assert page.locator('#developerMode').is_hidden()
   if surface=='popup':
    assert page.locator('#syncSection h2').inner_text()=='Background archiving'
    assert page.locator('#syncSection #libraryMonitor').is_visible()
    assert page.locator('#librarySettings').is_hidden()
    assert page.locator('#syncApply').inner_text()=='Apply changes'
    assert page.locator('#fullSettings').is_visible()
    assert page.locator('#syncEnrollment').is_hidden()
    assert page.locator('#fullSettings').evaluate("e=>e.closest('section')===Array.from(document.querySelectorAll('main>[data-view=settings]')).at(-1)")
    page.wait_for_function("!document.querySelector('#libraryMonitor').disabled")
    layouts[provider]=page.evaluate("""()=>['syncSection','uiSettings','serviceFooter-settings'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return [r.x,r.width,r.height]})""")
    assert page.evaluate("document.body.scrollHeight<=590")
   else:
    assert page.locator('#syncSection h2').inner_text()=='Background archiving' and page.locator('#librarySettings #libraryMonitor').is_visible()
    assert page.locator('#syncSection #librarySettings').is_visible()
    assert page.locator('#syncSection #libraryMinutes').input_value()=='5'
    page.wait_for_function("!document.querySelector('#libraryMonitor').disabled")
    assert page.locator('#libraryMonitorOnStart').is_hidden()
    inventory=page.locator('#libraryMonitor')
    originals=page.locator('#catalogOriginals')
    assert originals.is_visible() and not originals.is_checked()
    before=inventory.is_checked()
    inventory.check()
    originals.check()
    assert originals.is_checked()
    page.locator('#discardMonitoring').click()
    assert inventory.is_checked()==before and not originals.is_checked()
    assert page.locator('#discardMonitoring').is_hidden()
    assert page.locator('#syncSection #sourceHours').input_value()=='6'
    assert page.locator('#syncApply').evaluate("b=>!!(b.compareDocumentPosition(document.querySelector('#libraryMinutes')) & Node.DOCUMENT_POSITION_PRECEDING)")
    assert page.locator('#fullSettings').is_hidden()
    if provider=='chatgpt':
     assert inventory.is_checked()
     originals.check()
     page.locator('#syncApply').click()
     dialog=page.locator('#vaultActionConfirm[open]')
     dialog.wait_for()
     assert '2 eligible now out of 49' in dialog.inner_text() and 'Only the saved list of 2 files' in dialog.inner_text()
     dialog.locator('[value=cancel]').click()
     assert page.evaluate("scopeCalls.length===1 && !__ui.lib.originals")
     page.locator('#syncApply').click()
     dialog.locator('[value=confirm]').click()
     page.wait_for_function("scopeCalls.length===3 && __ui.lib.originals && !document.querySelector('#catalogOriginals').disabled")
     assert page.evaluate("""scopeCalls.map(x=>x.action).join(',')==='preview,preview,apply'
       &&scopeCalls.every(x=>x.options.provider==='chatgpt'&&x.options.v3Root==='root'&&x.options.account===__ui.scope.accountId)
       &&scopeCalls[2].options.catalogApproval==='scope-2'&&scopeCalls[2].options.desired.library.originals""")
     assert originals.is_checked()
     print('PASS ChatGPT',surface,'Q01 metadata to scoped originals, cancel and fresh approval')
   page.locator('#openTools').click();page.wait_for_function("document.body.dataset.uiView==='tools'")
   assert page.locator('#statusBar #developerMode[role=switch]').is_visible()
   assert page.locator('#serviceBack').is_visible() and page.locator('#toolsBack').is_hidden()
   assert page.locator('#developerMode').evaluate("e=>e.getBoundingClientRect().width===32&&getComputedStyle(e).appearance==='none'")
   assert not page.locator('#toolsDiagnostics').is_visible()
   if surface=='popup':assert page.locator('#fullTools').is_visible()
   page.locator('#developerMode').focus();page.keyboard.press('Space');page.wait_for_function("document.body.dataset.developerMode==='on'&& !document.querySelector('#developerMode').disabled")
   assert page.locator('#developerMode').is_checked() and page.locator('#toolsDiagnostics').is_visible()
   # The same stored preference is applied in another interface via storage event.
   page.evaluate("chrome.storage.onChanged.fire({'cae.tools.developerMode.v1':{newValue:false}},'local')")
   page.wait_for_function("document.body.dataset.developerMode==='off'")
   assert not page.locator('#developerMode').is_checked() and page.locator('#toolsDiagnostics').is_hidden()
   if surface=='options':
    page.evaluate("()=>{window.closedIds=[];chrome.tabs.getCurrent=async()=>({id:71});chrome.tabs.remove=async id=>closedIds.push(id)}")
    page.locator('#serviceBack').click()
    page.wait_for_function("closedIds.length===1")
    assert page.evaluate("closedIds[0]===71 && document.body.dataset.uiView==='tools'")
   page.locator('#openSettings').click();assert page.locator('#developerMode').is_hidden() and page.locator('.version').is_visible()
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
   assert not errors,errors
   page.close();print('PASS:',provider,surface,'common Settings, manifest version, Tools switch, keyboard and storage propagation',flush=True)
 # Stable compact cards have the same width and height in equivalent states.
 for a,c in zip(layouts['chatgpt'],layouts['claude']):
  assert all(abs(x-y)<=1 for x,y in zip(a,c)),layouts
 print('PASS: equivalent compact Settings card geometry (x, width, height)',layouts,flush=True)
 b.close()

# Isolated, manually invoked provider snapshots use a different shell.
import runpy
runpy.run_path(str(root/'tests/trial78-browser.py'))
