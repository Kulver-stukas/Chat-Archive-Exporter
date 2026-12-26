"""Build the AC-only runtime from an explicit allowlist, independent of the integration install manifest."""
import json, sys
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from check_standalone import inspect
root=Path(__file__).resolve().parents[1]
source=json.loads((root/'manifest.json').read_text())
m={k:source[k] for k in ['manifest_version','name','action','icons','side_panel','minimum_chrome_version']}
m.update(version='1.2.2.85',version_name='1.2.2.85 Standalone rev.2 · Chats test',
         description='Archive ChatGPT and Claude conversations to a local test Vault with exclusions, or download the current chat.',
         permissions=['offscreen','alarms','sidePanel','tabs','storage'],host_permissions=source['host_permissions'],
         background={'service_worker':'standalone/browser/worker.mjs','type':'module'},content_scripts=[])
files={'standalone/browser/holder.html','standalone/browser/holder.mjs','LICENSE','PRIVACY.md','standalone/ui/current.css',*m['icons'].values(),*m['action']['default_icon'].values(),
       'icons/provider-chatgpt.svg','icons/provider-claude.svg'}
for spec in source['content_scripts']:
    if not any(url in m['host_permissions'] for url in spec['matches']): continue
    scripts=spec['js'][:spec['js'].index('lib/content-runtime.js')]+['standalone/browser/provider.js']
    m['content_scripts'].append(dict(matches=spec['matches'],js=scripts,run_at='document_idle'))
    files.update(scripts)
assert len(m['content_scripts'])==2
for p in ['browser/directory-access','browser/vault-context','browser/access','browser/access-host','browser/folder-key','browser/monitor','browser/chats-panel','browser/chat-store','application/chats','application/background','browser/worker','browser/panel','browser/folders','storage/writer','application/current','contracts/modules','contracts/archive-policy','ui/en','ui/shell']:
    files.add('standalone/'+p+'.mjs')
common=['lib/hash.js','lib/writer-coordinator.js','lib/export-selection.js','lib/csd-markup.js',
        'lib/structured-document.js','lib/csd-core.js','lib/csd-preview.js','contracts/artifact-observation.js',
        'lib/conversation-observation.js','lib/csd-artifact.js','lib/markdown-primitives.js',
        'providers/chatgpt/markdown-profile.js','lib/markdown.js','lib/conversation-package.js',
        'lib/archive-job-runtime.js','lib/archive-storage-port.js','lib/readable-vault.js',
        'lib/vault-v3-fsa.js','lib/readable-vault-fsa.js','lib/vault-v3-runtime.js']
files.update(common)
content={p:(root/p).read_bytes() for p in files}
content['manifest.json']=(json.dumps(m,indent=2,ensure_ascii=False)+'\n').encode()
content['panel.html']=content['popup.html']=(root/'standalone/ui/current.html').read_bytes()
content['standalone/browser/boot.mjs']=''.join(f"import '../../{p}'\n" for p in common).encode()
# Keep only the typed registry implementation. Missing boundaries break the build.
p='lib/archive-storage-port.js'
s=content[p].decode()
typed=s[s.index(' // Storage profiles are capability requirements'):s.index(' // Historical entry points')]
exports=s.split('root.CAEArchiveStoragePort=Object.freeze({')[1].split(',SCHEMA,')[0]
assert exports.endswith('validGenerationSummary')
content[p]=(s[:s.index(' function identity(')]+typed+' root.CAEArchiveStoragePort=Object.freeze({'+exports+'});\n})(globalThis);\n').encode()
out=Path(sys.argv[1])
out.parent.mkdir(parents=True,exist_ok=True)
with ZipFile(out,'w',ZIP_DEFLATED) as z:
    for p,data in sorted(content.items()): z.writestr(p,data)
with ZipFile(out) as z:
    findings=inspect(z)
    if findings: raise SystemExit('\n'.join(findings))
print(out,len(content),'files',m['version'])
