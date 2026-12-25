import {sameScope} from './archive-policy.mjs'
export const primary=Object.freeze(['current','chats','library','configuration'])
export const health=Object.freeze(['healthy','working','waiting','paused','attention','failed'])
export const commands=Object.freeze(Object.fromEntries(Object.entries({
  current:['view','download','save'], chats:['view','save','excludeChat','excludeGroup'],
  library:['view','save','excludeObject','excludeType'], configuration:['view','save','excludeSetting','excludeSection'],
  monitor:['view','pause','resume'], settings:['view','apply','connect','reconnect'],
  maintenance:['view','inspect','report'],trash:['view']
}).map(([k,v])=>[k,Object.freeze(v)])))
export const ports=Object.freeze({
  provider:Object.freeze(['capabilities','observeCurrent']),
  storage:Object.freeze(['descriptor','saveCurrent']),
  renderer:Object.freeze(['download']),
  background:Object.freeze(['readState','resolve','capture','publish']),
  bridge:Object.freeze(['request'])
})
export function requirePort(name,port){
  if(!Object.hasOwn(ports,name)||!ports[name].every(method=>typeof port?.[method]==='function'))
    throw Error('INVALID_PORT')
  return port
}
export function createRouter({context,controllers}){
  return async function dispatch({version,scope,screen,action,requestId}){
    if(version!==1||!Object.hasOwn(commands,screen)||!commands[screen].includes(action)||
       typeof requestId!=='string'||!requestId.trim()||requestId.length>128)throw Error('INVALID_INTENT')
    const handler=controllers[screen]?.[action]
    if(typeof handler!=='function')throw Error('UNAVAILABLE')
    const expected=structuredClone(scope)
    const check=async()=>{if(!sameScope(expected,await context()))throw Error('SCOPE_CHANGED')}
    await check()
    const model=await handler({scope:structuredClone(expected),requestId,check})
    await check()
    return {version,requestId,screen,model}
  }
}
