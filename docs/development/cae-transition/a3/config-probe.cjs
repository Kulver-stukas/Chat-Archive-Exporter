'use strict';
// Run from the repository root on .88. No network, browser or real directories.
const load = file => require(require('node:path').resolve(file));
const {assert, fixtures, access, runtime, newDir, A} = load('tests/fsa-v3-fixture');
for (const name of ['lib/configuration-document','providers/claude/configuration-profile',
  'providers/chatgpt/configuration-profile','providers/chatgpt/project-metadata','lib/working-vault']) load(name);

async function check(provider) {
  const gpt = provider === 'chatgpt';
  const id = fixtures.captureArchive(provider,{browserScope:true}).artifact.identity;
  const account = id.workspaceId, dir = newDir(), ac = access(provider,dir);
  const writer = {...ac.writer,restoreWorkspaceDirectory:()=>assert.fail('unexpected v2 access')};
  global.CAEProviderJobProfiles = {[provider]:{storage:()=>writer.storage,writer:()=>writer,wire:{}}};
  global.ChatArchiveManualStore = {validId:()=>true,directory:async name=>name==='dir'?dir:null};
  const project = {id:'g-p-'+'1'.repeat(32),workspace_id:account,display:{name:'Fixture'},instructions:'ProjectAlpha'};
  const config = gpt ? {
    active_scope:{account_id:account},personalization:{about_model_message:'PersonalAlpha'},
    projects:[{gizmo:project,files:[{id:'source1',file_id:'file-abc',name:'FileAlpha.txt',size:10}]}],
    bundled_skills:{items:[{id:'skillA',name:'SkillAlpha'}]},
    schedules:{items:[{id:'schedA',prompt:'ScheduleAlpha',timezone:'UTC'}]}
  } : {
    account:[['User','Fixture']],personalization:{conversation_preferences:'PersonalAlpha'},
    projects:[{id:'11111111-1111-4111-8111-111111111111',name:'Fixture',instructions:'ProjectAlpha'}],
    skills:[{id:'skillA',name:'SkillAlpha',enabled:true,updated:'2026-01-01T00:00:00Z'}],
    coverage:{skills:'observed_inventory',schedules:'unavailable'}
  };
  global.ChatArchiveJobTransport = {forProvider:()=>({
    verifyTab:async()=>({scope:{currentId:id.artifactId},rpc:{close(){}}}),
    readBound:async(auth,type)=>{assert.equal(type,'workspaceSnapshot');return {result:structuredClone(config)};}
  })};
  const ctx={provider,account,tabId:3,handle:'dir'};
  const run=action=>global.CAEWorkingVault.run({...ctx,action});
  ctx.rootId=(await run('initialize')).rootId;
  const port=await runtime().bind(id,ac);
  const key=A.identity({...id,kind:'cae.configuration',artifactId:'saved-workspace'});
  async function observe(label,expected) {
    const result=await run('liveConfig'), current=await port.read(key);
    assert.equal(result.state,expected);
    assert.equal(current.state,'verified');
    assert.equal(result.revision,current.revision);
    const {metadata,content}=current.record.artifact;
    assert.equal(metadata.source,'provider');
    assert.equal(metadata.coverage,'partial');
    const sections=content.data.sections;
    const text=sections.map(s=>s.body).join('\n');
    assert(text.includes('PersonalAlpha') && text.includes('SkillAlpha'));
    assert(!text.includes('FileAlpha') && !text.includes('FileBeta'));
    const schedule=sections.find(s=>s.key==='schedules');
    assert(schedule);
    if(gpt) assert(schedule.body.includes('ScheduleAlpha'));
    else assert(schedule.body.includes('Availability') && schedule.body.includes('Not returned / not available'));
    console.log([provider,label,result.state,sections.length,(await run('configHistory')).total].join(','));
    return text;
  }
  assert((await observe('initial','saved')).includes('ProjectAlpha'));
  await observe('repeat','unchanged');
  if(gpt) {
    config.projects[0].files[0].name='FileBeta.txt';
    await observe('source name only','unchanged');
    config.projects[0].files[0].name='FileAlpha.txt';
  } else {
    config.skills[0].id='skillB';
    await observe('skill id only','unchanged');
    config.skills[0].id='skillA';
    config.skills[0].updated='2026-02-01T00:00:00Z';
    await observe('skill updated only','unchanged');
    config.skills[0].updated='2026-01-01T00:00:00Z';
  }
  (gpt?project:config.projects[0]).instructions='ProjectBeta';
  assert((await observe('instruction only','saved')).includes('ProjectBeta'));
  (gpt?project:config.projects[0]).instructions='ProjectAlpha';
  assert((await observe('restore instruction','saved')).includes('ProjectAlpha'));
}
(async()=>{console.log('provider,case,state,sections,history');for(const p of ['chatgpt','claude'])await check(p);})()
  .catch(e=>{console.error(e);process.exitCode=1;});
