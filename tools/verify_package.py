"""Verify actual CI ZIPs; optionally start each as an unpacked MV3 extension."""
import argparse
import json
import re
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]


def verify(archive, prefix):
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
            assert data == (ROOT / rel).read_bytes(), ('Byte mismatch', name)
            files[rel] = data
        assert len(files) == len({name.casefold() for name in files}), 'Case collision'
        manifest = json.loads(files['manifest.json'])
        assert manifest == json.loads((ROOT / 'manifest.json').read_text())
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
                        globalThis.CAEArchiveStoragePort && chrome.runtime.onMessage.hasListeners())})''')
                assert result == {'version': manifest['version'], 'name': manifest['version_name'], 'ready': True}, result
                page = context.new_page()
                errors = []
                page.on('pageerror', lambda err: errors.append(str(err)))
                page.goto(worker.url.rsplit('/', 1)[0] + '/panel.html')
                expected = 'v' + manifest['version_name'] + ' (' + manifest['version'] + ')'
                page.wait_for_function('expected => document.querySelector(".version")?.textContent === expected', arg=expected, timeout=15000)
                assert not errors, errors
                print(f'PASS {archive.name}: actual MV3 service worker and panel version', flush=True)
            finally:
                context.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('store', type=Path)
    parser.add_argument('--smoke', action='store_true')
    args = parser.parse_args()
    for archive, prefix in ((args.source, 'chat-archive-exporter/'), (args.store, '')):
        manifest = verify(archive, prefix)
        if args.smoke:
            smoke(archive, prefix, manifest)
