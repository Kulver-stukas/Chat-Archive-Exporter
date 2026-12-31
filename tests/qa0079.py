"""Read-only local checks for Readable Vault. Do not submit localOnly."""
from pathlib import Path
from html.parser import HTMLParser
import hashlib,sys,re,json,stat
def require(x):
    if not x: raise ValueError()
def sha(data):
    return hashlib.sha256(data).hexdigest()
class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links=[]
    def handle_starttag(self,tag,attrs):
        if tag=='a': self.links.append(dict(attrs)['href'])
def check(root,fmt='both'):
    h=hashlib.sha256()
    require(root.is_dir())
    for file in sorted(root.rglob('*')):
        s=file.lstat()
        require(not file.is_symlink() and not getattr(s,'st_file_attributes',0)&1024)
        if file.is_dir(): continue
        require(stat.S_ISREG(s.st_mode))
        h.update(json.dumps([file.relative_to(root).as_posix(),s.st_mtime_ns,s.st_size]).encode())
        with file.open('rb') as stream:
            for chunk in iter(lambda:stream.read(1048576),b''):h.update(chunk)
    if (root/'.cae/vault.json').is_file():return {'source':True,'localOnly':h.hexdigest()}
    head,body=(root/'main.html').read_bytes().split(b'\n',1)
    require(re.fullmatch(rb'<!doctype html><!-- cae-v1 [a-f0-9]{64} '+sha(body).encode()+rb' -->',head))
    parser=Links()
    parser.feed(body.decode())
    paths=parser.links
    require(paths and re.fullmatch(r'Index(?:-[a-f0-9]{64})?\.md',paths[0]))
    seen=set()
    for item in paths:
        require(re.fullmatch(r'[\w./~() -]+',item) and '..' not in item.split('/') and not item.startswith('/'))
        f=root/item
        require(f.is_file())
        if item.startswith(('Files/','Index-')):
            digest=re.search(r'-([a-f0-9]{64})[.][a-z0-9.]+$',f.name)
            require(digest and sha(f.read_bytes())==digest[1])
        if f.name.startswith('chat-'):
            formats={'md','html'} if fmt=='both' else {fmt}
            require({p.split('.')[-1] for p in paths if p.rsplit('.',1)[0]==item.rsplit('.',1)[0]}==formats)
            for asset in re.findall(r'\.\./Attachments/(asset-[a-f0-9]{64}\.\w+)',f.read_text(encoding='utf8')):
                require(sha((root/'Attachments'/asset).read_bytes())==Path(asset).stem[6:])
                seen.add(asset)
    originals=[p for p in paths if p.startswith('Files/')]
    index=(root/paths[0]).read_text(encoding='utf8')
    for item in originals:require('<'+item+'>' in index)
    return dict(isolated=sum(p.endswith('.bin') for p in originals),chats=len({p.rsplit('.',1)[0] for p in paths if '/chat-' in p}),
                config=int(any(p.startswith('Configuration/') for p in paths)),
                originalLinks=len(originals),uniqueBytes=sum((root/p).stat().st_size for p in set(originals)),
                attachments=len(seen),localOnly=h.hexdigest())
if __name__=='__main__':
    try:print('PASS',json.dumps(check(Path(sys.argv[1]),sys.argv[2] if len(sys.argv)>2 else 'both')))
    except Exception:print('FAIL. Check local folder, links and integrity.');sys.exit(1)
