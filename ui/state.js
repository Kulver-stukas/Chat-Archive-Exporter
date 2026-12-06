/* Presentation-only helpers. Frozen export/job engines remain authoritative. */
(function(root){
  'use strict';
  const KEY='cae.ui.preferences.v2';
  const defaults={theme:'auto',autoClosePanel:true,widgetEnabled:false,monitorOnStart:false};
  function preferences(raw){return {theme:['auto','light','dark'].includes(raw?.theme)?raw.theme:'auto',
    autoClosePanel:raw?.autoClosePanel!==false,widgetEnabled:raw?.widgetEnabled===true,monitorOnStart:raw?.monitorOnStart===true};}
  const complete=/^(complete|completed|completed_with_warnings|completed_not_saved)$/;
  const wait=/wait|permission|denied|authorization|cooldown|retry|error|failed|conflict|missing|uncertain|paused|cancel|disabled|storage/i;
  function userCanceledDownload(job){
    if(!job)return false;
    if(job.status==='completed_not_saved'&&job.destination==='download')return true;
    if(job.status!=='download_failed')return false;
    const recent=[job.message,...(job.logs||[]).slice(-5).map(x=>x.message)].join(' ');
    return /USER_CANCELED|USER_CANCELLED|user[- ]cancel|cancelled? by (?:the )?user/i.test(recent);
  }
  function running(job){return !!job && job.active!==false && !complete.test(job.status||'') && !wait.test(job.status||'') &&
    ['queued','running','download_pending','download_starting','preparing','reading','writing','downloading','archiving','listing','rendering','packaging','delivering'].includes(job.status);}
  function needsAttention(job){
    if(!job||userCanceledDownload(job))return false;
    return /permission|denied|authorization|error|failed|missing|conflict|storage_error|delivery_uncertain/i.test(job.status||'');
  }
  function humanStatus(job){
    if(!job)return 'Idle';
    if(userCanceledDownload(job))return job.status==='completed_not_saved'?'Prepared, not saved (user canceled)':'Download canceled by user';
    if(complete.test(job.status))return job.status==='completed_with_warnings'?'Completed with warnings':'Complete';
    if(/permission|denied|authorization|missing/.test(job.status||''))return 'Access required';
    if(wait.test(job.status||''))return String(job.status||'Waiting').replaceAll('_',' ');
    return String(job.status||'Idle').replaceAll('_',' ');
  }
  const indicators={
    MAN:{icon:'base',symbol:'',color:'#58636b',label:'Manual export only - background monitoring off'},
    IDLE:{icon:'idle',symbol:'Ⅱ',color:'#227e49',label:'Idle - monitoring enabled'},
    REC:{icon:'running',symbol:'●',color:'#bd3030',label:'Recording'},
    WAIT:{icon:'attention',symbol:'Ⅱ',color:'#a34c00',label:'Waiting for the Vault writer; retrying automatically'},
    STOP:{icon:'stop',symbol:'■',color:'#a32429',label:'Monitoring blocked'},
    ATT:{icon:'attention',symbol:'!',color:'#a34c00',label:'Needs attention'}
  };
  function indicator(states){
    const code=states.some(x=>x.blocked)?'ATT':states.some(x=>x.waiting)?'WAIT':states.some(x=>x.busy)?'REC':states.some(x=>x.monitoring)?'IDLE':'MAN';
    return {...indicators[code],code};
  }
  function activity(manual,library,sync){
    const jobs=[manual,library?.migration_hold?null:library?.job];
    const pending=sync?.pendingWrites??(sync?.buffer?.pending>0||(Array.isArray(sync?.queue)&&sync.queue.some(t=>['chat','source'].includes(t.kind))));
    const contention=j=>j?.active!==false&&j?.status==='queued'&&j?.writerIssue==='busy';
    const waiting=jobs.some(contention)||!!(sync?.enabled&&sync.status==='manual_export'&&sync.writerIssue==='busy'&&pending);
    const busy=jobs.some(j=>running(j)&&j.status!=='queued')||sync?.status==='running'||sync?.status==='buffering';
    const blocked=[...jobs,sync].some(needsAttention)||jobs.some(j=>j?.writerIssue==='review'&&['queued','error','retry_wait','storage_error'].includes(j.status))||
      !!(sync?.enabled&&(sync.writerIssue==='review'&&['manual_export','error','vault_error'].includes(sync.status)||
        ['buffered_waiting_for_vault','buffer_full','migration_required','workspace_changed'].includes(sync.status)||sync.buffer?.conflicts>0));
    const state={busy,blocked,waiting,monitoring:!!(library?.enabled||sync?.enabled)};
    return {...state,...indicator([state])};
  }
  function pollingActivity(manual,sync){
    if(!sync)return {icon:'attention',code:'?',symbol:'?',color:'#58636b',label:'Monitoring status unavailable',busy:false,monitoring:null};
    const state={busy:running(manual)||sync.enabled&&sync.status==='running',monitoring:sync.enabled===true,blocked:sync.enabled===true&&(sync.alarmArmed===false||sync.status==='waiting'&&sync.lastCode!=='VAULT_BUSY'||sync.counts?.conflict>0),waiting:sync.enabled===true&&sync.status==='waiting'&&sync.lastCode==='VAULT_BUSY'};
    return {...state,...indicator([state])};
  }
  function selection(ids,selected){const count=ids.filter(id=>selected.has(id)).length;return {count,checked:ids.length>0&&count===ids.length,mixed:count>0&&count<ids.length};}
  const api={KEY,defaults,preferences,running,needsAttention,userCanceledDownload,humanStatus,activity,pollingActivity,indicator,selection};root.CAEUIState=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
