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
    def restore():
        # Use the actual grant module in a foreground extension page.
        # A panel simulated as a tab cannot be the active provider at once.
        auth=provider.context.new_page()
        auth.goto(origin+'/panel.html')
        auth.bring_to_front()
        auth.wait_for_timeout(750)
        auth.evaluate("""async()=>{
           const {lookup,grant}=await import('./standalone/browser/directory-access.mjs')
           const db=CAEWriterCoordinator.browser
           const [scope]=await db.transact('readonly',s=>s.get('standalone.enabled.v1'))
           const row=await lookup(db,scope)
           if(row.dir.name!=='CAE-Test-Vault'||row.rootId!==scope.vault)throw Error('binding')
           window.ask=()=>grant(row.dir).then(()=>window.ok=true,()=>window.ok=false)
        }""")
        auth.evaluate('()=>{window.ask()}')
        for turn in range(12):
            auth.wait_for_timeout(850)
            if auth.evaluate('window.ok===true'):break
            words=screen()
            label=' '.join(w[0].lower() for w in words)
            if turn in (0,4):print('Restore options',label[:400],flush=True)
            if 'vault' not in label and 'cae-test-' not in label:continue
            options=[(x,y) for t,x,y in words if t.lower()=='every' and y<400]
            if not options:
                options=[(x,y) for t,x,y in words if t.lower()=='allow' and 195<y<400]
            if options:
                x,y=options[0]
                command('xdotool','mousemove',str(x),str(y),'click','1')
        assert auth.evaluate('window.ok===true')
        provider.bring_to_front()
        return auth
    if await_permission(worker)!='granted':
        restore().close()
        provider.wait_for_timeout(3500)
    independent=await_permission(worker)=='granted'
    print('Native grant after closing all CAE pages',independent,flush=True)
    if not independent:
        # A session grant is a recovery test only, never a persistent PASS.
        auth=restore()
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
    if not independent:auth.close()
    provider.wait_for_timeout(3500)
    print('PASS native folder recovery, cold verified 8 records, excluded B absent. All CAE pages closed:',independent,flush=True)
