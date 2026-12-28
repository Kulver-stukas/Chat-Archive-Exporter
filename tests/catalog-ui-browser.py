"""Actual shared panel with a scoped, durable catalog job reply fixture."""
from pathlib import Path
import os
import ast,re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
mock=next(ast.literal_eval(n.value) for n in ast.parse((root/'tests/shared-archive-ui-browser.py').read_text()).body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='mock' for t in n.targets))
patch=r'''(()=>{let state={enabled:false,baseline_at:null,job:null,events:[]};const send=chrome.runtime.sendMessage;const notify=()=>chrome.storage.onChanged.fire({['cae.v3.catalog.monitor.'+JSON.stringify(['claude',mock.scope.accountId])]:{}},'local');mock.complete=()=>{state={enabled:true,originals:true,catalogV3:true,phase:'complete',counts:{coverage:'partial',records:4,sources:3,verified:2,eligible:2,excluded:1,failed:0,remaining:0},job:null,events:[]};notify();};chrome.runtime.sendMessage=async m=>{if(m.type==='CAE_ARCHIVE_JOB'&&['monitoring','library'].includes(m.kind)){mock.calls.push(m);if(m.options.provider!=='claude'||m.options.account!==mock.scope.accountId||m.options.tabId!==1)throw Error('Wrong scope');if(m.kind==='library'&&m.action==='preview')return {ok:true,result:{token:'reviewed',limited:true,eligible:2,allowed:2,excluded:46,total:49}};if(m.kind==='monitoring'&&m.action==='apply'){if(!m.options.desired.library.enabled||m.options.desired.chat.enabled)throw Error('Expected explicit enrollment');state={...state,enabled:true,originals:true,catalogV3:true,phase:'queued'};return {ok:true,result:{schema:'cae.monitoring-unit.v1',status:'complete',appliedOptions:m.options.optionsDraft,effective:{chat:{enabled:false,status:'disabled',alarmArmed:false,queue:0,counts:{}},library:state},lanes:{chat:{state:'effective'},library:{state:'effective'}}}};}if(m.action==='stop'){state={...state,enabled:false,enableAfter:false};}return {ok:true,result:state};}if((m.type==='CAE_ARCHIVE_JOB'&&m.kind==='monitor'&&m.action==='inspect'))return {ok:true,result:{enabled:false,status:'disabled',alarmArmed:false,queue:0,counts:{}}};return send(m);};})();'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CAE_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage']);page=b.new_page(viewport={'width':390,'height':900});page.set_default_timeout(10000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 raw=(root/'panel.html').read_text();scripts=re.findall(r'<script\s+src="([^"]+)"',raw)
 page.set_content(re.sub(r'<script\b[^>]*>.*?</script>|<link\b[^>]*>','',raw,flags=re.S));page.add_style_tag(content=(root/'styles.css').read_text());page.add_script_tag(content=mock);page.add_script_tag(content=patch)
 for f in scripts:
  if f!='panel.js':page.add_script_tag(content=(root/f).read_text())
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
 page.locator('#openSettings').click()
 page.wait_for_function("!document.querySelector('#libraryMonitor').disabled")
 assert page.locator('#libraryMonitorOnStart').is_hidden()
 assert not page.locator('#catalogOriginals').is_checked()
 page.locator('#libraryMonitor').check()
 page.locator('#catalogOriginals').check()
 page.locator('#libraryMinutes').select_option('15')
 assert page.locator('#monitorDraftStatus').inner_text()=='Unsaved changes.'
 assert not page.evaluate("mock.calls.some(m=>m.kind==='monitoring'&&m.action==='apply')")
 page.locator('#syncApply').click()
 page.wait_for_function("document.querySelector('#vaultActionDescription')?.textContent.includes('2 eligible now out of 49 records')")
 page.locator('dialog[open] [value=cancel]').click()
 assert not page.evaluate("mock.calls.some(m=>m.kind==='monitoring'&&m.action==='apply')")
 page.locator('#syncApply').click()
 page.locator('dialog[open] [value=confirm]').click()
 page.wait_for_function("mock.calls.some(m=>m.kind==='monitoring'&&m.action==='apply')")
 assert page.evaluate("mock.calls.some(m=>m.kind==='monitoring'&&m.options.optionsDraft?.libraryMinutes===15&&m.options.catalogApproval==='reviewed'&&m.options.catalogV3===true&&m.options.v3Root==='root'&&m.options.desired.library.originals===true)&&!mock.calls.some(m=>m.action==='configure')")
 page.locator('#modeMonitor').click()
 page.wait_for_function("document.querySelector('#libraryJobStatus').textContent.includes('queued')")
 page.evaluate('mock.complete()')
 page.wait_for_function("document.querySelector('#libraryJobStatus').textContent.includes('4 records')&&document.querySelector('#libraryJobStatus').textContent.includes('2/2 originals')")
 assert page.locator('#libraryStop').is_enabled()
 page.locator('#libraryStop').click()
 page.wait_for_function("document.querySelector('#libraryStop').disabled")
 assert not errors,errors
 b.close()
 print('PASS: v3 catalog Apply with opt-in bytes, scoped root, partial coverage, live Monitor update and pause')
