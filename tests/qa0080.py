"""QA-0080. Run in the kit folder. Reports never contain local paths or hashes."""
import csv,sys,time,uuid,os
from pathlib import Path
from qa0079 import check,sha,require
def pages(root):
    return {f.relative_to(root):(sha(f.read_bytes()),f.stat().st_mtime_ns)
            for f in root.glob('*/chat-*') if f.suffix in ('.html','.md') and f.parent.name!='.retired'}
def classify(before,after):
    a,b=set(before),set(after)
    diff={p for p in a&b if before[p]!=after[p]}
    if not diff and not b-a and len(a-b)==2 and len({p.stem for p in a-b})==1:return 'removed'
    if not diff and not a-b and len(b-a)==2 and len({p.stem for p in b-a})==1:return 'added'
    if a==b and len(diff)==2 and len({p.stem for p in diff})==1 and all(before[p][0]!=after[p][0] for p in diff):return 'updated'
    return 'other'
def wait(root,before,expected):
    start=time.monotonic()
    while time.monotonic()-start<360:
        time.sleep(2)
        try:
            current=pages(root)
            if classify(before,current)!=expected:continue
            check(root)
            if current==pages(root):return current,int(time.monotonic()-start)
        except (ValueError,OSError):pass
    raise TimeoutError()
def probes(root):
    # Exclusive disposable mirror only. Do not overwrite foreign edits on rollback.
    path=root/('qa80-'+uuid.uuid4().hex+'.txt')
    value=b'QA80 probe'
    with path.open('xb') as f:f.write(value)
    try:
        input('Update now -> UNTRACKED_OUTPUT. Enter: ')
        require(path.read_bytes()==value)
    finally:
        if path.is_file() and not path.is_symlink() and path.read_bytes()==value:path.unlink()
    path=next(root.glob('*/chat-*.md'))
    value=path.read_bytes()
    tag=b'\nQA80 temporary local edit\n'
    with path.open('ab') as stream:stream.write(tag)
    try:
        input('Update now -> LOCAL_EDIT. Enter: ')
        require(path.read_bytes()==value+tag)
    finally:
        if path.is_file() and not path.is_symlink() and path.read_bytes()==value+tag:
            with path.open('r+b') as stream:
                if stream.read()==value+tag:stream.truncate(len(value))
    require(path.read_bytes()==value)
def main():
    provider=sys.argv[1].upper()
    require(provider in ('G','C'))
    root=Path(input('Mirror M: ').strip().strip('"')).resolve(strict=True)
    require((root/'Index.md').is_file() and not (root/'.cae').exists())
    info=check(root)
    require(info['chats']>0)
    snap=Path(input('Snapshot S: ').strip().strip('"')).resolve(strict=True)
    require(root!=snap and root not in snap.parents and snap not in root.parents)
    static=check(snap)
    with open('events-'+provider+'-'+uuid.uuid4().hex[:8]+'.csv','x',newline='') as f:
        out=csv.writer(f)
        out.writerow(['provider','event','disk_check','seconds'])
        def log(event,seconds=0,result='PASS'):
            out.writerow([provider,event,result,seconds]);f.flush();print(event,result,seconds)
        log('initial')
        try:
            before=pages(root)
            if provider=='G' and '--trash-only' not in sys.argv:
                print('Save one new reply to existing T in W. Close UI and tabs.')
                before,t=wait(root,before,'updated');log('change',t)
            print('Move one saved chat T to local Trash. Close UI and tabs.')
            hidden,t=wait(root,before,'removed');log('trash',t)
            print('Restore that chat. Close UI and tabs.')
            restored,t=wait(root,hidden,'added')
            require({p:v[0] for p,v in before.items()}=={p:v[0] for p,v in restored.items()})
            log('restore',t)
            if '--probe-copy' in sys.argv:
                probes(root);log('probe_bytes')
            require(check(snap)==static);log('snapshot_unchanged')
        except TimeoutError:
            log('timeout',360,'BLOCKED');raise
        except Exception:
            log('check',0,'FAIL');raise
if __name__=='__main__':
    try:main()
    except (Exception,KeyboardInterrupt):
        print('Stopped. Inspect access, local files and mirror status.');sys.exit(1)
