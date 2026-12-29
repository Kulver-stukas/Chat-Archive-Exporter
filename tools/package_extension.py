"""Build an install ZIP with all UI assets. Uses only Python's standard library."""
from pathlib import Path
import argparse,json,re,zipfile
root=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser();p.add_argument('output',type=Path)
from build_label import build_version_name
p.add_argument('--build-label')
args=p.parse_args()
files=[f for f in root.iterdir() if f.is_file() and (f.suffix in {'.js','.html','.css'} or f.name in {'manifest.json','PRIVACY.md','README.md','ARCHITECTURE_v0.2.0.md','RELEASE_NOTES_v0.2.0-rev1.md','TEST_REPORT_v0.2.0-rev1.md','RELEASE_NOTES_v0.2.0-rev2.md','TEST_REPORT_v0.2.0-rev2.md','UAT_v0.2.0-rev2.md','RELEASE_NOTES_v0.2.0-rev3.md','TEST_REPORT_v0.2.0-rev3.md','UAT_v0.2.0-rev3.md','RELEASE_NOTES_v0.2.0-rev3-hotfix.md','TEST_REPORT_v0.2.0-rev3-hotfix.md','UAT_v0.2.0-rev3-hotfix.md','RELEASE_NOTES_v0.2.0-rev3-hotfix2.md','TEST_REPORT_v0.2.0-rev3-hotfix2.md','UAT_v0.2.0-rev3-hotfix2.md','CHANGELOG.md','LICENSE','RELEASE_NOTES_v0.1.8-rev1.md','RELEASE_NOTES_v0.1.9-rev1.md','RELEASE_NOTES_v0.1.9-rev2.md','RELEASE_NOTES_v0.1.9-rev3.md','RELEASE_NOTES_v0.1.9-rev4.md','UAT_v0.1.9-rev1.md','TEST_REPORT_v0.1.9-rev1.md','TEST_REPORT_v0.1.9-rev2.md','TEST_REPORT_v0.1.9-rev3.md','TEST_REPORT_v0.1.9-rev4.md','RELEASE_NOTES_v0.1.9-rev5.md','TEST_REPORT_v0.1.9-rev5.md','TODO_v0.1.9.md','TODO_v0.2.md','RELEASE_NOTES_v0.2.0-rev4.md','TEST_REPORT_v0.2.0-rev4.md','UAT_v0.2.0-rev4.md','RELEASE_NOTES_v0.2.0-rev7.2.2.md'})]
for folder in ('lib','ui','icons','contracts','providers'):files.extend(f for f in (root/folder).rglob('*') if f.is_file())
from retirement import distribution, runtime_bytes
files = distribution(root, files)
names={str(f.relative_to(root)) for f in files};manifest=json.loads((root/'manifest.json').read_text())
manifest['version_name']=build_version_name(manifest,args.build_label)
for cs in manifest['content_scripts']:
 for item in cs['js']:assert item in names,item
for item in ('ui/state.js','ui/tree.js','ui/chat-list-cache.js','ui/worker-ui.js','options.html','icons/cae-running-16.png'):assert item in names,item
for page in root.glob('*.html'):
 for item in re.findall(r'<script\s+src="([^"]+)"',runtime_bytes(page.name,page.read_bytes()).decode()):assert item in names,(page.name,item)
for call in re.findall(r'importScripts\((.*?)\)',(root/'worker.js').read_text(),re.S):
 for item in re.findall(r"'([^']+\.js)'",call):assert item in names,item
args.output.parent.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(args.output,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 sites=manifest.pop('optional_host_permissions')
 assert set(sites)=={'https://gemini.google.com/*','https://grok.com/*'}
 manifest['host_permissions'].extend(sites)
 for f in sorted(files):
  name='chat-archive-exporter/'+str(f.relative_to(root))
  if f==root/'manifest.json':z.writestr(name,json.dumps(manifest,indent=2,ensure_ascii=False)+'\n')
  else:z.writestr(name,runtime_bytes(f.relative_to(root).as_posix(),f.read_bytes()))
print(f'{args.output.name}: {len(files)} files, {args.output.stat().st_size} bytes')
