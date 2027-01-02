"""Static AH-88 source/distribution boundary inventory. Run from the repository."""
import sys, re, csv, pathlib, collections
P=pathlib.Path
root=P(__file__).resolve().parents[3]
sys.path.insert(0,str(root/'tools'))
from retirement import RETIRED, runtime_bytes, SECTIONS
dest=P(__file__).parent
package=P(sys.argv[1]) if len(sys.argv)>1 else None
entries=list(root.glob('*.js'))+list(root.glob('*.html'))
for group in ['lib','ui','contracts','providers']:
    entries.extend((root/group).rglob('*.js'))
patterns={
 'global':r'\b(?:root|globalThis|window|self)\.(?:CAE|ChatArchive)[a-zA-Z0-9_]+',
 'browser':r'\b(?:chrome\.\w+|indexedDB|showDirectoryPicker|showOpenFilePicker|fetch\s*\()',
 'dom':r'\b(?:document\.(?:getElementById|querySelector\w*|createElement|body|addEventListener)|MutationObserver|innerHTML\s*=)',
 'provider':r"""['"](?:chatgpt|claude|gemini|grok)['"]""",
 'protocol':r"""['"]CAE_[A-Z0-9_]+['"]""",
 'load':r"""['"](?:[\w./-]+\.js)['"]"""
}
rows=[]; edges=[]; runtime=set()
for path in sorted(entries):
    key=path.relative_to(root).as_posix()
    src=path.read_bytes()
    mode='excluded' if key in RETIRED else 'stub' if key in ['lib/api.js','popup.js'] else 'trimmed' if key in SECTIONS else 'shipped'
    data=runtime_bytes(key,src) if mode!='excluded' else b''
    if mode!='excluded':runtime.add(key)
    if package:
        f=package/key
        assert (f.is_file() and f.read_bytes()==data) if mode!='excluded' else not f.exists(),key
    code=data.decode()
    counts=[]
    for category,pattern in patterns.items():
        hits=collections.defaultdict(list)
        for match in re.finditer(pattern,code):
            hits[match[0].strip(chr(34)+chr(39))].append(code.count('\n',0,match.start())+1)
        counts.append(len(hits))
        for name,lines in sorted(hits.items()):
            edges.append([key,category,name,len(lines),lines[0]])
    rows.append([key,mode,SECTIONS.get(key,0),len(src.splitlines()),len(data.splitlines()),*counts])
if package:
    assert runtime=={p.relative_to(package).as_posix() for p in package.rglob('*') if p.suffix in ['.js','.html']}
for name,head,body in [('modules',['file','distribution','cuts','source_lines','package_lines',*patterns],rows),('edges',['file','kind','token','hits','first_package_line'],edges)]:
    with (dest/(name+'.csv')).open('w',encoding='utf8',newline='') as f:
        w=csv.writer(f,lineterminator='\n');w.writerow(head);w.writerows(body)
print(collections.Counter(r[1] for r in rows),sum(SECTIONS.values()),collections.Counter(r[1] for r in edges))
