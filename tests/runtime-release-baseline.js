/* Preserve the accepted v0.2.0.29 runtime, not the obsolete assumption
 * that the current tree is still rev.2, rev.3 or rev.4. Every runtime path
 * is covered by the unchanged aggregate or an exact reviewed before/after
 * hash. Historical fixtures remain immutable. No automatic refresh. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),baseline=require('./fixtures/v0.2.1-rev2-runtime.json');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const sha=p=>hash(fs.readFileSync(path.join(root,p)));
function scan(dir=''){return fs.readdirSync(path.join(root,dir),{withFileTypes:true}).flatMap(x=>{const p=dir?dir+'/'+x.name:x.name;return x.isDirectory()?(/^(tests|tools|docs|\.git|\.github|dist)$/.test(p)?[]:scan(p)):/\.(js|html|css|json|png|svg)$/.test(p)?[p]:[];});}
function verify(){
 const dev=require('./fixtures/v0.2.2-rev12.15-dev-runtime.json'),runtimePaths=scan().sort();
 const ui1=require('./fixtures/ui1-rca-runtime.json').changes;
 for(const [p,h] of Object.entries(ui1)){
  assert(runtimePaths.includes(p));assert.notEqual(h.ah88,h.candidate);
  assert.equal(sha(p),h.candidate,'Unreviewed UI1 delta: '+p);
  if(h.ah88===null)runtimePaths.splice(runtimePaths.indexOf(p),1);
 }
 const atUI1=p=>Object.hasOwn(ui1,p)?ui1[p].ah88:sha(p);
 const ah88=require('./fixtures/v0.2.2-c4-ah-runtime.json');
 for(const [p,h] of Object.entries(ah88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.ag88,h.candidate);
  assert.equal(atUI1(p),h.candidate,'Unreviewed AH88 delta: '+p);
 }
 const atAH88=p=>Object.hasOwn(ah88.changes,p)?ah88.changes[p].ag88:atUI1(p);
 const ag88=require('./fixtures/v0.2.2-c4-ag-runtime.json');
 for(const [p,h] of Object.entries(ag88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.af88,h.candidate);
  assert.equal(atAH88(p),h.candidate,'Unreviewed AG88 delta: '+p);
 }
 const atAG88=p=>Object.hasOwn(ag88.changes,p)?ag88.changes[p].af88:atAH88(p);
 const af88=require('./fixtures/v0.2.2-c4-af-runtime.json');
 for(const [p,h] of Object.entries(af88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.ae88,h.candidate);
  assert.equal(atAG88(p),h.candidate,'Unreviewed AF88 delta: '+p);
 }
 const atAF88=p=>Object.hasOwn(af88.changes,p)?af88.changes[p].ae88:atAG88(p);
 const ae88=require('./fixtures/v0.2.2-c4-ae-runtime.json');
 for(const [p,h] of Object.entries(ae88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.m3s88,h.candidate);
  assert.equal(atAF88(p),h.candidate,'Unreviewed AE88 delta: '+p);
 }
 const atAE88=p=>Object.hasOwn(ae88.changes,p)?ae88.changes[p].m3s88:atAF88(p);
 const m3s88=require('./fixtures/v0.2.2-c4-m3s-runtime.json');
 for(const [p,h] of Object.entries(m3s88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.m3r88,h.candidate);
  assert.equal(atAE88(p),h.candidate,'Unreviewed M3S88 delta: '+p);
 }
 const atM3S88=p=>Object.hasOwn(m3s88.changes,p)?m3s88.changes[p].m3r88:atAE88(p);
 const m3r88=require('./fixtures/v0.2.2-c4-m3r-runtime.json');
 for(const [p,h] of Object.entries(m3r88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.m388,h.candidate);
  assert.equal(atM3S88(p),h.candidate,'Unreviewed M3R88 delta: '+p);
 }
 const atM3R88=p=>Object.hasOwn(m3r88.changes,p)?m3r88.changes[p].m388:atM3S88(p);
 const m388=require('./fixtures/v0.2.2-c4-m3-runtime.json');
 for(const [p,h] of Object.entries(m388.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.m188,h.candidate);
  assert.equal(atM3R88(p),h.candidate,'Unreviewed M388 delta: '+p);
 }
 const atM388=p=>Object.hasOwn(m388.changes,p)?m388.changes[p].m188:atM3R88(p);
 const m188=require('./fixtures/v0.2.2-c4-m1-runtime.json');
 for(const [p,h] of Object.entries(m188.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.ad88,h.candidate);
  assert.equal(atM388(p),h.candidate,'Unreviewed M188 delta: '+p);
 }
 const atAD88=p=>Object.hasOwn(m188.changes,p)?m188.changes[p].ad88:atM388(p);
 const ad88=require('./fixtures/v0.2.2-c4-ad-runtime.json');
 for(const [p,h] of Object.entries(ad88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.ac88,h.candidate);
  assert.equal(atAD88(p),h.candidate,'Unreviewed AD88 delta: '+p);
 }
 const atAC88=p=>Object.hasOwn(ad88.changes,p)?ad88.changes[p].ac88:atAD88(p);
 const ac88=require('./fixtures/v0.2.2-c4-ac-runtime.json');
 for(const [p,h] of Object.entries(ac88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.ab88,h.candidate);
  assert.equal(atAC88(p),h.candidate,'Unreviewed AC88 delta: '+p);
 }
 const atAB88=p=>Object.hasOwn(ac88.changes,p)?ac88.changes[p].ab88:atAC88(p);
 const ab88=require('./fixtures/v0.2.2-c4-ab-runtime.json');
 for(const [p,h] of Object.entries(ab88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.aa88,h.candidate);
  assert.equal(atAB88(p),h.candidate,'Unreviewed AB88 delta: '+p);
 }
 const atAA88=p=>Object.hasOwn(ab88.changes,p)?ab88.changes[p].aa88:atAB88(p);
 const aa88=require('./fixtures/v0.2.2-c4-aa-runtime.json');
 for(const [p,h] of Object.entries(aa88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.z88,h.candidate);
  assert.equal(atAA88(p),h.candidate,'Unreviewed AA88 delta: '+p);
 }
 const atZ88=p=>Object.hasOwn(aa88.changes,p)?aa88.changes[p].z88:atAA88(p);
 const z88=require('./fixtures/v0.2.2-c4-z-runtime.json');
 for(const [p,h] of Object.entries(z88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.y88,h.candidate);
  assert.equal(atZ88(p),h.candidate,'Unreviewed Z88 delta: '+p);
 }
 const atY88=p=>Object.hasOwn(z88.changes,p)?z88.changes[p].y88:atZ88(p);
 const y88=require('./fixtures/v0.2.2-c4-pages-runtime.json');
 for(const [p,h] of Object.entries(y88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.x88,h.candidate);
  assert.equal(atY88(p),h.candidate,'Unreviewed Y88 delta: '+p);
 }
 const atX88=p=>Object.hasOwn(y88.changes,p)?y88.changes[p].x88:atY88(p);
 const x88=require('./fixtures/v0.2.2-c3-queue-runtime.json');
 for(const [p,h] of Object.entries(x88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.w88,h.candidate);
  assert.equal(atX88(p),h.candidate,'Unreviewed X88 delta: '+p);
 }
 const atW88=p=>Object.hasOwn(x88.changes,p)?x88.changes[p].w88:atX88(p);
 const w88=require('./fixtures/v0.2.2-c3-interface-runtime.json');
 for(const [p,h] of Object.entries(w88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.v88,h.candidate);
  assert.equal(atW88(p),h.candidate,'Unreviewed W88 delta: '+p);
 }
 const atV88=p=>Object.hasOwn(w88.changes,p)?w88.changes[p].v88:atW88(p);
 const v88=require('./fixtures/v0.2.2-c3-retirement-runtime.json');
 for(const [p,h] of Object.entries(v88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.u88,h.candidate);
  assert.equal(atV88(p),h.candidate,'Unreviewed V88 delta: '+p);
 }
 const atU88=p=>Object.hasOwn(v88.changes,p)?v88.changes[p].u88:atV88(p);
 const u88=require('./fixtures/v0.2.2-c3-startup-runtime.json');
 for(const [p,h] of Object.entries(u88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.t88,h.candidate);
  assert.equal(atU88(p),h.candidate,'Unreviewed U88 delta: '+p);
 }
 const atT88=p=>Object.hasOwn(u88.changes,p)?u88.changes[p].t88:atU88(p);
 const t88=require('./fixtures/v0.2.2-c3-services-runtime.json');
 for(const [p,h] of Object.entries(t88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.s88,h.candidate);
  assert.equal(atT88(p),h.candidate,'Unreviewed T88 delta: '+p);
 }
 const atS88=p=>Object.hasOwn(t88.changes,p)?t88.changes[p].s88:atT88(p);
 const s88=require('./fixtures/v0.2.2-c3-controller-runtime.json');
 for(const [p,h] of Object.entries(s88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.r88,h.candidate);
  assert.equal(atS88(p),h.candidate,'Unreviewed S88 delta: '+p);
 }
 const atR88=p=>Object.hasOwn(s88.changes,p)?s88.changes[p].r88:atS88(p);
 const r88=require('./fixtures/v0.2.2-c3-approval-runtime.json');
 for(const [p,h] of Object.entries(r88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.q88,h.candidate);
  assert.equal(atR88(p),h.candidate,'Unreviewed R88 delta: '+p);
 }
 const atQ88=p=>Object.hasOwn(r88.changes,p)?r88.changes[p].q88:atR88(p);
 const q88=require('./fixtures/v0.2.2-c3-scope-runtime.json');
 for(const [p,h] of Object.entries(q88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.p88,h.candidate);
  assert.equal(atQ88(p),h.candidate,'Unreviewed Q88 delta: '+p);
 }
 const atP88=p=>Object.hasOwn(q88.changes,p)?q88.changes[p].p88:atQ88(p);
 const p88=require('./fixtures/v0.2.2-c3-schedule-runtime.json');
 for(const [p,h] of Object.entries(p88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.o88,h.candidate);
  assert.equal(atP88(p),h.candidate,'Unreviewed P88 delta: '+p);
 }
 const atO88=p=>Object.hasOwn(p88.changes,p)?p88.changes[p].o88:atP88(p);
 const o88=require('./fixtures/v0.2.2-c3-originals-runtime.json');
 for(const [p,h] of Object.entries(o88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.n88,h.candidate);
  assert.equal(atO88(p),h.candidate,'Unreviewed O88 delta: '+p);
 }
 const atN88=p=>Object.hasOwn(o88.changes,p)?o88.changes[p].n88:atO88(p);
 const n88=require('./fixtures/v0.2.2-c3-catalog-runtime.json');
 for(const [p,h] of Object.entries(n88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.m88,h.candidate);
  assert.equal(atN88(p),h.candidate,'Unreviewed N88 delta: '+p);
 }
 const atM88=p=>Object.hasOwn(n88.changes,p)?n88.changes[p].m88:atN88(p);
 const m88=require('./fixtures/v0.2.2-c3-entry-runtime.json');
 for(const [p,h] of Object.entries(m88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.l88,h.candidate);
  assert.equal(atM88(p),h.candidate,'Unreviewed M88 delta: '+p);
 }
 const atL88=p=>Object.hasOwn(m88.changes,p)?m88.changes[p].l88:atM88(p);
 const l88=require('./fixtures/v0.2.2-c2-monitor-runtime.json');
 for(const [p,h] of Object.entries(l88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.k88,h.candidate);
  assert.equal(atL88(p),h.candidate,'Unreviewed L88 delta: '+p);
 }
 const atK88=p=>Object.hasOwn(l88.changes,p)?l88.changes[p].k88:atL88(p);
 const k88=require('./fixtures/v0.2.2-c1-integrated-runtime.json');
 for(const [p,h] of Object.entries(k88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.j88,h.candidate);
  assert.equal(atK88(p),h.candidate,'Unreviewed K88 delta: '+p);
 }
 const atJ88=p=>Object.hasOwn(k88.changes,p)?k88.changes[p].j88:atK88(p);
 const j88=require('./fixtures/v0.2.2-c1-unified-runtime.json');
 for(const [p,h] of Object.entries(j88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.i88,h.candidate);
  assert.equal(atJ88(p),h.candidate,'Unreviewed J88 access delta: '+p);
 }
 const atI88=p=>Object.hasOwn(j88.changes,p)?j88.changes[p].i88:atJ88(p);
 const i88=require('./fixtures/v0.2.2-c1-panel-runtime.json');
 for(const [p,h] of Object.entries(i88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.h88,h.candidate);
  assert.equal(atI88(p),h.candidate,'Unreviewed I88 panel delta: '+p);
 }
 const atH88=p=>Object.hasOwn(i88.changes,p)?i88.changes[p].h88:atI88(p);
 const h88=require('./fixtures/v0.2.2-c1-access-runtime.json');
 for(const [p,h] of Object.entries(h88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.g88,h.candidate);
  assert.equal(atH88(p),h.candidate,'Unreviewed H88 access delta: '+p);
 }
 const atG88=p=>Object.hasOwn(h88.changes,p)?h88.changes[p].g88:atH88(p);
 const g88=require('./fixtures/v0.2.2-c1-acquire-runtime.json');
 for(const [p,h] of Object.entries(g88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.f88,h.candidate);
  assert.equal(atG88(p),h.candidate,'Unreviewed G88 acquisition delta: '+p);
 }
 const atF88=p=>Object.hasOwn(g88.changes,p)?g88.changes[p].f88:atG88(p);
 const f88=require('./fixtures/v0.2.2-c1-originals-runtime.json');
 for(const [p,h] of Object.entries(f88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.c1,h.candidate);
  assert.equal(atF88(p),h.candidate,'Unreviewed F88 originals delta: '+p);
 }
 const atC1=p=>Object.hasOwn(f88.changes,p)?f88.changes[p].c1:atF88(p);
 const c1=require('./fixtures/v0.2.2-c1-queue-runtime.json');
 for(const [p,h] of Object.entries(c1.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.b4,h.candidate);
  assert.equal(atC1(p),h.candidate,'Unreviewed C1 queue delta: '+p);
 }
 const atB4=p=>Object.hasOwn(c1.changes,p)?c1.changes[p].b4:atC1(p);
 const b4=require('./fixtures/v0.2.2-b4-runtime.json');
 for(const [p,h] of Object.entries(b4.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.b3,h.candidate);
  assert.equal(atB4(p),h.candidate,'Unreviewed B4 delta: '+p);
 }
 const atB3=p=>Object.hasOwn(b4.changes,p)?b4.changes[p].b3:atB4(p);
 const b3=require('./fixtures/v0.2.2-b3-runtime.json');
 for(const [p,h] of Object.entries(b3.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.b2,h.candidate);
  assert.equal(atB3(p),h.candidate,'Unreviewed B3 delta: '+p);
 }
 const atB2=p=>Object.hasOwn(b3.changes,p)?b3.changes[p].b2:atB3(p);
 const b2=require('./fixtures/v0.2.2-b2-runtime.json');
 for(const [p,h] of Object.entries(b2.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.b1,h.candidate);
  assert.equal(atB2(p),h.candidate,'Unreviewed B2 delta: '+p);
 }
 const atB1=p=>Object.hasOwn(b2.changes,p)?b2.changes[p].b1:atB2(p);
 const b1=require('./fixtures/v0.2.2-b1-runtime.json');
 for(const [p,h] of Object.entries(b1.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev88,h.candidate);
  assert.equal(atB1(p),h.candidate,'Unreviewed B1 delta: '+p);
 }
 const at88=p=>Object.hasOwn(b1.changes,p)?b1.changes[p].rev88:atB1(p);
 const rev88=require('./fixtures/v0.2.2-rev12.25-runtime.json');
 for(const [p,h] of Object.entries(rev88.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev87,h.candidate);
  assert.equal(at88(p),h.candidate,'Unreviewed .88 delta: '+p);
 }
 const before88=p=>Object.hasOwn(rev88.changes,p)?rev88.changes[p].rev87:at88(p);
 const rev87=require('./fixtures/v0.2.2-rev12.24-runtime.json');
 for(const [p,h] of Object.entries(rev87.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev86,h.candidate);
  assert.equal(before88(p),h.candidate,'Unreviewed .87 delta: '+p);
 }
 const before87=p=>Object.hasOwn(rev87.changes,p)?rev87.changes[p].rev86:before88(p);
 const rev86=require('./fixtures/v0.2.2-rev12.23-runtime.json');
 for(const [p,h] of Object.entries(rev86.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev85,h.candidate);
  assert.equal(before87(p),h.candidate,'Unreviewed .86 delta: '+p);
 }
 const before86=p=>Object.hasOwn(rev86.changes,p)?rev86.changes[p].rev85:before87(p);
 const rev85=require('./fixtures/v0.2.2-rev12.22-runtime.json');
 for(const [p,h] of Object.entries(rev85.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev84,h.candidate);
  assert.equal(before86(p),h.candidate,'Unreviewed .85 delta: '+p);
 }
 const before85=p=>Object.hasOwn(rev85.changes,p)?rev85.changes[p].rev84:before86(p);
 const rev84=require('./fixtures/v0.2.2-rev12.21-runtime.json');
 for(const [p,h] of Object.entries(rev84.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev83,h.candidate);
  assert.equal(before85(p),h.candidate,'Unreviewed .84 delta: '+p);
 }
 const before84=p=>Object.hasOwn(rev84.changes,p)?rev84.changes[p].rev83:before85(p);
 const rev83=require('./fixtures/v0.2.2-rev12.20-runtime.json');
 for(const [p,h] of Object.entries(rev83.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev82,h.candidate);
  assert.equal(before84(p),h.candidate,'Unreviewed .83 delta: '+p);
 }
 const before83=p=>Object.hasOwn(rev83.changes,p)?rev83.changes[p].rev82:before84(p);
 const rev82=require('./fixtures/v0.2.2-rev12.19-runtime.json');
 for(const [p,h] of Object.entries(rev82.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev81,h.candidate);
  assert.equal(before83(p),h.candidate,'Unreviewed .82 delta: '+p);
 }
 const before82=p=>Object.hasOwn(rev82.changes,p)?rev82.changes[p].rev81:before83(p);
 const rev81=require('./fixtures/v0.2.2-rev12.18-runtime.json');
 for(const [p,h] of Object.entries(rev81.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev80,h.candidate);
  assert.equal(before82(p),h.candidate,'Unreviewed .81 delta: '+p);
 }
 const before81=p=>Object.hasOwn(rev81.changes,p)?rev81.changes[p].rev80:before82(p);
 const rev80=require('./fixtures/v0.2.2-rev12.17-runtime.json');
 for(const [p,h] of Object.entries(rev80.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev79,h.candidate);
  assert.equal(before81(p),h.candidate,'Unreviewed .80 delta: '+p);
 }
 const before80=p=>Object.hasOwn(rev80.changes,p)?rev80.changes[p].rev79:before81(p);
 const rev79=require('./fixtures/v0.2.2-rev12.16.1-runtime.json');
 for(const [p,h] of Object.entries(rev79.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev78,h.candidate);
  assert.equal(before80(p),h.candidate,'Unreviewed .79 delta: '+p);
 }
 const before79=p=>Object.hasOwn(rev79.changes,p)?rev79.changes[p].rev78:before80(p);
 const rev78=require('./fixtures/v0.2.2-rev12.16-runtime.json');
 for(const [p,h] of Object.entries(rev78.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev77,h.candidate);
  assert.equal(before79(p),h.candidate,'Unreviewed .78 delta: '+p);
 }
 const before78=p=>Object.hasOwn(rev78.changes,p)?rev78.changes[p].rev77:before79(p);
 const rev77=require('./fixtures/v0.2.2-rev12.15.5-runtime.json');
 for(const [p,h] of Object.entries(rev77.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev76,h.candidate);
  assert.equal(before78(p),h.candidate,'Unreviewed .77 delta: '+p);
 }
 const before77=p=>Object.hasOwn(rev77.changes,p)?rev77.changes[p].rev76:before78(p);
 const rev76=require('./fixtures/v0.2.2-rev12.15.4-runtime.json');
 for(const [p,h] of Object.entries(rev76.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev75,h.candidate);
  assert.equal(before77(p),h.candidate,'Unreviewed .76 delta: '+p);
 }
 const before76=p=>Object.hasOwn(rev76.changes,p)?rev76.changes[p].rev75:before77(p);
 const rev75=require('./fixtures/v0.2.2-rev12.15.3-runtime.json');
 for(const [p,h] of Object.entries(rev75.changes)){
  assert(runtimePaths.includes(p));assert.notEqual(h.rev74,h.candidate);
  assert.equal(before76(p),h.candidate,'Unreviewed .75 delta: '+p);
 }
 const devPaths=runtimePaths.filter(p=>ah88.changes[p]?.ag88!==null&&ag88.changes[p]?.af88!==null&&af88.changes[p]?.ae88!==null&&ae88.changes[p]?.m3s88!==null&&m3s88.changes[p]?.m3r88!==null&&m3r88.changes[p]?.m388!==null&&m388.changes[p]?.m188!==null&&m188.changes[p]?.ad88!==null&&ad88.changes[p]?.ac88!==null&&ac88.changes[p]?.ab88!==null&&ab88.changes[p]?.aa88!==null&&aa88.changes[p]?.z88!==null&&z88.changes[p]?.y88!==null&&y88.changes[p]?.x88!==null&&x88.changes[p]?.w88!==null&&v88.changes[p]?.u88!==null&&b1.changes[p]?.rev88!==null&&rev81.changes[p]?.rev80!==null&&rev79.changes[p]?.rev78!==null&&rev75.changes[p]?.rev74!==null);
 const before75=p=>Object.hasOwn(rev75.changes,p)?rev75.changes[p].rev74:before76(p);
 const rev74=require('./fixtures/v0.2.2-rev12.15.2-runtime.json');
 for(const [p,h] of Object.entries(rev74.changes)){
  assert(devPaths.includes(p));assert.notEqual(h.rev73,h.candidate);
  assert.equal(before75(p),h.candidate,'Unreviewed .74 delta: '+p);
 }
 const before74=p=>Object.hasOwn(rev74.changes,p)?rev74.changes[p].rev73:before75(p);
 const post=require('./fixtures/v0.2.2-rev12.15.1-runtime.json');
 for(const [p,h] of Object.entries(post.changes)){
  assert(devPaths.includes(p));assert.notEqual(h.rev1215,h.candidate);
  assert.equal(before74(p),h.candidate,'Unreviewed .73 delta: '+p);
 }
 const prev73=p=>Object.hasOwn(post.changes,p)?post.changes[p].rev1215:before74(p);
 assert.equal(devPaths.length,dev.runtimeCount,'Unexpected rev.12.15 development runtime count');
 for(const [p,h] of Object.entries(dev.changes)){
  assert.notEqual(h.rev1214,h.candidate);
  if(h.candidate===null)assert(!devPaths.includes(p),'Retired runtime path shipped: '+p);
  else{assert(devPaths.includes(p));assert.equal(prev73(p),h.candidate,'Unreviewed rev.12.15 development delta: '+p);}
 }
 const devParent=p=>Object.hasOwn(dev.changes,p)?dev.changes[p].rev1214:prev73(p);
 const rev1214=require('./fixtures/v0.2.2-rev12.14-runtime.json'),rev1214Paths=[...devPaths.filter(p=>dev.changes[p]?.rev1214!==null),...Object.keys(dev.changes).filter(p=>dev.changes[p].candidate===null)].sort();
 assert.equal(rev1214Paths.length,rev1214.runtimeCount,'Unexpected rev.12.14 runtime count');
 for(const [p,h] of Object.entries(rev1214.changes)){assert.notEqual(h.rev12133,h.candidate);assert(rev1214Paths.includes(p));assert.equal(devParent(p),h.candidate,'Unreviewed rev.12.14 delta: '+p);}
 const rev1214Parent=p=>Object.hasOwn(rev1214.changes,p)?rev1214.changes[p].rev12133:devParent(p);
 const rev12133=require('./fixtures/v0.2.2-rev12.13.3-runtime.json'),rev12133Paths=rev1214Paths.filter(p=>rev1214.changes[p]?.rev12133!==null);
 assert.equal(rev12133Paths.length,rev12133.runtimeCount,'Unexpected rev.12.13.3 runtime count');
 for(const [p,h] of Object.entries(rev12133.changes)){assert.notEqual(h.rev121327,h.candidate);assert(rev12133Paths.includes(p));assert.equal(rev1214Parent(p),h.candidate,'Unreviewed rev.12.13.3 delta: '+p);}
 const rev12133Parent=p=>Object.hasOwn(rev12133.changes,p)?rev12133.changes[p].rev121327:rev1214Parent(p);
 const rev121327=require('./fixtures/v0.2.2-rev12.13.2.7-runtime.json'),rev121327Paths=rev12133Paths.filter(p=>rev12133.changes[p]?.rev121327!==null);
 assert.equal(rev121327Paths.length,rev121327.runtimeCount,'Unexpected rev.12.13.2.7 runtime count');
 for(const [p,h] of Object.entries(rev121327.changes)){assert.notEqual(h.rev121326,h.candidate);assert(rev121327Paths.includes(p));assert.equal(rev12133Parent(p),h.candidate,'Unreviewed rev.12.13.2.7 delta: '+p);}
 const rev121327Parent=p=>Object.hasOwn(rev121327.changes,p)?rev121327.changes[p].rev121326:rev12133Parent(p);
 const rev121326=require('./fixtures/v0.2.2-rev12.13.2.6-runtime.json'),rev121326Paths=rev121327Paths.filter(p=>rev121327.changes[p]?.rev121326!==null);
 assert.equal(rev121326Paths.length,rev121326.runtimeCount,'Unexpected rev.12.13.2.6 runtime count');
 for(const [p,h] of Object.entries(rev121326.changes)){assert.notEqual(h.rev121325,h.candidate);assert(rev121326Paths.includes(p));assert.equal(rev121327Parent(p),h.candidate,'Unreviewed rev.12.13.2.6 delta: '+p);}
 const rev121326Parent=p=>Object.hasOwn(rev121326.changes,p)?rev121326.changes[p].rev121325:rev121327Parent(p);
 const rev121325=require('./fixtures/v0.2.2-rev12.13.2.5-runtime.json'),rev121325Paths=rev121326Paths.filter(p=>rev121326.changes[p]?.rev121325!==null);
 assert.equal(rev121325Paths.length,rev121325.runtimeCount,'Unexpected rev.12.13.2.5 runtime count');
 for(const [p,h] of Object.entries(rev121325.changes)){assert.notEqual(h.rev121324,h.candidate);assert(rev121325Paths.includes(p));assert.equal(rev121326Parent(p),h.candidate,'Unreviewed rev.12.13.2.5 delta: '+p);}
 const rev121325Parent=p=>Object.hasOwn(rev121325.changes,p)?rev121325.changes[p].rev121324:rev121326Parent(p);
 const rev121324=require('./fixtures/v0.2.2-rev12.13.2.4-runtime.json'),rev121324Paths=rev121325Paths.filter(p=>rev121325.changes[p]?.rev121324!==null);
 assert.equal(rev121324Paths.length,rev121324.runtimeCount,'Unexpected rev.12.13.2.4 runtime count');
 for(const [p,h] of Object.entries(rev121324.changes)){assert.notEqual(h.rev121323,h.candidate);assert(rev121324Paths.includes(p));assert.equal(rev121325Parent(p),h.candidate,'Unreviewed rev.12.13.2.4 delta: '+p);}
 const rev121324Parent=p=>Object.hasOwn(rev121324.changes,p)?rev121324.changes[p].rev121323:rev121325Parent(p);
 const rev121323=require('./fixtures/v0.2.2-rev12.13.2.3-runtime.json'),rev121323Paths=rev121324Paths.filter(p=>rev121324.changes[p]?.rev121323!==null);
 assert.equal(rev121323Paths.length,rev121323.runtimeCount,'Unexpected rev.12.13.2.3 runtime count');
 for(const [p,h] of Object.entries(rev121323.changes)){assert.notEqual(h.rev121322,h.candidate);assert(rev121323Paths.includes(p));assert.equal(rev121324Parent(p),h.candidate,'Unreviewed rev.12.13.2.3 delta: '+p);}
 const rev121323Parent=p=>Object.hasOwn(rev121323.changes,p)?rev121323.changes[p].rev121322:rev121324Parent(p);
 const rev121322=require('./fixtures/v0.2.2-rev12.13.2.2-runtime.json'),rev121322Paths=rev121323Paths.filter(p=>rev121323.changes[p]?.rev121322!==null);
 assert.equal(rev121322Paths.length,rev121322.runtimeCount,'Unexpected rev.12.13.2.2 runtime count');
 for(const [p,h] of Object.entries(rev121322.changes)){assert.notEqual(h.rev121321,h.candidate);assert(rev121322Paths.includes(p));assert.equal(rev121323Parent(p),h.candidate,'Unreviewed rev.12.13.2.2 delta: '+p);}
 const rev121322Parent=p=>Object.hasOwn(rev121322.changes,p)?rev121322.changes[p].rev121321:rev121323Parent(p);
 const rev121321=require('./fixtures/v0.2.2-rev12.13.2.1-runtime.json'),rev121321Paths=rev121322Paths.filter(p=>rev121322.changes[p]?.rev121321!==null);
 assert.equal(rev121321Paths.length,rev121321.runtimeCount,'Unexpected rev.12.13.2.1 runtime count');
 for(const [p,h] of Object.entries(rev121321.changes)){assert.notEqual(h.rev12132,h.candidate);assert(rev121321Paths.includes(p));assert.equal(rev121322Parent(p),h.candidate,'Unreviewed rev.12.13.2.1 delta: '+p);}
 const rev121321Parent=p=>Object.hasOwn(rev121321.changes,p)?rev121321.changes[p].rev12132:rev121322Parent(p);
 const rev12132=require('./fixtures/v0.2.2-rev12.13.2-runtime.json'),rev12132Paths=rev121321Paths.filter(p=>rev121321.changes[p]?.rev12132!==null);
 assert.equal(rev12132Paths.length,rev12132.runtimeCount,'Unexpected rev.12.13.2 runtime count');
 for(const [p,h] of Object.entries(rev12132.changes)){assert.notEqual(h.rev121311,h.candidate);assert(rev12132Paths.includes(p));assert.equal(rev121321Parent(p),h.candidate,'Unreviewed rev.12.13.2 delta: '+p);}
 const rev12132Parent=p=>Object.hasOwn(rev12132.changes,p)?rev12132.changes[p].rev121311:rev121321Parent(p);
 const rev121311=require('./fixtures/v0.2.2-rev12.13.1.1-runtime.json'),rev121311Paths=rev12132Paths.filter(p=>rev12132.changes[p]?.rev121311!==null);
 assert.equal(rev121311Paths.length,rev121311.runtimeCount,'Unexpected rev.12.13.1.1 runtime count');
 for(const [p,h] of Object.entries(rev121311.changes)){assert.notEqual(h.rev12131,h.candidate);assert(rev121311Paths.includes(p));assert.equal(rev12132Parent(p),h.candidate,'Unreviewed rev.12.13.1.1 delta: '+p);}
 const rev121311Parent=p=>Object.hasOwn(rev121311.changes,p)?rev121311.changes[p].rev12131:rev12132Parent(p);
 const rev12131=require('./fixtures/v0.2.2-rev12.13.1-runtime.json'),rev12131Paths=rev121311Paths.filter(p=>rev121311.changes[p]?.rev12131!==null);
 assert.equal(rev12131Paths.length,rev12131.runtimeCount,'Unexpected rev.12.13.1 runtime count');
 for(const [p,h] of Object.entries(rev12131.changes)){assert.notEqual(h.rev1213,h.candidate);assert(rev12131Paths.includes(p));assert.equal(rev121311Parent(p),h.candidate,'Unreviewed rev.12.13.1 delta: '+p);}
 const rev12131Parent=p=>Object.hasOwn(rev12131.changes,p)?rev12131.changes[p].rev1213:rev121311Parent(p);
 const rev1213=require('./fixtures/v0.2.2-rev12.13-runtime.json'),rev1213Paths=rev12131Paths.filter(p=>rev12131.changes[p]?.rev1213!==null);
 assert.equal(rev1213Paths.length,rev1213.runtimeCount,'Unexpected rev.12.13 runtime count');
 for(const [p,h] of Object.entries(rev1213.changes)){assert.notEqual(h.rev12126,h.candidate);assert(rev1213Paths.includes(p));assert.equal(rev12131Parent(p),h.candidate,'Unreviewed rev.12.13 delta: '+p);}
 const rev1213Parent=p=>Object.hasOwn(rev1213.changes,p)?rev1213.changes[p].rev12126:rev12131Parent(p);
 const rev12126=require('./fixtures/v0.2.2-rev12.12.6-runtime.json'),rev12126Paths=rev1213Paths.filter(p=>rev1213.changes[p]?.rev12126!==null);
 assert.equal(rev12126Paths.length,rev12126.runtimeCount,'Unexpected rev.12.12.6 runtime count');
 for(const [p,h] of Object.entries(rev12126.changes)){assert.notEqual(h.rev12125,h.candidate);assert(rev12126Paths.includes(p));assert.equal(rev1213Parent(p),h.candidate,'Unreviewed rev.12.12.6 delta: '+p);}
 const rev12126Parent=p=>Object.hasOwn(rev12126.changes,p)?rev12126.changes[p].rev12125:rev1213Parent(p);
 const rev12125=require('./fixtures/v0.2.2-rev12.12.5-runtime.json'),rev12125Paths=rev12126Paths.filter(p=>rev12126.changes[p]?.rev12125!==null);
 assert.equal(rev12125Paths.length,rev12125.runtimeCount,'Unexpected rev.12.12.5 runtime count');
 for(const [p,h] of Object.entries(rev12125.changes)){assert.notEqual(h.rev12124,h.candidate);assert(rev12125Paths.includes(p));assert.equal(rev12126Parent(p),h.candidate,'Unreviewed rev.12.12.5 delta: '+p);}
 const rev12125Parent=p=>Object.hasOwn(rev12125.changes,p)?rev12125.changes[p].rev12124:rev12126Parent(p);
 const rev12124=require('./fixtures/v0.2.2-rev12.12.4-runtime.json'),rev12124Paths=rev12125Paths.filter(p=>rev12125.changes[p]?.rev12124!==null);
 assert.equal(rev12124Paths.length,rev12124.runtimeCount,'Unexpected rev.12.12.4 runtime count');
 for(const [p,h] of Object.entries(rev12124.changes)){assert.notEqual(h.rev12123,h.candidate);assert(rev12124Paths.includes(p));assert.equal(rev12125Parent(p),h.candidate,'Unreviewed rev.12.12.4 delta: '+p);}
 const rev12124Parent=p=>Object.hasOwn(rev12124.changes,p)?rev12124.changes[p].rev12123:rev12125Parent(p);
 const rev12123=require('./fixtures/v0.2.2-rev12.12.3-runtime.json'),rev12123Paths=rev12124Paths.filter(p=>rev12124.changes[p]?.rev12123!==null);
 assert.equal(rev12123Paths.length,rev12123.runtimeCount,'Unexpected rev.12.12.3 runtime count');
 for(const [p,h] of Object.entries(rev12123.changes)){assert.notEqual(h.rev12122,h.candidate);assert(rev12123Paths.includes(p));assert.equal(rev12124Parent(p),h.candidate,'Unreviewed rev.12.12.3 delta: '+p);}
 const rev12123Parent=p=>Object.hasOwn(rev12123.changes,p)?rev12123.changes[p].rev12122:rev12124Parent(p);
 const rev12122=require('./fixtures/v0.2.2-rev12.12.2-runtime.json'),rev12122Paths=rev12123Paths.filter(p=>rev12123.changes[p]?.rev12122!==null);
 assert.equal(rev12122Paths.length,rev12122.runtimeCount,'Unexpected rev.12.12.2 runtime count');
 for(const [p,h] of Object.entries(rev12122.changes)){assert.notEqual(h.rev12114,h.candidate);assert(rev12122Paths.includes(p));assert.equal(rev12123Parent(p),h.candidate,'Unreviewed rev.12.12.2 delta: '+p);}
 const rev12122Parent=p=>Object.hasOwn(rev12122.changes,p)?rev12122.changes[p].rev12114:rev12123Parent(p);
 const rev12114=require('./fixtures/v0.2.2-rev12.11.4-runtime.json'),rev12114Paths=rev12122Paths.filter(p=>rev12122.changes[p]?.rev12114!==null);
 assert.equal(rev12114Paths.length,rev12114.runtimeCount,'Unexpected rev.12.11.4 runtime count');
 for(const [p,h] of Object.entries(rev12114.changes)){assert.notEqual(h.rev12113,h.candidate);assert(rev12114Paths.includes(p));assert.equal(rev12122Parent(p),h.candidate,'Unreviewed rev.12.11.4 delta: '+p);}
 const rev12114Parent=p=>Object.hasOwn(rev12114.changes,p)?rev12114.changes[p].rev12113:rev12122Parent(p);
 const rev12113=require('./fixtures/v0.2.2-rev12.11.3-runtime.json'),rev12113Paths=rev12114Paths.filter(p=>rev12114.changes[p]?.rev12113!==null);
 assert.equal(rev12113Paths.length,rev12113.runtimeCount,'Unexpected rev.12.11.3 runtime count');
 for(const [p,h] of Object.entries(rev12113.changes)){assert.notEqual(h.rev12112,h.candidate);assert(rev12113Paths.includes(p));assert.equal(rev12114Parent(p),h.candidate,'Unreviewed rev.12.11.3 delta: '+p);}
 const rev12113Parent=p=>Object.hasOwn(rev12113.changes,p)?rev12113.changes[p].rev12112:rev12114Parent(p);
 const rev12112=require('./fixtures/v0.2.2-rev12.11.2-runtime.json'),rev12112Paths=rev12113Paths.filter(p=>rev12113.changes[p]?.rev12112!==null);
 assert.equal(rev12112Paths.length,rev12112.runtimeCount,'Unexpected rev.12.11.2 runtime count');
 for(const [p,h] of Object.entries(rev12112.changes)){assert.notEqual(h.rev12121,h.candidate);assert(rev12112Paths.includes(p));assert.equal(rev12113Parent(p),h.candidate,'Unreviewed rev.12.11.2 delta: '+p);}
 const rev12112Parent=p=>Object.hasOwn(rev12112.changes,p)?rev12112.changes[p].rev12121:rev12113Parent(p);
 const rev12121=require('./fixtures/v0.2.2-rev12.12.1-runtime.json'),rev12121Paths=rev12112Paths.filter(p=>rev12112.changes[p]?.rev12121!==null);
 assert.equal(rev12121Paths.length,rev12121.runtimeCount,'Unexpected rev.12.12.1 runtime count');
 for(const [p,h] of Object.entries(rev12121.changes)){assert.notEqual(h.rev12111,h.candidate);assert(rev12121Paths.includes(p));assert.equal(rev12112Parent(p),h.candidate,'Unreviewed rev.12.12.1 delta: '+p);}
 const rev12121Parent=p=>Object.hasOwn(rev12121.changes,p)?rev12121.changes[p].rev12111:rev12112Parent(p);
 const rev12111=require('./fixtures/v0.2.2-rev12.11.1-runtime.json'),rev12111Paths=rev12121Paths.filter(p=>rev12121.changes[p]?.rev12111!==null);
 assert.equal(rev12111Paths.length,rev12111.runtimeCount,'Unexpected rev.12.11.1 runtime count');
 for(const [p,h] of Object.entries(rev12111.changes)){assert.notEqual(h.rev1211,h.candidate);assert(rev12111Paths.includes(p));assert.equal(rev12121Parent(p),h.candidate,'Unreviewed rev.12.11.1 delta: '+p);}
 const rev12111Parent=p=>Object.hasOwn(rev12111.changes,p)?rev12111.changes[p].rev1211:rev12121Parent(p);
 const rev1211=require('./fixtures/v0.2.2-rev12.11-runtime.json'),rev1211Paths=rev12111Paths.filter(p=>rev12111.changes[p]?.rev1211!==null);
 assert.equal(rev1211Paths.length,rev1211.runtimeCount,'Unexpected rev.12.11 runtime count');
 for(const [p,h] of Object.entries(rev1211.changes)){assert.notEqual(h.rev1210,h.candidate);assert(rev1211Paths.includes(p));assert.equal(rev12111Parent(p),h.candidate,'Unreviewed rev.12.11 delta: '+p);}
 const rev1211Parent=p=>Object.hasOwn(rev1211.changes,p)?rev1211.changes[p].rev1210:rev12111Parent(p);
 const rev1210=require('./fixtures/v0.2.2-rev12.10-runtime.json'),rev1210Paths=rev1211Paths.filter(p=>rev1211.changes[p]?.rev1210!==null);
 assert.equal(rev1210Paths.length,rev1210.runtimeCount,'Unexpected rev.12.10 runtime count');
 for(const [p,h] of Object.entries(rev1210.changes)){assert.notEqual(h.rev129,h.candidate);assert(rev1210Paths.includes(p));assert.equal(rev1211Parent(p),h.candidate,'Unreviewed rev.12.10 delta: '+p);}
 const rev1210Parent=p=>Object.hasOwn(rev1210.changes,p)?rev1210.changes[p].rev129:rev1211Parent(p);
 const rev129=require('./fixtures/v0.2.2-rev12.9-runtime.json'),rev129Paths=rev1210Paths.filter(p=>rev1210.changes[p]?.rev129!==null);
 assert.equal(rev129Paths.length,rev129.runtimeCount,'Unexpected rev.12.9 runtime count');
 for(const [p,h] of Object.entries(rev129.changes)){assert.notEqual(h.rev128,h.candidate);assert(rev129Paths.includes(p));assert.equal(rev1210Parent(p),h.candidate,'Unreviewed rev.12.9 delta: '+p);}
 const rev129Parent=p=>Object.hasOwn(rev129.changes,p)?rev129.changes[p].rev128:rev1210Parent(p);
 const rev128=require('./fixtures/v0.2.2-rev12.8-runtime.json'),rev128Paths=rev129Paths.filter(p=>rev129.changes[p]?.rev128!==null);
 assert.equal(rev128Paths.length,rev128.runtimeCount,'Unexpected rev.12.8 runtime count');
 for(const [p,h] of Object.entries(rev128.changes)){assert.notEqual(h.rev1271,h.candidate);assert(rev128Paths.includes(p));assert.equal(rev129Parent(p),h.candidate,'Unreviewed rev.12.8 delta: '+p);}
 const rev128Parent=p=>Object.hasOwn(rev128.changes,p)?rev128.changes[p].rev1271:rev129Parent(p);
 const rev1271=require('./fixtures/v0.2.2-rev12.7.1-runtime.json'),rev1271Paths=rev128Paths.filter(p=>rev128.changes[p]?.rev1271!==null);
 assert.equal(rev1271Paths.length,rev1271.runtimeCount,'Unexpected rev.12.7.1 runtime count');
 for(const [p,h] of Object.entries(rev1271.changes)){assert.notEqual(h.rev127,h.candidate);assert(rev1271Paths.includes(p));assert.equal(rev128Parent(p),h.candidate,'Unreviewed rev.12.7.1 delta: '+p);}
 const rev1271Parent=p=>Object.hasOwn(rev1271.changes,p)?rev1271.changes[p].rev127:rev128Parent(p);
 const rev127=require('./fixtures/v0.2.2-rev12.7-runtime.json'),rev127Paths=rev1271Paths.filter(p=>rev1271.changes[p]?.rev127!==null);
 assert.equal(rev127Paths.length,rev127.runtimeCount,'Unexpected rev.12.7 runtime count');
 for(const [p,h] of Object.entries(rev127.changes)){assert.notEqual(h.rev126,h.candidate);assert(rev127Paths.includes(p));assert.equal(rev1271Parent(p),h.candidate,'Unreviewed rev.12.7 delta: '+p);}
 const rev127Parent=p=>Object.hasOwn(rev127.changes,p)?rev127.changes[p].rev126:rev1271Parent(p);
 const rev126=require('./fixtures/v0.2.2-rev12.6-runtime.json'),rev126Paths=rev127Paths.filter(p=>rev127.changes[p]?.rev126!==null);
 assert.equal(rev126Paths.length,rev126.runtimeCount,'Unexpected rev.12.6 runtime count');
 for(const [p,h] of Object.entries(rev126.changes)){assert.notEqual(h.rev1251,h.candidate);assert(rev126Paths.includes(p));assert.equal(rev127Parent(p),h.candidate,'Unreviewed rev.12.6 delta: '+p);}
 const rev126Parent=p=>Object.hasOwn(rev126.changes,p)?rev126.changes[p].rev1251:rev127Parent(p);
 const rev1251=require('./fixtures/v0.2.2-rev12.5.1-runtime.json'),rev1251Paths=rev126Paths.filter(p=>rev126.changes[p]?.rev1251!==null);
 assert.equal(rev1251Paths.length,rev1251.runtimeCount,'Unexpected rev.12.5.1 runtime count');
 for(const [p,h] of Object.entries(rev1251.changes)){assert.notEqual(h.rev125,h.candidate);assert(rev1251Paths.includes(p));assert.equal(rev126Parent(p),h.candidate,'Unreviewed rev.12.5.1 delta: '+p);}
 const rev1251Parent=p=>Object.hasOwn(rev1251.changes,p)?rev1251.changes[p].rev125:rev126Parent(p);
 const rev125=require('./fixtures/v0.2.2-rev12.5-runtime.json'),rev125Paths=rev1251Paths.filter(p=>rev1251.changes[p]?.rev125!==null);
 assert.equal(rev125Paths.length,rev125.runtimeCount,'Unexpected rev.12.5 runtime count');
 for(const [p,h] of Object.entries(rev125.changes)){assert.notEqual(h.rev124,h.candidate);assert(rev125Paths.includes(p));assert.equal(rev1251Parent(p),h.candidate,'Unreviewed rev.12.5 delta: '+p);}
 const rev125Parent=p=>Object.hasOwn(rev125.changes,p)?rev125.changes[p].rev124:rev1251Parent(p);
 const rev124=require('./fixtures/v0.2.2-rev12.4-runtime.json'),rev124Paths=rev125Paths.filter(p=>rev125.changes[p]?.rev124!==null);
 assert.equal(rev124Paths.length,rev124.runtimeCount,'Unexpected rev.12.4 runtime count');
 for(const [p,h] of Object.entries(rev124.changes)){assert.notEqual(h.rev123,h.candidate);assert(rev124Paths.includes(p));assert.equal(rev125Parent(p),h.candidate,'Unreviewed rev.12.4 delta: '+p);}
 const rev124Parent=p=>Object.hasOwn(rev124.changes,p)?rev124.changes[p].rev123:rev125Parent(p);
 const rev123=require('./fixtures/v0.2.2-rev12.3-runtime.json'),rev123Paths=rev124Paths.filter(p=>rev124.changes[p]?.rev123!==null);
 assert.equal(rev123Paths.length,rev123.runtimeCount,'Unexpected rev.12.3 runtime count');
 for(const [p,h] of Object.entries(rev123.changes)){assert.notEqual(h.rev122,h.candidate);assert(rev123Paths.includes(p));assert.equal(rev124Parent(p),h.candidate,'Unreviewed rev.12.3 archive delta: '+p);}
 const rev123Parent=p=>Object.hasOwn(rev123.changes,p)?rev123.changes[p].rev122:rev124Parent(p);
 const rev122=require('./fixtures/v0.2.2-rev12.2-runtime.json'),rev122Paths=rev123Paths.filter(p=>rev123.changes[p]?.rev122!==null);
 assert.equal(rev122Paths.length,rev122.runtimeCount,'Unexpected rev.12.2 runtime count');
 for(const [p,h] of Object.entries(rev122.changes)){assert.notEqual(h.rev121,h.candidate);assert(rev122Paths.includes(p));assert.equal(rev123Parent(p),h.candidate,'Unreviewed rev.12.2 fidelity delta: '+p);}
 const rev122Parent=p=>Object.hasOwn(rev122.changes,p)?rev122.changes[p].rev121:rev123Parent(p);
 const rev121=require('./fixtures/v0.2.2-rev12.1-runtime.json'),rev121Paths=rev122Paths.filter(p=>rev122.changes[p]?.rev121!==null);
 assert.equal(rev121Paths.length,rev121.runtimeCount,'Unexpected rev.12.1 runtime count');
 for(const [p,h] of Object.entries(rev121.changes)){assert.notEqual(h.rev12,h.candidate);assert(rev121Paths.includes(p));assert.equal(rev122Parent(p),h.candidate,'Unreviewed rev.12.1 export evidence delta: '+p);}
 const rev121Parent=p=>Object.hasOwn(rev121.changes,p)?rev121.changes[p].rev12:rev122Parent(p);
 const rev12=require('./fixtures/v0.2.2-rev12-runtime.json'),rev12Paths=rev121Paths.filter(p=>rev121.changes[p]?.rev12!==null);
 assert.equal(rev12Paths.length,rev12.runtimeCount,'Unexpected rev.12 runtime count');
 for(const [p,h] of Object.entries(rev12.changes)){assert.notEqual(h.rev11,h.candidate);assert(rev12Paths.includes(p));assert.equal(rev121Parent(p),h.candidate,'Unreviewed rev.12 export delta: '+p);}
 const rev12Parent=p=>Object.hasOwn(rev12.changes,p)?rev12.changes[p].rev11:rev121Parent(p);
 const rev11=require('./fixtures/v0.2.2-rev11-runtime.json'),rev11Paths=rev12Paths.filter(p=>rev12.changes[p]?.rev11!==null);
 assert.equal(rev11Paths.length,rev11.runtimeCount,'Unexpected rev.11 runtime count');
 for(const [p,h] of Object.entries(rev11.changes)){assert.notEqual(h.rev106,h.candidate);assert(rev11Paths.includes(p));assert.equal(rev12Parent(p),h.candidate,'Unreviewed rev.11 CSD delta: '+p);}
 const rev11Parent=p=>Object.hasOwn(rev11.changes,p)?rev11.changes[p].rev106:rev12Parent(p);
 const rev106=require('./fixtures/v0.2.2-rev10.6-runtime.json'),rev106Paths=rev11Paths.filter(p=>rev11.changes[p]?.rev106!==null);
 assert.equal(rev106Paths.length,rev106.runtimeCount,'Unexpected rev.10.6 runtime count');
 for(const [p,h] of Object.entries(rev106.changes)){assert.notEqual(h.rev105,h.candidate);assert(rev106Paths.includes(p));assert.equal(rev11Parent(p),h.candidate,'Unreviewed rev.10.6 safety delta: '+p);}
 const rev106Parent=p=>Object.hasOwn(rev106.changes,p)?rev106.changes[p].rev105:rev11Parent(p);
 const rev105=require('./fixtures/v0.2.2-rev10.5-runtime.json'),rev105Paths=rev106Paths.filter(p=>rev106.changes[p]?.rev105!==null);
 assert.equal(rev105Paths.length,rev105.runtimeCount,'Unexpected rev.10.5 runtime count');
 for(const [p,h] of Object.entries(rev105.changes)){assert.notEqual(h.rev104,h.candidate);assert(rev105Paths.includes(p));assert.equal(rev106Parent(p),h.candidate,'Unreviewed rev.10.5 archive delta: '+p);}
 const rev105Parent=p=>Object.hasOwn(rev105.changes,p)?rev105.changes[p].rev104:rev106Parent(p);
 const rev104=require('./fixtures/v0.2.2-rev10.4-runtime.json'),rev104Paths=rev105Paths.filter(p=>rev105.changes[p]?.rev104!==null);
 assert.equal(rev104Paths.length,rev104.runtimeCount,'Unexpected rev.10.4 runtime count');
 for(const [p,h] of Object.entries(rev104.changes)){assert.notEqual(h.rev103,h.candidate);assert(rev104Paths.includes(p));assert.equal(rev105Parent(p),h.candidate,'Unreviewed rev.10.4 reconciliation delta: '+p);}
 const rev104Parent=p=>Object.hasOwn(rev104.changes,p)?rev104.changes[p].rev103:rev105Parent(p);
 const rev103=require('./fixtures/v0.2.2-rev10.3-runtime.json'),rev103Paths=rev104Paths.filter(p=>rev104.changes[p]?.rev103!==null);
 assert.equal(rev103Paths.length,rev103.runtimeCount,'Unexpected rev.10.3 runtime count');
 for(const [p,h] of Object.entries(rev103.changes)){assert.notEqual(h.rev102,h.candidate);assert(rev103Paths.includes(p));assert.equal(rev104Parent(p),h.candidate,'Unreviewed rev.10.3 scoped writer delta: '+p);}
 const rev103Parent=p=>Object.hasOwn(rev103.changes,p)?rev103.changes[p].rev102:rev104Parent(p);
 const rev102=require('./fixtures/v0.2.2-rev10.2-runtime.json'),rev102Paths=rev103Paths.filter(p=>rev103.changes[p]?.rev102!==null);
 assert.equal(rev102Paths.length,rev102.runtimeCount,'Unexpected rev.10.2 runtime count');
 for(const [p,h] of Object.entries(rev102.changes)){assert.notEqual(h.rev101,h.candidate);assert(rev102Paths.includes(p));assert.equal(rev103Parent(p),h.candidate,'Unreviewed rev.10.2 coordinator delta: '+p);}
 const rev102Parent=p=>Object.hasOwn(rev102.changes,p)?rev102.changes[p].rev101:rev103Parent(p);
 const rev101=require('./fixtures/v0.2.2-rev10.1-runtime.json'),rev101Paths=rev102Paths.filter(p=>rev102.changes[p]?.rev101!==null);
 assert.equal(rev101Paths.length,rev101.runtimeCount,'Unexpected rev.10.1 runtime count');
 for(const [p,h] of Object.entries(rev101.changes)){assert.notEqual(h.rev95,h.candidate);assert(rev101Paths.includes(p));assert.equal(rev102Parent(p),h.candidate,'Unreviewed rev.10.1 storage contract delta: '+p);}
 const rev101Parent=p=>Object.hasOwn(rev101.changes,p)?rev101.changes[p].rev95:rev102Parent(p);
 const rev95=require('./fixtures/v0.2.2-rev9.5-runtime.json'),rev95Paths=rev101Paths.filter(p=>rev101.changes[p]?.rev95!==null);
 assert.equal(rev95Paths.length,rev95.runtimeCount,'Unexpected rev.9.5 runtime count');
 for(const [p,h] of Object.entries(rev95.changes)){assert.notEqual(h.rev94,h.candidate);assert(rev95Paths.includes(p));assert.equal(rev101Parent(p),h.candidate,'Unreviewed rev.9.5 resource evidence delta: '+p);}
 const rev95Parent=p=>Object.hasOwn(rev95.changes,p)?rev95.changes[p].rev94:rev101Parent(p);
 const rev94=require('./fixtures/v0.2.3-rev9.4-runtime.json'),rev94Paths=rev95Paths;
 assert.equal(rev94Paths.length,rev94.runtimeCount,'Unexpected rev.9.4 runtime count');
 for(const [p,h] of Object.entries(rev94.changes)){assert.notEqual(h.rev93,h.candidate);assert(rev94Paths.includes(p));assert.equal(rev95Parent(p),h.candidate,'Unreviewed rev.9.4 recovery delta: '+p);}
 const rev94Parent=p=>Object.hasOwn(rev94.changes,p)?rev94.changes[p].rev93:rev95Parent(p);
 const rev93=require('./fixtures/v0.2.3-rev9.3-runtime.json'),rev93Paths=rev94Paths;
 assert.equal(rev93Paths.length,rev93.runtimeCount,'Unexpected rev.9.3 runtime count');
 for(const [p,h] of Object.entries(rev93.changes)){assert.notEqual(h.rev92,h.candidate);assert(rev93Paths.includes(p));assert.equal(rev94Parent(p),h.candidate,'Unreviewed rev.9.3 selection delta: '+p);}
 const rev93Parent=p=>Object.hasOwn(rev93.changes,p)?rev93.changes[p].rev92:rev94Parent(p);
 const rev92=require('./fixtures/v0.2.3-rev9.2-runtime.json'),rev92Paths=rev93Paths;
 assert.equal(rev92Paths.length,rev92.runtimeCount,'Unexpected rev.9.2 runtime count');
 for(const [p,h]of Object.entries(rev92.changes)){
  assert.notEqual(h.rev91,h.candidate);
  if(h.candidate===null)assert(!rev92Paths.includes(p),'Retired rev.9.2 runtime remains: '+p);
  else {assert(rev92Paths.includes(p));assert.equal(rev93Parent(p),h.candidate,'Unreviewed rev.9.2 delta: '+p);}
 }
 const rev92Parent=p=>Object.hasOwn(rev92.changes,p)?rev92.changes[p].rev91:rev93Parent(p);
 const rev91=require('./fixtures/v0.2.3-rev9.1-runtime.json'),rev91Paths=[...new Set([...rev92Paths.filter(p=>rev92.changes[p]?.rev91!==null),...Object.entries(rev92.changes).filter(([,h])=>h.candidate===null).map(([p])=>p)])].sort();
 assert.equal(rev91Paths.length,rev91.runtimeCount,'Unexpected rev.9.1 runtime count');
 for(const [p,h]of Object.entries(rev91.changes)){
  assert.notEqual(h.rev831,h.candidate);
  if(h.candidate===null)assert(!rev91Paths.includes(p),'Retired rev.9.1 runtime remains: '+p);
  else {assert(rev91Paths.includes(p));assert.equal(rev92Parent(p),h.candidate,'Unreviewed rev.9.1 delta: '+p);}
 }
 const rev91Parent=p=>Object.hasOwn(rev91.changes,p)?rev91.changes[p].rev831:rev92Parent(p);
 const rev831=require('./fixtures/v0.2.3-rev8.3.1-runtime.json'),rev831Paths=[...new Set([...rev91Paths.filter(p=>rev91.changes[p]?.rev831!==null),...Object.entries(rev91.changes).filter(([,h])=>h.candidate===null).map(([p])=>p)])].sort();
 assert.equal(rev831Paths.length,rev831.runtimeCount,'Unexpected rev.8.3.1 runtime count');
 for(const [p,h]of Object.entries(rev831.changes)){assert.notEqual(h.rev83,h.candidate);assert(rev831Paths.includes(p));assert.equal(rev91Parent(p),h.candidate,'Unreviewed rev.8.3.1 delta: '+p);}
 const rev831Parent=p=>Object.hasOwn(rev831.changes,p)?rev831.changes[p].rev83:rev91Parent(p);
 const stabilization=require('./fixtures/v0.2.3-rev8.3-runtime.json'),stabilizedPaths=rev831Paths.filter(p=>rev831.changes[p]?.rev83!==null);
 assert.equal(stabilizedPaths.length,stabilization.runtimeCount,'Unexpected rev.8.3 runtime count');
 for(const [p,h]of Object.entries(stabilization.changes)){assert.notEqual(h.rev82,h.candidate);assert(stabilizedPaths.includes(p));assert.equal(rev831Parent(p),h.candidate,'Unreviewed rev.8.3 delta: '+p);}
 const stabilizedParent=p=>Object.hasOwn(stabilization.changes,p)?stabilization.changes[p].rev82:rev831Parent(p);
 const commonTrash=require('./fixtures/v0.2.3-rev8.2-runtime.json'),trashPaths=stabilizedPaths.filter(p=>stabilization.changes[p]?.rev82!==null);
 assert.equal(trashPaths.length,commonTrash.runtimeCount,'Unexpected rev.8.2 runtime count');
 for(const [p,h]of Object.entries(commonTrash.changes)){assert.notEqual(h.rev81,h.candidate);assert(trashPaths.includes(p));assert.equal(stabilizedParent(p),h.candidate,'Unreviewed rev.8.2 delta: '+p);}
 const trashParent=p=>Object.hasOwn(commonTrash.changes,p)?commonTrash.changes[p].rev81:stabilizedParent(p);
 const hot=require('./fixtures/v0.2.3-rev8.1-runtime.json'),hotPaths=trashPaths.filter(p=>commonTrash.changes[p]?.rev81!==null);
 assert.equal(hotPaths.length,hot.runtimeCount,'Unexpected rev.8.1 runtime count');
 for(const [p,h]of Object.entries(hot.changes)){assert.notEqual(h.rev8,h.candidate);assert(hotPaths.includes(p));assert.equal(trashParent(p),h.candidate,'Unreviewed rev.8.1 delta: '+p);}
 const hotParent=p=>Object.hasOwn(hot.changes,p)?hot.changes[p].rev8:trashParent(p);
 const rev8=require('./fixtures/v0.2.3-rev8-runtime.json'),rev8Paths=hotPaths.filter(p=>hot.changes[p]?.rev8!==null);
 assert.equal(rev8Paths.length,rev8.runtimeCount,'Unexpected rev.8 runtime count');
 for(const [p,h] of Object.entries(rev8.changes)){assert.notEqual(h.rev7,h.candidate);assert(rev8Paths.includes(p));assert.equal(hotParent(p),h.candidate,'Unreviewed rev.8 delta: '+p);}
 const rev8Parent=p=>Object.hasOwn(rev8.changes,p)?rev8.changes[p].rev7:hotParent(p);
 const jobs=require('./fixtures/v0.2.3-rev7-runtime.json'),jobPaths=rev8Paths.filter(p=>rev8.changes[p]?.rev7!==null);
 assert.equal(jobPaths.length,jobs.runtimeCount,'Unexpected rev.7 runtime count');
 for(const [p,h]of Object.entries(jobs.changes)){assert.notEqual(h.rev6,h.candidate);assert(jobPaths.includes(p));assert.equal(rev8Parent(p),h.candidate,'Unreviewed rev.7 archive-job delta: '+p);}
 const jobsParent=p=>Object.hasOwn(jobs.changes,p)?jobs.changes[p].rev6:rev8Parent(p);
 const core=require('./fixtures/v0.2.3-rev6-runtime.json'),corePaths=jobPaths.filter(p=>jobs.changes[p]?.rev6!==null);
 assert.equal(corePaths.length,core.runtimeCount,'Unexpected rev.6 runtime count');
 for(const [p,h]of Object.entries(core.changes)){assert.notEqual(h.rev52,h.candidate);assert(corePaths.includes(p));assert.equal(jobsParent(p),h.candidate,'Unreviewed rev.6 CSD delta: '+p);}
 const coreParent=p=>Object.hasOwn(core.changes,p)?core.changes[p].rev52:jobsParent(p);
 const status=require('./fixtures/v0.2.3-rev5.2-runtime.json'),statusPaths=corePaths.filter(p=>core.changes[p]?.rev52!==null);
 assert.equal(statusPaths.length,status.runtimeCount,'Unexpected rev.5.2 runtime count');
 for(const [p,h]of Object.entries(status.changes)){assert.notEqual(h.rev51,h.candidate);assert(statusPaths.includes(p));assert.equal(coreParent(p),h.candidate,'Unreviewed rev.5.2 status delta: '+p);}
 const statusParent=p=>Object.hasOwn(status.changes,p)?status.changes[p].rev51:coreParent(p);
 const ui=require('./fixtures/v0.2.3-rev5.1-runtime.json'),uiPaths=statusPaths.filter(p=>status.changes[p]?.rev51!==null);
 assert.equal(uiPaths.length,ui.runtimeCount,'Unexpected rev.5.1 runtime count');
 for(const [p,h]of Object.entries(ui.changes)){assert.notEqual(h.rev5,h.candidate);assert(uiPaths.includes(p));assert.equal(statusParent(p),h.candidate,'Unreviewed rev.5.1 service UI delta: '+p);}
 const uiParent=p=>Object.hasOwn(ui.changes,p)?ui.changes[p].rev5:statusParent(p);
 const next=require('./fixtures/v0.2.3-rev5-runtime.json'),actualPaths=uiPaths.filter(p=>ui.changes[p]?.rev5!==null);
 assert.equal(actualPaths.length,next.runtimeCount,'Unexpected rev.5 runtime count');
 for(const [p,h]of Object.entries(next.changes)){assert.notEqual(h.rev4,h.candidate);assert(actualPaths.includes(p));assert.equal(uiParent(p),h.candidate,'Unreviewed rev.5 Vault/status delta: '+p);}
 const nextParent=p=>Object.hasOwn(next.changes,p)?next.changes[p].rev4:uiParent(p);
 const currentView=require('./fixtures/v0.2.3-rev4-runtime.json'),currentPaths=actualPaths.filter(p=>next.changes[p]?.rev4!==null);
 assert.equal(currentPaths.length,currentView.runtimeCount,'Unexpected rev.4 Current runtime file count');
 for(const [p,h]of Object.entries(currentView.changes)){
  assert.notEqual(h.rev3,h.candidate);
  if(h.candidate===null)assert(!currentPaths.includes(p),'Retired runtime remains: '+p);
  else {assert(currentPaths.includes(p));assert.equal(nextParent(p),h.candidate,'Unreviewed rev.4 Current delta: '+p);}
 }
 const currentParent=p=>Object.hasOwn(currentView.changes,p)?currentView.changes[p].rev3:nextParent(p);
 const activity=require('./fixtures/v0.2.3-rev3-runtime.json'),activityPaths=[...new Set([...currentPaths.filter(p=>currentView.changes[p]?.rev3!==null),...Object.entries(currentView.changes).filter(([,h])=>h.candidate===null).map(([p])=>p)])].sort();
 assert.equal(activityPaths.length,activity.runtimeCount,'Unexpected rev.3 activity runtime file count');
 for(const [p,h] of Object.entries(activity.changes)){
  assert.notEqual(h.rev2,h.candidate);
  if(h.candidate===null)assert(!activityPaths.includes(p),'Retired adapter controller path remains: '+p);
  else {assert(activityPaths.includes(p));assert.equal(currentParent(p),h.candidate,'Unreviewed rev.3 activity delta: '+p);}
 }
 const activityParent=p=>Object.hasOwn(activity.changes,p)?activity.changes[p].rev2:currentParent(p);
 const priorPaths=[...new Set([...activityPaths.filter(p=>activity.changes[p]?.rev2!==null),...Object.entries(activity.changes).filter(([,h])=>h.candidate===null).map(([p])=>p)])].sort();
 const separated=require('./fixtures/v0.2.3-rev2-runtime.json'),latestSeparated=priorPaths;
 assert.equal(latestSeparated.length,separated.runtimeCount,'Unexpected rev.2 monitoring runtime file count');
 for(const [p,h] of Object.entries(separated.changes)){assert(latestSeparated.includes(p));assert.notEqual(h.rev11,h.candidate);assert.equal(activityParent(p),h.candidate,'Unreviewed rev.2 monitoring delta: '+p);}
 const rev11Hash=p=>separated.changes[p]?.rev11||activityParent(p);
 const hotfix=require('./fixtures/v0.2.3-rev1.1-runtime.json'),latestHotfix=latestSeparated.filter(p=>separated.changes[p]?.rev11!==null);
 assert.equal(latestHotfix.length,hotfix.runtimeCount,'Unexpected monitoring hotfix runtime file count');
 for(const [p,h] of Object.entries(hotfix.changes)){assert(latestHotfix.includes(p));assert.notEqual(h.rev1,h.candidate);assert.equal(rev11Hash(p),h.candidate,'Unreviewed monitoring hotfix delta: '+p);}
 const rev1Hash=p=>hotfix.changes[p]?.rev1||rev11Hash(p);
 const rev6=require('./fixtures/v0.2.3-rev1-runtime.json'),actual6=latestHotfix.filter(p=>hotfix.changes[p]?.rev1!==null);
 assert.equal(actual6.length,rev6.runtimeCount,'Unexpected rev.1 monitoring runtime file count');
 for(const [p,h] of Object.entries(rev6.changes)){assert(actual6.includes(p));assert.notEqual(h.rev5,h.candidate);assert.equal(rev1Hash(p),h.candidate,'Unreviewed monitoring delta: '+p);}
 const rev5Hash=p=>rev6.changes[p]?.rev5||rev1Hash(p);
 const rev5=require('./fixtures/v0.2.2-rev5-runtime.json'),actual5=actual6.filter(p=>rev6.changes[p]?.rev5!==null);
 assert.equal(actual5.length,rev5.runtimeCount,'Unexpected rev.5 runtime file count');
 for(const [p,h] of Object.entries(rev5.changes)){assert(actual5.includes(p));assert.notEqual(h.rev41,h.candidate);assert.equal(rev5Hash(p),h.candidate,'Unreviewed rev.5 delta: '+p);}
 const rev41Hash=p=>rev5.changes[p]?.rev41||rev5Hash(p);
 const rev41=require('./fixtures/v0.2.2-rev4.1-runtime.json'),actual41=actual5.filter(p=>rev5.changes[p]?.rev41!==null);
 assert.equal(actual41.length,rev41.runtimeCount,'Unexpected rev.4.1 runtime file count');
 for(const [p,h] of Object.entries(rev41.changes)){assert(actual41.includes(p));assert.notEqual(h.checkpoint,h.candidate);assert.equal(rev41Hash(p),h.candidate,'Unreviewed rev.4.1 delta: '+p);}
 const checkpointHash=p=>rev41.changes[p]?.checkpoint||rev41Hash(p);
 const checkpoint=require('./fixtures/v0.2.2-regression-checkpoint-runtime.json'),runtime=actual41.filter(p=>rev41.changes[p]?.checkpoint!==null);
 assert.equal(runtime.length,checkpoint.runtimeCount,'Unexpected regression-checkpoint runtime file count');
 for(const [p,h] of Object.entries(checkpoint.changes)){assert(runtime.includes(p));assert.notEqual(h.rev4,h.candidate);assert.equal(checkpointHash(p),h.candidate,'Unreviewed regression checkpoint delta: '+p);}
 const candidate=runtime.filter(p=>checkpoint.changes[p]?.rev4!==null),rev4Hash=p=>checkpoint.changes[p]?.rev4||checkpointHash(p);
 const rev4=require('./fixtures/v0.2.2-rev4-runtime.json');
 assert.equal(candidate.length,rev4.runtimeCount,'Unexpected rev.4 runtime file count');
 for(const [p,h] of Object.entries(rev4.changes)){assert(candidate.includes(p));assert.notEqual(h.rev3,h.candidate);assert.equal(rev4Hash(p),h.candidate,'Unreviewed rev.4 Beta delta: '+p);}
 const rev3=require('./fixtures/v0.2.2-rev3-runtime.json'),all=candidate.filter(p=>rev4.changes[p]?.rev3!==null),rev3Hash=p=>rev4.changes[p]?.rev3||rev4Hash(p);
 assert.equal(all.length,rev3.runtimeCount,'Unexpected rev.3 runtime file count');
 for(const [p,h] of Object.entries(rev3.changes)){assert(all.includes(p));assert.notEqual(h.rev2,h.candidate);assert.equal(rev3Hash(p),h.candidate,'Unreviewed rev.3 Beta delta: '+p);}
 const latest=all.filter(p=>rev3.changes[p]?.rev2!==null),rev2=p=>rev3.changes[p]?.rev2||rev3Hash(p);
 const current=require('./fixtures/v0.2.2-rev2-runtime.json');
 assert.equal(latest.length,current.runtimeCount,'Unexpected rev.2 runtime file count');
 for(const [p,h] of Object.entries(current.changes)){assert(latest.includes(p));assert.notEqual(h.rev1,h.candidate);assert.equal(rev2(p),h.candidate,'Unreviewed rev.2 Beta delta: '+p);}
 const delta=require('./fixtures/v0.2.2-rev1-runtime.json'),actual=latest.filter(p=>current.changes[p]?.rev1!==null),rev1=p=>current.changes[p]?.rev1||rev2(p);
 assert.equal(actual.length,delta.runtimeCount,'Unexpected Beta runtime file count');
 for(const [p,h] of Object.entries(delta.changes)){assert(actual.includes(p));assert.notEqual(h.rev2,h.candidate);assert.equal(rev1(p),h.candidate,'Unreviewed Beta delta: '+p);}
 const paths=actual.filter(p=>delta.changes[p]?.rev2!==null),previous=p=>delta.changes[p]?.rev2||rev1(p);
 assert.equal(paths.length,baseline.runtimeCount,'Unexpected rev.2 runtime file count');
 for(const [p,h] of Object.entries(baseline.reviewed)){assert.notEqual(h.stable,h.candidate);assert.equal(previous(p),h.candidate,'Unreviewed rev.2 delta: '+p);}
 const unchanged=paths.filter(p=>!Object.hasOwn(baseline.reviewed,p));
 assert.equal(hash(unchanged.map(p=>p+'\t'+previous(p)+'\n').join('')),baseline.unchangedSha256,'Unexpected change outside reviewed runtime files');
 for(const [p,h] of Object.entries(baseline.historicalFixtures))assert.equal(sha(p),h,'Historical fixture changed: '+p);
 const m=require('../manifest.json');assert.deepEqual(currentView.addedPermissions,['webRequest']);assert.deepEqual(m.permissions,[...baseline.permissions,...currentView.addedPermissions]);assert.deepEqual(m.permissions,currentView.permissions);assert.deepEqual(m.host_permissions,currentView.hostPermissions);assert.deepEqual(m.host_permissions,delta.hostPermissions);assert.deepEqual(delta.hostPermissions,[...baseline.hostPermissions,'https://claude.ai/*']);assert.equal(m.minimum_chrome_version,'116');
 return {unchanged:unchanged.length,changed:Object.keys(baseline.reviewed).length};
}
module.exports={verify,sha};
