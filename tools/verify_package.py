"""Verify actual CI ZIPs; optionally start each as an unpacked MV3 extension."""
import argparse
from retirement import runtime_bytes, audit
import json
import os
import subprocess
import re
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]


def verify(archive, prefix, label=None):
    with zipfile.ZipFile(archive) as z:
        entries = z.namelist()
        assert z.testzip() is None, archive
        assert len(entries) == len(set(entries)), 'Duplicate ZIP entries'
        files = {}
        for name in entries:
            path = PurePosixPath(name)
            assert name.startswith(prefix) and not path.is_absolute()
            assert '..' not in path.parts and '\\' not in name
            if name.endswith('/'):
                continue
            rel = name[len(prefix):]
            assert rel and rel not in files and (ROOT / rel).is_file(), name
            data = z.read(name)
            if rel == "manifest.json": files[rel]=data; continue
            assert data == runtime_bytes(rel,(ROOT / rel).read_bytes()), ('Byte mismatch', name)
            files[rel] = data
        assert len(files) == len({name.casefold() for name in files}), 'Case collision'
        audit(files)
        manifest = json.loads(files['manifest.json'])
        expected=json.loads((ROOT / 'manifest.json').read_text())
        sites=expected.pop('optional_host_permissions')
        assert sites==['https://gemini.google.com/*','https://grok.com/*']
        if prefix:
            from build_label import build_version_name
            expected['version_name']=build_version_name(expected,label)
            expected['host_permissions'].extend(sites)
        else: expected['description']='Local ChatGPT and Claude chat export and archive management.'
        assert manifest==expected
        assert manifest['version_name']
        required = {manifest['background']['service_worker'], manifest['action']['default_popup'], manifest['side_panel']['default_path'], manifest['options_ui']['page']}
        required.update(manifest['icons'].values())
        required.update(manifest['action']['default_icon'].values())
        for script in manifest['content_scripts']:
            required.update(script['js']); required.update(script.get('css', []))
        for name, data in files.items():
            if name.endswith('.html'):
                for rel in re.findall(r'<script\b[^>]*\bsrc=["\']([^"\']+)["\']', data.decode()):
                    required.add(str(PurePosixPath(name).parent / rel))
        worker = files[manifest['background']['service_worker']].decode()
        for call in re.findall(r'importScripts\((.*?)\)', worker, re.S):
            required.update(re.findall(r'["\']([^"\']+\.js)["\']', call))
        assert required <= files.keys(), ('Missing runtime paths', required - files.keys())
        print(f'PASS {archive.name}: {len(files)} exact files; {len(required)} runtime references; CRC; {manifest["version"]} / {manifest["version_name"]}', flush=True)
        return manifest


