"""Actual Claude extension UI, mocked directory handles and scoped Worker replies.
No physical user folder or authenticated provider access."""
from pathlib import Path
import ast,re,os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
mock=next(ast.literal_eval(n.value) for n in ast.parse((root/'tests/shared-archive-ui-browser.py').read_text()).body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='mock' for t in n.targets))
patch=r'''(()=>{let n=0;const handle=(id,name,permission)=>({id,name,permission,async requestPermission(o){mock.grants++;if(o.mode!=='readwrite')throw Error('wrong mode');this.permission='granted';return 'granted';}});const remembered=handle('original','Fixture Vault','prompt'),different=handle('other','Other Vault','granted');mock.bound=null;mock.candidate=remembered;mock.pick=different;mock.grants=0;mock.binds=0;mock.picks=0;mock.monitor={enabled:false,status:'paused',alarmArmed:false,enrollment:'tracked',queue:2,counts:{saved:4},events:[],scanIntervalMs:120000,settleMs:60000};mock.job=null;window.showDirectoryPicker=async()=>{mock.picks++;return mock.pick;};mock.writer={restoreWorkspaceDirectory:async()=>mock.bound,restoreDirectory:async()=>mock.candidate,permissionState:async h=>({state:h?.permission||'no_handle'}),verifySameDirectory:async(a,b)=>{if(!a||!b||a.id!==b.id)throw Error('Different Vault directory');},rememberWorkspaceDirectory:async(a,h)=>{if(a!==mock.scope.accountId)throw Error('Wrong scope');mock.bound=h;mock.binds++;},rememberDirectory:async h=>{mock.candidate=h;},acquireLock:async()=>()=>{}};const send=chrome.runtime.sendMessage;chrome.runtime.sendMessage=async m=>{if((m.kind==='access'&&m.action==='recover')||m.type==='CAE_ARCHIVE_JOB'&&['manual','monitor'].includes(m.kind)&&m.action==='inspect'){mock.calls.push(m);if(m.options.account!==mock.scope.accountId||m.options.provider!=='claude')throw Error('wrong scope');if((m.kind==='access'&&m.action==='recover')){if(mock.monitor.enabled&&mock.monitor.lastCode==='VAULT_PERMISSION_REQUIRED')mock.monitor={...mock.monitor,status:'idle',lastCode:null,access:{worker:'granted',offscreen:'granted'}};return {ok:true,result:{monitor:mock.monitor,job:mock.job}};}return {ok:true,result:(m.type==='CAE_ARCHIVE_JOB'&&m.kind==='monitor'&&m.action==='inspect')?mock.monitor:mock.job};}return send(m);};mock.change=()=>chrome.storage.onChanged.fire({['cae.background-monitor.v1.'+JSON.stringify(['claude',mock.scope.accountId])]:{},['cae.workspace-snapshot.v1.claude.'+mock.scope.accountId]:{}},'local');})();'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CAE_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 page=b.new_page(viewport={'width':390,'height':900});page.set_default_timeout(10000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 raw=(root/'panel.html').read_text();scripts=re.findall(r'<script\s+src="([^"]+)"',raw)
 page.set_content(re.sub(r'<script\b[^>]*>.*?</script>|<link\b[^>]*>','',raw,flags=re.S));page.add_style_tag(content=(root/'styles.css').read_text());page.add_script_tag(content=mock);page.add_script_tag(content=patch)
 for f in scripts:
  if f!='panel.js':page.add_script_tag(content=(root/f).read_text())
 page.evaluate("""()=>{CAEProviderStorageProfiles.claude={...CAEProviderStorageProfiles.claude,writer:()=>mock.writer};ChatArchiveVaultDiagnostics.appendFor=async()=>{};CAEProviderShell.start(()=>{throw Error('Unexpected legacy controller')});}""")
 page.wait_for_function("document.querySelector('#vaultBadge').textContent.includes('connect to this workspace')")
 assert page.evaluate('mock.binds===0&&mock.grants===0');assert page.locator('#headerReconnect').is_visible()
 page.locator('#headerReconnect').click();page.wait_for_function("document.querySelector('#vaultBadge').textContent.endsWith('connected')&&mock.binds===1")
 assert page.evaluate("mock.grants===1&&mock.calls.some(m=>(m.kind==='access'&&m.action==='recover'))&&!mock.calls.some(m=>(m.type==='CAE_ARCHIVE_JOB'&&m.kind==='monitor'&&m.action==='enable'))")
 assert page.locator('#headerReconnect').is_hidden()
 page.evaluate("mock.monitor={...mock.monitor,enabled:true,status:'running',alarmArmed:true};mock.change()")
 page.wait_for_function("document.querySelector('#activityBadge').textContent==='REC'")
 page.evaluate("mock.monitor={...mock.monitor,status:'waiting',lastCode:'VAULT_PERMISSION_REQUIRED',access:{worker:'prompt',offscreen:'granted'}};mock.change()")
 page.wait_for_function("document.querySelector('#vaultBadge').textContent.includes('background access needs repair')")
 page.evaluate("mock.monitor={...mock.monitor,enabled:false,status:'paused',alarmArmed:false};mock.change()")
 page.wait_for_function("document.querySelector('#vaultBadge').textContent.endsWith('connected')")
 assert page.locator('#headerReconnect').is_hidden()
 page.evaluate("mock.monitor={...mock.monitor,enabled:true,status:'waiting',alarmArmed:true};mock.change()")
 page.wait_for_function("document.querySelector('#vaultBadge').textContent.includes('background access needs repair')")
 page.locator('#headerReconnect').click()
 page.wait_for_function("document.querySelector('#vaultBadge').textContent.endsWith('connected')")
 assert page.evaluate("mock.picks===0&&mock.grants===1&&mock.binds===1&&mock.calls.some(m=>(m.kind==='access'&&m.action==='recover')&&m.options.account===mock.scope.accountId)")
 page.evaluate("mock.monitor={...mock.monitor,status:'waiting',lastCode:'VAULT_PERMISSION_REQUIRED'};mock.bound.permission='prompt';mock.change();window.dispatchEvent(new Event('focus'))")
 page.wait_for_function("document.querySelector('#activityBadge').textContent==='ATT'&&document.querySelector('#vaultBadge').textContent.includes('confirmation required')")
 page.locator('#openSettings').click();page.wait_for_function("!document.querySelector('#pickFolder').disabled")
 page.locator('#pickFolder').click();page.wait_for_function("document.querySelector('#status').textContent.includes('Different Vault directory')")
 assert page.evaluate("mock.bound.id==='original'&&mock.binds===1")
 page.evaluate("mock.pick={id:'original',name:'Fixture Vault',permission:'granted'}")
 page.locator('#pickFolder').click();page.wait_for_function("mock.binds===2&&document.querySelector('#vaultBadge').textContent.endsWith('connected')")
 assert page.evaluate("mock.monitor.enabled&&mock.monitor.queue===2&&mock.monitor.counts.saved===4&&mock.monitor.enrollment==='tracked'")
 page.wait_for_function("document.querySelector('#activityBadge').textContent==='IDLE'")
 assert page.locator('#headerReconnect').is_hidden();assert not errors,errors
 b.close();print('PASS: remembered candidate requires explicit binding; grant/repair, original-directory guard, live status in Current, same-root reconnect, monitoring state retained')
