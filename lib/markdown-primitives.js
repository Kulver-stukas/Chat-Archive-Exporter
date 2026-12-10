/* Pure text/record helpers shared by provider decoders and Markdown rendering. */
(function(root){
  'use strict';
  const asString = value => typeof value === 'string' ? value : '';
  function iso(value) {
    if (value === undefined || value === null || value === '') return '';
    const number = typeof value === 'number' ? value : Number(value);
    const date = Number.isFinite(number) && String(value).trim() !== ''
      ? new Date(number < 1e11 ? number * 1000 : number)
      : new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString();
  }

  // Protect fenced code and inline code spans, including tilde fences and long backtick runs.
  // A transformer only sees prose, so snippets containing literal LaTeX/citation markup survive.
  function outsideCode(markdown, transform) {
    const lines = String(markdown).split('\n');
    const output = [];
    const paragraph = [];
    let fence = null;
    const flush = () => {
      if (!paragraph.length) return;
      const source = paragraph.join('\n');
      const saved = [];
      const preserve = block => { saved.push(block); return '\u0001' + String(saved.length - 1) + '\u0002'; };
      const codeBlocksMasked = source.replace(/<CodeBlock\b[^>]*>[\s\S]*?<\/CodeBlock>/gi, preserve);
      const masked = codeBlocksMasked.replace(/(`+)([\s\S]*?)\1(?!`)/g, (match, ticks, body, at, original) => {
        if (at > 0 && original[at - 1] === '`') return match;
        return preserve(match);
      });
      const changed = transform(masked).replace(/\u0001(\d+)\u0002/g, (match, index) => saved[Number(index)] ?? match);
      output.push(changed);
      paragraph.length = 0;
    };
    for (const line of lines) {
      if (fence) {
        output.push(line);
        const close = line.match(/^ {0,3}(`+|~+)[ \t]*$/);
        if (close && close[1][0] === fence.kind && close[1].length >= fence.length) fence = null;
        continue;
      }
      const opening = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (opening) {
        flush();
        fence = { kind: opening[1][0], length: opening[1].length };
        output.push(line);
      } else paragraph.push(line);
    }
    flush();
    return output.join('\n');
  }

  function safeSandboxPath(value) {
    if (typeof value !== 'string' || value.length > 2048) return null;
    let path = value.replace(/^sandbox:/, '');
    try { path = decodeURIComponent(path); } catch { return null; }
    if (!path.startsWith('/mnt/data/') || /[\\\x00-\x1f\x7f?#]/.test(path) ||
        path.split('/').slice(1).some(part => part === '.' || part === '..' || !part)) return null;
    if (path.endsWith('/')) return null;
    return path;
  }

  // Read only real Markdown links in prose. Examples inside fenced/inline code
  // remain examples and cannot authorize a file read.
  function mapSandboxLinks(text, transform) {
    return outsideCode(String(text || ''), prose => prose.replace(
      /(!?)\[([^\]\n]*(?:\\\][^\]\n]*)*)\]\(\s*(?:<(sandbox:\/[^>\r\n]+)>|(sandbox:\/(?:\\.|[^()\s]|\([^()]*\))+))\s*\)/g,
      (whole, image, label, angle, plain) => transform({whole, image:!!image, label,
        raw:angle || plain, path:safeSandboxPath(angle || plain)})));
  }

  // Presentation conversion only: the CSD retains exact normalized source.
  function markdownMath(text) {
    return outsideCode(text,prose=>{
      const converted=prose
        .replace(/(?<!\\)\\\[([\s\S]*?)(?<!\\)\\\]/g,(_all,body)=>'\n$$\n'+body.trim()+'\n$$\n')
        .replace(/(?<!\\)\\\(([^\r\n]*?)(?<!\\)\\\)/g,(_all,body)=>'$'+body+'$');
      // The adapter may already have emitted $$ delimiters. A closed block
      // needs paragraph boundaries even when the input has only one LF.
      const lines=converted.split('\n');let open=-1;
      for(let i=0;i<lines.length;i++)if(/^\s*\$\$\s*$/.test(lines[i])){
        if(open<0)open=i;else{if(open>0&&lines[open-1].trim())lines[open]='\n'+lines[open];if(i+1<lines.length&&lines[i+1].trim())lines[i]+='\n';open=-1;}
      }
      return lines.join('\n');
    });
  }

  const api=Object.freeze({asString,iso,outsideCode,safeSandboxPath,mapSandboxLinks,markdownMath});
  root.ChatArchiveMarkdownPrimitives=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
