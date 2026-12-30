"""Synthetic two-provider shell UAT, no real accounts, API or filesystem."""
from pathlib import Path
import re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
mock=r'''(()=>{const event=()=>({ls:[],addListener(f){this.ls.push(f)},fire(...args){this.ls.forEach(f=>f(...args));}});const id='aaaaaaaa-1111-4222-8333-000000000001',org='aaaaaaaa-1111-4222-8333-000000000002',cid='aaaaaaaa-1111-4222-8333-000000000003';const s={providerId:'claude',observed:true,accountId:id+'_'+org,organizationId:org,userName:'Test User',display:'Test Organization',currentId:cid,title:'Fixture chat'};const t={id:1,windowId:1,active:true,url:'https://claude.ai/chat/'+cid};window.calls=[];window.localPrefs={};window.chrome={runtime:{getManifest:()=>({version:'0.2.2.2'}),sendMessage:async m=>{calls.push(m);return {ok:true,result:{}};}},tabs:{query:async()=>[t],get:async()=>t,onActivated:event(),onUpdated:event(),connect:()=>{const p={onMessage:event(),onDisconnect:event(),disconnect(){},postMessage(m){calls.push(m);const values={CAE_STATUS:s,CAE_GET_CHAT:{id:cid,title:'Fixture chat',source:t.url,branchNode:cid,messages:[{id:'question',role:'user',content:'Question'},{id:'answer',role:'assistant',content:'Answer'}],warnings:[]},CAE_LIST:{items:[{id:cid,title:'Fixture chat',projectId:'project',updated:'2026-12-05'}],projects:[{id:'project',name:'Fixture Project'}],complete:false},CAE_LIBRARY_INVENTORY:{items:[{id:cid,name:'Fixture.md',project:'Fixture Project',kind:'Native document',size:null}],complete:false},CAE_PROVIDER_DIAGNOSTICS:{schema:'cae.provider-diagnostics.v1',provider:'claude',scopeVerified:true,events:[{kind:'http',name:'/api/account',outcome:'ok',httpStatus:200,durationMs:1}]},CAE_CONTEXT:{account:[['User','Test User'],['Plan','N/A']],projects:[{id:'project',name:'Fixture Project',instructions:'Test instructions'}],complete:false}};queueMicrotask(()=>p.onMessage.fire({id:m.id,result:values[m.type==='CAE_GET_CURRENT_CHAT'?'CAE_GET_CHAT':m.type]}));}};return p;}},storage:{local:{get:async k=>({[k]:localPrefs[k]}),set:async o=>{Object.assign(localPrefs,o);}},session:{get:async()=>({}),set:async()=>{}},onChanged:event()},sidePanel:{open:async()=>{}}};})();'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':390,'height':900},accept_downloads=True)
 errs=[];page.on('pageerror',lambda e:errs.append(str(e)))
 for surface in ['panel','popup']:
  page.set_content(re.sub(r'<script\b[^>]*>.*?</script>|<link\b[^>]*>','',(root/(surface+'.html')).read_text(),flags=re.S));page.add_style_tag(content=(root/'styles.css').read_text());page.add_script_tag(content=mock)
  for f in ['contracts/capability-catalog.js','contracts/capabilities.js','contracts/provider.js','providers/chatgpt/capabilities.js','providers/claude/capabilities.js','providers/chatgpt/descriptor.js','providers/claude/descriptor.js','providers/registry.js','lib/export-selection.js','lib/current-conversation.js','lib/markdown-primitives.js','lib/csd-markup.js','lib/structured-document.js','lib/csd-core.js','lib/csd-preview.js','lib/markdown.js','lib/hash.js','lib/zip.js','lib/configuration-document.js','providers/claude/configuration-profile.js','providers/claude/ui-profile.js','ui/provider-view.js','lib/provider-diagnostics.js','ui/tools-service.js','contracts/pages.js','lib/page-controller.js','ui/page-views.js','ui/workspace-controller.js','ui/provider-shell.js']:
   page.add_script_tag(content=(root/f).read_text())
  page.evaluate("CAEProviderShell.start(()=>{throw Error('Legacy controller entered on Claude')})")
  page.wait_for_function("document.querySelector('#scope').textContent.includes('Claude - Test User')")
  assert page.locator('#quickVault').is_disabled();assert page.locator('#providerLogo').get_attribute('alt')=='Claude'
  with page.expect_download() as dl: page.locator('#exportCurrent').click()
  text=Path(dl.value.path()).read_text();assert 'provider: claude' in text and 'Question' in text and 'Answer' in text
  if surface=='panel':
   page.locator('#modeAll').click();page.wait_for_function("document.querySelector('#groupList').textContent.includes('Fixture chat')")
   page.locator('#selectAll').check();assert not page.locator('#exportSelected').is_disabled()
   page.locator('#modeLibrary').click();page.wait_for_function("document.querySelector('#libraryGroups').textContent.includes('Fixture.md')");assert 'N/A' in page.locator('#libraryGroups').inner_text();assert page.locator('#libraryArchive').is_disabled()
   page.locator('#modeConfiguration').click();page.locator('#configurationRefresh').click();page.wait_for_function("document.querySelector('#configurationContent').textContent.includes('Test User')");page.locator('#configurationProjects').click();assert 'Test instructions' in page.locator('#configurationContent').inner_text()
   with page.expect_download() as dl: page.locator('#configurationDownload').click()
   assert 'Test instructions' in Path(dl.value.path()).read_text()
   with page.expect_download() as dl: page.locator('#configurationDownloadAll').click()
   import zipfile
   with zipfile.ZipFile(dl.value.path()) as z: assert 'Projects.md' in z.namelist() and b'Test instructions' in z.read('Projects.md')
   page.locator('#openTools').click();assert page.locator('#toolsSupport').is_visible();assert not page.locator('#toolsDiagnostics').is_visible();assert page.locator('#reconnect').inner_text()=='Reconnect provider tab';assert not page.locator('#reviewWriterClaims').is_visible()
   with page.expect_download() as dl: page.locator('#downloadSupportReport').click()
   import json
   report=json.loads(Path(dl.value.path()).read_text());assert report['diagnosticsAvailable'] and 'providerDiagnostics' not in report
   page.locator('#developerMode').check();page.wait_for_function("document.body.dataset.developerMode==='on'");assert page.locator('#toolsDiagnostics').is_visible();assert page.evaluate("localPrefs['cae.tools.developerMode.v1']===true")
   with page.expect_download() as dl: page.locator('#downloadProviderDiagnostics').click()
   report=json.loads(Path(dl.value.path()).read_text());assert report['providerDiagnostics']['events'][0]['name']=='/api/account'
   page.locator('#developerMode').uncheck();page.wait_for_function("document.body.dataset.developerMode==='off'");assert not page.locator('#toolsDiagnostics').is_visible()
  assert not page.evaluate("calls.some(m=>/^CAE_(SYNC|MANUAL|TRASH|LIBRARY_JOB)/.test(m.type))")
 assert not errs,errs
 b.close();print('PASS: Chromium Claude Popup / Side Panel, manual Markdown, Chats, Files, Configuration, no legacy write commands')