def writer_receipt_smoke(worker):
    # A new CI browser profile and a private OPFS test directory. Exercise the
    # shipped coordinator with real Chrome storage.session and Web Locks; no
    # user-selected directory, provider login, or archived data is involved.
    result = worker.evaluate("""async () => {
      const check=(ok,msg)=>{if(!ok)throw Error(msg);};
      const probeKey='cae.ci.receipt-order-probe', probe={z:'last',a:'first',m:null};
      await chrome.storage.session.set({[probeKey]:probe});
      const observed=(await chrome.storage.session.get(probeKey))[probeKey];
      const orderChanged=JSON.stringify(probe)!==JSON.stringify(observed);
      check(observed?.z===probe.z&&observed.a===probe.a&&observed.m===null,'Chrome storage round-trip lost data');
      await chrome.storage.session.remove(probeKey);
      const opfs=await navigator.storage.getDirectory(), folder='cae-ci-'+crypto.randomUUID();
      const dir=await opfs.getDirectoryHandle(folder,{create:true}), key=crypto.randomUUID(), providers=[];
      try {
        for(const provider of ['chatgpt','claude']){
          const V=globalThis.CAEProviderJobProfiles[provider].writer();
          const account=provider==='chatgpt'?crypto.randomUUID():crypto.randomUUID()+'_'+crypto.randomUUID();
          const receiptKey='cae.writer-recovery.v1.'+key+'.'+provider+'.'+account;
          const make=()=>globalThis.CAEWriterCoordinator.create({storage:V.storage,
            registrationClaimDir:globalThis.ChatArchiveVault.storage.claimDir,
            parentDirectory:V.parentDirectory,isMissing:e=>e?.name==='NotFoundError',deadline:p=>p,
            assertAllowed:async()=>{},localAccountKey:a=>'ci:'+provider+':'+a,
            rootIdentity:async h=>await h.isSameEntry(dir)?key:null});
          const acquire=async C=>{
            const token=await C.acquireLock(true,{rootHandle:dir,workspaceId:account});
            check(token,'Local Web Lock not acquired');
            try { const release=await C.acquireVaultGuard(dir,token,{workspaceId:account,operation:'manual_export',jobId:'ci-receipt'});
              return {token,release}; }
            catch(e){await token();throw e;}
          };
          const C=make(),h=await acquire(C);
          try {
            const row=(await chrome.storage.session.get(receiptKey))[receiptKey];
            check(row?.phase==='active','No confirmed active receipt');
            const claims=await C.inspectWriterClaims(dir,account);
            check(claims.length===1&&claims[0].raw===row.raw,'Claim bytes not verified');
            await h.release();
            check(!(await chrome.storage.session.get(receiptKey))[receiptKey],'Receipt not cleared');
            check((await C.inspectWriterClaims(dir,account)).length===0,'Claim not released');
          } finally {await h.token();}
          // A fresh coordinator and reacquired native lock emulate worker
          // restart, retaining the same real Chrome session receipt.
          const old=await acquire(C), row=(await chrome.storage.session.get(receiptKey))[receiptKey];
          await old.token();
          const next=make(), resumed=await acquire(next);
          try {
            const fresh=(await chrome.storage.session.get(receiptKey))[receiptKey];
            check(fresh?.name!==row?.name&&fresh?.phase==='active','Interrupted claim not reconciled');
            check((await next.inspectWriterClaims(dir,account)).length===1,'Unexpected number of claims');
            await resumed.release();
            check((await next.inspectWriterClaims(dir,account)).length===0,'Recovered claim not released');
            check(!(await chrome.storage.session.get(receiptKey))[receiptKey],'Recovered receipt not cleared');
          } finally {await resumed.token();}
          providers.push(provider);
        }
        return {providers,orderChanged};
      } finally {await opfs.removeEntry(folder,{recursive:true});}
    }""")
    assert result['providers'] == ['chatgpt', 'claude'], result
    print('PASS actual Chrome storage.session / writer claim round-trip (OPFS, both providers); property order changed:', result['orderChanged'], flush=True)


