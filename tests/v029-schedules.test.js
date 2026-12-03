'use strict';
const assert=require('node:assert/strict'),{createEnvironment}=require('./manual-fixtures');
(async()=>{
 const e=createEnvironment(),V=e.box.ChatArchiveVault,C=e.box.CAEConfigurationDocument,F=e.box.CAEConfigurationProfiles.chatgpt,W=e.box.CAEConfigurationWriter,R=e.box.CAEConfigurationReader;
 const rule='BEGIN:VEVENT\nDTSTART;TZID=America/New_York:20261203T080000\nRRULE:FREQ=DAILY\nEND:VEVENT',prompt='Complete private instructions\nwith `code` and | separators.';
 const r=C.scheduleRule(rule);assert.equal(r.frequency,'Daily');assert.equal(r.timezone,'America/New_York');assert.equal(r.time,'08:00');assert.equal(r.repeat,true);assert.equal(r.end,'Never (no end in rule)');
 assert.equal(C.scheduleRule('DTSTART:20261203T080000Z').repeat,false);
 assert.equal(C.scheduleRule('DTSTART:20261203T080000Z\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=3').end,'After 3 occurrences');
 assert.equal(C.scheduleRule('DTSTART:20261203T080000Z\nRRULE:FREQ=MONTHLY;UNTIL=20271203T080000Z').end,'Until 2027-12-03 08:00 UTC');
 assert.equal(C.scheduleRule('DTSTART:20261203T080000Z\nRRULE:FREQ=DAILY;BYSETPOS=2').repeat,null);
 assert.equal(C.scheduleRule('DTSTART:20260230T080000Z').start,null);
 const raw={schema:'cae.workspace-configuration.v1',active_scope:{account_id:e.account},captured_at:'2026-12-03T12:00:00Z',schedules:{status:'complete',complete:true,items:[{id:'task1',title:'Monthly Book Picks',prompt,schedule:rule,is_enabled:false,notifications_enabled:true,email_enabled:false}]}};
 const doc=F.schedulesModel(raw,e.account),card=doc.sections[0].cards[0],find=l=>card.fields.find(f=>f.label===l);assert.equal(find('Instructions').value,prompt);assert.equal(find('Next run').state,'unavailable');assert.equal(find('Status').value,'Disabled');assert.equal(find('Repeat').value,'Daily');assert(C.markdown(doc).includes(rule));assert(C.markdown(doc).includes(prompt));
 assert.throws(()=>F.schedulesModel(raw,'other'),/identity/);const partial=F.schedulesModel({...raw,schedules:{...raw.schedules,complete:false,status:'partial',retained_from_previous_complete_snapshot:true}},e.account);assert(partial.sections[0].note.includes('Retained'));
 const g=await e.guardedStore();try{await W.write(g.v,g.prefix+'/_workspace_configuration.json',JSON.stringify(raw),e.account);const before=await R.load(e.root,e.account,F);assert(R.single(before,'schedules').text.includes(prompt));assert(R.bundle(before).some(x=>x.path==='_schedules.md'));assert.equal((await W.overview(g.v,e.account)).status,'saved');assert((await e.read(g.prefix+'/_schedules.md')).includes(rule));assert.equal((await W.overview(g.v,e.account)).status,'skipped');}finally{await g.release();}
 console.log('PASS: scheduled tasks on old verified JSON, recurrence/limits, coverage, exact rule/prompt, separate Markdown and ZIP, guarded derived write');
})().catch(e=>{console.error(e);process.exitCode=1;});
