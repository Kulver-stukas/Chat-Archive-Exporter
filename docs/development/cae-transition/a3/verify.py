"""Run from a full checkout. With --tables, verify just the portable A.3 data."""
import csv, pathlib, subprocess, sys, json
here = pathlib.Path(__file__).resolve().parent
root = here.parents[3]
def table(path):
    with (here / path).open(encoding='utf8', newline='') as f:
        rows = list(csv.DictReader(f))
    assert rows and all(None not in r and None not in r.values() for r in rows)
    return rows
decl = table('../provider-capabilities.csv')
paths = table('../a2/operation-paths.csv')
native = {r['Test suite'] for r in table('../native-results.csv') if r['Status']=='passed'}
cases = table('evidence.csv')
claims = table('claims.csv')
ids = {r['Case'] for r in cases}
op = {r['A.1 ID'] for r in paths}
assert len(op)==len(paths)==37 and len(ids)==len(cases)
key = lambda r:(r['Provider'],r['Feature'])
assert len(claims)==len(decl)==len(set(map(key,decl)))==46
assert list(map(key,claims))==list(map(key,decl))
actions = [x['Action'] for x in table('../a2/working-routes.csv')]
review = (here/'review.md').read_text(encoding='utf8').split('## Application')[1].split('Additional mixed')[0]
grouped = [a for line in review.splitlines() if line.startswith('| ') and not line.startswith('| Existing') for a in line.split('|')[1].strip().split(', ')]
assert len(set(actions))==33 and sorted(actions)==sorted(grouped)
assert [r['scenario'] for r in table('access-template.csv')]==['S'+str(i) for i in range(1,7)]
tests = {p[6:] for r in decl for p in r['Paths from declaration'].split(', ') if p.startswith('tests/')}
assert len(tests)==37
tests.update(r['A.1 test'] for r in paths)
for c,d in zip(claims,decl):
    assert all(v.strip() for v in c.values())
    assert c['Support']==d['Declared support'] and c['Coverage']==d['Declared coverage']
    assert set(c['Operations'].split())<=op and set(c['Cases'].split())<=ids
    tests.update(c['Controls'].split())
assert all(x in native for x in tests),tests-native
assert ids=={x for c in claims for x in c['Cases'].split()}
assert len(table('config-results.csv'))==11 and len(table('batch-results.csv'))==6
print(len(claims),'claims,', len(ids),'evidence rows,',len(tests),'baseline suites selected')
if '--tables' in sys.argv:
    sys.exit(0)
for provider in ['chatgpt','claude']:
    data=json.loads(subprocess.check_output(['node','-p',
        f"JSON.stringify(require('./providers/{provider}/capabilities.js'))"],cwd=root))
    actual=data['declaration']['features']
    expected={r['Feature']:r for r in decl if r['Provider']==provider}
    assert set(actual)==set(expected)
    for feature,r in expected.items():
        x=actual[feature]
        assert (x['support'],x['coverage'],x.get('facets',{}))==(r['Declared support'],r['Declared coverage'],json.loads(r['Facets']))
        assert ', '.join(x.get('evidence',[]))==r['Evidence IDs']
        assert sorted({p for e in x.get('evidence',[]) for p in data['evidence'][e]['paths']})==list(filter(None,r['Paths from declaration'].split(', ')))
        for p in filter(None,r['Paths from declaration'].split(', ')):
            assert (root/p).is_file(),p
    assert actual['monitor.chats']['options']==dict(scope=['active','workspace'] if provider=='chatgpt' else ['workspace'],enrollment=['tracked','tracked_and_new','all'])
    kinds={'canvas','writing_block','research_report'} if provider=='chatgpt' else {'artifact'}
    for field in ['native_document_types','native_document_acquisition']:
        assert set(data['declaration'][field])==kinds
    for kind in kinds:
        assert data['declaration']['native_document_types'][kind]['presence']=='observed'
        assert data['declaration']['native_document_acquisition'][kind]==dict(identify='implemented',representation='implemented',original='not_implemented')
out=subprocess.check_output(['node',str(here/'config-probe.cjs')],cwd=root,text=True)
assert out==(here/'config-results.csv').read_text(encoding='utf8')
out=subprocess.check_output(['node',str(here/'batch-probe.cjs')],cwd=root,text=True)
assert out==(here/'batch-results.csv').read_text(encoding='utf8')
for test in sorted(tests):
    p=subprocess.run(['node','tests/'+test],cwd=root,capture_output=True,text=True,timeout=120)
    if p.returncode:
        print(p.stdout,p.stderr)
        p.check_returncode()
    print('PASS',test,flush=True)
