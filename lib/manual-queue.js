/* Manual work policy. No browser, storage or provider ownership. */
(function(root){
  'use strict';
  const terminal=new Set(['completed','completed_with_warnings','completed_not_saved','cancelled','failed']);
  const waiting=new Set(['retry_wait','cooldown','waiting_for_tab','permission_required','authorization_required','download_starting','download_pending']);
  const review=new Set(['download_failed','delivery_uncertain','storage_error','error','typed_paused']);
  function lifecycle(j,now=Date.now()){
    if(terminal.has(j.status))return 'terminal';
    if(waiting.has(j.status))return 'waiting';
    if(['running','queued'].includes(j.status))return j.next_at>now?'waiting':'runnable';
    return 'parked'; // Includes unsupported future states.
  }
  const live=j=>['waiting','runnable'].includes(lifecycle(j));
  function actions(j){
    if(terminal.has(j.status)||j.status==='backend_review')return [];
    if(j.status==='typed_paused')return ['retry'];
    if(j.cancel_requested||!live(j)&&!review.has(j.status))return [];
    const result=['cancel'];
    if(review.has(j.status)||['waiting_for_tab','permission_required','authorization_required','retry_wait'].includes(j.status))result.push('retry');
    if(j.destination==='download'&&['error','storage_error'].includes(j.status)&&j.download_id==null&&!j.object_url)result.push('dismiss');
    return result;
  }
  function admit(rows,request,max,existing=false){
    const peers=rows.filter(j=>j.id!==request.id&&!terminal.has(j.status));
    if(peers.filter(live).length>=max)throw Error('Too many accepted manual jobs. Finish or stop one first.');
    if(!existing&&peers.length>=32)throw Error('Manual history is full. Review retained jobs in Monitor.');
    const ids=new Set(request.items.map(item=>item.id));
    for(const other of peers){
      if(other.provider!==request.provider||other.account!==request.account)continue;
      if(other.destination==='vault'&&request.destination==='vault')
        throw Error('Open Monitor for the retained Working Vault job before saving again.');
      // A parked operation keeps its own identity until explicitly resolved.
      if(other.items.some(item=>ids.has(item.id)))
        throw Error('A manual export is already accepted for a selected conversation. Review it in Monitor.');
    }
  }
  const lane=j=>j.destination==='download'&&j.items.length===1&&
    (j.phase==='selected_markdown'||j.phase==='deliver'||j.phase==='chats'&&
     !((j.exportSelection||j.batch_preferences)?.uploadedFiles||(j.exportSelection||j.batch_preferences)?.generatedFiles))?'short':'regular';
  function create(){
    let streak=0,owner=null,turn=0;
    const turns=new Map();
    function pick(ready,urgent){
      const priority=j=>urgent(j)?0:lane(j)==='short'?1:2;
      ready.sort((a,b)=>priority(a)-priority(b)||(turns.get(a.id)||0)-(turns.get(b.id)||0)||
        String(a.updated_at||a.created_at).localeCompare(String(b.updated_at||b.created_at))||a.id.localeCompare(b.id));
      let j=ready[0];
      if(!j)return null;
      if(priority(j)!==0&&streak>=3)j=ready.find(x=>priority(x)===2)||j;
      if(priority(j)!==0)streak=priority(j)===1?streak+1:0;
      turns.set(j.id,++turn);
      if(turns.size>64)for(const id of turns.keys())if(!ready.some(x=>x.id===id))turns.delete(id);
      return j;
    }
    // A late response cannot reacquire the port or complete another attempt.
    async function read(job,operation,close,timeout=40000){
      const ticket={id:job.id,close};
      if(owner)throw Error('Overlapping manual reads.');
      owner=ticket;
      let timer;
      const interrupt=new Promise((_,reject)=>{
        ticket.abort=(code='CANCELLED')=>{
          if(owner!==ticket)return;
          reject(Object.assign(Error(code==='CANCELLED'?'Stopped by user.':'Manual transfer deadline reached.'),{code}));
          close();
        };
        timer=setTimeout(()=>ticket.abort('TRANSFER_TIMEOUT'),timeout);
      });
      try{return await Promise.race([interrupt,operation(()=>owner===ticket)]);}
      finally{clearTimeout(timer);owner=null;}
    }
    return {pick,read,abort(id){if(owner?.id===id)owner.abort();}};
  }
  root.CAEManualQueue=Object.freeze({terminal,lifecycle,actions,admit,lane,live,create});
})(globalThis);
