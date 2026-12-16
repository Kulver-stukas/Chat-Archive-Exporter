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
    assert html.index('src="ui/vault-dialog.js"') < html.index('src="ui/snapshot-vault.js"')
for name in ('panel.js', 'ui/snapshot-vault.js'):
    controller = (root / name).read_text()
    assert "window.confirm('Change Vault" not in controller
    assert "window.confirm('Disconnect Vault" not in controller
    assert "kind:'change'" in controller and "kind:'disconnect'" in controller
    assert 'CAEUIVaultDialog.pickDirectory()' in controller

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CAE_CHROMIUM_PATH', '/usr/bin/chromium'),
                               headless=True, args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 320, 'height': 700})
    page.set_content('<button id="change">Change Vault</button><button id="disconnect">Disconnect Vault</button>')
    page.add_style_tag(content=(root / 'styles.css').read_text())
    page.add_script_tag(content=source)
    page.add_script_tag(content="""
      let calls=0,disconnected=0,outcome=null,error=null,mode='success',stale=false,activeAtPick=null;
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
        return CAEUIVaultDialog.confirm({kind,folder:'A',workspace:'Test · Workspace',
          perform:()=>{
            if(stale)throw Error('Workspace changed');
            if(kind==='change')return CAEUIVaultDialog.pickDirectory();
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
    browser.close()
print('Vault dialog: PASS (cancel, Escape, delayed confirmation/activation, abort, denied, stale, duplicate, disconnect)')
