"""RES-0033A. Isolated package checks. Never change the supplied archive."""
import io,json,sys
from zipfile import ZipFile
from check_standalone import inspect
defects={'legacy':'legacy member lib/vault.js','missing':'standalone/browser/worker.mjs',
         'host':'standalone/browser/access-host.mjs','permission':'unexpected offscreen permission'}
with ZipFile(sys.argv[1]) as src:
    if inspect(src):
        sys.exit('Invalid baseline')
    for defect,reason in defects.items():
        buf=io.BytesIO()
        with ZipFile(buf,'w') as dest:
            for name in src.namelist():
                if defect in ('missing','host') and name==reason:
                    continue
                data=src.read(name)
                if defect=='permission' and name=='manifest.json':
                    m=json.loads(data)
                    m['permissions'].append('offscreen')
                    data=json.dumps(m)
                dest.writestr(name,data)
            if defect=='legacy':
                dest.writestr('lib/vault.js','')
        with ZipFile(buf) as test:
            if not any(reason in item for item in inspect(test)):
                sys.exit('Missed '+defect)
            print('PASS rejected',defect)
