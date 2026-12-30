"""Actual Chromium DOM and user-activation regression; the OS picker is stubbed.
Run with python tests/vault-dialog-browser.py. Authenticated native-picker QA is separate.
"""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
source = (root / 'ui/vault-dialog.js').read_text()
for name in ('panel', 'options', 'popup'):
    html = (root / (name + '.html')).read_text()
    assert html.index('src="ui/vault-dialog.js"') < html.index('src="ui/working-jobs.js"')
for name in ('panel.js', 'ui/snapshot-vault.js'):
    controller = (root / name).read_text()
    assert "window.confirm('Change Vault" not in controller
    assert "window.confirm('Disconnect Vault" not in controller
    assert "kind:'disconnect'" in controller
    assert "CAEUIVaultDialog.chooseDirectory(" in controller

def install_workspace(page):
    for module in ('contracts/pages.js', 'lib/page-controller.js', 'ui/page-views.js',
                   'ui/workspace-controller.js', 'ui/tools-service.js'):
        page.add_script_tag(content=(root/module).read_text())

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CAE_CHROMIUM_PATH', '/usr/bin/chromium'),
                               headless=True, args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 320, 'height': 700})
    page.set_content('<button id="change">Change Vault</button><button id="disconnect">Disconnect Vault</button>')
    page.add_style_tag(content=(root / 'styles.css').read_text())
    page.add_script_tag(content=(root/'contracts/ui-strings.js').read_text())
    page.add_script_tag(content=source)
    page.add_script_tag(content="""
      let calls=0,disconnected=0,outcome=null,error=null,mode='success',stale=false,activeAtPick=null,events=[];
      window.showDirectoryPicker=opts=>{
        calls++;activeAtPick=navigator.userActivation.isActive;
        if(!activeAtPick)throw new DOMException('Missing gesture','SecurityError');
        if(opts.mode!=='readwrite')throw Error('Wrong access mode');
        if(mode==='abort')return Promise.reject(new DOMException('User aborted','AbortError'));
        if(mode==='denied')return Promise.reject(new DOMException('Permission denied','NotAllowedError'));
        return Promise.resolve({name:'B'});
      };
      function open(kind){
        outcome='pending';error=null;
        return CAEUIVaultDialog.confirm({kind,folder:'A',workspace:'Test · Workspace',observe:v=>events.push(v),
          perform:()=>{
            if(stale)throw Error('Workspace changed');
            if(kind==='change')return CAEUIVaultDialog.pickDirectory(v=>events.push(v));
            disconnected++;return true;
          }
        }).then(v=>{outcome=v},e=>{error=e.name+': '+e.message;outcome='error'});
      }
      document.querySelector('#change').onclick=()=>open('change');
      document.querySelector('#disconnect').onclick=()=>open('disconnect');
    """)
    def show(kind):
        page.locator('#' + kind).click()
        dialog = page.locator('#vaultActionConfirm')
        assert dialog.is_visible()
        assert dialog.locator('[value=cancel]').evaluate('e=>e===document.activeElement')
        assert 'Vault: A' in dialog.inner_text()
        assert dialog.bounding_box()['width'] <= 320
        return dialog

    dialog = show('change')
    dialog.locator('[value=cancel]').click()
    page.wait_for_function('outcome===null')
    assert page.evaluate('calls') == 0
    show('change')
    page.keyboard.press('Escape')
    page.wait_for_function('outcome===null')
    assert page.evaluate('calls') == 0

    dialog = show('change')
    # Wait beyond typical transient activation from the original Change click;
    # the operator's later confirmation must generate a fresh activation.
    page.wait_for_timeout(6000)
    dialog.locator('[value=confirm]').click()
    page.wait_for_function("outcome?.name==='B'")
    assert page.evaluate('calls===1 && activeAtPick===true')

    page.evaluate("mode='abort'")
    show('change').locator('[value=confirm]').click()
    page.wait_for_function('outcome===null')
    assert page.evaluate('calls===2 && error===null')
    assert page.evaluate("events.slice(-4).map(x=>x.stage).join(',')==='confirmation_shown,confirmation_approved,picker_open,picker_abort'")
    assert page.evaluate("events.at(-1).errorName==='AbortError' && events.at(-2).userActivation===true")

    page.evaluate("mode='denied'")
    show('change').locator('[value=confirm]').click()
    page.wait_for_function("error?.startsWith('NotAllowedError')")
    assert page.evaluate('calls') == 3

    page.evaluate('stale=true')
    show('change').locator('[value=confirm]').click()
    page.wait_for_function("error?.includes('Workspace changed')")
    assert page.evaluate('calls') == 3

    page.evaluate('stale=false')
    show('disconnect').locator('[value=cancel]').click()
    page.wait_for_function('outcome===null')
    assert page.evaluate('disconnected') == 0
    dialog = show('disconnect')
    assert page.evaluate("CAEUIVaultDialog.confirm({kind:'disconnect',perform:()=>{disconnected++;return true}})") is None
    assert page.locator('#vaultActionConfirm').count() == 1
    dialog.locator('[value=confirm]').click()
    page.wait_for_function('outcome===true')
    assert page.evaluate('disconnected===1 && calls===3')
    assert page.locator('#vaultActionConfirm').count() == 0
    # Exercise the real common DOM projection; no controller-owned dropdown defaults.
    page.set_content('<input id="syncEnabled" type="checkbox"><label>Scope<select id="syncScope"><option value="active">Active</option><option value="workspace">Workspace</option></select></label><label>Enrollment<select id="syncEnrollment"><option value="tracked">Already saved in Vault</option><option value="tracked_and_new">Saved + newly created</option><option value="all">All conversations</option></select></label><input id="syncSources" type="checkbox"><button id="syncApply">Apply</button>')
    page.add_style_tag(content=(root / 'styles.css').read_text())
    for name in ['contracts/ui-strings.js','contracts/status.js','ui/state.js']:
        page.add_script_tag(content=(root/name).read_text())
    page.evaluate("""() => {
      window.policy={chat:true,scopes:['active','workspace'],enrollments:['tracked','tracked_and_new','all'],projectSources:true};
      window.draw=(state,bound)=>CAEUIState.paintMonitorSettings(document,policy,{editable:true,enrollmentView:CAEUIState.monitorEnrollment(state,policy,{bound})});
      window.a={enrollment:'all',scope:'workspace',vaultRelation:{state:'current'}};
      draw(a,true);
    }""")
    enrollment=page.locator('#syncEnrollment')
    assert enrollment.input_value()=='all' and enrollment.is_enabled()
    enrollment.select_option('tracked_and_new')
    page.evaluate('draw(a,true)')
    assert enrollment.input_value()=='tracked_and_new', 'same-checkpoint refresh preserves draft'
    page.evaluate('draw(a,false)')
    assert enrollment.input_value()=='' and enrollment.is_disabled()
    assert page.locator('#monitorEnrollmentHint').is_visible()
    page.evaluate("draw({...a,vaultRelation:{state:'parked'}},true)")
    assert enrollment.input_value()=='tracked' and enrollment.is_enabled()
    assert page.locator('#syncScope').input_value()=='active'
    page.evaluate('draw(a,true)')
    assert enrollment.input_value()=='all' and page.locator('#syncScope').input_value()=='workspace'
    assert not page.locator('#monitorEnrollmentHint').is_visible()
    assert enrollment.locator('option').count()==3
    page.evaluate("draw({...a,enabled:true,vaultRelation:{state:'unknown',reason:'checkpoint_pin_missing'}},true)")
    assert page.locator('#syncEnabled').is_enabled()
    page.locator('#syncEnabled').check()
    page.locator('#syncEnabled').uncheck()
    page.evaluate("draw({...a,enabled:true,vaultRelation:{state:'unknown',reason:'checkpoint_pin_missing'}},true)")
    assert page.locator('#syncEnabled').is_enabled(), 'saved active policy can still be paused even if draft is off'
    page.evaluate("draw({...a,enabled:false,vaultRelation:{state:'unknown',reason:'checkpoint_pin_missing'}},true)")
    assert page.locator('#recoverCheckpoint').is_visible() and page.locator('#recoverCheckpoint').is_enabled()
    assert page.locator('#syncEnabled').is_disabled() and enrollment.is_disabled()
    page.evaluate("draw({...a,enabled:false,vaultRelation:{state:'unknown',reason:'pin_read_failed'}},true)")
    assert page.locator('#recoverCheckpoint').is_hidden(), 'unknown read failure is not missing pin'

    # Exercise the real panel dispatcher with native confirmations disabled.
    # Only permission/picker, IndexedDB and worker responses are simulated.
    ui=browser.new_page(viewport={'width':360,'height':720})
    ui.set_content('<input id="outputFolder" type="checkbox" checked><button id="exportSelected">Save selection</button><section id="vaultSettings"></section><section id="currentSection"></section><section id="configurationSection"></section><section id="allSection"></section><section id="syncSection"></section><div hidden id="toolsDiagnostics"></div>')
    ui.add_script_tag(content=(root/'contracts/ui-strings.js').read_text())
    ui.add_script_tag(content=source)
    ui.add_script_tag(content=(root/'lib/vault-access.js').read_text())
    install_workspace(ui)
    ui.evaluate("""()=>{
      window.confirm=()=>{throw Error('Native confirm must not be called')};
      if(!crypto.randomUUID)crypto.randomUUID=()=>String(Math.random());
      window.picks=0;window.sent=[];window.epoch=1;
      let saved=null;
      window.ChatArchiveManualStore={
        bind:async()=>{},clearPayload:async()=>{},
        workingFolders:async(p,a,v)=>v===undefined?saved:(saved=v)
      };
      window.showDirectoryPicker=async()=>{
        if(!navigator.userActivation.isActive)throw Error('Picker lost activation');
        picks++;return {name:'QA',kind:'directory',queryPermission:async()=>'granted'};
      };
      window.chrome=window.chrome||{};
      chrome.runtime={sendMessage:async({options:o})=>{
        sent.push(o.action);
        if(o.action==='viewConfig')return {ok:true,result:{saved:'fixture',sections:[{scope:'account',title:'Account',body:'Test'}]}};
        return o.action==='collectionConfig'?{ok:false,error:'Configuration missing'}:{ok:true,result:{state:'ok',rootId:'root'}};
      }};
      window.ChatArchiveExportSelection={flushCurrentSelections:async()=>{},archivePolicy:async()=>({stamp:'a'.repeat(64)})};
      // No optional diagnostics module participates in ordinary startup.
      globalThis.CAEProviderTools=undefined;
      const service=CAEWorkspaceController.connect({descriptor:{id:'claude'},
        context:()=>({verified:true,epoch,accountId:'workspace',tabId:7}),selectedChats:()=>['qa-chat-1']});
      document.querySelector('#exportSelected').onclick=()=>service.save('all');
    }""")
    def act(area,action):
        ui.locator('#'+area+' [data-v3-action="'+action+'"]').click(timeout=5000)
    def approve():
        ui.locator('#vaultActionConfirm [value=confirm]').click(timeout=5000)
    act('vaultSettings','initialize')
    ui.keyboard.press('Escape')
    assert ui.evaluate('sent.length===0')
    act('vaultSettings','initialize')
    approve()
    act('configurationSection','collectionConfig')
    approve()
    ui.wait_for_function("document.querySelector('#configurationSection .vault-commands [role=status]').textContent==='Configuration missing'", timeout=5000)
    act('vaultSettings','initialize')
    approve()
    ui.locator('#exportSelected').click()
    approve()
    act('configurationSection','liveConfig')
    approve()
    assert ui.locator('[data-working-vault^="monitor"]').count()==0
    act('configurationSection','collection')
    act('configurationSection','collection')
    act('vaultSettings','reconnect')
    # This synthetic document keeps Configuration visible throughout. Verify
    # the scoped local reads separately from the exact gesture sequence.
    ui.wait_for_function("sent.at(-1)==='viewConfig' && sent.includes('open')",timeout=5000)
    sent=ui.evaluate('sent')
    assert [a for a in sent if a!='viewConfig']==['initialize','collectionConfig','initialize','selected','liveConfig','collection','collection','open'],sent
    assert [sent[i-1] for i,a in enumerate(sent) if a=='viewConfig']==['initialize','initialize','liveConfig','open'],sent
    assert ui.evaluate('picks')==5
    ui.locator('#exportSelected').click()
    ui.evaluate('epoch++')
    approve()
    assert ui.evaluate('sent')==sent
    # Render the shipping layout, CSS and navigation instead of relying on
    # synthetic sections alone. Test both provider mounts at panel size.
    import re
    for provider in ('chatgpt','claude'):
        layout=browser.new_page(viewport={'width':360,'height':650})
        html=re.sub(r'<script\b.*?</script>|<link[^>]*>', '', (root/'panel.html').read_text(),flags=re.S)
        layout.set_content(html)
        layout.add_style_tag(content=(root/'styles.css').read_text())
        layout.add_script_tag(content=(root/'ui/archive-views.js').read_text())
        layout.add_script_tag(content=(root/'lib/vault-access.js').read_text())
        install_workspace(layout)
        layout.evaluate('''provider=>{
          window.saved=null;
          if(!crypto.randomUUID)crypto.randomUUID=()=>String(Math.random());
          window.chrome=window.chrome||{};
          chrome.runtime={sendMessage:async()=>({ok:true,result:{rootId:'root'}})};
          window.ChatArchiveManualStore={workingFolders:async()=>saved,bind:async()=>{},clearPayload:async()=>{}};
          window.showDirectoryPicker=()=>{throw Error('Unexpected picker')};
          window.service=CAEWorkspaceController.attach(provider,()=>({verified:true,epoch:1,accountId:'qa',tabId:7}),()=>[]);
          CAEArchiveViews.mainView('panel','export','all');
        }''',provider)
        assert layout.locator('[data-v3-action=selected], [data-v3-action=save]').count()==0
        chosen=layout.locator('#allSection [data-v3-action=reviewSelected]')
        assert chosen.count()==1
        assert layout.locator('details.vault-commands, details > summary:text-is("Working Vault v3")').count()==0
        for action in ('initialize','open','forget','reconnect','accessProbe'):
            assert layout.locator('[data-v3-action="'+action+'"]').count()==1
            assert layout.locator('#vaultSettings [data-v3-action="'+action+'"]').count()==1
        assert chosen.is_hidden() and chosen.is_disabled()
        assert layout.locator('#vaultSettings [data-v3-action=open]').is_enabled()
        layout.evaluate('''()=>{
          window.saved={dir:{name:'QA',queryPermission:async()=>'granted'},rootId:'root'};
          window.dispatchEvent(new Event('focus'));
        }''')
        chosen.wait_for(state='visible',timeout=5000)
        assert chosen.is_enabled()
        layout.evaluate("CAEArchiveViews.mainView('panel','export','library')")
        assert chosen.is_hidden()
        layout.close()
    # A granted folder should be usable even with all details collapsed.
    # Simulate the authority boundary, never use a real provider or OS picker.
    for surface in ('popup','panel'):
        for provider in ('chatgpt','claude'):
            view=browser.new_page(viewport={'width':360,'height':650})
            src=(root/(surface+'.html')).read_text()
            view.set_content(re.sub(r'<script\b.*?</script>|<link[^>]*>', '', src, flags=re.S))
            view.add_style_tag(content=(root/'styles.css').read_text())
            view.add_script_tag(content=(root/'lib/vault-access.js').read_text())
            install_workspace(view)
            view.evaluate('''provider=>{
              window.sent=[];window.grant='granted';window.prompts=0;
              if(!crypto.randomUUID)crypto.randomUUID=()=>String(Math.random());
              const dir={name:'QA',kind:'directory',queryPermission:async()=>grant,
                requestPermission:async()=>{prompts++;return 'denied'}};
              window.ChatArchiveManualStore={workingFolders:async()=>({dir,rootId:'root'}),
               bind:async()=>{},clearPayload:async()=>{}};
              window.showDirectoryPicker=()=>{prompts++;throw Error('unexpected picker')};
              window.chrome=window.chrome||{};
              chrome.runtime={sendMessage:async({options:o})=>{
               sent.push(o);
               return {ok:true,result:{rootId:'root',state:'connected'}};
              }};
              window.service=CAEWorkspaceController.attach(provider,()=>({verified:true,epoch:1,accountId:'workspace',tabId:7}),()=>[]);
            }''',provider)
            view.wait_for_function("document.querySelector('.panel-head').textContent.includes('QA · connected')",timeout=5000)
            assert view.evaluate('window.service.ready()')
            assert view.locator('#allSection [data-v3-action=reviewSelected]').is_enabled()
            assert view.locator('#currentSection [data-v3-action=reviewUploads]').get_attribute('hidden') is None
            assert view.evaluate("sent.length>0&&sent.every(o=>o.passive&&o.action==='open')&&prompts===0")
            view.evaluate("window.grant='prompt';window.dispatchEvent(new Event('focus'))")
            view.wait_for_function("document.querySelector('.panel-head').textContent.includes('QA · prompt')",timeout=5000)
            assert view.locator('.panel-head').get_by_text('Reconnect v3',exact=True).is_visible()
            assert view.evaluate("prompts===0&&sent.every(o=>o.passive)")
            assert view.locator('#currentSection [data-v3-action=reviewUploads]').is_disabled()
            assert view.locator('#currentSection [data-v3-action=reviewUploads]').get_attribute('hidden') is not None
            view.close()
    print('PASS passive v3 popup and panel startup and focus for both providers')
    ui.close()
    browser.close()
print('Vault dialog: PASS (cancel, Escape, delayed confirmation/activation, abort, denied, stale, duplicate, disconnect, Enrollment projection)')
