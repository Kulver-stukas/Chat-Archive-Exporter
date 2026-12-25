import {decide,edit,fresh,sameScope,validate} from '../contracts/archive-policy.mjs'
import {createBackground} from './background.mjs'

const requireThat=(ok,reason)=>{if(!ok)throw Error(reason)}
const copy=structuredClone
const stats=()=>({eligible:0,excluded:0,restricted:0,unavailable:0})
function classify(scope,policy,items){
  const counts=stats(),ids=new Set(),accepted=[]
  for(const item of items){
    requireThat(item?.domain==='chat'&&sameScope(scope,item.scope),'SCOPE_CHANGED')
    requireThat(!ids.has(item.id),'DUPLICATE_CHAT')
    ids.add(item.id)
    const result=decide(policy,item,{scope,revision:policy.revision,enabled:true})
    if(result.allowed){counts.eligible++;accepted.push(item.id)}
    else if(result.exclusion)counts.excluded++
    else if(['NOT_SELECTED','OUTSIDE_WINDOW'].includes(result.reason))counts.restricted++
    else counts.unavailable++
  }
  return {counts,accepted}
}

// The store serializes mutations across extension contexts. Never store titles,
// observations or messages. The writer owns recovery once it accepts an intent.
export function chatsController(bound,store){
  const scope=copy(bound)
  const initial=fresh(scope)
  requireThat(scope.vault!=='disconnected','DISCONNECTED')
  const locked=fn=>store.lock(scope,async()=>{
    const row=await store.read(scope)
    const s=row===undefined?{policy:copy(initial),mode:'off',queue:[],counts:stats(),cycle:0}:row
    requireThat(sameScope(scope,validate(s.policy).scope)&&['off','running','paused'].includes(s.mode)
      &&Array.isArray(s.queue)&&Number.isSafeInteger(s.cycle),'INVALID_STATE')
    return fn(s)
  })
  const view=s=>copy({policy:s.policy,mode:s.mode,queued:s.queue.length,counts:s.counts,cycle:s.cycle,progress:s.progress||{},lastScan:s.lastScan||0})
  const save=async s=>{await store.write(scope,s);return view(s)}
  function check(s,revision){
    requireThat(s.policy.revision===revision,'STALE_POLICY')
  }
  function change(s,revision,policy,mode){
    check(s,revision)
    requireThat(sameScope(scope,policy.scope),'SCOPE_CHANGED')
    s.policy=validate({...policy,revision:revision+1})
    s.mode=mode
    s.progress={}
    s.lastScan=0
    s.queue=[]
    s.counts=stats()
    return save(s)
  }
  const readState=()=>locked(s=>({policy:copy(s.policy),activation:{scope:copy(scope),
    enabled:s.mode==='running',revision:s.policy.revision}}))
  return Object.freeze({
    view:()=>locked(view),
    defer:revision=>locked(s=>{
      check(s,revision)
      if(s.queue.length){s.queue.shift();s.progress.deferred++}
      return save(s)
    }),
    preview(draft,items){
      requireThat(sameScope(scope,validate(draft).scope),'SCOPE_CHANGED')
      return classify(scope,draft,items).counts
    },
    apply(draft){
      const next=copy(validate(draft))
      return locked(s=>change(s,next.revision,next,'running'))
    },
    exclude({revision,group,id,exclude}){
      requireThat(['chats','groups'].includes(group),'INVALID_RULE')
      return locked(s=>{
        const next=edit(s.policy,{scope,revision,group,id,exclude})
        return next===s.policy?view(s):change(s,revision,next,s.mode)
      })
    },
    pause:revision=>locked(s=>{
      requireThat(s.mode==='running','NOT_RUNNING')
      return change(s,revision,s.policy,'paused')
    }),
    resume:revision=>locked(s=>{
      requireThat(s.mode==='paused','NOT_PAUSED')
      return change(s,revision,s.policy,'running')
    }),
    // Caller supplies one complete, de-duplicated inventory, never a partial page.
    async scan({revision,cycle,complete,items}){
      requireThat(complete===true&&Array.isArray(items),'INCOMPLETE_SCAN')
      const snapshot=copy(items)
      return locked(s=>{
        check(s,revision)
        requireThat(s.mode==='running'&&s.cycle===cycle&&!s.queue.length,'SCAN_BLOCKED')
        const result=classify(scope,s.policy,snapshot)
        s.counts=result.counts
        const pending=new Set(result.accepted)
        s.progress={completed:0,unchanged:0,deferred:0,stable:0}
        s.queue=[]
        s.versions=Object.create(null)
        s.confirmed=s.confirmed||{}
        for(const x of snapshot){
          if(!pending.has(x.id))continue
          const key='id:'+x.id
          const version=Number.isSafeInteger(x.stamp)?JSON.stringify([x.stamp,x.groups,x.archived]):null
          if(version&&s.confirmed[key]===version&&s.cycle%12!==0){s.progress.stable++;continue}
          s.versions[key]=version
          s.queue.push(x.id)
        }
        s.lastScan=Date.now()
        s.cycle++
        return save(s)
      })
    },
    // Keep the head until confirmed. After a crash the writer must reconcile
    // its durable receipt or pending stage before attempting another write.
    runOne(ports){
      return store.worker(scope,async()=>{
        const job=await locked(s=>s.mode==='running'&&s.queue.length?
          {revision:s.policy.revision,ref:{scope:copy(scope),domain:'chat',id:s.queue[0]}}:null)
        if(!job)return {state:'idle'}
        const engine=createBackground({readState,resolve:ports.resolve,capture:ports.capture,
          publish:async(item,record,recheck)=>{
            await recheck()
            return locked(async s=>{
              check(s,job.revision)
              requireThat(s.mode==='running'&&s.queue[0]===job.ref.id,'REPLAN')
              // Re-resolve membership inside the policy lock without re-entering it.
              const guard=async()=>{
                const now=await ports.resolve(copy(job.ref))
                requireThat(now?.domain==='chat'&&now.id===job.ref.id&&decide(s.policy,now,
                  {scope,revision:job.revision,enabled:true}).allowed,'REPLAN')
              }
              await guard()
              const result=await ports.publish(item,record,guard)
              requireThat(['completed','unchanged'].includes(result?.state),'UNCONFIRMED')
              const key='id:'+job.ref.id
              s.confirmed[key]=s.versions[key]
              s.progress[result.state]++
              s.queue.shift()
              await save(s)
              return {state:result.state}
            })
          }})
        try{return await engine.execute(job)}
        catch(error){
          // A provider-side move may make the head ineligible even without
          // a policy edit. Drop only that unaccepted ref, never a write error.
          if(!['EXCLUDED_GROUPS','EXCLUDED_CHATS','OUTSIDE_WINDOW','NOT_SELECTED','REPLAN'].includes(error.message))throw error
          return locked(async s=>{
            if(s.policy.revision!==job.revision||s.queue[0]!==job.ref.id)throw error
            const current=await ports.resolve(copy(job.ref))
            requireThat(current?.id===job.ref.id&&current.domain==='chat','IDENTITY_CHANGED')
            const decision=decide(s.policy,current,{scope,revision:job.revision,enabled:true})
            if(!decision.exclusion&&!['OUTSIDE_WINDOW','NOT_SELECTED'].includes(decision.reason))throw error
            s.queue.shift()
            s.counts.eligible--
            s.counts[decision.exclusion?'excluded':'restricted']++
            await save(s)
            return {state:'skipped',reason:decision.reason}
          })
        }
      })
    }
  })
}
