"""Actual Claude UI with mocked Worker and scoped Vault binding; no provider I/O."""
from pathlib import Path
import os
import ast,re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
mock=next(ast.literal_eval(n.value) for n in ast.parse((root/'tests/shared-archive-ui-browser.py').read_text()).body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='mock' for t in n.targets))
patch=r'''(()=>{let state={enabled:false,status:'paused',alarmArmed:false,enrollment:'tracked_and_new',queue:0,counts:{},events:[],scanIntervalMs:120000,settleMs:60000,lastScanMs:2100,lastScanLagMs:500,lastCaptureMs:3800,capabilities:{liveSignals:'local_navigation_hints',conversationCompletion:'unsupported'},signalCount:4,lastSignal:{at:Date.now(),entity:'workspace',reason:'route',streaming:false}};const send=chrome.runtime.sendMessage;chrome.runtime.sendMessage=async m=>{if(m.type==='CAE_ARCHIVE_JOB'&&m.kind==='monitoring'&&m.action==='apply'){mock.calls.push(m);const d=m.options.desired;state={...state,...d.chat,status:d.chat.enabled?'active':'paused',alarmArmed:d.chat.enabled};return {ok:true,result:{schema:'cae.monitoring-unit.v1',status:'complete',effective:{chat:state,library:{enabled:false}},lanes:{chat:{state:'effective'},library:{state:'effective'}}}};}if(m.kind!=='monitor')return send(m);mock.calls.push(m);if((m.type==='CAE_ARCHIVE_JOB'&&m.kind==='monitor'&&m.action==='unpause'))state={...state,enabled:true,status:'active',alarmArmed:true,enrollment:state.enrollment};if((m.type==='CAE_ARCHIVE_JOB'&&m.kind==='monitor'&&m.action==='pause'))state={...state,enabled:false,status:'paused',alarmArmed:false};return {ok:true,result:state};};})();'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CAE_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 for surface in ('panel','popup'):
  page=b.new_page(viewport={'width':390,'height':900});page.set_default_timeout(8000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  raw=(root/(surface+'.html')).read_text();scripts=re.findall(r'<script\s+src="([^"]+)"',raw)
  page.set_content(re.sub(r'<script\b[^>]*>.*?</script>|<link\b[^>]*>','',raw,flags=re.S));page.add_style_tag(content=(root/'styles.css').read_text());page.add_script_tag(content=mock);page.add_script_tag(content=patch)
  if surface=='panel':
   page.evaluate('''()=>{const previous=chrome.runtime.sendMessage;
    const blocked={typedVault:true,id:'qa0042-retry',status:'storage_error',active:true,provider:'claude',accountId:mock.scope.accountId,destination:'vault',counts:{},totalChats:1,chatsDone:0,logs:[]};
    chrome.runtime.sendMessage=async m=>{
     if(m.kind==='export'&&['inspect','retry'].includes(m.action)){
      mock.calls.push(m);
      if(m.action==='retry')blocked.status='queued';
      return {ok:true,result:{...blocked}};
     }
     return previous(m);
    };
   }''')
  # Retained snapshot retry controls belong to the earlier layout.
  page.evaluate("document.body.dataset.vaultGeneration='2'")
  for f in scripts+['lib/vault-onboarding.js','lib/trash-index.js','lib/library-store.js','ui/trash-controller.js','ui/snapshot-vault.js']:
   if f!='panel.js':page.add_script_tag(content=(root/('lib/vault.js' if f=='lib/working-access.js' else f)).read_text())
  page.evaluate('''()=>{
    if(!crypto.randomUUID)crypto.randomUUID=()=>"aaaaaaaa-bbbb-4ccc-8ddd-"+String(Math.random()).slice(2,14);
    window.showDirectoryPicker=()=>{throw Error('Unexpected picker')};
    const dir={name:'W',kind:'directory',queryPermission:async()=>'granted'};
    ChatArchiveManualStore.workingFolders=async()=>({dir,rootId:'root'});
    ChatArchiveManualStore.bind=async()=>{};ChatArchiveManualStore.clearPayload=async()=>{};
    const send=chrome.runtime.sendMessage;
    chrome.runtime.sendMessage=async m=>m.type==='CAE_WORKING_VAULT'&&m.options.passive?{ok:true,result:{rootId:'root'}}:send(m);
   }''')
  page.evaluate("""()=>{const original=CAEProviderStorageProfiles.claude,h={name:'Fixture Vault'};CAEProviderStorageProfiles.claude={...original,writer:()=>({restoreWorkspaceDirectory:async()=>h,restoreDirectory:async()=>h,permissionState:async()=>({state:'granted'})})};ChatArchiveVaultDiagnostics.appendFor=async()=>{};CAEProviderShell.start(()=>{throw Error('Unexpected legacy controller')});}""")
  page.wait_for_function("document.querySelector('#scope').textContent.includes('Fixture User')")
  page.locator('#openSettings').click();page.wait_for_function("!document.querySelector('#syncEnabled').disabled");assert page.locator('#syncApply').is_disabled()
  assert not page.locator('#syncEnabled').is_checked();assert page.locator('#syncScope').input_value()=='workspace';assert page.locator('#syncScope').is_disabled() and page.locator('#syncSources').is_disabled()
  assert not page.evaluate("mock.calls.some(m=>(m.type==='CAE_ARCHIVE_JOB'&&m.kind==='monitor'&&m.action==='enable')||m.kind==='monitoring'&&m.action==='apply')")
  enrollment='tracked' if surface=='panel' else 'tracked_and_new'
  if surface=='panel':page.locator('#syncEnrollment').select_option(enrollment)
  else:assert not page.locator('#syncEnrollment').is_visible()
  page.locator('#syncEnabled').check();assert page.locator('#syncApply').is_enabled();page.locator('#syncApply').click()
  page.wait_for_function("document.querySelector('#syncStatus').textContent.includes('active')");assert page.locator('#syncApply').is_disabled();assert page.locator('#pollingSettingsStatus').is_visible()==(surface=='panel');assert 'Monitoring enabled' in page.locator('#pollingSettingsStatus').text_content();assert page.locator('#syncApply').inner_text()=='Apply changes';assert 'every 2 min' in page.locator('#syncSection > .hint:not([id])').first.inner_text();assert 'response completion is detected by polling' in page.locator('#syncSection > .hint:not([id])').first.inner_text();assert page.locator('#widgetEnabled').is_enabled()
  assert page.evaluate("mock.calls.some(m=>m.type==='CAE_ARCHIVE_JOB'&&m.kind==='monitoring'&&m.action==='apply'&&m.options.desired.chat.enabled&&m.options.v3Root==='root'&&m.options.provider==='claude'&&m.options.account===mock.scope.accountId&&m.options.tabId===1&&m.options.desired.chat.enrollment==='"+enrollment+"')")
  if surface=='panel':
   page.locator('#modeMonitor').click();assert page.locator('#monitorDetails').is_visible();assert 'armed' in page.locator('#monitorDetails').inner_text();assert '2.10 s' in page.locator('#monitorDetails').inner_text();assert '4 received' in page.locator('#monitorDetails').inner_text();assert 'Last hint:' in page.locator('#monitorDetails').inner_text();assert page.locator('#pollingDiagnostics').is_enabled();page.locator('#syncPause').click()
  else:
   page.locator('#syncEnabled').uncheck();page.locator('#syncApply').click()
  page.wait_for_function("document.querySelector('#syncStatus').textContent.includes('paused')")
  assert page.evaluate("mock.calls.some(m=>((m.type==='CAE_ARCHIVE_JOB'&&m.kind==='monitor'&&m.action==='pause')||m.kind==='monitoring'&&m.action==='apply'&&!m.options.desired.chat.enabled)&&m.options.account===mock.scope.accountId)")
  if surface=='panel':
   page.locator('#syncPause').click()
   page.wait_for_function("document.querySelector('#syncStatus').textContent.includes('active')")
   assert page.evaluate("mock.calls.filter(m=>m.kind==='monitor'&&m.action==='unpause').length===1")
   page.locator('#retryManual').click()
   page.wait_for_function("mock.calls.some(m=>m.kind==='export'&&m.action==='retry'&&m.options.jobId==='qa0042-retry'&&m.options.account===mock.scope.accountId)")
  assert page.locator('#syncApply').is_disabled();assert not errors,errors
  page.close();print('PASS:',surface,'explicit scoped enable, enrollment and pause; unavailable controls disabled',flush=True)
 b.close()
