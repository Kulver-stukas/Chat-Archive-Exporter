/* Compatibility controller for the legacy ChatGPT metadata work graph.
 * Orchestration lives outside provider adapters; existing scheduling and lifecycle
 * policy are retained. Common sync owns durable queues, retry, and Vault commits. */
(function(root){
  'use strict';
  const has=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
  function isNewProject(c,p,known,P){return P.eligible(c,known.some(x=>x.id===p.gizmo.id),p.gizmo.created_at);}
  function pageNext(c,task,cursor,P){
    if(!cursor)return;
    if(task.page>=299||(task.seen||[]).includes(cursor))throw new Error('Background pagination did not terminate; partial inventory was not used for removals.');
    P.enqueue(c,{...task,id:task.life?'life:'+task.life+':'+task.bucket+':'+cursor:task.kind+':'+(task.projectId||'')+':'+cursor,cursor,page:(task.page||0)+1,seen:[...(task.seen||[]),cursor]});
  }
  const LIFE_LIMIT=18000;
  function lifeTask(run,bucket,kind,fields={}){
    const page=fields.cursor||fields.offset||'0';
    return {kind,life:run.id,bucket,...fields,id:'life:'+run.id+':'+bucket+':'+page};
  }
  function lifeEvent(c,status,now=Date.now()){
    const r=c.life_run;
    const row={at:new Date(now).toISOString(),status,scan:r?.id||null,
      tracked:r?.tracked.length||0,pages:r?.pages||0,buckets:r?Object.keys(r.buckets).length:0,
      completed_buckets:r?Object.values(r.buckets).filter(b=>b.done).length:0,
      missing:Object.keys(c.life_missing||{}).length,reasons:(r?.invalid_reasons||[]).slice(0,12)};
    c.life_history=[...(c.life_history||[]),row].slice(-40);c.life_status=row;
    if(status==='complete')c.last_complete_chat_scan=row.at;
  }
  function abortLife(c,status,reason){
    if(!c.life_run)return;
    if(reason)c.life_run.invalid_reasons=[...new Set([...(c.life_run.invalid_reasons||[]),reason])];
    lifeEvent(c,status);const id=c.life_run.id;c.life_run=null;
    c.queue=c.queue.filter(t=>t.life!==id);
  }
  function startLife(c,ledger,now,P){
    const tracked=Object.keys(ledger.chats||{});
    if((!tracked.length&&!(c.scope==='workspace'&&c.enrollment==='all'))||tracked.length>LIFE_LIMIT)return false;
    const run={id:String(now)+'-'+((c.life_sequence||0)+1),tracked,buckets:{projects:{ids:[],done:false},main:{ids:[],done:false},archived:{ids:[],done:false}},projects:[],seen:{},n:0,invalid:false};
    c.life_sequence=(c.life_sequence||0)+1;c.life_run=run;lifeEvent(c,'started',now);
    P.enqueue(c,lifeTask(run,'projects','life_projects',{cursor:'',page:0,seen:[]}));
    P.enqueue(c,lifeTask(run,'main','chats',{offset:0,archived:false}));
    P.enqueue(c,lifeTask(run,'archived','chats',{offset:0,archived:true}));
    return true;
  }
  function lifePage(c,task,result,ids,done,offline){
    const r=c.life_run,b=r?.buckets[task.bucket];
    if(!task.life||r?.id!==task.life||!b)return null;
    const invalidate=reason=>{r.invalid=true;r.invalid_reasons=[...new Set([...(r.invalid_reasons||[]),reason])];};
    if(offline)invalidate('offline');if(result.inventory_valid!==true)invalidate('provider_page_incomplete');
    if(b.done||ids.some(x=>typeof x!=='string'||!x||x==='__proto__'||x==='constructor'||x==='prototype'))invalidate('invalid_page_identity');
    const old=new Set(b.ids);
    if(ids.some(x=>old.has(x))||new Set(ids).size!==ids.length)invalidate('repeated_identity');
    if(task.kind==='chats'&&result.total!=null){if(b.total!=null&&b.total!==result.total)invalidate('provider_total_changed');b.total=result.total;}
    r.pages=(r.pages||0)+1;r.n+=ids.length;
    if(r.n>LIFE_LIMIT)invalidate('inventory_limit');
    if(!r.invalid)b.ids.push(...ids);
    if(done){b.done=true;if(b.total!=null&&b.ids.length!==b.total)invalidate('provider_total_mismatch');}
    return r;
  }
  function seenLife(c,task,item){
    if(c.life_missing)delete c.life_missing[item.id];
    if(c.life_available)delete c.life_available[item.id];
    const r=c.life_run;if(r&&!r.invalid&&r.tracked.includes(item.id))r.seen[item.id]=true;
  }
  function finishLife(c,ledger,P){
    const r=c.life_run;
    if(!r||Object.values(r.buckets).some(x=>!x.done))return;
    if(r.invalid){lifeEvent(c,'partial');c.life_run=null;return;}
    const projects=new Set(r.projects),old=c.life_missing||{},next={};
    for(const id of r.tracked){
      const rec=ledger.chats[id];
      if(!rec||Object.hasOwn(r.seen,id)||rec.deleted_observed_at||rec.local_restore_at||rec.path?.startsWith(c.prefix+'/Deleted/'))continue;
      // Loss of the former Project's access is not evidence of deletion.
      if(rec.project_id&&!projects.has(rec.project_id))continue;
      const prior=Object.hasOwn(old,id)?old[id]:null;
      const count=prior?.path===rec.path&&prior.sha256===rec.sha256?Math.min(3,prior.count+1):1;
      next[id]={path:rec.path,sha256:rec.sha256,count,complete_at:Date.now(),first:count===1?new Date().toISOString():prior.first,scan:r.id};
      P.enqueue(c,{id:'life-check:'+id,kind:'life_check',conversationId:id,scan:r.id});
    }
    c.life_missing=next;lifeEvent(c,'complete');c.life_run=null;
  }
  function schedule(c,ledger,known,writable,now,P){
    const I=P.INTERVALS;
    // Configuration inventory is a rare, opt-in background metadata snapshot.
    // Nothing is requested without an explicit enabled sync binding and Vault
    // permission. Each stage is a durable single API request.
    if(writable&&now>=(c.next_config_scan||0)&&
       !c.queue.some(t=>t.kind?.startsWith('config_'))){
      c.config_run={started_at:new Date().toISOString(),identity:null,gpts:null,
        plugin_pages:{},plugin_items:{GLOBAL:[],WORKSPACE:[]},schedule_pages:{},
        schedule_items:{scheduled:[],paused:[],finished:[]},warnings:[]};
      P.enqueue(c,{id:'config:identity',kind:'config_identity',notBefore:0});
      c.next_config_scan=now+I.configMs;
    }
    if(now>=c.next_project_scan&&!c.queue.some(x=>['projects','connectors'].includes(x.kind))){
      // Keep project discovery on its existing cadence, including chat discovery.
      const checkSources=!c.sources||!c.last_source_scan||!c.next_project_scan||now-c.last_source_scan>=(c.source_interval_ms||I.projectsMs);
      P.enqueue(c,{id:'projects:first',kind:'projects',cursor:'',page:0,seen:[],notBefore:0,checkSources});
      if(checkSources&&c.sources)c.last_source_scan=now;
      c.next_project_scan=now+I.projectsMs;
    }
    if(c.life_run&&!c.queue.some(t=>t.life===c.life_run.id))abortLife(c,'interrupted');
    const foreground=writable&&c.foreground_at>0&&now-c.foreground_at<(I.foregroundFreshMs||0);
    if(foreground&&now-(c.foreground_probe_at||0)>=(I.foregroundMs||30000)&&!c.queue.some(t=>t.kind==='foreground_probe')){
      c.foreground_probe_at=now;
      P.enqueue(c,{id:'foreground:main',kind:'foreground_probe',bucket:'main'});
      P.enqueue(c,{id:'foreground:archived',kind:'foreground_probe',bucket:'archived'});
      if(ChatArchivePaths.isProject(c.foreground_project))P.enqueue(c,{id:'foreground:project:'+c.foreground_project,kind:'foreground_probe',bucket:c.foreground_project,projectId:c.foreground_project});
    }
    // Coalesce structural changes and changed API heads. A probe never itself
    // supplies absence evidence. Do not abort an in-flight inventory.
    if(foreground&&c.foreground_dirty&&!c.life_run&&now-(c.foreground_scan_at||0)>=(I.eventScanMinMs||60000)){
      c.next_chat_scan=Math.min(c.next_chat_scan||0,now);c.foreground_dirty=false;c.foreground_scan_at=now;
    }
    if(now>=(c.next_chat_scan||0)){
      if(!c.queue.some(x=>x.kind==='chats'||x.kind==='project_chats'||x.kind==='life_projects'||x.kind==='life_check')){
        if(writable&&startLife(c,ledger,now,P)){c.next_chat_scan=now+I.chatsMs;return;}
        if(c.scope!=='workspace')return;
        const discovered=c.enrollment!=='tracked'?(c.catalog||[]):[];
        const projects=new Map([...discovered,...known].map(p=>[p.id,p]));
        for(const r of Object.values(ledger.chats))if(ChatArchivePaths.isProject(r.project_id)&&!projects.has(r.project_id))
          projects.set(r.project_id,{id:r.project_id,name:''});
        // One list-page request per task. No conversation bodies are fetched
        // for historical untracked objects discovered during this enumeration.
        for(const p of projects.values())if(ChatArchivePaths.isProject(p.id))
          P.enqueue(c,{id:'project-chats:'+p.id+':0',kind:'project_chats',projectId:p.id,projectName:p.name,cursor:'0',page:0,seen:[]});
        P.enqueue(c,{id:'chats:main:0',kind:'chats',offset:0,archived:false});
        P.enqueue(c,{id:'chats:archived:0',kind:'chats',offset:0,archived:true});
        c.next_chat_scan=now+I.chatsMs;
      }
    }
  }
  function enrich(c,item,ledger,P){
    const old=ledger.chats[item.id],queued=c.queue.find(t=>t.id==='chat:'+item.id)?.item;
    if(item.gptId&&!item.gptName){
      const g=(c.catalog_gpts||[]).find(x=>x.id===item.gptId);
      if(g?.name)item={...item,gptName:g.name};
    }
    if(!item.projectId&&item.containerObserved!==true){
      const oldId=queued?.projectId||old?.project_id||'';
      if(ChatArchivePaths.isProject(oldId))item={...item,projectId:oldId,project:queued?.project||''};
      else if(!item.gptId&&ChatArchivePaths.isGPT(oldId))item={...item,gptId:oldId};
      if(!item.gptId&&ChatArchivePaths.isGPT(old?.gpt_id))item={...item,gptId:old.gpt_id,gptName:old.gpt_name||''};
    }
    if(queued&&P.timestamp(queued.updated)>P.timestamp(item.updated))item={...item,updated:queued.updated};
    return item;
  }
  function chatProjection(c,item,chat,ledger,known){
        const rawProjectId=ChatArchivePaths.canonical(
          item.containerObserved===true?item.projectId:(chat.projectId||item.projectId||''));
        const projectId=ChatArchivePaths.isProject(rawProjectId)?rawProjectId:'';
        const project=projectId?(item.project||chat.projectName||known.find(x=>x.id===projectId)?.name||c.catalog.find(x=>x.id===projectId)?.name||''):'';
        const prior=ledger.chats[item.id];
        const gptId=ChatArchivePaths.gptId(item.gptId||chat.gptId||prior?.gpt_id||'');
        const gptName=item.gptName||chat.gptName||
          (c.catalog_gpts||[]).find(x=>x.id===gptId)?.name||prior?.gpt_name||'';
        const output={...item,title:chat.title,projectId,project,gptId,gptName,
          archived:chat.archiveObserved===true?chat.archived===true:Boolean(item.archived)};
    return {output,projectId,project,gptId,gptName};
  }
  async function process(c,task,{page,ledger,known,offline,P,readMetadata,writeMetadata,writeOverview=async()=>({status:'skipped'}),hasMetadata,projectResult,candidate,note,wake}){
    switch(task.kind){
      case 'config_identity':{
        const result=await page({kind:'config_identity'});
        if(result.account_id!==c.account_id)throw Error('Configuration identity mismatch.');
        c.config_run ||= {started_at:new Date().toISOString(),plugin_pages:{},plugin_items:{GLOBAL:[],WORKSPACE:[]},warnings:[]};
        c.config_run.identity=result;
        P.enqueue(c,{id:'config:gpts',kind:'config_gpts',notBefore:0});
        return 'Current workspace identity verified.';
      }
      case 'config_gpts':{
        const run=c.config_run;
        if(!run?.identity)throw Error('Configuration inventory has no verified identity.');
        try{run.gpts=await page({kind:'config_gpts',knownGpts:c.catalog_gpts||[]});
          if(Array.isArray(run.gpts.items)){
            const names=new Map(run.gpts.items.filter(x=>x.id&&x.name).map(x=>[x.id,x.name]));
            c.catalog_gpts=[...new Map([...(c.catalog_gpts||[]),
              ...run.gpts.items].filter(x=>x.id).map(x=>[x.id,{id:x.id,
                name:names.get(x.id)||x.name||''}])).values()].slice(-500);
          }
        }
        catch(e){if(['API_COOLDOWN','WORKSPACE_CHANGED','AUTH_REQUIRED'].includes(e.code)||[401,429,502,503,504].includes(e.httpStatus))throw e;
          run.gpts={status:'error',complete:false,items:null};run.warnings.push('GPT bootstrap inventory failed.');}
        P.enqueue(c,{id:'config:plugins:GLOBAL:first',kind:'config_plugins',scope:'GLOBAL',pageToken:'',page:0,seen:[],notBefore:0});
        return 'Current-scope GPT names checked.';
      }
      case 'config_plugins':{
        const run=c.config_run,scope=task.scope;
        if(!run?.identity||!['GLOBAL','WORKSPACE'].includes(scope))throw Error('Invalid configuration task scope.');
        const items=run.plugin_items[scope]||[];
        let res=null;
        try{res=await page({kind:'config_plugins',scope,pageToken:task.pageToken||''});}
        catch(e){if(['API_COOLDOWN','WORKSPACE_CHANGED','AUTH_REQUIRED'].includes(e.code)||[401,429,502,503,504].includes(e.httpStatus))throw e;
          run.warnings.push('Installed '+scope+' Plugins inventory failed.');}
        if(res){
          items.push(...res.items);run.plugin_items[scope]=items;
          const token=res.next_page_token;
          if(token&&!(task.seen||[]).includes(token)&&(task.page||0)<29){
            P.enqueue(c,{id:'config:plugins:'+scope+':'+token,kind:'config_plugins',scope,pageToken:token,
              page:(task.page||0)+1,seen:[...(task.seen||[]),token],notBefore:0});
            return 'Installed '+scope+' Plugins page recorded.';
          }
          if(token)run.warnings.push('Installed '+scope+' Plugins inventory pagination incomplete.');
          run.plugin_pages[scope]={status:token?'partial':'complete',complete:!token,
            pages:(task.page||0)+1,items};
        }else run.plugin_pages[scope]={status:'error',complete:false,pages:task.page||0,items};
        if(scope==='GLOBAL'&&run.identity.scope_type!=='personal')
          P.enqueue(c,{id:'config:plugins:WORKSPACE:first',kind:'config_plugins',scope:'WORKSPACE',
            pageToken:'',page:0,seen:[],notBefore:0});
        else P.enqueue(c,{id:'config:schedules:scheduled:first',kind:'config_schedules',
          bucket:'scheduled',cursor:'',page:0,seen:[],notBefore:0});
        return 'Installed '+scope+' Plugins inventory '+run.plugin_pages[scope].status+'.';
      }
      case 'config_schedules':{
        const run=c.config_run,bucket=task.bucket;
        if(!run?.identity||!['scheduled','paused','finished'].includes(bucket))
          throw Error('Unverified schedules inventory task.');
        run.schedule_items ||= {scheduled:[],paused:[],finished:[]};
        run.schedule_pages ||= {};
        const items=run.schedule_items[bucket]||[];
        let res=null;
        try{res=await page({kind:'config_schedules',bucket,cursor:task.cursor||''});}
        catch(e){if(['API_COOLDOWN','WORKSPACE_CHANGED','AUTH_REQUIRED'].includes(e.code)||
          [401,429,502,503,504].includes(e.httpStatus))throw e;
          run.warnings.push('Schedules '+bucket+' inventory unavailable: '+e.message);}
        if(res){
          items.push(...res.items);run.schedule_items[bucket]=items;
          const cursor=res.cursor;
          if(cursor&&!(task.seen||[]).includes(cursor)&&(task.page||0)<49){
            P.enqueue(c,{id:'config:schedules:'+bucket+':'+cursor,kind:'config_schedules',
              bucket,cursor,page:(task.page||0)+1,
              seen:[...(task.seen||[]),cursor],notBefore:0});
            return 'Schedules '+bucket+' page recorded.';
          }
          if(cursor)run.warnings.push('Schedules '+bucket+' pagination incomplete.');
          run.schedule_pages[bucket]={status:cursor?'partial':'complete',complete:!cursor,
            pages:(task.page||0)+1,items};
        }else run.schedule_pages[bucket]={status:'error',complete:false,pages:task.page||0,items};
        const next={scheduled:'paused',paused:'finished',finished:null}[bucket];
        if(next)P.enqueue(c,{id:'config:schedules:'+next+':first',kind:'config_schedules',
          bucket:next,cursor:'',page:0,seen:[],notBefore:0});
        else P.enqueue(c,{id:'config:commit',kind:'config_commit',notBefore:0});
        return 'Schedules '+bucket+' inventory '+run.schedule_pages[bucket].status+'.';
      }
      case 'config_commit':{
        const run=c.config_run;
        if(!run?.identity||run.identity.account_id!==c.account_id)
          throw Error('Unverified configuration cannot be written.');
        const inventory=ChatArchiveConfigInventory.pluginsFromPages(run.plugin_pages,c.account_id);
        const automations=ChatArchiveConfigInventory.automationsFromPages(run.schedule_pages||{});
        const path=c.prefix+'/_workspace_configuration.json';
        const text=ChatArchiveMeta.renderWorkspaceConfiguration({
          active_scope:{account_id:c.account_id},identity:run.identity,
          projects:(c.catalog||[]).filter(x=>ChatArchivePaths.isProject(x.id))
            .map(x=>({gizmo:{id:x.id,display:{name:x.name},created_at:x.created}})),
          projects_complete:!!c.catalog_projects_complete,gpts:c.catalog_gpts||[],
          custom_gpts:run.gpts,installed_plugins:inventory.plugins,bundled_skills:inventory.skills,
          schedules:automations,selection:'all_projects'},new Date().toISOString());
        const previous=await readMetadata(path);
        const merged=ChatArchiveMeta.mergeWorkspaceConfiguration(previous,text,c.account_id);
        const unchanged=ChatArchiveMeta.sameConfiguration(previous,merged);
        const result=unchanged?{status:'skipped'}:await writeMetadata(path,merged);
        if(result.status==='conflict')note(c,'Workspace configuration local edit preserved.','warning');
        else {const overview=await writeOverview();if(overview.status==='conflict')note(c,'Configuration overview local edit preserved.','warning');}
        c.config_run=null;
        P.enqueue(c,{id:'personalization',kind:'personalization',notBefore:0});
        return 'Active workspace configuration '+result.status+'; '+run.warnings.length+' inventory warnings.';
      }
      case 'foreground_probe':{
        if(offline)return 'Foreground inventory deferred.';
        const project=task.projectId,query=project?{kind:'project_chats',projectId:project,cursor:'0',projectName:known.find(x=>x.id===project)?.name||''}:{kind:'chats',offset:0,archived:task.bucket==='archived'};
        const result=await page(query);
        if(result.inventory_valid!==true)return 'Partial foreground metadata; no absence inferred.';
        const digest=rows=>{let h=2166136261;for(const ch of JSON.stringify(rows))h=Math.imul(h^ch.charCodeAt(0),16777619);return String(h>>>0);};
        const heads=c.foreground_heads||={},prior=heads[task.bucket];
        const sig=digest([result.total??null,result.items.map(x=>[x.id,x.updated,x.title,x.projectId,x.gptId,x.archived])]);
        const structure=digest([result.total??null,result.items.map(x=>[x.id,x.title,x.projectId,x.gptId,x.archived]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
        heads[task.bucket]={sig,structure};
        if(Object.keys(heads).length>100)delete heads[Object.keys(heads)[0]];
        if(prior?.sig!==sig){c.inventory_revision=(c.inventory_revision||0)+1;if(prior?.structure&&prior.structure!==structure)c.foreground_dirty=true;}
        for(const item of result.items){
          seenLife(c,task,item);const old=ledger.chats[item.id];
          if(!old||!P.sameRevision(item,old)||old.deleted_observed_at||old.local_restore_at)
            candidate(item,false,Boolean(old&&(Boolean(item.archived)!==Boolean(old.archived)||old.deleted_observed_at||old.local_restore_at)),false);
        }
        c.foreground_history=[...(c.foreground_history||[]),{at:new Date().toISOString(),kind:'api_probe',changed:prior?.sig!==sig,rows:result.items.length}].slice(-40);
        return 'Foreground metadata checked.';
      }
      case 'life_projects':{
        if(offline||c.life_run?.id!==task.life)return 'Lifecycle catalog deferred; no absence inferred.';
        const result=await page({kind:'life_projects',cursor:task.cursor});
        const valid=result.items.filter(p=>ChatArchivePaths.isProject(p?.gizmo?.id));
        const run=lifePage(c,task,result,valid.map(p=>p.gizmo.id),!result.cursor,offline);
        if(!run)return 'Old lifecycle observation ignored.';
        if(!run.invalid){
          for(const p of valid){const id=p.gizmo.id;
            run.projects.push(id);run.buckets['project:'+id]={ids:[],done:false};
            P.enqueue(c,lifeTask(run,'project:'+id,'project_chats',{projectId:id,projectName:p.gizmo.display?.name||'',cursor:'0',page:0,seen:[]}));
          }
        }
        pageNext(c,task,result.cursor,P);finishLife(c,ledger,P);
        return 'Lifecycle project catalog page checked.';
      }
      case 'projects':{
        if(!task.cursor){c.catalog_projects_complete=false;c.project_scan_seen=[];}
        const result=await page({kind:'projects',cursor:task.cursor});
        for(const p of result.items){
          if(!ChatArchivePaths.isProject(p?.gizmo?.id))continue;
          const id=p.gizmo.id,entry={id,name:p.gizmo.display.name,created:p.gizmo.created_at};
          c.project_scan_seen ||= [];if(!c.project_scan_seen.includes(id))c.project_scan_seen.push(id);
          const old=(c.catalog||[]).findIndex(x=>x.id===id);if(old<0)c.catalog.push(entry);else c.catalog[old]=entry;
          if(!offline&&task.checkSources!==false&&isNewProject(c,p,known,P))P.enqueue(c,{id:'connectors:'+id+':first',kind:'connectors',projectId:id,
            snapshot:p,cursor:'',page:0,seen:[]});
          // New project conversations are discovered without waiting another chat interval.
          if(c.scope==='workspace'&&P.eligible(c,known.some(x=>x.id===id),p.gizmo.created_at))
            P.enqueue(c,{id:'project-chats:'+id+':0',kind:'project_chats',projectId:id,projectName:entry.name,cursor:'0',page:0,seen:[]});
        }
        pageNext(c,task,result.cursor,P);
        if(!result.cursor){
          const seen=new Set(c.project_scan_seen||[]);
          c.catalog=c.catalog.filter(x=>seen.has(x.id));
          c.catalog_projects_complete=true;delete c.project_scan_seen;
          // A missing local object whose parent cannot be enumerated remains
          // unresolved, not remotely deleted. Surface the reason in Activity.
          for(const out of Object.values(c.source_outcomes||{})){
            if(out.status==='awaiting_inventory'&&out.project_id&&!seen.has(out.project_id)){
              out.status='unavailable';out.reason='Project not returned by the accessible inventory; original retrieval not attempted.';
            }
          }
        }
        if(!offline&&!result.cursor){
          const rootPath=c.prefix+'/_workspace_configuration.json';
          const configuration=ChatArchiveMeta.renderWorkspaceConfiguration({
            projects:(c.catalog||[]).filter(x=>ChatArchivePaths.isProject(x.id)).map(x=>({gizmo:{id:x.id,display:{name:x.name},created_at:x.created}})),
            projects_complete:true,gpts:c.catalog_gpts||[],active_scope:{account_id:c.account_id}
          },new Date().toISOString());
          const prior=await readMetadata(rootPath);
          const merged=ChatArchiveMeta.mergeWorkspaceConfiguration(prior,configuration,c.account_id);
          const result=ChatArchiveMeta.sameConfiguration(prior,merged)?{status:'skipped'}:
            await writeMetadata(rootPath,merged);
          if(result.status==='conflict')note(c,'Workspace configuration local edit preserved.','warning');
          else {const overview=await writeOverview();if(overview.status==='conflict')note(c,'Configuration overview local edit preserved.','warning');}
          if(hasMetadata(c.prefix+'/_personalization.md'))
            P.enqueue(c,{id:'personalization',kind:'personalization'});
        }
        return 'Project metadata enumerated.';
      }
      case 'connectors':{
        const result=await page({kind:'connectors',projectId:task.projectId,cursor:task.cursor});
        task.snapshot.connectors = [...new Map([...task.snapshot.connectors,...result.items].map(x=>[x.scope_id,x])).values()];
        if(result.cursor)pageNext(c,task,result.cursor,P);
        else {task.snapshot.connector_scopes_complete=true;await projectResult(task.snapshot);}
        return 'Project Sources inventory checked.';
      }
      case 'personalization':{
        const p=await page({kind:'personalization'}),path=c.prefix+'/_personalization.md';
        const r=await writeMetadata(path,ChatArchiveMeta.renderPersonalization(p,new Date().toISOString(),c.account_id));
        if(r.status==='conflict')note(c,'Personalization local edit preserved.','warning');
        return 'Existing personalization snapshot updated.';
      }
      case 'hint':{
        const pending=c.pending[task.conversationId];
        if(pending?.streaming&&!task.checkPending)return 'Response still running; waiting for its completion event.';
        c.hint_checked[task.conversationId]=Date.now();
        const rawPid=ChatArchivePaths.canonical(task.projectId||ledger.chats[task.conversationId]?.project_id||'');
        const pid=ChatArchivePaths.isProject(rawPid)?rawPid:'';
        const name=known.find(x=>x.id===pid)?.name||c.catalog.find(x=>x.id===pid)?.name||'';
        const result=await page(ChatArchivePaths.isProject(pid)?{kind:'project_chats',projectId:pid,projectName:name,cursor:'0'}:{kind:'chats',offset:0});
        const item=result.items.find(x=>x.id===task.conversationId);
        const tracked=has(ledger.chats,task.conversationId);
        const isEligible=item?P.eligible(c,tracked,item.created):tracked;
        // A completion event may precede propagation of the list's updated
        // timestamp. Recheck only this conversation once, then (for an
        // already archived, unedited chat) verify the detail at most once.
        // No historical untracked chat is admitted by an update event.
        const stale=item&&tracked&&P.sameRevision(item,ledger.chats[item.id]);
        if(task.followUp&&isEligible&&stale&&!(task.rechecks||0)){
          P.enqueue(c,{id:'hint-recheck:'+task.conversationId,kind:'hint',conversationId:task.conversationId,
            projectId:pid,tabId:task.tabId,followUp:true,rechecks:1,notBefore:Date.now()+20000});
          wake(20200);
        }
        if(item)seenLife(c,task,item);
        if(item)candidate(item,Boolean(task.checkPending),
          Boolean(stale&&tracked&&task.followUp&&task.rechecks),offline);
        else if(tracked){
          const old=ledger.chats[task.conversationId];
          candidate({id:task.conversationId,title:old.title,projectId:pid,project:name,updated:null},Boolean(task.checkPending),false,offline);
        }
        return item&&!isEligible?'Old untracked chat excluded.':'Active chat metadata checked.';
      }
      case 'chats':case 'project_chats':{
        const result=await page(task);
        const done=task.kind==='chats'?result.nextOffset===null:!result.cursor;
        lifePage(c,task,result,result.items.map(x=>x.id),done,offline);
        for(const item of result.items){
          seenLife(c,task,item);
          if(item.gptId){
            c.catalog_gpts ||= [];
            const existing=c.catalog_gpts.find(x=>x.id===item.gptId);
            if(!existing)c.catalog_gpts.push({id:item.gptId,name:item.gptName||''});
            else if(!existing.name&&item.gptName)existing.name=item.gptName;
            c.catalog_gpts=c.catalog_gpts.slice(-500);
          }
          const old=ledger.chats[item.id];
          const transition=Boolean(task.life&&old&&(Boolean(item.archived)!==Boolean(old.archived)||old.deleted_observed_at||old.local_restore_at));
          candidate(item,false,transition,offline);
        }
        if(task.kind==='chats'&&result.nextOffset!==null){
          if(!Number.isSafeInteger(result.nextOffset)||result.nextOffset<=task.offset)throw Error('Invalid conversation pagination.');
          P.enqueue(c,{...task,id:task.life?'life:'+task.life+':'+task.bucket+':'+result.nextOffset:`chats:${task.archived?'archived':'main'}:${result.nextOffset}`,offset:result.nextOffset});
        }
        if(task.kind==='project_chats')pageNext(c,task,result.cursor,P);
        if(task.life)finishLife(c,ledger,P);
        return 'Conversation metadata page checked.';
      }
      default:return null;
    }
  }
  root.ChatArchiveBackgroundInventory=Object.freeze({schedule,enrich,chatProjection,process,abortLife});
})(globalThis);
