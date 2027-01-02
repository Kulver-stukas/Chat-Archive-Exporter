from pathlib import Path
import csv,re,json
D=Path(__file__).parent
def read(file,key):
    with (D/(file+'.csv')).open() as f:
        rows=list(csv.DictReader(f))
    assert rows and all(None not in r and all(r.values()) for r in rows),file
    assert len(rows)==len({r[key] for r in rows}),file
    return {r[key]:r for r in rows}
commands=read('commands','id')
states=read('states','state')
events=read('events','event')
mods=read('modules','file')
controls=read('controllers','module')
risks=read('risks','id')
actual={k[3:-3] for k,r in mods.items() if k.startswith('ui/') and r['distribution']!='excluded'}
assert actual<=controls.keys(),actual-controls.keys()
assert {r['AH_control'] for r in commands.values()}-{'-'}==set(read('../ux13c-commands','AH-88'))
for k,r in commands.items():
    assert k.split('.')[0]==r['state'] and r['state'] in states and r['kind'] in ['query','execute']
    assert r['prerequisite'] in 'local user session live bound write liveBound liveWrite'.split()
for r in events.values():
    assert states[r['target']]['owner']==r['producer']
assert all(s+'.changed' in events for s in states)
for line in (D/'README.md').read_text().splitlines():
    if line.startswith('    {'):
        item=json.loads(line)
        if 'kind' in item:assert commands[item['id']]['kind']==item['kind']
        if 'event' in item:assert item['event'] in events
print('UI-0 structure OK',len(commands),len(events),len(states),len(actual),len(risks))
