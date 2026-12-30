"""Shared support-report consumer on the three real extension page DOMs.

Uses installed descriptors, contracts, storage profiles, transport, resolver and
runtime composition. Only browser/extension I/O is substituted: the verified
status bridge, remembered directory, clipboard and download delivery. No live
provider requests or physical Vault access. Worker sender authorization is a
separate native ingress test; this fixture does not claim a live-extension UAT.
"""
from pathlib import Path
import json
import os
import re

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PREFIX = [
    'contracts/capability-catalog.js', 'contracts/capabilities.js',
    'contracts/provider.js', 'providers/chatgpt/capabilities.js',
    'providers/claude/capabilities.js', 'providers/chatgpt/descriptor.js',
    'providers/claude/descriptor.js', 'providers/registry.js',
]
MODULES = PREFIX + [
    'contracts/resources.js', 'contracts/vault-layout.js',
    'providers/chatgpt/storage-profile.js', 'providers/claude/storage-profile.js',
    'lib/writer-coordinator.js', 'lib/vault.js', 'providers/chatgpt/job-profile.js',
    'providers/claude/job-profile.js', 'lib/sync-rpc.js', 'lib/job-transport.js',
    'lib/capability-runtime.js', 'contracts/pages.js', 'lib/page-controller.js',
    'ui/page-views.js', 'ui/workspace-controller.js', 'ui/tools-service.js',
]

IO = r'''({provider,manifest})=>{
 const account=provider==='chatgpt'?'private-account-one':
  '11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222';
 const event=()=>{const listeners=[];return {addListener:f=>listeners.push(f),fire:m=>listeners.forEach(f=>f(m))};};
 const state=window.fixture={provider,mode:'normal',messages:[],bridge:[],snapshots:[],copies:[],downloads:[],statuses:[],pending:null,
  privatePath:'/private/vault/capability-fixture',directoryReads:0,permissionQueries:0,sameEntryChecks:0,metadataReads:[],forbidden:[],
  local:{accountId:account,epoch:'private-context-epoch-one',tabId:47,verified:true,connected:true,vaultBound:true,permission:'granted',monitoring:false}};
 const forbidden=name=>{state.forbidden.push(name);throw Error('Unexpected I/O: '+name);};
 window.fetch=()=>forbidden('fetch');
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>state.copies.push(text)}});
 const createURL=URL.createObjectURL.bind(URL),blobs=new Map();
 URL.createObjectURL=blob=>{const url=createURL(blob);blobs.set(url,blob);return url;};
 HTMLAnchorElement.prototype.click=function(){
  if(!this.download)return forbidden('anchor_navigation');
  const item={name:this.download,text:null};state.downloads.push(item);
  const blob=blobs.get(this.href);if(!blob)return forbidden('unknown_download');
  blob.text().then(text=>{item.text=text;});
 };
 window.chrome={
  runtime:{id:'capability-report-fixture',getManifest:()=>manifest,sendMessage:async message=>{
   state.messages.push(structuredClone(message));
   if(message.type!=='CAE_CAPABILITIES')return forbidden('unexpected_extension_message');
   if(state.mode==='unavailable')return {ok:false,error:state.privatePath+' '+state.local.accountId+' raw worker failure'};
   const result=await state.runtime.inspect(message.options);state.snapshots.push(result);
   if(state.mode==='delay')return new Promise(resolve=>{state.pending=()=>{state.pending=null;resolve({ok:true,result});};});
   return {ok:true,result};
  }},
  storage:{local:{get:async()=>({}),set:async()=>forbidden('storage_write')},onChanged:event()},
  tabs:{get:async id=>({id,url:provider==='chatgpt'?'https://chatgpt.com/':'https://claude.ai/',discarded:false}),
   query:async()=>[],connect:(tabId,options)=>{
    const onMessage=event(),onDisconnect=event();let closed=false;
    return {onMessage,onDisconnect,postMessage:message=>{
     state.bridge.push({tabId,options:structuredClone(options),message:structuredClone(message)});
     if(message.type!=='CAE_STATUS')return forbidden('provider_read_other_than_status');
     queueMicrotask(()=>onMessage.fire({id:message.id,result:{providerId:provider,accountId:state.local.accountId,observed:true}}));
    },disconnect:()=>{if(!closed){closed=true;onDisconnect.fire();}}};
   }}
 };
}'''

