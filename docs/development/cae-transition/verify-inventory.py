"""Frozen .88 review. Run with --tables in the handoff, otherwise use an A.4 checkout."""
import argparse, collections, csv, pathlib, re, subprocess, sys
here = pathlib.Path(__file__).resolve().parent
root = here.parents[2]
def table(name):
    with (here/(name+'.csv')).open(encoding='utf8', newline='') as f:
        data = list(csv.DictReader(f))
    assert data and all(None not in r and None not in r.values() for r in data)
    return data
def export(name, header, data):
    if args.output:
        args.output.mkdir(exist_ok=True, parents=True)
        with (args.output/(name+'.csv')).open('x', newline='', encoding='utf8') as f:
            w=csv.writer(f,lineterminator='\n')
            w.writerow(header)
            w.writerows(data)
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--tables',action='store_true')
parser.add_argument('--tests',action='store_true')
parser.add_argument('--output',type=pathlib.Path,help='New CSV reports in a separate output directory')
args=parser.parse_args()
if not __debug__ or (args.tables and args.tests):
    parser.error('Enable assertions and choose one mode')
ops=table('dispositions')
ids={r['ID'] for r in ops}
cases={r['Case'] for r in table('a3/evidence')}
assert len(ids)==len(ops)==37
for row,src in zip(ops,table('a2/operation-paths'),strict=True):
    assert all(row.values()) and row['ID']==src['A.1 ID']
    assert (row['Caller at 79b98a6'],row['Baseline test'])==(src['Entry and dispatch'],src['A.1 test'])
    assert set(row['A3 cases'].split()) <= cases
gates=table('retirement')
assert len(gates)==len({r['Key'] for r in gates})==16
for r in gates:
    assert all(r.values()) and set(r['Operations'].split())<=ids
assert all(set(c['Operations'].split())<=ids for c in table('a3/claims'))
named={r['Baseline test'] for r in ops}|{r['Control'] for r in gates}
named.update(x+'.test.js' for x in 'archive-job-runtime worker-access-messages manual-cancel-safety configuration-api continuity87 manual-worker-routes sync-access-lifecycle provider-contracts architecture-parity'.split())
assert named<={r['Test suite'] for r in table('native-results') if r['Status']=='passed'}
# Match the reviewed source lines to primary consumers. Multiple consumers may share a call.
rules={
 'panel.js':'''20 ACC-03
64-78 UI-01
148 LEG-01
202-204 UI-01 UI-02
409 CUR-02
447-667 UI-03
673 ACC-01
796-844 BAT-01
988 MON-05
1002 LIB-02
1023 ACC-02
1064-1187 ACC-01
1279-1285 CUR-03 CUR-04 BAT-02 BAT-03
1317 CFG-02
1407 CFG-01
1537 CUR-01
1565 MON-06
1584-1699 MON-01
1718-1723 DG-01
1729-1743 MT-02
1773-2049 MT-01
2091-2094 MT-02
2270 TR-01
2291-2316 LEG-01
2332-2359 DG-01
2419 UI-01
2446 MON-02
2458 ACC-01
2483-2508 UI-03
2514-2538 UI-01
2567 LIB-01
2610 CFG-01 JOB-01
2674 LEG-01
2687-2696 UI-01
2703 UI-03''',
 'popup.js':'5-13 UI-01 JOB-01',
 'providers/chatgpt/api.js':'6-499 UI-03',
 'providers/claude/api.js':'60 CUR-01',
 'providers/claude/job-profile.js':'3 UI-03',
 'providers/claude/storage-profile.js':'12 ACC-03',
 'ui/archive-views.js':'41-74 MON-01\n103 UI-01\n124-126 CUR-03 BAT-02\n164 BAT-02 BAT-03\n186-187 MT-01\n212-231 MON-01',
 'ui/catalog-monitor.js':'11-24 MON-05',
 'ui/journal-maintenance.js':'11-13 MT-02',
 'ui/navigation.js':'7-15 UI-01',
 'ui/polling-monitor.js':'13-52 MON-03 MON-06',
 'ui/provider-shell.js':'7 UI-03\n12-33 EXT-01\n61-88 UI-03\n128-138 UI-01\n140 UI-03\n159-162 UI-01\n168 UI-03\n172 MT-01\n184 UI-01\n262 BAT-02 CUR-03\n270 UI-01\n276 UI-03\n277-291 UI-01',
 'ui/snapshot-vault.js':'7 ACC-03\n15-88 ACC-01\n89 CUR-04 BAT-03 LIB-02 CFG-02\n99 ACC-01\n103-106 DG-01\n115-124 MT-02\n125 DG-01\n133 TR-01 ACC-01 JOB-01',
 'ui/state.js':'186 ACC-01\n219 JOB-01\n228 UI-03\n243-274 MON-01',
 'ui/tools-service.js':'10-54 DG-01\n128-129 ACC-01\n142 V3-02\n147 MON-04\n163-168 ACC-01\n181-205 LEG-01\n221-230 RD-01\n254 V3-01\n272 V3-02\n399-409 DG-01',
 'ui/trash-controller.js':'75-141 TR-01',
 'ui/vault-dialog.js':'50 ACC-01',
 'ui/widget.js':'62-161 UI-02',
 'ui/worker-ui.js':'10-29 UI-03\n33-36 UI-02\n41-52 UI-03\n114-115 UI-02\n136-149 BAT-01\n156-157 UI-02\n161-167 UI-01\n172-189 UI-02\n193-205 UI-02 UI-03\n213-233 UI-02'}
