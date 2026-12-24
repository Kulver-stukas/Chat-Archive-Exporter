/* Bounded original-file transfers for current-conversation downloads.
 * Authentication and original URL resolution stay inside the content bridge. */
(function(root){
  'use strict';
  const LIMITS=Object.freeze({maxFileBytes:25*1024*1024,maxTotalBytes:100*1024*1024,maxFiles:2000});
  function plan(chat,selection,preparedFiles=null,mode='stream',{requireOccurrence=false}={}){
    const records=preparedFiles??root.ChatArchiveExportSelection.attachments(chat,selection);
    if(records.length>LIMITS.maxFiles)throw Object.assign(Error('Too many attachments. Select fewer messages.'),{code:'SELECTION_INVALID'});
    const used={uploaded:new Set(),generated:new Set()};
    const resources=mode==='catalog'?new Map(root.CAEResourceCatalog.merge(chat.resources||[]).map(r=>[r.id,r])):null;
    return records.map(a=>{
      const origin=a.origin==='uploaded'?'uploaded':'generated';
      const occurrence=root.ChatArchiveProviderContracts?.resourceOccurrence(chat,a)||null;
      const resource=resources?.get(a.resourceId),allowed=resource?.requestable&&!resource.identityConflict&&resource.placements.some(p=>p.chatId===chat.id&&p.messageId===a.messageId);
      const name=root.ChatArchivePaths.sourceFilename(resource?.representation==='extracted_text'?a.name+'.extracted.txt':a.name,a.fileId||a.key,resource?.representation==='extracted_text'?'text/plain':a.mediaClass==='audio'?null:a.mimeType,used[origin]);
      const path='attachments/'+(origin==='uploaded'?'Uploaded':'Generated')+'/'+name;
      return {...a,conversationId:chat.id,...(occurrence?{occurrence}:{}),path,localPath:path,...(mode==='none'||requireOccurrence&&!occurrence?{catalogOnly:true}:{}),...(resources?{resource:allowed&&!a.catalogOnly&&(!requireOccurrence||occurrence)?resource:null,sizeBytes:allowed?(resource.representation==='original'?resource.size:null):a.sizeBytes}: {})};
    });
  }
  function result(a,extra={}){return {key:a.key,keys:a.keys||[a.key],name:a.name,origin:a.origin,
    fileId:a.fileId||null,messageId:a.messageId||null,messageIds:a.messageIds||[a.messageId].filter(Boolean),
    ...(a.resourceId?{resourceId:a.resourceId}:{}),...(a.catalogOnly?{catalogOnly:true}:{}),
    status:'unavailable',localPath:null,bytes:0,sha256:null,expectedBytes:Number.isFinite(a.sizeBytes)?a.sizeBytes:null,...extra};}
  const imageExtensions={'image/png':'.png','image/jpeg':'.jpg','image/gif':'.gif','image/webp':'.webp',
    'image/avif':'.avif','image/bmp':'.bmp','image/tiff':'.tiff','image/svg+xml':'.svg','image/x-icon':'.ico','image/vnd.microsoft.icon':'.ico'};
  function imageExtension(bytes,mime){
    const ascii=(offset,len)=>String.fromCharCode(...bytes.subarray(offset,offset+len));
    if(bytes.length>=8&&bytes[0]===137&&ascii(1,3)==='PNG'&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10)return '.png';
    if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return '.jpg';
    if(ascii(0,6)==='GIF87a'||ascii(0,6)==='GIF89a')return '.gif';
    if(ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP')return '.webp';
    if(ascii(4,4)==='ftyp'&&['avif','avis'].includes(ascii(8,4)))return '.avif';
    if(ascii(0,2)==='BM')return '.bmp';
    if(ascii(0,4)==='II*\x00'||ascii(0,4)==='MM\x00*')return '.tiff';
    if(bytes.length>=4&&bytes[0]===0&&bytes[1]===0&&bytes[2]===1&&bytes[3]===0)return '.ico';
    return imageExtensions[String(mime||'').toLowerCase().split(';')[0].trim()]||null;
  }
  function finalPath(a,bytes,mime,reservedPaths,audio){
    const slash=a.localPath.lastIndexOf('/')+1,dir=a.localPath.slice(0,slash),old=a.localPath.slice(slash);
    let name=old;
    if(audio){
      name=root.ChatArchivePaths.audioFilename(old,audio);
    }else if(a.mediaClass==='image'||a.mediaClass==='audio'||a.mimeType==='audio_asset_pointer'){
      const ext=a.mediaClass==='image'?imageExtension(bytes,mime):null;
      if(!ext&&/^(?:text\/html|application\/(?:problem\+)?json)(?:;|$)/i.test(mime||''))
        throw Object.assign(Error('Media original returned an HTML or JSON response.'),{code:'ATTACHMENT_INVALID_CONTENT'});
      const suffix=old.match(/\.[a-z0-9]{1,8}$/i)?.[0]?.toLowerCase();
      if(ext && suffix!==ext && !(ext==='.jpg'&&suffix==='.jpeg') && !(ext==='.tiff'&&suffix==='.tif'))
        name=old.replace(/\.(?:png|jpe?g|gif|webp|avif|bmp|tiff?|svg|ico)$/i,'')+ext;
    }
    if(name===old)return a.localPath;
    const used=new Set(reservedPaths.filter(p=>p!==a.localPath&&p.startsWith(dir)).map(p=>p.slice(slash).toLowerCase()));
    return dir+root.ChatArchivePaths.sourceFilename(name,a.fileId||a.key,null,used);
  }
  async function receive(a,{transport,readResource,maxBytes,cancelled=()=>false,progress=()=>{},reservedPaths=[]}){
    let bytes=0,chunks=[];
    const cap=Math.min(LIMITS.maxFileBytes,Number(maxBytes));
    try{
      if(cancelled())throw Object.assign(Error('Stopped by the user.'),{code:'CANCELLED'});
      if(a.catalogOnly)throw Object.assign(Error('Catalog resource has no verified message-bound transfer route.'),{code:'ATTACHMENT_UNAVAILABLE'});
      if(readResource){
        const r=a.resource;if(!r||!r.requestable||r.identityConflict)throw Object.assign(Error('Resource representation unavailable.'),{code:'ATTACHMENT_UNAVAILABLE'});
        const limit=Math.min(cap,root.CAEConversationPackage.MAX_ITEM);
        if(!(limit>0)||['original','observed_output'].includes(r.representation)&&(!Number.isSafeInteger(r.size)||r.size>limit))throw Object.assign(Error('Resource exceeds transfer budget.'),{code:'ATTACHMENT_LIMIT'});
        const payload=await readResource(a.occurrence?{...r,occurrence:a.occurrence}:r),data=root.CAEConversationPackage.decode(r,payload);bytes=data.length;
        if(cancelled())throw Object.assign(Error('Stopped by the user.'),{code:'CANCELLED'});
        if(bytes>limit)throw Object.assign(Error('Resource exceeds transfer budget.'),{code:'ATTACHMENT_LIMIT'});
        return {blob:new Blob([data],{type:r.representation==='extracted_text'?'text/plain':r.mime||'application/octet-stream'}),result:result(a,{status:'saved',representation:r.representation,localPath:a.localPath,bytes,sha256:root.ChatArchiveHash.hex(data)})};
      }
      if(!a.fileId&&!a.sandboxPath)throw Object.assign(Error('No downloadable original reference was provided.'),{code:'ATTACHMENT_UNAVAILABLE'});
      if(!(cap>0)||Number.isFinite(a.sizeBytes)&&a.sizeBytes>cap)
        throw Object.assign(Error('Original exceeds the remaining export limit (25 MiB per file, 100 MiB total).'),{code:'ATTACHMENT_LIMIT'});
      const started=await transport.start({attachment:{key:a.key,fileId:a.fileId||null,sandboxPath:a.sandboxPath||null,
        conversationId:a.conversationId,messageId:a.messageId,...(a.occurrence?{occurrence:a.occurrence}:{})},maxBytes:cap});
      while(true){
        if(cancelled())throw Object.assign(Error('Stopped by the user.'),{code:'CANCELLED'});
        const part=await transport.read();
        if(part.done){if(part.totalBytes!==bytes)throw Error('Final attachment byte count mismatch.');break;}
        const data=root.ChatArchiveSources.decode(part.base64,part.byteLength);bytes+=data.byteLength;
        if(bytes>cap)throw Object.assign(Error('Original exceeded the transfer limit.'),{code:'ATTACHMENT_LIMIT'});
        chunks.push(data);progress(bytes);
      }
      if(cancelled())throw Object.assign(Error('Stopped by the user.'),{code:'CANCELLED'});
      const blob=new Blob(chunks,{type:typeof started?.contentType==='string'?started.contentType:'application/octet-stream'});
      chunks=[];
      const data=new Uint8Array(await blob.arrayBuffer());
      const responseMime=started?.contentType||null,providerMime=a.mimeType?.includes('/')?a.mimeType:null;
      const audio=a.mediaClass==='image'?null:root.ChatArchivePaths.audioFormat(data,responseMime,providerMime);
      const sha256=root.ChatArchiveHash.hex(data),localPath=finalPath(a,data,responseMime,reservedPaths,audio);
      return {blob,result:result(a,{status:'saved',localPath,bytes,sha256,
        ...(audio||a.mediaClass==='audio'||a.mimeType==='audio_asset_pointer'?{responseMime,providerMime,detectedFormat:audio?.extension.slice(1)||null,detectionBasis:audio?.basis||null}:{}),
        sizeMatches:Number.isFinite(a.sizeBytes)?bytes===a.sizeBytes:null,
        ...(Number.isFinite(a.sizeBytes)&&bytes!==a.sizeBytes?{warning:'Actual original size differs from provider metadata.'}:{})})};
    }catch(e){e.receivedBytes=bytes;throw e;}
    finally{chunks=[];await (readResource?Promise.resolve():transport.close()).catch(()=>{});}
  }
  root.ChatArchiveManualAttachments={limits:mode=>mode==='catalog'?root.CAEConversationPackage.LIMITS:LIMITS,LIMITS,plan,result,receive};
  if(typeof module!=='undefined'&&module.exports)module.exports=root.ChatArchiveManualAttachments;
})(globalThis);
