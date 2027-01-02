(function(N){
 'use strict';
 function mountBatch(host,{scope,port},lang,mode){
  const t=N.translate(lang);
  function element(tag,key){
   const el=document.createElement(tag);
   if(key)el.textContent=t(key);
   host.append(el);return el;
  }
  host.textContent='';host.lang=lang;
  element('small',mode);element('h3','title');element('p','hint');
  const check=element('button','read'),result=element('p');
  check.type='button';check.className='small';result.setAttribute('role','status');
  let pin,serial=0;
  function sync(){
   const next=scope();
   if(next?.root&&N.same(pin,next))return;
   pin=next;serial++;check.disabled=!pin?.root;
   result.textContent=check.disabled?t('ACCESS_REQUIRED'):'';
  }
  check.onclick=async()=>{
   sync();if(check.disabled)return;
   const ticket=++serial,q=N.request(pin,'jobs.batchStatus');
   check.disabled=true;result.textContent=t('loading');
   const r=await port.query(q);
   sync();if(ticket!==serial)return;
   check.disabled=false;
   if(r.requestId!==q.requestId||r.epoch!==pin.epoch){result.textContent=t('STALE_SCOPE');return}
   if(r.status!=='ok'){result.textContent=t(r.error.code);return}
   const d=r.data,parts=[t(d.state)];
   for(const k of ['saved','skipped','remaining'])if(Number.isSafeInteger(d[k]))parts.push(t(k)+' '+d[k]);
   if(d.inspectRequired)parts.push(t('inspect'));
   result.textContent=parts.join(' · ');
  };
  sync();return sync;
 }
 N.mountBatch=mountBatch;
})(globalThis.CAEUI1);
