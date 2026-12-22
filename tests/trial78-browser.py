from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CAE_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    for url,html in [('https://gemini.google.com/app/abc','<user-query>Question</user-query><model-response><message-content>Answer<button>secret</button></message-content></model-response>'),('https://grok.com/c/abc','<div data-message-author-role="user">Question</div><div data-testid="assistant-message"><span>Grok</span><div style="display:contents">Answer &lt; 3 &amp; 4</div><span hidden>secret</span></div>')]:
        pg=browser.new_page()
        pg.route('**/*',lambda r:r.fulfill(body='<body data-surface="popup"></body>',content_type='text/html'))
        pg.goto(url)
        pg.evaluate("""html=>{
         window.ChatArchiveProviders={resolve:()=>null};
         const event={addListener(){}};
         window.chrome={runtime:{getManifest:()=>({host_permissions:[location.origin+'/*']})},tabs:{query:async()=>[{id:7,url:location.href}],onActivated:event,onUpdated:event},
          permissions:{request:async()=>true},scripting:{executeScript:async({func,args})=>{
           const host=document.createElement('article');host.innerHTML=html;document.body.append(host);
           try{return [{result:func(...args)}]}finally{host.remove()}
          }}};
        }""",html)
        pg.add_script_tag(path=str(root/'providers/visible.js'))
        pg.add_script_tag(path=str(root/'ui/provider-shell.js'))
        pg.evaluate('CAEProviderShell.start(()=>{throw Error()})')
        pg.get_by_text('Read visible messages').click()
        pg.wait_for_selector('details')
        actual=pg.locator('pre').all_text_contents()
        assert actual==['Question','Grok\nAnswer < 3 & 4' if 'grok.com' in url else 'Answer'],actual
        for f in ['Markdown','Offline HTML','JSON']:
            pg.locator('select').select_option(f)
            with pg.expect_download() as d:pg.get_by_text('Download snapshot').click()
            data=d.value.path().read_text()
            assert 'Question' in data and 'Answer' in data and 'secret' not in data
            if 'grok.com' in url:
                assert ('Answer &lt; 3 &amp; 4' if f=='Offline HTML' else 'Answer < 3 & 4') in data
        if 'grok.com' in url:
            pg.evaluate('''() => {
              chrome.scripting.executeScript=async({func,args})=>{
               const host=document.createElement('article');
               host.innerHTML='<div data-testid="assistant-message">Grok</div>';
               document.body.append(host);
               try{return [{result:func(...args)}]}finally{host.remove()}
              };
            }''')
            pg.get_by_text('Read visible messages').click()
            pg.get_by_text('Only an assistant heading',exact=False).wait_for(timeout=3000)
            assert pg.get_by_text('Download snapshot').is_disabled()
        print('PASS',url)
        pg.close()
    browser.close()
