"""Actual provider controllers and Tools UI with synthetic APIs; no provider network or Vault writes."""
from pathlib import Path
import ast, json, re, tempfile, zipfile
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
claude=next(ast.literal_eval(n.value) for n in ast.parse((root/'tests/shared-archive-ui-browser.py').read_text()).body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='mock' for t in n.targets))
patch=r'''(()=>{
 const scope=window.__ui?.scope||mock.scope, calls=window.__ui?.rpc||mock.calls;
 window.csdFixture={scope,calls,hold:false,pending:null};
 const original=chrome.tabs.connect;
 chrome.tabs.connect=(...args)=>{const port=original(...args),post=port.postMessage;port.postMessage=m=>{
  if(m.type!=='CAE_GET_CHAT')return post(m);
  calls.push(m);const id=m.chat.id,reply=()=>port.onMessage.fire({id:m.id,result:{id,title:'CSD fixture',source:'https://example.org/chat',branchNode:'a',messages:[{id:'q',role:'user',content:'Question'},{id:'t',role:'thinking',content:'Provider summary'},{id:'a',role:'assistant',content:'## Heading\n\n[reference](https://example.org/a)\n\n<img src="https://example.org/track">',attachments:[{key:'f',name:'Report.pdf',origin:'generated'}],structuredBlocks:[{type:'markdown',text:'## Heading\n\n[reference](https://example.org/a)\n\n<img src="https://example.org/track">'},{type:'native_document',kind:'artifact',title:'Notes',format:'markdown',text:'Captured document',providerDocumentId:'doc'}]}],warnings:[]}});
  if(csdFixture.hold)csdFixture.pending=reply;else queueMicrotask(reply);
 };return port;};
 if(!crypto.randomUUID)crypto.randomUUID=()=>"aaaaaaaa-bbbb-4ccc-8ddd-"+String(Math.random()).slice(2,14);
})();'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 for provider in ('chatgpt','claude'):
  for surface in ('panel','popup'):
   page=b.new_page(viewport={'width':390,'height':900},accept_downloads=True);page.set_default_timeout(10000)
   errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   raw=(root/(surface+'.html')).read_text();scripts=re.findall(r'<script\s+src="([^"]+)"',raw)
   page.set_content(re.sub(r'<script\b[^>]*>.*?</script>|<link\b[^>]*>','',raw,flags=re.S));page.add_style_tag(content=(root/'styles.css').read_text())
   page.add_script_tag(content=(root/'tests/ui-fixtures.js').read_text() if provider=='chatgpt' else claude);page.add_script_tag(content=patch)
   for f in scripts:
    if f=='panel.js':continue
    if provider=='chatgpt' and f in ('lib/vault.js','lib/manual-store.js','lib/library-store.js'):continue
    page.add_script_tag(content=(root/f).read_text())
   if provider=='claude':
    page.evaluate("""()=>{const original=CAEProviderStorageProfiles.claude;CAEProviderStorageProfiles.claude={...original,writer:()=>({restoreWorkspaceDirectory:async()=>null,restoreDirectory:async()=>null,permissionState:async()=>({state:'no_handle'})})};ChatArchiveVaultDiagnostics.appendFor=async()=>{};}""")
   else:page.evaluate('ChatArchiveVaultDiagnostics.appendFor=async()=>{}')
   page.add_script_tag(content=(root/'panel.js').read_text())
   page.wait_for_function("document.querySelector('#scope').textContent.includes('"+('Test workspace' if provider=='chatgpt' else 'Fixture User')+"')")
   # Normal format selection is not gated by Developer mode. ChatGPT sends
   # the frozen format into its durable job; Claude downloads a real document.
   page.locator('#exportMenuToggle').click()
   page.locator('#exportContentMenu [data-document-format]').select_option('json')
   assert page.locator('#folderSection [data-document-format]').input_value()=='json'
   page.keyboard.press('Escape')
   if page.locator('#exportContentMenu').is_visible():page.locator('#exportMenuToggle').click()
   page.wait_for_function("document.querySelector('#exportCurrent').textContent.includes('JSON')")
   if provider=='chatgpt':
    page.locator('#exportCurrent').click();page.wait_for_function("__ui.calls.some(x=>(x.type==='CAE_ARCHIVE_JOB'&&x.kind==='manual'&&x.action==='submit'))")
    assert page.evaluate("__ui.calls.find(x=>(x.type==='CAE_ARCHIVE_JOB'&&x.kind==='manual'&&x.action==='submit')).options.documentFormat")=='json'
    page.evaluate("finishUIManual();chrome.storage.onChanged.fire({'cae.manual-status.v2':{newValue:__ui.manual}},'local')")
    if surface=='panel':page.locator('#modeCurrent').click()
   else:
    with page.expect_download() as normal:page.locator('#exportCurrent').click()
    normal_path=Path(normal.value.path());assert normal.value.suggested_filename.endswith('.zip')
    with zipfile.ZipFile(normal_path) as nz:
     ndoc=json.loads(nz.read(next(n for n in nz.namelist() if n.endswith('.csd.json'))))
     assert ndoc['schema']=='cae.structured-document.v1' and ndoc['identity']['providerId']=='claude'
     assert 'Captured document' in json.dumps(ndoc)
   page.locator('#exportMenuToggle').click();page.locator('#exportContentMenu [data-document-format]').select_option('html');page.keyboard.press('Escape')
   if page.locator('#exportContentMenu').is_visible():page.locator('#exportMenuToggle').click()
   page.wait_for_function("document.querySelector('#exportCurrent').textContent.includes('HTML')")
   if provider=='chatgpt':
    n=page.evaluate("__ui.calls.filter(x=>(x.type==='CAE_ARCHIVE_JOB'&&x.kind==='manual'&&x.action==='submit')).length")
    page.locator('#exportCurrent').click();page.wait_for_function("__ui.calls.filter(x=>(x.type==='CAE_ARCHIVE_JOB'&&x.kind==='manual'&&x.action==='submit')).length>"+str(n))
    assert page.evaluate("__ui.calls.filter(x=>(x.type==='CAE_ARCHIVE_JOB'&&x.kind==='manual'&&x.action==='submit')).at(-1).options.documentFormat")=='html'
    page.evaluate("finishUIManual();chrome.storage.onChanged.fire({'cae.manual-status.v2':{newValue:__ui.manual}},'local')")
    if surface=='panel':page.locator('#modeCurrent').click()
   else:
    with page.expect_download() as normal:page.locator('#exportCurrent').click()
    with zipfile.ZipFile(normal.value.path()) as nz:
     nhtml=nz.read(next(n for n in nz.namelist() if n.endswith('.html'))).decode()
     assert '<details class="thinking">' in nhtml and '<h2>Answer</h2>' in nhtml and 'Captured document' in nhtml
   page.locator('#openTools').click();assert not page.locator('#downloadCurrentCSD').is_visible()
   page.locator('#developerMode').check();page.wait_for_function("document.body.dataset.developerMode==='on'");assert page.locator('#downloadCurrentCSD').is_visible()
   before=page.evaluate('csdFixture.calls.length')
   with page.expect_download() as dl:page.locator('#downloadCurrentCSD').click()
   with zipfile.ZipFile(dl.value.path()) as z:
    assert z.testzip() is None and set(z.namelist())=={'conversation.csd.json','conversation.html'}
    doc=json.loads(z.read('conversation.csd.json'));html=z.read('conversation.html').decode()
    assert doc['identity']['providerId']==provider and doc['resourceCapture']=='metadata_only';assert len(doc['messages'])==3
    assert 'Captured document' in html and 'Provider summary' in html and 'not_requested' in html
    assert len(doc['sections'])==2 and doc['identity']['workspaceId']==page.evaluate('csdFixture.scope.accountId')
    assert not page.evaluate('csdFixture.calls.slice('+str(before)+').some(m=>m.type==="CAE_RESOURCE_READ")')
    with tempfile.TemporaryDirectory() as td:
     f=Path(td)/'preview.html';f.write_text(html,encoding='utf-8');preview=b.new_page();network=[];preview.on('request',lambda r:network.append(r.url));preview.set_content(f.read_text(encoding="utf-8"))
     assert preview.locator('article.turn').count()==1 and preview.locator('.message-part').count()==3 and preview.locator('details.thinking:not([open])').count()==1 and preview.locator('script,img').count()==0
     assert all(not u.startswith(('http:','https:')) for u in network)
     assert preview.locator('a[href^="#"]').count()>0
     assert preview.evaluate("Array.from(document.querySelectorAll('a[href^=\"#\"]')).every(a=>document.getElementById(a.getAttribute('href').slice(1)))")
     preview.close()
   if surface=='panel':
    # The current conversation changes while the provider read is held.
    page.evaluate('csdFixture.hold=true');page.locator('#downloadCurrentCSD').click();page.wait_for_function('!!csdFixture.pending');page.evaluate("csdFixture.scope.currentId='bbbbbbbb-1111-4222-8333-000000000099';csdFixture.pending()")
    page.wait_for_function("document.querySelector('#status').textContent.includes('CSD preview not exported')")
   assert not errors,errors
   page.close();print('PASS:',provider,surface,'Ordinary JSON/HTML, Developer mode, same-snapshot ZIP, no automatic remote HTML load, scoped read' + (', rejects changed conversation' if surface=='panel' else ''),flush=True)
 b.close()
