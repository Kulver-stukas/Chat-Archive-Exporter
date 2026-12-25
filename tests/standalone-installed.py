"""Packaged MV3 test with synthetic same-origin provider responses and real OPFS."""
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
import sys, json, subprocess

ext=Path(sys.argv[1]).resolve()
subprocess.run(['node','tests/standalone-package.cjs',str(ext)],check=True)
uid=lambda n:f'aaaaaaaa-1111-4222-8333-{n:012d}'
cid,q,a,acct,org=map(uid,[1,2,3,80,90])
time='2026-12-12T12:00:00Z'
nodes=[(q,None,'user','Example question'),(a,q,'assistant','Example answer')]
g=dict(conversation_id=cid,title='Fixture',current_node=a,create_time=1797076800,update_time=1797076801,gizmo_id=None,is_archived=False,
       mapping={i:dict(id=i,parent=parent,children=[],message=dict(author=dict(role=role),status='finished_successfully',content=dict(content_type='text',parts=[text]))) for i,parent,role,text in nodes})
l=dict(uuid=cid,is_temporary=False,is_archived=False,project_uuid=None,name='Fixture',created_at=time,updated_at=time,current_leaf_message_uuid=a,
       chat_messages=[dict(uuid=i,parent_message_uuid=parent,sender='human' if role=='user' else role,content=[dict(type='text',text=text)],stop_reason='end_turn' if role=='assistant' else None,created_at=time) for i,parent,role,text in nodes])
def mock(route):
    req=route.request
    path=urlsplit(req.url).path
    if req.resource_type=='document':
        route.fulfill(content_type='text/html',body='<!doctype html><title>Fixture</title>')
        return
    if path=='/api/auth/session':
        body=dict(accessToken='fixture',account=dict(id=acct,structure='personal'),user=dict(name='Example'))
    elif path=='/api/account':
        body=dict(uuid=acct,is_verified=True,memberships=[dict(organization=dict(uuid=org,name='Example'))])
    elif path=='/backend-api/conversation/'+cid:body=g
    elif path.endswith('/chat_conversations/'+cid):body=l
    elif path.endswith('/wiggle/list-files'):body=dict(success=True,files_metadata=[])
    else:
        route.abort()
        return
    route.fulfill(json=body)

with TemporaryDirectory() as profile,sync_playwright() as p:
    ctx=p.chromium.launch_persistent_context(profile,channel='chromium',headless=True,
        args=['--no-sandbox',f'--disable-extensions-except={ext}',f'--load-extension={ext}'])
    try:
        worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=15000)
        origin=worker.url.split('/standalone/')[0]
        assert worker.evaluate('chrome.runtime.getManifest().version')=='1.2.2.84'
        assert worker.evaluate("typeof ChatArchiveVault==='undefined' && CAEVaultV3Runtime.create().storage.backends().length===1")
        panel=ctx.pages[0]
        panel.set_viewport_size(dict(width=360,height=650))
        panel.on('pageerror',lambda e:print('Panel error',str(e)[:250],flush=True))
        provider=ctx.new_page()
        provider.route('**/*',mock)
        provider.on('pageerror',lambda e:print('Provider error',str(e)[:250],flush=True))
        ctx.add_cookies([dict(name='lastActiveOrg',value=org,url='https://claude.ai/')])
        for host,prefix in [('chatgpt.com','c'),('claude.ai','chat')]:
            provider.goto(f'https://{host}/{prefix}/{cid}')
            provider.bring_to_front()
            provider.wait_for_timeout(800)
            panel.goto(origin+'/panel.html')
            panel.evaluate("""()=>{window.showDirectoryPicker=async()=> (await navigator.storage.getDirectory()).getDirectoryHandle('test-'+document.querySelector('#provider').textContent,{create:true})}""")
            def wait(expr):
                try:
                    for _ in range(120):
                        if panel.evaluate(expr):return
                        panel.wait_for_timeout(120)
                    raise AssertionError(expr)
                except Exception:
                    print(host,expr,panel.locator('body').inner_text(),flush=True)
                    raise
            def click(sel):panel.eval_on_selector(sel,'e=>e.click()')
            wait("!document.querySelector('#choices').disabled && document.querySelector('#controls>button')?.disabled===false")
            assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
            click('#partial')
            wait("document.querySelectorAll('#rows input').length===2")
            click('#none')
            assert panel.evaluate("document.querySelector('#controls>button').disabled")
            click('#rows input')
            assert panel.evaluate("!document.querySelector('#controls>button').disabled && document.querySelector('#controls>button:last-of-type').disabled")
            click('#controls>button')
            wait("document.querySelector('output').textContent==='Download requested. Check browser downloads.'")
            click('#full')
            click('#initialize')
            wait("document.querySelector('#controls>button:last-of-type')?.disabled===false")
            click('#controls>button:last-of-type')
            wait("document.querySelector('output').textContent==='Completed'")
            panel.reload()
            wait("document.querySelector('#controls>button:last-of-type')?.disabled===false")
            click('#controls>button:last-of-type')
            wait("document.querySelector('output').textContent==='Already saved'")
            print('PASS installed',host,'message selection, download handoff, save, reconnect and unchanged save',flush=True)
    finally:
        ctx.close()
