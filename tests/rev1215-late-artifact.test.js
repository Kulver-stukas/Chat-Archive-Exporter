'use strict';
// Feasibility test for additive CSD records. This exercises the file port,
// not remote acquisition, automatic discovery or the installed browser UI.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
require('../lib/markdown-primitives');
require('../providers/chatgpt/markdown-profile');
const {capture} = require('./readable-vault-fixtures');
const A = require('../contracts/artifact-observation');
const C = require('../lib/csd-artifact');
const S = require('../lib/archive-storage-port');
const V = require('../tools/vault-v3-file-backend');

const baseTypes = ['cae.conversation', 'cae.conversation.message',
  'cae.conversation.visible_predecessor', 'cae.conversation.path_context'];
function storage(root, extended) {
  const types = new Set(extended ? [...baseTypes, 'cae.test.dataset', 'cae.test.link'] : baseTypes);
  const supports = (type, version) => version === 1 && types.has(type);
  return S.createArtifactStorage({backends: [V.backend(root, {supports})], active: 'vault-v3-files'});
}

async function check(root, provider) {
  const chat = capture(provider);
  const {identity, content} = chat.artifact;
  const active = content.data.paths.find(p => p.leaf === content.data.active);
  const {elementId, variantId} = active.items.at(-1);
  const old = await storage(root, false).bind(identity);
  const base = await old.publish(chat);
  assert.equal(base.status, 'saved');
  const dir = path.join(root, '.cae', 'records', A.digest(identity));
  const snapshot = () => ['payloads', 'receipts'].flatMap(part =>
    fs.readdirSync(path.join(dir, part)).sort().map(name =>
      [part, name, fs.readFileSync(path.join(dir, part, name))]));
  const before = snapshot();
  const dataset = {...identity, kind: 'cae.test.dataset', artifactId: 'same-id'};
  const target = {kind: 'artifact', identity, revisionId: base.revision, elementId};
  const supplement = address => C.encode(A.make({
    identity: dataset,
    content: {type: dataset.kind, version: 1, data: {rows: [[1, 2]]}},
    coverage: Object.fromEntries(A.dimensions.map(k => [k, null])),
    relations: [{id: 'placement-1', type: 'cae.test.link', version: 1,
      ownership: 'provider', data: {leaf: active.leaf, variantId},
      requiredFor: ['verify', 'publish'], from: null, target: address}]
  }));
  const port = await storage(root, true).bind(dataset);
  const put = address => port.publish(supplement(address), {requireComplete: true});
  for (const wrong of [{elementId: 'missing'}, {revisionId: 'missing'},
    {identity: {...identity, namespace: 'share'}}]) {
    assert.equal((await put({...target, ...wrong})).code, 'DEPENDENCIES_INCOMPLETE');
  }
  assert.throws(() => supplement({...target, identity: {...identity, workspaceId: 'foreign'}}),
    {code: 'OBSERVATION_SCOPE'});
  const result = await put(target);
  assert.equal(result.status, 'saved');
  assert.equal((await put(target)).status, 'skipped');
  assert.deepEqual(snapshot(), before);
  assert.equal((await old.read(identity)).revision, base.revision);
  assert.deepEqual((await old.read(identity)).record, chat);
  const unsupported = await old.resolve(supplement(target));
  assert.equal(unsupported.complete, false);
  assert(unsupported.gaps.some(x => x.state === 'unsupported_content'));

  // A newer answer has the same logical position. The old attachment
  // must still resolve to the original generation in another process.
  const update = await old.publish(capture(provider, 'Changed answer'), {expectedRevision: base.revision});
  assert.equal(update.status, 'saved');
  assert.notEqual(update.revision, base.revision);
  const cold = (command, id, revision) => JSON.parse(execFileSync(process.execPath,
    [require.resolve('../tools/vault-v3-reader.js'), command, root, JSON.stringify(id), revision],
    {encoding: 'utf8'}));
  const proof = cold('verify', dataset, result.revision);
  assert.equal(proof.complete, true);
  assert.equal(proof.manifest.length, 1);
  const link = proof.manifest[0];
  assert.deepEqual(link.target, identity);
  assert.equal(link.revision, base.revision);
  assert.equal(link.element, elementId);
  const original = cold('read', link.target, link.revision);
  assert.deepEqual(original, chat);
  const recorded = cold('read', dataset, result.revision).artifact.relations[0].data;
  assert(original.artifact.content.data.paths.some(p => p.leaf === recorded.leaf &&
    p.items.some(i => i.elementId === link.element && i.variantId === recorded.variantId)));
  console.log('PASS', provider, 'late dataset, identical chat bytes, scoped replay and cold historical link');
}

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cae-late-'));
  try {
    V.initialize(root);
    for (const provider of ['chatgpt', 'claude']) await check(root, provider);
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
