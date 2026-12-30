"""Render the shipped HTML/CSS/controller in Chromium with synthetic account/Vault data."""
from pathlib import Path
import os,re,json
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
# Keep Vault dialog qualification independent of subsequent navigation assertions.
import runpy
runpy.run_path(str(root/'tests/vault-dialog-browser.py'),run_name='__main__')
runpy.run_path(str(root/'tests/ui-context-browser.py'),run_name='__main__')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CAE_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':420,'height':840})
    def serve(route):
        rel=route.request.url.split('https://cae.test/',1)[1].split('?')[0]
        f=root/rel
        if not f.is_file():return route.fulfill(status=404,body='')
        content=f.read_bytes()
        if f.suffix=='.html':content=re.sub(rb'<script\b[^>]*>.*?</script>|<link\b[^>]*>',b'',content,flags=re.S)
        return route.fulfill(body=content,content_type='image/png' if f.suffix=='.png' else 'text/html')
    context.route('https://cae.test/**',serve)
    def page(surface,width,integrated=True):
        pg=context.new_page();pg.set_viewport_size({'width':width,'height':840});pg.set_default_timeout(5000)
        errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
        pg.set_content(re.sub(r'<script\b[^>]*>.*?</script>|<link\b[^>]*>', '', (root/(surface+'.html')).read_text(), flags=re.S))
        pg.add_script_tag(content='if(!crypto.randomUUID)crypto.randomUUID=()=>"aaaaaaaa-bbbb-cccc-dddd-"+String(Math.random()).slice(2,14);')
        pg.add_style_tag(content=(root/'styles.css').read_text())
        for f in re.findall(r'<script src="([^"]+)"', (root/(surface+'.html')).read_text()):
            if f=='panel.js':continue
            pg.add_script_tag(content=(root/('lib/vault.js' if f=='lib/working-access.js' else f)).read_text())
        for f in ['lib/vault-onboarding.js','lib/trash-index.js','lib/library-store.js','ui/trash-controller.js','ui/snapshot-vault.js']:
            pg.add_script_tag(content=(root/f).read_text())
        pg.add_script_tag(content=(root/'tests/ui-fixtures.js').read_text()+'''
          ChatArchiveVaultOnboarding={...ChatArchiveVaultOnboarding,inspect:async()=>({state:'v2',legacy_state:'absent'})};
          ChatArchiveVault.registeredWorkspace=async()=>({prefix:'ChatGPT/Workspace_Test'});
          ChatArchiveVault.workspaceIndexPath=p=>p+'/.cae/chats.json';
          ChatArchiveVault.validPath=p=>typeof p==='string'&&p.startsWith('ChatGPT/');
          __ui.trashId='dddddddd-1111-2222-3333-444444444444';
          __ui.trashChat={conversation_id:__ui.trashId,title:'Deleted chat',path:'ChatGPT/Workspace_Test/Deleted/Chats/_Unassigned/Deleted chat.md',original_path:'ChatGPT/Workspace_Test/_Unassigned/Deleted chat.md',bytes:4,sha256:'a'.repeat(64),deleted_observed_at:'2026-12-02T12:00:00Z',deletion_evidence:'presumed_deleted'};
          __ui.trashFile={name:'Deleted picture.png',file_id:'file_0001',path:'ChatGPT/Workspace_Test/Deleted/Files/_Library/Deleted picture.png',original_path:'ChatGPT/Workspace_Test/_Library/Deleted picture.png',bytes:4,sha256:'b'.repeat(64),deleted_at:'2026-12-02T12:01:00Z',deletion_evidence:'presumed_deleted'};
          ChatArchiveVault.readJson=async()=>({schema:'cae.chats.v2',account_id:__ui.scope.accountId,created_at:'2026-12-01',chats:{[__ui.trashId]:__ui.trashChat}});
          ChatArchiveVault.readIndex=async()=>({sources:{[__ui.scope.accountId+'|library:file_0001']:__ui.trashFile}});
          ChatArchiveVault.inspectTransactions=async()=>({complete:true,counts:{committed:1,aborted:0,unresolved:0,invalid:0}});
          ChatArchiveVault.inspectWriterClaims=async()=>[];ChatArchiveVault.writerClaimSummary=()=>({count:0});
          ChatArchiveVault.writerDiagnostics=async()=>({schema:"cae.writer-diagnostics.v1",claims:[],history:[]});
          __ui.sync={enabled:true,status:'idle',scope:'active',monitoring:{last_complete_chat_scan:'2026-12-02T12:00:00Z',next_chat_scan:1796213700000,inventory_status:'complete',missing_candidates:1,absence_counts:[1,0,0],scheduler_history:[{status:'idle'}],lifecycle_history:[]}};
          __ui.items[0].title='Long prompt '.repeat(100);
          chrome.runtime.getManifest=()=>({version:'0.2.0.29',version_name:'0.2.0 rev.7.3'});
          CAEPortablePreferences={...CAEPortablePreferences,read:async()=>({}),write:async()=>{}};
          ChatArchiveVault.restoreDirectory().then(d=>{d.isSameEntry=async other=>d===other;});
          ChatArchiveVault.deadline=async p=>p;
          const C=CAEConfigurationDocument,F=CAEConfigurationProfiles.chatgpt,A=__ui.scope.accountId;
          const raw={schema:'cae.workspace-configuration.v1',active_scope:{account_id:A},captured_at:'2026-12-03T12:00:00Z',schedules:{complete:true,status:'complete',items:[{id:'sample',title:'Example scheduled task',prompt:'Exact saved task instructions',schedule:'DTSTART;TZID=America/New_York:20261203T080000\\nRRULE:FREQ=DAILY',is_enabled:true}]}};
          CAEConfigurationReader={...CAEConfigurationReader,load:async()=>({account:A,accountData:null,accountDoc:C.doc('Account',A,null,[]),workspaceAvailable:true,workspaceDoc:F.workspaceModel(raw,A),schedulesDoc:F.schedulesModel(raw,A),projects:[],warnings:[]})};

        ''')
        if integrated:
            pg.evaluate("""()=>{
              window.sent=[];window.evidenceReads=[];
              const dir={name:'W',kind:'directory',queryPermission:async()=>'granted'};
              window.showDirectoryPicker=()=>{throw Error('unexpected picker')};
              ChatArchiveManualStore.workingFolders=async()=>({dir,rootId:'root'});
              ChatArchiveManualStore.clearPayload=async()=>{};
              const send=chrome.runtime.sendMessage;
              chrome.runtime.sendMessage=async m=>{
                if(m.kind==='monitoring'&&m.action==='apply'&&m.options.desired.chat.enabled&&m.options.v3Root!=='root')throw Error('Missing v3 pin');
                if(m.type!=='CAE_WORKING_VAULT')return send(m);
                if(m.options.passive)return {ok:true,result:{rootId:'root'}};
                if(m.options.action==='chatEvidence'){
                  const {rootId,ids,provider,account,archive}=m.options;
                  evidenceReads.push(rootId==='root'&&provider==='chatgpt'&&account===__ui.scope.accountId&&
                    !archive&&Array.isArray(ids)&&ids.length>0&&ids.length<=32&&new Set(ids).size===ids.length);
                  return {ok:true,result:{schema:'cae.chat-evidence.v1',rootId,rows:ids.map(id=>({id,state:'missing'}))}};
                }
                sent.push(m.options);
                return {ok:true,result:{job:'job',state:'queued',total:m.options.ids?.length||1}};
              };
            }""")
        # Historical controls and journal fixtures require the legacy layout.
        pg.evaluate("document.body.dataset.vaultGeneration='2'")
        pg.add_script_tag(content=(root/'panel.js').read_text());pg.wait_for_function("document.querySelector('#scope').textContent.includes('Test workspace')")
        return pg,errors
    pg,err=page('popup',392)
    assert pg.locator('#exportCurrent').is_visible() and pg.locator('#quickVault').is_visible()
    assert not pg.locator('#inventorySection').is_visible() and not pg.locator('#navActivity').is_visible()
    for name in ['Settings','Tools','Trash']:
        assert pg.locator('#open'+name).is_visible()
    for id,mode in [('openChats','all'),('openFiles','library'),('openPanelConfiguration','configuration'),('openPanelMonitor','monitor')]:
        pg.locator('#'+id).click();pg.wait_for_function('(mode)=>__ui.session["cae.ui.intent.1"]?.mode===mode',arg=mode)
    for name,mode in [('Settings','settings'),('Tools','tools'),('Trash','trash')]:
        pg.locator('#open'+name).click();pg.wait_for_function('(mode)=>document.body.dataset.uiView===mode',arg=mode)
        link=pg.locator('#full'+name);assert link.is_visible();link.click();pg.wait_for_function('(mode)=>__ui.session["cae.ui.intent.1"]?.mode===mode',arg=mode)
        pg.locator('#open'+name).click()
    pg.locator('#openSettings').click()
    pg.wait_for_function("!document.querySelector('#libraryMonitor').disabled && !document.querySelector('#syncEnabled').disabled")
    assert pg.locator('#syncSection h2').inner_text()=='Background archiving'
    assert pg.locator('#syncSection #libraryMonitor').is_visible()
    assert pg.locator('#statusBar #serviceBack').is_visible()
    assert pg.locator('#syncScope').is_hidden()
    assert pg.locator('.version').inner_text().endswith('rev.7.3 (0.2.0.29)')
    assert pg.locator('#fullSettings').evaluate("e=>e.closest('section')===Array.from(document.querySelectorAll('main>[data-view=settings]')).at(-1)")
    assert pg.evaluate("document.body.scrollHeight <= 590")
    initial=pg.evaluate("__ui.calls.filter(x=>(x.type==='CAE_ARCHIVE_JOB'&&['library','monitoring'].includes(x.kind)&&['monitor','apply'].includes(x.action))||(x.type==='CAE_ARCHIVE_JOB'&&x.kind==='monitor'&&x.action==='pause')).length")
    pg.locator('#syncEnabled').uncheck();pg.locator('#libraryMonitor').check()
    pg.wait_for_function("!document.querySelector('#syncApply').disabled")
    assert pg.evaluate("__ui.calls.filter(x=>(x.type==='CAE_ARCHIVE_JOB'&&['library','monitoring'].includes(x.kind)&&['monitor','apply'].includes(x.action))||(x.type==='CAE_ARCHIVE_JOB'&&x.kind==='monitor'&&x.action==='pause')).length")==initial
    pg.locator('#syncApply').click()
    pg.wait_for_function("__ui.sync.enabled===false && __ui.lib.enabled===true")
    pg.wait_for_function("document.querySelector('#status').textContent.includes('Monitoring settings applied')")
    # Reverse combined operation; no request may escape the staged form.
    initial=pg.evaluate("__ui.calls.filter(x=>(x.type==='CAE_ARCHIVE_JOB'&&['library','monitoring'].includes(x.kind)&&['monitor','apply'].includes(x.action))||(x.type==='CAE_ARCHIVE_JOB'&&x.kind==='monitor'&&x.action==='enable')).length")
    pg.locator('#syncEnabled').check();pg.locator('#libraryMonitor').uncheck()
    pg.wait_for_function("!document.querySelector('#syncApply').disabled")
    assert pg.evaluate("__ui.calls.filter(x=>(x.type==='CAE_ARCHIVE_JOB'&&['library','monitoring'].includes(x.kind)&&['monitor','apply'].includes(x.action))||(x.type==='CAE_ARCHIVE_JOB'&&x.kind==='monitor'&&x.action==='enable')).length")==initial
    pg.locator('#syncApply').click()
    pg.wait_for_function("__ui.sync.enabled===true && __ui.lib.enabled===false")
    pg.wait_for_function("document.querySelector('#status').textContent.includes('Monitoring settings applied')")
    # A successful Chat pause plus failed Library request is not atomic.
    # The rejected lane stays disabled and can be retried independently.
    pg.evaluate("__ui.rejectLibraryMonitor=true")
    pg.locator('#syncEnabled').uncheck();pg.locator('#libraryMonitor').check()
    pg.locator('#syncApply').click()
    pg.wait_for_function("__ui.sync.enabled===false && __ui.lib.enabled===false && document.querySelector('#status').textContent.includes('FIXTURE_LIBRARY_REJECTED')")
    pg.evaluate("__ui.rejectLibraryMonitor=false")
    if not pg.locator('#libraryMonitor').is_checked():pg.locator('#libraryMonitor').check()
    pg.wait_for_function("!document.querySelector('#syncApply').disabled")
    pg.locator('#syncApply').click()
    pg.wait_for_function("__ui.sync.enabled===false && __ui.lib.enabled===true")
    pg.locator('#serviceBack').click();assert pg.locator('#exportCurrent').is_visible()
    assert not err,err
    pg.close()
    pa,err=page('panel',320)
    pa.locator('#modeAll').click();pa.wait_for_function("document.querySelector('#groupList').textContent.includes('Archived (OpenAI)')")
    pa.evaluate("document.querySelector('#chatArchiveHint').classList.remove('hidden');document.querySelector('#chatArchiveHint').textContent='Provider inventory incomplete.'")
    pa.wait_for_function("document.querySelector('#sectionNotice').textContent.includes('Provider inventory incomplete.')")
    assert pa.locator('#chatArchiveHint').is_hidden() and pa.locator('#sectionNotice .notice-error').is_visible()
    for name,section in [('Settings','vaultSettings'),('Tools','toolsConnection'),('Trash','trashSection')]:
        pa.locator('#open'+name).click();assert pa.locator('#'+section).is_visible();assert not pa.evaluate('__ui.opens.length')
        if name=='Settings':
            assert pa.locator('#syncScope option').all_text_contents()==['Active and finishing conversations','All workspace conversations']
            pa.wait_for_function("['current','new'].includes(document.querySelector('#syncEnrollment').dataset.checkpointView)")
            assert pa.locator('#syncEnrollment option').all_text_contents()==['Already saved in Vault','Saved + newly created','All conversations']

    pa.wait_for_function("document.querySelectorAll('#trashList li').length===2 && !document.querySelector('#trashSelectAll').disabled")
    assert pa.locator('#trashList summary').all_text_contents()==['File · Deleted picture.png','Chat · Deleted chat']
    assert not pa.locator('#trashList details').first.locator('p').is_visible()
    pa.locator('#trashList summary').first.click();assert pa.locator('#trashList details').first.locator('p').is_visible()
    pa.locator('#trashSelectAll').check();assert pa.locator('#trashSelectedCount').inner_text()=='2 selected'
    pa.locator('#deleteTrashSelected').click();assert pa.locator('#trashConfirm').is_visible();assert pa.locator('#trashConfirmCount').inner_text().startswith('2 selected');pa.locator('#trashConfirm [value=cancel]').click();assert not pa.locator('#trashConfirm').is_visible();assert pa.locator('#trashSelectedCount').inner_text()=='2 selected'
    pa.locator('#deleteTrashSelected').click();assert pa.locator('#trashConfirm [value=cancel]').evaluate('e=>document.activeElement===e');pa.keyboard.press('Escape');assert not pa.locator('#trashConfirm').is_visible();assert pa.locator('#trashSelectedCount').inner_text()=='2 selected'
    pa.locator('#reloadTrash').click();pa.wait_for_function("!document.querySelector('#trashSelectAll').disabled");assert pa.locator('#trashSelectAll').is_checked()
    pa.locator('#modeAll').click();assert pa.locator('#allSection').is_visible()
    pa.locator('#modeCurrent').click();pa.wait_for_function("document.querySelector('#currentTitle').textContent.length>500")
    assert pa.locator('#currentTitle').evaluate("e=>getComputedStyle(e).whiteSpace==='nowrap'&&getComputedStyle(e).textOverflow==='ellipsis'&&e.scrollWidth>e.clientWidth")
    pa.locator('#modeConfiguration').click();pa.locator('#configurationSchedules').click()
    pa.wait_for_function("document.querySelector('#configurationContent').textContent.includes('Example scheduled task')")
    pa.locator('#configurationContent details summary').first.click()
    assert pa.locator('#configurationContent').get_by_text('Exact saved task instructions',exact=True).is_visible()
    assert pa.locator('#configurationContent').get_by_text('Daily',exact=True).is_visible()
    pa.locator('#openTools').click();assert pa.locator('#toolsSupport').is_visible();assert pa.locator('#reviewWriterClaims').is_visible();assert pa.locator('#toolsIntegrity').is_visible();assert not pa.locator('#toolsDiagnostics').is_visible();assert pa.locator('#reconcileWriterReceipts').is_visible()
    assert not pa.evaluate("__ui.local['cae.writer-diagnostics.enabled.v1']===true")
    pa.locator('#developerMode').check();pa.wait_for_function("document.body.dataset.developerMode==='on'");assert pa.locator('#toolsDiagnostics').is_visible();assert not pa.evaluate("__ui.local['cae.writer-diagnostics.enabled.v1']===true")
    assert pa.evaluate("__ui.local['cae.tools.developerMode.v1']===true")
    pa.locator('#writerTraceEnabled').check()
    assert pa.evaluate("__ui.local['cae.writer-diagnostics.enabled.v1']") is True
    with pa.expect_download() as claim:
        pa.locator('#exportWriterClaimsDiagnostics').click()
    assert json.loads(Path(claim.value.path()).read_text())['schema']=='cae.writer-diagnostics.v1'
    with pa.expect_download() as d:
        pa.locator('#exportWriterTransactions').click()
    report=json.loads(Path(d.value.path()).read_text())
    assert report['monitoring']['chat']['scheduler_history']==[{'status':'idle'}]
    assert report['monitoring']['chat']['missing_candidates']==1
    assert report['monitoring']['library']['job_status']=='complete'
    pa.locator('#developerMode').uncheck();pa.wait_for_function("document.body.dataset.developerMode==='off'");assert not pa.locator('#toolsDiagnostics').is_visible();assert pa.locator('#reviewWriterClaims').is_visible()
    assert not err,err
    assert pa.evaluate('document.documentElement.scrollWidth <= innerWidth')
    pa.close()
    pa,err=page('panel',392,True)
    pa.wait_for_function("!document.querySelector('#quickVault').disabled")
    pa.locator('#quickVault').click()
    pa.wait_for_function("sent.length===1")
    assert pa.evaluate("sent[0].action==='save' && sent[0].currentId===__ui.scope.currentId && sent[0].archive.length===1")
    pa.locator('#modeAll').click()
    pa.wait_for_function("document.querySelector('#groupList').textContent.includes('Archived (OpenAI)')")
    pa.locator('#outputFolder').check()
    pa.locator('#selectAll').check()
    pa.locator('#exportSelected').click()
    pa.locator('#vaultActionConfirm [value=confirm]').click()
    pa.wait_for_function("sent.length===2")
    assert pa.evaluate("evidenceReads.length>0 && evidenceReads.every(Boolean)")
    assert pa.evaluate("sent[1].action==='selected'&&sent[1].ids.length>0&&sent[1].ids.length===sent[1].archive.length")
    assert pa.evaluate("!__ui.manual&&sent.every(o=>o.rootId==='root'&&o.archive.every(h=>h.length===64))")
    assert not err,err
    print('PASS L-88 monitoring Apply and ordinary Current and Chats clicks dispatched to v3 only')
    browser.close();print('PASS: actual Popup and Side Panel navigation, tooltips, scoped service views, archived group, narrow layout, Trash selections/cancel truncated title and monitoring diagnostic download')
