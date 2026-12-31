/* ChatGPT raw active-branch JSON -> legacy normalized conversation records.
 * Provider-private message/reference syntax never enters the common renderer.
 */
(function(root){
  'use strict';
  const {asString,iso,outsideCode}=root.ChatArchiveMarkdownPrimitives||require('../../lib/markdown-primitives.js');
  const {safeSandboxPath,mapSandboxLinks}=root.ChatArchiveChatGPTMarkdownProfile||require('./markdown-profile.js');
  const OPEN = '\uE200';
  const SEP = '\uE202';
  const CLOSE = '\uE201';

  const F=()=>root.CAEArtifactObservation||(typeof require==='function'?require('../../contracts/artifact-observation.js'):null);
  const textKinds=new Set(['text','multimodal_text','input_text','output_text','transcription','transcript','reasoning_recap','code','execution_output']);
  const mediaKinds=new Set(['image_asset_pointer','audio_asset_pointer','file','file_asset_pointer','video_frame']);
  const excludedKinds=new Set(['thinking','redacted_thinking','analysis','system','developer','memory','hidden','internal']);
  const partKind=p=>p?.content_type!=null&&p?.type!=null&&p.content_type!==p.type?'ambiguous_part_type':p?.content_type??p?.type??null;
  const excludedPart=p=>!!p&&typeof p==='object'&&(p.is_visually_hidden_from_conversation===true||p.metadata?.is_visually_hidden_from_conversation===true||p.visibility!=null&&p.visibility!=='user_visible'||(excludedKinds.has(p.content_type)||excludedKinds.has(p.type)));
  const fixtureKind='cae_fixture_visible_label';
  function fragmentFor(part,ordinal,fragments){
    const f=F();let disposition='unresolved',reason='unsupported_part',label;
    if(excludedPart(part)){disposition='excluded';reason='policy_excluded';}
    else if(partKind(part)===fixtureKind){
      reason=typeof part?.label==='string'&&part.label.length>76?'size_limit':'not_admitted';
      // Deliberately synthetic allowlist, not a claim about a live provider shape.
      if(part.visibility==='user_visible'&&Object.keys(part).every(k=>['content_type','type','visibility','label'].includes(k))&&f.fixtureLabel(part.label)){disposition='retained';reason='no_decoder';label=part.label;}
    }else if(!part||typeof part!=='object')reason='invalid_part';
    f.pushSourceFragment(fragments,ordinal,disposition,reason,label);
    const text=disposition==='excluded'?'':f.FRAGMENT_NOTICE;return {body:text,text};
  }
  const voiceKind='real_time_user_audio_video_asset_pointer';
  const transcript=p=>partKind(p)==='audio_transcription'&&typeof p.text==='string'&&p.text.trim()&&!excludedPart(p);
  function partToMd(part,ordinal,fragments,budget,separator='\n') {
    if(++budget.count>20000||ordinal.length>16)throw Object.assign(Error('Source part traversal limit.'),{code:'OBSERVATION_LIMIT'});
    if(typeof part==='string')return {body:part,text:part};
    if(!part||typeof part!=='object'||excludedPart(part))return fragmentFor(part,ordinal,fragments);
    const kind=partKind(part);
    if(kind==='audio_transcription')return transcript(part)?{body:part.text,text:part.text}:fragmentFor(part,ordinal,fragments);
    if(kind===voiceKind&&budget.voiceText&&part.audio_asset_pointer?.content_type==='audio_asset_pointer'&&
       !part.video_container_asset_pointer&&!part.frames_asset_pointers?.length)
      return {body:'[Voice recording · original not embedded]',text:''};
    if(kind!==null&&!textKinds.has(kind)&&!mediaKinds.has(kind))return fragmentFor(part,ordinal,fragments);
    const media=kind==='audio_asset_pointer'||part.audio_asset_pointer?'Audio':kind==='video_frame'||part.video_frame?'Video frame':kind==='image_asset_pointer'||part.asset_pointer||part.image_url?'Image':null;
    if(media)return {body:'['+media+' omitted: binary media is not included]',text:''};
    if(mediaKinds.has(kind))return {body:'',text:''};
    // Nested arrays are the ordered representation, even with an empty primary
    // text field. Distinct alternate representations are not concatenated twice.
    const nested=Array.isArray(part.parts)?part.parts:Array.isArray(part.content)?part.content:Array.isArray(part)?part:null;
    if(nested){const rows=nested.map((v,i)=>partToMd(v,[...ordinal,i],fragments,budget));
      const body=rows.map(x=>x.body).filter(Boolean).join(separator),text=rows.map(x=>x.text).filter(Boolean).join(separator);
      if(body||text||nested.length)return {body,text};}
    for(const key of ['text','content','transcription','transcript','input_text'])if(typeof part[key]==='string')return {body:part[key],text:part[key]};
    if(nested)return {body:'',text:''};
    return fragmentFor(part,ordinal,fragments);
  }

  function selectedDIL(message){
    return Object.entries(message.metadata||{}).map(([key,value])=>({version:/^model_dil_v(\d+)$/.exec(key)?.[1],value}))
      .filter(x=>x.version&&typeof x.value?.fallbackMarkdown==='string'&&x.value.fallbackMarkdown.trim())
      .sort((a,b)=>Number(b.version)-Number(a.version))[0]?.value||null;
  }
  // Preserve authored material as inert source. Never copy appData, runtime
  // results, transport URLs or tool context into a document.
  function dilSource(message,rows) {
    const v=message.metadata?.model_dil_v2;
    if(!v||message.author?.role!=='assistant')return null;
    const source=rows.map(r=>r.body).join('\n\n');
    let svg=false;
    outsideCode(source,s=>{if(/<svg(?:\s|>)/i.test(s))svg=true;return s;});
    if(!svg&&!v.code)return null;
    const title=svg?'DIL v2 · inline SVG':'DIL v2 · layout';
    let text;
    try{
      text=JSON.stringify({source,code:v.code,constants:v.constants});
      if(text.length>262144||/https?:[^"\s]*(?:[?&](?:sig|token|key|x-amz-signature)=)|"(?:access_token|authorization|cookie|assetToken)"\s*:/i.test(text))text=null;
    }catch{text=null;}
    const marker='['+title+' · '+(text?'static projection':'source unavailable')+']';
    const fallback=(typeof v.fallbackMarkdown==='string'&&v.fallbackMarkdown.trim())||
      outsideCode(source,s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'));
    const prefix=svg?source.slice(0,source.search(/<svg(?:\s|>)/i)).trim():'';
    const at=prefix&&fallback.startsWith(prefix)?prefix.length:0;
    return {body:[fallback.slice(0,at),marker,fallback.slice(at)].filter(Boolean).join('\n\n'),
      block:{type:'native_document',kind:'dil_v2',title,format:'source',text,
       nativeEvidence:{providerRevision:null,representation:text?'observed_text':'metadata_only',original:'not_implemented',reason:text?null:'CONTENT_UNAVAILABLE'}}};
  }
  function inspectPayload(message){
    const content=message.content||{},fragments=[],budget={count:0};let rows;
    budget.voiceText=Array.isArray(content.parts)&&content.parts.some(p=>p&&typeof p==='object'&&transcript(p));
    if(partKind(content)==='audio_transcription')rows=[partToMd(content,[0],fragments,budget)];
    else if(excludedPart(content)||partKind(content)!==null&&!textKinds.has(partKind(content))&&!mediaKinds.has(partKind(content)))rows=[fragmentFor(content,[0],fragments)];
    else {const nested=Array.isArray(content.parts)?content.parts:Array.isArray(content.content)?content.content:null;
      rows=nested?.length?nested.map((p,i)=>partToMd(p,[i],fragments,budget)): [partToMd(content,[0],fragments,budget)];}
    const dil=!fragments.length&&dilSource(message,rows);
    if(dil)return {body:dil.body,text:dil.body,fragments,dil:dil.block};
    const fallback=selectedDIL(message)?.fallbackMarkdown;
    // A known alternate Markdown projection may be used only when no nested
    // ambiguity or policy exclusion was observed in the ordered source.
    if(!fragments.length&&typeof fallback==='string'&&fallback.trim())return {body:fallback.trim(),text:fallback.trim(),fragments};
    return {body:rows.map(x=>x.body).filter(Boolean).join('\n\n').trim(),text:rows.map(x=>x.text).filter(Boolean).join('\n\n').trim(),fragments};
  }
  function payloadText(message){return inspectPayload(message).body;}

  function urlString(candidate) {
    if (typeof candidate === 'object' && candidate !== null) {
      candidate = candidate.uri || candidate.url || candidate.href || '';
    }
    if (typeof candidate !== 'string' || !candidate.trim()) return '';
    try {
      const url = new URL(candidate.trim());
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
      // Keep the original encoding and order of all unrelated query components.
      // A signed download may cover the entire query, including tracking fields.
      if (url.search.includes('utm_source=chatgpt.com') &&
          !/[?&](?:[^&=]*signature|sig|policy|key-pair-id)=/i.test(url.search)) {
        const parts = url.search.slice(1).split('&');
        const kept = parts.filter(part => part !== 'utm_source=chatgpt.com');
        if (kept.length !== parts.length) url.search = kept.join('&');
      }
      return url.href;
    } catch (_error) { return ''; }
  }

  function markdownLink(label, url) {
    const href = urlString(url);
    if (!href) return '';
    const title = asString(label).trim();
    // A provider URL marker can already contain a Markdown-escaped colon.
    // Repair only a label that independently resolves to this exact destination.
    const plainUrl=title.replace(/^(https?)\\+:(?=\/\/)/i,'$1:');
    const visible = plainUrl!==title&&urlString(plainUrl)===href?plainUrl:
      title.includes('utm_source=chatgpt.com') && urlString(title) === href ? href : title;
    const display = visible.replace(/[\r\n]+/g, ' ').replace(/\\/g, '\\\\')
      .replace(/\[/g, '\\[').replace(/\]/g, '\\]') || href;
    // Angle-bracket form safely handles parentheses in URLs.
    return `[${display}](<${href.replace(/>/g, '%3E')}>)`;
  }

  function referenceLinks(reference) {
    const candidates = Array.isArray(reference.items) && reference.items.length
      ? reference.items : [reference];
    const links = [], seen = new Set();
    for (const entry of candidates) {
      if (!entry || typeof entry !== 'object') continue;
      const url = urlString(entry.url || entry.href || entry.uri);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      const label = entry.attribution || entry.title || entry.name || reference.attribution || reference.title || reference.alt || url;
      links.push(markdownLink(label, url));
    }
    return links;
  }

  function normalizeMath(text) {
    return text
      .replace(/(?<!\\)\\\[([\s\S]*?)(?<!\\)\\\]/g, (_match, expression) => `\n$$\n${expression.trim()}\n$$\n`)
      .replace(/(?<!\\)\\\(([\s\S]*?)(?<!\\)\\\)/g, (_match, expression) => `$${expression}$`)
      .replace(new RegExp(OPEN + 'genui' + SEP + '(\\{[^\\n]*?\\})' + CLOSE, 'g'), (original, raw) => {
        try {
          const widget = JSON.parse(raw).math_block_widget_always_prefetch_v2;
          if (typeof widget?.content === 'string') return `\n$$\n${widget.content.trim()}\n$$\n`;
        } catch (_error) { /* Preserve unrecognized widgets. */ }
        return original;
      });
  }

  // External images are answer content, not uploaded/generated originals.
  // Preserve only public-looking HTTP(S) references, never temporary access
  // URLs, credential-bearing URLs, session-local blobs or guessed matches.
  function mediaUrl(value) {
    if(typeof value!=='string'||value.length>4096||/[\x00-\x20\x7f]/.test(value))return '';
    try{
      const u=new URL(value);
      if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return '';
      if(/\/(?:backend-api|api\/auth|estuary|sandbox)(?:\/|$)/i.test(u.pathname))return '';
      for(const k of u.searchParams.keys())if(/(?:token|signature|credential|authorization|session|secret|password|^sig$|^key$|^policy$|^se$|^sp$|^sv$|^skt$|^ske$|^sks$|^skv$|^expires?$|^x-amz-|^x-goog-|^key-pair-id$)/i.test(k))return '';
      if(/(?:token|signature|credential|authorization|session|secret|password|sig)=/i.test(u.hash))return '';
      return u.href;
    }catch{return '';}
  }
  function mediaLabel(value,fallback){
    return (asString(value).replace(/[\r\n\x00-\x1f\x7f\uE000-\uF8FF]/g,' ').trim().slice(0,300)||fallback)
      .replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])).replace(/[\\`*_\[\]]/g,'\\$&');
  }
  function externalGroup(ref){
    const images=Array.isArray(ref?.images)?ref.images:[];
    const items=images.map((entry,index)=>{
      const v=entry?.image_result||{};
      const item={index,alt:asString(entry?.alt||v.alt||v.title).replace(/[\r\n\x00-\x1f\x7f\uE000-\uF8FF]/g,' ').trim().slice(0,300),
        displayImageUrl:mediaUrl(v.content_url),thumbnailUrl:mediaUrl(v.thumbnail_url),originalImageUrl:mediaUrl(v.original_content_url),
        sourcePageUrl:mediaUrl(v.source_page_url||v.source_url),
        safeUrls:[...new Set([...(Array.isArray(entry?.safe_urls)?entry.safe_urls:[]),...(Array.isArray(v.safe_urls)?v.safe_urls:[])].map(mediaUrl).filter(Boolean))]};
      const image=item.displayImageUrl||item.thumbnailUrl||item.originalImageUrl;
      item.status=image?'resolved':'unresolved';
      return item;
    });
    const safeUrls=[...new Set((Array.isArray(ref?.safe_urls)?ref.safe_urls:[]).map(mediaUrl).filter(Boolean))];
    return {kind:'image_group',items,safeUrls,status:items.length&&items.every(x=>x.status==='resolved')?'resolved':items.some(x=>x.status==='resolved')?'partial':'unresolved'};
  }
  function mediaMarkdown(group){
    const out=[];
    for(const item of group.items){
      const label=mediaLabel(item.alt,'External illustration '+(item.index+1));
      const image=item.displayImageUrl||item.thumbnailUrl||item.originalImageUrl;
      if(image){
        const md=`![${label}](<${image}>)`;
        out.push(item.sourcePageUrl?`[${md}](<${item.sourcePageUrl}>)`:md);
        const extra=[];
        if(!item.displayImageUrl)extra.push(item.thumbnailUrl?'Thumbnail only; displayed URL unavailable':'Original URL only; displayed URL unavailable');
        if(item.thumbnailUrl&&item.thumbnailUrl!==image)extra.push(`[Thumbnail](<${item.thumbnailUrl}>)`);
        if(item.originalImageUrl&&item.originalImageUrl!==image)extra.push(`[Original image](<${item.originalImageUrl}>)`);
        if(extra.length)out.push(extra.join(' · '));
      }else out.push(`[External illustration unavailable: ${label}]`+(item.sourcePageUrl?` [Source](<${item.sourcePageUrl}>)`:''));
      const used=new Set([image,item.sourcePageUrl,item.thumbnailUrl,item.originalImageUrl]);
      for(const url of item.safeUrls)if(!used.has(url))out.push(`[Unclassified media reference](<${url}>)`);
    }
    if(!group.items.length)out.push('[External illustrations unavailable: image group not resolved]');
    const used=new Set(group.items.flatMap(x=>[x.displayImageUrl,x.thumbnailUrl,x.originalImageUrl,x.sourcePageUrl,...x.safeUrls]));
    for(const url of group.safeUrls)if(!used.has(url))out.push(`[Unclassified media reference](<${url}>)`);
    return '\n\n'+out.join('\n\n')+'\n\n';
  }

  function rewriteReferences(text, message, warnings = [], externalMedia = null) {
    const metadata=message.metadata||{},entries=[...(Array.isArray(metadata.content_references)?metadata.content_references:[])];
    if(metadata.content_references_by_file&&typeof metadata.content_references_by_file==='object')
      for(const refs of Object.values(metadata.content_references_by_file))if(Array.isArray(refs))entries.push(...refs);
    const markerPattern=()=>new RegExp(OPEN+'(?:cite|url|file|image_group)'+SEP+'[^'+CLOSE+']*'+CLOSE,'g');
    // Keep code protection aligned to the ORIGINAL UTF-16 offsets. The common
    // lexer preserves its placeholders; replacing prose with nulls makes a
    // same-length mask even when inline code is masked internally.
    const mask=outsideCode(text,s=>s.replace(/\u0001\d+\u0002|[\s\S]/g,m=>m[0]==='\u0001'?m:'\0'));
    const prose=(a,b)=>a>=0&&b>a&&b<=text.length&&/^\0+$/.test(mask.slice(a,b));
    const markers=[...text.matchAll(markerPattern())].filter(m=>prose(m.index,m.index+m[0].length));
    const byId=new Map(),components=new Map();
    function add(id,entry){
      if(typeof id!=='string'||!id)return;
      const link=markdownLink(entry.source_label||entry.attribution||entry.title||entry.name||entry.url,entry.url||entry.href||entry.uri);
      if(!link)return;
      if(!byId.has(id))byId.set(id,new Map());
      byId.get(id).set(urlString(entry.url||entry.href||entry.uri),link);
    }
    const table=selectedDIL(message)?.appData?.opGenui?.componentResults;
    if(table&&typeof table==='object')for(const [id,value] of Object.entries(table)){
      if(value?.status!=='resolved')continue;
      const state=value.state||{},items=Array.isArray(state.items)?state.items:[];
      const list=[];
      for(const item of items){if(!item||typeof item!=='object')continue;add(item.ref_id,item);if(item.ref_id)list.push(item.ref_id);}
      if(list.length)components.set(id,list);
    }
    // A reference ID is reusable only when its destination is unambiguous.
    // Position-specific entries below retain precedence over this index.
    for(const ref of entries)for(const item of (Array.isArray(ref?.items)&&ref.items.length?ref.items:[ref]))
      if(item&&typeof item==='object')add(item.ref_id,item);
    const idsOf=m=>m.startsWith(OPEN+'cite'+SEP)?m.slice((OPEN+'cite'+SEP).length,-1).split(SEP).flatMap(id=>components.get(id)||[id]):[];
    const changes=new Map(),conflicts=new Set(),points=[0];
    for(const ch of text)points.push(points.at(-1)+ch.length);
    function locate(ref){
      const matched=asString(ref.matched_text);
      const positions=[];
      if(Number.isSafeInteger(ref.start_idx)&&Number.isSafeInteger(ref.end_idx)){
        for(const [a,b] of [[ref.start_idx,ref.end_idx],[points[ref.start_idx],points[ref.end_idx]]]){
          if(!Number.isInteger(a)||!Number.isInteger(b)||!prose(a,b))continue;
          const part=text.slice(a,b);
          if(matched?part!==matched:!new RegExp('^'+OPEN+'(?:cite|url|file|image_group)'+SEP+'[^'+CLOSE+']*'+CLOSE+'$').test(part))continue;
          if(!positions.some(p=>p[0]===a&&p[1]===b))positions.push([a,b]);
        }
        // Coordinates supplied but inconsistent must not redirect a repeated
        // marker by an arbitrary global string replacement.
        if(positions.length===1)return positions[0];
        if(positions.length>1)return null;
      }
      if(!matched)return null;
      let at=text.indexOf(matched),hits=[];
      while(at>=0){if(prose(at,at+matched.length))hits.push(at);at=text.indexOf(matched,at+matched.length);}
      return hits.length===1?[hits[0],hits[0]+matched.length]:null;
    }
    function assign(a,b,replacement,media=null){
      const key=a+':'+b,old=changes.get(key);
      if(old&&old.replacement!==replacement){conflicts.add(key);return;}
      changes.set(key,{a,b,replacement,media});
    }
    function citeResult(marker,ref){
      const ids=idsOf(marker),direct=ref?referenceLinks(ref):[];
      const explicit=new Map(),unbound=new Map();
      for(const item of (Array.isArray(ref?.items)&&ref.items.length?ref.items:ref?[ref]:[])){
        if(!item||typeof item!=='object')continue;
        const url=urlString(item.url||item.href||item.uri);
        const link=markdownLink(item.source_label||item.attribution||item.title||item.name||item.url,url);
        if(!link)continue;
        if(typeof item.ref_id==='string'&&item.ref_id){
          if(!explicit.has(item.ref_id))explicit.set(item.ref_id,new Map());
          explicit.get(item.ref_id).set(url,link);
        }else unbound.set(url,link);
      }
      if(!ids.length)return direct.length?'('+direct.join('; ')+')':null;
      // Preserve the existing complete ordered positional-list contract, but
      // only when none of the items provides an explicit source identity.
      if(direct.length===ids.length&&!explicit.size)return '('+direct.join('; ')+')';
      const links=[],unresolved=[],ambiguousIds=[],unattributed=new Map(),attributed=new Set();
      for(const id of ids){
        // Position-specific bindings take precedence. Never silently choose
        // between conflicting destinations within that position.
        const candidates=explicit.get(id)||byId.get(id);
        if(candidates?.size===1){
          const [url,link]=candidates.entries().next().value;
          links.push(link);attributed.add(url);
        }else{
          unresolved.push(id);
          if(candidates?.size>1){
            ambiguousIds.push(id);
            for(const [url,link] of candidates)unattributed.set(url,link);
          }
        }
      }
      for(const [url,link] of unbound)if(!attributed.has(url)&&!unattributed.has(url))unattributed.set(url,link);
      for(const [id,candidates] of explicit)if(!ids.includes(id))
        for(const [url,link] of candidates)if(!unattributed.has(url))unattributed.set(url,link);
      if(ambiguousIds.length){
        warnings.push('Ambiguous web citation IDs: '+ambiguousIds.join(', ')+' (conflicting destinations).');
        links.push('Ambiguous citation: '+ambiguousIds.join(', '));
      }
      if(unattributed.size){
        const alternatives=[...unattributed.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,link])=>link);
        links.push('Unattributed sources: '+alternatives.join('; '));
        warnings.push('Partial web citation: '+ids.join(', ')+' (source attribution incomplete).');
      }
      if(!links.length)return null;
      if(unresolved.length){
        warnings.push('Unresolved web citation IDs: '+unresolved.join(', ')+'.');
        links.push(OPEN+'cite'+SEP+unresolved.join(SEP)+CLOSE);
      }
      return '('+links.join('; ')+')';
    }
    // Deep Research uses position-specific tether_v4 citations rather than
    // reusable DIL ref IDs. Require an exact marker at an unambiguous span.
    for(const citation of Array.isArray(metadata.citations)?metadata.citations:[]){
      if(citation?.citation_format_type!=='tether_v4')continue;
      const a=citation.start_ix,b=citation.end_ix;
      if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b))continue;
      const spans=[];
      for(const [x,y] of [[a,b],[points[a],points[b]]]){
        if(!Number.isInteger(x)||!Number.isInteger(y)||!prose(x,y))continue;
        const raw=text.slice(x,y);
        if(!/^\uE200cite\uE202[^\uE201]+\uE201$/.test(raw)&&!/^【\d+†L\d+(?:-L?\d+)?】$/.test(raw))continue;
        if(!spans.some(p=>p[0]===x&&p[1]===y))spans.push([x,y]);
      }
      const link=markdownLink(citation.metadata?.title,citation.metadata?.url);
      if(spans.length===1&&link)assign(...spans[0],'('+link+')');
      else warnings.push('Unresolved Deep Research citation position or destination.');
    }
    const ambiguous=new Set();
    for(const ref of entries){
      if(!ref||typeof ref!=='object')continue;
      const pos=locate(ref);
      if(!pos){if(ref.matched_text&&markers.some(m=>m[0]===ref.matched_text))ambiguous.add(ref.matched_text);continue;}
      const [a,b]=pos,marker=text.slice(a,b);
      if(ref.type==='image_group'){
        if(!marker.startsWith(OPEN+'image_group'+SEP))continue;
        const media=externalGroup(ref);assign(a,b,mediaMarkdown(media),media);
      }else if(ref.type==='file'){
        const name=asString(ref.name||ref.alt);
        if(name)assign(a,b,'\x60'+name.replace(/\x60/g,'')+'\x60');
      }else{
        const replacement=citeResult(marker,ref);
        if(replacement)assign(a,b,replacement);
      }
    }
    // Resolve only message-local, unambiguous DIL evidence. A failed match
    // must never shift subsequent cards or override explicit legacy positions.
    const asyncGroups=new Map();
    if(!entries.some(r=>r?.type==='image_group')&&Array.isArray(metadata.genui_components)){
      const cards=metadata.genui_components.filter(c=>c?.type==='async_image').sort((a,b)=>a.start_index-b.start_index);
      const images=markers.filter(m=>m[0].startsWith(OPEN+'image_group'+SEP));
      const ids=new Set(cards.map(c=>c.component_resolution_id));
      if(cards.length===images.length&&ids.size===cards.length&&cards.every((c,i)=>
        Number.isSafeInteger(c.start_index)&&c.start_index>=0&&(!i||c.start_index>cards[i-1].start_index))){
        cards.forEach((card,i)=>{
          const id=card.component_resolution_id,marker=images[i];
          if(typeof id!=='string'||!id||!table||!Object.hasOwn(table,id))return;
          const result=table[id],list=result?.state?.images;
          if(result?.componentName!=='AsyncImage'||result.status!=='resolved'||!Array.isArray(list)||!list.length)return;
          let query;
          try{query=JSON.parse(marker[0].slice((OPEN+'image_group'+SEP).length,-1)).query;}catch{return;}
          if(!Array.isArray(query)||query.length!==1||typeof query[0]!=='string'||!query[0].trim()||
            !list.every(v=>v?.image_search_query===query[0]))return;
          asyncGroups.set(marker.index,{images:list.map(v=>({image_result:{...v,source_page_url:v.url}}))});
        });
      }
    }
    for(const m of markers){
      const a=m.index,b=a+m[0].length,key=a+':'+b;
      if(changes.has(key)||conflicts.has(key))continue;
      const marker=m[0];
      if(marker.startsWith(OPEN+'image_group'+SEP)){
        const media=externalGroup(asyncGroups.get(a));assign(a,b,mediaMarkdown(media),media);
      }else if(marker.startsWith(OPEN+'url'+SEP)){
        const fields=marker.slice((OPEN+'url'+SEP).length,-1).split(SEP);
        const first=urlString(fields[0]),second=urlString(fields[1]);
        if(fields.length<=2&&!!first!==!!second)assign(a,b,markdownLink(first?fields[1]||fields[0]:fields[0],first||second));
        else if(fields.length===2&&first&&first===second)assign(a,b,markdownLink(fields[1],first));
        else warnings.push('Unresolved URL marker: ambiguous or unsupported destination.');
      }else if(!ambiguous.has(marker)){
        const replacement=citeResult(marker,null);if(replacement)assign(a,b,replacement);
      }
    }
    // Reject overlapping or conflicting positional edits, not just whichever
    // one happened to be first in the provider array.
    const sorted=[...changes.entries()].filter(([k])=>!conflicts.has(k)).map(([,v])=>v).sort((a,b)=>a.a-b.a||a.b-b.b);
    const rejected=new Set();
    for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length&&sorted[j].a<sorted[i].b;j++){rejected.add(sorted[i]);rejected.add(sorted[j]);}
    const accepted=sorted.filter(x=>!rejected.has(x));
    // A rejected positional match must not cause silent loss of its group.
    // Retain a readable unresolved occurrence instead of dumping raw metadata.
    const imageMarkers=markers.filter(m=>m[0].startsWith(OPEN+'image_group'+SEP));
    for(const m of imageMarkers){
      const a=m.index,b=a+m[0].length;
      if(accepted.some(x=>x.a===a&&x.b===b&&x.media))continue;
      for(let i=accepted.length-1;i>=0;i--)if(accepted[i].a<b&&accepted[i].b>a)accepted.splice(i,1);
      const media=externalGroup(null);accepted.push({a,b,replacement:mediaMarkdown(media),media});
    }
    accepted.sort((a,b)=>a.a-b.a);
    const groups=accepted.filter(x=>x.media);
    if(externalMedia)externalMedia.push(...groups.map((x,occurrence)=>({...x.media,occurrence})));
    const missing=groups.filter(x=>x.media.status!=='resolved').length;
    if(missing)warnings.push('External illustration groups incomplete: '+missing+' of '+groups.length+' (missing or ambiguous media references).');
    let revised=text;
    for(const x of accepted.reverse())revised=revised.slice(0,x.a)+x.replacement+revised.slice(x.b);
    if(conflicts.size||rejected.size||ambiguous.size)warnings.push('Ambiguous reference positions retained for review.');
    let leftovers=0;
    revised=outsideCode(revised,source=>{leftovers+=(source.match(/\uE200cite\uE202[^\uE201]*\uE201/g)||[]).length;return normalizeMath(source);});
    if(leftovers)warnings.push('Unresolved web citations: '+leftovers+' (source URLs missing or ambiguous in API metadata).');
    return revised;
  }

  function attachmentsMarkdown(message, text) {
    const attachments = Array.isArray(message.metadata?.attachments) ? message.metadata.attachments : [];
    const result = [];
    const seen = new Set();
    for (const item of attachments) {
      const name = asString(item?.name || item?.file_name || item?.filename || item?.display_name).trim();
      if (!name || seen.has(name) || text.includes(`[Attachment: ${name}]`)) continue;
      seen.add(name);
      result.push(`[Attachment: ${name.replace(/[\r\n\]]/g, ' ')}]`);
    }
    return result.length ? [text, result.join('\n')].filter(Boolean).join('\n\n') : text;
  }

  function payloadTextWithoutFiles(message){return inspectPayload(message).text;}

  function attachmentReferences(message, messageId, conversationId='', knownOrigins=null) {
    const role=message.author?.role,origin=role==='user'?'uploaded':role==='assistant'?'generated':null;
    if(!origin)return [];
    const output=[],seen=new Map(),explicitKeys=new Set();
    const goodFile=v=>typeof v==='string'&&/^file[_-][a-zA-Z0-9_-]{1,120}$/.test(v);
    function fileFrom(value){
      if(value&&typeof value==='object')value=value.file_id||value.id||value.asset_pointer;
      if(goodFile(value))return value;
      if(typeof value!=='string')return null;
      // Provider pointers can carry transformation query parameters. Keep only
      // the validated file ID, never the parameters or URL.
      const m=/^(?:sediment|file-service):\/\/(file[_-][a-zA-Z0-9_-]{1,120})(?:\?[^\s#]*)?$/.exec(value);
      return m?m[1]:null;
    }
    function add(raw, fallbackName, forcedOrigin=null){
      if(!raw||typeof raw!=='object')return;
      const fileId=[raw.file_id,raw.id,raw.asset_pointer,raw.audio_asset_pointer].map(fileFrom).find(Boolean)||null;
      const sandboxPath=safeSandboxPath(raw.sandbox_path||raw.sandboxPath||raw.path||'');
      const explicitName=raw.name||raw.file_name||raw.filename||raw.display_name;
      const name=asString(explicitName||raw.title||fallbackName||
        (sandboxPath?sandboxPath.split('/').at(-1):fileId||'Attachment')).replace(/[\x00-\x1f\x7f]/g,' ').slice(0,1000).trim()||'Attachment';
      const mime=asString(raw.mime_type||raw.mimeType||raw.metadata?.mime_type||raw.content_type).slice(0,200)||null;
      const image=raw.content_type==='image_asset_pointer'||raw.type==='image_asset_pointer'||/^image\//i.test(mime||'')||/\.(?:png|jpe?g|gif|webp|avif|bmp|tiff?|svg|ico)$/i.test(name);
      const audio=raw.content_type==='audio_asset_pointer'||raw.type==='audio_asset_pointer'||!!raw.audio_asset_pointer||
        /^audio\//i.test(mime||'')||/\.(?:wav|wave|mp3|flac|oga|opus|aiff?|aifc|m4a|aac)$/i.test(name);
      const mediaClass=audio?'audio':image?'image':null;
      const key=fileId?'file:'+fileId:sandboxPath?'sandbox:'+conversationId+':'+messageId+':'+sandboxPath:
        'unresolved:'+messageId+':'+output.length;
      const observedOrigin=raw.origin||raw.file_origin||raw.source_type;
      const explicit=forcedOrigin||(['uploaded','generated'].includes(observedOrigin)?observedOrigin:null);
      const resolvedOrigin=explicit||(origin==='generated'&&fileId&&knownOrigins?.get(fileId)==='uploaded'?'uploaded':origin);
      const old=seen.get(key);
      if(old){
        if(old.name==='Attachment'&&name!=='Attachment')old.name=name;
        if(mediaClass)old.mediaClass=mediaClass;
        if(mediaClass && mime?.toLowerCase().startsWith(mediaClass+'/') && !old.mimeType?.toLowerCase().startsWith(mediaClass+'/'))old.mimeType=mime;
        if(explicit&&!explicitKeys.has(key)){old.origin=resolvedOrigin;explicitKeys.add(key);}
        return;
      }
      const size=raw.size_bytes??raw.file_size_bytes??raw.size;
      const item={key,origin:resolvedOrigin,relationship:role==='user'?'request_context':explicit==='generated'||sandboxPath?'result_reference':'response_reference',fileId,sandboxPath,name,
        mimeType:mime,...(mediaClass?{mediaClass}:{}),
        sizeBytes:Number.isSafeInteger(size)&&size>=0?size:null,messageId};
      seen.set(key,item);output.push(item);if(explicit)explicitKeys.add(key);
    }
    for(const a of Array.isArray(message.metadata?.attachments)?message.metadata.attachments:[])add(a);
    let visited=0;
    function walk(part,depth=0){
      if(!part||typeof part!=='object'||depth>12||++visited>20000)return;
      if(Array.isArray(part)){for(const p of part)walk(p,depth+1);return;}
      const kind=partKind(part);
      if(kind===voiceKind&&!excludedPart(part)){
        walk(part.audio_asset_pointer,depth+1);
        walk(part.frames_asset_pointers,depth+1);
        walk(part.video_container_asset_pointer,depth+1);
        return;
      }
      if(excludedPart(part)||kind&&!textKinds.has(kind)&&!mediaKinds.has(kind))return;
      if(part.asset_pointer||part.audio_asset_pointer||part.file_id||
         /^(image_asset_pointer|audio_asset_pointer|file|file_asset_pointer|video_frame)$/.test(kind)){
        add(part,/image/.test(kind)?asString(message.metadata?.image_gen_title)||'Image '+(fileFrom(part.asset_pointer)||fileFrom(part.file_id)||'').slice(-12):/audio/.test(kind)?'Audio':/video/.test(kind)?'Video frame':'Attachment');
      }
      for(const k of ['parts','content','image','audio','video_frame','audio_asset_pointer'])
        if(part[k]&&typeof part[k]==='object')walk(part[k],depth+1);
    }
    walk(message.content);
    if(origin==='generated')mapSandboxLinks(payloadTextWithoutFiles(message),ref=>{
      if(ref.path)add({sandbox_path:ref.path,name:ref.path.split('/').at(-1)});return ref.whole;
    });
    // File citations can refer to an uploaded source inside an assistant answer.
    // Do not misclassify every citation as a newly generated attachment.
    const refs=[...(Array.isArray(message.metadata?.content_references)?message.metadata.content_references:[])];
    const byFile=message.metadata?.content_references_by_file;
    if(byFile&&typeof byFile==='object')for(const list of Object.values(byFile))if(Array.isArray(list))refs.push(...list);
    for(const ref of refs){
      if(ref?.type!=='file')continue;
      const explicit=ref.origin||ref.file_origin||ref.source_type;
      if(['uploaded','generated'].includes(explicit))add(ref,ref.alt,explicit);
      else if(safeSandboxPath(ref.url||ref.path||''))add({...ref,sandbox_path:ref.url||ref.path},ref.alt,'generated');
      else{
        const id=fileFrom(ref.file_id||ref.id),old=id?seen.get('file:'+id):null;
        if(old&&(!old.name||old.name===id))old.name=asString(ref.name||ref.alt)||old.name;
      }
    }
    if(knownOrigins)for(const a of output)if(a.fileId)knownOrigins.set(a.fileId,a.origin);
    return output;
  }

  // Image generation can put the visible binary result in a TOOL node rather
  // than an assistant text node. Recognize only explicit image-generation
  // results on the active branch, never arbitrary tool text or hidden context.
  // The shape (image_gen_title / image_asset_pointer.metadata.dalle) is also
  // handled by the supplied ChatGPT Exporter v6.13.2 reference implementation.
  function generatedToolImageParts(message) {
    if(message?.author?.role!=='tool'||message.metadata?.is_visually_hidden_from_conversation||
       message.metadata?.reasoning_status||['analysis','justify','confidence'].includes(message.channel))return [];
    const titled=typeof message.metadata?.image_gen_title==='string'&&!!message.metadata.image_gen_title.trim();
    const images=[];let count=0;
    function visit(part,depth=0){
      if(!part||typeof part!=='object'||depth>12||++count>20000)return;
      if(Array.isArray(part)){for(const p of part)visit(p,depth+1);return;}
      if(excludedPart(part)||partKind(part)!==null&&!textKinds.has(partKind(part))&&!mediaKinds.has(partKind(part)))return;
      if(part.content_type==='image_asset_pointer'&&(titled||part.metadata?.dalle)){
        images.push(part);return;
      }
      for(const k of ['parts','content'])if(part[k]&&typeof part[k]==='object')visit(part[k],depth+1);
    }
    visit(message.content);
    return images;
  }


  // Decode only the provider's document structures on the selected branch.
  function documentBlock(kind,body,title='') {
    const label=String(title||'').replace(/[\r\n]/g,' ').slice(0,250).trim();
    return ['***','','**=== '+kind+' ===**','',...(label?['**'+label.replace(/[*_]/g,'')+'**','']:[]),
      String(body||'').trim(),'','**=== End of '+kind.toLowerCase()+' ===**','','***'].join('\n');
  }
  function fenceStep(line,prior){
    if(prior){
      const close=/^ {0,3}([~\x60]+)[ \t]*\r?$/.exec(line);
      return close&&close[1][0]===prior[0]&&close[1].length>=prior.length?null:prior;
    }
    return /^ {0,3}(\x60{3,}|~{3,})/.exec(line)?.[1]||null;
  }
  function writingDocuments(text,message,structured=null){
    const lines=String(text||'').split('\n'),out=[],pending=[];
    const flush=()=>{if(structured&&pending.length)structured.push({type:'markdown',text:pending.join('\n')});pending.length=0;};
    const lineOut=line=>{out.push(line);if(structured)pending.push(line);};
    let fence=null;
    for(let i=0;i<lines.length;i++){
      const line=lines[i],m=!fence&&/^ {0,3}:::writing\{([^}\r\n]*)\}[ \t]*\r?$/.exec(line);
      if(!m){lineOut(line);fence=fenceStep(line,fence);continue;}
      let close=i+1,innerFence=null;
      for(;close<lines.length;close++){
        if(!innerFence&&/^ {0,3}:::[ \t]*\r?$/.test(lines[close]))break;
        innerFence=fenceStep(lines[close],innerFence);
      }
      if(close===lines.length){lineOut(line);continue;}
      const attr=k=>new RegExp('(?:^|\\s)'+k+'="([^"\\r\\n]*)"').exec(m[1])?.[1]||'';
      const id=attr('id'),map=message.metadata?.writing_blocks;
      const edited=id&&map&&Object.hasOwn(map,id)?map[id]?.content:null;
      const draft=lines.slice(i+1,close).join('\n');
      const content=typeof edited==='string'?normalizeMath(edited):draft,title=attr('subject')||attr('title');
      out.push(documentBlock('Writing block',content,title));
      if(structured){flush();structured.push({type:'native_document',kind:'writing_block',providerDocumentId:id||null,title,format:'markdown',text:content,observationId:message.id||null,nativeEvidence:{providerRevision:null,representation:'observed_text',original:'not_implemented',reason:null}});}
      i=close;
    }
    flush();
    return out.join('\n');
  }
  function parseDocumentJSON(value){
    if(value&&typeof value==='object'&&!Array.isArray(value))return value;
    if(typeof value!=='string'||value.length>12*1024*1024)return null;
    try{const x=JSON.parse(value);return x&&typeof x==='object'&&!Array.isArray(x)?x:null;}catch{return null;}
  }
  // No evaluation of arbitrary provider-supplied regex patterns. Unsupported
  // revisions remain explicit warnings instead of guessed document bodies.
  function nativeResearchMarkdown(raw,warnings=[]){
    const state=parseDocumentJSON(raw?.widget_state)||parseDocumentJSON(raw?.tool_response_metadata?.venus_widget_state);
    if(state?.status!=='completed'||!state.report_message)throw Error('Completed Deep Research report is unavailable.');
    const msg=state.report_message;
    if(msg.author?.role&&msg.author.role!=='assistant')throw Error('Unexpected report author.');
    const body=typeof raw.attachment_content==='string'?raw.attachment_content:payloadText(msg);
    const reportText=payloadText(msg);
    if(!body.trim()||body.length>8*1024*1024||!reportText||body.trim()!==reportText.trim())throw Error('Report body is missing, inconsistent or too large.');
    return rewriteReferences(body,msg,warnings);
  }
  function canvasReplacement(body,update){
    const p=update?.pattern,r=update?.replacement;
    if(typeof p!=='string'||typeof r!=='string'||r.length>8*1024*1024||p.length>10000)return null;
    if(['(?s).*','(?s)^.*$','[\\s\\S]*','^[\\s\\S]*$'].includes(p)||p==='.*'&&!body.includes('\n'))return r;
    if(!p||/[.*+?^$(){}[\]|\\]/.test(p))return null;
    const at=body.indexOf(p);
    if(at<0)return null;
    return update.multiple===true?body.split(p).join(r):body.slice(0,at)+r+body.slice(at+p.length);
  }
  function turnDocuments(nodes,canvas,addWarning){
    nodes=nodes.filter(n=>n?.message?.metadata?.command!=='context_stuff');
    const docs=[],research=new Map(),canvasInTurn=[];
    const sdk=nodes.map(n=>n?.message?.metadata?.chatgpt_sdk);
    if(sdk.some(x=>x?.attribution_id==='connector_openai_deep_research')){
      for(const [i,n] of nodes.entries()){
        const state=parseDocumentJSON(sdk[i]?.widget_state);
        if(state?.status!=='completed'||!state.report_message)continue;
        const report=state.report_message;
        if(report.author?.role&&report.author.role!=='assistant')continue;
        const body=payloadText(report);
        if(!body&&!report.id&&!state.task_id)continue;
        const key=String(report.id||state.task_id||'research-report');
        const warnings=[];
        const content=body?rewriteReferences(body,report,warnings):null;
        for(const warning of warnings)addWarning(warning);
        research.set(key,{kind:'Research report',content,node:n,providerDocumentId:report.id||state.task_id||null,documentKind:'research_report',format:'markdown',nativeEvidence:{providerRevision:null,representation:content===null?'metadata_only':'observed_text',original:'not_implemented',reason:content===null?'CONTENT_UNAVAILABLE':null}});if(content===null)addWarning('Deep Research publication observed; report body unavailable.');
      }
      if(!research.size)addWarning('Deep Research report body unavailable in the selected branch; incomplete report not fabricated.');
      docs.push(...research.values());
    }
    for(let i=0;i<nodes.length-1;i++){
      const n=nodes[i],msg=n?.message,next=nodes[i+1]?.message;
      if(msg?.author?.role!=='assistant'||!['canmore.create_textdoc','canmore.update_textdoc'].includes(msg.recipient)||next?.author?.role!=='tool')continue;
      const ack=next.metadata?.canvas;
      if(!ack||ack.is_failure===true||typeof ack.textdoc_id!=='string'||!ack.textdoc_id||ack.textdoc_id.length>240)continue;
      const data=parseDocumentJSON(msg.content?.text??(msg.content?.parts?.length===1?msg.content.parts[0]:null));
      const id=ack.textdoc_id,old=canvas.get(id);
      let body=null,title=String(data?.name||ack.title||old?.title||'Canvas document');
      if(msg.recipient==='canmore.create_textdoc'&&typeof data?.content==='string')body=data.content;
      else if(old&&Array.isArray(data?.updates)&&data.updates.length<=100){
        body=old.content;
        for(const u of data.updates){body=canvasReplacement(body,u);if(body===null||body.length>8*1024*1024){body=null;break;}}
      }
      if(body===null||body.length>8*1024*1024){
        addWarning('Canvas revision unavailable or uses an unsupported edit pattern; prior document versions retained.');
        body=null;canvas.delete(id);
      }
      const contentType=typeof data?.type==='string'?data.type:old?.contentType||null;
      const doc={kind:'Canvas document',title,content:body,node:n,providerDocumentId:id,documentKind:'canvas',format:contentType==='document'?'markdown':'source',contentType,nativeEvidence:{providerRevision:null,representation:body===null?'metadata_only':msg.recipient==='canmore.create_textdoc'?'observed_text':'reconstructed_text',original:'not_implemented',reason:body===null?'UNSUPPORTED_REVISION':null}};
      if(body!==null)canvas.set(id,doc);canvasInTurn.push(doc);
    }
    docs.push(...canvasInTurn);
    return docs;
  }

  function normalizeChat(raw, hints = {}) {
    if (!raw || !raw.mapping || typeof raw.mapping !== 'object' || !Object.keys(raw.mapping).length)
      throw new Error('Conversation has no readable mapping; refusing to export an empty document.');
    const mapping = raw.mapping;
    let leaf = raw.current_node;
    if (!leaf || !mapping[leaf]) {
      const leaves = Object.entries(mapping).filter(([, node]) => node &&
        (!Array.isArray(node.children) || !node.children.some(child => mapping[child])));
      if (!leaves.length) throw new Error('Current branch could not be identified.');
      leaves.sort((a, b) => (a[1]?.message?.create_time || 0) - (b[1]?.message?.create_time || 0));
      leaf = leaves.at(-1)[0];
    }
    const path = [], visited = new Set();
    for (let id = leaf; id && mapping[id]; id = mapping[id].parent) {
      if (visited.has(id)) throw new Error('Conversation has cyclic parent links.');
      visited.add(id);
      path.push(mapping[id]);
    }
    path.reverse();
    const messages = [], warnings = [], warningSet = new Set();
    const addWarning = warning => { if (!warningSet.has(warning)) { warnings.push(warning); warningSet.add(warning); } };
    let droppedToolMessages = 0;
    const knownFileOrigins=new Map();
    const seenImages=new Set(),canvas=new Map();let turn=[],turnStart=0;
    const flushDocuments=()=>{
      for(const doc of turnDocuments(turn,canvas,addWarning)){
        const block=documentBlock(doc.kind,doc.content===null?F().NATIVE_DOCUMENT_NOTICE:doc.content,doc.title);
        const prior=messages.slice(turnStart).reverse().find(x=>x.role==='assistant'&&!x.selectionOnly);
        const part={type:'native_document',kind:doc.documentKind,providerDocumentId:doc.providerDocumentId,title:doc.title||doc.kind,format:doc.format,text:doc.content,contentType:doc.contentType||null,observationId:doc.node?.id||null,nativeEvidence:doc.nativeEvidence};
        if(prior){
          if(!prior.structuredBlocks)prior.structuredBlocks=[{type:'markdown',text:prior.textContent??prior.content}];
          prior.structuredBlocks.push(part);
          prior.content=[prior.content,block].filter(Boolean).join('\n\n');prior.textContent=[prior.textContent,block].filter(Boolean).join('\n\n');prior.legacyOmitted=false;
        }
        else if(doc.node?.id&&!messages.some(x=>x.id===doc.node.id))messages.push({role:'assistant',blockType:'document',content:block,textContent:block,structuredBlocks:[part],attachments:[],id:doc.node.id,time:iso(doc.node.message?.create_time),model:''});
      }
      turn=[];turnStart=messages.length;
    };
    for (const node of path) {
      const msg = node?.message;
      if(['context_stuff','spinner'].includes(msg?.metadata?.command)||msg?.content?.content_type==='tether_browsing_display')continue;
      if(msg?.author?.role==='user'&&!msg.metadata?.is_visually_hidden_from_conversation){seenImages.clear();flushDocuments();turnStart=messages.length;}
      else if(msg)turn.push(node);
      if (!msg || msg.metadata?.is_visually_hidden_from_conversation) continue;
      const role = msg.author?.role;
      const channel = msg.channel || msg.author?.metadata?.channel || msg.metadata?.channel || msg.metadata?.message_type;
      const recipient = msg.recipient || msg.metadata?.recipient || msg.author?.recipient || '';
      const type = msg.content?.content_type || '';
      if(role==='tool'){
        const parts=generatedToolImageParts(msg);
        if(parts.length){
          const imageMessage={author:{role:'assistant'},content:{content_type:'multimodal_text',parts},
            metadata:{image_gen_title:msg.metadata?.image_gen_title}};
          const attachments=attachmentReferences(imageMessage,node.id,asString(raw.conversation_id||raw.id||hints.id),knownFileOrigins);
          const distinct=attachments.filter(a=>{
            const key=a.fileId||a.key;
            if(seenImages.has(key))return false;
            seenImages.add(key);return true;
          });
          const notice=distinct.map(()=> '[Generated image]').join('\n');
          if(distinct.length)messages.push({role:'assistant',blockType:'result',content:notice,textContent:notice,attachments:distinct.map(a=>({...a,relationship:'result_reference'})),
            time:iso(msg.create_time),id:node.id,model:''});
        }
        continue;
      }
      if (role !== 'assistant' && role !== 'user') continue;
      // Tool invocations and execution output are not conversational text. Code fences
      // inside normal assistant text are preserved by payloadText().
      if ((recipient && recipient !== 'all') || type === 'code' || type === 'execution_output') {
        droppedToolMessages++;
        continue;
      }
      const time = iso(msg.create_time);
      if (type === 'thoughts') {
        const thoughts = (msg.content?.thoughts || []).map(item => {
          const title = asString(item.summary).trim();
          const body = asString(item.content).trim();
          return [title && `**${title}**`, body].filter(Boolean).join('\n\n');
        }).filter(Boolean);
        if (thoughts.length) messages.push({ role: 'thinking', blockType:'thoughts', content: thoughts.join('\n\n'), time, id: node.id });
        continue;
      }
      if (type === 'reasoning_recap') {
        const recap = payloadText(msg);
        const duration = Number(msg.metadata?.finished_duration_sec);
        if (recap || Number.isFinite(duration) && msg.metadata?.finished_duration_sec != null)
          messages.push({ role: 'thinking', blockType:'reasoning_recap', content: recap, time, id: node.id,
            duration: msg.metadata?.finished_duration_sec == null ? undefined : duration });
        continue;
      }
      // Visible thoughts and recap are handled above, even when they carry an analysis channel.
      if (channel === 'analysis' || channel === 'justify' || channel === 'confidence') continue;
      const observed=inspectPayload(msg);let body=observed.body;
      const externalMedia=[],contentWarnings=[];
      if(observed.dil)contentWarnings.push(observed.dil.title+" shown as static content. Interactive state unavailable.");
      if (body) body = rewriteReferences(body, msg, contentWarnings, externalMedia);
      for(const warning of contentWarnings)addWarning(warning);
      let textContent = rewriteReferences(observed.text, msg, []);
      const structuredBlocks=[];
      if(role==='assistant'){body=writingDocuments(body,msg);textContent=writingDocuments(textContent,msg,structuredBlocks);}
      if(observed.dil){
        if(!structuredBlocks.length)structuredBlocks.push({type:'markdown',text:textContent});
        structuredBlocks.push({...observed.dil,observationId:node.id});
      }
      const attachments = attachmentReferences(msg, node.id, asString(raw.conversation_id || raw.id || hints.id), knownFileOrigins);
      if (role === 'user') body = attachmentsMarkdown(msg, body);
      if (!body && !attachments.length) continue;
      if(!body&&role==='assistant'&&attachments.length)body=textContent='[Attachment]';
      messages.push({ role:role==='assistant'&&channel==='commentary'?'thinking':role,
        blockType:role==='assistant'&&channel==='commentary'?'commentary':role==='assistant'?'answer':'prompt', content: body, textContent, attachments, ...(contentWarnings.length?{contentWarnings:[...new Set(contentWarnings)]}:{}), ...(observed.fragments.length?{sourceFragments:observed.fragments}:{}), ...(structuredBlocks.some(x=>x.type==='native_document')?{structuredBlocks}:{}), ...(externalMedia.length?{externalMedia}:{}), legacyOmitted: !body, time, id: node.id,
        model: asString(msg.metadata?.model_slug || msg.metadata?.default_model_slug),
        duration: role === 'assistant' && msg.metadata?.finished_duration_sec != null
          && Number.isFinite(Number(msg.metadata.finished_duration_sec))
          ? Number(msg.metadata.finished_duration_sec) : undefined });
    }
    flushDocuments();
    // Preserve only a positively observed direct parent among earlier admitted
    // occurrences on this path. Never expose hidden node IDs or substitute a
    // visible predecessor for a raw parent that was not admitted.
    const admittedIds=new Set(),pathById=new Map(path.map(n=>[n.id,n]));
    for(const m of messages){const parent=pathById.get(m.id)?.parent;if(typeof parent==='string'&&admittedIds.has(parent))m.parentId=parent;admittedIds.add(m.id);}
    // Dropped tool traffic is intentional and should not pollute the output document.
    if (!messages.some(message => message.role === 'user' || message.role === 'assistant' || message.blockType==='commentary'))
      throw new Error('No visible user/assistant text found in selected branch.');
    const id = asString(raw.conversation_id || raw.id || hints.id);
    const rawGizmoId = asString(hints.containerObserved===true ?
      (hints.gptId || hints.projectId || '') :
      (hints.gptId || hints.projectId || raw.gizmo_id || raw.gizmo?.id));
    const projectId = /^g-p-[a-f0-9]{32}(?=-|$)/i.exec(rawGizmoId)?.[0] || '';
    const gptId = !projectId && /^g-(?!p-)[a-z0-9_-]{6,128}$/i.test(rawGizmoId) ? rawGizmoId : '';
    const projectName = projectId ? asString(hints.project || raw.gizmo?.display?.name || raw.gizmo?.name) : '';
    const gptName = gptId ? asString(hints.gptName || raw.gizmo?.display?.name || raw.gizmo?.name) : '';
    const origin = asString(hints.origin || 'https://chatgpt.com').replace(/\/$/, '');
    const projectPath = /^g-p-[a-z0-9-]+$/i.test(projectId) ? `/g/${projectId}` : '';
    const source = asString(hints.source) || (origin + projectPath + '/c/' + encodeURIComponent(id));
    const genericTitle=x=>/^(new chat|untitled chat)$/i.test(String(x||'').trim());
    const title=genericTitle(raw.title)&&!genericTitle(hints.title)?hints.title:raw.title||hints.title;
    return { id, title: asString(title || 'Untitled chat'),
      created: iso(raw.create_time), updated: iso(raw.update_time),
      archived:typeof raw.is_archived==='boolean'?raw.is_archived:Boolean(hints.archived),archiveObserved:typeof raw.is_archived==='boolean',
      projectId, projectName, gptId, gptName, source, messages, warnings: [...new Set(warnings)], branchNode: leaf,
      ...(messages.some(m=>['user','assistant'].includes(m.role)&&m.sourceFragments?.some(x=>x.disposition!=='excluded'))?{complete:false,completeness:{conversation:false,resources:null,metadata:null}}:{}),
      stats: { droppedToolMessages } };
  }

  function observeConversation(raw,expected,workspaceId,{scope='selected_path',hints={}}={}){
    const O=root.CAEConversationObservation||(typeof require==='function'?require('../../lib/conversation-observation.js'):null);
    const fail=m=>{throw Object.assign(Error(m),{code:'INCOMPLETE_CONTENT'});};
    if(!expected||(raw?.conversation_id||raw?.id)!==expected||raw.is_temporary===true||raw.is_temporary_chat===true||raw.temporary===true||raw.workspace_id&&raw.workspace_id!==workspaceId||raw.account_id&&raw.account_id!==workspaceId||!raw.mapping||!raw.current_node)fail('Conversation identity or active branch unavailable.');
    const topology=observationTopology(raw);
    return O.capture({identity:{providerId:'chatgpt',workspaceId,kind:O.KIND,artifactId:expected,namespace:null},topology,active:raw.current_node,scope,
      decode:(leaf,ids)=>dialogueEvidence(raw,leaf,ids,normalizeChat({...raw,current_node:leaf},hints))});
  }
  function observationTopology(raw){return Object.entries(raw.mapping).map(([id,n])=>({id:n?.id===id?id:null,parentId:n?.parent}));}
  function dialogueEvidence(raw,leaf,ids,c){
    const normalized=new Set(c.messages.map(m=>m.id));let complete=true,visible=0,lastRole=null;
    for(const id of ids){const m=raw.mapping[id]?.message;if(!m||['context_stuff','spinner'].includes(m.metadata?.command)||m.content?.content_type==='tether_browsing_display'||m.metadata?.is_visually_hidden_from_conversation)continue;
      const role=m.author?.role,channel=m.channel||m.author?.metadata?.channel||m.metadata?.channel||m.metadata?.message_type,recipient=m.recipient||m.metadata?.recipient||m.author?.recipient||'',type=m.content?.content_type||'';
      if(role==='tool'&&normalized.has(id)&&generatedToolImageParts(m).length){
        visible++;lastRole='assistant';if(m.status&&m.status!=='finished_successfully')complete=false;continue;
      }
      if(!['user','assistant'].includes(role)||excludedPart(m.content)||['analysis','justify','confidence','commentary'].includes(channel)||recipient&&recipient!=='all'||['thoughts','reasoning_recap','code','execution_output'].includes(type))continue;
      if(!normalized.has(id)){const observed=inspectPayload(m);if(observed.fragments.length&&observed.fragments.every(f=>f.disposition==='excluded'))continue;}
      visible++;lastRole=role;
      if(!transcript(m.content)&&!['text','multimodal_text'].includes(type)&&!(mediaKinds.has(type)&&c.messages.some(x=>x.id===id&&x.attachments?.length))||!normalized.has(id)||m.status&&m.status!=='finished_successfully')complete=false;
    }
    if(c.messages.some(m=>['user','assistant'].includes(m.role)&&F().hasSourceGap(m.sourceFragments))||!visible||lastRole!=='assistant'||raw.is_generating===true&&leaf===raw.current_node||c.transient===true)complete=false;
    const last=raw.mapping[leaf]?.message;
    if(complete&&last?.status!=='finished_successfully'&&last?.end_turn!==true)complete=null;
    c.completeness={...(c.completeness||{}),conversation:complete,resources:null,metadata:null};c.resourceReferencesComplete=null;return c;
  }
  function observeSelected(raw,chat,expected,workspaceId,purpose){
    const O=root.CAEConversationObservation||(typeof require==='function'?require('../../lib/conversation-observation.js'):null);
    if((raw?.conversation_id||raw?.id)!==expected||raw.is_temporary===true||raw.is_temporary_chat===true||raw.temporary===true||raw.workspace_id&&raw.workspace_id!==workspaceId||raw.account_id&&raw.account_id!==workspaceId||!raw.mapping||!raw.current_node||chat.branchNode!==raw.current_node)throw Object.assign(Error('Conversation identity or active branch unavailable.'),{code:'INCOMPLETE_CONTENT'});
    const ids=O.selectPaths(observationTopology(raw),raw.current_node,'selected_path').paths[0].nodes;
    return O.captureSelected({identity:{providerId:'chatgpt',workspaceId,kind:O.KIND,artifactId:expected,namespace:null},chat:dialogueEvidence(raw,raw.current_node,ids,chat),sourceIds:ids,purpose});
  }
  const api=Object.freeze({normalizeChat,observeConversation,observeSelected,iso,payloadText,normalizeMath,rewriteReferences,outsideCode,attachmentsMarkdown,
    attachmentReferences,safeSandboxPath,mapSandboxLinks,payloadTextWithoutFiles,writingDocuments,turnDocuments,nativeResearchMarkdown});
  root.ChatArchiveChatGPTNormalize=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
