"""Read-only first-generation QA fixture check. No archive content in output."""
import argparse, base64, hashlib, json, os, re, stat, sys
from pathlib import Path
def require(v):
    if not v:
        raise ValueError('invalid evidence')
def digest(data):
    return hashlib.sha256(data).hexdigest()
def canonical(value):
    return json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()
def fingerprint(folder):
    require(folder.is_dir())
    h=hashlib.sha256()
    def scan(d):
        for f in sorted(d.iterdir(),key=lambda x:x.name):
            a=f.lstat()
            require(not f.is_symlink() and not getattr(a,'st_file_attributes',0) & 1024)
            h.update(canonical([f.relative_to(folder).as_posix(),a.st_mtime_ns,f.is_dir()]))
            if f.is_dir():
                scan(f)
            else:
                require(stat.S_ISREG(a.st_mode))
                with f.open('rb') as stream:
                    while block:=stream.read(1048576):
                        h.update(block)
                require(f.stat().st_mtime_ns==a.st_mtime_ns)
    scan(folder)
    return h.hexdigest()
def checks(folder):
    m=folder/'.cae'
    marker=json.loads((m/'vault.json').read_bytes())
    require(marker['schema']=='cae.vault.v3.experimental' and marker['schema_version']==3)
    kinds={'cae.conversation':'chats','cae.configuration':'config','cae.inventory.resources':'catalog',
           'cae.storage.binary':'blobs','cae.inventory.original':'links'}
    result=dict.fromkeys(kinds.values(),0)
    result.update(dialogues=0,audioRefs=0,voiceChats=0,selected=0,uniqueBytes=0)
    stored={}
    for d in (m/'records').iterdir():
        require(d.is_dir() and re.fullmatch('[0-9a-f]{64}',d.name))
        require(sorted(x.name for x in d.iterdir())==['payloads','receipts'])
        require([x.name for x in (d/'receipts').iterdir()]==['00000001.json'])
        receipt=json.loads((d/'receipts'/'00000001.json').read_bytes())
        rev=receipt.pop('revision')
        i=receipt['identity']
        require(receipt['generation']==1 and receipt['previous'] is None and receipt['schema']=='cae.vault.v3.generation.v1')
        require(receipt['root_id']==marker['root_id'] and i['namespace'] is None)
        require(marker['owner']==digest(canonical(['cae.owner.v1',marker['root_id'],i['providerId'],i['workspaceId']])))
        require(digest(canonical(receipt))==rev and digest(canonical(i))==d.name)
        require([x.name for x in (d/'payloads').iterdir()]==[rev+'.csd.json'])
        raw=(d/'payloads'/(rev+'.csd.json')).read_bytes()
        require(digest(raw)==receipt['sha256'] and len(raw)==receipt['bytes'])
        a=json.loads(raw)['artifact']
        require(a['identity']==i and a['content']['type']==i['kind'])
        key=kinds[i['kind']]
        result[key]+=1
        data=a['content']['data']
        if key=='blobs':
            result['uniqueBytes']+=data['bytes']
            binary=base64.b64decode(data['base64'],validate=True)
            require(len(binary)==data['bytes'] and digest(binary)==data['sha256']==i['artifactId'])
        if key=='chats':
            require(data['scope'] in ('observed_graph','selected_path'))
            result['selected']+=int(data['scope']=='selected_path')
            result['dialogues']+=int(a['coverage']['dialogue'] is True)
            active=next(x for x in data['paths'] if x['leaf']==data['active'])
            elements={e['id']:e for e in a['elements']}
            refs=0
            for item in active['items']:
                msg=next(v['value'] for v in elements[item['elementId']]['data']['variants'] if v['id']==item['variantId'])
                refs+=sum(x.get('mediaClass')=='audio' for x in msg.get('attachments',[]))
            result['audioRefs']+=refs
            result['voiceChats']+=int(refs>0)
        if key=='config':
            require(a['metadata']['source']=='provider')
        stored[d.name]=(rev,a['relations'] if key=='links' else None,data.get('sha256'))
    require(stored)
    for rev,rels,sha in stored.values():
        if rels is None:
            continue
        require(sorted(x['id'] for x in rels)==['blob','member'])
        for rel in rels:
            t=rel['target']
            saved=stored[digest(canonical(t['identity']))]
            require(saved[0]==t['revisionId'])
            if rel['id']=='blob':
                require(sha and sha==saved[2])
    return result

if __name__=='__main__':
    try:
        folder=Path(sys.argv[1])
        before=fingerprint(folder)
        result=checks(folder)
        require(before==fingerprint(folder))
        print('PASS integrity',json.dumps(result),'localOnly='+before)
    except Exception:
        print('CHECK FAILED or fixture scope exceeded. Preserve all folders.')
        sys.exit(1)
