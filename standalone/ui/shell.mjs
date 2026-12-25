import {primary,requirePort} from '../contracts/modules.mjs'

// The host owns panel navigation, browser APIs and scoped transport.
export function mount(root,{bridge,scope,t,open,surface,settled,chats=false}){
  requirePort('bridge',bridge)
  if(!['popup','panel','tab'].includes(surface))throw Error('INVALID_SURFACE')
  const doc=root.ownerDocument,nav=doc.createElement('nav'),status=doc.createElement('output')
  root.replaceChildren(nav)
  function button(parent,key,action,enabled){
    const b=doc.createElement('button')
    b.type='button'
    b.textContent=t(key)
    b.disabled=!enabled
    b.addEventListener('click',action)
    parent.append(b)
    return b
  }
  for(const screen of primary)button(nav,screen,()=>open(screen),screen==='current'||screen==='chats'&&chats)
  let busy=false,active=true
  async function request(action){
    if(busy||!active)return
    busy=true
    save.disabled=download.disabled=true
    status.textContent=t('working')
    const requestId=crypto.randomUUID()
    try{
      const reply=await bridge.request({version:1,scope,requestId,screen:'current',action})
      if(!active)return
      if(reply.version!==1||reply.requestId!==requestId||reply.screen!=='current')throw Error('INVALID_REPLY')
      if(action==='view'){
        save.disabled=reply.model.save!==true
        download.disabled=reply.model.download!==true
        status.textContent=download.disabled?t('unavailable'):''
      }else{
        status.textContent=t(reply.model.state)
        save.disabled=initial.save
        download.disabled=initial.download
      }
    }catch{if(active)status.textContent=t('attention')}
    finally{busy=false;if(active&&action!=='view')settled?.()}
  }
  const download=button(root,'download',()=>request('download'),false)
  const save=button(root,'save',()=>request('save'),false)
  root.append(status)
  const initial={}
  const ready=request('view').then(()=>{initial.save=save.disabled;initial.download=download.disabled})
  return {ready,dispose(){active=false;root.replaceChildren()}}
}
