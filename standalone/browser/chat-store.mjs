import {dimensions,sameScope} from '../contracts/archive-policy.mjs'

export function chatStore(db=globalThis.CAEWriterCoordinator.browser,locks=navigator.locks){
  function key(scope){
    if(!sameScope(scope,scope))throw Error('INVALID_SCOPE')
    return 'standalone.chats.v1.'+JSON.stringify(dimensions.map(k=>scope[k]))
  }
  return Object.freeze({
    read:scope=>db.transact('readonly',s=>s.get(key(scope))),
    write:(scope,row)=>db.transact('readwrite',s=>s.put(row,key(scope))),
    lock:(scope,fn)=>locks.request(key(scope),fn),
    worker:(scope,fn)=>locks.request(key(scope)+'.worker',{ifAvailable:true},
      token=>token?fn():{state:'busy'})
  })
}