ATTACH = r'''()=>{
 const f=fixture,descriptor=ChatArchiveProviders.get(f.provider);
 const dir={name:f.privatePath,queryPermission:async()=>{f.permissionQueries++;return 'granted';},
  requestPermission:async()=>{f.forbidden.push('request_permission');throw Error('Permission prompts are forbidden.');},
  isSameEntry:async other=>{f.sameEntryChecks++;return other===dir;}};
 f.runtime=CAECapabilityRuntime.create({storage:d=>{
  const registered=CAECapabilityRuntime.storageFor(d);
  return {...registered,writer:{...registered.writer,
   restoreWorkspaceDirectory:async account=>{if(account!==f.local.accountId)throw Error('Foreign directory lookup.');f.directoryReads++;return dir;},
   readJson:async(handle,path)=>{if(handle!==dir||path!==CAEVaultLayout.rootManifest){f.forbidden.push('non_root_metadata_read');throw Error('Only root metadata may be read.');}f.metadataReads.push(path);return {schema:'cae.vault.v2',schema_version:2};},
   registeredWorkspace:async(handle,account)=>{if(handle!==dir||account!==f.local.accountId)throw Error('Foreign workspace metadata lookup.');f.metadataReads.push('workspace_registration');return {schema:'cae.workspace-registration.v2',provider_id:d.id,account_id:account,prefix:registered.profile.folderName+'/Private_Workspace'};},
   acquireVaultGuard:async()=>{f.forbidden.push('writer_guard');throw Error('Read-only report must not acquire writer.');}}};
 }});
 document.body.dataset.uiView='tools';
 for(const element of document.querySelectorAll('[data-view]'))element.classList.toggle('hidden',element.dataset.view!=='tools');
 CAEProviderTools.attach({descriptor,context:()=>({...f.local}),
  read:async()=>({schema:'cae.provider-diagnostics.v1',provider:f.provider,scopeVerified:true,events:[]}),
  status:text=>{f.statuses.push(text);document.getElementById('status').textContent=text;}});
}'''


def assert_message(page, expected):
    message = page.evaluate('fixture.messages.at(-1)')
    assert message == {
        'type': 'CAE_CAPABILITIES',
        'options': {
            'provider': expected['provider'], 'account': expected['accountId'],
            'tabId': expected['tabId'], 'context_epoch': expected['epoch'],
        },
    }, message


def expected_scope(page):
    return page.evaluate('({...fixture.local,provider:fixture.provider})')