def service_journal_smoke(worker):
    # Actual Chrome FileSystemDirectoryHandle I/O with production journal
    # engine, private OPFS only. Reduced thresholds keep the smoke bounded;
    # real Workspace binding/Writer admission is a separate QA-0023 gate.
    result = worker.evaluate("""async () => {
      const J=globalThis.CAEServiceJournal;
      if(!J||globalThis.CAEJournalMaintenance)throw Error('Service journal modules unavailable');
      const opfs=await navigator.storage.getDirectory(), folder='cae-ci-journal-'+crypto.randomUUID();
      const dir=await opfs.getDirectoryHandle(folder,{create:true});
      const providers=[];
      async function parent(path,create=false){const a=path.split('/'),name=a.pop();let h=dir;for(const p of a)h=await h.getDirectoryHandle(p,{create});return {h,name};}
      async function read(path,max){try{const {h,name}=await parent(path);const f=await (await h.getFileHandle(name)).getFile();if(f.size>max)return {oversized:true};const text=await f.text();return {text,evidence:J.evidence(text)};}catch(e){if(e.name==='NotFoundError')return {evidence:null,text:null};throw e;}}
      async function put(path,text,expected){const prior=await read(path,64*1024*1024);if(expected?!J.equal(prior.evidence,expected):prior.evidence!==null)throw Error('Changed source');const {h,name}=await parent(path,true),stream=await (await h.getFileHandle(name,{create:true})).createWritable();await stream.write(text);await stream.close();}
      async function list(path){try{const {h}=await parent(path+'/placeholder');const rows=[];for await(const [name,f] of h.entries())rows.push({name,kind:f.kind,modified:f.kind==='file'?(await f.getFile()).lastModified:null});return rows;}catch(e){if(e.name==='NotFoundError')return [];throw e;}}
      try {
        for(const provider of ['chatgpt','claude']){
          const scope={provider,account:crypto.randomUUID(),prefix:(provider==='chatgpt'?'ChatGPT':'Claude')+'/Workspace_CI'},p=J.layout(scope,J.transactionPolicy),original=new Map();let now=Date.now();
          const io={validPath:p=>p.startsWith(scope.prefix+'/')&&!p.includes('..'),uuid:()=>crypto.randomUUID(),check:async()=>{},read,put,list,assert:async(path,ev)=>{if(!J.equal((await read(path,64*1024*1024)).evidence,ev))throw Error('Evidence changed');},remove:async(path,ev)=>{await io.assert(path,ev);const {h,name}=await parent(path);await h.removeEntry(name);}};
          const engine=()=>J.create({scope,io,limits:{notebook:4,journal:2,scan:16,remove:8},now:()=>now});
          for(let i=0;i<10;i++){const id=crypto.randomUUID(),name='tx-'+id+'.json',at=new Date(now-7200000+i*1000).toISOString(),text=JSON.stringify({schema:'cae.write-transaction.v2',id,account_id:scope.account,kind:'control',key:'ci',path:scope.prefix+'/.cae/sync.json',phase:'committed',operation:'background_update',created_at:at,updated_at:at});original.set(name,text);await put(p.loose+'/'+name,text,null);}
          const drain=async()=>{for(let i=0;i<40;i++){const r=await engine().step();if(!r.more)return;}throw Error('Journal smoke did not settle');};
          await drain();let state=await engine().status({inventory:true});if(state.physical.notebooks!==2||state.physical.loose!==2)throw Error('L1 counts');now+=7200000;await drain();state=await engine().status({inventory:true});if(state.physical.notebooks||state.physical.segments!==1)throw Error('L2 counts');
          for await(const b of engine().history()){if(b.error||!b.indexed)throw Error('Invalid journal history');for(const r of b.rows){if(original.get(r.name)!==r.text)throw Error('Changed receipt');original.delete(r.name);}}
          for(const r of await list(p.loose)){const value=await read(p.loose+'/'+r.name,65536);if(original.get(r.name)!==value.text)throw Error('Changed loose receipt');original.delete(r.name);}if(original.size)throw Error('Missing receipt');providers.push(provider);
        }
        return providers;
      }finally{await opfs.removeEntry(folder,{recursive:true});}
    }""")
    assert result == ['chatgpt', 'claude'], result
    print('PASS actual OPFS hierarchical journal engine, both levels and exact receipt history (reduced thresholds)', flush=True)