matches=[]
calls=table('a2/boundary-calls')
for row in calls:
    f,n=row['Module'],int(row['Line'])
    hit=[]
    for rule in rules[f].splitlines():
        interval,*keys=rule.split()
        bounds=list(map(int,interval.split('-')))
        if bounds[0]<=n<=bounds[-1]:
            hit.append(keys)
    assert len(hit)==1 and set(hit[0])<=ids,row
    matches.append([f,n,row['Column'],row['Enclosing function'],row['Call expression'],' '.join(hit[0])])
assert len(matches)==314
export('calls',['Module','Line','Column','Function','Expression','Primary consumers'],matches)
actions={}
for names,op,rule in [
 ('initialize open reconnect forget','ACC-01','ordinary access before shortcut removal'),
 ('save','CUR-04','full current commit'),('selected','BAT-03','per-item receipt'),
 ('inspect','V3-01','retain verified inspection in ordinary status'),
 ('batchStatus append','V3-02','session status and exact association'),
 ('versions uploads','LIB-03','exact representation readback'),
 ('monitorStart monitorPause monitorStatus','MON-04','one scheduler with tracked parity'),
 ('liveConfig configHistory','CFG-02','preserve direct capture and history'),
 ('saveConfiguration','CFG-02','retire indexed import only'),
 ('changeOutput readable collection collectionConfig','RD-01','preserve service and consent'),
 ('inventory replicaReview restore','MT-03','verified generation and explicit recovery'),
 ('review','MT-03','isolate retention diagnostics without delete rights'),
 ('previewRebuild rebuild policyCompare policyExport resetPass defer reconcile preserve','LEG-01','retire inline legacy entry')]:
    for name in names.split():
        assert name not in actions and op in ids
        actions[name]=(op,rule)
working=table('a2/working-routes')
assert len(working)==len(actions)==33 and set(actions)=={r['Action'] for r in working}
export('actions',['Action','Dispatch','Operation','Required outcome'],[[r['Action'],r['Dispatch'],*actions[r['Action']]] for r in working])
groups=table('a2/control-routes')
controls=[r for r in table('entry-points') if r['Surface'].endswith('.html')]
assert len(controls)==503 and len(groups)==179
def locations():
    for r in groups:
        assert any(i.startswith(r['Family']+'-') for i in ids)
        for location in r['Surface locations'].split():
            yield location,r['Selector']
assert collections.Counter(locations())==collections.Counter((r['Surface']+':'+r['Line at 79b98a6'],r['Control or selector']) for r in controls)
print('37 groups, 16 decisions, 503 markup locations, 179 selector groups, 314 calls, 33 actions,',len(named),'selected suites', flush=True)
if args.tables:
    sys.exit(0)
files=[p for folder in ['.','lib','ui','providers','contracts'] for p in (root.glob('*.js') if folder=='.' else (root/folder).rglob('*.js'))]
src={p.relative_to(root).as_posix():p.read_text(encoding='utf8').splitlines() for p in files}
for f,n,column,fn,expr,op in matches:
    assert src[f][n-1][int(column)-1:].replace('?.','.').startswith(expr.split('(')[0]),(f,n)
mirror=re.findall(r"'(\w+)'",'\n'.join(src['ui/tools-service.js'][92:101]))
assert len(mirror)==38 and len(set(mirror))==21 and set(mirror)<=actions.keys()
for r in working:
    assert r['Action'] in src['ui/tools-service.js'][int(r['Tools registration line'])-1]
compat='\n'.join(src['lib/archive-jobs.js']).split('function compatibility(')[1].split('return Object.freeze')[0]
tokens=re.compile(r'\bCAE_[A-Z_]+\b')
wires={name:[] for name in tokens.findall(compat)}
for f,lines in src.items():
    if f=='lib/archive-jobs.js': continue
    for n,line in enumerate(lines,1):
        for t in set(tokens.findall(line)) & wires.keys():
            wires[t].append(f+':'+str(n))
export('compatibility',['Wire','Other literal sites'],[[k,' '.join(v) or 'none'] for k,v in sorted(wires.items())])
print(len(src),'JS files,',len(wires),'compatibility names,',sum(not v for v in wires.values()),'without other literal site,',sum(any(not p.startswith('worker.js:') for p in v) for v in wires.values()),'outside worker and dispatcher',flush=True)
if args.tests:
    for test in sorted(named):
        p=subprocess.run(['node','tests/'+test],cwd=root,capture_output=True,text=True,timeout=150)
        if p.returncode:
            print(p.stdout,p.stderr)
            p.check_returncode()
        print('PASS',test,flush=True)
