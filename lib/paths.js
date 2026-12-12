/* One filename/layout policy shared by chat, metadata and source export. */
(function (root) {
  'use strict';
  const safe = (s, max = 65) => {
    let value = Array.from(String(s||'Untitled').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/[.\s]+$/g,'').trim()).slice(0,max).join('') || 'Untitled';
    value=value.replace(/[. ]+$/g, '');
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value)) value = '_' + value;
    if (browserRestrictedName(value)) value = inertFilename(value).slice(0,max);
    return value || 'Untitled';
  };
  // Legacy composition facade: portable filename rules plus the selected
  // provider's taxonomy/layout. No provider-specific path rules here.
  const storage=()=>{const s=root.ChatArchiveStorageProfile||(typeof require==='function'?require('../providers/chatgpt/storage-profile.js'):null);if(!s)throw Error('Storage profile unavailable.');return s;};
  const canonical=(...a)=>storage().canonical(...a),isProject=(...a)=>storage().isProject(...a),isGPT=(...a)=>storage().isGPT(...a),gptId=(...a)=>storage().gptId(...a),gptLabel=(...a)=>storage().gptLabel(...a);
  const createLayout=(...args)=>storage().createLayout(safe,...args);
  const AUDIO_MIME_EXT = {
    'audio/wav': '.wav', 'audio/wave': '.wav', 'audio/x-wav': '.wav', 'audio/vnd.wave': '.wav',
    'audio/mp3': '.mp3', 'audio/flac': '.flac', 'audio/x-flac': '.flac',
    'audio/ogg': '.ogg', 'audio/aiff': '.aiff', 'audio/x-aiff': '.aiff', 'audio/aifc': '.aifc',
    'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/webm': '.webm', 'audio/aac': '.aac'
  };
  const mimeBase = value => String(value || '').split(';')[0].trim().toLowerCase();
  // Two consecutive Layer III frames distinguish untagged MP3 from a sync-like prefix.
  const AUDIO_PREFIX_BYTES = 4096;
  function mp3Frame(bytes, at) {
    if (at + 4 > bytes.length || bytes[at] !== 0xff || (bytes[at+1] & 0xe6) !== 0xe2) return null;
    const version = (bytes[at+1] >> 3) & 3;
    const rateIndex = bytes[at+2] >> 4, sampleIndex = (bytes[at+2] >> 2) & 3;
    if (version === 1 || !rateIndex || rateIndex === 15 || sampleIndex === 3 || (bytes[at+3] & 3) === 2) return null;
    const rates = version === 3 ? [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320] : [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
    const sampleRate = [44100,48000,32000][sampleIndex] / (version === 3 ? 1 : version === 2 ? 2 : 4);
    const size = Math.floor((version === 3 ? 144000 : 72000) * rates[rateIndex] / sampleRate) + ((bytes[at+2] >> 1) & 1);
    return {version, sampleRate, size};
  }
  function audioFormat(header, responseMime, providerMime) {
    const bytes = header.subarray(0, AUDIO_PREFIX_BYTES);
    const ascii = (at, length) => String.fromCharCode(...bytes.subarray(at, at + length));
    const signature = extension => ({extension, basis:'signature'});
    const tag = ascii(0,4), form = ascii(8,4);
    if (tag === 'RIFF' && form === 'WAVE') return signature('.wav');
    if (tag === 'FORM' && form === 'AIFF') return signature('.aiff');
    if (tag === 'FORM' && form === 'AIFC') return signature('.aifc');
    if (tag === 'RIFF' || tag === 'FORM') return null;
    if (tag === 'fLaC') return signature('.flac');
    if (tag === 'OggS' && bytes[4] === 0) return signature('.ogg');
    let at = 0;
    if (ascii(0,3) === 'ID3' && bytes.length >= 10 && [2,3,4].includes(bytes[3]) &&
        bytes[4] !== 255 && bytes.subarray(6,10).every(b => b < 128)) {
      at = 10 + bytes.subarray(6,10).reduce((size,b) => size * 128 + b, 0);
      if (bytes[3] === 4 && (bytes[5] & 16)) at += 10;
    }
    const first = mp3Frame(bytes, at);
    if (first) {
      const next = mp3Frame(bytes, at + first.size);
      if (next && next.version === first.version && next.sampleRate === first.sampleRate) return signature('.mp3');
    }
    for (const [mime,basis] of [[responseMime,'response_mime'],[providerMime,'provider_mime']]) {
      const type = mimeBase(mime);
      // audio/mpeg also covers Layers I and II. An ID3 tag alone identifies metadata.
      if (type === 'audio/mpeg' && first) return {extension:'.mp3',basis};
      if (Object.hasOwn(AUDIO_MIME_EXT,type)) return {extension:AUDIO_MIME_EXT[type],basis};
      if (type && !['application/octet-stream','binary/octet-stream','application/ogg'].includes(type)) break;
    }
    return null;
  }
  function audioFilename(name, format) {
    if (!format) return name;
    const ext = format.extension;
    const old = name.match(/\.[a-z0-9]+$/i)?.[0]?.toLowerCase();
    if (old === ext || (ext === '.wav' && old === '.wave') || (ext === '.aiff' && old === '.aif') ||
        (ext === '.ogg' && ['.oga','.ogv','.ogx','.opus','.spx'].includes(old)) ||
        (ext === '.m4a' && ['.mp4','.m4b'].includes(old)) || (ext === '.webm' && old === '.weba')) return name;
    if (format.basis !== 'signature' && /^(?:\.(?:wav|wave|aiff?|aifc|ogg|oga|opus|mp[123]|flac|m4[ab]|aac|web[am]))$/.test(old||'')) return name;
    return name.replace(/\.(?:wav|wave|aiff?|aifc|ogg|oga|opus|mp3|flac|m4a|aac|webm|bin|dat)$/i,'') + ext;
  }
  const MIME_EXT = {
    ...AUDIO_MIME_EXT,
    'text/plain': '.txt', 'text/markdown': '.md', 'text/html': '.html', 'text/css': '.css',
    'text/csv': '.csv', 'application/json': '.json', 'application/pdf': '.pdf',
    'application/zip': '.zip', 'application/x-zip-compressed': '.zip', 'application/gzip': '.gz',
    'application/msword': '.doc', 'application/vnd.ms-excel': '.xls', 'application/vnd.ms-powerpoint': '.ppt',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
    'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp',
    'image/svg+xml': '.svg', 'application/rtf': '.rtf', 'text/rtf': '.rtf', 'text/x-python': '.py'
  };
  // File System Access rejects shell-integrated names and additional dangerous
  // extensions on some Chrome/Edge platforms. Preserve the original name in
  // Source metadata, but store bytes under a deterministic inert extension.
  // This is intentionally more conservative than the per-platform browser list.
  const FSA_BLOCKED_EXTENSIONS = new Set(('lnk scf url local exe dll sys com bat cmd scr cpl msi msp msix pif reg hta vbs vbe wsf wsh jse jar ps1').split(' '));
  const browserRestrictedName = name => {
    const ext = String(name || '').match(/\.([a-z0-9]{1,16})$/i)?.[1]?.toLowerCase() || '';
    return FSA_BLOCKED_EXTENSIONS.has(ext) || /\.\{[0-9a-f-]{16,}\}$/i.test(String(name || ''));
  };
  function inertFilename(name) {
    const text = String(name || 'source').replace(/[\u202a-\u202e\u2066-\u2069\u200b-\u200f]/g, '_');
    const clipped = text.slice(0, 105).replace(/[.\s]+$/g, '');
    return (clipped || 'source') + '.cae-file';
  }
  function sourceFilename(name, id, mimeType, used = new Set()) {
    let raw = String(name || id || 'source').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/[.\s]+$/g, '').replace(/[\u202a-\u202e\u2066-\u2069\u200b-\u200f]/g, '_').trim();
    const explicitMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
    if (!/\.[^./\\\s]{1,20}$/.test(raw)) raw += MIME_EXT[explicitMime] || '';
    if (browserRestrictedName(raw)) raw = inertFilename(raw);
    const match = /^(.*?)(\.[^./\\\s]{1,20})$/.exec(raw);
    const extension = match ? match[2] : '';
    let base = safe(match ? match[1] : raw, 120 - extension.length);
    let result = base + extension;
    if (used.has(result.toLowerCase())) result = `${base} [${safe(String(id || 'source').slice(-12), 12)}]${extension}`;
    let n = 2;
    while (used.has(result.toLowerCase())) result = `${base} [${safe(String(id || 'source').slice(-12), 12)}-${n++}]${extension}`;
    used.add(result.toLowerCase()); return result;
  }
  // IDB download staging uses only the reserved internal namespace. Validate
  // exactly the same segment constraints as Vault paths, without a Writer.
  function validStagingPath(path){
    if(typeof path!=='string'||path.length>2000||path.includes('\\'))return false;
    const parts=path.split('/');
    return parts.length>=2&&parts[0]==='.cae'&&parts.every(p=>p&&p!=='.'&&p!=='..'&&p.length<=255&&!/[\\/:*?"<>|\x00-\x1f]/.test(p)&&!/[. ]$/.test(p)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p));
  }
  const api = { validStagingPath, audioFormat, audioFilename, AUDIO_PREFIX_BYTES, createLayout, sourceFilename, browserRestrictedName, inertFilename, canonical, safe, isProject, isGPT, gptId, gptLabel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ChatArchivePaths = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
