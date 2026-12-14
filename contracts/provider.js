/* Provider-neutral contracts. No browser, endpoint, storage or DOM dependencies.
 * The legacy wire records are deliberately unchanged in the 0.2.0 parity series.
 * @typedef {{accountId:string, observed:boolean, display:string, currentId?:string, providerId?:string}} Scope
 * @typedef {{providerId:string, accountId:string}} WorkspaceIdentity
 * @typedef {{id:string,title:string,source:string,messages:Array,branchNode?:string,warnings?:Array}} Conversation
 * @typedef {{id?:string,role:string,content:string,attachments?:Array}} Message
 * @typedef {{key:string,messageId:string,origin:string,name?:string,fileId?:string,sandboxPath?:string}} OriginalReference
 * @typedef {{items:Array,cursor?:string|null,warnings?:Array}} Page
 * IDs and cursors are opaque to the generic layer. Original locators remain
 * provider-owned and must be revalidated against the selected branch/message.
 */
(function(root){
  'use strict';
  const idPattern=/^[a-z][a-z0-9_-]{0,63}$/;
  const knownOperations=Object.freeze(['status','listAll','getChat','readCurrent','observeConversation','getWorkspaceSnapshot','sourceLocation','backgroundPage','libraryInventory','libraryPage','assetLocation','attachmentLocation','conversationLifecycle','resourceRead']);
  // Wire admission is common and independent of adapter names. Continuation
  // operations require a declared start operation; port state still owns leases.
  const wireSpec=Object.freeze({
    status:['CAE_STATUS','status'],list:['CAE_LIST','listAll'],chat:['CAE_GET_CHAT','getChat'],
    current:['CAE_GET_CURRENT_CHAT','observeConversation'],observation:['CAE_OBSERVE_CONVERSATION','observeConversation'],
    workspaceSnapshot:['CAE_CONTEXT','getWorkspaceSnapshot'],backgroundPage:['CAE_BG_PAGE','backgroundPage'],
    conversationLifecycle:['CAE_CONVERSATION_LIFECYCLE','conversationLifecycle'],libraryInventory:['CAE_LIBRARY_INVENTORY','libraryInventory'],
    libraryPage:['CAE_LIBRARY_PAGE','libraryPage'],libraryCancel:['CAE_LIBRARY_CANCEL','libraryPage','libraryInventory'],
    sourceStart:['CAE_SOURCE_START','sourceLocation'],assetStart:['CAE_ASSET_START','assetLocation'],attachmentStart:['CAE_ATTACHMENT_START','attachmentLocation'],
    sourceRead:['CAE_SOURCE_READ','sourceLocation','assetLocation','attachmentLocation'],sourceClose:['CAE_SOURCE_CLOSE','sourceLocation','assetLocation','attachmentLocation'],
    resourceRead:['CAE_RESOURCE_READ','resourceRead'],diagnostics:['CAE_PROVIDER_DIAGNOSTICS','status']
  });
  function allowsWire(descriptor,type,operation=null){
    const spec=operation===null?Object.values(wireSpec).find(x=>x[0]===type):Object.hasOwn(wireSpec,operation)?wireSpec[operation]:null;
    return !!spec&&spec[0]===type&&Array.isArray(descriptor?.operations)&&spec.slice(1).some(x=>descriptor.operations.includes(x));
  }
  function assertFreshRevision(chat,minimum){
    const expected=Date.parse(minimum),actual=Date.parse(chat?.updated);
    if(Number.isFinite(expected)&&(!Number.isFinite(actual)||actual<expected))throw Object.assign(Error('Provider detail is older than the requested observed revision. Refresh and retry.'),{code:'OBSERVATION_STALE'});
    return chat;
  }
  // Bind an admitted resource occurrence to its actual selected path and
  // provider revision. Neither names nor a catalog ID alone authorize bytes.
  const bounded=(x,n=512)=>typeof x==='string'&&x.length>0&&x.length<=n&&!/[\x00-\x1f\x7f]/.test(x);
  function resourceOccurrence(chat,ref){
    if(!bounded(chat?.id)||!bounded(chat?.branchNode)||!bounded(ref?.messageId)||!bounded(ref?.key,4096))return null;
    const same=(a,b)=>['fileId','resourceId','sandboxPath'].every(k=>(a[k]||null)===(b[k]||null));
    const message=(chat.messages||[]).find(m=>(m.attachments||[]).some(a=>(a.messageId||m.id)===ref.messageId&&a.key===ref.key&&same(a,ref)));
    if(!message)return null;
    const at=Date.parse(chat.updated);
    return {version:1,conversationId:chat.id,branchNode:chat.branchNode,providerUpdated:Number.isFinite(at)?new Date(at).toISOString():null,messageId:ref.messageId,key:ref.key,fileId:ref.fileId||null,resourceId:ref.resourceId||null,sandboxPath:ref.sandboxPath||null};
  }
  function verifyResourceOccurrence(chat,ref,expected){
    const actual=resourceOccurrence(chat,ref);
    if(!actual||!expected||Object.keys(actual).length!==Object.keys(expected).length||Object.keys(actual).some(k=>!Object.hasOwn(expected,k)||actual[k]!==expected[k]))throw Object.assign(Error('Resource occurrence or selected revision changed. Export the newly observed branch again.'),{code:'ATTACHMENT_CHANGED'});
    return actual;
  }
  const validAccountKey=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{3,200}$/.test(x);
  function verifiedScope(scope, providerId, expectedAccountId, allowLegacy=false){
    return Boolean(scope?.observed === true && typeof scope.accountId==='string' && scope.accountId.trim() &&
      (scope.providerId===providerId || (allowLegacy && scope.providerId==null)) &&
      (expectedAccountId===undefined || scope.accountId===expectedAccountId));
  }
  function workspaceIdentity(providerId, scope, allowLegacy=false){
    if(typeof providerId!=='string'||!idPattern.test(providerId)||!verifiedScope(scope,providerId,undefined,allowLegacy)||typeof scope.accountId!=='string')return null;
    return Object.freeze({providerId,accountId:scope.accountId});
  }
  function identityKey(identity){
    if(!identity||typeof identity.providerId!=='string'||!idPattern.test(identity.providerId)||typeof identity.accountId!=='string'||!identity.accountId)throw Error('Invalid workspace identity.');
    return JSON.stringify([identity.providerId,identity.accountId]);
  }
  function defineProvider(spec){
    if(!spec||typeof spec.id!=='string'||!idPattern.test(spec.id)||typeof spec.matchesUrl!=='function'||!Array.isArray(spec.hostPatterns)||!spec.hostPatterns.length||!Array.isArray(spec.bridgeFiles)||!Array.isArray(spec.operations)||!spec.operations.includes('status'))throw Error('Invalid provider descriptor.');
    if(new Set(spec.operations).size!==spec.operations.length||spec.operations.some(op=>!knownOperations.includes(op)))throw Error('Unknown or repeated provider operation.');
    const K=root.CAECapabilities;
    if(!K)throw Error('Capability contract must load before provider descriptors.');
    // A descriptor without a declaration may still be used by isolated old
    // fixtures. Its legacy flags cannot establish any executable capability.
    const capabilityDeclaration=K.normalize(spec.capabilityDeclaration||{schema:K.SCHEMA,provider:spec.id,features:{}},
      {provider:spec.id,operations:spec.operations,evidence:spec.capabilityEvidence||{}});
    const capabilities=K.compatibilityFlags(capabilityDeclaration,spec.capabilities||{});
    if(spec.capabilityDeclaration&&Object.keys(capabilities).some(k=>capabilities[k]!==spec.capabilities[k]))throw Error('Capability compatibility declaration mismatch.');
    return Object.freeze({...spec,hostPatterns:Object.freeze([...spec.hostPatterns]),bridgeFiles:Object.freeze([...spec.bridgeFiles]),operations:Object.freeze([...spec.operations]),capabilityDeclaration,capabilities});
  }
  function operationClient(descriptor,getImplementation){
    const result=Object.create(null);
    for(const op of descriptor.operations)result[op]=(...args)=>{
      const impl=getImplementation();
      if(typeof impl?.[op]!=='function')throw Error('Provider operation unavailable: '+op);
      return impl[op](...args);
    };
    return Object.freeze(result);
  }
  function createRegistry(descriptors,legacyId){
    const map=new Map();
    for(const entry of descriptors){const d=defineProvider(entry);if(map.has(d.id))throw Error('Duplicate provider: '+d.id);map.set(d.id,d);}
    const legacy=map.get(legacyId);if(!legacy)throw Error('Legacy provider is not registered.');
    function resolve(url){const candidates=Array.from(map.values()).filter(p=>p.matchesUrl(url));return candidates.length===1?candidates[0]:null;}
    function identityFor(providerId,scope){return map.has(providerId)?workspaceIdentity(providerId,scope,providerId===legacy.id):null;}
    // A tab host identifies an adapter, not an authenticated workspace. A
    // binding must match both; never route new providers through legacy jobs.
    function bind(url,scope,expected){
      const descriptor=resolve(url);
      if(!descriptor)return {ok:false,reason:'unsupported_host'};
      const identity=identityFor(descriptor.id,scope);
      if(!identity)return {ok:false,reason:'unverified_scope'};
      if(expected&&(expected.providerId!==identity.providerId||expected.accountId!==identity.accountId))return {ok:false,reason:'scope_changed'};
      return Object.freeze({ok:true,descriptor,identity,key:identityKey(identity)});
    }
    function clientFor(providerId,getImplementation){
      const d=map.get(providerId);if(!d)throw Error('Unknown provider.');
      return operationClient(d,getImplementation);
    }
    return Object.freeze({legacy,get:id=>map.get(id)||null,list:()=>Array.from(map.values()),
      resolve,identityFor,bind,clientFor,
      isLegacyUrl:(url,options)=>legacy.matchesUrl(url,options)&&Array.from(map.values()).filter(p=>p.matchesUrl(url)).length===1,
      verified:(scope,expectedAccountId)=>verifiedScope(scope,legacy.id,expectedAccountId,true),
      identity:scope=>workspaceIdentity(legacy.id,scope,true),
      legacyApi:getImplementation=>operationClient(legacy,getImplementation)});
  }
  const api=Object.freeze({knownOperations,allowsWire,assertFreshRevision,resourceOccurrence,verifyResourceOccurrence,validAccountKey,verifiedScope,workspaceIdentity,identityKey,defineProvider,operationClient,createRegistry});
  root.ChatArchiveProviderContracts=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis==='object'?globalThis:this);
