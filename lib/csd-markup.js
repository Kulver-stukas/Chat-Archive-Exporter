/* Small, lossless-source Markdown projection for the rev.5 preview.
 * Not a CommonMark engine: unknown syntax remains readable source. No HTML execution. */
(function(root){'use strict';
 const MAX=8*1024*1024;
 function inline(source,resolve){
  if(source.length>256*1024)return [{type:'text',raw:source,text:source}];
  const out=[];let at=0;const emit=(type,raw,fields={})=>out.push({type,raw,...fields});
  // Bare URLs are recognized only in unmatched prose, never in code spans
  // or HTML tags. Keep punctuation and the exact normalized source.
  function plain(value){
   let pos=0;const re=/<[^>\n]*>|https?:\/\/[^\s<>"'\x60]{1,4096}/gi;
   for(const m of value.matchAll(re)){
    if(m[0][0]==='<'||m.index>0&&/[\w@=]/.test(value[m.index-1]))continue;
    let url=m[0].replace(/[.,;:!?]+$/,'');
    for(const [open,close] of [['(',')'],['[',']'],['{','}']]){
     while(url.endsWith(close)&&url.split(close).length>url.split(open).length)url=url.slice(0,-1);
    }
    if(!url)continue;
    if(m.index>pos){const t=value.slice(pos,m.index);emit('text',t,{text:t});}
    emit('link',url,{label:url,...resolve(url,false)});pos=m.index+url.length;
   }
   if(pos<value.length){const t=value.slice(pos);emit('text',t,{text:t});}
  }
  // Match bounded, non-nested inline constructs. Preserve every unmatched character.
  const re=/(`{1,32})([^`\n]+)\1|(!?)\[([^\]\n]{0,2000})\]\(\s*(?:<([^>\n]{1,4096})>|([^\s()]{1,4096}(?:\([^()\s]{0,1000}\)[^\s()]{0,4096})?))\s*\)|<(https?:\/\/[^<>\s]{1,4096})>|(\*\*|__)([^\n]{1,2000}?)\8|(?<!\$)\$(?!\$)((?:\\[^\r\n]|[^\\$\r\n]){1,2000})\$(?!\$)|\\\(((?:\\[^\r\n]|[^\\\r\n]){1,2000}?)\\\)|(?<escaped>\\[!"#$%&\x27()*+,\-./:;<=>?@\[\]\\^_`{|}~])/g;
  for(const m of source.matchAll(re)){
   // Consume escaped punctuation before interpreting it as a delimiter.
   // Keep it in the unmatched raw prose rather than silently changing source.
   if(m.groups.escaped)continue;
   if(m.index>at)plain(source.slice(at,m.index));
   const raw=m[0];if(m[1])emit('inline_code',raw,{text:m[2]});
   else if(m[4]!==undefined||m[7]){const destination=m[5]||m[6]||m[7],label=m[7]||m[4];emit(m[3]?'image_reference':'link',raw,{label,...resolve(destination,!!m[3])});}
   else if(m[8])emit('strong',raw,{text:m[9]});else emit('inline_math',raw,{text:m[10]??m[11]});
   at=m.index+raw.length;
  }
  if(at<source.length)plain(source.slice(at));return out;
 }
 const fence=/^ {0,3}(`{3,}|~{3,})([^\r\n]*)$/;
 // An explicitly escaped fenced example is literal source, not executable code
 // or math. Recognize only a paired fence and keep every source character.
 const literalFence=/^ {0,3}((?:\\`){3,32})([^\r\n]*)$/;
 const heading=/^ {0,3}(#{1,6})[ \t]+(.+)$/;
 const bullet=/^ {0,3}([-+*]|\d{1,9}[.)])[ \t]+(.*)$/;
 const rule=/^ {0,3}(?:-{3,}|\*{3,}|_{3,})[ \t]*$/;
 const math=/^\s*\$\$\s*$/,singleMath=/^\s*\$\$([^\n]+?)\$\$\s*$/;
 const texMath=/^\s*\\\[\s*$/,texClose=/^\s*\\\]\s*$/,texSingle=/^\s*\\\[([^\n]+?)(?<!\\)\\\]\s*$/;
 function cells(line){return line.trim().replace(/^\|/,'').replace(/\|$/,'').split(/(?<!\\)\|/).map(s=>s.trim());}
 function delimiter(line){return typeof line==='string'&&line.includes('|')&&cells(line).every(c=>/^:?-{3,}:?$/.test(c));}
 function parse(text,resolve=()=>({href:null,relationship:'unresolved'})){
  if(typeof text!=='string')throw TypeError('Markdown text required.');
  if(text.length>MAX)return [{type:'source',text,reason:'markup_budget'}];
  const lines=text.split(/\r\n|\n|\r/),out=[];let i=0;
  // Pre-index closing escaped fences in linear time (bounded fence length).
  const escapedEnds=new Map(),nextClose=Array(33).fill(-1);
  for(let j=lines.length-1;j>=0;j--){const m=literalFence.exec(lines[j]);if(!m)continue;const n=m[1].length/2;escapedEnds.set(j,nextClose[n]);if(/^\\?\s*$/.test(m[2]))for(let k=3;k<=n;k++)nextClose[k]=j;}
  const rich=s=>inline(s,resolve);
  const start=(s,j)=>!s.trim()||fence.test(s)||literalFence.test(s)||heading.test(s)||bullet.test(s)||rule.test(s)||math.test(s)||singleMath.test(s)||texMath.test(s)||texSingle.test(s)||/^ {0,3}>/.test(s)||s.includes('|')&&delimiter(lines[j+1]);
  while(i<lines.length){const line=lines[i];let m;
   if(!line.trim()){i++;continue;}
   if((m=fence.exec(line))){const begin=i++,body=[];while(i<lines.length){const end=fence.exec(lines[i]);if(end&&end[1][0]===m[1][0]&&end[1].length>=m[1].length&&!end[2].trim())break;body.push(lines[i++]);}const closed=i<lines.length;if(closed)i++;out.push({type:'code',language:m[2].trim(),text:body.join('\n'),closed,raw:lines.slice(begin,i).join('\n')});continue;}
   if(escapedEnds.get(i)>=0){const end=escapedEnds.get(i),raw=lines.slice(i,end+1).join('\n');out.push({type:'paragraph',children:[{type:'text',raw,text:raw}],raw});i=end+1;continue;}
   if((m=singleMath.exec(line)||texSingle.exec(line))){out.push({type:'math',text:m[1],closed:true,raw:line});i++;continue;}
   if(math.test(line)||texMath.test(line)){const close=texMath.test(line)?texClose:math,begin=i++,body=[];while(i<lines.length&&!close.test(lines[i]))body.push(lines[i++]);const closed=i<lines.length;if(closed)i++;out.push({type:'math',text:body.join('\n'),closed,raw:lines.slice(begin,i).join('\n')});continue;}
   if((m=heading.exec(line))){out.push({type:'heading',level:m[1].length,children:rich(m[2]),raw:line});i++;continue;}
   if(rule.test(line)){out.push({type:'rule',raw:line});i++;continue;}
   if(line.includes('|')&&delimiter(lines[i+1])&&cells(line).length===cells(lines[i+1]).length){const begin=i,header=cells(line).map(rich),align=cells(lines[i+1]);i+=2;const rows=[];while(i<lines.length&&lines[i].includes('|')&&cells(lines[i]).length===header.length&&!fence.test(lines[i]))rows.push(cells(lines[i++]).map(rich));out.push({type:'table',header,align,rows,raw:lines.slice(begin,i).join('\n')});continue;}
   if((m=bullet.exec(line))){const begin=i,items=[],ordered=/^\d/.test(m[1]);while(i<lines.length&&(m=bullet.exec(lines[i]))&&/^\d/.test(m[1])===ordered){items.push({marker:m[1],children:rich(m[2])});i++;}out.push({type:'list',ordered,items,raw:lines.slice(begin,i).join('\n')});continue;}
   if(/^ {0,3}>/.test(line)){const begin=i,body=[];while(i<lines.length&&/^ {0,3}>/.test(lines[i]))body.push(lines[i++].replace(/^ {0,3}> ?/,''));out.push({type:'quote',children:rich(body.join('\n')),raw:lines.slice(begin,i).join('\n')});continue;}
   const begin=i++;while(i<lines.length&&!start(lines[i],i))i++;const raw=lines.slice(begin,i).join('\n');out.push({type:'paragraph',children:rich(raw),raw});
  }
  return out;
 }
 const api=Object.freeze({parse,inline,MAX});root.CAECSDMarkup=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
