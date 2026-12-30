'use strict';
const assert=require('node:assert/strict'),cp=require('node:child_process'),path=require('node:path');
const result=cp.execFileSync('python3',['-B','-c',`
import json,sys
sys.path.insert(0,'tools')
from build_label import build_version_name
m=json.load(open('manifest.json'))
before=dict(m)
assert build_version_name(m)=='0.2.2 rev.12.25 — AA-88'
assert build_version_name(m,'B3-88')=='0.2.2 rev.12.25 — B3-88'
for bad in ['B3-87','B 3-88','../D-88','', 'F-88 — extra']:
 try: build_version_name(m,bad)
 except ValueError: continue
 raise AssertionError(bad)
assert m==before
print('PASS C1 test manifest labels and revision mismatch rejection')
`],{cwd:path.resolve(__dirname,'..'),encoding:'utf8'});
assert.match(result,/PASS/);process.stdout.write(result);
