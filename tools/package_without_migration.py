"""Build and verify both package variants with the optional rebuild module removed."""
import argparse
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('output', type=Path)
parser.add_argument('--smoke', action='store_true')
args = parser.parse_args()
out = args.output.resolve()
with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp) / 'core'
    shutil.copytree(ROOT, base, ignore=shutil.ignore_patterns('.git', 'dist', '__pycache__'))
    for name in ('inventory-v2.html', 'rebuild.html', 'ui/inventory-v2.js', 'ui/rebuild.js'):
        (base / name).unlink()
    shutil.rmtree(base / 'lib/migrations')
    for name in ('panel.html', 'options.html', 'popup.html'):
        page = base / name
        content, count = re.subn(r'<p><a href="inventory-v2.html"[^>]*>[^<]*</a></p>', '', page.read_text(encoding='utf8'))
        assert count == 1
        page.write_text(content, encoding='utf8')
    def run(tool, *params):
        subprocess.run([sys.executable, '-B', base / 'tools' / tool, *params], cwd=base, check=True)
    test, store = out / 'core.zip', out / 'core-store.zip'
    run('package_extension.py', test)
    run('package_store.py', store)
    for path in (test,store):
        with zipfile.ZipFile(path) as z:
            for entry in z.namelist():
                if entry.endswith(('.html','.js')):
                    assert not re.search(rb'(?:inventory-v2|rebuild)\.html|lib/migrations/|CAERebuildHost', z.read(entry)), entry
    run('verify_package.py', test, store, *(['--smoke'] if args.smoke else []))
