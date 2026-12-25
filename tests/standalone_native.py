"""Linux disposable CI display only. An OS directory and the browser's normal permission UI."""
import csv, io, json, os, subprocess
from pathlib import Path

def command(*args):
    return subprocess.check_output(args,stderr=subprocess.DEVNULL,text=True).strip()

def screen():
    png=subprocess.check_output(['import','-window','root','png:-'])
    text=subprocess.run(['tesseract','stdin','stdout','--psm','11','tsv'],input=png,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,check=True).stdout.decode()
    return [(r['text'],int(r['left'])+int(r['width'])//2,int(r['top'])+int(r['height'])//2)
            for r in csv.DictReader(io.StringIO(text),delimiter='\t',quoting=csv.QUOTE_NONE) if r['text']]

def choose(page,root):
    assert os.getenv('GITHUB_ACTIONS')=='true' and os.getenv('CAE_NATIVE_TEST')=='1'
    assert root.name=='CAE-Test-Vault' and not root.exists()
    root.mkdir()
    page.bring_to_front()
    page.wait_for_timeout(500)
    page.evaluate("""()=>{window.pickerState='selecting'
      window.showDirectoryPicker({mode:'readwrite'}).then(async dir=>{
        if(dir.name!=='CAE-Test-Vault')throw Error('WrongFolder')
        window.testHandle=dir
        window.pickerState=await dir.queryPermission({mode:'readwrite'})
      }).catch(e=>window.pickerState=e.name)
    }""")
    for _ in range(35):
        page.wait_for_timeout(250)
        names=command('xdotool','search','--onlyvisible','--name','.*','getwindowname','%@')
        if any(x in names.lower() for x in ['select where this site can save changes','select folder','open folder','choose folder','select a folder']):break
    else:
        raise AssertionError((names,page.evaluate('window.pickerState'),screen()[:45]))
    win=command('xdotool','search','--onlyvisible','--name','Select where this site can save changes|Select Folder|Open Folder|Choose Folder').splitlines()[-1]
    command('xdotool','windowfocus','--sync',win)
    page.wait_for_timeout(650)
    command('xdotool','key','--clearmodifiers','ctrl+l')
    page.wait_for_timeout(500)
    command('xdotool','type','--delay','40',str(root))
    page.wait_for_timeout(650)
    command('xdotool','key','Return')
    for i in range(12):
        page.wait_for_timeout(700)
        state=page.evaluate('window.pickerState')
        if state=='granted':
            print('PASS native showDirectoryPicker returned writable temporary folder',flush=True)
            return
        words=screen()
        label=' '.join(t.lower() for t,_,_ in words)
        if i in (0,2,4,7):print('CI picker',state,label[:380],flush=True)
        if state!='selecting':break
        if 'vault' not in label:
            if i==1:
                command('xdotool','windowfocus','--sync',win)
                command('xdotool','key','slash')
                page.wait_for_timeout(350)
                command('xdotool','type','--delay','35',str(root)[1:])
                page.wait_for_timeout(700)
                command('xdotool','key','Return')
            continue
        if 'cancel' in label or 'allow' in label:
            buttons=[(x,y) for t,x,y in words if t.lower().strip('.,') in ('allow','select','open','save')]
            if buttons:
                x,y=max(buttons,key=lambda p:p[1])
                command('xdotool','mousemove',str(x),str(y),'click','1')
    raise AssertionError((state,words[:50]))

def await_permission(worker):
    return worker.evaluate("""async()=>{
        const get=k=>CAEWriterCoordinator.browser.transact('readonly',s=>s.get(k))
        const [s]=await get('standalone.enabled.v1')
        const f=await get('standalone.folder.'+JSON.stringify([s.provider,s.account,s.workspace]))
        return f.dir.queryPermission({mode:'readwrite'})
    }""")

def exercise(page,provider,origin,root,captures,extra,denied,followups):
    choose(page,root)
    provider.bring_to_front()
    page.wait_for_timeout(800)
    page.evaluate("""async()=>{
      const requestId=crypto.randomUUID()
      const msg={version:1,type:'CURRENT_REQUEST',requestId}
      const status=await chrome.runtime.sendMessage({...msg,action:'context'})
      if(status.error)throw Error(status.error)
      await CAEWriterCoordinator.browser.transact('readwrite',s=>s.put(window.testHandle,'standalone.candidate.'+requestId))
      const result=await chrome.runtime.sendMessage({...msg,action:'initialize',context:status.value.context})
      if(!result.value?.writable)throw Error(result.error||'init failed')
    }""")
    page.reload()
    def wait(expr):
        for _ in range(100):
            if page.evaluate(expr):return
            page.wait_for_timeout(150)
        raise AssertionError((expr,page.locator('body').inner_text()))
    def click(sel):page.eval_on_selector(sel,'e=>e.click()')
    wait("document.querySelector('nav button:nth-child(2)')?.disabled===false")
    click('nav button:nth-child(2)')
    wait("document.querySelector('#rules').disabled===false")
    click('[aria-label="Exclude Excluded"]')
    click('#apply')
    wait("document.querySelector('#result').textContent==='Policy applied'")
    worker=page.context.service_workers[0]
    def inspect():
        print('Native state',worker.evaluate("""async()=>{
          const get=k=>CAEWriterCoordinator.browser.transact('readonly',s=>s.get(k))
          const [s]=await get('standalone.enabled.v1')
          const f=await get('standalone.folder.'+JSON.stringify([s.provider,s.account,s.workspace]))
          const mode=await f.dir.queryPermission({mode:'readwrite'})
          const mon=await get('standalone.monitor.'+JSON.stringify([s.provider,s.account,s.workspace,s.vault]))
          const q=await get('standalone.chats.v1.'+JSON.stringify([s.vault,s.provider,s.account,s.workspace]))
          return {mode,mon:mon?.state,queued:q?.queue?.length,progress:q?.progress,
           contexts:(await chrome.runtime.getContexts({})).map(c=>c.contextType)}
        }"""),'captures',len(captures),flush=True)
    inspect()
    page.close()
    provider.wait_for_timeout(3000)
    inspect()
    page=provider.context.new_page()
    provider.bring_to_front()
    page.goto(origin+'/panel.html')
    wait("!document.querySelector('#reconnect').hidden && !document.querySelector('#folders').hidden")
    with provider.context.expect_page(timeout=10000) as popup:
        click('#reconnect')
    auth=popup.value
    auth.wait_for_url('**/standalone/browser/permission.html#*')
    page.close()
    auth.bring_to_front()
    auth.wait_for_timeout(900)
    print('Restore',auth.locator('#status').inner_text(),flush=True)
    if auth.locator('#grant').is_enabled():
        auth.locator('#grant').click()
        for turn in range(10):
            auth.wait_for_timeout(800)
            if 'Access granted' in auth.locator('#status').inner_text():break
            words=screen()
            if turn in (0,3):print('Restore options',words[:90],flush=True)
            options=[(x,y) for t,x,y in words if t.lower()=='every' and y<400]
            if not options and 'CAE-Test-' in ' '.join(w[0] for w in words):
                options=[(x,y) for t,x,y in words if t.lower()=='allow' and 195<y<400]
            if options:
                x,y=options[0]
                command('xdotool','mousemove',str(x),str(y),'click','1')
        assert 'Access granted' in auth.locator('#status').inner_text(),auth.locator('#status').inner_text()
    provider.bring_to_front()
    provider.wait_for_timeout(3500)
    inspect()
    for _ in range(235):
        provider.wait_for_timeout(1000)
        if _ in (1,8,18):
            inspect()
            if _==8 and not captures and await_permission(worker)!='granted':raise AssertionError('Permission expired')
        if _ in (62,122,182):
            checkpoint=subprocess.run(['node','tools/verify-current.cjs',str(root)],capture_output=True,text=True)
            print('Cold checkpoint',_,checkpoint.stdout.strip()[:180],flush=True)
        if followups[-1] in captures:
            proc=subprocess.run(['node','tools/verify-current.cjs',str(root)],capture_output=True,text=True)
            if proc.returncode==0 and json.loads(proc.stdout)['verified']==8:break
    else:raise AssertionError(('native folder did not drain',len(captures)))
    assert denied not in captures and extra in captures
    assert json.loads(proc.stdout)['generations']==[1]*8
    auth.close()
    provider.wait_for_timeout(3500)
    print('PASS native folder, panel closed with explicit access tab, second batch on alarm, cold verified 8 records, excluded B absent',flush=True)
