"""Exercise the exact previous package and candidate in one fresh Chromium profile."""
import argparse
import os
import shutil
import tempfile
import zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def run(old, new):
    script = (ROOT / 'tests/dialogue-storage-upgrade-browser.js').read_text(encoding='utf-8')
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
        unpack = Path(tmp) / 'unpacked'
        profile = Path(tmp) / 'profile'
        extension = unpack / 'chat-archive-exporter'
        baseline = None
        for archive, phase in [(old, 'before'), (new, 'after')]:
            if unpack.exists():
                shutil.rmtree(unpack)
            with zipfile.ZipFile(archive) as z:
                assert z.testzip() is None
                for item in z.namelist():
                    assert item.startswith('chat-archive-exporter/') and '..' not in Path(item).parts
                z.extractall(unpack)
            context = p.chromium.launch_persistent_context(str(profile), channel='chromium', headless=True,
                executable_path=os.environ.get('CAE_CHROMIUM_PATH') or None,
                args=['--disable-extensions-except=' + str(extension), '--load-extension=' + str(extension)])
            try:
                worker = next((w for w in context.service_workers if w.url.startswith('chrome-extension://')), None)
                if worker is None:
                    worker = context.wait_for_event('serviceworker', predicate=lambda w: w.url.startswith('chrome-extension://'), timeout=30000)
                result = worker.evaluate(script, phase)
                assert result['providers'] == ['chatgpt', 'claude'], result
                if baseline is None:
                    baseline = result
                else:
                    assert baseline['id'] == result['id'] and baseline['version'] == '0.2.2.57' and result['version'] == '0.2.2.58', (baseline, result)
                print('PASS upgrade', phase, result, flush=True)
            finally:
                context.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('old', type=Path)
    parser.add_argument('new', type=Path)
    args = parser.parse_args()
    run(args.old, args.new)
