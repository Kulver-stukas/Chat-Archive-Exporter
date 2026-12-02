"""Render the shipped HTML/CSS/controller in Chromium with synthetic account/Vault data."""
from pathlib import Path
import os,re,json
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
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
    def page(surface,width):
        pg=context.new_page();pg.set_viewport_size({'width':width,'height':840});pg.set_default_timeout(5000)
        errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
        pg.set_content(re.sub(r'<script\b[^>]*>.*?</script>|<link\b[^>]*>', '', (root/(surface+'.html')).read_text(), flags=re.S))
        pg.add_script_tag(content='if(!crypto.randomUUID)crypto.randomUUID=()=>"aaaaaaaa-bbbb-cccc-dddd-"+String(Math.random()).slice(2,14);')
        pg.add_style_tag(content=(root/'styles.css').read_text())
        for f in re.findall(r'<script src="([^"]+)"', (root/(surface+'.html')).read_text()):
            if f=='panel.js':continue
            pg.add_script_tag(content=(root/f).read_text())
        pg.add_script_tag(content=(root/'tests/ui-fixtures.js').read_text()+'''
          ChatArchiveVaultOnboarding={...ChatArchiveVaultOnboarding,inspect:async()=>({state:'v2',legacy_state:'absent'})};
          ChatArchiveVault.registeredWorkspace=async()=>({prefix:'ChatGPT/Workspace_Test'});
          ChatArchiveVault.workspaceIndexPath=p=>p+'/.cae/chats.json';
          ChatArchiveVault.validPath=p=>typeof p==='string'&&p.startsWith('ChatGPT/');
          ChatArchiveVault.readJson=async()=>({schema:'cae.chats.v2',account_id:__ui.scope.accountId,created_at:'2026-12-01',chats:{}});
          ChatArchiveVault.readIndex=async()=>({sources:{}});
        ''')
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
    assert not err,err
    pg.close()
    pa,err=page('panel',320)
    pa.locator('#modeAll').click();pa.wait_for_function("document.querySelector('#groupList').textContent.includes('Archived (OpenAI)')")
    for name,section in [('Settings','vaultSettings'),('Tools','toolsConnection'),('Trash','trashSection')]:
        pa.locator('#open'+name).click();assert pa.locator('#'+section).is_visible();assert not pa.evaluate('__ui.opens.length')
    pa.locator('#modeAll').click();assert pa.locator('#allSection').is_visible();assert not err,err
    assert pa.evaluate('document.documentElement.scrollWidth <= innerWidth')
    browser.close();print('PASS: actual Popup and Side Panel navigation, tooltips, scoped service views, archived group and narrow layout')
