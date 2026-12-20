'use strict';
const {execFileSync,spawnSync}=require('node:child_process');
const candidates=process.env.PYTHON?[[process.env.PYTHON]]:[['python3'],['python'],['py','-3']];
const selected=candidates.find(([bin,...args])=>spawnSync(bin,[...args,'-c','import sys;sys.exit(sys.version_info.major!=3)']).status===0);
if(!selected)throw Error('Set PYTHON to the Python 3 executable');
const [bin,...prefix]=selected;
module.exports=(args,opts)=>execFileSync(bin,[...prefix,...args],opts);
