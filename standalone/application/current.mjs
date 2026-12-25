import {requirePort} from '../contracts/modules.mjs'
import {sameScope} from '../contracts/archive-policy.mjs'

// A missing vault must not disable download. Concrete adapters own tab and root pins.
export function currentController({provider,storage,renderer}) {
  requirePort('provider',provider)
  requirePort('storage',storage)
  requirePort('renderer',renderer)
  async function view({scope}){
    const capabilities=await provider.capabilities(scope)
    if(capabilities?.current!==true)return {download:false,save:false}
    const descriptor=await storage.descriptor(scope)
    return {download:true,save:descriptor?.writable===true && sameScope(scope,descriptor.scope)}
  }
  const run=action=>async ctx=>{
    const state=await view(ctx)
    if(!state[action])throw Error('UNAVAILABLE')
    await ctx.check()
    const result=await provider.observeCurrent(ctx.scope,action,ctx.check)
    await ctx.check()
    if(!sameScope(ctx.scope,result?.scope)||!result.observation)throw Error('INVALID_OBSERVATION')
    const receipt=await (action==='save'?storage.saveCurrent(result.observation,ctx):renderer.download(result.observation,ctx))
    if(!receipt || !['accepted','completed','unchanged'].includes(receipt.state))throw Error('UNCONFIRMED')
    return {state:receipt.state}
  }
  return Object.freeze({view,save:run('save'),download:run('download')})
}
