"""Packaged MV3 test with synthetic same-origin provider responses and real OPFS."""
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
import sys, json, subprocess, os
native=os.getenv('CAE_NATIVE_TEST')=='1'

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
extra=uid(6)
denied=uid(7)
captures=[]
followups=[uid(i) for i in range(11,17)]
extended=native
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
    elif path=='/backend-api/gizmos/snorlax/sidebar':body={'items':[]}
    elif path=='/backend-api/conversations':
        rows=[] if 'is_archived=true' in req.url else [dict(id=i,title=title,gizmo_id=None,create_time=g['create_time'],update_time=g['update_time']) for i,title in [(cid,'Fixture'),(extra,'Other'),(denied,'Excluded')]]
        if rows and extended:
            rows.extend(dict(rows[0],id=i,title='Follow up') for i in followups)
        body=dict(items=rows,total=len(rows))
    elif path.endswith('/chat_conversations_v2'):
        rows=[] if 'archived=true' in req.url else [dict(uuid=i,name=title,project_uuid=None,is_temporary=False,is_archived=False,updated_at=time,created_at=time) for i,title in [(cid,'Fixture'),(extra,'Other'),(denied,'Excluded')]]
        body=dict(data=rows,has_more=False)
    elif path.endswith('/projects_v2'):body=dict(data=[],pagination=dict(has_more=False))
    elif path.endswith('/projects'):body=[]
    elif path.split('/')[-1] in followups or path.endswith('/'+extra) or path.endswith('/'+denied):
        target=path.split('/')[-1]
        captures.append(target)
        body=dict(g,conversation_id=target,title='Other') if 'backend-api' in path else dict(l,uuid=target,name='Other')
    elif path=='/backend-api/conversation/'+cid:body=g
    elif path.endswith('/chat_conversations/'+cid):body=l
    elif path.endswith('/wiggle/list-files'):body=dict(success=True,files_metadata=[])
    else:
        route.abort()
        return
    route.fulfill(json=body)

with TemporaryDirectory() as vault,TemporaryDirectory() as profile,sync_playwright() as p:
    ctx=p.chromium.launch_persistent_context(profile,channel='chromium',headless=not native,
        args=['--no-sandbox',f'--disable-extensions-except={ext}',f'--load-extension={ext}'])
    try:
        worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=15000)
        origin=worker.url.split('/standalone/')[0]
        assert 'rev.1' in worker.evaluate('chrome.runtime.getManifest().version_name')
        def holders():
            return panel.evaluate("async()=> (await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length")
        assert worker.evaluate('chrome.runtime.getManifest().version')=='1.2.2.85'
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
            if native:
                from standalone_native import exercise
                exercise(panel,provider,origin,Path(vault)/'CAE-Test-Vault',captures,extra,denied,followups)
                break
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
            captures.clear()
            click('nav button:nth-child(2)')
            wait("document.querySelectorAll('#catalog .entry').length>=4")
            click('[aria-label="Exclude Excluded"]')
            wait("document.querySelector('#preview').textContent.startsWith('2 eligible · 1 excluded')")
            assert panel.evaluate("document.documentElement.scrollWidth<=innerWidth")
            assert holders()==0
            click('#apply')
            wait("document.querySelector('#result').textContent==='Policy applied'")
            assert holders()==0
            panel.goto('about:blank')
            for _ in range(150):
                if extra in captures:break
                provider.wait_for_timeout(100)
            assert extra in captures and denied not in captures, captures
            panel.goto(origin+'/panel.html')
            wait("document.querySelector('nav button:nth-child(2)')?.disabled===false")
            click('nav button:nth-child(2)')
            wait("document.querySelector('#health').textContent.includes('Idle') && !document.querySelector('#rules').disabled")
            click('#verify')
            wait("document.querySelector('#result').textContent.startsWith('2 verified')")
            click('#scan')
            wait("document.querySelector('#progress').textContent.includes('2 stable')")
            click('#toggle')
            wait("document.querySelector('#health').textContent==='Paused'")
            assert holders()==0
            assert denied not in captures
            if host=='chatgpt.com':
                extended=True
                captures.clear()
                click('#toggle')
                wait("document.querySelector('#health').textContent.includes('On')")
                panel.goto('about:blank')
                for _ in range(155):
                    if followups[-1] in captures:break
                    provider.wait_for_timeout(1000)
                assert all(k in captures for k in followups) and denied not in captures,captures
                panel.goto(origin+'/panel.html')
                wait("document.querySelector('nav button:nth-child(2)')?.disabled===false")
                click('nav button:nth-child(2)')
                wait("document.querySelector('#health').textContent.includes('Idle') && !document.querySelector('#rules').disabled")
                click('#verify')
                wait("document.querySelector('#result').textContent.startsWith('8 verified')")
                click('#toggle')
                wait("document.querySelector('#health').textContent==='Paused'")
                assert holders()==0
                print('PASS resumed background queue completed via Chrome alarm without panel',flush=True)
            print('PASS Chats',host,'background after panel close, exclusions, two verified records, idle scan, pause',flush=True)
    finally:
        ctx.close()
