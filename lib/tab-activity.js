/* Common opt-in page activity controller. Provider profiles only read a local
 * snapshot. This controller owns lifecycle, sampling, settling and hint delivery;
 * only the Worker may authorize monitoring or interpret a hint through the API. */
(function(root){
  'use strict';
  const POLICY=Object.freeze({visibleMs:3000,hiddenMs:10000,settleMs:12000,currentLeaseMs:45000,
    awaitingMs:15*60_000,hiddenIdleMs:60000,hiddenMaxMs:2*3600_000,
    streamEmitMs:15000,workspaceHeartbeatMs:15000,retryMs:30000,helloMinMs:30000});
  function create({runtime,profile,document,location,window,contract,
    now=()=>Date.now(),schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id),allowLegacyWatch=false}){
    let enabled=false,monitorEnabled=false,timer=null,last='',observed='',observedRole='',wasStreaming=false;
    const currentLeases=new Map();
    let hiddenAt=0,lastEmit=0,settleUntil=0,awaitingUntil=0,retryAfter=0;
    let workspaceSig=null,workspaceEmit=0,workspaceRoute=null,lastHello=-Infinity,installed=false;
    function stopSampler(){
      enabled=false;if(timer!==null)cancel(timer);timer=null;last='';observed='';observedRole='';
      workspaceSig=null;workspaceEmit=0;workspaceRoute=null;wasStreaming=false;
      hiddenAt=0;lastEmit=0;settleUntil=0;awaitingUntil=0;retryAfter=0;
    }
    function stop(){monitorEnabled=false;currentLeases.clear();stopSampler();}
    function currentActive(){
      for(const [id,until]of currentLeases)if(until<=now())currentLeases.delete(id);
      return currentLeases.size>0;
    }
    function send(data){
      try{return Promise.resolve(runtime.sendMessage(data)).catch(()=>null);}
      catch{stop();return Promise.resolve(null);}
    }
    function hello(){
      const at=now();if(at-lastHello<POLICY.helloMinMs)return;
      lastHello=at;send({type:'CAE_ACTIVITY_HELLO'});
    }
    function publish(input){
      let event;try{event=contract.event(input);}catch{return;}
      send({type:'CAE_BACKGROUND_HINT',event}).then(reply=>{
        if(!enabled||!monitorEnabled)return;
        if(reply?.ok===true&&reply?.result?.accepted===false){
          if(input.entity==='conversation'){
            // Worker suspension can discard its ephemeral binding. Retry at a
            // bounded rate; a rejected sample is not a delivered observation.
            retryAfter=now()+POLICY.retryMs;last='';hello();
          }else if(reply.result.reason==='unbound')hello();
        }
      });
    }
    function sample(){
      if(!enabled)return;
      if(!currentActive()&&!monitorEnabled){stopSampler();return;}
      try{if(!runtime.id){stop();return;}}catch{stop();return;}
      if(timer!==null)cancel(timer);timer=null;
      const at=now(),hidden=document.visibilityState==='hidden';
      if(hidden){
        hiddenAt ||= at;
        const pending=wasStreaming||at<awaitingUntil||at<settleUntil;
        if((!pending&&at-hiddenAt>POLICY.hiddenIdleMs)||at-hiddenAt>POLICY.hiddenMaxMs){stopSampler();return;}
      }else hiddenAt=0;
      let snapshot;try{snapshot=profile.snapshot({document,location,includeWorkspace:!hidden});}catch{snapshot=null;}
      const item=profile.conversationSignals?snapshot?.conversation:null;
      if(item){
        const signature=item.signature,role=item.role,first=!observed;
        if(signature!==observed){
          if(!first)settleUntil=at+POLICY.settleMs;
          if(role==='user'&&(!first||role!==observedRole))awaitingUntil=at+POLICY.awaitingMs;
          if(role==='assistant')awaitingUntil=0;
          observed=signature;observedRole=role;
        }
        const streaming=Boolean(item.streaming)||(role==='user'&&at<awaitingUntil)||
          (role==='assistant'&&at<settleUntil);
        if(signature!==last||streaming!==wasStreaming){
          const initial=!last;
          if(at>=retryAfter&&(!streaming||at-lastEmit>POLICY.streamEmitMs||!wasStreaming)){
            publish({entity:'conversation',action:'activity',evidence:'hint',id:item.id,
              projectId:item.projectId||'',streaming,signature,initial,at});
            lastEmit=at;last=signature;
          }else if(at>=retryAfter)last=signature;
        }
        wasStreaming=streaming;
      }
      const workspace=snapshot?.workspace;
      if(!hidden&&workspace){
        const reason=workspaceRoute===null?'visible':workspace.route!==workspaceRoute?'route':
          workspace.signature!==workspaceSig?'sidebar':'heartbeat';
        if((reason!=='heartbeat'&&at-workspaceEmit>=POLICY.visibleMs)||at-workspaceEmit>=POLICY.workspaceHeartbeatMs||workspaceRoute===null){
          workspaceRoute=workspace.route;workspaceSig=workspace.signature;workspaceEmit=at;
          publish({entity:'workspace',action:'activity',evidence:'hint',id:'workspace',at,
            projectId:workspace.projectId||'',reason});
        }
      }
      timer=schedule(sample,hidden?POLICY.hiddenMs:POLICY.visibleMs);
    }
    function onMessage(message,sender,reply){
      if(sender.id!==runtime.id)return;
      if(message?.type==='CAE_ACTIVITY_CURRENT'){
        const id=message.subscriberId;
        if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(id))return;
        if(message.enabled===true){if(currentLeases.size>=32&&!currentLeases.has(id))return;currentLeases.set(id,now()+POLICY.currentLeaseMs);}
        else currentLeases.delete(id);
      }else if(message?.type==='CAE_ACTIVITY_WATCH'||allowLegacyWatch&&message?.type==='CAE_SYNC_WATCH')monitorEnabled=message.enabled===true;
      else return;
      if(monitorEnabled||currentActive()){enabled=true;sample();}else stopSampler();
      reply({ok:true});
    }
    function onVisibility(){if(enabled)sample();else if(document.visibilityState==='visible')hello();}
    function dispose(){
      stop();
      try{runtime.onMessage.removeListener?.(onMessage);}catch{}
      document.removeEventListener?.('visibilitychange',onVisibility);
      window.removeEventListener?.('pageshow',hello);installed=false;
    }
    function install(){
      if(installed)return;
      // Register transport first; an invalidated runtime cannot leave DOM
      // listeners or a startup handshake installed in the stale page context.
      try{
        runtime.onMessage.addListener(onMessage);
        document.addEventListener('visibilitychange',onVisibility);
        window.addEventListener('pageshow',hello);
      }catch(error){dispose();throw error;}
      installed=true;hello();
    }
    return Object.freeze({install,dispose,stop});
  }
  function install(){
    root.ChatArchiveContentRuntime((runtime,version)=>{
      if(root.__CAE_WATCH_BOOT_VERSION===version)return;
      const registry=root.ChatArchiveProviders,provider=registry.resolve(root.location?.href);
      const profile=root.CAEProviderActivityProfiles?.[provider?.id];
      if(!provider||profile?.id!==provider.id||typeof profile.snapshot!=='function')return;
      const controller=create({runtime,profile,document:root.document,location:root.location,window:root.window,
        contract:root.CAEBackgroundContract,allowLegacyWatch:provider.id===registry.legacy.id});
      controller.install();
      root.__caeActivityController?.dispose();
      root.__caeActivityController=controller;root.__CAE_WATCH_BOOT_VERSION=version;
    });
  }
  root.CAEActivityController=Object.freeze({POLICY,create,install});
})(globalThis);
