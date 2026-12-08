"""Native Web Locks and FileSystemDirectoryHandle alias equality across tabs.
Uses OPFS, no live provider or external Vault. Does not induce a crash."""
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
import os, threading
root=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('CAE_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
        ctx=browser.new_context()
        def page():
            pg=ctx.new_page()
            pg.route('**/cae-scope-fixture',lambda route: route.fulfill(status=200,content_type='text/html',body='<!doctype html><title>Scope fixture</title>'))
            pg.goto(f'http://127.0.0.1:{server.server_port}/cae-scope-fixture')
            pg.evaluate("""()=>{window.chrome={storage:{local:{get:async k=>({[k]:JSON.parse(localStorage.getItem(k)||'null')}),set:async o=>{for(const[k,v] of Object.entries(o))localStorage.setItem(k,JSON.stringify(v));}}},runtime:{getManifest:()=>({version:'0.2.2.30'})}};}""")
            for module in ['contracts/resources.js','contracts/vault-layout.js','providers/chatgpt/storage-profile.js','providers/claude/storage-profile.js','lib/hash.js','lib/writer-coordinator.js','lib/vault.js']:
                pg.add_script_tag(content=(root/module).read_text())
            pg.evaluate("""async()=>{const parent=await navigator.storage.getDirectory();window.d1=await parent.getDirectoryHandle('one',{create:true});window.d2=await parent.getDirectoryHandle('two',{create:true});window.V=ChatArchiveVault;window.C=CAEProviderStorageProfiles.claude.writer();window.a='workspace-one';window.b='workspace-two';window.cl='11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222';}""")
            return pg
        a,b=page(),page()
        try:
            assert a.evaluate("""async()=>{window.l=await V.acquireLock(true,{rootHandle:d1,workspaceId:a});window.r=await V.acquireVaultGuard(d1,l,{workspaceId:a,operation:'manual_export'});return !!l;}""")
            # Native separately restored handles compare equal across contexts.
            assert b.evaluate("""async()=>await V.acquireLock(true,{rootHandle:d1,workspaceId:a})===null""")
            assert b.evaluate("""async()=>{window.l=await V.acquireLock(true,{rootHandle:d1,workspaceId:b});window.r=await V.acquireVaultGuard(d1,l,{workspaceId:b,operation:'manual_export'});return !!l;}""")
            assert b.evaluate("""async()=>{window.l2=await V.acquireLock(true,{rootHandle:d2,workspaceId:a});window.r2=await V.acquireVaultGuard(d2,l2,{workspaceId:a,operation:'manual_export'});return !!l2;}""")
            assert b.evaluate("""async()=>{window.lc=await C.acquireLock(true,{rootHandle:d1,workspaceId:cl});window.rc=await C.acquireVaultGuard(d1,lc,{workspaceId:cl,operation:'manual_export'});return !!lc;}""")
            assert a.evaluate("""async()=>await V.acquireLock(true)===null && await V.acquireLock(true,{rootHandle:d1,maintenance:true})===null""")
            assert a.evaluate("""async()=>{try{await V.openStore(d1,{requireGuard:true});return false;}catch(e){return e.code==='VAULT_GUARD_UNAVAILABLE';}}""")
            b.evaluate("""async()=>{await rc();await lc();await r();await l();}""")
            a.evaluate("""async()=>{await r();await l();}""")
            assert a.evaluate("""async()=>{window.m=await V.acquireLock(true,{rootHandle:d1,maintenance:true});return !!m;}""")
            assert b.evaluate("""async()=>await V.acquireLock(true,{rootHandle:d1,workspaceId:b})===null""")
            a.evaluate("async()=>await m()")
            b.evaluate("async()=>{await r2();await l2();}")
            assert a.evaluate("""async()=>{const x=await V.acquireLock(true);try{return !!x&&await V.inspectWriterClaims(d1).then(rows=>rows.length===0)&&await C.inspectWriterClaims(d1).then(rows=>rows.length===0);}finally{await x?.();}}""")
            print('PASS: native Chromium across tabs: physical aliases, independent workspaces/roots/providers, maintenance and legacy barrier')
        finally:
            ctx.close();browser.close()
finally:
    server.shutdown()
