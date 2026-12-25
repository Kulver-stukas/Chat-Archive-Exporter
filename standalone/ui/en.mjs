const strings=Object.freeze({handed:'Download requested. Check browser downloads.',retry:'Check the details below and retry.',current:'Current',chats:'Chats',library:'Library',configuration:'Configuration',
 download:'Download',save:'Save to Vault',working:'Working…',unavailable:'Current chat unavailable',
 attention:'Check the connection and reopen the panel.',accepted:'Queued',completed:'Completed',unchanged:'Already saved'})
export const translate=key=>Object.hasOwn(strings,key)?strings[key]:strings.attention
