"""Compare QA-0058 case 04 locally without emitting names, identifiers or texts."""
import argparse
import hashlib
import json
import zipfile
from pathlib import Path


def inspect(path):
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        if len(names) != len(set(names)) or z.testzip() is not None:
            raise ValueError
        report = json.loads(z.read('export-report.json'))
        if report.get('schema') != 'cae.conversation-zip-report.v1':
            raise ValueError
        counts = {k: report[k] for k in ('selection_count', 'prepared', 'failed', 'partial')}
        if any(type(v) is not int or v < 0 for k,v in counts.items() if k != 'partial') or type(counts['partial']) is not bool:
            raise ValueError
        hashes = {}
        for info in z.infolist():
            if info.is_dir():
                continue
            h = hashlib.sha256()
            with z.open(info) as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b''):
                    h.update(block)
            hashes[info.filename] = h.digest()
        return counts, hashes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('control', type=Path)
    parser.add_argument('candidate', type=Path)
    args = parser.parse_args()
    try:
        if args.control.samefile(args.candidate):
            raise ValueError
        a, left = inspect(args.control)
        b, right = inspect(args.candidate)
    except Exception:
        print('INVALID INPUT. Use two separate readable Chats ZIPs with the batch report and valid CRCs.')
        return 2
    changed = {k for k in left.keys() & right.keys() if left[k] != right[k]}
    expected = dict(selection_count=2, prepared=2, failed=0, partial=False)
    ok = a == b == expected and left == right and sum(k.startswith('Chats/') and k.endswith('.md') for k in left) >= 2
    print(json.dumps(dict(A=a, B=b, missing=len(left.keys()-right.keys()), added=len(right.keys()-left.keys()),
                          changed=len(changed), identical=len(left.keys() & right.keys())-len(changed),
                          exact_control=ok), sort_keys=True))
    return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
