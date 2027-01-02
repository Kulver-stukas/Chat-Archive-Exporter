"""Bundle the isolated UI-1 fixture, never the real transport."""
from pathlib import Path
import sys
folder=Path(__file__).resolve().parent
shared=folder.parents[1]/'ui/next'
files=[shared/(s+'.js') for s in ('port','locale','batch')]+[folder/(s+'.js') for s in ('strings','fake','views','app')]
code='\n'.join(f.read_text(encoding='utf8') for f in files)
assert all(s not in code for s in ('chrome.', 'fetch(', 'showDirectoryPicker','</script'))
Path(sys.argv[1]).write_text('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chat Archive Exporter · UI-1</title><style>'+ (folder/'preview.css').read_text()+'</style><main><aside></aside><article></article></main><script>'+code+'</script></html>',encoding='utf8')
