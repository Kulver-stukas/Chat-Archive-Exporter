"""Real Chromium hit-testing of the shared Current selector DOM and stylesheet."""
from pathlib import Path
import re
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
html = re.sub(r'<script\b[^>]*>.*?</script>', '', (ROOT / 'panel.html').read_text(), flags=re.S | re.I)
html = html.replace('<link rel="stylesheet" href="styles.css">', '<style>' + (ROOT / 'styles.css').read_text() + '</style>')
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    for width in (320, 400, 557):
        page = browser.new_page(viewport={'width': width, 'height': 920})
        page.set_content(html)
        page.evaluate('''() => {document.body.classList.add('message-selector-active');document.body.dataset.uiView='export';document.body.dataset.mode='current';for (const s of document.querySelectorAll('main > section')) if(s.id!=='currentSection')s.classList.add('hidden');for(const id of ['messageSelector','exportContentMenu'])document.getElementById(id).classList.remove('hidden');document.getElementById('quickVault').classList.add('hidden');}''')
        for button in page.locator('[data-message-selection]').all():
            button.scroll_into_view_if_needed()
            assert button.evaluate('e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}'), (width,button.inner_text())
            button.click(timeout=1500)
        print(f'PASS selector pointer hit-testing width={width}')
        page.close()
    browser.close()
