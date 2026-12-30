"""UI context isolation with shipped markup and controllers; no provider or Vault RPC."""
from pathlib import Path
import os,re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CAE_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    ctx=browser.new_context(viewport={'width':500,'height':900})
    def serve(route):
        name=route.request.url.split('https://cae.test/',1)[1].split('?')[0]
        f=root/name
        if not f.is_file(): return route.fulfill(status=404,body='')
        body=f.read_bytes()
        if f.suffix=='.html':body=re.sub(rb'<script\b[^>]*>.*?</script>|<link\b[^>]*>',b'',body,flags=re.S)
        return route.fulfill(body=body,content_type='text/html')
    ctx.route('https://cae.test/**',serve)
    def page(surface,active,query=''):
        pg=ctx.new_page()
        pg.goto('https://cae.test/'+surface+'.html'+query)
        errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
        pg.add_style_tag(path=str(root/'styles.css'))
        pg.evaluate("""active=>{
            window.calls={rpc:0,legacy:0,query:0,get:0};
            window.pref={'cae.ui.preferences.v2':{theme:'auto',autoClosePanel:true,widgetEnabled:false,monitorOnStart:true,sentinel:42}};
            const event=()=>({addListener(f){this.listener=f;}});
            const forbidden=()=>{calls.rpc++;throw Error('Unexpected workspace RPC');};
            window.chrome={runtime:{getManifest:()=>({version:'0.2.2.66'}),sendMessage:forbidden},
                tabs:{query:async()=>{calls.query++;return [{id:8,windowId:2,active:true,url:active}]},
                    get:async id=>{calls.get++;return {id,windowId:2,active:false,url:'https://chatgpt.com/c/source'}},
                    connect:forbidden,onActivated:event(),onUpdated:event(),onRemoved:event()},
                storage:{local:{get:async k=>({[k]:pref[k]}),set:async x=>Object.assign(pref,x)},onChanged:event()}};
            window.ChatArchiveProviders={legacy:{id:'chatgpt'},resolve:u=>u?.startsWith('https://chatgpt.com/')?{id:'chatgpt',displayName:'ChatGPT'}:u?.startsWith('https://claude.ai/')?{id:'claude',displayName:'Claude'}:null};
        }""",active)
        for f in ['contracts/ui-strings.js','contracts/status.js','ui/state.js','ui/archive-views.js','contracts/pages.js','lib/page-controller.js','ui/page-views.js','ui/workspace-controller.js','ui/provider-shell.js']:
            pg.add_script_tag(path=str(root/f))
        pg.evaluate('CAEProviderShell.start(()=>calls.legacy++)')
        return pg,errors
    for surface,url in [('popup','chrome-extension://cae/options.html?tab=7#settings'),('popup','https://grok.com/'),('popup','https://gemini.google.com/'),('panel','chrome://extensions/'),('options','https://claude.ai/chat/some')]:
        pg,errors=page(surface,url)
        assert pg.locator('body').get_attribute('data-provider-context')=='none'
        assert pg.locator('#scope').inner_text()=='No supported provider workspace'
        assert pg.locator('#vaultBadge').inner_text()=='Vault: no workspace selected'
        assert pg.evaluate("""()=>Array.from(document.querySelectorAll('button,input,select,textarea')).every(n=>n.disabled||['openSettings','serviceBack','themeSelect','autoClosePanel','widgetEnabled'].includes(n.id))""")
        if surface!='options':pg.locator('#openSettings').click()
        assert pg.locator('#uiSettings').is_visible()
        assert not pg.locator('#syncSection').is_visible()
        assert not pg.locator('#librarySettings').is_visible()
        assert not pg.locator('#fullSettings').is_visible()
        assert pg.locator('#uiSettings h2').inner_text()=='Interface · all providers'
        pg.locator('#themeSelect').select_option('dark')
        pg.wait_for_function("pref['cae.ui.preferences.v2'].theme==='dark'")
        assert pg.evaluate("pref['cae.ui.preferences.v2'].monitorOnStart&&pref['cae.ui.preferences.v2'].sentinel===42")
        assert pg.evaluate('calls.rpc===0&&calls.legacy===0')
        assert not errors,errors
        pg.close()
    # A deliberately pinned options tab retains its original provider even
    # while another tab is active; a standalone options tab never assumes it.
    pg,errors=page('options','https://claude.ai/chat/active','?tab=7#settings')
    assert pg.evaluate('calls.get===1&&calls.query===0&&calls.legacy===1&&calls.rpc===0')
    assert not errors,errors
    pg.close()
    browser.close()
print('PASS: Common UI context isolation / neutral controls / pinned Settings')
