"""Shared tree renders the same machine statuses in both lists and themes."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    for theme in ('light','dark'):
        page=browser.new_page(viewport={'width':390,'height':1000},color_scheme=theme)
        page.set_content('<div id="chats"></div><div id="files"></div>')
        page.add_style_tag(content=(root/'styles.css').read_text())
        for f in ['contracts/storage-status.js','contracts/ui-strings.js','contracts/status.js','ui/state.js','ui/tree.js']:
            page.add_script_tag(content=(root/f).read_text())
        page.evaluate('''()=>{const S=CAEStorageStatus, keys=['current','local_edit','file_missing','partial_update','checking','unchecked','saved','size_mismatch','failed']; for(const kind of ['chat','library']){const items=keys.map(key=>({id:key,title:key,statusKey:key}));CAEUITree.render(document.getElementById(kind==='chat'?'chats':'files'),{groups:[{id:'g',name:kind,items,selectableIds:keys}],selected:new Set(),collapsed:new Set(),onSelect:()=>{},onToggle:()=>{},kind});}}''')
        expected={'current':'success','local_edit':'warning','file_missing':'danger','partial_update':'warning','checking':'neutral','unchecked':'neutral','saved':'success','size_mismatch':'warning','failed':'danger'}
        colors={}
        for key,tone in expected.items():
            nodes=page.locator(f'.item-badge[data-status={key}][data-tone={tone}]')
            assert nodes.count()==2,key
            actual=nodes.evaluate_all('(xs)=>xs.map(x=>getComputedStyle(x).color)')
            assert actual[0]==actual[1],key
            colors[tone]=actual[0]
        assert len(set(colors.values()))==4,colors
        page.close()
    browser.close()
print('PASS: shared Chats / Files labels and four distinct status tones in light and dark Chromium')
