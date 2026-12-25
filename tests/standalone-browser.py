"""Exercise real browser directory identity and the isolated UI without the legacy writer."""
import json
import os
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
fixtures = json.loads(subprocess.check_output(['node', '-e', """
const {captureArchive}=require('./tests/readable-vault-fixtures');
console.log(JSON.stringify(['chatgpt','claude'].map(p=>captureArchive(p,{browserScope:true}))));
"""], cwd=root))
modules = ['lib/hash.js', 'lib/export-selection.js','lib/csd-markup.js','lib/structured-document.js', 'lib/writer-coordinator.js', 'lib/archive-job-runtime.js',
           'lib/archive-storage-port.js', 'contracts/artifact-observation.js',
           'lib/conversation-observation.js', 'lib/csd-artifact.js', 'lib/readable-vault.js',
           'lib/vault-v3-fsa.js', 'lib/readable-vault-fsa.js', 'lib/vault-v3-runtime.js']

def respond(route):
    name = route.request.url.removeprefix('http://127.0.0.1/')
    if not name:
        route.fulfill(content_type='text/html', body='<!doctype html><main></main>')
    elif name in modules or name in allowed:
        route.fulfill(content_type='text/javascript', body=(root/name).read_text())
    else:
        route.abort()

allowed = {p.relative_to(root).as_posix() for p in (root/'standalone').rglob('*.mjs')}
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CAE_CHROMIUM_PATH','/usr/bin/chromium'),
                                headless=True, args=['--no-sandbox','--disable-dev-shm-usage'])
    page = browser.new_page(viewport={'width':360,'height':650})
    page.route('**/*', respond)
    page.goto('http://127.0.0.1/')
    page.evaluate("""()=>{window.chrome={storage:{local:{
        get:async k=>({[k]:JSON.parse(localStorage.getItem(k)||'null')}),
        set:async o=>{for(const[k,v] of Object.entries(o))localStorage.setItem(k,JSON.stringify(v))}
    }},runtime:{getManifest:()=>({version:'test'})}}}""")
    for name in modules:
        page.add_script_tag(url='/'+name)
    page.evaluate("""async()=>{
      const {chatsController}=await import('/standalone/application/chats.mjs')
      const {chatStore}=await import('/standalone/browser/chat-store.mjs')
      const scope={provider:'chatgpt',account:'a',workspace:'w',vault:'v'}
      const open=()=>chatsController(scope,chatStore())
      const first=open(),second=open()
      const {policy}=await first.view()
      const edits=await Promise.allSettled([first.apply(policy),second.apply(policy)])
      if(edits.filter(x=>x.status==='fulfilled').length!==1||edits.find(x=>x.status==='rejected').reason.message!=='STALE_POLICY')throw Error('lost update')
      await first.scan({revision:2,cycle:0,complete:true,items:[
        {scope,id:'A',domain:'chat',groups:[],archiveSafe:true,supported:true}
      ]})
      if((await open().view()).queued!==1)throw Error('lost queue')
      await second.pause(2)
      const paused=await open().view()
      if(paused.queued||paused.mode!=='paused')throw Error('unsafe restart')
    }""")
    print('PASS IndexedDB policy serialization, queue reopen and durable pause')
    page.evaluate("""async records=>{
      if(globalThis.ChatArchiveVault)throw Error('legacy writer loaded')
      const {createWriter}=await import('/standalone/storage/writer.mjs')
      const base=await navigator.storage.getDirectory()
      const rt=CAEVaultV3Runtime.create()
      const seen=new Set()
      for(const record of records){
        const id=record.artifact.identity,providerId=id.providerId
        const writer=createWriter({providerId,validAccount:a=>a===id.workspaceId})
        const dir=await base.getDirectoryHandle(providerId,{create:true})
        const key=await writer.physicalRootIdentity(dir)
        if(!key||seen.has(key)||key!==await writer.physicalRootIdentity(await base.getDirectoryHandle(providerId)))throw Error('root identity')
        seen.add(key)
        const access={writer,dir,development:true,check:async()=>{}}
        await CAEVaultV3FSA.initialize(access,id)
        const port=await rt.bind(id,access),saved=await port.publish(record)
        if(saved.status!=='saved'||(await port.read(id)).revision!==saved.revision)throw Error('receipt')
      }
      const {mount}=await import('/standalone/ui/shell.mjs')
      const {translate:t}=await import('/standalone/ui/en.mjs')
      const bridge={request:async req=>({...req,model:req.action==='view'?{download:true,save:false}:{state:'completed'}})}
      await mount(document.querySelector('main'),{bridge,scope:{},t,surface:'panel',open:()=>{}}).ready
    }""", fixtures)
    assert page.get_by_role('button',name='Save to Vault').is_disabled()
    page.get_by_role('button',name='Download').click()
    page.get_by_text('Completed',exact=True).wait_for(timeout=3000)
    browser.close()
    print('PASS independent OPFS writer, browser-local identity, two providers and disconnected Current UI')
