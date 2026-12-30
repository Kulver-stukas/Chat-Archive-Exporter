/* Opt-in in-page UI. It only reads cached worker status and sends explicit commands.
 * The v0.1.6.11 content button is always suppressed, including when no widget is shown. */
globalThis.ChatArchiveContentRuntime(() => {
  'use strict';
  const previous=globalThis.__caeWidgetUI;
  if(previous?.alive?.()){previous.refreshPreferences();return;}
  // Content entry owns the browser port. Mount only consumes events and actions.
  function widgetPort(){
   const KEY='cae.ui.preferences.v2',POS='cae.ui.widget.position.v1';
  async function send(type,data={}){
    let timeout;
    const request=chrome.runtime.sendMessage({type,...data});
    try{
      const readOnly=['CAE_UI_WIDGET_BIND','CAE_UI_WIDGET_STATUS'].includes(type);
      const r=readOnly?await Promise.race([request,new Promise((_,reject)=>{
        timeout=setTimeout(()=>reject(Error('Controller status request timed out.')),60000);
      })]):await request;
      if(!r?.ok)throw Error(r?.error||'Extension unavailable');return r.result;
    }finally{clearTimeout(timeout);}
  }

   const keys=['cae.v3.catalog.monitor.','cae.manual-status.v2.','cae.background-monitor.v1.','cae.workspace-snapshot.v1.','cae.catalog-job.v1.'];
   return Object.freeze({
    status:verify=>send(verify?'CAE_UI_WIDGET_BIND':'CAE_UI_WIDGET_STATUS'),
    open:mode=>send('CAE_UI_WIDGET_EVENT',{action:'open',mode}),
    dismiss:()=>chrome.runtime.sendMessage({type:'CAE_UI_WIDGET_EVENT',action:'dismiss'}).catch(()=>{}),
    alive:()=>!!chrome.runtime.id,
    position:async()=>(await chrome.storage.local.get(POS))[POS]||null,
    save:position=>chrome.storage.local.set({[POS]:position}),
    preferences:async()=>(await chrome.storage.local.get(KEY))[KEY]||{},
    listen(incoming,preferences,schedule){
     chrome.runtime.onMessage.addListener((m,sender,reply)=>{
      if(sender.id!==chrome.runtime.id||!['CAE_UI_WIDGET_SHOW','CAE_UI_WIDGET_TOGGLE'].includes(m.type))return false;
      return incoming(m.type==='CAE_UI_WIDGET_TOGGLE',reply);
     });
     chrome.storage.onChanged.addListener((c,area)=>{
      if(area!=='local')return;
      if(c[KEY])preferences(c[KEY].newValue?.widgetEnabled);
      if(Object.keys(c).some(k=>['cae.manual-status.v2','cae.ui.vault-access.v1'].includes(k)||keys.some(p=>k.startsWith(p))))schedule();
     });
    }
   });
  }
  function mountWidget(port){
  const ID='cae-monitor-widget';
  let host=null,shadow=null,shown=false,manualShow=false,dismissed=false,logsOpen=false,prefs={},lastPath=location.href;
  let pending=false,timer=null,dead=false,position=null,drag=null,lastGood=null;
  const style=`
:host{all:initial;position:fixed;z-index:2147483639;right:16px;bottom:100px;font:12px/1.45 system-ui,sans-serif;color:#27343b;color-scheme:light}
*{box-sizing:border-box}button{font:inherit;color:inherit;background:#fff;border:1px solid #d5dede;border-radius:7px;padding:6px 8px;cursor:pointer}
button:hover{background:#e7f3ef}button:focus-visible{outline:2px solid #168674;outline-offset:2px}button:disabled{opacity:.5;cursor:not-allowed}
.box{width:min(340px,calc(100vw - 24px));max-height:calc(100dvh - 12px);display:flex;flex-direction:column;overflow:hidden;overscroll-behavior:contain;background:#fff;border:1px solid #d5dede;border-radius:11px;box-shadow:0 4px 24px #0003}
.head{flex:none;display:flex;align-items:center;gap:5px;background:#f1f6f4;padding:6px}.drag{flex:1;text-align:left;border:0;background:transparent;cursor:move;font-weight:650;touch-action:none}
#widgetBadge{font:700 10px/1.4 system-ui,sans-serif;padding:2px 4px;color:white;border-radius:4px}.body{padding:8px;min-height:0;overflow:auto;scrollbar-width:thin}.workspace{font-size:11px;color:#65757d;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.state{font-size:12.5px;font-weight:700;margin:3px 0}.muted{color:#627278;font-size:11px}
.field{margin-top:5px;line-height:1.3;overflow-wrap:anywhere;white-space:pre-line}.field b{color:inherit;font-weight:650}.divider{height:1px;background:#e2e7e9;margin:6px 0}
.log-button{width:100%;margin-top:6px;text-align:center;font-weight:600;background:#eef4f2}.logs{margin-top:5px}.log-group{margin-top:5px}.log-title{font-size:10.5px;font-weight:700;margin-bottom:2px}
.log{background:#f3f5f6;border:1px solid #dce2e4;padding:5px;border-radius:7px;font:10px/1.35 ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:72px;min-height:30px;overflow:auto;margin:0}
.buttons{display:flex;gap:4px;margin-top:5px;flex-wrap:wrap}.buttons button{flex:1}.error{color:#a42c2c;overflow-wrap:anywhere;margin:5px 0 0}
progress{width:100%;accent-color:#176f61;margin:3px 0}[hidden]{display:none!important}
button.required-action{background:#a65300!important;color:#fff!important;border-color:#a65300!important}button.required-action:hover{background:#854200!important}
@media(max-height:600px){.field{margin-top:3px}.log{max-height:52px}.body{padding:6px}.buttons button{padding:4px 5px}.box{max-height:calc(100dvh - 8px)}}
@media(prefers-color-scheme:dark){:host{color:#e6eded;color-scheme:dark}.box,button{background:#222a2e;border-color:#475359}.head{background:#293637}.muted,.workspace{color:#aebdbf}.log{background:#1b2429;border-color:#475359}.log-button{background:#30433c}.divider{background:#46535b}.error{color:#ffb4b4}}
:host([data-theme=dark]){color:#e6eded;color-scheme:dark}:host([data-theme=dark]) .box,:host([data-theme=dark]) button{background:#222a2e;border-color:#475359}:host([data-theme=dark]) .head{background:#293637}:host([data-theme=dark]) .workspace,:host([data-theme=dark]) .muted{color:#aebdbf}:host([data-theme=dark]) .log{background:#1b2429;border-color:#475359}:host([data-theme=dark]) .divider{background:#46535b}
:host([data-theme=light]){color:#27343b;color-scheme:light}:host([data-theme=light]) .box,:host([data-theme=light]) button{background:#fff;border-color:#d5dede}:host([data-theme=light]) .head{background:#f1f6f4}:host([data-theme=light]) .workspace,:host([data-theme=light]) .muted{color:#627278}:host([data-theme=light]) .log{background:#f3f5f6;border-color:#dce2e4}:host([data-theme=light]) .divider{background:#e2e7e9}
`;
  const markup=`
<section id="box" class="box" aria-label="Chat Archive monitor">
  <div class="head"><span id="widgetBadge" hidden></span><button id="drag" class="drag" title="Drag to move; arrow keys reposition">Chat Archive Exporter</button><button id="dismiss" aria-label="Hide widget on this tab" title="Hide on this tab. Change automatic display in Settings.">×</button></div>
  <div class="body">
    <div id="workspace" class="workspace">Workspace not verified</div><div id="state" class="state" role="status">Checking status…</div>
    <div id="monitoring" class="field muted">Monitoring status unavailable.</div>
    <div id="vault" class="field">Vault: Not verified</div>
    <div class="divider"></div>
    <div class="field"><b>Manual export:</b><div id="manual">Unknown</div></div>
    <div class="field"><b>Library task:</b><div id="library">Unknown</div></div>
    <div class="field"><b>Chat monitoring:</b><div id="sync">Unknown</div><div id="since" class="muted"></div><div id="syncMessage" class="muted"></div></div>
    <div class="field" id="trashTask" hidden><b>Trash task:</b><div id="trashSummary"></div></div>
    <progress id="bar" hidden></progress>
    <button id="logsToggle" title="Show or hide export, inventory and monitoring logs." class="log-button" aria-expanded="false">Show logs ▾</button>
    <div id="long" class="logs" hidden>
      <div class="log-group"><div class="log-title">Export log</div><pre id="manualLog" class="log">No recent entries.</pre></div>
      <div class="log-group"><div class="log-title">Inventory log</div><pre id="inventoryLog" class="log">No recent entries.</pre></div>
      <div class="log-group"><div class="log-title">Monitoring log</div><pre id="monitoringLog" class="log">No recent entries.</pre></div>
      <div class="log-group" id="trashLogGroup" hidden><div class="log-title">Trash log</div><pre id="trashLog" class="log">No recent entries.</pre></div>
    </div>
    <div class="buttons"><button id="chats" title="Open conversation selection in the side panel.">Chats</button><button id="files" title="Open Library / Images selection in the side panel.">Files</button><button id="settings" title="Open settings in the side panel.">Settings</button></div>
    <p id="error" class="error" role="status"></p>
  </div>
</section>`;
  function suppressLegacy(){
    if(!document.getElementById('cae-legacy-export-hidden')){
      const rule=document.createElement('style');rule.id='cae-legacy-export-hidden';rule.textContent='#cae-inpage-button{display:none!important}';
      (document.head||document.documentElement).append(rule);
    }
    document.getElementById('cae-inpage-button')?.style.setProperty('display','none','important');
  }
  const get=id=>shadow?.getElementById(id);
  const put=(id,value)=>{const e=get(id);if(e)e.textContent=String(value??'');};
  let generation=0;
  function remove(){generation++;pending=false;host?.remove();host=null;shadow=null;shown=false;lastGood=null;suppressLegacy();}
  function widgetEvent(action,mode){
    if(action==='dismiss'){
      dismissed=true;manualShow=false;remove();
      return port.dismiss();
    }
    if(action==='open')return port.open(mode);
  }
  const showError=e=>put('error',e?.message||String(e));
  function place(){
    if(!host||!position)return;
    const r=host.getBoundingClientRect();const x=Math.max(4,Math.min(position.x,innerWidth-r.width-4));
    const y=Math.max(4,Math.min(position.y,innerHeight-r.height-4));
    host.style.left=x+'px';host.style.top=y+'px';host.style.right='auto';host.style.bottom='auto';
  }
  function toggleLogs(){logsOpen=!logsOpen;get('long').hidden=!logsOpen;
    get('logsToggle').textContent=logsOpen?'Hide logs ▴':'Show logs ▾';get('logsToggle').setAttribute('aria-expanded',String(logsOpen));place();}
  function render(v){
    if(!shadow)return;
    const verified=!!v?.verified;
    put('workspace',verified?v.workspace:v?.scope_stale?v.workspace+' (last verified)':'Workspace not verified');
    const badge=get('widgetBadge');badge.hidden=!verified||!v.badge;
    if(!badge.hidden){badge.textContent=[v.symbol,v.badge].filter(Boolean).join(' ');badge.style.backgroundColor=v.badgeColor;badge.title=v.label;}
    put('state',v?.label||'Idle');put('monitoring',v?.monitoringSummary||'Monitoring status unavailable.');
    put('vault','Vault: '+(v?.vault||'Not verified'));
    put('manual',v?.manualSummary||(verified?'No manual export recorded.':'Unknown'));put('library',v?.librarySummary||(verified?'No Library task recorded.':'Unknown'));
    put('sync',v?.syncSummary||(verified?'Off':'Unknown'));
    put('since',v?.syncVault?`Vault: ${v.syncVault}${v.syncSince?' · Since: '+new Date(v.syncSince).toLocaleString():''}`:'');
    put('syncMessage',v?.syncMessage||'');put('trashSummary',v?.trashSummary||'');get('trashTask').hidden=!verified||!v?.trashSummary;get('trashLogGroup').hidden=!verified||!v?.logs?.trash?.length;
    for(const [id,key] of [['manualLog','manual'],['inventoryLog','inventory'],['monitoringLog','monitoring'],['trashLog','trash']]){
      const lines=v?.logs?.[key];put(id,Array.isArray(lines)&&lines.length?lines.join('\n'):'No recent entries.');
    }
    get('settings').classList.toggle('required-action',!verified||['prompt','denied','error','unknown','unsupported','no_handle'].includes(v?.vaultPermission));
    const bar=get('bar');bar.hidden=!v?.task?.total;if(!bar.hidden){bar.max=Math.max(1,v.task.total);bar.value=v.task.done||0;}
  }
  async function update(verify=false){
    if(!shown||dead||document.visibilityState==='hidden'||pending)return;
    pending=true;
    const token=generation,url=location.href;
    const current=()=>token===generation&&shown&&!dead&&location.href===url;
    try{
      const result=await port.status(verify);
      if(!current())return;
      if(result?.verified){lastGood=result;render(result);put('error',result.warning||'');}
      else if(lastGood&&result?.reconnecting){
        render({verified:false,scope_stale:true,workspace:lastGood.workspace,label:'Reconnecting…',
          monitoringSummary:'Status unknown; rechecking workspace identity.'});
        put('error','Connection temporarily unavailable. Will retry.');
      }else{lastGood=null;render(result);put('error',result?.connectionCode||'');}
    }catch(e){
      if(!current())return;
      if(lastGood)render({verified:false,scope_stale:true,workspace:lastGood.workspace,label:'Connection interrupted'});
      else render({verified:false,label:'Status unavailable'});
      showError(e);
    }
    finally{if(token===generation)pending=false;}
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(()=>update(false),250);}
  function mount(){
    if(dead||shown&&host?.isConnected)return;
    if(!document.body){document.addEventListener('DOMContentLoaded',refreshPreferences,{once:true});return;}
    if(shown)remove();
    document.getElementById(ID)?.remove();suppressLegacy();
    host=document.createElement('div');host.id=ID;host.dataset.theme=prefs.theme||'auto';shadow=host.attachShadow({mode:'closed'});
    const css=document.createElement('style');css.textContent=style;shadow.append(css);
    const area=document.createElement('div');area.innerHTML=markup;shadow.append(area);
    document.body.append(host);shown=true;
    get('long').hidden=!logsOpen;get('logsToggle').textContent=logsOpen?'Hide logs ▴':'Show logs ▾';get('logsToggle').setAttribute('aria-expanded',String(logsOpen));
    const on=(id,fn)=>get(id).addEventListener('click',ev=>{
      if(!ev.isTrusted)return;ev.preventDefault();ev.stopPropagation();Promise.resolve(fn()).catch(showError);
    });
    on('dismiss',()=>widgetEvent('dismiss'));on('logsToggle',toggleLogs);
    for(const [id,mode] of [['chats','all'],['files','library']])on(id,()=>widgetEvent('open',mode));
    on('settings',()=>widgetEvent('open','settings'));
    const handle=get('drag');
    handle.addEventListener('pointerdown',e=>{if(e.button!==0)return;const r=host.getBoundingClientRect();drag={dx:e.clientX-r.left,dy:e.clientY-r.top};handle.setPointerCapture(e.pointerId);});
    handle.addEventListener('pointermove',e=>{if(!drag)return;position={x:e.clientX-drag.dx,y:e.clientY-drag.dy};place();});
    handle.addEventListener('pointerup',e=>{drag=null;if(handle.hasPointerCapture(e.pointerId))handle.releasePointerCapture(e.pointerId);savePosition();});
    handle.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();const r=host.getBoundingClientRect();position={x:r.left+(e.key==='ArrowLeft'?-12:e.key==='ArrowRight'?12:0),y:r.top+(e.key==='ArrowUp'?-12:e.key==='ArrowDown'?12:0)};place();savePosition();});
    port.position().then(r=>{position=r;place();}).catch(()=>{});
    update(true);
  }
  function savePosition(){if(position)port.save(position).catch(()=>{});}
  async function refreshPreferences(){suppressLegacy();try{prefs=await port.preferences();
    if(host)host.dataset.theme=prefs.theme||'auto';
    if((prefs.widgetEnabled||manualShow)&&!dismissed)mount();else remove();
  }catch{}}
  function incoming(toggle,reply){
    if(toggle&&shown){widgetEvent('dismiss').catch(()=>{});reply({shown:false});return false;}
    manualShow=true;dismissed=false;mount();reply({shown:!!host?.isConnected});return false;
  }
  function changes(enabled){
    if(enabled&&!prefs.widgetEnabled)dismissed=false;
    else if(!enabled)manualShow=false;
    refreshPreferences();
  }
  function visible(){if(document.visibilityState==='visible'&&shown)update(true);}
  function focus(){if(shown)update(true);}
  function navigation(){suppressLegacy();if(location.href!==lastPath){lastPath=location.href;generation++;pending=false;if(shown){lastGood=null;render({verified:false,label:'Verifying workspace'});update(true);}}}
  suppressLegacy();port.listen(incoming,changes,schedule);
  document.addEventListener('visibilitychange',visible);window.addEventListener('focus',focus);
  window.addEventListener('resize',place);window.addEventListener('popstate',navigation);
  window.addEventListener('online',()=>update(true));
  if(window.navigation)window.navigation.addEventListener('navigatesuccess',navigation);
  const life=setInterval(()=>{try{if(!port.alive())throw Error();if(document.visibilityState==='visible'){if(shown&&!host?.isConnected)mount();navigation();}}
    catch{dead=true;clearInterval(life);clearInterval(statusTicker);remove();}},3000);
  // Visible widget status must survive a dormant/suspended MV3 worker. The
  // content script never owns export jobs or performs inventory/API scans.
  const statusTicker=setInterval(()=>{
    if(shown&&!dead&&document.visibilityState==='visible')update(false);
  },45000);
  globalThis.__caeWidgetUI={refreshPreferences,alive:()=>{try{return !dead&&port.alive();}catch{return false;}}};refreshPreferences();
  }
  mountWidget(widgetPort());
});
