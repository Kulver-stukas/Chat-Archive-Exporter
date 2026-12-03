'use strict';
const assert = require('node:assert/strict');
const paths = require('../lib/paths');
const octet = 'application/octet-stream';
const detect = (bytes, http=octet, metadata=null) => paths.audioFormat(Buffer.from(bytes),http,metadata);
for (const [header, ext] of [['RIFF1234WAVE','.wav'],['FORM1234AIFF','.aiff'],['FORM1234AIFC','.aifc'],['fLaC','.flac'],['OggS\0','.ogg']]) {
  assert.deepEqual(detect(header,'audio/mp3'), {extension:ext,basis:'signature'});
}
for(const header of ['RIFF','RIFF1234WAV','RIFF1234WEBP','fLa','ID3','ID3\x04\x00\x00\x00\x00\x00\x00','OggS',Buffer.from([0xff,0xf1,0x50,0x80])]) {
  assert.equal(detect(header),null);
}
const frame=Buffer.alloc(417);frame.set([0xff,0xfb,0x90,0x00]);
assert.equal(detect(frame),null);
assert.equal(detect(Buffer.concat([frame,frame])).extension,'.mp3');
assert.equal(detect(Buffer.concat([Buffer.from([73,68,51,4,0,0,0,0,0,0]),frame,frame])).extension,'.mp3');
assert.equal(detect(Buffer.alloc(8),'audio/mpeg'),null);
assert.equal(detect('x','audio/x-wav; q=1').basis,'response_mime');
assert.equal(detect('x',octet,'audio/flac').basis,'provider_mime');
assert.equal(detect('html','text/html','audio/wav'),null);
assert.equal(paths.audioFilename('Audio [123].bin',detect('RIFF1234WAVE')),'Audio [123].wav');
assert.equal(paths.audioFilename('Sample.WAV',detect('RIFF1234WAVE')),'Sample.WAV');
assert.equal(paths.audioFilename('Voice.aif',detect('FORM1234AIFF')),'Voice.aif');
assert.equal(paths.audioFilename('Recording.mp3',detect('opaque','audio/wav')),'Recording.mp3');
console.log('PASS: bounded audio signatures, aliases, MIME precedence, unknown and truncated inputs');
