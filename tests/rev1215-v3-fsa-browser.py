"""Native OPFS handles / common writer / typed V3 port in Chromium.
No provider sessions, native picker, user Vault, or production enablement.
Cold copy is verified separately with the independent Node filesystem reader.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64, json, os, subprocess, tempfile, threading

root=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass

# Feed actual normalized provider observations, not illustrative CSD.
generator="""
const {capture}=require('./tests/readable-vault-fixtures');
const result={};
for(const provider of ['chatgpt','claude'])result[provider]=capture(provider,undefined,false,{browserScope:true});
console.log(JSON.stringify(result));
"""
fixtures=json.loads(subprocess.check_output(['node','-e',generator],cwd=root,text=True))
archive_fixtures=json.loads(subprocess.check_output(['node','-e',"const {captureArchive}=require('./tests/readable-vault-fixtures');console.log(JSON.stringify(Object.fromEntries(['chatgpt','claude'].map(p=>[p,captureArchive(p,{browserScope:true})]))));"],cwd=root,text=True))
batch_second=json.loads(subprocess.check_output(['node','-e',"const {captureArchive}=require('./tests/readable-vault-fixtures');console.log(JSON.stringify(Object.fromEntries(['chatgpt','claude'].map(p=>[p,captureArchive(p,{browserScope:true,cid:crypto.randomUUID()})]))));"],cwd=root,text=True))
modules=[
 'contracts/resources.js','contracts/vault-layout.js','providers/chatgpt/storage-profile.js',
 'providers/claude/storage-profile.js','lib/hash.js','lib/paths.js','lib/writer-coordinator.js','lib/vault.js',
 'lib/export-selection.js','lib/csd-markup.js','lib/structured-document.js','lib/csd-core.js','lib/csd-preview.js',
 'contracts/artifact-observation.js','lib/conversation-observation.js','lib/csd-artifact.js',
 'lib/archive-job-runtime.js','lib/archive-storage-port.js','lib/markdown-primitives.js','providers/chatgpt/markdown-profile.js','lib/markdown.js',
 'lib/manual-store.js','lib/readable-vault.js','lib/vault-v3-fsa.js','lib/readable-vault-fsa.js','lib/vault-v3-runtime.js','lib/working-vault.js'
]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
 with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CAE_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    ctx=browser.new_context()
    def page():
      pg=ctx.new_page()
      pg.route('**/cae-v3-fsa-fixture',lambda r:r.fulfill(status=200,content_type='text/html',body='<!doctype html><title>V3 fixture</title>'))
      pg.goto(f'http://127.0.0.1:{server.server_port}/cae-v3-fsa-fixture')
      pg.evaluate("""()=>{window.chrome={storage:{local:{get:async k=>({[k]:JSON.parse(localStorage.getItem(k)||'null')}),set:async o=>{for(const[k,v] of Object.entries(o))localStorage.setItem(k,JSON.stringify(v));}}},runtime:{getManifest:()=>({version:'0.2.2.72'})}};}""")
      for m in modules: pg.add_script_tag(content=(root/m).read_text())
      pg.evaluate("""async fixtures=>{
        window.fixtures=fixtures;window.topDir=await navigator.storage.getDirectory();
        window.canonical=await topDir.getDirectoryHandle('canonical',{create:true});window.readable=await topDir.getDirectoryHandle('readable',{create:true});
        window.html=await topDir.getDirectoryHandle('html',{create:true});window.runtime=CAEVaultV3Runtime.create();
        window.claudeRoot=await topDir.getDirectoryHandle('canonical-claude',{create:true});
        window.access=(provider,dir=provider==='claude'?claudeRoot:canonical)=>({development:true,dir,writer:provider==='chatgpt'?ChatArchiveVault:CAEProviderStorageProfiles.claude.writer(),check:async()=>{}});
        window.target=dir=>({dir,check:async()=>{}});window.assert=(p,m)=>{if(!p)throw Error(m||'Assertion failed');};
        window.overwrite=async(h,parts,text)=>{for(const n of parts.slice(0,-1))h=await h.getDirectoryHandle(n);const f=await h.getFileHandle(parts.at(-1)),w=await f.createWritable({mode:'exclusive'});await w.write(text);await w.close();};
        window.list=async(h,prefix='')=>{const result=[];for await(const [n,e] of h.entries()){const path=prefix+n;if(e.kind==='directory')result.push(...await list(e,path+'/'));else result.push(path);}return result;};
      }""",fixtures)
      return pg
    a=page()
    print('Chromium OPFS permissions:',a.evaluate("""async()=>[typeof canonical.queryPermission,await canonical.queryPermission({mode:'readwrite'})]"""))
    a.evaluate("""async()=>{
      const g=fixtures.chatgpt.artifact.identity,old=await topDir.getDirectoryHandle('legacy',{create:true});await old.getDirectoryHandle('.cae',{create:true});
      let rejected=false;try{await CAEVaultV3FSA.initialize(access('chatgpt',old),g);}catch(e){rejected=true;}
      assert(rejected,'nonempty init refused');assert((await list(old)).length===0);
      rejected=false;try{await runtime.bind(g,access('chatgpt',old));}catch(e){rejected=true;}assert(rejected,'unknown root refused');
      await CAEVaultV3FSA.initialize(access('chatgpt'),g);
      await CAEVaultV3FSA.initialize(access('claude'),fixtures.claude.artifact.identity);
      let mismatch=false;try{await runtime.bind(fixtures.claude.artifact.identity,access('claude',canonical));}catch(e){mismatch=e.code==='V3_OWNER_MISMATCH';}assert(mismatch);
      for(const [provider,record] of Object.entries(fixtures)){
        const id=record.artifact.identity,ac=access(provider),port=await runtime.bind(id,ac);
        const first=await port.publish(record);assert(first.status==='saved','first publish');assert((await port.publish(record)).status==='skipped');
        assert((await port.read(id)).revision===first.revision);
        let foreign=false;try{await port.read({...id,namespace:'share'});}catch(e){foreign=true;}assert(foreign);
        const result=await runtime.reconcileReadable(id,ac,target(readable),'md',{title:'Fixture'});assert(result.state==='verified',JSON.stringify(result));
        const md=await CAEReadableVaultFSA.bind(port,id,ac,target(readable),'md',{title:'Changed title'});
        assert(md.parts.at(-1).startsWith('Fixture'),'placement must not change');
        const before=await md.read();assert(before.includes('Answer A')&&!before.includes('PRIVATE SIBLING'));
        await overwrite(readable,md.parts,before.replace('Answer A','Local browser edit'));
        let forbidden=false;try{await CAEReadableVaultFSA.bind(port,id,ac,target(ac.dir),'md',{});}catch(e){forbidden=true;}assert(forbidden);
        const edit=await runtime.reconcileReadable(id,ac,target(readable),'md',{title:'Different'});assert(edit.state==='verified'&&edit.imported===1,JSON.stringify(edit));
        const after=await port.read(id);assert(after.record.artifact.revision.semanticSha256===record.artifact.revision.semanticSha256);
        assert((await port.read(id,first.revision)).record.integrity.recordSha256===record.integrity.recordSha256);
        const ht=await runtime.reconcileReadable(id,ac,target(html),'html',{title:'Fixture'});assert(ht.state==='verified');
        const out=await CAEReadableVaultFSA.bind(port,id,ac,target(html),'html',{});assert((await out.read()).includes('Local browser edit'));
        await overwrite(html,out.parts,'bad HTML');assert((await runtime.reconcileReadable(id,ac,target(html),'html',{})).state==='verified');
        assert((await out.read()).includes('Local browser edit'));assert((await port.read(id)).revision===after.revision);
        const files=JSON.stringify((await list(ac.dir)).sort()),review=await runtime.reviewRetention(id,ac,'mirror');
        assert(review.state==='review_only'&&review.jobPinEvidence==='local_checkpoint_readback',JSON.stringify(review.gaps));
        assert(review.entries.some(x=>x.revision===first.revision&&x.reasons.includes('local_exact_base')));
        assert(review.entries.some(x=>x.identity.kind===CAEReadableVault.SNAPSHOT&&x.reasons.includes('active_projection_base')));
        assert(review.counts.candidates===0&&review.deletionAuthorized===false);
        assert(JSON.stringify((await list(ac.dir)).sort())===files);
        const generation=await port.generationInventory({maxGenerations:1});
        assert(generation.state==='building'&&generation.progress.generations===1&&generation.deletionAuthorized===false);
        let denied=false;try{await port.generationInventoryPage(generation.run,0);}catch(e){denied=e.code==='V3_INDEX_CHANGED';}assert(denied);
        localStorage.setItem('generation-run-'+provider,generation.run);

      }
      assert((await list(readable)).length===2&&(await list(readable)).every(p=>p.endsWith('.md')));
      assert((await list(html)).length===2&&(await list(html)).every(p=>p.endsWith('.html')));
    }""")
    # Fresh context and independently restored handles. The actual common
    # maintenance barrier must prevent competing V2/typed writer admissions.
    b=page()
    a.evaluate("""async()=>{window.unlock=await ChatArchiveVault.acquireLock(true,{rootHandle:canonical,maintenance:true});assert(unlock);window.release=await ChatArchiveVault.acquireMaintenanceGuard(canonical,unlock,{workspaceId:fixtures.chatgpt.artifact.identity.workspaceId});}""")
    try:
      b.evaluate("""async()=>{const id=fixtures.chatgpt.artifact.identity,port=await runtime.bind(id,access('chatgpt'));const before=await port.read(id),candidate=CAECSDArtifact.editTitle(before.record,'Competing write',()=>true);assert((await port.publish(candidate,{expectedRevision:before.revision})).code==='VAULT_BUSY');}""")
    finally: a.evaluate("""async()=>{await release();await unlock();}""")
    # Resume generation evidence in a fresh page. Re-read the exact
    # local base and projection snapshot, not just the derived page.
    b.evaluate("""async()=>{
      for(const [provider,record] of Object.entries(fixtures)){
        const id=record.artifact.identity,p=await runtime.bind(id,access(provider));
        let state,steps=0;do{state=await p.generationInventory({maxGenerations:2});assert(++steps<100);}while(['building','verifying'].includes(state.state));
        // A different provider's insertion can change the physical root
        // inventory during the first run. It must be detected on completion.
        if(state.state==='stale'){
          state=await p.generationInventory({restart:true,maxGenerations:2});
          while(['building','verifying'].includes(state.state)){state=await p.generationInventory({maxGenerations:2});assert(++steps<100);}
        }else assert(state.run===localStorage.getItem('generation-run-'+provider));
        assert(state.state==='complete'&&state.progress.verified===state.progress.generations,JSON.stringify(state));
        let local=false,snapshot=false;
        for(let i=0;i<state.progress.pages;i++){
          const page=await p.generationInventoryPage(state.run,i);
          for(const [j,row] of page.rows.entries())for(const [k,ref] of row.summary.references.entries()){
            if(ref.reason==='local_exact_base'||ref.identity.kind===CAEReadableVault.SNAPSHOT){
              const verified=await p.verifyGenerationReference(state.run,i,j,k);assert(verified.state==='verified',JSON.stringify(verified));
              if(ref.reason==='local_exact_base')local=true;if(ref.identity.kind===CAEReadableVault.SNAPSHOT)snapshot=true;
            }
          }
        }
        assert(local&&snapshot);
        const roster=[crypto.randomUUID(),crypto.randomUUID()],offers=[];
        for(const owner of roster)offers.push(await runtime.offerPins(id,access(provider),state.run,roster,owner));
        const review=await runtime.reviewPeers(id,access(provider),state.run,'readable_ro',roster,offers);
        assert(review.references===state.progress.references&&review.targets>0&&!review.deletionAuthorized);
      }
    }""")
    # Same commands as Developer Tools, with real FSA, file and IDB handles.
    a.evaluate("""async archives=>{
      const S=ChatArchiveManualStore,W=CAEWorkingVault,key='cae.tools.developerMode.v1';
      for(const [provider,record] of Object.entries(archives)){
        const id=record.artifact.identity,dir=await topDir.getDirectoryHandle('tools-'+provider,{create:true});
        const handle=crypto.randomUUID(),file=crypto.randomUUID(),writer=access(provider,dir).writer;
        const o={provider,account:id.workspaceId,tabId:1,handle};
        window.CAEProviderJobProfiles={[provider]:{writer:()=>writer,storage:()=>writer.storage,wire:{}}};
        window.ChatArchiveJobTransport={forProvider:()=>({verifyTab:async()=>({scope:{currentId:id.artifactId},rpc:{close(){}}}),readBound:async()=>({result:record.artifact})})};
        window.ChatArchiveManualJobs={submitTyped:async (job,h)=>{
          assert(await h.isSameEntry(dir)&&job.identity.workspaceId===id.workspaceId&&job.selection.leaf===record.artifact.content.data.active);
          return {status:'queued',id:job.requestId};
        }};
        const run=(action,x={})=>W.run({...o,action,...x});
        await S.bind(handle,dir);
        await chrome.storage.local.set({[key]:false});
        // .84 allows ordinary v3 creation and capture in the shared panel.
        // Administrative recovery, local revision handling and legacy access stay gated.
        for(const action of ['restore','previewRebuild','resetPass','readable']){
          await run(action).then(()=>assert(false,'Ungated '+action),e=>assert(e.message.includes('Developer mode')));
        }
        o.rootId=(await run('initialize')).rootId;
        assert((await run('open')).rootId===o.rootId);
        assert((await run('save')).state==='queued');
        const port=await runtime.bind(id,access(provider,dir)),base=await port.publish(record);
        const snap=await run('inspect');assert(snap.state==='verified'&&snap.revision===base.revision);
        await chrome.storage.local.set({[key]:true});
        const dest=await topDir.getDirectoryHandle('view-'+provider,{create:true});
        await S.bind(file,dest);
        for(const format of ['md','html']){
          const args={format,file,revision:snap.revision,chatId:id.artifactId};
          const rendered=await run('readable',args);
          assert(rendered.state==='verified',JSON.stringify(rendered));
          const view=await CAEReadableVaultFSA.bind(port,id,access(provider,dir),target(dest),format,{});
          const edited=(await view.read())+' local edit';
          await overwrite(dest,view.parts,edited);
          assert((await run('readable',args)).state==='local_review');
          assert(await view.read()===edited);
        }
        const local=await topDir.getFileHandle('sample.txt',{create:true});await overwrite(topDir,['sample.txt'],'test');
        await S.bind(file,local);
        const params={...snap.items[0],chatId:id.artifactId,revision:snap.revision,file};
        assert((await run('append',params)).state==='saved');
        assert((await run('append',params)).state==='skipped');
        await S.bind(file,await topDir.getDirectoryHandle('collection-'+provider,{create:true}));
        const collection=await run('collection',{file});
        assert(collection.placements===1&&collection.written===4,JSON.stringify(collection));
        assert((await run('collection',{file})).skipped===4);
        const folder=await topDir.getDirectoryHandle('collection-'+provider);
        const readIndex=async()=>await (await (await folder.getFileHandle('main.html')).getFile()).text();
        const initialIndex=await readIndex(),edit=initialIndex.replace('Current saved paths','Xurrent saved paths');
        assert(initialIndex!==edit);
        await overwrite(folder,['main.html'],edit);
        await run('collection',{file}).then(()=>assert(false),e=>assert(e.message.includes('Edited or unrelated')));
        assert(await readIndex()===edit);
        await overwrite(folder,['main.html'],initialIndex);
        let inv=await run('inventory');
        for(let page=0;page<10&&['building','verifying'].includes(inv.state);page++)inv=await run('inventory');
        assert(inv.state==='complete',JSON.stringify(inv));
        assert((await run('review')).deletionAuthorized===false);
        const name=snap.revision+'.csd.json',parts=['.cae','records',CAEArtifactObservation.digest(id),'payloads',name];
        await topDir.getFileHandle(name,{create:true});await overwrite(topDir,[name],CAECSDArtifact.serialize(record));
        await S.bind(file,await topDir.getFileHandle(name));
        await overwrite(dir,parts,'suspect');
        await run('restore',{file}).then(()=>assert(false),e=>assert(e.message.includes('Confirm the selected generation')));
        assert((await run('restore',{file,confirmed:true})).status==='recovered');
        assert((await run('inspect')).revision===snap.revision);
        await S.clearPayload(handle);await S.clearPayload(file);
      }
      delete window.ChatArchiveManualJobs;delete window.ChatArchiveJobTransport;delete window.CAEProviderJobProfiles;
    }""",archive_fixtures)
    print('PASS Working Vault Tools commands, OPFS late placement and exact repair on both providers',flush=True)
    # C1 uses the same typed slot for the next chat only after verified acknowledgement.
    a.evaluate("""async ([first,second])=>{
      const S=ChatArchiveManualStore;
      for(const provider of ['chatgpt','claude']){
        const records=[first[provider],second[provider]],ids=records.map(r=>r.artifact.identity);
        const key=crypto.randomUUID(),dir=await topDir.getDirectoryHandle(key,{create:true}),ac=access(provider,dir);
        const marker=await CAEVaultV3FSA.initialize(ac,ids[0]);
        const batch=await runtime.pinBatch(key,ids,{...ac,rootId:marker.root_id});
        await S.acceptTyped({schema:'cae.manual-job.v1',id:key,provider,account:ids[0].workspaceId,destination:'vault',
          dialogue_backend:'vault-v3-fsa',mode:'all',items:ids.map(i=>({id:i.artifactId})),total_chats:2,
          typed_batch:batch,typed_receipts:[],typed_intent:batch.intents[0],typed_pending:null,
          status:'queued',counts:{saved:0,skipped:0},chat_index:0,staged_bytes:0},dir);
        for(let i=0;i<2;i++){
          await CAEVaultV3Runtime.create().executeStoredDialogue(key,ac.writer,async()=>records[i].artifact);
          const row=await S.get(key);
          assert(row.chat_index===i+1&&row.typed_receipts.length===i+1&&row.status===(i?'completed':'queued'));
          assert(row.typed_receipts[i].originals.verified===0&&row.typed_receipts[i].originals.missing===0);
          assert(await S.loadTyped(key)===null);
          const reopened=await runtime.bind(ids[i],ac);
          assert((await reopened.read(ids[i])).revision===row.typed_receipts[i].receipt.revision);
        }
        await S.clearPayload(key);
      }
    }""",[archive_fixtures,batch_second])
    print('PASS C1 native IDB, two ordered paths, both providers and independent OPFS readback',flush=True)
    # Actual native IDB and OPFS. Kill the page after persisting the first
    # original and require a new page to recover without a second request.
    upload=json.loads(subprocess.check_output(['node','-e',"""const {captureArchive}=require('./tests/readable-vault-fixtures');
    console.log(JSON.stringify(captureArchive('chatgpt',{browserScope:true,upload:{id:'file-123456789012345678901234',name:'sample.csv',size:3,mime_type:'text/csv'}})));"""],cwd=root,text=True))
    def original_page():
        pg=page()
        for script in ['contracts/provider.js','lib/sync-policy.js']:
            pg.add_script_tag(content=(root/script).read_text())
        pg.evaluate("""async record=>{
          const id=record.artifact.identity;
          window.testUpload={id,record,dir:await topDir.getDirectoryHandle('g88',{create:true})};
          chrome.storage.session={get:async()=>({})};
          chrome.storage.local.get=async k=>localStorage.getItem(k)===null?{}:{[k]:JSON.parse(localStorage.getItem(k))};
        }""",upload)
        return pg
    g=original_page()
    g.evaluate("""async()=>{
      const S=ChatArchiveManualStore,W=CAEWorkingVault,{id,record,dir}=testUpload,provider='chatgpt',ac=access(provider,dir);
      const rootId=(await CAEVaultV3FSA.initialize(ac,id)).root_id;
      const port=await runtime.bind(id,ac);await port.publish(record);
      const handle=crypto.randomUUID();await S.bind(handle,dir);
      window.CAEProviderJobProfiles={chatgpt:{writer:()=>ac.writer,storage:()=>ac.writer.storage,wire:{}}};
      window.ChatArchiveJobTransport={forProvider:()=>({verifyTab:async()=>({scope:{currentId:id.artifactId},rpc:{close(){}}})})};
      window.ChatArchiveManualJobs={submitTyped:async job=>{
        const key='g88-original',batch=await runtime.pinBatch(key,[id],{...ac,rootId},job.uploads);
        await S.acceptTyped({schema:'cae.manual-job.v1',id:key,provider,account:id.workspaceId,destination:'vault',
          dialogue_backend:'vault-v3-fsa',mode:'all',items:[{id:id.artifactId}],total_chats:1,typed_batch:batch,
          typed_receipts:[],typed_intent:batch.intents[0],typed_pending:null,status:'queued',counts:{},chat_index:0,staged_bytes:0},dir);
        return {status:'queued',id:key,totalChats:1};
      }};
      const run=(action,x={})=>W.run({handle,provider,account:id.workspaceId,tabId:1,action,rootId,...x});
      const [choice]=(await run('reviewUploads')).groups;assert(choice.files.length===1);
      const {job}=await run('uploads',{current:true,review:[{chatId:id.artifactId,token:choice.token,keys:[choice.files[0].key]}]});
      const stage=S.stageOriginal;S.stageOriginal=async(...args)=>{await stage(...args);throw Error('stop after original');};
      const readOriginal=r=>({id:r.id,bytes:3,mime:r.mime,representation:'original',base64:'YWJj'});
      let stopped=false;
      try{await runtime.executeStoredDialogue(job,ac.writer,()=>assert(false),{readOriginal});}
      catch(e){if(e.message!=='stop after original')throw e;stopped=true;}
      assert(stopped&&(await S.entries(job)).length===2);
      await S.clearPayload(handle);
    }""")
    g.close()
    g=original_page()
    g.evaluate("""async()=>{
      const S=ChatArchiveManualStore,{id,dir}=testUpload,ac=access('chatgpt',dir),job='g88-original';
      const refuse=()=>{throw Error('unexpected network during original replay');};
      await runtime.executeStoredDialogue(job,ac.writer,refuse,{readOriginal:refuse});
      const row=await S.get(job),port=await runtime.bind(id,ac);
      assert(row.status==='completed'&&row.typed_ack.originals.verified===1);
      assert((await S.entries(job)).length===0);
      const [blob]=await port.enumerate('cae.storage.binary');
      assert((await port.read(blob.identity)).record.artifact.content.data.base64==='YWJj');
      await S.clearPayload(job);
    }""")
    g.close()
    print('PASS C1 original checkpoint replay after page close, native IDB and OPFS, no provider retry',flush=True)
    # Native IndexedDB structured-clones real directory handles. Stage and
    # receipt survive a fresh page; no provider read is permitted on replay.
    a.evaluate("""async()=>{
      for(const [provider,record] of Object.entries(fixtures)){
        const id=record.artifact.identity,jobId='typed-browser-'+provider,dir=await topDir.getDirectoryHandle(jobId,{create:true}),ac=access(provider,dir);
        await CAEVaultV3FSA.initialize(ac,id);
        const intent=await runtime.pinDialogue(jobId,id,{scope:'observed_graph',leaf:record.artifact.content.data.active},ac);
        const job={schema:'cae.manual-job.v1',id:jobId,provider,account:id.workspaceId,destination:'vault',dialogue_backend:'vault-v3-fsa',
          typed_intent:intent,typed_pending:null,status:'queued',counts:{saved:0,skipped:0},chat_index:0,staged_bytes:0};
        await ChatArchiveManualStore.acceptTyped(job,dir);
        const acceptedReview=await runtime.reviewRetention(id,ac,'mirror');
        assert(acceptedReview.state==='review_only'&&acceptedReview.counts.generations===0&&acceptedReview.jobPinEvidence==='local_checkpoint_readback');

        const failing=CAEVaultV3Runtime.create({fault:stage=>{if(stage==='after_receipt')throw Error('durable receipt interruption');}});
        let stopped=false;try{await failing.executeStoredDialogue(jobId,ac.writer,async()=>record.artifact);}catch(e){stopped=e.message==='durable receipt interruption';}
        assert(stopped);const pending=await ChatArchiveManualStore.get(jobId);assert(pending.typed_pending);
        assert((await ChatArchiveManualStore.loadTyped(jobId)).checksum===pending.typed_pending);
        const review=await runtime.reviewRetention(id,ac,'mirror');
        assert(review.state==='review_only'&&review.entries.some(x=>x.reasons.includes('accepted_job')),JSON.stringify(review.gaps));

      }
    }""")
    # Each monitor uses its own native IDB slot and physical OPFS handle.
    a.evaluate("""async fixtures=>{
      for(const [provider,record] of Object.entries(fixtures)){
        const id=record.artifact.identity,handle='poll-browser-'+provider,dir=await topDir.getDirectoryHandle(handle,{create:true}),ac=access(provider,dir);
        await CAEVaultV3FSA.initialize(ac,id);await ChatArchiveManualStore.bind(handle,dir);
        const empty=await (await runtime.bind(id,ac)).headIndex('cae.conversation');assert(empty.state==='ready'&&empty.rows.length===0);
        const item={id:id.artifactId,title:record.artifact.metadata.title,updated:record.artifact.revision.providerUpdated,created:record.artifact.metadata.created,projectId:'',archived:false,projectMembershipKnown:true};
        const o={provider,account:id.workspaceId,handle,dialogue_backend:'vault-v3-fsa',typed_binding:await runtime.pinMonitorBinding(id,ac),
          captureCheckpoint:{item,operationId:crypto.randomUUID(),accepted:false}};
        const key='monitor-browser-'+provider;
        localStorage.setItem(key,JSON.stringify(o));
        const accepted=async op=>{assert(op===o.captureCheckpoint.operationId);o.captureCheckpoint.accepted=true;localStorage.setItem(key,JSON.stringify(o));};
        const rt=CAEVaultV3Runtime.create({fault:where=>{if(where==='after_receipt')throw Error('monitor receipt interruption');}});
        let failed=false;try{await rt.executeMonitorCapture(o,dir,ac.writer,item,async()=>record.artifact,{accepted});}catch(e){failed=e.message==='monitor receipt interruption';}
        assert(failed,'native monitor receipt interruption');assert((await ChatArchiveManualStore.loadMonitorTyped(handle)).stage);
        const review=await runtime.reviewRetention(id,ac,'mirror');
        assert(review.state==='review_only'&&review.entries.some(x=>x.reasons.includes('accepted_job')),JSON.stringify(review.gaps));

      }
    }""",archive_fixtures)
    a.close()
    b.evaluate("""async()=>{
      for(const [provider,record] of Object.entries(fixtures)){
        const id=record.artifact.identity,jobId='typed-browser-'+provider,dir=await ChatArchiveManualStore.directory(jobId),ac=access(provider,dir);
        assert(dir&&await dir.isSameEntry(await topDir.getDirectoryHandle(jobId)),'persisted physical handle');
        const receipt=await runtime.executeStoredDialogue(jobId,ac.writer,async()=>{throw Error('unexpected provider reacquisition');});
        assert(receipt.status==='recovered','durable receipt replay');
        const completed=await ChatArchiveManualStore.get(jobId);assert(completed.status==='completed'&&completed.chat_index===1&&completed.typed_ack.receipt.revision===receipt.revision);
        assert(await ChatArchiveManualStore.loadTyped(jobId)===null,'stage released after durable acknowledgement');
        assert((await (await runtime.bind(id,ac)).read(id)).revision===receipt.revision);
      }
    }""")
    b.evaluate("""async fixtures=>{
      for(const [provider,record] of Object.entries(fixtures)){
        const key='monitor-browser-'+provider,o=JSON.parse(localStorage.getItem(key)),id=record.artifact.identity;
        const dir=await ChatArchiveManualStore.directory(o.handle),ac=access(provider,dir);
        assert(await dir.isSameEntry(await topDir.getDirectoryHandle(o.handle)));
        const replay=()=>runtime.drainMonitorCapture(o,dir,ac.writer,o.captureCheckpoint.item,()=>{});
        const result=await replay();assert(result.status==='recovered');
        assert((await replay()).monitorAck.checksum===result.monitorAck.checksum);
        assert((await runtime.monitorIndex(o,dir,ac.writer))[id.artifactId].typed_revision===result.revision);
        const recoveredIndex=await (await runtime.bind(id,ac)).headIndex('cae.conversation');
        assert(recoveredIndex.state==='ready'&&recoveredIndex.rows.length===1&&recoveredIndex.rows[0].revision===result.revision,'native index dirty receipt recovery');
        const direct=await (await runtime.bind(id,ac)).reconcileHeads('cae.conversation',[id]);
        assert(direct[0].state==='verified'&&direct[0].revision===result.revision,'native selected payload verification');
        const port=await runtime.bind(id,ac),frames=[];for await(const batch of port.scanHeads('cae.conversation',{batchSize:1}))frames.push(batch);
        assert(frames.length===2&&frames[0].evidence==='receipts_only'&&frames[0].rows[0].revision===result.revision&&frames[1].complete===true,'native scoped receipt stream');
        await ChatArchiveManualStore.releaseMonitorTyped(o.handle,result.monitorAck.operationId,result.monitorAck.checksum);
        assert(await ChatArchiveManualStore.loadMonitorTyped(o.handle)===null);
        let rejected=false;try{await replay();}catch(e){rejected=e.code==='STAGED_CHECKSUM';}assert(rejected,'missing stage must not refetch');
      }
    }""",archive_fixtures)
    b.evaluate("""async()=>{
      const id=fixtures.chatgpt.artifact.identity,ac=access('chatgpt'),port=await runtime.bind(id,ac);
      const before=await port.read(id),candidate=CAECSDArtifact.editTitle(before.record,'After staged interruption',()=>true);
      const failing=await CAEVaultV3Runtime.create({fault:stage=>{if(stage==='after_payload')throw Error('fixture interrupt');}}).bind(id,ac);
      let interrupted=false;try{await failing.publish(candidate,{expectedRevision:before.revision});}catch(e){interrupted=e.message==='fixture interrupt';}assert(interrupted);
      assert((await port.read(id)).revision===before.revision,'staged not committed');
      const different=CAECSDArtifact.editTitle(before.record,'Competing candidate',()=>true);
      assert((await port.publish(different,{expectedRevision:before.revision})).code==='UNRESOLVED_GENERATION');
      assert((await port.publish(candidate,{expectedRevision:before.revision})).status==='saved');
      const head=await port.read(id),next=CAECSDArtifact.editTitle(head.record,'After receipt interruption',()=>true);
      const fail2=await CAEVaultV3Runtime.create({fault:stage=>{if(stage==='after_receipt')throw Error('receipt interrupt');}}).bind(id,ac);
      interrupted=false;try{await fail2.publish(next,{expectedRevision:head.revision});}catch(e){interrupted=e.message==='receipt interrupt';}assert(interrupted);
      assert((await port.publish(next)).status==='skipped','exact retry must see committed receipt');
      const latest=await port.read(id),parts=['.cae','records',CAEArtifactObservation.digest(id),'payloads',latest.revision+'.csd.json'];
      let d=canonical;for(const n of parts.slice(0,-1))d=await d.getDirectoryHandle(n);
      const f=await d.getFileHandle(parts.at(-1)),exact=new Uint8Array(await (await f.getFile()).arrayBuffer());
      await overwrite(canonical,parts,new TextDecoder().decode(exact)+String.fromCharCode(10));assert((await port.read(id)).state==='corrupt');
      assert((await port.recoverExact(id,latest.revision,new TextEncoder().encode('bad copy'))).code==='RECOVERY_COPY_UNVERIFIED');
      assert((await port.recoverExact(id,latest.revision,exact)).status==='recovered');
      assert((await port.read(id)).revision===latest.revision);
      assert((await runtime.reconcileReadable(id,ac,target(readable),'md',{})).state==='verified');
    }""")
    # Separate development root for the typed dialogue job. Test durable
    # intent/stage persistence across pages using a fixture-only job store.
    b.evaluate("""async()=>{
      for(const [provider,record] of Object.entries(fixtures)){
        const dir=await topDir.getDirectoryHandle('typed-jobs-'+provider,{create:true});
        await CAEVaultV3FSA.initialize(access(provider,dir),record.artifact.identity);
        const ac=access(provider,dir),id=record.artifact.identity,selection={scope:'observed_graph',leaf:record.artifact.content.data.active};
        const intent=await runtime.pinDialogue('typed-'+provider,id,selection,ac),key='typed-job-'+provider;
        localStorage.setItem(key,JSON.stringify({intent,pending:null,stage:null,reads:0}));
        const io={pending:null,load:async()=>JSON.parse(localStorage.getItem(key)).stage,
          capture:async()=>{const row=JSON.parse(localStorage.getItem(key));row.reads++;localStorage.setItem(key,JSON.stringify(row));return record.artifact;},
          stage:async stage=>{const row=JSON.parse(localStorage.getItem(key));row.stage=stage;row.pending=stage.checksum;localStorage.setItem(key,JSON.stringify(row));},
          acknowledge:async()=>{throw Error('unexpected acknowledgement');},release:async()=>{throw Error('unexpected release');}};
        const faulty=CAEVaultV3Runtime.create({fault:where=>{if(where==='after_receipt')throw Error('typed receipt fault');}});
        let interrupted=false;try{await faulty.executeDialogue(intent,ac,io);}catch(e){interrupted=e.message==='typed receipt fault';}
        assert(interrupted,'typed durable receipt interruption');
        assert(JSON.parse(localStorage.getItem(key)).reads===1);
      }
    }""")
    c=page()
    c.evaluate("""async()=>{
      for(const provider of Object.keys(fixtures)){
        const dir=await topDir.getDirectoryHandle('typed-jobs-'+provider);
        const key='typed-job-'+provider,read=()=>JSON.parse(localStorage.getItem(key)),row=read(),ac=access(provider,dir);
        const result=await runtime.executeDialogue(row.intent,ac,{pending:row.pending,load:async()=>read().stage,
          capture:async()=>{throw Error('unexpected provider read');},stage:async()=>{throw Error('unexpected restage');},
          acknowledge:async(result,hash)=>{assert(result.status==='recovered'&&hash===read().pending);const now=read();now.receipt=result.dialogueReceipt;localStorage.setItem(key,JSON.stringify(now));},
          release:async hash=>{const now=read();assert(now.receipt&&hash===now.pending);now.pending=null;now.stage=null;localStorage.setItem(key,JSON.stringify(now));}});
        assert(result.status==='recovered'&&read().reads===1&&read().pending===null);
        const p=await runtime.bind(row.intent.identity,ac);assert((await p.read(row.intent.identity)).revision===result.revision);
      }
    }""")
    c.close()
    # Quiescent byte copy, same independent cold reader as Node FSA reference.
    for provider,record in fixtures.items():
      rows=b.evaluate("""async provider=>{const canonical=access(provider).dir;const result=[];for(const path of await list(canonical)){let d=canonical;const parts=path.split('/');for(const n of parts.slice(0,-1))d=await d.getDirectoryHandle(n);const f=await (await d.getFileHandle(parts.at(-1))).getFile(),bytes=new Uint8Array(await f.arrayBuffer());let binary='';for(const v of bytes)binary+=String.fromCharCode(v);result.push([path,btoa(binary)]);}return result;}""",provider)
      with tempfile.TemporaryDirectory() as tmp:
        for name,body in rows:
          dest=Path(tmp)/name;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(base64.b64decode(body))
        ident=record['artifact']['identity']
        rendered=subprocess.check_output(['node',str(root/'tools/vault-v3-reader.js'),'readable-md',tmp,json.dumps(ident)],text=True)
        assert 'Local browser edit' in rendered and 'PRIVATE SIBLING' not in rendered
    ctx.close();browser.close()
    print('PASS native Chromium OPFS: two-provider typed Storage Port, immutable generation, verified local CSD/MD/HTML, pinned placement, owner/share fence, common writer contention, staged/receipt retry, quiescent cold Node readback.')
finally: server.shutdown()

# Generate from the independent cold reader. No fixture HTML or remote URLs.
with tempfile.TemporaryDirectory() as tmp:
    html=Path(tmp)/'offline.html'
    subprocess.run(['node','tests/rev1215-vault-v3-files.test.js'],cwd=root,env={**os.environ,'CAE_A4_HTML':str(html)},check=True)
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get('CAE_CHROMIUM_PATH','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
        for width in (390,1240):
            page=browser.new_page(viewport={'width':width,'height':820},java_script_enabled=False,offline=True)
            requests=[]
            page.on('request',lambda req: requests.append(req.url))
            page.set_content(html.read_text(encoding='utf8'))
            assert not requests and page.locator('script,iframe,object,img,link').count()==0
            assert page.locator('main').is_visible()
            assert page.evaluate('document.documentElement.scrollWidth')<=width
            assert '157455 bytes' in page.locator('main').inner_text()
            page.close()
        browser.close()
    print('PASS cold composite report, 390 and 1240 px, scripts off, no requests')
