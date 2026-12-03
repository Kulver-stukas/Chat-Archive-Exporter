"""Chromium smoke test with synthetic provider scope and real OPFS, on a temporary origin."""
from pathlib import Path
import mimetypes, os, sys, subprocess, tempfile, zipfile
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as t,sync_playwright() as p:
 package=Path(t)/'runtime.zip'
 subprocess.run([sys.executable,str(root/'tools/package_store.py'),str(package)],check=True)
 ext=Path(t)/'ext'
 with zipfile.ZipFile(package) as archive:
  archive.extractall(ext)
 js=ext/'panel.js';src=js.read_text();i=src.rindex('  applyModeView(state.mode);')
 js.write_text(src[:i]+'''  globalThis.testScope=async(dir,account)=>{
   state.directory=dir;state.vaultPermission='granted';state.currentContextPending=false;
   state.scope={observed:true,accountId:account,display:'Browser test'};state.syncLoaded=true;
   uiView='tools';applyModeView(state.mode);await refreshOnboarding(dir,account,true);
  };
  globalThis.testIndicator=(sync)=>{state.sync=sync;state.syncLoaded=true;state.libraryStatusAccount=state.scope.accountId;uiRefresh();};
'''+src[i:])
 b=p.chromium.launch(executable_path=os.environ.get('CAE_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
 ctx=b.new_context();ctx.set_default_timeout(7000)
 ctx.add_init_script(path=str(root/'tests/ui-fixtures.js'))
 def serve(route):
  path=ext/route.request.url.split('https://cae.test/',1)[1].split('?',1)[0]
  route.fulfill(path=str(path),content_type=mimetypes.guess_type(str(path))[0] or 'text/plain') if path.is_file() else route.fulfill(status=404,body='')
 ctx.route('https://cae.test/**',serve)
 page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('https://cae.test/panel.html');page.wait_for_function('typeof testScope==="function"')
 page.wait_for_timeout(400)
 page.evaluate("""async()=>{
  const V=ChatArchiveVault,acct='workspace-browser-test',dir=await navigator.storage.getDirectory();
  const write=async(path,value)=>{const {dir:h,filename}=await V.parentDirectory(dir,path,true);const f=await h.getFileHandle(filename,{create:true});const w=await f.createWritable();await w.write(value);await w.close();};
  const p=await V.resolveWorkspacePrefix(dir,'ChatGPT/Test',acct),unlock=await V.acquireLock();let guard;
  try{guard=await V.acquireVaultGuard(dir,unlock,{workspaceId:acct,operation:'legacy_import'});const store=await V.openStore(dir,{requireGuard:true});await store.useWorkspace(p,acct);await ChatArchiveVaultOnboarding.mark(dir,acct,p,'completed');}finally{try{await guard?.();}finally{unlock();}}
  const original='ChatGPT/Workspace '+acct.slice(0,8);
  await write(original+'/.workspace.json',JSON.stringify({schema:'cae.workspace-chats.v1',account_id:acct,chats:{}}));
  await write(original+'/old.txt','first');
  const ledger={schema:V.storage.workspaceSchema,account_id:acct,chats:{'chat-archived-01':{conversation_id:'chat-archived-01',path:p+'/Deleted/Chats/history.md',title:'Example trash chat',bytes:12,sha256:'a'.repeat(64),deletion_evidence:'user_confirmed',deleted_observed_at:new Date().toISOString()}}};
  await write(V.workspaceIndexPath(p),JSON.stringify(ledger));
  globalThis.testEdit=()=>write(original+'/old.txt','other');
  await testScope(dir,acct);return p;}""")
 assert page.locator('#checkRetained').inner_text()=='Record current v1 baseline'
 assert not page.locator('#openMigrationAssistant').evaluate("e=>e.classList.contains('primary')")
 page.locator('#checkRetained').click();page.wait_for_function("document.querySelector('#retainedStatus').textContent.includes('First baseline recorded')",timeout=9000)
 page.locator('#checkRetained').click();page.wait_for_function("document.querySelector('#retainedStatus').textContent.includes('matches the recorded baseline')")
 page.evaluate('testEdit()');page.locator('#checkRetained').click();page.wait_for_function("document.querySelector('#openMigrationAssistant').classList.contains('primary')")
 page.locator('#trashView summary').click();page.wait_for_function("document.querySelector('#trashList').textContent.includes('Example trash chat')")
 for theme in ['light','dark']:
  page.emulate_media(color_scheme=theme)
  for code,sync in [('WAIT',dict(enabled=True,status='manual_export',writerIssue='busy',pendingWrites=True)),('ATT',dict(enabled=True,status='permission_required')),('REC',dict(enabled=True,status='running')),('IDLE',dict(enabled=True,status='idle')),('MAN',dict(enabled=False,status='disabled'))]:
   page.evaluate('(s)=>testIndicator(s)',sync);assert page.locator('#activityBadge').inner_text()==code
   if code in ['IDLE','MAN']:
    color='rgb(34, 126, 73)' if code=='IDLE' else 'rgb(88, 99, 107)'
    assert page.locator('#activityBadge').is_visible()
    assert page.locator('#activityBadge').evaluate("el=>getComputedStyle(el).backgroundColor")==color
    assert page.locator('#appIcon').get_attribute('src').endswith('cae-idle-32.png' if code=='IDLE' else 'cae-base-32.png')
   assert page.locator('#appIcon').evaluate('e=>e.complete && e.naturalWidth>0') or page.locator('#appIcon').evaluate('e=>e.decode().then(()=>e.naturalWidth>0)')
 page.add_script_tag(content="""const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=attach.call(this,o);if(this.id==='cae-monitor-widget')window.testWidgetRoot=r;return r;};""")
 page.add_script_tag(content=(ext/'lib/content-runtime.js').read_text())
 widget=(ext/'ui/widget.js').read_text()
 i=widget.rindex('});')
 page.add_script_tag(content=widget[:i]+"globalThis.testWidgetRender=render;"+widget[i:])
 page.evaluate("chrome.runtime.onMessage.fire({type:'CAE_UI_WIDGET_SHOW'},{id:chrome.runtime.id},()=>{})")
 page.wait_for_function("!!window.testWidgetRoot")
 for theme in ['light','dark']:
  page.emulate_media(color_scheme=theme)
  for status,code in [('permission_required','ATT'),('manual_export','WAIT'),('running','REC'),('idle','IDLE'),('disabled','MAN')]:
   value=page.evaluate("""s=>{const a=CAEUIState.activity(null,null,{enabled:s!=='disabled',status:s,writerIssue:'busy',pendingWrites:true});testWidgetRender({verified:true,label:a.label,badge:a.code,symbol:a.symbol,badgeColor:a.color});return testWidgetRoot.getElementById('widgetBadge').textContent;}""",status)
   assert value.endswith(code)
   if code in ['IDLE','MAN']:
    color=page.evaluate("getComputedStyle(testWidgetRoot.getElementById('widgetBadge')).backgroundColor")
    assert color==('rgb(34, 126, 73)' if code=='IDLE' else 'rgb(88, 99, 107)')
 assert not errors,errors
 print('PASS: Chromium panel and widget with synthetic runtime and real OPFS, older completion marker, first baseline, unchanged / same-size changed, Trash listing, ATT/STOP/REC and green IDLE / grey MAN in both themes.')
 ctx.close()
