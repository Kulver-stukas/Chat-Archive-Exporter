/* ChatGPT isolated-world HTTP client: session, credentials, scope and cooldown.
 * Constructed only by the provider API; the session object stays in this context.
 */
(function(root){
  'use strict';
  function createClient(provider){
  const accountInfo=provider.accountInfo;
  const diagnostics=root.CAEProviderDiagnostics?.forProvider(provider.id);
  const traced=(path,opts)=>diagnostics?diagnostics.http(path,()=>fetch(path,opts)):fetch(path,opts);
  let sessionCache = null;
  let sessionAt = 0;

  const fault=(code,message)=>Object.assign(Error(message),{code});
  const cancelled=()=>fault('CANCELLED','Request cancelled.');
  const checkCaller=signal=>{if(signal?.aborted)throw cancelled();};
  // Chrome 116 supports timeout and AbortController; do not require AbortSignal.any.
  // Keep the same deadline active across headers and JSON body consumption.
  async function bounded(caller,ms,timeoutCode,operation){
    checkCaller(caller);
    const deadline=AbortSignal.timeout(ms),controller=caller?new AbortController():null;
    const signal=controller?.signal||deadline;
    const forward=()=>controller.abort();
    if(controller){caller.addEventListener('abort',forward,{once:true});deadline.addEventListener('abort',forward,{once:true});if(caller.aborted||deadline.aborted)forward();}
    const check=()=>{checkCaller(caller);if(deadline.aborted)throw fault(timeoutCode,'ChatGPT request timed out.');};
    try{check();const value=await operation(signal);check();return value;}
    catch(e){check();if(['AbortError','TimeoutError'].includes(e?.name))throw fault(timeoutCode,'ChatGPT request timed out.');throw e;}
    finally{if(controller){caller.removeEventListener('abort',forward);deadline.removeEventListener('abort',forward);}}
  }
  function sleep(ms,signal){
    checkCaller(signal);
    if(!signal)return new Promise(resolve=>setTimeout(resolve,ms));
    return new Promise((resolve,reject)=>{
      let timer;const cleanup=()=>signal.removeEventListener('abort',onAbort);
      const onAbort=()=>{if(typeof clearTimeout==='function')clearTimeout(timer);cleanup();reject(cancelled());};
      signal.addEventListener('abort',onAbort,{once:true});
      if(signal.aborted){onAbort();return;}
      timer=setTimeout(()=>{cleanup();try{checkCaller(signal);resolve();}catch(e){reject(e);}},ms);
    });
  }
  async function getSession(force = false,caller) {
    checkCaller(caller);
    if (!force && sessionCache && Date.now() - sessionAt < 4 * 60_000) return sessionCache;
    const {r,j}=await bounded(caller,20000,'SESSION_TIMEOUT',async signal=>{
      let r;try{r=await traced('/api/auth/session',{credentials:'include',cache:'no-store',signal});}
      catch(e){if(['AbortError','TimeoutError'].includes(e?.name))throw e;throw fault('NETWORK_ERROR','ChatGPT session network request failed.');}
      if(!r.ok)return {r};
      let j;try{j=await r.json();}catch(e){if(['AbortError','TimeoutError'].includes(e?.name))throw e;throw fault('SESSION_INVALID_RESPONSE','ChatGPT session response was not valid JSON.');}
      return {r,j};
    });
    if (!r.ok) { diagnostics?.bind(null);const e = new Error(`Session lookup failed (HTTP ${r.status}).`); e.httpStatus = r.status; if ([401, 403].includes(r.status)) e.code = 'AUTH_REQUIRED'; throw e; }
    if (!j?.accessToken) { diagnostics?.bind(null);const e = new Error('No access token in ChatGPT session. Sign in and reload the page.'); e.httpStatus = 401; e.code = 'AUTH_REQUIRED'; throw e; }
    diagnostics?.bind(accountInfo(j).observed?accountInfo(j).accountId:null);
    sessionAt = Date.now();
    sessionCache = j;
    return j;
  }
  let cooldownUntil = 0;
  let lastBackendRequestAt = 0;
  async function getJSON(path, retry = 0, options = {}) {
    checkCaller(options.signal);
    if (cooldownUntil > Date.now()) {
      const e = new Error('API cooldown in progress.'); e.code='API_COOLDOWN'; e.httpStatus=429;
      e.retryAfterMs=cooldownUntil-Date.now(); throw e;
    }
    const session = await getSession(Boolean(retry) || Boolean(options.expectedAccountId) || options.verifyFreshScope===true,options.signal);
    checkCaller(options.signal);
    const info = accountInfo(session);
    if (options.expectedAccountId && options.expectedAccountId !== info.accountId) {
      const e = new Error('Workspace changed; background request stopped.'); e.code='WORKSPACE_CHANGED'; throw e;
    }
    const headers = { Authorization: `Bearer ${session.accessToken}`, Accept: 'application/json' };
    if (info.accountId) headers['ChatGPT-Account-Id'] = info.accountId;
    const did = document.cookie.match(/(?:^|;\s*)oai-did=([^;]*)/);
    if (did)try{headers['oai-device-id']=decodeURIComponent(did[1]);}catch{/* optional malformed cookie; never log its value */}
    if (options.background && Date.now()-lastBackendRequestAt < 2000)
      await sleep(2000 - (Date.now()-lastBackendRequestAt),options.signal);
    checkCaller(options.signal);
    lastBackendRequestAt = Date.now();
    const {r,body}=await bounded(options.signal,45000,'TIMEOUT',async signal=>{
      let r;try { r = await traced(path, { credentials: 'include', headers, signal, redirect: 'error', ...((options.currentView||options.verifyFreshScope||options.freshObservation)?{cache:'no-store'}:{}) }); }
      catch(e){if(['AbortError','TimeoutError'].includes(e?.name))throw e;throw fault('NETWORK_ERROR','Network error: ChatGPT request failed.');}
      if(!r.ok)return {r};
      const type=r.headers.get('content-type')||'';
      if(!type.includes('json'))throw fault('INVALID_RESPONSE',`Unexpected response from ${new URL(path,location.origin).pathname} (not JSON).`);
      let body;try{body=await r.json();}catch(e){if(['AbortError','TimeoutError'].includes(e?.name))throw e;throw fault('INVALID_RESPONSE','ChatGPT response was not valid JSON.');}
      return {r,body};
    });
    if (r.status === 401 && retry === 0) {
      sessionCache = null;
      return getJSON(path, 1, options);
    }
    if ([429, 502, 503, 504].includes(r.status) && retry < 3) {
      const retryAfter = r.headers.get('retry-after');
      const numeric = retryAfter != null && retryAfter.trim() !== '' ? Number(retryAfter) : NaN;
      const explicitDelay = Number.isFinite(numeric) ? Math.max(0, numeric * 1000) : retryAfter ? Math.max(0, Date.parse(retryAfter) - Date.now()) : NaN;
      const delay = Number.isFinite(explicitDelay) ? explicitDelay : 1000 * (2 ** retry);
      if (delay > 30000 || options.background) {
        const error = new Error(`API requested a ${Math.ceil(delay / 1000)}s cooldown. Retry this export later.`);
        error.httpStatus = r.status; error.code = 'API_COOLDOWN';
        error.retryAfterMs = r.status === 429 ? Math.max(delay, 60000) : Math.max(delay, 5000);
        cooldownUntil = Date.now() + error.retryAfterMs; throw error;
      }
      await sleep(delay,options.signal);
      checkCaller(options.signal);
      return getJSON(path, retry + 1, options);
    }
    if (!r.ok) {
      const e = new Error(`ChatGPT API HTTP ${r.status} at ${new URL(path, location.origin).pathname}`);
      e.httpStatus = r.status;
      throw e;
    }
    return body;
  }
  return Object.freeze({getSession,getJSON,sleep});
  }
  root.ChatArchiveChatGPTHttp=Object.freeze({createClient});
})(globalThis);
