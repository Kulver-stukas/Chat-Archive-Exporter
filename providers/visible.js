(function(root){'use strict';
 const profiles=[
  {name:'Gemini',origin:'https://gemini.google.com',path:/^\/(?:u\/\d+\/)?(?:app|share)\/[\w-]+\/?$/,selectors:['user-query,model-response','user-query-content,message-content'],
   roles:{'user-query':'user','user-query-content':'user','model-response':'assistant','message-content':'assistant'},
   bodies:{user:'.query-text, .user-query-text',assistant:'message-content, .markdown'}},
  {name:'Grok',origin:'https://grok.com',path:/^\/(?:c|share|chat)\/[\w-]+\/?$/,selectors:['[data-testid="user-message"],[data-testid="assistant-message"]','[data-message-author-role="user"],[data-message-author-role="assistant"]','.message-bubble'],
   roles:{'user-message':'user','assistant-message':'assistant'},bodies:{}}
 ];
 function match(value){
  try{const url=new URL(value);return profiles.find(p=>p.origin===url.origin&&p.path.test(url.pathname));}catch{return null;}
 }
 function readVisible(profile,expected){
  if(location.href!==expected||document.visibilityState!=='visible')throw Error('Return to the original conversation.');
  const visible=e=>{
   if(e.closest('[hidden],[inert],[aria-hidden="true"]'))return false;
   const style=getComputedStyle(e);
   if(style.visibility!=='visible'||style.display==='none')return false;
   if(e.getClientRects().length)return true;
   if(style.display!=='contents')return false;
   const range=document.createRange();range.selectNodeContents(e);
   return range.getClientRects().length>0;
  };
  const {selectors,roles,bodies,name:provider}=profile;
  let nodes=[];
  for(const sel of selectors){
   nodes=Array.from(document.querySelectorAll(sel)).filter(visible);
   if(nodes.length)break;
  }
  if(!nodes.length||nodes.length>3000)throw Error('No reliable visible message list. Load the conversation and try again.');
  const messages=[];let size=0;
  for(const el of nodes){
   if(nodes.some(parent=>parent!==el&&parent.contains(el)))throw Error('Overlapping message containers.');
   const role=roles[el.localName]||roles[el.getAttribute('data-testid')]||el.getAttribute('data-message-author-role')||'unknown';
   const source=(bodies[role]&&el.querySelector(bodies[role]))||el;
   const lines=[],files=[];
   function walk(n){
    if(n.nodeType===3){lines.push(n.textContent);return;}
    if(n.nodeType!==1||n.matches('button,script,style,noscript,template,textarea,input,select,nav,svg,iframe,[role="button"],[aria-hidden="true"],[hidden],[inert],.thoughts-container,model-thoughts')||!visible(n))return;
    if(n.tagName==='IMG'){if(n.alt)files.push(n.alt.slice(0,300));return;}
    if(n.tagName==='PRE'){
     const code=n.innerText,fence='~'.repeat(Math.max(3,...Array.from(code.matchAll(/~+/g),m=>m[0].length+1)));
     lines.push('\n\n'+fence+'\n'+code+'\n'+fence+'\n\n');return;
    }
    if(n.tagName==='BR'){lines.push('\n');return;}
    const block=n.matches('div,p,section,li,tr,h1,h2,h3,h4,blockquote');
    if(block)lines.push('\n');
    if(n.tagName==='LI')lines.push('• ');
    for(const child of n.childNodes)walk(child);
    if(n.tagName==='A'&&/^https?:$/.test(n.protocol)&&!n.search&&!n.username&&!n.password)lines.push(' ('+n.href+')');
    if(n.matches('td,th'))lines.push('\t');
    if(block)lines.push('\n');
   }
   walk(source);
   const text=lines.join('').trim();
   if(role==='assistant'&&text.trim().toLowerCase()===provider.toLowerCase()&&!files.length)
    throw Error('Only an assistant heading was found. Check the visible answer before retrying.');
   if(!text&&!files.length)throw Error('An empty message was detected. Wait for completion.');
   size+=text.length;if(size>8000000)throw Error('Visible snapshot exceeds the text limit.');
   messages.push({role,text,images:files});
  }
  return {messages};
 }
 root.CAEVisibleAdapters=Object.freeze({match,readVisible});
})(globalThis);
