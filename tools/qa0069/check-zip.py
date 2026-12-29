"""Read locally without extracting files or printing names."""
from zipfile import ZipFile
import sys
try:
    with ZipFile(sys.argv[1]) as z:
        rows=z.infolist()
        if sum(i.file_size for i in rows)>64*1024*1024 or len(rows)>128 or z.testzip():
            raise ValueError()
        docs=[z.read(i).decode('utf-8-sig') for i in rows if i.filename.lower().endswith('.md')]
        if len(docs)!=2 or sorted(('CAE69-T1' in x,'CAE69-U1' in x) for x in docs)!=[(False,True),(True,False)]:
            raise ValueError()
        print('PASS CRC, two distinct marked Markdown files')
except Exception:
    sys.exit('CHECK FAILED: inspect the synthetic ZIP locally')