def smoke(archive, prefix, manifest):
    from playwright.sync_api import sync_playwright
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp) / 'unpacked'
        with zipfile.ZipFile(archive) as z:
            z.extractall(root)
        extension = (root / prefix).resolve()
        with sync_playwright() as p:
            context = p.chromium.launch_persistent_context(
                str(Path(tmp) / 'profile'), channel='chromium', headless=True,
                executable_path=os.environ.get('CAE_CHROMIUM_PATH') or None,
                args=['--disable-extensions-except=' + str(extension), '--load-extension=' + str(extension)])
            try:
                worker = next((w for w in context.service_workers if w.url.startswith('chrome-extension://')), None)
                if worker is None:
                    worker = context.wait_for_event('serviceworker', predicate=lambda w: w.url.startswith('chrome-extension://'), timeout=30000)
                assert worker.url.endswith('/' + manifest['background']['service_worker']), worker.url
                result = worker.evaluate('''() => ({version: chrome.runtime.getManifest().version,
                    name: chrome.runtime.getManifest().version_name,
                    ready: !!(globalThis.ChatArchiveProviders && globalThis.CAEBackgroundHost &&
                        globalThis.CAEArchiveJobHost && globalThis.CAEArchiveJobDiagnostics &&
                        globalThis.CAEArchiveStoragePort && globalThis.CAEVaultV3Runtime && !globalThis.CAEDialogueStorage && chrome.runtime.onMessage.hasListeners())})''')
                assert result == {'version': manifest['version'], 'name': manifest['version_name'], 'ready': True}, result
                page = context.new_page()
                errors = []
                page.on('pageerror', lambda err: errors.append(str(err)))
                page.goto(worker.url.rsplit('/', 1)[0] + '/panel.html')
                expected = 'v' + manifest['version_name'] + ' (' + manifest['version'] + ')'
                page.wait_for_function('expected => document.querySelector(".version")?.textContent === expected', arg=expected, timeout=15000)
                assert not errors, errors
                print(f'PASS {archive.name}: actual MV3 service worker and panel version', flush=True)
                if 'inventory-v2.html' in {f.name for f in extension.iterdir()}:
                    inventory = context.new_page()
                    inventory.on('pageerror', lambda err: errors.append(str(err)))
                    inventory.goto(worker.url.rsplit('/', 1)[0] + '/inventory-v2.html')
                    assert inventory.evaluate((ROOT / 'tests/m1-browser.js').read_text(encoding='utf-8') + '()')
                    assert not errors, errors
                    inventory.close()
                    print('PASS M1 installed page, read-only picker contract, OPFS local edit, unchanged files and cancellation', flush=True)
                if (extension / 'rebuild.html').is_file():
                    wizard = context.new_page()
                    wizard.on('pageerror', lambda err: errors.append(str(err)))
                    wizard.goto(worker.url.rsplit('/', 1)[0] + '/rebuild.html')
                    graph = json.loads(subprocess.check_output(['node','-e',"console.log(JSON.stringify(require('./tests/fsa-v3-fixture').capture('claude').artifact))"],cwd=ROOT))
                    assert wizard.evaluate((ROOT / 'tests/m3-browser.js').read_text(encoding='utf-8'),graph)
                    assert not errors, errors
                    wizard.close()
                    print('PASS M3 installed host, synthetic API, native OPFS + IndexedDB, stop/resume, graph, configuration, linked binary and repeat',flush=True)
                pages_probe = (ROOT / 'tests/c4-pages-browser.js').read_text(encoding='utf-8')
                # Load the actual action document, not the compatibility popup.js.
                for surface in (manifest['action']['default_popup'], manifest['options_ui']['page'], manifest['side_panel']['default_path']):
                    probe = context.new_page()
                    probe.on('pageerror', lambda err: errors.append(str(err)))
                    probe.goto(worker.url.rsplit('/', 1)[0] + '/' + surface)
                    assert probe.evaluate(pages_probe + '()')
                    print('PASS C4 packaged page views', surface, flush=True)
                    checks = probe.evaluate("""async () => {
                        const M=globalThis.CAEManualCommands, out=[];
                        for (const provider of ['chatgpt','claude']) {
                            const s={provider,account:'fixture',tabId:1,epoch:1};
                            const request={...s,requestId:'fixture-test',mode:'all',destination:'download',items:[{id:'live'}]};
                            const ports={context:()=>s,observe:async()=>({accountId:s.account}),dispatch:async()=>({status:'queued'})};
                            const r=await M.submit(request,ports);
                            let blocked;
                            try {await M.submit({...request,items:[...request.items,{id:'saved',localArchive:true}]},ports);}
                            catch(e){blocked=e.code;}
                            out.push([r.phase,r.access,r.job.status,blocked,CAEUIState.chatDelivery({id:'live'})]);
                        }
                        return out;
                    }""")
                    assert checks == [['accepted','none','queued','BINDING_CHANGED','provider']]*2, (surface, checks)
                    probe.close()
                assert not errors, errors
                print('PASS B1 packaged popup, options and panel command checks with synthetic ports', flush=True)
                edits = page.evaluate("""async () => {
                    const results=[];
                    for(const provider of ['chatgpt','claude']){
                        const account=provider==='chatgpt'?'test-monitoring-b2':
                            'aaaaaaaa-1111-4222-8333-000000000001_aaaaaaaa-1111-4222-8333-000000000002';
                        const key='cae.archive.restriction.v1.'+JSON.stringify([provider,account]);
                        if(key in await chrome.storage.local.get(key))throw Error('Expected isolated test profile');
                        const save=edit=>CAEUIState.archiveCommand('monitoring','edit',{provider,account,base:null,edit});
                        try{
                            const a={kind:'excluded',ids:['probe']};
                            const b={kind:'intervals',minutes:30,...(provider==='chatgpt'?{configHours:48}:{})};
                            await Promise.all((provider==='chatgpt'?[a,b]:[b,a]).map(save));
                            let conflict;
                            try{await save({kind:'included',ids:['probe']});}catch(e){conflict=e.code;}
                            const row=(await chrome.storage.local.get(key))[key];
                            results.push([row.minutes,row.excluded,conflict]);
                        }finally{await chrome.storage.local.remove(key);}
                    }
                    return results;
                }""")
                assert edits == [[30, ['probe'], 'POLICY_CHANGED']]*2, edits
                print('PASS B2 panel to worker policy concurrency and stale conflict for both providers', flush=True)
                observations = page.evaluate("""async () => {
                    const history=[];
                    for(const provider of ['chatgpt','claude']){
                        const account=provider==='chatgpt'?'test-b3':
                         'aaaaaaaa-1111-4222-8333-000000000001_aaaaaaaa-1111-4222-8333-000000000002';
                        const row={id:'asset',fileId:'old',kind:'file',name:'same.pdf',
                          representation:'original',requestable:true,archiveStatus:'indexed'};
                        const [item]=CAEResourceCatalog.inventory(provider,account,[row],[{...row,fileId:'new'}],[],true);
                        const {progress}=await chrome.runtime.sendMessage({type:'CAE_WORKING_BATCH_STATUS',provider,account});
                        const writer=CAEProviderJobProfiles[provider].writer();
                        history.push([item.identityConflict,item.requestable,item.archiveStatus,progress.state,
                            writer.storage.providerId===provider,writer===CAEProviderJobProfiles[provider].writer()]);
                    }
                    let calls=0;
                    await CAEConfigurationDocument.readChoice('saved',{saved:async()=>null,
                        refresh:async()=>calls++,current:()=>true});
                    return {history,calls};
                }""")
                assert observations == {'history': [[True, False, 'unverified', 'none', True, True]]*2, 'calls': 0}, observations
                print('PASS B3 scoped writer, conflicting aliases, passive configuration and worker batch status', flush=True)
                b4 = page.evaluate("""async () => {
                    const dir={}, account='fixture', provider='chatgpt';
                    let writes=0, current=dir;
                    const writer={storage:{providerId:provider,validAccount:a=>a===account},
                        restoreWorkspaceDirectory:()=>current,verifySameDirectory:(a,b)=>{if(a!==b)throw Error('changed')},
                        inspectWriterClaims:()=>[{}],clearWriterClaims:()=>++writes};
                    const ctx={writer,provider,binding:{account,dir,context:1},check:()=>{}};
                    const review=await CAEVaultAccess.maintenance('reviewWriter',ctx);
                    current={};
                    const apply=()=>CAEVaultAccess.maintenance('clearWriter',{...ctx,review,confirmed:true})
                        .then(()=>false,()=>true);
                    const refused=await apply(); current=dir;
                    const replay=await apply();
                    const data=CAEProviderDiagnostics.report(provider,{provider,scopeVerified:true,
                        schema:'cae.provider-diagnostics.v1',events:[{kind:'http',outcome:'ok',
                        name:'/backend-api/conversation/PRIVATE',payload:'PRIVATE'}]});
                    return [refused,replay,writes,data.events.length,JSON.stringify(data).includes('PRIVATE')];
                }""")
                assert b4 == [True, True, 0, 1, False], b4
                print('PASS B4 stale root, consumed approval and scoped redaction', flush=True)
                coverage = page.evaluate("""() => {
                    const S = globalThis.CAEStorageStatus, A = globalThis.CAEStatusContract;
                    const chat = {currency:'current', integrity:'verified', captureComplete:false,
                        captureCoverage:{conversation:true,resources:false}};
                    const poll = {enabled:true,status:'idle',alarmArmed:true,activeCaptureConflicts:1,
                        captureConflictDetails:[{id:'one',code:'LOCAL_EDIT'}],resourceActionRequired:0};
                    return {current:S.chatKey(chat), label:S.get('current').label, note:S.coverageNote(chat),
                        truncated:S.chatKey({...chat,captureCoverage:{conversation:false}}),
                        idle:A.fromPolling(null,poll).activity.code,
                        blocked:A.withVaultAccess(A.fromPolling(null,poll),'denied').activity.code};
                }""")
                assert coverage == {'current':'current','label':'dialogue current','note':'Graph coverage unknown · Resource references unknown · Resource inventory unknown · Resources not fully archived · Metadata coverage unknown',
                                    'truncated':'partial_update','idle':'IDLE','blocked':'ATT'}, coverage
                print('PASS independent dialogue and monitor status contracts in MV3 panel', flush=True)
                local_action = page.evaluate("""() => {
                    const host=document.createElement('div'), calls=[], selected=new Set(['other']);
                    const groups=[{id:'local',name:'Local',selectableIds:[],items:[
                      {id:'restore',title:'Protected copy',selectable:false,localExport:true},
                      {id:'unavailable',title:'Unavailable',selectable:false,localExport:false}]}];
                    const render=disabled=>CAEUITree.render(host,{groups,selected,collapsed:new Set(),disabled,
                      onToggle:()=>{},onSelect:()=>calls.push('selection'),onLocalExport:id=>calls.push(id)});
                    render(false);host.querySelector('.local-markdown-export').click();
                    const count=host.querySelectorAll('.local-markdown-export').length;
                    render(true);host.querySelector('.local-markdown-export').click();
                    return {calls,count,selected:[...selected],rowCheckbox:!!host.querySelector('.chat-checkbox')};
                }""")
                assert local_action == {'calls':['restore'],'count':1,'selected':['other'],'rowCheckbox':False}, local_action
                print('PASS independent local Markdown ZIP action in MV3 panel', flush=True)
                queue_probe = (ROOT / 'tests/c3-queue-browser.js').read_text(encoding='utf-8')
                assert page.evaluate(queue_probe + '()')
                assert not errors, errors
                print('PASS X-88 real queue IPC, Monitor selection and guarded dismissal for both providers', flush=True)
                recovery = (ROOT / 'tests/stream-recovery-browser.js').read_text(encoding='utf-8')
                assert worker.evaluate(recovery + '()') == 'verified'
                print('PASS interrupted OPFS write and IndexedDB handle recovery', flush=True)
                held = (ROOT / 'tests/c3-startup-browser.js').read_text(encoding='utf-8')
                assert worker.evaluate(held + '()') == 'retained'
                print('PASS X-88 MV3 queued legacy alarms suppressed, old IndexedDB jobs and OPFS handles retained', flush=True)
                writer_receipt_smoke(worker)
                service_journal_smoke(worker)
                scenario = (ROOT / 'tests/working-dialogue-browser.js').read_text(encoding='utf-8')
                records=json.loads(subprocess.check_output(['node','-e', '''
                  const f=require('./tests/fsa-v3-fixture').fixtures;
                  console.log(JSON.stringify(['chatgpt','claude'].map(p=>f.captureArchive(p,{browserScope:true}))));
                '''],cwd=ROOT))
                providers = worker.evaluate(scenario,records)
                assert providers == ['chatgpt', 'claude'], providers
                print('PASS guarded dialogue publication and replay in MV3 (IndexedDB and OPFS)', flush=True)
            finally:
                context.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('store', type=Path)
    parser.add_argument('--smoke', action='store_true')
    parser.add_argument('--build-label')
    args = parser.parse_args()
    for archive, prefix in ((args.source, 'chat-archive-exporter/'), (args.store, '')):
        manifest = verify(archive, prefix, args.build_label)
        if args.smoke:
            smoke(archive, prefix, manifest)
