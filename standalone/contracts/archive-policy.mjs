// Trusted adapters supply scoped canonical IDs, complete classifications and ancestry.
// This module evaluates automatic collection only. It has no activation side effects.
export const dimensions = Object.freeze(['vault','provider','account','workspace'])
export const rules = Object.freeze(['chats','groups','objects','types','settings','sections'])
const token = s => typeof s === 'string' && !!s.trim() && s.length <= 1024 && !/[\x00-\x1f]/.test(s)
const ids = a => Array.isArray(a) && a.every(token) && new Set(a).size === a.length
const scoped = s => s && dimensions.every(k => Object.hasOwn(s,k) && token(s[k]))
export const sameScope = (a,b) => Boolean(scoped(a) && scoped(b) && dimensions.every(k => a[k] === b[k]))
const check = (ok,code) => { if (!ok) throw new Error(code) }
const exact = (o,keys) => o && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o,k))
const table = o => exact(o,rules) && rules.every(k => ids(o[k]))
export function validate(policy) {
  check(exact(policy,['schema','scope','revision','mode','from','included','excluded']) &&
    policy.schema === 'cae.archive-policy.v2' && scoped(policy.scope) && exact(policy.scope,dimensions) &&
    Number.isSafeInteger(policy.revision) && policy.revision >= 1 &&
    ['except','selected'].includes(policy.mode) &&
    (policy.from === null || (Number.isSafeInteger(policy.from) && policy.from >= 0)) &&
    table(policy.included) && table(policy.excluded),'INVALID_POLICY')
  return policy
}
export function fresh(scope) {
  const empty = () => Object.fromEntries(rules.map(key => [key,[]]))
  return validate({schema:'cae.archive-policy.v2',scope:{...scope},revision:1,mode:'except',
    from:null,included:empty(),excluded:empty()})
}
export function edit(policy,{scope,revision,group,id,exclude}) {
  validate(policy)
  check(sameScope(scope,policy.scope) && revision===policy.revision,'STALE_POLICY')
  check(rules.includes(group) && token(id) && typeof exclude==='boolean','INVALID_RULE')
  const set = new Set(policy.excluded[group])
  if (set.has(id)===exclude) return policy
  if(exclude) set.add(id)
  else set.delete(id)
  return validate({...policy,revision:revision+1,excluded:{...policy.excluded,[group]:[...set].sort()}})
}
const deny = reason => ({allowed:false,reason})
export function decide(policy,item,activation) {
  try { validate(policy) } catch { return deny('INVALID_POLICY') }
  if (!sameScope(policy.scope,item?.scope) || !sameScope(policy.scope,activation?.scope)) return deny('SCOPE')
  if (activation.enabled!==true) return deny('DISABLED')
  if (activation.revision!==policy.revision) return deny('STALE_POLICY')
  if (!token(item.id) || item.supported!==true || item.archiveSafe!==true) return deny('UNSUPPORTED')
  let targets
  switch(item.domain) {
    case 'chat':
      if (!ids(item.groups)) return deny('UNKNOWN_GROUPS')
      targets={chats:[item.id],groups:item.groups}
      break
    case 'library':
      if (!ids(item.aliases) || !ids(item.types) || !item.types.length || item.resolved!==true)
        return deny('UNRESOLVED_RESOURCE')
      targets={objects:[item.id,...item.aliases],types:item.types}
      break
    case 'configuration':
      if (!token(item.section) || !ids(activation.safeSections) || !activation.safeSections.includes(item.section) ||
          ['memory','account_memory','project_memory','credentials','secrets'].includes(item.section))
        return deny('UNSAFE_SECTION')
      targets={settings:[item.id],sections:[item.section]}
      break
    default: return deny('UNKNOWN_DOMAIN')
  }
  const match = table => Object.entries(targets).find(([key,values]) => values.some(v=>table[key].includes(v)))
  const source={chats:'item',groups:'group',objects:'item',types:'type',settings:'item',sections:'section'}
  const reasons=Object.entries(targets).flatMap(([key,values])=>
    [...new Set(values)].filter(id=>policy.excluded[key].includes(id)).map(id=>({key,id,source:source[key]})))
  if (reasons.length) return {...deny('EXCLUDED_'+reasons[0].key.toUpperCase()),
    exclusion:{excluded:true,source:reasons[0].source,reasons}}
  if (policy.mode==='selected' && !match(policy.included)) return deny('NOT_SELECTED')
  if (policy.from!==null && (!Number.isSafeInteger(item.createdMs) || item.createdMs<policy.from))
    return deny('OUTSIDE_WINDOW')
  return {allowed:true,reason:'ELIGIBLE'}
}
