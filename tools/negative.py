"""RES-0032. In-memory controls only."""
import io,sys
from zipfile import ZipFile
from check_standalone import inspect
with ZipFile(sys.argv[1]) as src:
    if inspect(src):
        sys.exit('Invalid baseline')
    for defect in ('legacy','missing'):
        buf=io.BytesIO()
        with ZipFile(buf,'w') as dest:
            for name in src.namelist():
                if defect=='missing' and name=='standalone/browser/worker.mjs':
                    continue
                dest.writestr(name,src.read(name))
            if defect=='legacy':
                dest.writestr('lib/vault.js','')
        with ZipFile(buf) as test:
            reason='legacy member lib/vault.js' if defect=='legacy' else 'standalone/browser/worker.mjs'
            if not any(reason in item for item in inspect(test)):
                sys.exit('Missed '+defect)
            print('PASS rejected',defect)