def assert_report(report, provider, private_values, available=True):
    assert report['schema'] == 'cae.support-report.v1'
    assert report['provider'] == provider
    contract = report['capabilityContract']
    assert contract['schema'] == 'cae.capability-report.v1'
    assert contract['provider'] == provider
    declaration = contract['declaration']
    assert declaration['schema'] == 'cae.provider-capabilities.v1'
    assert declaration['provider'] == provider
    expected_modes = ['active', 'workspace'] if provider == 'chatgpt' else ['workspace']
    assert declaration['features']['monitor.chats']['options']['scope'] == expected_modes
    if available:
        assert contract['scope_verified'] is True and contract['query_error'] is None
        assert contract['catalog_schema'] == 'cae.feature-catalog.v1'
        effective = contract['effective']
        assert effective['schema'] == 'cae.effective-capabilities.v1'
        assert set(effective) == {'schema', 'observed_at', 'features'}
        assert effective['features']['identity.session']['readiness'] == 'ready'
        assert effective['features']['monitor.chats']['options']['scope'] == expected_modes
        if provider == 'claude':
            files = effective['features']['vault.trash.files']
            assert files['support'] == 'not_implemented' and files['readiness'] == 'unavailable'
            assert files['reason'] == 'STORAGE_IDENTITY_UNAVAILABLE'
    else:
        assert contract['scope_verified'] is False
        assert contract['effective'] is None
        assert contract['query_error'] == 'CAPABILITY_QUERY_UNAVAILABLE'
    serialized = json.dumps(report)
    for private in private_values:
        assert private not in serialized, private
    # The report projection must not copy the internal snapshot context or paths.
    def check_keys(value):
        if isinstance(value, dict):
            assert not set(value).intersection({'account_id', 'accountId', 'context_epoch', 'path', 'directory', 'handle'})
            for item in value.values():
                check_keys(item)
        elif isinstance(value, list):
            for item in value:
                check_keys(item)
    check_keys(contract)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('CAE_CHROMIUM_PATH', '/usr/bin/chromium'),
        headless=True, args=['--no-sandbox', '--disable-dev-shm-usage'])
    for provider in ('chatgpt', 'claude'):
        for surface in ('popup', 'panel', 'options'):
            width = {'popup': 370, 'panel': 320, 'options': 620}[surface]
            page = browser.new_page(viewport={'width': width, 'height': 900})
            page.set_default_timeout(8000)
            errors, requests = [], []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('request', lambda request: requests.append(request.url))
            raw = (ROOT / (surface + '.html')).read_text()
            scripts = re.findall(r'<script\s+src="([^"]+)"', raw)
            assert scripts[:len(PREFIX)] == PREFIX, surface
            assert 'lib/capability-runtime.js' in scripts and 'ui/tools-service.js' in scripts
            page.set_content(re.sub(r'<script\b[^>]*>.*?</script>|<link\b[^>]*>', '', raw, flags=re.S))
            page.add_style_tag(content=(ROOT / 'styles.css').read_text())
            page.evaluate(IO, {'provider': provider, 'manifest': json.loads((ROOT / 'manifest.json').read_text())})
            for module in MODULES:
                page.add_script_tag(content=(ROOT / module).read_text())
            page.evaluate(ATTACH)

            initial = expected_scope(page)
            private_values = [initial['accountId'], initial['epoch'], '/private/vault/capability-fixture']
            page.locator('#copySupportReport').click()
            page.wait_for_function('fixture.copies.length===1 && !document.getElementById("copySupportReport").disabled')
            assert_message(page, initial)
            assert_report(json.loads(page.evaluate('fixture.copies[0]')), provider, private_values)
            assert page.locator('#status').inner_text() == 'Support report copied.'
            assert page.evaluate('fixture.snapshots[0].context.account_id') == initial['accountId']
            assert page.evaluate('fixture.bridge.length') == 2, 'Both runtime identity checks use the actual transport.'
            assert page.evaluate('fixture.directoryReads>=2 && fixture.permissionQueries===1 && fixture.sameEntryChecks>=1')
            assert page.evaluate('fixture.metadataReads') == ['.cae/vault.json', 'workspace_registration']

            # The same projection is delivered by the existing download control.
            page.locator('#downloadSupportReport').click()
            page.wait_for_function('fixture.downloads.length===1 && fixture.downloads[0].text!==null')
            assert_message(page, initial)
            download = page.evaluate('fixture.downloads[0]')
            assert download['name'].startswith('CAE-support-' + provider + '-')
            assert_report(json.loads(download['text']), provider, private_values)

            # Hold a real resolved snapshot, then switch the UI epoch before reply.
            page.evaluate("fixture.mode='delay'")
            before = expected_scope(page)
            page.locator('#copySupportReport').click()
            page.wait_for_function('typeof fixture.pending==="function"')
            assert_message(page, before)
            page.evaluate("fixture.local.epoch='private-context-epoch-two';fixture.pending()")
            page.wait_for_function('!document.getElementById("copySupportReport").disabled')
            assert page.evaluate('fixture.copies.length===1 && fixture.downloads.length===1')
            assert page.locator('#status').inner_text() == 'Diagnostic report unavailable. Reconnect the provider and retry.'
            assert page.locator('#supportReportText').is_hidden()

            # An account-only switch must independently discard a pending download.
            before = expected_scope(page)
            page.locator('#downloadSupportReport').click()
            page.wait_for_function('typeof fixture.pending==="function"')
            assert_message(page, before)
            page.evaluate("fixture.local.accountId=fixture.provider==='chatgpt'?'private-account-two':'33333333-3333-4333-8333-333333333333_44444444-4444-4444-8444-444444444444';fixture.pending()")
            page.wait_for_function('!document.getElementById("downloadSupportReport").disabled')
            assert page.evaluate('fixture.copies.length===1 && fixture.downloads.length===1')
            assert page.locator('#status').inner_text() == 'Diagnostic report unavailable. Reconnect the provider and retry.'

            # A failed Worker query keeps declaration facts without fabricating readiness.
            page.evaluate("fixture.mode='unavailable'")
            current = expected_scope(page)
            private_values.extend([current['accountId'], current['epoch'], 'raw worker failure'])
            page.locator('#copySupportReport').click()
            page.wait_for_function('fixture.copies.length===2 && !document.getElementById("copySupportReport").disabled')
            assert_message(page, current)
            assert_report(json.loads(page.evaluate('fixture.copies.at(-1)')), provider, private_values, available=False)
            assert page.locator('#status').inner_text() == 'Support report copied.'
            assert page.evaluate('fixture.forbidden') == []
            assert not errors, errors
            assert not [url for url in requests if url.startswith(('http:', 'https:'))], requests
            print('PASS:', provider, surface, 'scoped capability copy/download, redaction, stale replies and unavailable query', flush=True)
            page.close()
    browser.close()
