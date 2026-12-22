'use strict';
const {assert,F,access,newDir,runtime,fixtures,entry,list}=require('./fsa-v3-fixture');
const D=require('../lib/configuration-document');
require('../providers/claude/configuration-profile');
require('../lib/working-vault');
const W=global.CAEWorkingVault;
(async()=>{
 for(const provider of ['chatgpt','claude']){
  const id=fixtures.captureArchive(provider,{browserScope:true}).artifact.identity,ac=access(provider,newDir()),out=newDir(),check=async()=>{};
  await F.initialize(ac,id);
  const port=await runtime().bind(id,ac);
  const model=(value,captured)=>provider==='claude'?global.CAEConfigurationProfiles.claude.configModel({account:[],projects:[],personalization:{conversation_preferences:value}},id.workspaceId,{saved:true,captured}):
   {accountDoc:D.doc('Account',id.workspaceId,captured,[D.section('Settings',[D.field('Instructions',value,{verbatim:true})])])};
  const save=(text,at)=>W.saveConfig(port,id,model(text,at),check);
  const first=await save('alpha','2026-01-01');assert.equal(first.state,'saved');
  assert.equal((await save('alpha','2026-01-02')).state,'unchanged');
  const second=await save('beta <script>','2026-01-03');assert.notEqual(first.revision,second.revision);
  const history=await (await F.opened(id,ac)).recentGenerations({...id,kind:'cae.configuration',artifactId:'saved-workspace'});
  assert.deepEqual(history.recent.map(x=>x.generation),[2,1]);
  await assert.rejects(W.collection(port,id,ac,out,check),/No verified conversations/);
  const build=()=>W.collection(port,id,ac,out,check,true);
  assert.equal((await build()).configuration,1);
  assert.equal((await build()).written,0);
  const html=(await list(out)).find(n=>n.startsWith('configuration-')&&n.endsWith('.html'));
  const content=F.decode((await entry(out,[html])).data);
  assert(content.includes('beta')&&!content.includes('<script>')&&!content.includes('alpha'));
 }
 console.log('PASS scoped configuration, semantic no-op, explicit readable opt-in');
})().catch(e=>{console.error(e);process.exitCode=1;});
for(const surface of ['popup','panel','options']){
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'..',surface+'.html'),'utf8');
 for(const profile of ['providers/chatgpt/job-profile.js','providers/claude/job-profile.js','providers/claude/configuration-profile.js']){
  assert(html.includes(profile)&&html.indexOf(profile)<html.indexOf('panel.js'),surface+' missing '+profile);
 }
}
