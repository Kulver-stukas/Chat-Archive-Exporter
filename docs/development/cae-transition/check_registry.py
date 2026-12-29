"""Read-only structural check. Run with Python 3.10+ from any directory."""
import csv
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
FIELDS = ['Feature', 'Decision', 'Evidence', 'Implementation', 'Regression',
          'Dependencies', 'Standalone', 'Known limitations']


def read(name):
    with (HERE / name).open(encoding='utf-8-sig', newline='') as stream:
        return list(csv.DictReader(stream, strict=True))


def check():
    rows = read('REGISTRY.csv')
    errors = []
    def require(condition, detail):
        if not condition:
            errors.append(detail)
    require(rows and list(rows[0]) == FIELDS, 'Expected eight ordered fields')
    decisions = set(re.findall(r'^## (D\d+) ', (HERE / 'DECISIONS.md').read_text(encoding='utf8'), re.M))
    cases = {r['Case'] for r in read('a3/evidence.csv')}
    guards = {r['Key'] for r in read('retirement.csv')}
    history = {r['ID']: r for r in read('b-exit.csv')}
    inventory = {r['ID']: r for r in read('dispositions.csv')}
    expected = {k: set(v['A3 cases'].split()) for k, v in inventory.items()}
    for claim in read('a3/claims.csv'):
        for op in claim['Operations'].split():
            expected.setdefault(op, set()).update(claim['Cases'].split())
    seen = set()
    for n, row in enumerate(rows, 2):
        if list(row) != FIELDS or not all((v or '').strip() for v in row.values()):
            errors.append(f'Row {n}: blank or malformed fields')
            continue
        key = row['Feature'].split()[0]
        require(re.fullmatch(r'[A-Z][A-Z0-9]+-\d{2,}', key) and key not in seen, f'Row {n}: invalid or duplicate {key}')
        seen.add(key)
        refs = set(re.findall(r'\bD\d+\b', row['Decision']))
        require(refs and refs <= decisions and re.search(r'#\d+', row['Decision']), key+' decision or issue')
        links = set(re.findall(r'\b[RG]\d\d\b', row['Dependencies']))
        require(links <= guards, key+' unknown guard')
        if key in expected:
            ids = set(row['Evidence'].partition(' · ')[0].split()[1:])
            require(row['Evidence'].startswith('A3 ') and expected[key] <= ids <= cases, key+' A3 evidence')
            require(set(history.get(key, {}).get('Dependencies', '').split()) <= links, key+' missing historical dependency')
        require(re.search(r'\b[0-9a-f]{7,40}\b', row['Implementation']), key+' missing revision')
        for field, base, suffix in [('Implementation', ROOT, ('.js','.py','.html','.md','.css')),
                                    ('Regression', ROOT / 'tests', ('.js','.py'))]:
            paths = row[field].partition(' · ')[0].split()
            for path in paths:
                file = (base / path).resolve()
                require(path.endswith(suffix) and base in file.parents and file.is_file(), key+' missing '+path)
        for qa in re.findall(r'\bQA-00(?:5[89]|[6-9]\d)[A-Z]?\b', str(row)):
            require((HERE / (qa+'.md')).is_file(), key+' missing '+qa)
        require(re.fullmatch(r'(Integrated|Partial|Candidate|Replaced|Deferred|Retired|Isolated) @ .+', row['Standalone']), key+' status')
    for name, keys in [('A.3', set(expected)), ('A.4', set(inventory)), ('B exit', set(history)),
                       ('A.2', {r['A.1 ID'] for r in read('a2/operation-paths.csv')})]:
        require(keys <= seen, name+' missing '+str(sorted(keys-seen)))
    if errors:
        raise SystemExit('\n'.join(errors))
    print(f'PASS {len(rows)} functions, {len(FIELDS)} fields. Structural checks only.')


if __name__ == '__main__':
    check()
