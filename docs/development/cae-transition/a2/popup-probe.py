"""Run on an .88 checkout from its root. Operates only on temporary copies."""
import ast
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

def exercise(root, cmd):
    p = subprocess.run(cmd, cwd=root, text=True, stdout=subprocess.PIPE,
                       stderr=subprocess.STDOUT, timeout=90)
    if p.returncode:
        raise RuntimeError(p.stdout[-800:])
    return p.stdout

def check(root):
    for kind in ('extension', 'store'):
        exercise(root, [sys.executable, 'tools/package_'+kind+'.py', kind+'.zip'])
    exercise(root, [sys.executable, 'tools/verify_package.py', 'extension.zip', 'store.zip'])
    rows = {}
    for kind in ('extension', 'store'):
        with zipfile.ZipFile(root/(kind+'.zip')) as z:
            rows[kind] = {f.removeprefix('chat-archive-exporter/'):hashlib.sha256(z.read(f)).hexdigest()
                          for f in z.namelist()}
    for suite in tests:
        exercise(root, ['node', 'tests/'+suite+'.test.js'])
    return rows

tests = ['ui-state','ui-worker','provider-current-ui','manual-worker-routes','worker-tab-recovery']
with tempfile.TemporaryDirectory(prefix='cae-popup-') as temp:
    root = Path(temp)/'checkout'
    shutil.copytree(Path.cwd(),root,ignore=shutil.ignore_patterns('.git','dist','node_modules','__pycache__'))
    assert 'panel.js' in (root/'popup.html').read_text()
    assert 'popup.js' not in (root/'popup.html').read_text()
    workflow = (root/'.github/workflows/publish-release.yml').read_text().splitlines()
    required = next(ast.literal_eval(s.split('=',1)[1].strip()) for s in workflow
                    if s.strip().startswith('required=') and "'popup.js'" in s)
    before = check(root)
    original = (root/'popup.js').read_bytes()
    (root/'popup.js').unlink()
    after = check(root)
    (root/'popup.js').write_bytes(original)
    restored = check(root)
    assert before == restored
    for key in before:
        assert set(before[key])-set(after[key]) == {'popup.js'}
        assert all(before[key].get(k)==v for k,v in after[key].items())
    missing = [sorted(set(required)-set(v['extension'])) for v in (before,after,restored)]
    assert missing == [[],['popup.js'],[]]
    print(json.dumps(dict(tests=tests,variants=['baseline','removed','restored'],
                          packageVerification=['pass']*3,testsPassed=[len(tests)]*3,
                          missingFromWorkflowList=missing,restoredEqual=True),indent=2))
