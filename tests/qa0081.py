"""QA-0081 read-only watcher. Run from unpacked kit."""
from pathlib import Path
import time,csv,uuid,sys,hashlib
from qa0079 import check,require
from qa0080 import pages,classify
def wait_pair(root,previous,event,match=None,limit=480):
    start=time.monotonic()
    while time.monotonic()-start<limit:
        time.sleep(2)
        try:
            found=pages(root)
            if classify(previous,found)!=event:continue
            delta={p for p in previous.keys()|found.keys() if previous.get(p)!=found.get(p)}
            if match is not None:require(match==delta)
            info=check(root)
            require(info['chats']*2==len(found))
            index=(root/'Index.md').read_text(encoding='utf8')
            for p in delta:
                if p.suffix=='.md':require((p.as_posix() in index)==(event!='removed'))
            if pages(root)==found:return found,delta,round(time.monotonic()-start)
        except (OSError,ValueError):pass
    raise TimeoutError()
def verify_kit():
    for line in Path('SHA256SUMS').read_text(encoding='utf8').splitlines():
        h,p=line.split('  ',1)
        require(Path(p).resolve().is_relative_to(Path.cwd().resolve()))
        require(hashlib.sha256(Path(p).read_bytes()).hexdigest()==h)
def main():
    provider=sys.argv[1].upper()
    require(provider in ('G','C'))
    verify_kit()
    root=Path(input('Mirror M: ').strip().strip('"')).resolve(strict=True)
    require((root/'Index.md').is_file() and not (root/'.cae').exists())
    info=check(root)
    before=pages(root)
    require(len(before)==2*info['chats']>0)
    with open('qa81-'+provider+'-'+uuid.uuid4().hex[:8]+'.csv','x',newline='') as f:
        out=csv.writer(f);out.writerow(['provider','event','disk_result','seconds','chats'])
        def log(event,elapsed,data,status='PASS'):
            out.writerow([provider,event,status,elapsed,len(data)//2]);f.flush()
            print(event,status,elapsed,len(data)//2)
        log('baseline',0,before)
        try:
            event='change'
            if provider=='G' and '--change' in sys.argv:
                print('Save a new reply in an existing chat. Close panel and tabs.')
                before,_,elapsed=wait_pair(root,before,'updated')
                log(event,elapsed,before)
            if provider=='G' or '--trash' in sys.argv:
                event='trash'
                print('Move ONE saved chat to local Trash. Close panel and tabs.')
                hidden,removed,elapsed=wait_pair(root,before,'removed')
                log(event,elapsed,hidden)
                event='restore'
                print('Review local Trash and restore that chat. Close panel and tabs.')
                after,_,elapsed=wait_pair(root,hidden,'added',removed)
                require({p:v[0] for p,v in before.items()}=={p:v[0] for p,v in after.items()})
                log(event,elapsed,after)
            event='disabled'
            input('Disable mirror, reopen Manage mirrors. Enter to observe disk: ')
            stamp=check(root)
            for _ in range(30):
                time.sleep(5);require(stamp==check(root))
            log('stable_after_disable',150,pages(root))
        except TimeoutError:log(event,480,before,'TIMEOUT')
        except Exception:log(event,0,before,'FAIL');raise
if __name__=='__main__':
    try:main()
    except (Exception,KeyboardInterrupt):print('Stopped. Verify kit, access and Full HTML + Markdown.');sys.exit(1)
