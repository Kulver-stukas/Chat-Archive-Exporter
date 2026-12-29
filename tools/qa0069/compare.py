"""Read-only byte/tree comparison. Keep the baseline outside both test roots."""
import hashlib,sys
from pathlib import Path

def observe(root):
    h=hashlib.sha256()
    for f in sorted(root.rglob('*')):
        if f.is_symlink() or getattr(f.lstat(),'st_file_attributes',0)&1024:
            raise ValueError()
        rel=f.relative_to(root).as_posix().encode()
        h.update(len(rel).to_bytes(4,'big')+rel)
        if f.is_dir():
            h.update(b'd')
        elif f.is_file():
            with f.open('rb') as src:
                data=hashlib.sha256()
                for b in iter(lambda:src.read(1048576),b''):
                    data.update(b)
            h.update(b'f'+data.digest())
        else:
            raise ValueError()
    return h.hexdigest()

def main():
    mode,source,baseline=sys.argv[1:]
    root=Path(source).resolve(strict=True)
    target=Path(baseline).resolve()
    if not root.is_dir() or target.is_relative_to(root) or mode not in ('before','after'):
        raise ValueError()
    value=observe(root)
    if observe(root)!=value:
        raise ValueError()
    if mode=='before':
        with target.open('x',encoding='ascii') as out:
            out.write(value)
        print('stable baseline created')
    elif value==target.read_text(encoding='ascii'):
        print('unchanged=true')
    else:
        print('unchanged=false')
        sys.exit(2)
if __name__=='__main__':
    try:
        main()
    except Exception:
        sys.exit('BLOCKED: check arguments, stability, permissions and local paths')
