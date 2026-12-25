import {requirePort} from '../contracts/modules.mjs'
import {decide,sameScope} from '../contracts/archive-policy.mjs'

// Fresh admission only. Accepted durable writes reconcile via storage receipts.
export function createBackground(ports) {
  const {readState,resolve,capture,publish}=requirePort("background",ports)
  async function inspect(ref) {
    const item = await resolve(ref)
    if (!sameScope(item?.scope,ref.scope) || item.domain!==ref.domain || item.id!==ref.id)
      return {allowed:false,reason:'IDENTITY_CHANGED'}
    const {policy,activation}=await readState(ref.scope)
    return {...decide(policy,item,activation),item,revision:policy?.revision}
  }
  return Object.freeze({
    async enqueue(ref) {
      const {allowed,reason,revision}=await inspect(ref)
      return allowed ? {allowed,job:{ref:structuredClone(ref),revision}} : {allowed,reason}
    },
    async execute(job) {
      const {ref,revision}=structuredClone(job)
      async function check() {
        const state=await inspect(ref)
        if (!state.allowed || state.revision!==revision)
          throw new Error(state.allowed?'REPLAN':state.reason)
        return state.item
      }
      const item=await check()
      const record=await capture(item,check)
      await check()
      // The storage implementation repeats check while holding its writer guard.
      return publish(item,record,check)
    }
  })
}
