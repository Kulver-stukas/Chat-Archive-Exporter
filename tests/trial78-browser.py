from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CAE_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    for url,html in [('https://gemini.google.com/app/abc','<user-query>Question</user-query><model-response><message-content>Answer<button>secret</button></message-content></model-response>'),('https://grok.com/c/abc','<div data-message-author-role="user">Question</div><div data-message-author-role="assistant">Answer<span hidden>secret</span></div>')]:
        pg=browser.new_page()
        pg.route('**/*',lambda r:r.fulfill(body='<body data-surface="popup"></body>',content_type='text/html'))
        pg.goto(url)
        pg.evaluate("""html=>{
         window.ChatArchiveProviders={resolve:()=>null};
         const event={addListener(){}};
         window.chrome={tabs:{query:async()=>[{id:7,url:location.href}],onActivated:event,onUpdated:event},
          permissions:{request:async()=>true},scripting:{executeScript:async({func,args})=>{
           const host=document.createElement('article');host.innerHTML=html;document.body.append(host);
           try{return [{result:func(...args)}]}finally{host.remove()}
          }}};
        }""",html)
        pg.add_script_tag(path=str(root/'ui/provider-shell.js'))
        pg.evaluate('CAEProviderShell.start(()=>{throw Error()})')
        pg.get_by_text('Read visible messages').click()
        pg.wait_for_selector('details')
        assert pg.locator('pre').all_text_contents()==['Question','Answer']
        for f in ['Markdown','Offline HTML','JSON']:
            pg.locator('select').select_option(f)
            with pg.expect_download() as d:pg.get_by_text('Download snapshot').click()
            data=d.value.path().read_text()
            assert 'Question' in data and 'Answer' in data and 'secret' not in data
        print('PASS',url)
        pg.close()
    browser.close()
